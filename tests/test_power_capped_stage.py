"""Huis-energie stap 3, gewired: Controller._power_capped_stage() downgradet de
gevraagde stand als de huis-brede stroombegrenzing overschreden zou worden.
Inactief (no-op) tenzij power_high_watts (dit apparaat) en House.max_power_watts
allebei ingesteld zijn - zie controller.py en house.py.
"""
from custom_components.virtual_climate_controller.const import BACKEND_STAGE, DOMAIN
from custom_components.virtual_climate_controller.house import async_get_house
from custom_components.virtual_climate_controller.room_settings import defaults


class _FakeSibling:
    def __init__(self, house_priority, power_high_watts, output_percent):
        self.backend_kind = BACKEND_STAGE
        self.values = {"power_high_watts": power_high_watts}
        self.room_settings = {"house_priority": house_priority}  # a room setting, room_settings.py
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
    controller.room_settings["house_priority"] = 1
    sibling = _FakeSibling(house_priority=0, power_high_watts=2000.0, output_percent=60)  # 1200 W already used
    hass.data[DOMAIN]["sibling"] = sibling
    # Budget left: 2000 - 1200 = 800 W; high (2000 W) no longer fits.
    assert controller._power_capped_stage("high") != "high"


async def test_a_lower_priority_siblings_output_is_ignored(hass, controller):
    house = await async_get_house(hass)
    house.max_power_watts = 2000.0  # exactly this controller's own "high" demand, zero headroom to spare
    controller.values["power_high_watts"] = 2000.0
    controller.room_settings["house_priority"] = 0
    sibling = _FakeSibling(house_priority=1, power_high_watts=2000.0, output_percent=100)
    hass.data[DOMAIN]["sibling"] = sibling
    # Sibling has a HIGHER priority number (lower precedence): its output must not
    # reduce this controller's own budget, so "high" still fits exactly.
    assert controller._power_capped_stage("high") == "high"


class _FakeRoom:
    def __init__(self, max_power_watts, members):
        self.max_power_watts = max_power_watts
        self.members = members
        self.settings = defaults()  # the room's own settings (room_settings.py)
        self.room_temperature = 20.0  # the climate entity reads it when the panel is told (notify)


async def test_room_max_power_watts_caps_even_without_a_house_max(hass, controller):
    controller.notify = lambda: None  # these tests read the budgets; the panel is not under test
    controller.values["power_high_watts"] = 2000.0
    controller.room = _FakeRoom(max_power_watts=1000.0, members=[controller])
    try:
        # low = 40% of 2000W = 800W, fits the 1000W room budget; high (2000W) does not.
        assert controller._power_capped_stage("high") == "low"
    finally:
        controller.room = None


async def test_room_budget_ignores_a_lower_priority_roommate(hass, controller):
    controller.notify = lambda: None  # this test reads the budgets; the panel is not under test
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
    controller.notify = lambda: None  # these tests read the budgets; the panel is not under test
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
    controller.notify = lambda: None  # these tests read the budgets; the panel is not under test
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
    room.settings["room_max_power_watts"] = 0.0  # the default, see const.py
    assert room.max_power_watts is None


class _OrderedSibling(_FakeSibling):
    def __init__(self, order_id, house_priority, power_high_watts, output_percent, commanded=None):
        super().__init__(house_priority, power_high_watts, output_percent)
        self.order_id = order_id
        self.powers = {"off": 0, "low": 40, "medium": 60, "high": 100}
        self.commanded = commanded


async def test_equal_priority_devices_do_not_both_take_the_whole_budget(hass, controller):
    """Pre-beta review 2026-12-23: two heaters at the default priority 0 each
    saw the full house budget and went to High together, over the limit."""
    house = await async_get_house(hass)
    house.max_power_watts = 3680.0
    controller.values["power_high_watts"] = 2000.0
    own_id = controller.entry.entry_id
    # One sibling just before this controller in the fixed order, one just after.
    before = _OrderedSibling("0", 0, 2000.0, output_percent=100)  # "0" sorts before any entry id
    after = _OrderedSibling(own_id + "z", 0, 2000.0, output_percent=100)
    hass.data[DOMAIN]["before"] = before
    hass.data[DOMAIN]["after"] = after
    # Only 'before' counts: 3680 - 2000 = 1680 W left, High (2000 W) does not fit.
    assert controller._power_capped_stage("high") == "medium"  # 60% = 1200 W


async def test_a_commanded_but_unconfirmed_stage_is_reserved(hass, controller):
    house = await async_get_house(hass)
    house.max_power_watts = 3000.0
    controller.values["power_high_watts"] = 2000.0
    controller.room_settings["house_priority"] = 1
    # Sent High a moment ago, the device still reports off.
    sibling = _OrderedSibling("x", 0, 2000.0, output_percent=0, commanded="high")
    hass.data[DOMAIN]["sibling"] = sibling
    assert controller._power_capped_stage("high") == "low"  # 1000 W left: low = 800 W


async def test_band_control_steps_down_for_the_power_limit_at_once(hass, eurom, controller, freezer):
    """A step-down for the power limit does not wait for the stable-demand delay."""
    from datetime import timedelta

    from homeassistant.util import dt as dt_util
    from pytest_homeassistant.common import async_fire_time_changed

    controller.values["power_high_watts"] = 2000.0
    await controller.set_climate_request(hvac_mode="heat", temperature=26)
    for _ in range(12):
        freezer.tick(timedelta(seconds=10))
        async_fire_time_changed(hass, dt_util.utcnow())
        await hass.async_block_till_done()
    assert controller.commanded == "high"
    house = await async_get_house(hass)
    house.max_power_watts = 1000.0
    await controller.evaluate()
    await hass.async_block_till_done()
    assert controller.commanded == "low"


async def test_claiming_more_power_makes_the_other_heaters_check_at_once(hass, controller):
    calls = []

    class _Peer(_OrderedSibling):
        _startup_ready = True

        async def evaluate(self):
            calls.append(self.order_id)

    hass.data[DOMAIN]["peer"] = _Peer("p", 0, 2000.0, output_percent=0)
    controller.values["power_high_watts"] = 2000.0
    controller._nudge_power_peers()
    controller._nudge_power_peers()
    await hass.async_block_till_done()
    assert calls == ["p"]


async def test_heaters_that_step_up_together_share_one_round(hass, controller):
    calls = []

    class _Peer(_OrderedSibling):
        _startup_ready = True

        async def evaluate(self):
            calls.append(self.order_id)

        def _nudge(self):
            type(controller)._nudge_power_peers(self)

    first, second = _Peer("a", 0, 2000.0, output_percent=0), _Peer("b", 0, 2000.0, output_percent=0)
    for peer in (first, second):
        peer.hass = hass
        hass.data[DOMAIN][peer.order_id] = peer
    first._nudge()
    second._nudge()
    await hass.async_block_till_done()
    assert sorted(calls) == ["a", "b"], "one round, not one per claim"


async def test_a_limit_that_appears_or_ends_notifies_the_panel(hass, controller):
    # Zonder melding zou de oranje rand van de ruimte pas bij een latere ronde verschijnen: een
    # limiet die de stand vasthoudt, verandert de stand niet en dus geen andere melding.
    house = await async_get_house(hass)
    house.max_power_watts = 1000.0
    controller.values["power_high_watts"] = 2000.0
    seen = []
    unsub = controller.subscribe(lambda: seen.append(controller.power_limit))
    controller._power_capped_stage("high")
    assert controller.power_limit is not None and seen[-1] is not None
    count = len(seen)
    controller._power_capped_stage("high")  # the same limit again: nothing new to tell
    assert len(seen) == count
    house.max_power_watts = 5000.0
    controller._power_capped_stage("high")
    assert controller.power_limit is None
    assert seen[-1] is None
    unsub()


async def test_a_changed_allowance_notifies_the_panel(hass, controller):
    # "Mag nu max" verandert met de huisgrens; zonder melding ziet de ruimte-pagina het pas later.
    house = await async_get_house(hass)
    house.max_power_watts = 2000.0
    controller.values["power_high_watts"] = 2000.0
    controller._refresh_allowance()
    seen = []
    unsub = controller.subscribe(lambda: seen.append(controller.allowance_watts))
    house.max_power_watts = 1000.0
    controller._refresh_allowance()
    # Met hele stappen (27 dec 2026) is "mag nu max" de hoogste stand die past: Low (800 W) van de 1000 W.
    assert seen == [800.0], seen
    controller._refresh_allowance()  # unchanged: no new message
    assert seen == [800.0], seen
    unsub()
