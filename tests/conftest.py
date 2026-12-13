"""Shared fixtures: a fake Eurom climate and a configured virtual climate."""
from __future__ import annotations

import pytest
from homeassistant.components.climate import (
    ClimateEntity,
    ClimateEntityFeature,
    HVACMode,
)
from homeassistant.const import UnitOfTemperature
from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component
from pytest_homeassistant.common import (
    MockConfigEntry,
    setup_test_component_platform,
)

from custom_components.virtual_climate_controller.const import CONF_HEATER_ENTITY, DOMAIN

PHYSICAL = "climate.eurom_heater"


ROOM_SENSOR = "sensor.test_room"


class FakeEurom(ClimateEntity):
    """Mimics the Eurom as observed in Home Assistant on 2026-12-07.

    - No hvac_action attribute.
    - Whole-degree current temperature, target step 1.
    - fan_modes off/low/medium/high; Medium/High switch the heater on from off.
    - HVAC off also reports fan_mode off (firmware side effect).
    - Setting a temperature moves the heater to firmware Auto.
    """

    _attr_name = "eurom_heater"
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

    def __init__(self) -> None:
        self._attr_hvac_mode = HVACMode.OFF
        self._attr_fan_mode = "off"
        self._attr_preset_mode = "comfort"
        self._attr_current_temperature = 17
        self._attr_target_temperature = 21
        self.low_starts = True
        self.report_delay = 0.0  # seconds before the cloud reports a command
        self.calls: list[tuple[str, object]] = []

    def _report(self) -> None:
        if not self.report_delay:
            self.async_write_ha_state()
            return
        from homeassistant.core import callback
        from homeassistant.helpers.event import async_call_later

        @callback
        def _write(_now) -> None:
            self.async_write_ha_state()

        async_call_later(self.hass, self.report_delay, _write)

    def set_room(self, value: float, *, sensor: bool = True) -> None:
        """Set the Eurom reading; by default the test room sensor follows it,
        so tests that are not about the heater lead see reading == room."""
        self._attr_current_temperature = value
        self.async_write_ha_state()
        if sensor:
            self.hass.states.async_set(ROOM_SENSOR, str(value),
                                       {"device_class": "temperature", "unit_of_measurement": "°C"})

    async def async_set_hvac_mode(self, hvac_mode: HVACMode) -> None:
        self.calls.append(("hvac_mode", str(hvac_mode)))
        self._attr_hvac_mode = hvac_mode
        if hvac_mode == HVACMode.OFF:
            self._attr_fan_mode = "off"
        self._report()

    async def async_set_fan_mode(self, fan_mode: str) -> None:
        self.calls.append(("fan_mode", fan_mode))
        self._attr_fan_mode = fan_mode
        if self._attr_hvac_mode == HVACMode.OFF and (
            fan_mode in ("medium", "high") or (fan_mode == "low" and self.low_starts)
        ):
            self._attr_hvac_mode = HVACMode.HEAT
        self._report()

    async def async_set_temperature(self, **kwargs) -> None:
        self.calls.append(("temperature", kwargs.get("temperature")))
        self._attr_target_temperature = kwargs["temperature"]
        if self._attr_hvac_mode != HVACMode.OFF:
            self._attr_hvac_mode = HVACMode.AUTO
        self._report()

    async def async_set_preset_mode(self, preset_mode: str) -> None:
        self.calls.append(("preset_mode", preset_mode))
        self._attr_preset_mode = preset_mode
        self._report()


@pytest.fixture
async def eurom(hass: HomeAssistant) -> FakeEurom:
    entity = FakeEurom()
    setup_test_component_platform(hass, "climate", [entity])
    assert await async_setup_component(hass, "climate", {"climate": {"platform": "test"}})
    await hass.async_block_till_done()
    assert hass.states.get(PHYSICAL) is not None
    return entity


SETPOINT_PHYSICAL = "climate.cv_thermostaat"


class FakeSetpointThermostat(ClimateEntity):
    """A plain Heat/Off + setpoint climate device (e.g. a CV thermostat).

    Unlike FakeEurom, no fan modes, no presets, no firmware side effects:
    just the two fields a setpoint backend drives.
    """

    _attr_should_poll = False
    _attr_hvac_modes = [HVACMode.HEAT, HVACMode.OFF]
    _attr_target_temperature_step = 0.5
    _attr_min_temp = 5
    _attr_max_temp = 30
    _attr_temperature_unit = UnitOfTemperature.CELSIUS
    _attr_supported_features = ClimateEntityFeature.TARGET_TEMPERATURE

    def __init__(self, name: str = "cv_thermostaat") -> None:
        self._attr_name = name
        self._attr_hvac_mode = HVACMode.OFF
        self._attr_current_temperature = 18
        self._attr_target_temperature = 18
        self.calls: list[tuple[str, object]] = []

    async def async_set_hvac_mode(self, hvac_mode: HVACMode) -> None:
        self.calls.append(("hvac_mode", str(hvac_mode)))
        self._attr_hvac_mode = hvac_mode
        self.async_write_ha_state()

    async def async_set_temperature(self, **kwargs) -> None:
        self.calls.append(("temperature", kwargs.get("temperature")))
        self._attr_target_temperature = kwargs["temperature"]
        self.async_write_ha_state()


@pytest.fixture
async def setpoint_thermostat(hass: HomeAssistant) -> FakeSetpointThermostat:
    entity = FakeSetpointThermostat()
    setup_test_component_platform(hass, "climate", [entity])
    assert await async_setup_component(hass, "climate", {"climate": {"platform": "test"}})
    await hass.async_block_till_done()
    assert hass.states.get(SETPOINT_PHYSICAL) is not None
    return entity


CV_ZONE_PHYSICALS = ["climate.cv_kraan_1", "climate.cv_kraan_2"]


@pytest.fixture
async def cv_zone_valves(hass: HomeAssistant) -> list[FakeSetpointThermostat]:
    entities = [FakeSetpointThermostat(name="cv_kraan_1"), FakeSetpointThermostat(name="cv_kraan_2")]
    setup_test_component_platform(hass, "climate", entities)
    assert await async_setup_component(hass, "climate", {"climate": {"platform": "test"}})
    await hass.async_block_till_done()
    for source in CV_ZONE_PHYSICALS:
        assert hass.states.get(source) is not None
    return entities


@pytest.fixture
async def controller(hass: HomeAssistant, eurom: FakeEurom):
    hass.states.async_set(ROOM_SENSOR, str(eurom.current_temperature),
                          {"device_class": "temperature", "unit_of_measurement": "°C"})
    entry = MockConfigEntry(domain=DOMAIN, data={CONF_HEATER_ENTITY: PHYSICAL}, title="Virtual Eurom",
                            options={"room_sensors": [{"entity_id": ROOM_SENSOR}]})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    ctrl = hass.data[DOMAIN][entry.entry_id]
    # Values from the live installation on 2026-12-07.
    ctrl.values.update({"medium": 0.5, "high": 1.5, "hysteresis": 0.5, "delay": 10.0,
                        "max_overshoot": 2.0, "feedback_delay": 2.0})
    return ctrl


VIRTUAL = "climate.virtual_eurom"


class FakeSHC:
    """Calls the virtual thermostat the way Smart Heating Control does.

    Observed in the live history (2026-12-06/07): SHC only uses
    climate.set_hvac_mode with heat and climate.set_temperature with a
    schedule level (for example 7, 17 or 19). It never uses presets or fan
    modes. Its on-mode comes from SHC's util.heat_mode (v2.7.1): Heat when the
    thermostat offers it, else Auto. Since 0.8.0b8 VCC offers only Off and
    Auto, so SHC sends Auto.
    """

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    def on_mode(self) -> str:
        modes = self.hass.states.get(VIRTUAL).attributes.get("hvac_modes", [])
        return "heat" if "heat" in modes else "auto"

    async def heat(self) -> None:
        await self.hass.services.async_call(
            "climate", "set_hvac_mode", {"entity_id": VIRTUAL, "hvac_mode": self.on_mode()}, blocking=True
        )

    async def level(self, temperature: float) -> None:
        await self.hass.services.async_call(
            "climate", "set_temperature", {"entity_id": VIRTUAL, "temperature": temperature}, blocking=True
        )

    async def heat_to(self, temperature: float) -> None:
        await self.hass.services.async_call(
            "climate",
            "set_temperature",
            {"entity_id": VIRTUAL, "temperature": temperature, "hvac_mode": self.on_mode()},
            blocking=True,
        )


@pytest.fixture
def shc(hass: HomeAssistant) -> FakeSHC:
    return FakeSHC(hass)
