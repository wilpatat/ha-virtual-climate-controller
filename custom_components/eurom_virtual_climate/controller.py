"""State-based virtual thermostat. HA-side safety is not a hardware failsafe."""
import asyncio
import logging
from datetime import timedelta
from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import callback, CoreState
from homeassistant.helpers.event import async_track_state_change_event, async_call_later
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util
from .const import CONF_HEATER_ENTITY, DEFAULTS
from .feedback import FeedbackMonitor, PENDING_GRACE_SECONDS

_LOGGER = logging.getLogger(__name__)
LEVELS = {"basis": 0, "detail": 1, "debug": 2}
OPERATING_MODES = ("band", "eco", "passthrough")
MANUAL_POWERS = ("auto", "off", "low", "medium", "high")


def public_mode(value):
    """Map a requested HVAC mode to the two public modes (Off, Heat).

    Auto is accepted from stored state or old callers and means Heat: in VCC
    both always allowed the same internal power regulation.
    """
    value = str(value)
    if value in ("heat", "auto"):
        return "heat"
    if value == "off":
        return "off"
    raise ValueError(value)

class Controller:
    def __init__(self, hass, entry):
        self.hass, self.entry = hass, entry
        self.source = entry.data[CONF_HEATER_ENTITY]
        self.name = entry.title
        self.values = dict(DEFAULTS)
        self.target = 20.0
        self.mode, self.preset, self.fan = "off", "comfort", "auto"
        self.log_level = "basis"
        self.power_control_enabled = True
        self._eco_requested = False
        self._passthrough_write = False
        self.commanded = "unknown"
        self.pending = self.deadline = None
        self.status, self.reason, self.last_action = "Starting", "", ""
        self._listeners = []
        self._unsub_source = self._unsub_timer = None
        self._lock = asyncio.Lock()
        self._reconciling = False
        self._resync = True
        self._last_physical_available = False
        self._last_debug = None
        self._force_apply = False
        self._awaiting_fan = None
        self._last_confirmed_fan = None
        self._off_retry_at = None
        self._off_attempts = 0
        self.physical_override_enabled = True
        self.feedback = FeedbackMonitor(self)
        self._last_snapshot = None
        self._settings_timer = None
        self._startup_unsub = None
        self._startup_ready = False
        self._external_off_latched = False
        self._deferred_timer = None
        self.fan_expires = None
        self._fan_expiry_timer = None

    @property
    def physical(self):
        return self.hass.states.get(self.source)

    @property
    def available(self):
        state = self.physical
        return state is not None and state.state not in (STATE_UNAVAILABLE, STATE_UNKNOWN)

    @property
    def current(self):
        state = self.physical
        return state.attributes.get("current_temperature") if state else None

    @property
    def delta(self):
        try:
            return round(float(self.target) - float(self.current), 3)
        except (TypeError, ValueError):
            return None

    @property
    def remaining(self):
        return max(0, round((self.deadline - dt_util.utcnow()).total_seconds())) if self.deadline else 0

    @property
    def control_strategy(self):
        """Internal automatic power strategy independent of public HVAC mode."""
        return "automatic_temperature_control" if self.power_control_enabled else "passthrough"

    @property
    def heating_permitted(self):
        """Public Heat allows regulation; Off disables output."""
        return self.mode == "heat"

    @property
    def operating_mode(self):
        """Internal way of reaching the target, hidden from the thermostat."""
        if not self.power_control_enabled:
            return "passthrough"
        return "eco" if self.preset == "eco" else "band"

    @property
    def actual_power(self):
        if not self.available:
            return "unknown"
        return "off" if self.physical.state == "off" else (self.physical.attributes.get("fan_mode") or "unknown")

    def subscribe(self, listener):
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener) if listener in self._listeners else None

    def notify(self):
        for listener in list(self._listeners):
            listener()

    async def start(self):
        self.store = Store(self.hass, 1, f"eurom_virtual_climate_{self.entry.entry_id}")
        saved = await self.store.async_load() or {}
        self.values.update({k: float(saved[k]) for k in DEFAULTS if k in saved})
        physical = self.physical
        initial = physical.attributes.get("temperature") if physical else None
        self.target = float(saved.get("target") if saved.get("target") is not None else (initial if initial is not None else 20))
        try:
            self.mode = public_mode(saved.get("mode", "off"))
        except ValueError:
            self.mode = "off"
        self.preset = saved.get("preset", "comfort")
        self.fan = saved.get("fan", "auto")
        self.log_level = saved.get("log_level", "basis")
        self.power_control_enabled = bool(saved.get("power_control_enabled", True))
        self.physical_override_enabled = bool(saved.get("physical_override_enabled", True))
        if self.preset not in ("comfort", "eco"):
            self.preset = "comfort"
        if self.fan not in MANUAL_POWERS:
            self.fan = "auto"
        expires = dt_util.parse_datetime(saved["fan_expires"]) if saved.get("fan_expires") else None
        if self.fan != "auto" and expires is not None:
            if expires <= dt_util.utcnow():
                self.fan = "auto"
            else:
                self._schedule_fan_expiry(expires)
        if self.log_level not in LEVELS:
            self.log_level = "basis"
        self._unsub_source = async_track_state_change_event(self.hass, [self.source], self._changed)
        self.status = "Waiting for physical heater" if not self.available else "Synchronizing"
        self._last_physical_available = self.available
        self._last_snapshot = self.snapshot()
        if not self.power_control_enabled:
            self._mirror_physical()
        # Never send control commands before Home Assistant has started.
        if self.hass.state == CoreState.running:
            self._startup_ready = True
            self._unsub_timer = async_call_later(self.hass, 0.5, self._on_timer)
        else:
            self.status = "Waiting for Home Assistant startup"
            self._startup_unsub = self.hass.bus.async_listen_once("homeassistant_started", self._on_started)

    @callback
    def _on_started(self, event):
        self._startup_unsub = None
        self._startup_ready = True
        self.log("Home Assistant started; physical synchronization enabled")
        self._unsub_timer = async_call_later(self.hass, 0.5, self._on_timer)

    async def save(self):
        await self.store.async_save({"target": self.target, "mode": self.mode, "preset": self.preset, "fan": self.fan, "log_level": self.log_level, "power_control_enabled": self.power_control_enabled, "physical_override_enabled": self.physical_override_enabled, "fan_expires": self.fan_expires.isoformat() if self.fan_expires else None, **self.values})

    def stop(self):
        self.feedback.stop()
        self._cancel_fan_expiry()
        if self._startup_unsub:
            self._startup_unsub()
            self._startup_unsub = None
        if self._settings_timer:
            self._settings_timer()
            self._settings_timer = None
        if self._deferred_timer:
            self._deferred_timer()
            self._deferred_timer = None
        if self._unsub_source:
            self._unsub_source()
        self._cancel()

    def _cancel(self, clear=True):
        if self._unsub_timer:
            self._unsub_timer()
            self._unsub_timer = None
        if clear:
            self.pending = self.deadline = None

    def physical_value(self, field):
        if not self.available:
            return None
        return self.physical.state if field == "hvac_mode" else self.physical.attributes.get(field)

    def snapshot(self):
        return {key: self.physical_value(key) for key in ("temperature", "fan_mode", "hvac_mode", "preset_mode")}

    @callback
    def _changed(self, event):
        available = self.available
        latest = self.snapshot()
        if self._last_snapshot is not None and available and self._startup_ready:
            self.feedback.state_changed(self._last_snapshot, latest)
        self._last_snapshot = latest
        if available and not self._last_physical_available:
            self._resync = True
            self._eco_requested = False
            self._force_apply = self.power_control_enabled
            self.commanded = "unknown"
            self.log("Physical heater available: resynchronizing")
        if not available and self._last_physical_available:
            self.feedback.stop()
            self._cancel()
            self.commanded = "unknown"
            self.status = "Waiting for physical heater"
            self.log("Physical heater unavailable")
        self._last_physical_available = available
        if available and self._awaiting_fan is not None:
            actual = self.actual_power
            if actual == self._awaiting_fan:
                if actual != self._last_confirmed_fan:
                    self.log(f"Physical fan confirmed: {actual}")
                self._last_confirmed_fan = actual
                self._awaiting_fan = None
        if available and not self.power_control_enabled:
            # In passthrough the physical state is authoritative; do not echo it.
            self._mirror_physical()
            self.hass.async_create_task(self.save())
        self.notify()
        if available and self.power_control_enabled and self._startup_ready and not self._reconciling:
            # Defer correction while classifying possible physical changes.
            safety_needed = (self.delta is not None and
                             self.delta <= -self.values["max_overshoot"])
            if not self.feedback.pending or safety_needed or self.mode == "off":
                self.hass.async_create_task(self.evaluate())
            else:
                self._schedule_deferred()

    def _schedule_deferred(self):
        """Re-evaluate once a pending physical change group must have ended."""
        if self._deferred_timer is not None:
            return
        self._deferred_timer = async_call_later(
            self.hass, self.values["feedback_delay"] + PENDING_GRACE_SECONDS + 0.5, self._on_deferred
        )

    @callback
    def _on_deferred(self, now):
        self._deferred_timer = None
        self.hass.async_create_task(self.evaluate())

    def _mirror_physical(self):
        if not self.available:
            return
        state = self.physical
        if state.state in ("off", "auto", "heat"):
            self.mode = public_mode(state.state)
        preset = state.attributes.get("preset_mode")
        if preset in ("comfort", "eco"):
            self.preset = preset
        fan = state.attributes.get("fan_mode")
        if fan in ("auto", "off", "low", "medium", "high"):
            self.fan = fan
        target = state.attributes.get("temperature")
        if target is not None:
            self.target = float(target)
        self.status = "1:1 passthrough"
        self.reason = "Physical heater state mirrored"

    @callback
    def _on_timer(self, now):
        self._unsub_timer = None
        self.hass.async_create_task(self.evaluate())

    def log(self, message, level="basis", error=False):
        if not error and LEVELS[self.log_level] < LEVELS[level]:
            return
        if level == "debug" and not error:
            # Debug is not added to HA logbook or event stream.
            if message != self._last_debug:
                _LOGGER.debug("%s: %s", self.name, message)
                self._last_debug = message
            return
        if error:
            _LOGGER.error("%s: %s", self.name, message)
        elif level == "detail":
            _LOGGER.debug("%s: %s", self.name, message)
        else:
            _LOGGER.info("%s: %s", self.name, message)
        self.last_action = message
        self.hass.bus.async_fire("eurom_virtual_climate_action", {"name": self.name, "source_entity_id": self.source, "message": message, "level": "error" if error else level})
        if self.hass.services.has_service("logbook", "log"):
            self.hass.async_create_task(self.hass.services.async_call("logbook", "log", {"name": self.name, "message": message}, blocking=False))
        self.notify()

    async def _service(self, service, **kwargs):
        # Register before calling HA, because the state may update synchronously.
        field = {"set_hvac_mode": "hvac_mode", "set_fan_mode": "fan_mode",
                 "set_preset_mode": "preset_mode", "set_temperature": "temperature"}.get(service)
        if field and self.power_control_enabled:
            self.feedback.command_sent(field, kwargs[field])
        try:
            await self.hass.services.async_call("climate", service, {"entity_id": self.source, **kwargs}, blocking=True)
        except Exception:
            if field:
                self.feedback.commands.pop(field, None)
            raise

    def _supports(self, key, value):
        return bool(self.physical and value in (self.physical.attributes.get(key) or []))

    def _desired(self, d):
        if d <= 0 or self.fan == "off":
            return "off"
        h, m, hi = self.values["hysteresis"], self.values["medium"], self.values["high"]
        active = self.commanded
        if self.fan != "auto":
            if active in ("off", "unknown") and d < h:
                return "off"
            return self.fan
        if active in ("off", "unknown"):
            if d < h: return "off"
            if d >= hi + h: return "high"
            if d >= m + h: return "medium"
            return "low"
        if active == "low":
            if d >= hi + h: return "high"
            if d >= m + h: return "medium"
            return "low"
        if active == "medium":
            if d >= hi + h: return "high"
            if d <= m - h: return "low"
            return "medium"
        if active == "high":
            if d <= m - h: return "low"
            if d <= hi - h: return "medium"
            return "high"
        return "off"

    async def _apply_off(self, reason):
        """Request OFF, verify reported HVAC and retry at a bounded interval."""
        self._cancel()
        self.commanded = "off"
        self.reason = reason
        if not self.available:
            self.status = "Waiting for physical heater; OFF required"
            self.notify()
            return
        if self.physical.state == "off":
            if self._off_attempts:
                self.log(f"Physical OFF confirmed after {self._off_attempts} request(s)")
            self._off_attempts = 0
            self._off_retry_at = None
            self.status = "Off confirmed"
            self.notify()
            return
        now = dt_util.utcnow()
        if self._off_retry_at and now < self._off_retry_at:
            self.status = "OFF requested; awaiting physical confirmation"
            self._unsub_timer = async_call_later(
                self.hass, max(0.05, (self._off_retry_at - now).total_seconds()), self._on_timer
            )
            self.notify()
            return
        self._off_attempts += 1
        self._off_retry_at = now + timedelta(seconds=10)
        self.log(
            f"OFF request #{self._off_attempts}: {reason}; "
            f"physical HVAC currently {self.physical.state}"
        )
        await self._service("set_hvac_mode", hvac_mode="off")
        self.status = "OFF requested; awaiting physical confirmation"
        self._unsub_timer = async_call_later(self.hass, 10, self._on_timer)
        self.notify()

    async def _sync_eco(self):
        self._off_retry_at = None
        self._off_attempts = 0
        # Eco is a physical preset. Do not force AUTO: that can cancel Eco.
        if not self._supports("preset_modes", "eco"):
            raise ValueError("Physical ECO preset not available")
        if not self._eco_requested:
            await self._service("set_preset_mode", preset_mode="eco")
            self._eco_requested = True
            self.log("Sent physical ECO preset request (no HVAC AUTO or setpoint command)")
        self.commanded = "unknown"
        self.status = "Eco passthrough"
        self.reason = "Physical Eurom controls power"

    async def _sync_comfort(self, power):
        self._off_retry_at = None
        self._off_attempts = 0
        # Do not force HVAC HEAT or Comfort preset: fan selection may imply manual.
        if not self._supports("fan_modes", power):
            raise ValueError(f"Physical fan mode {power} not available")
        if self._force_apply or self.actual_power != power:
            self.log(f"Sending physical fan command: {power} (previous={self.actual_power})")
            await self._service("set_fan_mode", fan_mode=power)
            self._awaiting_fan = power
            # Some integrations publish the state during the blocking service call.
            if self.actual_power == power:
                self.log(f"Physical fan reports requested value: {power}")
                self._last_confirmed_fan = power
                self._awaiting_fan = None
        else:
            self.log(f"Physical fan already reports {power}; no command", "detail")
        self.commanded = power
        self._force_apply = False
        self.status = f"Heating requested: {power}"
        self.reason = f"Stable demand; delta {self.delta:+.2f} C"

    async def evaluate(self):
        if not self._startup_ready:
            self.status = "Waiting for Home Assistant startup"
            self.notify()
            return
        if self.feedback.pending and self.mode != "off" and (
            self.delta is None or self.delta > -self.values["max_overshoot"]
        ):
            self.log("Evaluation deferred: physical change group pending", "detail")
            self._schedule_deferred()
            return
        async with self._lock:
            self._cancel(clear=False)
            if not self.available:
                self.status = "Waiting for physical heater"
                self.notify()
                return
            if self._reconciling:
                return
            self._reconciling = True
            try:
                d = self.delta
                if d is None:
                    self.status = "Waiting for temperature"
                    self.notify()
                    return
                # In passthrough: never reconcile modes/presets/fan/setpoint.
                # Only the overshoot safety may override the physical heater.
                if not self.power_control_enabled:
                    if float(self.current) >= self.target + self.values["max_overshoot"]:
                        await self._apply_off("Overshoot safety in passthrough")
                    else:
                        self.status = "1:1 passthrough"
                    return
                # Overshoot is checked before any mode/preset or fan command.
                if float(self.current) >= self.target + self.values["max_overshoot"]:
                    await self._apply_off(f"Overshoot safety: {self.current} >= {self.target} + {self.values['max_overshoot']} C")
                    return
                if not self.heating_permitted:
                    await self._apply_off("Virtual HVAC off / heating not permitted")
                    return
                if self.preset == "eco":
                    self._cancel()
                    await self._sync_eco()
                    return
                if d <= 0 or self.fan == "off":
                    await self._apply_off("Setpoint reached or virtual fan Off")
                    return
                # Virtual setpoint is internal only; never send it in power-control mode.
                desired = self._desired(d)
                self.log(f"Evaluate delta={d:+.2f}, mode={self.mode}, fan={self.fan}, current={self.commanded}, desired={desired}", "debug")
                if desired == "off":
                    await self._apply_off("Below restart hysteresis threshold")
                    return
                if desired == self.commanded and not self._resync and not self._force_apply:
                    if self.actual_power == desired:
                        self._cancel()
                        self.status = f"Holding {desired}"
                        return
                    # Physical fan drift: request a new stable candidate.
                    self.log(f"Physical fan drift: expected {desired}, reported {self.actual_power}", "detail")
                now = dt_util.utcnow()
                if self.pending != desired or self.deadline is None:
                    self.pending = desired
                    self.deadline = now if self._force_apply else now + timedelta(seconds=self.values["delay"])
                    self.log(f"Waiting for {desired}: delta {d:+.2f} C; delay {self.values['delay']:.0f} s", "detail")
                if now >= self.deadline:
                    self.pending = self.deadline = None
                    await self._sync_comfort(desired)
                    self._resync = False
                    self.log(f"Requested {desired}; delta {d:+.2f} C (await physical feedback)")
                    return
                self.status = f"Waiting for {desired}"
                self.reason = f"Stable demand required for {self.values['delay']:.0f} s"
                self._unsub_timer = async_call_later(self.hass, max(0.05, (self.deadline - now).total_seconds()), self._on_timer)
            except Exception as exc:
                self.status = "Command failed"
                self.reason = str(exc)
                self._resync = True
                self.log(f"Synchronization failed: {exc}", error=True)
                # Retry only after a delay; never hammer an unavailable device.
                self._unsub_timer = async_call_later(self.hass, 30, self._on_timer)
            finally:
                self._reconciling = False
                self.notify()

    async def retry_command(self, field, value):
        if not self.available or not self.power_control_enabled:
            return
        if field == "hvac_mode" and value == "off":
            return  # Existing OFF retry timer is authoritative (10 seconds).
        if field == "fan_mode" and self.mode != "off" and self.preset == "comfort" and self.delta is not None and self.delta > 0:
            async with self._lock:
                if self.physical_value(field) != value:
                    try:
                        await self._service("set_fan_mode", fan_mode=value)
                    except Exception as exc:
                        self.log(f"Fan retry failed: {exc}", error=True)
            return
        if field == "preset_mode" and value == "eco" and self.preset == "eco" and self.mode != "off":
            async with self._lock:
                if self.physical_value(field) != value:
                    try:
                        await self._service("set_preset_mode", preset_mode=value)
                    except Exception as exc:
                        self.log(f"Eco retry failed: {exc}", error=True)

    async def apply_external(self, field, value, defer_evaluate=False):
        if field == "temperature":
            try:
                target = float(value)
            except (TypeError, ValueError):
                return
            if abs(target - self.target) < 0.05:
                return
            self.target = target
            await self.save()
            self.log(f"Physical setpoint adopted: {target}; preserving {self.preset} preset")
            # In Comfort a setpoint change can put Eurom in AUTO; restore fan.
            if self.preset == "comfort" and self.mode != "off":
                self._force_apply = True
                self._resync = True
            if not defer_evaluate:
                await self.evaluate()
        elif field == "fan_mode" and value in ("auto", "off", "low", "medium", "high"):
            if value == self.fan:
                return
            self.fan = value
            self._update_fan_expiry()
            await self.save()
            self.log(f"Physical fan override adopted: {value}")
            if not defer_evaluate:
                await self.evaluate()
        elif field == "hvac_mode" and value == "off":
            # Only explicit external OFF may change the virtual HVAC mode.
            # Physical HEAT/AUTO are not mapped to virtual HEAT/AUTO.
            if self.mode == "off":
                return
            self.mode = "off"
            self._external_off_latched = True
            self._cancel()
            await self.save()
            self.log("Physical heater switched off externally; virtual HVAC -> off")
            self.notify()

    async def set_physical_override(self, enabled):
        self.physical_override_enabled = bool(enabled)
        if not enabled:
            self.feedback.cancel_external()
        await self.save()
        self.log(f"Physical Setpoint Override Enabled -> {enabled}")
        self.notify()

    async def set_climate_request(self, *, hvac_mode=None, temperature=None):
        """Apply a combined standard climate request as one virtual state change.

        Public HVAC state is never derived from the physical Eurom. Internal
        Comfort power selection remains the same for public Heat and Auto.
        """
        if temperature is None and hvac_mode is None:
            return
        if hvac_mode is not None:
            hvac_mode = public_mode(hvac_mode)
        if hvac_mode is not None:
            self.feedback.cancel_external()
            self.mode = hvac_mode
            self._external_off_latched = False
            self._resync = True
        if temperature is not None:
            self.target = float(temperature)
        self._cancel()
        await self.save()
        self.log(f"Virtual climate request: HVAC={self.mode}, target={self.target}")
        self.notify()
        if not self.power_control_enabled:
            if hvac_mode is not None:
                await self._forward_passthrough("set_hvac_mode", hvac_mode=hvac_mode)
            if temperature is not None:
                await self._forward_passthrough("set_temperature", temperature=self.target)
        else:
            await self.evaluate()

    async def set_mode(self, value):
        value = public_mode(value)
        self.feedback.cancel_external()
        self.mode = value
        self._external_off_latched = False
        self._resync = True
        self._cancel()
        await self.save()
        self.log(f"Virtual HVAC -> {value}")
        self.notify()
        if not self.power_control_enabled:
            await self._forward_passthrough("set_hvac_mode", hvac_mode=value)
        else:
            await self.evaluate()

    async def set_preset(self, value):
        if value not in ("eco", "comfort"):
            raise ValueError(value)
        self.preset = value
        self._resync = True
        self.commanded = "unknown"
        self._eco_requested = False
        self._force_apply = self.power_control_enabled
        self._cancel()
        await self.save()
        self.log(f"Virtual preset -> {value}")
        if not self.power_control_enabled:
            await self._forward_passthrough("set_preset_mode", preset_mode=value)
        else:
            await self.evaluate()

    async def set_fan(self, value):
        if value not in MANUAL_POWERS:
            raise ValueError(value)
        self.fan = value
        self._update_fan_expiry()
        self._cancel()
        await self.save()
        self.log(f"Virtual fan -> {value}")
        if not self.power_control_enabled:
            await self._forward_passthrough("set_fan_mode", fan_mode=value)
        else:
            await self.evaluate()

    def _update_fan_expiry(self):
        """A manual power stage is temporary: it falls back to automatic."""
        self._cancel_fan_expiry()
        minutes = self.values.get("manual_expiry", 0)
        if self.fan == "auto" or not minutes or not self.power_control_enabled:
            self.fan_expires = None
            return
        self._schedule_fan_expiry(dt_util.utcnow() + timedelta(minutes=minutes))

    def _schedule_fan_expiry(self, when):
        self._cancel_fan_expiry()
        self.fan_expires = when
        delay = max(0.05, (when - dt_util.utcnow()).total_seconds())
        self._fan_expiry_timer = async_call_later(self.hass, delay, self._on_fan_expired)

    def _cancel_fan_expiry(self):
        if self._fan_expiry_timer:
            self._fan_expiry_timer()
            self._fan_expiry_timer = None

    @callback
    def _on_fan_expired(self, now):
        self._fan_expiry_timer = None
        self.fan_expires = None
        if self.fan == "auto":
            return
        self.log(f"Manual power {self.fan} expired; back to automatic")
        self.hass.async_create_task(self.set_fan("auto"))

    async def set_operating_mode(self, value):
        """Band (custom power), Eco of the Eurom, or 1:1 passthrough."""
        if value not in OPERATING_MODES:
            raise ValueError(value)
        if value == self.operating_mode:
            return
        if value == "passthrough":
            await self.set_power_control(False)
            return
        if not self.power_control_enabled:
            await self.set_power_control(True)
        wanted = "eco" if value == "eco" else "comfort"
        if self.preset != wanted:
            await self.set_preset(wanted)

    async def set_target(self, value):
        self.target = float(value)
        self._cancel()
        await self.save()
        self.notify()
        if not self.power_control_enabled:
            await self._forward_passthrough("set_temperature", temperature=self.target)
        else:
            await self.evaluate()

    async def set_value(self, key, value):
        new = dict(self.values)
        new[key] = float(value)
        if new["high"] <= new["medium"]:
            raise ValueError("High threshold must exceed medium threshold")
        self.values = new
        await self.save()
        self.log(f"Setting {key} -> {value}; reevaluation queued", "detail")
        self.notify()
        # Safety-related changes bypass debounce; never defer required OFF.
        if key == "max_overshoot" and self.delta is not None and self.delta <= -self.values["max_overshoot"]:
            await self.evaluate()
            return
        if key == "feedback_delay":
            return  # Affects future monitor windows; does not restart active ones.
        if key == "manual_expiry":
            self._update_fan_expiry()
            await self.save()
            return
        if self._settings_timer:
            self._settings_timer()
        self._settings_timer = async_call_later(self.hass, 1.5, self._settings_due)

    @callback
    def _settings_due(self, now):
        self._settings_timer = None
        self.log("Settings settled: recalculating desired power", "detail")
        self.hass.async_create_task(self.evaluate())

    async def _forward_passthrough(self, service, **kwargs):
        if not self.available:
            self.status = "Waiting for physical heater"
            self.reason = "Passthrough command not sent: physical heater unavailable"
            self.notify()
            return
        try:
            await self._service(service, **kwargs)
            self.log(f"1:1 forwarded {service}: {kwargs}")
        except Exception as exc:
            self.status = "Command failed"
            self.reason = str(exc)
            self.log(f"1:1 command failed: {exc}", error=True)
        self.notify()

    async def set_power_control(self, enabled):
        enabled = bool(enabled)
        if self.power_control_enabled == enabled:
            return
        self.power_control_enabled = enabled
        self.feedback.stop()
        self._cancel()
        self._eco_requested = False
        self._resync = True
        self.commanded = "unknown"
        self._force_apply = enabled
        self._awaiting_fan = None
        if not enabled:
            self._mirror_physical()
        await self.save()
        self.log(f"Power Control Enabled -> {enabled}")
        if enabled:
            await self.evaluate()
        self.notify()

    async def set_log_level(self, value):
        if value not in LEVELS:
            raise ValueError(value)
        self.log_level = value
        await self.save()
        self.log(f"Logging level -> {value}")
        self.notify()
