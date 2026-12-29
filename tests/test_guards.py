"""Bad input that could keep a heater firing or poison what VCC learned (found 29 Dec)."""
from custom_components.virtual_climate_controller.core.measure import (
    FrozenSensorWatch, HeaterStuckWatch, LeadLearner)
from custom_components.virtual_climate_controller.core.house_load import OtherLoad


def _run(watch, minutes, stage, reading, room=None):
    found = False
    for minute in range(minutes):
        found = watch.advance(60, stage, reading(minute), room(minute) if room else None) or found
    return found


def test_a_reading_that_never_moves_on_a_cold_start_stops_the_heater():
    watch = HeaterStuckWatch()
    _run(watch, 40, "off", lambda m: 17)
    assert not _run(watch, 85, "high", lambda m: 17)
    assert _run(watch, 10, "high", lambda m: 17)
    _run(watch, 5, "off", lambda m: 17)
    assert watch.stuck
    _run(watch, 1, "off", lambda m: 16)
    assert not watch.stuck


def test_a_reading_that_hangs_during_a_run_is_found_after_three_hours():
    watch = HeaterStuckWatch()
    _run(watch, 40, "off", lambda m: 17)
    _run(watch, 30, "high", lambda m: 17 + m // 10)
    assert not _run(watch, 170, "high", lambda m: 21)
    assert _run(watch, 15, "high", lambda m: 21)
    restarted = HeaterStuckWatch()
    assert _run(restarted, 190, "medium", lambda m: 17)


def test_a_working_heater_a_warm_one_or_a_rising_room_is_left_alone():
    watch = HeaterStuckWatch()
    _run(watch, 40, "off", lambda m: 17)
    assert not _run(watch, 300, "high", lambda m: 17 + m // 5)
    # Cycling Low and off is not "started cold"; an equilibrium for an hour or two is normal.
    warm = HeaterStuckWatch()
    for _ in range(4):
        _run(warm, 22, "low", lambda m: 22)
        _run(warm, 8, "off", lambda m: 22)
    assert not _run(warm, 170, "medium", lambda m: 22)
    rising = HeaterStuckWatch()
    _run(rising, 40, "off", lambda m: 17)
    assert not _run(rising, 175, "medium", lambda m: 17, lambda m: 17 + m / 60)
    low = HeaterStuckWatch()
    _run(low, 40, "off", lambda m: 17)
    assert not _run(low, 600, "low", lambda m: 17)
    own_thermostat = HeaterStuckWatch()
    _run(own_thermostat, 40, "off", lambda m: 17)
    for minute in range(600):
        assert not own_thermostat.advance(60, "medium", 17, None, idle=True)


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

