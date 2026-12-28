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
