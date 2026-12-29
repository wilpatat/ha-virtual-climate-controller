"""Eurom stage backend: the only code that sends commands to the physical heater.

It sends HVAC off, a fan stage or the Eco preset, never a setpoint (a setpoint
moves the Eurom to firmware Auto). Each command is registered with the
feedback monitor first, so its echo and side effects are not seen as manual.

Implements the `ActuatorBackend` contract (see backend.py) for a fan-mode,
stage-based device; mixed into `Controller` exactly as it always was under
its previous name `EuromCommands`.
"""
from datetime import timedelta

from homeassistant.util import dt as dt_util

from .timers import call_later as async_call_later


class StageBackend:
    """Mixin for the controller; uses its state (source, values, status, feedback)."""

    async def _service(self, service, **kwargs):
        # Register before calling HA, because the state may update synchronously.
        field = {"set_hvac_mode": "hvac_mode", "set_fan_mode": "fan_mode",
                 "set_preset_mode": "preset_mode", "set_temperature": "temperature"}.get(service)
        if field and self.power_control_enabled:
            self.feedback.command_sent(field, kwargs[field])
        # A CV zone has several valves; a 1:1 forwarded command is meant for all of them.
        targets = self.zone_entities if getattr(self, "zone_entities", None) else self.source
        try:
            await self.hass.services.async_call("climate", service, {"entity_id": targets, **kwargs}, blocking=True)
        except Exception:
            if field:
                self.feedback.commands.pop(field, None)
            raise

    def _supports(self, key, value):
        return bool(self.physical and value in (self.physical.attributes.get(key) or []))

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
        self.reason = "Physical heater controls power"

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
        if self.fan != "auto":
            self.reason = f"Manual stage {power}"
        elif getattr(self, "power_limit", None):
            self.reason = f"Held at {power} for the power limit"
        else:
            self.reason = f"Stable demand; delta {self.delta:+.2f} C"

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
