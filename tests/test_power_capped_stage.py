"""Huis-energie stap 3, gewired: Controller._power_capped_stage() downgradet de
gevraagde stand als de huis-brede stroombegrenzing overschreden zou worden.
Inactief (no-op) tenzij power_high_watts (dit apparaat) en House.max_power_watts
allebei ingesteld zijn - zie controller.py en house.py.
"""
from custom_components.virtual_climate_controller.const import BACKEND_STAGE, DOMAIN
from custom_components.virtual_climate_controller.house import async_get_house


class _FakeSibling:
    def __init__(self, house_priority, power_high_watts, output_percent):
        self.backend_kind = BACKEND_STAGE
        self.values = {"house_priority": house_priority, "power_high_watts": power_high_watts}
        self.output_percent = output_percent


async def test_no_op_without_power_high_watts_configured(hass, controller):
    assert controller._power_capped_stage("high") == "high"


async def test_no_op_without_house_max_configured(hass, controller):
    controller.values["power_high_watts"] = 2000.0
    assert controller._power_capped_stage("high") == "high"


async def test_downgrades_when_over_house_budget(hass, controller):
    house = await async_get_house(hass)
    house.max_power_watts = 1000.0
    controller.values["power_high_watts"] = 2000.0
    # high = 100% of 2000 W = 2000 W, well over the 1000 W house budget.
    assert controller._power_capped_stage("high") == "low"  # low = 40% of 2000W = 800W, fits the 1000W budget


async def test_leaves_stage_unchanged_when_within_budget(hass, controller):
    house = await async_get_house(hass)
    house.max_power_watts = 2000.0
    controller.values["power_high_watts"] = 2000.0
    assert controller._power_capped_stage("high") == "high"


async def test_a_higher_priority_siblings_output_reduces_the_budget(hass, controller):
    house = await async_get_house(hass)
    house.max_power_watts = 2000.0
    controller.values["power_high_watts"] = 2000.0
    controller.values["house_priority"] = 1
    sibling = _FakeSibling(house_priority=0, power_high_watts=2000.0, output_percent=60)  # 1200 W already used
    hass.data[DOMAIN]["sibling"] = sibling
    # Budget left: 2000 - 1200 = 800 W; high (2000 W) no longer fits.
    assert controller._power_capped_stage("high") != "high"


async def test_a_lower_priority_siblings_output_is_ignored(hass, controller):
    house = await async_get_house(hass)
    house.max_power_watts = 2000.0  # exactly this controller's own "high" demand, zero headroom to spare
    controller.values["power_high_watts"] = 2000.0
    controller.values["house_priority"] = 0
    sibling = _FakeSibling(house_priority=1, power_high_watts=2000.0, output_percent=100)
    hass.data[DOMAIN]["sibling"] = sibling
    # Sibling has a HIGHER priority number (lower precedence): its output must not
    # reduce this controller's own budget, so "high" still fits exactly.
    assert controller._power_capped_stage("high") == "high"


class _FakeRoom:
    def __init__(self, max_power_watts, members):
        self.max_power_watts = max_power_watts
        self.members = members


async def test_room_max_power_watts_caps_even_without_a_house_max(hass, controller):
    controller.values["power_high_watts"] = 2000.0
    controller.room = _FakeRoom(max_power_watts=1000.0, members=[controller])
    try:
        # low = 40% of 2000W = 800W, fits the 1000W room budget; high (2000W) does not.
        assert controller._power_capped_stage("high") == "low"
    finally:
        controller.room = None


async def test_room_budget_ignores_a_lower_priority_roommate(hass, controller):
    controller.values["power_high_watts"] = 2000.0
    controller.values["room_priority"] = 0
    roommate = _FakeSibling(house_priority=0, power_high_watts=2000.0, output_percent=100)
    roommate.values["room_priority"] = 1  # higher number = lower precedence, must be ignored
    controller.room = _FakeRoom(max_power_watts=2000.0, members=[controller, roommate])
    try:
        assert controller._power_capped_stage("high") == "high"
    finally:
        controller.room = None


async def test_a_higher_priority_roommates_output_reduces_the_room_budget(hass, controller):
    controller.values["power_high_watts"] = 2000.0
    controller.values["room_priority"] = 1
    roommate = _FakeSibling(house_priority=0, power_high_watts=2000.0, output_percent=60)  # 1200 W already used
    roommate.values["room_priority"] = 0
    controller.room = _FakeRoom(max_power_watts=2000.0, members=[controller, roommate])
    try:
        # Room budget left: 2000 - 1200 = 800 W; high (2000 W) no longer fits.
        assert controller._power_capped_stage("high") != "high"
    finally:
        controller.room = None


async def test_the_stricter_of_house_and_room_budget_wins(hass, controller):
    house = await async_get_house(hass)
    house.max_power_watts = 2000.0  # house alone would allow "high"
    controller.values["power_high_watts"] = 2000.0
    controller.room = _FakeRoom(max_power_watts=1000.0, members=[controller])  # room is stricter
    try:
        assert controller._power_capped_stage("high") == "low"
    finally:
        controller.room = None


async def test_power_high_watts_default_zero_is_treated_as_unset(hass, controller):
    house = await async_get_house(hass)
    house.max_power_watts = 1000.0
    # power_high_watts left at its default (0.0, see const.py): must stay a no-op,
    # never "cap to 0 W" (which would force every stage to "off").
    assert controller._power_capped_stage("high") == "high"


async def test_room_max_power_watts_default_zero_is_treated_as_no_limit(hass, controller):
    controller.values["power_high_watts"] = 2000.0
    controller.room = _FakeRoom(max_power_watts=None, members=[controller])
    try:
        # Room.max_power_watts itself also treats a 0 default as None (see room.py);
        # this fake room passes None directly, the other test (below) checks the
        # real Room property's own 0-to-None conversion.
        assert controller._power_capped_stage("high") == "high"
    finally:
        controller.room = None


def test_room_max_power_watts_property_treats_zero_as_no_limit():
    from custom_components.virtual_climate_controller.room import Room
    room = Room("a")
    first = _FakeSibling(house_priority=0, power_high_watts=0, output_percent=0)
    first.values["room_max_power_watts"] = 0.0  # the default, see const.py
    room.members = [first]
    assert room.max_power_watts is None
