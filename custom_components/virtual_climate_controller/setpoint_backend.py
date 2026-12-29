"""Setpoint backend: Heat/Off plus a target temperature, 1:1 passthrough.

First implementation of a non-stage `ActuatorBackend` (see backend.py), for a
climate device that accepts a temperature setpoint directly (a central-
heating thermostat or radiator valve) instead of fan-mode stages. v1 passes
the virtual target through unchanged: no anticipation or learning, per
docs/design/setpoint-thermostats.md and docs/design/cv-ketelsturing-opentherm.md.

Deliberately does not reuse feedback.py's `FeedbackMonitor`: that class is
tightly coupled to the Eurom's fan/preset-specific side effects (switch-on
detection, Eco preset side effects, fan-mode echoes) via the wider
`Controller` state it was written against. Teaching it a second, very
different device shape would risk the existing, working Eurom path for no
benefit yet (there is still only one real caller). `SetpointBackend` keeps
its own minimal command lifecycle instead, scoped to exactly the two fields
a setpoint device has: `hvac_mode` and `temperature`.
"""
from dataclasses import dataclass
import logging
import math

from homeassistant.util import dt as dt_util

from .timers import call_later as async_call_later

_LOGGER = logging.getLogger(__name__)
VERIFY_SECONDS = 10


# Late echo window for VCC's own setpoint: the cloud reports a command seconds late
# (the same allowance as feedback.py's side-effect window). See on_physical_change.
ECHO_SECONDS = 17


@dataclass
class _PendingCommand:
    expected: object
    started: object


def _close(expected, value, step=0.5):
    try:
        return abs(float(expected) - float(value)) <= step + 1e-6
    except (TypeError, ValueError):
        return False


class SetpointBackend:
    """Drives one Heat/Off + setpoint climate entity (e.g. a CV thermostat).

    Standalone, not a `Controller` mixin: a config entry using this backend
    owns one instance, calling `apply()` whenever the virtual desired state
    changes and `on_physical_change()` from a state-changed listener.
    """

    def __init__(self, hass, source, log=None):
        self.hass = hass
        self.source = source
        self._log = log or (lambda msg, level="basis", error=False: None)
        self.commands: dict[str, _PendingCommand] = {}
        # The last value VCC sent per field, kept after its command was confirmed, so a
        # late echo of it can be told apart from a hand change.
        self._last_sent: dict[str, tuple] = {}
        self._verify_timers: dict[str, object] = {}
        self.status = "Idle"
        # Set by on_physical_change when HA reports a field VCC did not just
        # request itself; the caller decides what "manual override" means.
        self.manual_override = None

    @property
    def physical(self):
        return self.hass.states.get(self.source)

    @property
    def available(self):
        physical = self.physical
        return physical is not None and physical.state not in ("unavailable", "unknown")

    def physical_value(self, field):
        physical = self.physical
        if not physical:
            return None
        if field == "hvac_mode":
            return physical.state
        return physical.attributes.get(field)

    def remember_sent(self, field, value):
        """Als note_own in feedback.py: een late echo van deze waarde is geen handbediening."""
        self._last_sent[field] = (value, dt_util.utcnow())

    def stop(self):
        for cancel in self._verify_timers.values():
            cancel()
        self._verify_timers.clear()
        self.commands.clear()
        self.manual_override = None
        self.status = "Idle"

    async def _call(self, service, field, value, **kwargs):
        self.commands[field] = _PendingCommand(value, dt_util.utcnow())
        self._last_sent[field] = (value, dt_util.utcnow())
        self.status = f"Pending {field}={value}"
        self._log(f"Command sent {field}={value}")
        try:
            await self.hass.services.async_call(
                "climate", service, {"entity_id": self.source, **kwargs}, blocking=True
            )
        except Exception:
            self.commands.pop(field, None)
            raise
        if self.physical_value(field) == value:
            # Some integrations publish the state during the blocking call.
            self.commands.pop(field, None)
            self.status = f"Confirmed {field}={value}"
            return
        self._schedule_verify(field, value)

    def _schedule_verify(self, field, value):
        if field in self._verify_timers:
            self._verify_timers.pop(field)()

        def due(_):
            self._verify_timers.pop(field, None)
            self.hass.async_create_task(self._verify(field, value))

        self._verify_timers[field] = async_call_later(self.hass, VERIFY_SECONDS, due)

    async def _verify(self, field, value):
        cmd = self.commands.get(field)
        if not cmd or cmd.expected != value:
            return
        if not self.available:
            self.commands.pop(field, None)  # gone: send it again when it answers
            return
        if self.physical_value(field) == value:
            self.commands.pop(field, None)
            self.status = f"Confirmed {field}={value}"
            return
        self.status = f"Not confirmed {field}: requested {value}, HA reports {self.physical_value(field)}"
        self._log(self.status, error=True)
        # Bounded retry: re-send once more, then verify again. The command
        # stays authoritative until applied() moves on to a different value.
        try:
            if field == "hvac_mode":
                await self.hass.services.async_call(
                    "climate", "set_hvac_mode", {"entity_id": self.source, "hvac_mode": value}, blocking=True
                )
            elif field == "temperature":
                await self.hass.services.async_call(
                    "climate", "set_temperature", {"entity_id": self.source, "temperature": value}, blocking=True
                )
        except Exception as exc:
            self._log(f"Retry of {field}={value} failed: {exc}", error=True)
        self._schedule_verify(field, value)

    async def sync_preset(self, preset):
        """Elektrische thermostaat: de preset op `preset` (manual) houden, zodat het eigen schema van
        het apparaat de instelling van VCC niet overrulet. Alleen als het apparaat die preset kent.
        """
        if not self.available:
            return
        if self.physical_value("preset_mode") == preset:
            return
        pending = self.commands.get("preset_mode")
        if pending and pending.expected == preset:
            return
        if preset not in (self.physical.attributes.get("preset_modes") or []):
            return
        await self._call("set_preset_mode", "preset_mode", preset, preset_mode=preset)

    def device_setpoint(self, target):
        """The target in the device's own step (0.1 when it names none). Home Assistant reports the
        setpoint rounded, so a finer value (22.486) never read back as requested: VCC kept sending
        it every 10 seconds and logged each time."""
        attributes = self.physical.attributes if self.physical else {}
        step = float(attributes.get("target_temp_step") or 0.1)
        return round(math.floor(float(target) / step + 0.5) * step, 2)

    async def apply(self, heating_enabled, target):
        """1:1: Heat/Off plus the virtual target, in the device's own step."""
        if not self.available:
            self.status = "Waiting for physical thermostat"
            return
        desired_mode = "heat" if heating_enabled else "off"
        pending_mode = self.commands.get("hvac_mode")
        if self.physical_value("hvac_mode") != desired_mode and (
            not pending_mode or pending_mode.expected != desired_mode
        ):
            await self._call("set_hvac_mode", "hvac_mode", desired_mode, hvac_mode=desired_mode)
        if heating_enabled and target is not None:
            target = self.device_setpoint(target)
            pending_temp = self.commands.get("temperature")
            if self.physical_value("temperature") != target and (
                not pending_temp or pending_temp.expected != target
            ):
                await self._call("set_temperature", "temperature", target, temperature=target)

    def on_physical_change(self, old, new):
        """Record a field HA reports that this backend did not just request.

        `old`/`new` are the pre/post state's relevant attributes (as from a
        `state_changed` event). Confirms a matching pending command instead
        of flagging it; the caller (the owning config entry) decides what to
        do with `manual_override`, e.g. pausing control until it is handled.
        """
        for field in ("hvac_mode", "temperature"):
            value = new.get(field)
            if value is None or old.get(field) == value:
                continue
            cmd = self.commands.get(field)
            # A valve that rounds to its own step (0.5 °C) reports a slightly different
            # setpoint than VCC sent: that is the device confirming it, not a hand change
            # (V27 adopts a hand change as this device's own target).
            rounded = (field == "temperature" and cmd is not None and _close(cmd.expected, value))
            if cmd and (cmd.expected == value or rounded):
                self.commands.pop(field, None)
                self.status = f"Confirmed {field}={value}"
                continue
            last = self._last_sent.get(field)
            # A valve rounds VCC's fractional setpoint to its own step (18.37 -> 18.5 or 18.0):
            # within the same 0.5 °C tolerance as the pending-command check above, that is still
            # VCC's own value. A real hand change to another value is taken over as before.
            same = last is not None and (last[0] == value or (field == "temperature" and _close(last[0], value)))
            if same and (dt_util.utcnow() - last[1]).total_seconds() <= ECHO_SECONDS:
                # VCC's own setpoint, reported late by the cloud after its command was already
                # confirmed: not a hand change (feedback.py does the same for the Eurom).
                self.status = f"Echo of own {field}={value} ignored"
                self._log(self.status)
                continue
            if old.get(field) in (None, "unavailable", "unknown"):
                continue  # first report after being unreachable: not a hand change
            self.manual_override = (field, value)
            self.status = f"Physical change: {field}={value}"
            self._log(f"Physical change detected: {field}={value} (not a pending command)")
