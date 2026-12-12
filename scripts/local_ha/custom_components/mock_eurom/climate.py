"""A climate entity that behaves like the Eurom heater seen on 2026-12-07.

Mirrors tests/conftest.py's FakeEurom so the local test Home Assistant
(docs/LOCAL_HA.md) reacts to Virtual Climate Controller the same way the
real heater does: no hvac_action, whole-degree current temperature, fan
modes off/low/medium/high, Medium/High switch the heater on from off, and
HVAC off also reports fan_mode off.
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

CONF_LOW_STARTS = "low_starts"

PLATFORM_SCHEMA = CLIMATE_PLATFORM_SCHEMA.extend(
    {
        vol.Optional(CONF_NAME, default="Mock Eurom kachel"): cv.string,
        vol.Optional(CONF_LOW_STARTS, default=True): cv.boolean,
    }
)


async def async_setup_platform(hass, config, async_add_entities, discovery_info=None):
    async_add_entities([MockEurom(config[CONF_NAME], config[CONF_LOW_STARTS])])


class MockEurom(ClimateEntity):
    _attr_should_poll = False
    _attr_hvac_modes = [HVACMode.HEAT, HVACMode.AUTO, HVACMode.OFF]
    _attr_fan_modes = ["off", "low", "medium", "high"]
    _attr_preset_modes = ["comfort", "eco"]
    _attr_target_temperature_step = 1
    _attr_min_temp = 0
    _attr_max_temp = 37
    _attr_temperature_unit = UnitOfTemperature.CELSIUS
    _attr_supported_features = (
        ClimateEntityFeature.TARGET_TEMPERATURE
        | ClimateEntityFeature.FAN_MODE
        | ClimateEntityFeature.PRESET_MODE
        | ClimateEntityFeature.TURN_ON
        | ClimateEntityFeature.TURN_OFF
    )

    def __init__(self, name: str, low_starts: bool) -> None:
        self._attr_name = name
        self._attr_unique_id = f"mock_eurom_{name.lower().replace(' ', '_')}"
        self._attr_hvac_mode = HVACMode.OFF
        self._attr_fan_mode = "off"
        self._attr_preset_mode = "comfort"
        self._attr_current_temperature = 17
        self._attr_target_temperature = 21
        self.low_starts = low_starts

    async def async_set_hvac_mode(self, hvac_mode: HVACMode) -> None:
        self._attr_hvac_mode = hvac_mode
        if hvac_mode == HVACMode.OFF:
            self._attr_fan_mode = "off"
        self.async_write_ha_state()

    async def async_set_fan_mode(self, fan_mode: str) -> None:
        self._attr_fan_mode = fan_mode
        if self._attr_hvac_mode == HVACMode.OFF and (
            fan_mode in ("medium", "high") or (fan_mode == "low" and self.low_starts)
        ):
            self._attr_hvac_mode = HVACMode.HEAT
        self.async_write_ha_state()

    async def async_set_temperature(self, **kwargs) -> None:
        if (temperature := kwargs.get("temperature")) is not None:
            self._attr_target_temperature = temperature
            if self._attr_hvac_mode != HVACMode.OFF:
                self._attr_hvac_mode = HVACMode.AUTO
        self.async_write_ha_state()

    async def async_set_preset_mode(self, preset_mode: str) -> None:
        self._attr_preset_mode = preset_mode
        self.async_write_ha_state()

    def set_current_temperature(self, value: float) -> None:
        """Used by the mock room sensor to move the heater's own reading too."""
        self._attr_current_temperature = round(value)
        self.async_write_ha_state()
