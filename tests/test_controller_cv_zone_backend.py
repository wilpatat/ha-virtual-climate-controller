"""End-to-end: a config entry using the cv_zone backend, through Controller.

Complements tests/test_cv_zone_backend.py (which tests CvZoneBackend in
isolation): this proves Controller.evaluate() dispatches to it for a
backend_type=cv_zone entry, sending the same target to every valve in the
zone independently, while leaving the Eurom/stage and setpoint paths
untouched.
"""
from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry

from custom_components.virtual_climate_controller.const import (
    BACKEND_CV_ZONE,
    CONF_BACKEND_TYPE,
    CONF_HEATER_ENTITY,
    CONF_ZONE_ENTITIES,
    DOMAIN,
)

from .conftest import CV_ZONE_PHYSICALS, FakeSetpointThermostat


async def _setup_cv_zone_entry(hass: HomeAssistant):
    entry = MockConfigEntry(
        domain=DOMAIN,
        data={
            CONF_HEATER_ENTITY: CV_ZONE_PHYSICALS[0],
            CONF_ZONE_ENTITIES: CV_ZONE_PHYSICALS,
            CONF_BACKEND_TYPE: BACKEND_CV_ZONE,
        },
        title="Virtual CV zone",
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return hass.data[DOMAIN][entry.entry_id]


async def test_cv_zone_entry_sends_target_to_every_valve(
    hass: HomeAssistant, cv_zone_valves: list[FakeSetpointThermostat]
):
    ctrl = await _setup_cv_zone_entry(hass)
    ctrl.mode = "auto"
    ctrl.target = 19  # below the fakes' starting current_temperature (18 < 19: heat)
    await ctrl.evaluate()
    await hass.async_block_till_done()

    for valve in cv_zone_valves:
        assert ("hvac_mode", "heat") in valve.calls
        assert ("temperature", 19) in valve.calls


async def test_cv_zone_entry_turns_off_every_valve_when_mode_off(
    hass: HomeAssistant, cv_zone_valves: list[FakeSetpointThermostat]
):
    ctrl = await _setup_cv_zone_entry(hass)
    ctrl.mode = "auto"
    ctrl.target = 19
    await ctrl.evaluate()
    await hass.async_block_till_done()
    for valve in cv_zone_valves:
        valve.calls.clear()

    ctrl.mode = "off"
    await ctrl.evaluate()
    await hass.async_block_till_done()

    for valve in cv_zone_valves:
        assert ("hvac_mode", "off") in valve.calls


async def test_cv_zone_entry_does_not_resend_same_target(
    hass: HomeAssistant, cv_zone_valves: list[FakeSetpointThermostat]
):
    ctrl = await _setup_cv_zone_entry(hass)
    ctrl.mode = "auto"
    ctrl.target = 19
    await ctrl.evaluate()
    await hass.async_block_till_done()
    for valve in cv_zone_valves:
        valve.calls.clear()

    await ctrl.evaluate()
    await hass.async_block_till_done()
    for valve in cv_zone_valves:
        assert valve.calls == []
