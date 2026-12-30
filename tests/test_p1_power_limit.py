"""Bouwplan stap 6b: the power limit with the P1 meter (2026-12-23).

The house maximum used to count only VCC's own heaters. With a P1 meter the rest of the
house counts too: room for the heaters = house maximum - (P1 now - what the heaters use
now). See core/house_load.py for the hold and the staleness rule.
"""
from homeassistant.core import CoreState
from datetime import timedelta

from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import async_fire_time_changed

from custom_components.virtual_climate_controller.core.house_load import FULL_HOLD_SECONDS, HOLD_SECONDS
from custom_components.virtual_climate_controller.house import async_get_house

P1 = "sensor.demo_p1_power"


def _p1(hass, value, unit="W"):
    hass.states.async_set(P1, str(value), {"device_class": "power", "unit_of_measurement": unit},
                          force_update=True)


async def _house(hass, max_watts=3680.0):
    house = await async_get_house(hass)
    house.max_power_watts = max_watts
    house.p1_power_sensor = P1
    return house


async def _tick(hass, freezer, seconds, step=10):
    for _ in range(int(seconds // step)):
        freezer.tick(timedelta(seconds=step))
        async_fire_time_changed(hass, dt_util.utcnow())
        await hass.async_block_till_done()


async def test_the_rest_of_the_house_lowers_the_heaters_budget(hass, controller):
    house = await _house(hass)
    controller.values["power_high_watts"] = 2000.0
    _p1(hass, 2500)  # an oven; the heater is off
    house.sample_p1(hass)
    # Room left: 3680 - 2500 = 1180 W, minus the step-up margin: Low (800 W) fits, Medium not.
    assert controller._power_capped_stage("high") == "low"
    assert controller.power_limit["by"] == "house"
    assert controller.power_limit["other_load_watts"] == 2500


async def test_a_meter_in_kw_is_read_as_watts(hass, controller):
    house = await _house(hass)
    controller.values["power_high_watts"] = 2000.0
    _p1(hass, 2.5, "kW")
    house.sample_p1(hass)
    assert controller._power_capped_stage("high") == "low"


async def test_the_heaters_own_power_is_not_counted_twice(hass, controller):
    house = await _house(hass)
    controller.values["power_high_watts"] = 2000.0
    controller.commanded = "high"
    _p1(hass, 2300)  # the heater's 2000 W plus 300 W for the rest of the house
    house.sample_p1(hass)
    assert house.other_load_watts(hass) == 300
    assert controller._power_capped_stage("high") == "high"
    assert controller.power_limit is None


async def test_stepping_up_needs_room_to_spare_stepping_down_does_not(hass, controller):
    house = await _house(hass, max_watts=2100.0)
    controller.values["power_high_watts"] = 2000.0
    _p1(hass, 0)
    house.sample_p1(hass)
    # From Off: High (2000 W) would leave only 100 W of the 2100 W - not enough margin.
    assert controller._power_capped_stage("high") == "medium"
    # Already on High: staying there needs no margin.
    controller.commanded = "high"
    assert controller._power_capped_stage("high") == "high"


async def test_a_stale_meter_falls_back_to_the_heaters_alone(hass, controller, freezer):
    house = await _house(hass)
    controller.values["power_high_watts"] = 2000.0
    _p1(hass, 2500)
    house.sample_p1(hass)
    assert controller._power_capped_stage("high") == "low"
    freezer.tick(timedelta(minutes=3))  # the meter stopped reporting
    assert house.other_load_watts(hass) is None
    assert controller._power_capped_stage("high") == "high"


async def test_without_a_house_maximum_the_meter_is_only_shown(hass, controller):
    house = await _house(hass, max_watts=None)
    controller.values["power_high_watts"] = 2000.0
    _p1(hass, 9000)
    house.sample_p1(hass)
    assert house.other_load_watts(hass) is None
    assert controller._power_capped_stage("high") == "high"


def _draw(controller):
    return {"off": 0, "low": 800, "medium": 1200, "high": 2000}.get(controller.actual_power or "off", 0)


async def test_band_control_steps_down_when_the_house_load_rises_and_back_up_after_the_hold(
        hass, eurom, controller, freezer):
    """The meter shows the rest of the house plus what the heater drew 20 s ago: a real
    heater and meter lag behind a command, while VCC already knows the new stage."""
    house = await _house(hass)
    controller.values["power_high_watts"] = 2000.0
    rest = {"w": 300}
    lag = [0, 0]  # the heater's draw 20 and 10 s ago

    def meter():
        return rest["w"] + lag[0]

    async def run(seconds):
        for _ in range(int(seconds // 10)):
            _p1(hass, meter())
            lag.pop(0)
            lag.append(_draw(controller))
            await _tick(hass, freezer, 10)

    _p1(hass, rest["w"])
    house.start_power_tracking(hass)
    await controller.set_climate_request(hvac_mode="heat", temperature=26)
    await run(120)
    assert controller.commanded == "high"

    # A charging car starts: the meter jumps by 2200 W.
    rest["w"] = 2500
    _p1(hass, meter())
    await hass.async_block_till_done()
    assert controller.commanded == "low"  # 3680 - 2500 = 1180 W left: Low, at once
    assert controller.power_limit["by"] == "house"
    assert controller.decision.get("power_limit", {}).get("by") == "house"
    await run(60)
    assert controller.commanded == "low"  # not Off: the meter's lag is not taken as more load

    # The car stops: the heater stays on Low for the full hold, then steps up as the peak comes free.
    rest["w"] = 300
    await run(FULL_HOLD_SECONDS - 30)
    assert controller.commanded == "low"
    await run(HOLD_SECONDS - FULL_HOLD_SECONDS + 60)
    assert controller.commanded == "high"
    assert controller.power_limit is None
    house.stop_power_tracking()


async def test_tracking_follows_a_changed_meter(hass):
    house = await _house(hass)
    house.start_power_tracking(hass)
    first = list(house._p1_unsubs)
    house.p1_power_sensor = "sensor.other_p1"
    house.start_power_tracking(hass)
    assert house._p1_tracked == "sensor.other_p1"
    assert house._p1_unsubs and house._p1_unsubs != first
    house.stop_power_tracking()
    assert house._p1_unsubs == []


async def test_the_meter_is_not_read_while_home_assistant_starts(hass):
    """Heaters that are not loaded yet would count as the rest of the house (found on the test
    system after a restart, 2026-12-28)."""
    house = await async_get_house(hass)
    house.max_power_watts = 6000.0
    house.p1_power_sensor = "sensor.p1"
    hass.states.async_set("sensor.p1", "3000", {"unit_of_measurement": "W"})
    hass.set_state(CoreState.starting)
    house.sample_p1(hass)
    assert house.other_load_watts(hass) is None
    hass.set_state(CoreState.running)
    house.sample_p1(hass)
    assert house.other_load_watts(hass) == 3000.0
