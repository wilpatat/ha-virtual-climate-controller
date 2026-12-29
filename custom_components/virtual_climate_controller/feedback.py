"""Physical change grouping and command lifecycle for the virtual controller.

This observes HA-reported state, not independent hardware confirmation.
"""
from dataclasses import dataclass
import logging
from homeassistant.core import callback
from .timers import call_later as async_call_later
from homeassistant.util import dt as dt_util

_LOGGER = logging.getLogger(__name__)
FIELDS = ("temperature", "fan_mode", "hvac_mode", "preset_mode")
# A pending physical change group never blocks control longer than the
# grouping window plus this margin, even if its verification is lost.
PENDING_GRACE_SECONDS = 5

POWER_ON = "power_on"  # candidate key: the Eurom was switched on at the device
PRESET_SIDE_EFFECT_SECONDS = 15  # cloud delay for firmware side effects of a preset
# A setpoint turned on the Eurom: VCC waits this long before it regulates.
SETPOINT_SETTLE_SECONDS = 10


@dataclass
class Command:
    expected: object
    started: object
    attempts: int = 1
    state: str = "Pending"

class FeedbackMonitor:
    """One grouped physical snapshot, independent pending commands per field."""

    def __init__(self, ctrl):
        self.ctrl = ctrl
        self.commands = {}
        self.external = {}
        self._candidate = {}
        self._timer = None
        self._verify_timers = {}
        self._generation = 0
        self._recent = {}
        self._preset_changed_at = None
        self._pending_since = None
        self.status = "Idle"
        self.last_source = "unknown"

    def stop(self):
        self._generation += 1
        if self._timer:
            self._timer()
            self._timer = None
        for cancel in self._verify_timers.values():
            cancel()
        self._verify_timers.clear()
        self.commands.clear()
        self._candidate.clear()
        self.external.clear()
        self._recent.clear()
        self._pending_since = None
        self.status = "Idle"
        self.ctrl.notify()

    def cancel_external(self):
        """A new explicit virtual command takes precedence over pending input."""
        self._candidate.clear()
        self.external.clear()
        self._pending_since = None
        if self._timer:
            self._timer()
            self._timer = None
        self.ctrl.notify()

    @property
    def pending(self):
        """True while a physical change group awaits verification.

        Expires after the grouping window plus a grace period, so a lost
        verification can never block control indefinitely.
        """
        if not self.external:
            return False
        if self._pending_since is None:
            self._pending_since = dt_util.utcnow()
            return True
        limit = self.ctrl.values["feedback_delay"] + PENDING_GRACE_SECONDS
        if (dt_util.utcnow() - self._pending_since).total_seconds() <= limit:
            return True
        self.ctrl.log(
            "Physical change group expired without verification: "
            + ", ".join(f"{k}={v}" for k, v in self.external.items()),
            error=True,
        )
        self.cancel_external()
        self.status = "Physical change group expired"
        return False

    def command_sent(self, field, value):
        if field not in FIELDS:
            return
        previous = self.commands.get(field)
        attempts = previous.attempts + 1 if previous and previous.expected == value else 1
        if previous and previous.expected != value:
            self.ctrl.log(f"Command {field}={previous.expected} superseded by {value}", "detail")
        self.commands[field] = Command(value, dt_util.utcnow(), attempts)
        self._recent[field] = (value, dt_util.utcnow())
        if field in self._candidate:
            self._candidate.pop(field)
        self.status = f"Pending {field}={value} (attempt {attempts})"
        self.ctrl.log(f"Command sent {field}={value}; attempt {attempts}")
        self.ctrl.notify()
        self._schedule_verify(field, value)

    def note_own(self, field, value):
        """Iets dat VCC zelf zet zonder het te bewaken (de vermogensmeting): een late echo ervan
        is dan geen handbediening."""
        self._recent[field] = (value, dt_util.utcnow())

    def _schedule_verify(self, field, value):
        if field in self._verify_timers:
            self._verify_timers.pop(field)()
        generation = self._generation

        @callback
        def due(_):
            self._verify_timers.pop(field, None)
            if generation == self._generation:
                self.ctrl.hass.async_create_task(self.verify(field, value))
        self._verify_timers[field] = async_call_later(self.ctrl.hass, self.ctrl.values["feedback_delay"], due)

    def _confirm(self, field, value):
        cmd = self.commands.pop(field, None)
        if not cmd:
            return
        if field in self._verify_timers:
            self._verify_timers.pop(field)()
        seconds = (dt_util.utcnow() - cmd.started).total_seconds()
        self.status = f"Confirmed {field}={value}"
        self.last_source = "controller"
        self.ctrl.log(f"HA physical feedback confirmed {field}={value} after {seconds:.1f}s")
        self.ctrl.notify()

    def _recent_own(self, field):
        rec = self._recent.get(field)
        return bool(rec and (dt_util.utcnow() - rec[1]).total_seconds() <= self.ctrl.values["feedback_delay"] + 1)

    def _recent_own_preset(self):
        rec = self._recent.get("preset_mode")
        return bool(rec and (dt_util.utcnow() - rec[1]).total_seconds()
                    <= self.ctrl.values["feedback_delay"] + PRESET_SIDE_EFFECT_SECONDS)

    def _within_side_effect_window(self, when):
        limit = self.ctrl.values["feedback_delay"] + PRESET_SIDE_EFFECT_SECONDS
        return when is not None and (dt_util.utcnow() - when).total_seconds() <= limit

    def _recent_preset_change(self):
        own = self._recent.get("preset_mode")
        return self._within_side_effect_window(self._preset_changed_at) or bool(
            own and self._within_side_effect_window(own[1]))

    def _recent_own_off(self):
        """Whether the controller itself requested HVAC off very recently."""
        rec = self._recent.get("hvac_mode")
        return bool(rec and rec[0] == "off" and (dt_util.utcnow() - rec[1]).total_seconds()
                    <= self.ctrl.values["feedback_delay"] + 1)

    def state_changed(self, old, new):
        if not self.ctrl.power_control_enabled or not self.ctrl.physical_override_enabled:
            return
        changed = {field: value for field, value in new.items()
                   if field in FIELDS and value is not None and old.get(field) != value}
        if not changed:
            return
        candidate_updated = False
        if "preset_mode" in changed:
            self._preset_changed_at = dt_util.utcnow()
        for field, value in changed.items():
            cmd = self.commands.get(field)
            if cmd:
                if cmd.expected == value:
                    self._confirm(field, value)
                else:
                    self.ctrl.log(f"Intermediate {field}={value} while awaiting {cmd.expected}", "detail")
                continue
            if old.get(field) is None:
                # First report of this value, after being unreachable (also when a device comes
                # back in steps): nobody changed anything, VCC resynchronizes.
                continue
            # Firmware mode changes accompanying a physical setpoint or fan change
            # are not equivalent to virtual HVAC changes.
            if field == "hvac_mode" and value in ("heat", "auto") \
                    and (self.ctrl.fan == "off" or self.ctrl.mode == "off") \
                    and not self._recent_own("hvac_mode") and not self._recent_own("fan_mode"):
                # Manual power or the thermostat is Off and someone switched the
                # Eurom on at the device: follow it instead of fighting it.
                self._candidate[POWER_ON] = value
                candidate_updated = True
                self.ctrl.log(f"Physical switch-on candidate (hvac_mode={value}); grouping", "detail")
                continue
            if field == "preset_mode" or (field == "hvac_mode" and value in ("heat", "auto")):
                continue
            if field in ("temperature", "fan_mode") and self._recent_own_preset():
                # Eurom firmware on a preset change: Eco sets its own setpoint
                # (16) and stops the fan. Not a manual change on the device.
                self.ctrl.log(f"{field}={value} after own preset command ignored (side effect)", "detail")
                continue
            if field == "temperature" and self._recent_preset_change():
                # Live 2026-12-07 (0.8.0b3): our fan command took the Eurom out
                # of Eco and its firmware restored the Comfort setpoint (21).
                # A setpoint that comes with an Eco/Comfort switch is firmware;
                # any other setpoint change is the dial or the app (0.8.0b5).
                self.ctrl.log(f"temperature={value} with a preset switch ignored (side effect)", "detail")
                continue
            if field == "fan_mode" and self.ctrl.preset == "eco":
                continue
            if field == "fan_mode" and value == "off" and (
                self._recent_own_off() or new.get("hvac_mode") == "off"
            ):
                # The Eurom reports fan off together with HVAC off; with the
                # heater off it is never a separate manual fan choice.
                self.ctrl.log("Fan off with HVAC off ignored (side effect)", "detail")
                continue
            if field == "hvac_mode" and value == "off" and self.ctrl.commanded == "off":
                # Our own OFF, possibly reported late by the cloud.
                self.ctrl.log("HVAC off matches own OFF request; not a manual change", "detail")
                continue
            own = self._recent.get(field)
            if field != "temperature" and own and own[0] == value and self._within_side_effect_window(own[1]):
                # The value VCC itself last sent (an echo, possibly late):
                # adopting it as a manual choice would make no sense.
                self.ctrl.log(f"Echo of own command ignored {field}={value}", "detail")
                continue
            if field == "temperature" and own and own[0] == value and self._within_side_effect_window(own[1]):
                # A setpoint VCC itself sent a moment ago, reported late by the cloud after
                # its command was already confirmed. The check above covers the other fields
                # but not temperature, so such an echo was taken for a dial change on the
                # Eurom and adopted as the device's own target (bouwplan, 24-12 analysis).
                self.ctrl.log(f"Echo of own setpoint ignored temperature={value}", "detail")
                continue
            if field != "temperature" and self._recent_own(field):
                self.ctrl.log(f"Recent command side effect ignored {field}={value}", "detail")
                continue
            self._candidate[field] = value
            candidate_updated = True
            self.status = f"Physical change candidate {field}={value}"
            self.ctrl.log(f"Physical change candidate {field}={value}; grouping", "detail")
        if self._candidate and candidate_updated:
            if not self.external:
                self._pending_since = dt_util.utcnow()
            self.external = dict(self._candidate)
            self.ctrl.notify()
            if self._timer:
                self._timer()
            generation = self._generation

            @callback
            def due(_):
                self._timer = None
                if generation == self._generation:
                    self.ctrl.hass.async_create_task(self.verify_external())
            self._timer = async_call_later(self.ctrl.hass, self.ctrl.values["feedback_delay"], due)

    async def verify_external(self):
        changes = dict(self._candidate)
        self._candidate.clear()
        self.external.clear()
        self._pending_since = None
        if not changes:
            return
        if not self.ctrl.available or not self.ctrl.power_control_enabled or not self.ctrl.physical_override_enabled:
            self.status = "Physical change rejected: unavailable or disabled"
            self.ctrl.notify()
            return
        accepted = {}
        for field, value in changes.items():
            if field in self.commands:
                self.ctrl.log(f"Physical {field}={value} rejected: own command pending", "detail")
                continue
            if field == POWER_ON:
                if self.ctrl.physical_value("hvac_mode") in (None, "off"):
                    self.ctrl.log("Physical switch-on rejected: heater is off again", "detail")
                    continue
                accepted[POWER_ON] = True
                fan = self.ctrl.physical_value("fan_mode")
                accepted.setdefault("fan_mode", fan if fan in ("low", "medium", "high") else "auto")
                continue
            actual = self.ctrl.physical_value(field)
            if actual != value:
                self.ctrl.log(f"Physical {field}={value} rejected: changed to {actual}", "detail")
                continue
            accepted.setdefault(field, value)
        if "temperature" in accepted and "fan_mode" in accepted:
            # A physical setpoint adjustment may implicitly change Auto/fan.
            # Preserve the virtual fan choice unless a later independent fan
            # change is observed.
            self.ctrl.log("Fan change grouped with setpoint: treated as firmware side effect", "detail")
            accepted.pop("fan_mode")
        if not accepted:
            self.status = "Physical changes rejected after verification"
            self.ctrl.notify()
            return
        self.status = "Physical changes accepted: " + ", ".join(f"{k}={v}" for k, v in accepted.items())
        self.last_source = "physical_or_app"
        self.ctrl.log(self.status)
        self.ctrl.notify()
        try:
            # Stage or power operated on the Eurom by hand: VCC follows the
            # device for a while instead of correcting it straight away. A
            # setpoint on the Eurom means "regulate to this": it only moves
            # the target, ends any hand control and VCC overrides the
            # firmware Auto that comes with it after the stability delay.
            if "temperature" in accepted and POWER_ON not in accepted:
                self.ctrl.end_hold("setpoint on the heater")
                # Live 0.8.0b8: while the dial is turned the Eurom flips to
                # its own Auto every few seconds; answering each with Off
                # fought the user. Wait a short settle time first.
                self.ctrl.start_hold("setpoint on the heater", seconds=SETPOINT_SETTLE_SECONDS)
            elif set(accepted) - {"temperature"}:
                self.ctrl.start_hold(", ".join(f"{k}={v}" for k, v in accepted.items()))
            # Setpoint first; firmware may switch physical Auto as a side effect.
            for field in (POWER_ON, "temperature", "fan_mode", "hvac_mode"):
                if field in accepted:
                    await self.ctrl.apply_external(field, accepted[field], defer_evaluate=True)
            await self.ctrl.evaluate()
        except Exception as exc:
            self.status = f"Physical change apply failed: {type(exc).__name__}"
            _LOGGER.exception("Failed applying grouped physical changes")
            self.ctrl.log(f"Physical change apply failed: {exc}", error=True)
            self.ctrl.notify()

    async def verify(self, field, value):
        cmd = self.commands.get(field)
        if not cmd or cmd.expected != value or not self.ctrl.available:
            return
        actual = self.ctrl.physical_value(field)
        if actual == value:
            self._confirm(field, value)
            return
        self.status = f"Not confirmed {field}: requested {value}, HA reports {actual}"
        self.ctrl.log(self.status, error=True)
        self.ctrl.notify()
        # OFF has its own high-priority retry. Other commands retry only if
        # still wanted; controller rechecks mode and availability.
        if field == "hvac_mode" and value == "off":
            return
        generation = self._generation

        @callback
        def retry(_):
            self._verify_timers.pop(field, None)
            if generation == self._generation and self.commands.get(field) is cmd:
                self.ctrl.hass.async_create_task(self.ctrl.retry_command(field, value))
        self._verify_timers[field] = async_call_later(self.ctrl.hass, 10, retry)
