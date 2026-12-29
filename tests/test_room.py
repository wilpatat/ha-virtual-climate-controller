"""VCC-room (light route, see room.py): devices in the same Home Assistant
Area share a target and a room reading, and don't mistake a sibling's heat
for a disturbance. Each device's own Controller/Learner is otherwise
untouched. A room is the Area of the VCC device - the same one the panel's
room picker sets (panel_settings.ws_set_area) - not a separate field.
"""
from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar
from homeassistant.setup import async_setup_component
from pytest_homeassistant.common import MockConfigEntry, setup_test_component_platform

from custom_components.virtual_climate_controller.room import Room
from custom_components.virtual_climate_controller.const import (
    BACKEND_SETPOINT,
    CONF_BACKEND_TYPE,
    CONF_HEATER_ENTITY,
    DOMAIN,
)

from .conftest import PHYSICAL, ROOM_SENSOR, SETPOINT_PHYSICAL, FakeEurom, FakeSetpointThermostat


async def _call(client, payload, msg_id=1):
    await client.send_json({"id": msg_id, **payload})
    msg = await client.receive_json()
    while msg.get("id") != msg_id:
        msg = await client.receive_json()
    return msg


async def _setup(hass: HomeAssistant, *, data, options=None, title):
    entry = MockConfigEntry(domain=DOMAIN, data=data, options=options or {}, title=title)
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry, hass.data[DOMAIN][entry.entry_id]


async def _set_area(hass: HomeAssistant, client, entry, name, msg_id):
    """Put the entry's VCC device in a Home Assistant Area, through the same
    websocket command the panel's room picker uses (panel_settings.ws_set_area)."""
    area = ar.async_get(hass).async_get_or_create(name)
    msg = await _call(client, {"type": f"{DOMAIN}/panel/set_area", "entry_id": entry.entry_id, "area_id": area.id}, msg_id)
    assert msg["success"]
    await hass.async_block_till_done()
    return area


async def _setup_room(hass: HomeAssistant, hass_ws_client, *, area_names=("Bijkeuken", "Bijkeuken")):
    """Bijkeuken: a stage heater (Eurom) and a setpoint valve, same Area.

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
        hass, data={CONF_HEATER_ENTITY: PHYSICAL},
        options={"room_sensors": [{"entity_id": ROOM_SENSOR}]}, title="Virtual Eurom",
    )
    entry2, setpoint = await _setup(
        hass, data={CONF_HEATER_ENTITY: SETPOINT_PHYSICAL, CONF_BACKEND_TYPE: BACKEND_SETPOINT},
        title="Virtual CV thermostaat",
    )
    client = await hass_ws_client(hass)
    await _set_area(hass, client, entry1, area_names[0], 1)
    await _set_area(hass, client, entry2, area_names[1], 2)
    return eurom_entity, stage, setpoint


async def test_same_area_case_and_whitespace_insensitive_grouping(hass: HomeAssistant, hass_ws_client):
    _eurom, stage, setpoint = await _setup_room(hass, hass_ws_client, area_names=("Bijkeuken", "bijkeuken "))
    assert stage.room is setpoint.room
    assert set(stage.room.members) == {stage, setpoint}


async def test_target_change_broadcasts_to_room(hass: HomeAssistant, hass_ws_client):
    _eurom, stage, setpoint = await _setup_room(hass, hass_ws_client)

    await stage.set_target(21)
    await hass.async_block_till_done()

    assert setpoint.target == 21


async def test_room_member_without_sensors_uses_siblings_reading(hass: HomeAssistant, hass_ws_client):
    _eurom, stage, setpoint = await _setup_room(hass, hass_ws_client)

    # The room sensors are the room's (room_settings.py): the member that never had any of
    # its own measures with the room's list too.
    assert [s.entity_id for s in setpoint.measurement.group] == [ROOM_SENSOR]
    assert setpoint.room_temperature == stage.room_temperature == 17


async def test_sibling_heating_is_not_a_learning_disturbance(hass: HomeAssistant, hass_ws_client):
    eurom, stage, setpoint = await _setup_room(hass, hass_ws_client)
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


async def test_room_members_share_one_learner(hass: HomeAssistant, hass_ws_client):
    """The room learns, not each device: see room.py's "Bijgesteld 2026-12-14"
    architecture. Both members' active learner is the same object, and what
    one observes is visible to the other right away."""
    _eurom, stage, setpoint = await _setup_room(hass, hass_ws_client)
    assert stage.learner is setpoint.learner
    assert stage.room.learner is stage.learner

    stage.learner.observe(seconds=600, power=60, room=18.0, outdoor=2.0, usable=True)
    assert setpoint.learner.base_power(20.0, 2.0) is not None


async def test_leaving_the_room_restores_the_devices_own_learner(hass: HomeAssistant, hass_ws_client):
    """A device keeps its own learned data (see learning.py's _own_learner) and
    gets it back, unaffected by the room's shared one, once it leaves."""
    _eurom, stage, setpoint = await _setup_room(hass, hass_ws_client)
    own_before = stage._own_learner
    stage.room.learner.observe(seconds=600, power=60, room=18.0, outdoor=2.0, usable=True)
    assert stage.learner is not own_before

    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": f"{DOMAIN}/panel/set_area", "entry_id": stage.entry.entry_id, "area_id": None})
    assert msg["success"]
    await hass.async_block_till_done()

    assert stage.room is None
    assert stage.learner is stage._own_learner
    assert stage.learner is own_before  # the room's observation never touched it


async def test_allocated_demand_percent_reflects_a_siblings_priority(hass: HomeAssistant, hass_ws_client):
    """Fase 4c: the setpoint (priority 0, tried first) is already pushing its
    full anticipation margin, so the stage (priority 1) is asked for less."""
    _eurom, stage, setpoint = await _setup_room(hass, hass_ws_client)
    stage.values["room_priority"] = 1  # tried second
    setpoint.values["room_priority"] = 0  # tried first
    setpoint.values["anticipation_max"] = 2.0
    stage.decision = {"requested": 60}
    setpoint.decision = {"requested": 60}

    assert setpoint.allocated_demand_percent == 60  # nobody has a lower priority than it
    assert setpoint.output_percent == 60  # fully using its own anticipation margin
    assert stage.allocated_demand_percent == 0  # 60 - 60, already covered by the setpoint


class _FakeMember:
    """Just enough for Room.allocate(): fase 4c, see room.py."""

    def __init__(self, room_priority=0, output_percent=0, demand_percent=None, house_priority=0):
        self.values = {"room_priority": room_priority, "house_priority": house_priority}
        self.output_percent = output_percent
        self.demand_percent = demand_percent


def test_room_demand_and_output_percent_speak_for_the_room():
    """Fase 4d: Room.demand_percent/output_percent let the house layer treat
    a whole room as one unit, the same "any member speaks for the room"
    rule the CV-overzicht (fase 5) already uses."""
    room = Room("x")
    quiet = _FakeMember(demand_percent=None, output_percent=0)
    busy = _FakeMember(demand_percent=45, output_percent=30)
    room.members = [quiet, busy]
    assert room.demand_percent == 45  # the first member with a value
    assert room.output_percent == 30  # the highest of the members' own output

    room.members = []
    assert room.demand_percent is None
    assert room.output_percent is None


def test_room_house_priority_is_the_rooms_own():
    room = Room("x")
    assert room.house_priority == 0
    room.settings["house_priority"] = 2.0
    room.members = [_FakeMember(house_priority=5)]  # a member's old own value no longer counts
    assert room.house_priority == 2


def test_allocate_reduces_demand_by_a_higher_priority_siblings_output():
    room = Room("x")
    primary = _FakeMember(room_priority=0, output_percent=40)
    secondary = _FakeMember(room_priority=1, output_percent=0)
    room.members = [primary, secondary]
    assert room.allocate(secondary, 60) == 20  # 60 - 40 already covered by the primary
    assert room.allocate(primary, 60) == 60  # nobody has lower priority than the primary


def test_allocate_never_goes_below_zero():
    room = Room("x")
    primary = _FakeMember(room_priority=0, output_percent=100)
    secondary = _FakeMember(room_priority=1, output_percent=0)
    room.members = [primary, secondary]
    assert room.allocate(secondary, 60) == 0.0


def test_allocate_is_a_no_op_at_equal_priority():
    """The default (0 for every device): nothing changes unless a priority
    is deliberately set, see room.py's allocate()."""
    room = Room("x")
    a = _FakeMember(room_priority=0, output_percent=100)
    b = _FakeMember(room_priority=0, output_percent=100)
    room.members = [a, b]
    assert room.allocate(a, 60) == 60
    assert room.allocate(b, 60) == 60


async def test_no_area_configured_is_unaffected(hass: HomeAssistant, eurom: FakeEurom):
    """A plain standalone entry (no Area) must behave exactly as before."""
    entry, ctrl = await _setup(hass, data={CONF_HEATER_ENTITY: PHYSICAL}, title="Virtual Eurom")
    assert ctrl.room is None
    assert ctrl.room_temperature == ctrl.measurement.room_temperature


async def test_leaving_the_area_leaves_the_room(hass: HomeAssistant, hass_ws_client):
    """Moving a device's Area away in the UI (ws_set_area) ungroups it live."""
    _eurom, stage, setpoint = await _setup_room(hass, hass_ws_client)
    assert stage.room is setpoint.room

    client = await hass_ws_client(hass)
    msg = await _call(client, {"type": f"{DOMAIN}/panel/set_area", "entry_id": stage.entry.entry_id, "area_id": None})
    assert msg["success"]
    await hass.async_block_till_done()

    assert stage.room is None
    assert setpoint.room is not None
    assert stage not in setpoint.room.members


async def test_the_heater_learns_next_to_an_idle_valve_and_not_next_to_a_heating_one(
        hass: HomeAssistant, hass_ws_client):
    """Found by a review on 29 Dec: every member fed the shared learner, and one that could
    not learn threw away what the others collected, so a room with two devices hardly learned."""
    eurom, stage, setpoint = await _setup_room(hass, hass_ws_client)
    stage.mode = "auto"
    setpoint.power_control_enabled = False  # the test moves the valve, VCC leaves it alone
    eurom._attr_hvac_mode, eurom._attr_fan_mode = "heat", "high"
    eurom.async_write_ha_state()
    await hass.async_block_till_done()
    assert stage.room.feeds_learner(stage) and not stage.room.feeds_learner(setpoint)
    state = hass.states.get(SETPOINT_PHYSICAL)
    skipped = lambda: stage.learner.skipped.get("other device in room heating", 0)  # noqa: E731
    for mode, action in (("off", None), ("heat", "idle")):
        hass.states.async_set(SETPOINT_PHYSICAL, mode, {**state.attributes, "hvac_action": action})
        before = skipped()
        stage.learn_tick(60)
        assert skipped() == before
    hass.states.async_set(SETPOINT_PHYSICAL, "heat", {**state.attributes, "hvac_action": "heating"})
    before = skipped()
    stage.learn_tick(60)
    assert skipped() == before + 1
    # Only what the room needs is skipped: the heater still checks whether it reads too warm.
    assert stage.learning_usable == (True, None)
    assert not stage.room.feeds_learner(setpoint)  # a valve knows no power, it never feeds


def test_one_of_two_heaters_feeds_the_learner():
    class _Heater:
        backend_kind = "stage"

        def __init__(self, heating):
            self.heating_now = heating
            self.learning_usable = (True, None)

    room = Room("x")
    room.members = [off, on] = [_Heater(False), _Heater(True)]
    assert [room.feeds_learner(m) for m in room.members] == [False, True]
    on.heating_now = False
    assert [room.feeds_learner(m) for m in room.members] == [True, False]
    off.learning_usable = (False, "manual stage")
    assert [room.feeds_learner(m) for m in room.members] == [False, True]


def test_a_switched_off_device_does_not_speak_for_the_rooms_demand():
    """Found on 29 Dec: a heater on manual Off, first in its room, showed the whole room as 0 %."""
    off, on = _FakeMember(demand_percent=0), _FakeMember(demand_percent=60)
    off.fan = "off"
    room = Room("x")
    room.members = [off, on]
    assert room.demand_percent == 60
    room.members = [off]
    assert room.demand_percent == 0

