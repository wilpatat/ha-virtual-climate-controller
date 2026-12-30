"""Bad input that could keep a heater firing or poison what VCC learned (found 29 Dec)."""
from custom_components.virtual_climate_controller.core.measure import (
    FrozenSensorWatch, LeadLearner)
from custom_components.virtual_climate_controller.core.house_load import OtherLoad


def test_a_silent_sensor_on_target_while_the_idle_heater_measures_colder():
    watch = FrozenSensorWatch()
    for minute in range(5 * 60):
        assert not watch.advance(60, False, 19.0, 14.0, 19.0)
    for minute in range(90):
        watch.advance(60, False, 19.0, 14.0, 19.0)
    assert watch.frozen and watch.ignores(19.0, 14.0)
    steady = FrozenSensorWatch()
    for minute in range(12 * 60):
        steady.advance(60, False, 19.0, 18.0, 19.0)
    assert not steady.frozen


def test_an_implausible_lead_is_not_learned_and_a_restored_one_is_bounded():
    learner = LeadLearner()
    assert not learner.observe("high", 31.0, 19.0, 9999, 22)
    learner.learned["high"] = [15.0, 9.0]
    assert learner.value("high") == 10.0


def test_a_clock_that_went_back_does_not_block_new_readings():
    load = OtherLoad()
    load.add(10_000, 500, 0)
    load.add(6_400, 6000, 0)
    assert load.value(6_400) == 6000


async def test_a_learned_value_above_the_maximum_is_reported(hass, eurom, controller):
    controller.measurement.lead_learner.learned["high"] = [12.0, 9.0]
    codes = {w["code"]: w for w in controller.measurement.warnings}
    assert codes["learned_reads_too_warm"]["maximum"] == 10.0

