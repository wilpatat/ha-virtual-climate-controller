"""VCC-room (light route, see room.py): devices sharing CONF_ROOM share a
target and a room reading, and don't mistake a sibling's heat for a
disturbance. Each device's own Controller/Learner is otherwise untouched.
"""
from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component
from pytest_homeassistant.common import MockConfigEntry, setup_test_component_platform

from custom_components.virtual_climate_controller.const import (
    BACKEND_SETPOINT,
    CONF_BACKEND_TYPE,
    CONF_HEATER_ENTITY,
    CONF_ROOM,
    DOMAIN,
)

from .conftest import PHYSICAL, ROOM_SENSOR, SETPOINT_PHYSICAL, FakeEurom, FakeSetpointThermostat


async def _setup(hass: HomeAssistant, *, data, options=None, title):
    entry = MockConfigEntry(domain=DOMAIN, data=data, options=options or {}, title=title)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry, hass.data[DOMAIN][entry.entry_id]


async def _setup_room(hass: HomeAssistant):
    """Bijkeuken: a stage heater (Eurom) and a setpoint valve, same room.

    Both fake climate entities are registered on the "test" platform in one
    call: the platform only sets up once per test, so adding them through
    two separate fixtures (each expecting its own setup) would silently
    drop the second entity.
    """
    eurom_entity, setpoint_entity = FakeEurom(), FakeSetpointThermostat()
    setup_test_component_platform(hass, "climate", [eurom_entity, setpoint_entity])
    assert await async_setup_component(hass, "climate", {"climate": {"platform": "test"}})
    await hass.async_block_till_done()
    assert hass.states.get(PHYSICAL) is not None
    assert hass.states.get(SETPOINT_PHYSICAL) is not None

    hass.states.async_set(ROOM_SENSOR, "17", {"device_class": "temperature", "unit_of_measurement": "°C"})
    entry1, stage = await _setup(
        hass, data={CONF_HEATER_ENTITY: PHYSICAL, CONF_ROOM: "Bijkeuken"},
        options={"room_sensors": [{"entity_id": ROOM_SENSOR}]}, title="Virtual Eurom",
    )
    entry2, setpoint = await _setup(
        hass, data={CONF_HEATER_ENTITY: SETPOINT_PHYSICAL, CONF_BACKEND_TYPE: BACKEND_SETPOINT, CONF_ROOM: "bijkeuken "},
        title="Virtual CV thermostaat",
    )
    return eurom_entity, stage, setpoint


async def test_same_room_case_and_whitespace_insensitive_grouping(hass: HomeAssistant):
    _eurom, stage, setpoint = await _setup_room(hass)
    assert stage.room is setpoint.room
    assert set(stage.room.members) == {stage, setpoint}


async def test_target_change_broadcasts_to_room(hass: HomeAssistant):
    _eurom, stage, setpoint = await _setup_room(hass)

    await stage.set_target(21)
    await hass.async_block_till_done()

    assert setpoint.target == 21


async def test_room_member_without_sensors_uses_siblings_reading(hass: HomeAssistant):
    _eurom, stage, setpoint = await _setup_room(hass)

    assert not setpoint.measurement.group  # no room_sensors configured on this entry
    assert setpoint.room_temperature == stage.room_temperature == 17


async def test_sibling_heating_is_not_a_learning_disturbance(hass: HomeAssistant):
    eurom, stage, setpoint = await _setup_room(hass)
    setpoint.mode, setpoint.power_control_enabled, setpoint.preset, setpoint.fan = "auto", True, "comfort", "auto"
    # Otherwise the stage Controller (mode "off" by default) fights the
    # manual write below back off before the assertion below runs.
    stage.mode = "auto"

    usable, why = setpoint.learning_usable  # Eurom still off: no disturbance yet
    assert (usable, why) != (False, "other device in room heating")

    eurom._attr_hvac_mode, eurom._attr_fan_mode = "heat", "high"
    eurom.async_write_ha_state()
    await hass.async_block_till_done()

    usable, why = setpoint.learning_usable
    assert (usable, why) == (False, "other device in room heating")


async def test_no_room_configured_is_unaffected(hass: HomeAssistant, eurom: FakeEurom):
    """A plain standalone entry (no CONF_ROOM) must behave exactly as before."""
    entry, ctrl = await _setup(hass, data={CONF_HEATER_ENTITY: PHYSICAL}, title="Virtual Eurom")
    assert ctrl.room is None
    assert ctrl.room_temperature == ctrl.measurement.room_temperature
