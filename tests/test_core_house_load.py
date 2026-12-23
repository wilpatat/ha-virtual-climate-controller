"""core/house_load.py: the rest of the house from the P1 meter (bouwplan stap 6b)."""
from custom_components.virtual_climate_controller.core.house_load import (
    HOLD_SECONDS, MAX_AGE_SECONDS, OtherLoad, watts_from,
)


def _feed(load, start, end, p1, heaters=0.0, every=30):
    for t in range(int(start), int(end) + 1, every):
        load.add(t, p1, heaters)


def test_units():
    assert watts_from(1.5, "kW") == 1500.0
    assert watts_from(800, "W") == 800.0
    assert watts_from(800, None) == 800.0
    assert watts_from(3, "kWh") is None  # an energy counter is not a power reading
    assert watts_from(None, "W") is None


def test_other_load_is_p1_minus_the_heaters_and_never_negative():
    load = OtherLoad()
    load.add(0, 3000, 2000)
    assert load.value(0) == 1000
    # A heater using less than configured, or solar feeding back: never below 0.
    _feed(load, 30, 30 + HOLD_SECONDS + 60, 1500, 2000)
    assert load.value(30 + HOLD_SECONDS + 60) == 0.0


def test_a_short_peak_steps_down_at_once_and_up_only_after_the_hold():
    load = OtherLoad()
    _feed(load, 0, 30, 500)
    load.add(60, 2500, 0)          # kettle on
    assert load.value(60) == 2500  # at once
    _feed(load, 90, 60 + HOLD_SECONDS - 30, 500)  # kettle off again
    assert load.value(60 + HOLD_SECONDS - 30) == 2500  # still held
    _feed(load, 60 + HOLD_SECONDS, 60 + HOLD_SECONDS + 30, 500)
    assert load.value(60 + HOLD_SECONDS + 30) == 500


def test_a_stale_reading_counts_as_none():
    load = OtherLoad()
    assert load.value(0) is None
    load.add(0, 900, 0)
    assert load.value(MAX_AGE_SECONDS) == 900
    assert load.value(MAX_AGE_SECONDS + 1) is None


def test_a_repeated_reading_keeps_the_highest():
    load = OtherLoad()
    load.add(5, 1000, 0)
    load.add(5, 1200, 0)
    load.add(4, 9000, 0)  # out of order: ignored
    assert load.value(5) == 1200


def test_after_a_step_down_the_old_draw_counts_until_the_meter_caught_up():
    from custom_components.virtual_climate_controller.core.house_load import SETTLE_SECONDS, HeldDraw

    held = HeldDraw()
    assert held.value("a", 0, 2000) == 2000
    assert held.value("a", 100, 2000) == 2000   # stays high for a while
    assert held.value("a", 101, 800) == 2000    # just stepped down: the meter still sees 2000
    assert held.value("a", 100 + SETTLE_SECONDS + 1, 800) == 800
    assert held.value("a", 200, 2000) == 2000   # a step up counts at once
    assert held.value("b", 200, 0) == 0
