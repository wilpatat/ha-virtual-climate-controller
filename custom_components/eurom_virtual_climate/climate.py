"""Virtual climate entity: a plain heating thermostat for Smart Heating Control.

Off, Heat and Auto, a target temperature, the current temperature and an honest
hvac_action, like any heating thermostat. The fan mode is Manual power
(auto lets VCC choose the stage); Smart Heating Control does not use fan modes.
Operating mode (learning, band, Eco, passthrough) stays a separate setting.
"""
from homeassistant.components.climate import (
    ClimateEntity,
    ClimateEntityFeature,
    HVACAction,
    HVACMode,
)
from homeassistant.const import PRECISION_TENTHS, UnitOfTemperature
from homeassistant.core import callback

from .const import DOMAIN
from .controller import MANUAL_POWERS

HEATING_STAGES = ("low", "medium", "high")


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([VirtualClimate(hass.data[DOMAIN][entry.entry_id])])


class VirtualClimate(ClimateEntity):
    _attr_should_poll = False
    _attr_supported_features = (
        ClimateEntityFeature.TARGET_TEMPERATURE
        | ClimateEntityFeature.TURN_ON
        | ClimateEntityFeature.TURN_OFF
        | ClimateEntityFeature.FAN_MODE
    )
    _attr_hvac_modes = [HVACMode.OFF, HVACMode.HEAT, HVACMode.AUTO]
    _attr_fan_modes = list(MANUAL_POWERS)
    _attr_temperature_unit = UnitOfTemperature.CELSIUS

    def __init__(self, ctrl):
        self.ctrl = ctrl
        self._attr_name = ctrl.name
        self._attr_unique_id = f"{DOMAIN}_{ctrl.source}"
        self._attr_device_info = {
            "identifiers": {(DOMAIN, ctrl.entry.entry_id)},
            "name": ctrl.name,
            "manufacturer": "Custom",
            "model": "Virtual Climate",
        }

    async def async_added_to_hass(self):
        self.async_on_remove(self.ctrl.subscribe(self._updated))

    @callback
    def _updated(self):
        self.async_write_ha_state()

    @property
    def available(self):
        # The thermostat stays operable; an offline Eurom is shown in diagnostics.
        return True

    @property
    def hvac_mode(self):
        return {"heat": HVACMode.HEAT, "auto": HVACMode.AUTO}.get(self.ctrl.mode, HVACMode.OFF)

    @property
    def hvac_action(self):
        """Off when switched off; Heating only while the Eurom reports a heating stage."""
        if self.ctrl.mode == "off":
            return HVACAction.OFF
        physical = self.ctrl.physical
        if not self.ctrl.available or physical is None or physical.state == "off":
            return HVACAction.IDLE
        reported = physical.attributes.get("hvac_action")
        if reported in ("heating", "idle", "off"):
            return HVACAction.HEATING if reported == "heating" else HVACAction.IDLE
        return HVACAction.HEATING if self.ctrl.actual_power in HEATING_STAGES else HVACAction.IDLE

    @property
    def extra_state_attributes(self):
        physical = self.ctrl.physical
        reported = physical.attributes.get("hvac_action") if physical else None
        return {
            "operating_mode": self.ctrl.operating_mode,
            "manual_power": self.ctrl.fan,
            "hand_control_until": self.ctrl.hold_until.isoformat() if self.ctrl.hold_until else None,
            "room_temperature_source": self.ctrl.measurement.room_source,
            "heater_reading": self.ctrl.current,
            "physical_hvac_mode": physical.state if physical else None,
            "heating_feedback_source": (
                "physical_hvac_action"
                if reported in ("heating", "idle", "off")
                else "physical_fan_stage"
            ),
        }

    @property
    def fan_mode(self):
        return self.ctrl.fan

    async def async_set_fan_mode(self, fan_mode):
        await self.ctrl.set_fan(fan_mode)

    @property
    def current_temperature(self):
        room = self.ctrl.room_temperature
        return round(room, 1) if room is not None else None

    @property
    def target_temperature(self):
        return self.ctrl.target

    def _physical_attr(self, key, default):
        state = self.ctrl.physical
        return state.attributes.get(key, default) if state else default

    @property
    def target_temperature_step(self):
        # In passthrough the target goes to the Eurom, so use its step.
        # Otherwise the target is internal only and half degrees are allowed.
        if not self.ctrl.power_control_enabled:
            return self._physical_attr("target_temp_step", 1.0)
        return 0.5

    @property
    def precision(self):
        # The room temperature is estimated or averaged to a tenth of a degree.
        return PRECISION_TENTHS

    @property
    def min_temp(self):
        return self._physical_attr("min_temp", 5)

    @property
    def max_temp(self):
        return self._physical_attr("max_temp", 35)

    async def async_set_temperature(self, **kwargs):
        temperature = kwargs.get("temperature")
        mode = kwargs.get("hvac_mode")
        if temperature is None and mode is None:
            return
        await self.ctrl.set_climate_request(
            temperature=temperature,
            hvac_mode=str(mode) if mode is not None else None,
        )

    async def async_set_hvac_mode(self, hvac_mode):
        await self.ctrl.set_mode(str(hvac_mode))

    async def async_turn_on(self):
        await self.ctrl.set_mode("heat")

    async def async_turn_off(self):
        await self.ctrl.set_mode("off")
