"""Command feedback and debounced external-change classifier."""
from dataclasses import dataclass
import logging

_LOGGER = logging.getLogger(__name__)
from homeassistant.helpers.event import async_call_later
from homeassistant.util import dt as dt_util

FIELDS = ("temperature", "fan_mode", "hvac_mode", "preset_mode")

@dataclass
class PendingCommand:
    expected: object
    started: object
    tries: int = 1
    confirmed: bool = False

class FeedbackMonitor:
    """Track each property independently; do not infer who pressed a button."""

    def __init__(self, controller):
        self.ctrl = controller
        self.commands = {}
        self.external = {}
        self._timers = {}
        self._generation = 0
        self._tokens = {}
        self.status = "Idle"
        self.last_source = "unknown"

    def stop(self):
        self._generation += 1
        for cancel in self._timers.values():
            cancel()
        self._timers.clear()
        self.external.clear()
        self.commands.clear()
        self._tokens.clear()
        self.status = "Idle"
        self.ctrl.notify()

    def _schedule(self, key, seconds, fn):
        """Debounce with a generation token so stale callbacks cannot win."""
        if key in self._timers:
            self._timers.pop(key)()
        token = self._tokens.get(key, 0) + 1
        self._tokens[key] = token
        generation = self._generation

        def fired(now):
            if generation != self._generation or self._tokens.get(key) != token:
                return
            self._timers.pop(key, None)
            fn(now)

        self._timers[key] = async_call_later(self.ctrl.hass, max(0.05, seconds), fired)

    def _result(self, field, outcome, reason, level="detail"):
        self.status = f"External {outcome} {field}: {reason}"
        self.ctrl.log(self.status, level)
        self.ctrl.notify()

    def command_sent(self, field, value):
        if field not in FIELDS:
            return
        previous = self.commands.get(field)
        tries = previous.tries + 1 if previous and previous.expected == value else 1
        self.commands[field] = PendingCommand(value, dt_util.utcnow(), tries)
        self.external.pop(field, None)
        key = f"external:{field}"
        if key in self._timers:
            self._timers.pop(key)()
        self._tokens[key] = self._tokens.get(key, 0) + 1
        self.status = f"Awaiting {field}={value}"
        self.ctrl.log(f"Command sent {field}={value}; attempt {tries}", "basis")
        self._schedule(f"command:{field}", self.ctrl.values["feedback_delay"],
                       lambda now, field=field, value=value: self.ctrl.hass.async_create_task(self.verify(field, value)))

    def state_changed(self, old, new):
        """Observe state differences. Changes caused by commands are not external."""
        for field in FIELDS:
            before, after = old.get(field), new.get(field)
            if before == after or after is None:
                continue
            cmd = self.commands.get(field)
            if cmd is not None:
                if after == cmd.expected:
                    self._confirm(field, after)
                else:
                    self.ctrl.log(f"Intermediate {field}={after}; awaiting own command {cmd.expected}", "detail")
                continue
            if not self.ctrl.power_control_enabled or not self.ctrl.physical_override_enabled:
                continue
            if field in ("fan_mode", "hvac_mode") and "temperature" in self.external:
                continue
            if field == "fan_mode" and self.ctrl.preset == "eco":
                continue
            if field == "hvac_mode" and after in ("heat", "auto"):
                # Physical HEAT/AUTO are firmware operating states, not virtual
                # HVAC mode changes. Never turn an SHC-controlled AUTO into HEAT.
                self.ctrl.log(
                    f"Physical HVAC {before} -> {after}; virtual HVAC unchanged",
                    "detail",
                )
                continue
            if field == "preset_mode":
                # Firmware may change preset as a side effect; don't classify it as a manual request.
                continue
            self.external[field] = after
            self.status = f"External candidate {field}={after}"
            self.ctrl.log(f"External candidate {field}={after}; checking stability", "detail")
            self.ctrl.notify()
            self._schedule(f"external:{field}", self.ctrl.values["feedback_delay"],
                           lambda now, field=field, value=after: self.ctrl.hass.async_create_task(self.verify_external(field, value)))

    def _confirm(self, field, value):
        cmd = self.commands.pop(field, None)
        if cmd:
            elapsed = (dt_util.utcnow() - cmd.started).total_seconds()
            self.status = f"Confirmed {field}={value}"
            self.last_source = "controller"
            self.ctrl.log(f"Physical feedback confirmed {field}={value} after {elapsed:.1f}s")
            key = f"retry:{field}"
            if key in self._timers:
                self._timers.pop(key)()

    async def verify(self, field, value):
        cmd = self.commands.get(field)
        if cmd is None or cmd.expected != value:
            return
        if not self.ctrl.available:
            self.status = "Offline; feedback paused"
            return
        actual = self.ctrl.physical_value(field)
        if actual == value:
            self._confirm(field, value)
            return
        self.status = f"Not confirmed {field}: wanted {value}, actual {actual}"
        self.ctrl.log(self.status, "basis", error=True)
        # Retry is delegated to controller so normal safety and mode priority apply.
        if field != "hvac_mode" or value != "off":
            self._schedule(f"retry:{field}", 10,
                           lambda now, field=field, value=value: self.ctrl.hass.async_create_task(self.ctrl.retry_command(field, value)))

    async def verify_external(self, field, value):
        """Complete every candidate with a visible outcome, including errors."""
        if self.external.get(field) != value:
            return  # Superseded by a newer candidate; its timer owns the status.
        self.ctrl.log(f"External verification started {field}={value}", "detail")
        try:
            if not self.ctrl.available:
                self.external.pop(field, None)
                self._result(field, "rejected", "physical heater unavailable")
                return
            if not self.ctrl.power_control_enabled or not self.ctrl.physical_override_enabled:
                self.external.pop(field, None)
                self._result(field, "rejected", "override disabled")
                return
            if field in self.commands:
                self.external.pop(field, None)
                self._result(field, "rejected", "own command pending")
                return
            actual = self.ctrl.physical_value(field)
            if actual != value:
                self.external.pop(field, None)
                self._result(field, "rejected", f"physical value changed to {actual}")
                return
            if field == "hvac_mode" and value != "off":
                self.external.pop(field, None)
                self._result(field, "rejected", "physical heat/auto is not virtual HVAC")
                return
            self.external.pop(field, None)
            self.last_source = "physical_or_app"
            self._result(field, "accepted", str(value), "basis")
            await self.ctrl.apply_external(field, value)
            self.ctrl.notify()
        except Exception as exc:
            self.external.pop(field, None)
            self.status = f"External error {field}: {type(exc).__name__}"
            _LOGGER.exception("External verification failed for %s", field)
            self.ctrl.log(f"External verification error {field}: {exc}", error=True)
            self.ctrl.notify()
