"""A climate entity that behaves like a plain CV thermostat: Heat/Off plus a
target temperature, no fan modes, no presets, no firmware side effects.

Mirrors tests/conftest.py's FakeSetpointThermostat, so the local test Home
Assistant (docs/LOCAL_HA.md) exercises VCC's setpoint backend the same way
the automated tests do.
"""
from __future__ import annotations

import voluptuous as vol

from homeassistant.components.climate import (
    PLATFORM_SCHEMA as CLIMATE_PLATFORM_SCHEMA,
    ClimateEntity,
    ClimateEntityFeature,
    HVACMode,
)
from homeassistant.const import CONF_NAME, UnitOfTemperature
import homeassistant.helpers.config_validation as cv

PLATFORM_SCHEMA = CLIMATE_PLATFORM_SCHEMA.extend(
    {vol.Optional(CONF_NAME, default="Mock CV thermostaat"): cv.string}
)


async def async_setup_platform(hass, config, async_add_entities, discovery_info=None):
    async_add_entities([MockSetpointThermostat(config[CONF_NAME])])


class MockSetpointThermostat(ClimateEntity):
    _attr_should_poll = False
    _attr_hvac_modes = [HVACMode.HEAT, HVACMode.OFF]
    _attr_target_temperature_step = 0.5
    _attr_min_temp = 5
    _attr_max_temp = 30
    _attr_temperature_unit = UnitOfTemperature.CELSIUS
    _attr_supported_features = ClimateEntityFeature.TARGET_TEMPERATURE

    def __init__(self, name: str) -> None:
        self._attr_name = name
        self._attr_unique_id = f"mock_setpoint_thermostat_{name.lower().replace(' ', '_')}"
        self._attr_hvac_mode = HVACMode.OFF
        self._attr_current_temperature = 18
        self._attr_target_temperature = 18

    async def async_set_hvac_mode(self, hvac_mode: HVACMode) -> None:
        self._attr_hvac_mode = hvac_mode
        self.async_write_ha_state()

    async def async_set_temperature(self, **kwargs) -> None:
        if (temperature := kwargs.get("temperature")) is not None:
            self._attr_target_temperature = temperature
            self.async_write_ha_state()

    def set_current_temperature(self, value: float) -> None:
        """Used by the mock room sensor to move the thermostat's own reading too."""
        self._attr_current_temperature = round(value, 1)
        self.async_write_ha_state()
