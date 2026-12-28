"""A climate entity that behaves like an electric floor-heating thermostat.

Heat/Off plus a target temperature, presets manual/eco/program (the device's
own schedule can take over when it is not on manual), and a reading of its own.
Limits and step follow the real thermostat type (7-25 degrees, 0.5 steps).
Only for the local test Home Assistant (docs/LOCAL_HA.md); the automated tests
use the same shape through tests/conftest.py.
"""
from __future__ import annotations

import voluptuous as vol

from homeassistant.components.climate import (
    PLATFORM_SCHEMA as CLIMATE_PLATFORM_SCHEMA,
    ClimateEntity,
    ClimateEntityFeature,
    HVACAction,
    HVACMode,
)
from homeassistant.const import CONF_NAME, UnitOfTemperature
from homeassistant.helpers import entity_platform
import homeassistant.helpers.config_validation as cv

PLATFORM_SCHEMA = CLIMATE_PLATFORM_SCHEMA.extend(
    {vol.Optional(CONF_NAME, default="Mock elektrische thermostaat"): cv.string}
)

SERVICE_SET_CURRENT_TEMPERATURE = "set_current_temperature"


async def async_setup_platform(hass, config, async_add_entities, discovery_info=None):
    async_add_entities([MockElectricThermostat(config[CONF_NAME])])

    platform = entity_platform.async_get_current_platform()
    platform.async_register_entity_service(
        SERVICE_SET_CURRENT_TEMPERATURE,
        {vol.Required("value"): vol.Coerce(float)},
        "set_current_temperature",
    )


class MockElectricThermostat(ClimateEntity):
    _attr_should_poll = False
    _attr_hvac_modes = [HVACMode.HEAT, HVACMode.OFF]
    _attr_target_temperature_step = 0.5
    _attr_min_temp = 7
    _attr_max_temp = 25
    _attr_temperature_unit = UnitOfTemperature.CELSIUS
    _attr_preset_modes = ["manual", "eco", "program"]
    _attr_supported_features = (
        ClimateEntityFeature.TARGET_TEMPERATURE | ClimateEntityFeature.PRESET_MODE
    )

    def __init__(self, name: str) -> None:
        self._attr_name = name
        self._attr_unique_id = f"mock_electric_thermostat_{name.lower().replace(' ', '_')}"
        self._attr_hvac_mode = HVACMode.OFF
        self._attr_hvac_action = HVACAction.OFF
        self._attr_preset_mode = "manual"
        self._attr_current_temperature = 17
        self._attr_target_temperature = 15

    def _update_action(self) -> None:
        # Simple stand-in for the real relay: heating while on and below the setpoint.
        if self._attr_hvac_mode == HVACMode.OFF:
            self._attr_hvac_action = HVACAction.OFF
        elif self._attr_current_temperature < self._attr_target_temperature:
            self._attr_hvac_action = HVACAction.HEATING
        else:
            self._attr_hvac_action = HVACAction.IDLE

    async def async_set_hvac_mode(self, hvac_mode: HVACMode) -> None:
        self._attr_hvac_mode = hvac_mode
        self._update_action()
        self.async_write_ha_state()

    async def async_set_temperature(self, **kwargs) -> None:
        if (temperature := kwargs.get("temperature")) is not None:
            self._attr_target_temperature = temperature
            self._update_action()
            self.async_write_ha_state()

    async def async_set_preset_mode(self, preset_mode: str) -> None:
        self._attr_preset_mode = preset_mode
        self.async_write_ha_state()

    async def set_current_temperature(self, value: float) -> None:
        """Async on purpose: entity services run sync methods in an executor thread,
        and async_write_ha_state() must run on the event loop."""
        self._attr_current_temperature = round(value, 1)
        self._update_action()
        self.async_write_ha_state()
