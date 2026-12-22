"""House.allocate(): fase 4d's boiler fairness between rooms, switched off on
2026-12-22 per Beslissing 10 (docs/design/cv-ketelsturing-opentherm.md) - SAT divides
the boiler, and house_priority only orders the Euroms' step-down on a full house
connection (see test_power_capped_stage.py). Room.allocate() (fase 4c) is unchanged.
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


def test_other_rooms_no_longer_reduce_a_devices_demand(hass):
    """Beslissing 10 (2026-12-22): boiler fairness between rooms is SAT's job, so a
    higher-numbered room is no longer asked less because lower-numbered rooms deliver.
    Before, a radiator valve's anticipation in one room could switch a Eurom in another
    room down (found in the pre-push review)."""
    primary = _FakeRoom(house_priority=0, output_percent=70)
    secondary_ctrl = _FakeController(house_priority=1)
    hass.data[f"{DOMAIN}_rooms"] = {"a": primary}
    hass.data[DOMAIN] = {"b": secondary_ctrl}
    house = House()
    assert house.allocate(hass, secondary_ctrl, 90) == 90


def test_standalone_devices_no_longer_reduce_each_other(hass):
    primary_ctrl = _FakeController(house_priority=0, output_percent=50)
    secondary_ctrl = _FakeController(house_priority=1)
    hass.data[f"{DOMAIN}_rooms"] = {}
    hass.data[DOMAIN] = {"a": primary_ctrl, "b": secondary_ctrl}
    house = House()
    assert house.allocate(hass, secondary_ctrl, 80) == 80


def test_none_stays_none(hass):
    assert House().allocate(hass, _FakeController(), None) is None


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
