"""End-to-end: a config entry using the setpoint backend, through Controller.

Complements tests/test_setpoint_backend.py (which tests SetpointBackend in
isolation): this proves Controller.evaluate() actually dispatches to it for
a backend_type=setpoint entry, while leaving the Eurom/stage path (the
existing 180 tests) untouched.
"""
from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry

from custom_components.virtual_climate_controller.const import (
    BACKEND_SETPOINT,
    CONF_BACKEND_TYPE,
    CONF_HEATER_ENTITY,
    DOMAIN,
)

from .conftest import SETPOINT_PHYSICAL, FakeSetpointThermostat


async def _setup_setpoint_entry(hass: HomeAssistant):
    entry = MockConfigEntry(
        domain=DOMAIN,
        data={CONF_HEATER_ENTITY: SETPOINT_PHYSICAL, CONF_BACKEND_TYPE: BACKEND_SETPOINT},
        title="Virtual CV thermostaat",
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return hass.data[DOMAIN][entry.entry_id]


async def test_setpoint_entry_turns_on_and_sends_target(
    hass: HomeAssistant, setpoint_thermostat: FakeSetpointThermostat
):
    ctrl = await _setup_setpoint_entry(hass)
    ctrl.mode = "auto"
    ctrl.target = 19  # below the fake thermostat's starting current_temperature (18 < 19: heat)
    await ctrl.evaluate()
    await hass.async_block_till_done()

    assert ("hvac_mode", "heat") in setpoint_thermostat.calls
    assert ("temperature", 19) in setpoint_thermostat.calls


async def test_setpoint_entry_turns_off_when_mode_off(
    hass: HomeAssistant, setpoint_thermostat: FakeSetpointThermostat
):
    ctrl = await _setup_setpoint_entry(hass)
    ctrl.mode = "auto"
    ctrl.target = 19
    await ctrl.evaluate()
    await hass.async_block_till_done()
    setpoint_thermostat.calls.clear()

    ctrl.mode = "off"
    await ctrl.evaluate()
    await hass.async_block_till_done()

    assert ("hvac_mode", "off") in setpoint_thermostat.calls


async def test_setpoint_entry_does_not_resend_same_target(
    hass: HomeAssistant, setpoint_thermostat: FakeSetpointThermostat
):
    ctrl = await _setup_setpoint_entry(hass)
    ctrl.mode = "auto"
    ctrl.target = 19
    await ctrl.evaluate()
    await hass.async_block_till_done()
    setpoint_thermostat.calls.clear()

    await ctrl.evaluate()
    await hass.async_block_till_done()
    assert setpoint_thermostat.calls == []
