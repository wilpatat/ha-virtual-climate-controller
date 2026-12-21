"""Fase 4d: distributing one shared resource (the boiler) across rooms (and
standalone devices), the same priority/output idea as Room.allocate() (fase
4c, see test_room.py), one level up. See house.py's House.allocate().
"""
from custom_components.virtual_climate_controller.const import DOMAIN
from custom_components.virtual_climate_controller.house import House

from .test_room import _setup_room


class _FakeRoom:
    def __init__(self, house_priority, output_percent):
        self.house_priority = house_priority
        self.output_percent = output_percent


class _FakeController:
    def __init__(self, house_priority=0, output_percent=0, room=None):
        self.source = "climate.fake"
        self.values = {"house_priority": house_priority}
        self.output_percent = output_percent
        self.room = room


def test_a_lower_priority_room_is_reduced_by_a_higher_priority_rooms_output(hass):
    primary = _FakeRoom(house_priority=0, output_percent=70)
    secondary_ctrl = _FakeController(house_priority=1)
    hass.data[f"{DOMAIN}_rooms"] = {"a": primary}
    hass.data[DOMAIN] = {"b": secondary_ctrl}
    house = House()
    assert house.allocate(hass, secondary_ctrl, 90) == 20  # 90 - 70 already used by the primary room


def test_never_goes_below_zero(hass):
    primary = _FakeRoom(house_priority=0, output_percent=100)
    secondary_ctrl = _FakeController(house_priority=1)
    hass.data[f"{DOMAIN}_rooms"] = {"a": primary}
    hass.data[DOMAIN] = {"b": secondary_ctrl}
    house = House()
    assert house.allocate(hass, secondary_ctrl, 40) == 0.0


def test_equal_priority_is_a_no_op(hass):
    """The default (0 for every room): nothing changes unless a priority is
    deliberately set, see House.allocate()."""
    a = _FakeRoom(house_priority=0, output_percent=100)
    b_ctrl = _FakeController(house_priority=0)
    hass.data[f"{DOMAIN}_rooms"] = {"a": a}
    hass.data[DOMAIN] = {"b": b_ctrl}
    house = House()
    assert house.allocate(hass, b_ctrl, 60) == 60


def test_a_standalone_device_can_also_be_a_higher_priority_user(hass):
    primary_ctrl = _FakeController(house_priority=0, output_percent=50)
    secondary_ctrl = _FakeController(house_priority=1)
    hass.data[f"{DOMAIN}_rooms"] = {}
    hass.data[DOMAIN] = {"a": primary_ctrl, "b": secondary_ctrl}
    house = House()
    assert house.allocate(hass, secondary_ctrl, 80) == 30  # 80 - 50


def test_a_rooms_own_other_members_are_not_double_counted(hass):
    """The room a controller belongs to is excluded entirely (its own
    output is already folded into Room.output_percent, see room.py), never
    subtracted from itself again through another route."""
    own_room = _FakeRoom(house_priority=0, output_percent=100)
    ctrl = _FakeController(house_priority=0, room=own_room)
    hass.data[f"{DOMAIN}_rooms"] = {"a": own_room}
    hass.data[DOMAIN] = {"x": ctrl}
    house = House()
    assert house.allocate(hass, ctrl, 60) == 60  # own room's priority (0) isn't lower than its own (0): no-op anyway


async def test_house_allocated_demand_percent_without_a_house_is_unchanged(hass, hass_ws_client):
    """No House set up yet (hass.data has no f"{DOMAIN}_house"): a real
    Controller's house_allocated_demand_percent just falls back to its own
    allocated_demand_percent, no different from before fase 4d."""
    _eurom, stage, setpoint = await _setup_room(hass, hass_ws_client)
    stage.decision = {"requested": 60}
    assert stage.house_allocated_demand_percent == stage.allocated_demand_percent == 60



def test_room_max_power_watts_is_none_by_default():
    from custom_components.virtual_climate_controller.room import Room
    room = Room("a")
    room.members = [_FakeController()]
    assert room.max_power_watts is None


def test_room_max_power_watts_reads_the_first_members_setting():
    from custom_components.virtual_climate_controller.room import Room
    room = Room("a")
    first = _FakeController()
    first.values["room_max_power_watts"] = 1500.0
    room.members = [first, _FakeController()]
    assert room.max_power_watts == 1500.0
