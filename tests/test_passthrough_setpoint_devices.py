"""1:1 passthrough on a valve or CV thermostat (setpoint and cv_zone backends).

Found live in the local test HA: a valve on "1-op-1 doorgeven" in a room with a
heater on "VCC regelt". evaluate() still sent VCC's own target to the valve (with
the anticipation margin while heating, a low setpoint for off once the room was
warm), and the passthrough mirror then read that back as the valve's own new
target and shared it with the room: the room target walked 21 -> 23 -> 25 -> 29
-> 12 without anyone touching it. In passthrough VCC only forwards what the user
asks; the device itself decides.
"""
from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry

from custom_components.virtual_climate_controller.const import (
    BACKEND_CV_ZONE,
    BACKEND_SETPOINT,
    CONF_BACKEND_TYPE,
    CONF_HEATER_ENTITY,
    CONF_ZONE_ENTITIES,
    DOMAIN,
)

from .conftest import CV_ZONE_PHYSICALS, SETPOINT_PHYSICAL, FakeSetpointThermostat


async def _setup(hass, data, title):
    entry = MockConfigEntry(domain=DOMAIN, data=data, title=title)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return hass.data[DOMAIN][entry.entry_id]


async def _evaluate_in_passthrough(hass, ctrl, devices, target):
    ctrl.power_control_enabled = False
    ctrl.mode = "auto"
    ctrl.target = target
    for device in devices:
        device.calls.clear()
    await ctrl.evaluate()
    await hass.async_block_till_done()
    return [call for device in devices for call in device.calls]


async def test_cv_zone_passthrough_does_not_drive_the_valves(
    hass: HomeAssistant, cv_zone_valves: list[FakeSetpointThermostat]
):
    ctrl = await _setup(hass, {CONF_HEATER_ENTITY: CV_ZONE_PHYSICALS[0], CONF_ZONE_ENTITIES: CV_ZONE_PHYSICALS,
                               CONF_BACKEND_TYPE: BACKEND_CV_ZONE}, "Virtual CV zone")
    assert await _evaluate_in_passthrough(hass, ctrl, cv_zone_valves, 19) == []  # room colder: no heat + margin
    assert await _evaluate_in_passthrough(hass, ctrl, cv_zone_valves, 15) == []  # room warmer: no off
    assert ctrl.target == 15
    assert ctrl.status == "1:1 passthrough"


async def test_setpoint_passthrough_does_not_drive_the_thermostat(
    hass: HomeAssistant, setpoint_thermostat: FakeSetpointThermostat
):
    ctrl = await _setup(hass, {CONF_HEATER_ENTITY: SETPOINT_PHYSICAL, CONF_BACKEND_TYPE: BACKEND_SETPOINT},
                        "Virtual CV thermostat")
    assert await _evaluate_in_passthrough(hass, ctrl, [setpoint_thermostat], 19) == []
    assert await _evaluate_in_passthrough(hass, ctrl, [setpoint_thermostat], 15) == []
    assert ctrl.target == 15
    assert ctrl.status == "1:1 passthrough"


async def test_cv_zone_passthrough_still_forwards_a_user_target(
    hass: HomeAssistant, cv_zone_valves: list[FakeSetpointThermostat]
):
    ctrl = await _setup(hass, {CONF_HEATER_ENTITY: CV_ZONE_PHYSICALS[0], CONF_ZONE_ENTITIES: CV_ZONE_PHYSICALS,
                               CONF_BACKEND_TYPE: BACKEND_CV_ZONE}, "Virtual CV zone")
    ctrl.power_control_enabled = False
    for valve in cv_zone_valves:
        valve.calls.clear()
    await ctrl.set_target(20.5)
    await hass.async_block_till_done()
    for valve in cv_zone_valves:
        assert ("temperature", 20.5) in valve.calls
