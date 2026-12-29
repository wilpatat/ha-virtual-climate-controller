"""Load balancing (2026-12-24): de huisgrens en de ruimtegrens worden in prioriteitsvolgorde verdeeld.

Een kachel vraagt het grootste van wat hij nu gebruikt en wat hij nu wil. Vermogen dat een hogere
prioriteit nodig heeft, is dus gereserveerd voordat een lagere kachel het kan pakken. Het getal
`allowance_watts` is wat een kachel nu mag gebruiken (het paneel toont dat als "mag nu max").
"""
from custom_components.virtual_climate_controller.const import BACKEND_STAGE, DOMAIN
from custom_components.virtual_climate_controller.house import async_get_house


class _FakeSibling:
    def __init__(self, house_priority, power_high_watts, output_percent, requested_watts=None):
        self.backend_kind = BACKEND_STAGE
        self.values = {"power_high_watts": power_high_watts}
        self.room_settings = {"house_priority": house_priority}
        self.output_percent = output_percent
        self.requested_watts = requested_watts


async def test_a_higher_priority_request_is_reserved_before_a_lower_one_takes_it(hass, controller):
    """Without reservation the lower priority heater saw 0 W used by the higher one (it had not
    stepped up yet) and took the whole budget. With reservation it gets only what is left."""
    house = await async_get_house(hass)
    house.max_power_watts = 2000.0
    controller.values["power_high_watts"] = 2000.0
    controller.room_settings["house_priority"] = 1
    # The higher priority heater wants High (2000 W) but still draws nothing.
    hass.data[DOMAIN]["sibling"] = _FakeSibling(house_priority=0, power_high_watts=2000.0,
                                                output_percent=0, requested_watts=2000.0)
    assert controller._power_capped_stage("high") != "high"
    assert controller.allowance_watts == 0.0


async def test_a_lower_priority_request_does_not_reduce_this_heater(hass, controller):
    house = await async_get_house(hass)
    house.max_power_watts = 2000.0
    controller.values["power_high_watts"] = 2000.0
    controller.room_settings["house_priority"] = 0
    hass.data[DOMAIN]["sibling"] = _FakeSibling(house_priority=1, power_high_watts=2000.0,
                                                output_percent=0, requested_watts=2000.0)
    assert controller._power_capped_stage("high") == "high"
    assert controller.allowance_watts == 2000.0


async def test_allowance_is_what_is_left_after_the_higher_priority_heaters(hass, controller):
    house = await async_get_house(hass)
    house.max_power_watts = 2000.0
    controller.values["power_high_watts"] = 2000.0
    controller.room_settings["house_priority"] = 1
    # 60 % of 2000 W = 1200 W in use by the higher priority heater; 800 W is left for this one.
    hass.data[DOMAIN]["sibling"] = _FakeSibling(house_priority=0, power_high_watts=2000.0, output_percent=60)
    assert controller._power_capped_stage("high") == "low"  # low = 40 % = 800 W, fits the 800 W left
    assert controller.allowance_watts == 800.0


async def test_no_limit_means_no_allowance(hass, controller):
    controller.values["power_high_watts"] = 2000.0
    assert controller._power_capped_stage("high") == "high"
    assert controller.allowance_watts is None



async def test_an_off_heater_still_shows_what_it_may_use(hass, controller):
    """The panel shows "mag nu max" for every stage heater, also one that is off and asks for nothing.
    Its allowance does not depend on its own request."""
    house = await async_get_house(hass)
    house.max_power_watts = 2000.0
    controller.values["power_high_watts"] = 2000.0
    controller.requested_watts = None
    controller._refresh_allowance()
    assert controller.allowance_watts == 2000.0


class _FakeRoom:
    def __init__(self, max_power_watts, members):
        self.max_power_watts = max_power_watts
        self.members = members
        for member in members:
            member.room = self


async def test_house_power_a_room_limit_keeps_off_goes_to_another_room(hass, controller):
    """Two heaters in a room with a 2000 W maximum both ask for High (2000 W). Together they can
    never use more than 2000 W, so the house limit of 4000 W leaves 2000 W for the third heater.
    Found on the test system (2026-12-28): the house share of heaters their room kept off stayed
    unused and other rooms stayed off."""
    house = await async_get_house(hass)
    house.max_power_watts = 4000.0
    controller.values["power_high_watts"] = 2000.0
    in_room = [_FakeSibling(house_priority=0, power_high_watts=2000.0, output_percent=0,
                            requested_watts=2000.0) for _ in range(2)]
    _FakeRoom(2000.0, in_room)
    for index, sibling in enumerate(in_room):
        hass.data[DOMAIN][f"in_room_{index}"] = sibling
    # The room heaters come first in the order the shares are handed out.
    hass.data[DOMAIN][controller.entry.entry_id] = hass.data[DOMAIN].pop(controller.entry.entry_id)
    assert controller._power_capped_stage("high") == "high"
    assert controller.allowance_watts == 2000.0


async def test_the_limit_names_the_room_when_the_room_holds_it_back():
    from custom_components.virtual_climate_controller.core.power_limit import stage_within_budgets

    powers = {"off": 0, "low": 40, "medium": 60, "high": 100}
    # The house would allow Low, the room nothing: the room is what keeps it off.
    assert stage_within_budgets("high", powers, 2000.0, 0.0, 1000.0, 0.0, 0.0) == ("off", False)
    assert stage_within_budgets("high", powers, 2000.0, 0.0, 1000.0, None, 0.0) == ("low", True)
    assert stage_within_budgets("high", powers, 2000.0, 0.0, 1000.0, 1200.0, 0.0) == ("low", True)



async def test_a_hand_operated_heater_comes_off_the_top(hass, controller):
    """Its High cannot be stepped down, so an equal priority heater only gets what is left."""
    house = await async_get_house(hass)
    house.max_power_watts = 3000.0
    controller.values["power_high_watts"] = 2000.0
    by_hand = _FakeSibling(house_priority=0, power_high_watts=2000.0, output_percent=100)
    hass.data[DOMAIN]["sibling"] = by_hand
    by_hand.hold_active = True
    assert controller._power_capped_stage("high") == "low"
    assert controller.allowance_watts == 800.0

    by_hand.hold_active = False
    by_hand.power_control_enabled = False
    controller._power_capped_stage("high")
    assert controller.allowance_watts == 800.0


async def test_the_reserve_comes_off_the_house_maximum(hass, controller):
    """An older installation has no reserve: nothing changes until the user fills it in."""
    house = await async_get_house(hass)
    house.max_power_watts = 2000.0
    controller.values["power_high_watts"] = 2000.0
    assert house.limit_watts == 2000.0
    assert controller._power_capped_stage("high") == "high"
    house.reserve_watts = 500.0
    assert house.limit_watts == 1500.0
    assert controller._power_capped_stage("high") == "medium"
    await house.save(hass)
    hass.data.pop("virtual_climate_controller_house", None)
    house.max_power_watts = None
    assert house.limit_watts is None


async def test_a_satisfied_heater_is_no_longer_marked_as_held_back(hass, eurom, controller):
    """The limit note stayed after the room had warmed up: the panel showed heaters waiting
    their turn that did not ask for anything (found 28 Dec)."""
    house = await async_get_house(hass)
    house.max_power_watts = 1000.0
    controller.values["power_high_watts"] = 2000.0
    eurom.set_room(17)
    await controller.set_climate_request(hvac_mode="heat", temperature=22)
    await hass.async_block_till_done()
    assert controller.power_limit is not None
    eurom.set_room(23)
    await controller.set_climate_request(temperature=19)
    await controller.evaluate()
    await hass.async_block_till_done()
    assert controller.power_limit is None


async def test_a_heater_kept_off_by_the_limit_says_so(hass, eurom, controller):
    house = await async_get_house(hass)
    house.max_power_watts = 500.0  # not even Low fits
    controller.values["power_high_watts"] = 2000.0
    eurom.set_room(17)
    await controller.set_climate_request(hvac_mode="heat", temperature=22)
    await controller.evaluate()
    await hass.async_block_till_done()
    assert controller.reason == "Off for the power limit"



async def test_a_heater_switched_by_hand_makes_the_others_check_at_once(hass, eurom, controller):
    """Without a P1 meter (or with a steady one) nothing else told them: A kept running and the
    house stayed over its maximum until A's own reading changed."""
    house = await async_get_house(hass)
    house.max_power_watts = 2500.0
    controller.values["power_high_watts"] = 2000.0
    controller.power_control_enabled = False  # 1:1: VCC cannot step this one down
    checked = []

    async def evaluate():
        checked.append(True)

    other = _FakeSibling(house_priority=1, power_high_watts=2000.0, output_percent=100)
    other._startup_ready = True
    other.evaluate = evaluate
    hass.data[DOMAIN]["sibling"] = other

    await hass.services.async_call("climate", "set_fan_mode",
                                   {"entity_id": controller.source, "fan_mode": "high"}, blocking=True)
    await hass.async_block_till_done()
    assert checked
    checked.clear()
    await hass.services.async_call("climate", "set_fan_mode",
                                   {"entity_id": controller.source, "fan_mode": "low"}, blocking=True)
    await hass.async_block_till_done()
    assert not checked  # taking less is not urgent
    del hass.data[DOMAIN]["sibling"]


async def test_hand_control_starting_makes_the_others_check(hass, eurom, controller):
    controller.values["power_high_watts"] = 2000.0
    checked = []

    async def evaluate():
        checked.append(True)

    other = _FakeSibling(house_priority=1, power_high_watts=2000.0, output_percent=100)
    other._startup_ready = True
    other.evaluate = evaluate
    hass.data[DOMAIN]["sibling"] = other
    await hass.services.async_call("climate", "set_fan_mode",
                                   {"entity_id": controller.source, "fan_mode": "high"}, blocking=True)
    await hass.async_block_till_done()
    checked.clear()
    controller.start_hold("fan_mode=high")
    await hass.async_block_till_done()
    assert checked
    controller.end_hold("test")
    del hass.data[DOMAIN]["sibling"]

