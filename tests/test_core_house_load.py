"""core/house_load.py: the rest of the house from the P1 meter (bouwplan stap 6b)."""
import pytest

from custom_components.virtual_climate_controller.core.house_load import (
    FULL_HOLD_SECONDS, HOLD_SECONDS, MAX_AGE_SECONDS, OtherLoad, watts_from,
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


def test_a_short_peak_steps_down_at_once_and_comes_free_gradually():
    load = OtherLoad()
    _feed(load, 0, 30, 500)
    load.add(60, 2500, 0)          # kettle on
    assert load.value(60) == 2500  # at once
    _feed(load, 90, 60 + FULL_HOLD_SECONDS, 500)  # kettle off again
    assert load.value(60 + FULL_HOLD_SECONDS) == 2500  # still held in full
    halfway = (FULL_HOLD_SECONDS + HOLD_SECONDS) / 2
    _feed(load, 210, 60 + halfway, 500)
    assert load.value(60 + halfway) == 1500  # half of it has come free
    _feed(load, 60 + halfway + 30, 60 + HOLD_SECONDS, 500)
    assert load.value(60 + HOLD_SECONDS) == 500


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


def test_the_held_peak_comes_free_a_part_every_minute():
    load = OtherLoad(hold_seconds=300, max_age_seconds=1000)
    load.add(0, 9000, 0)
    load.add(10, 1000, 0)
    assert load.value(10) == 9000
    blocks = load.release(10)
    assert [seconds for seconds, _ in blocks] == [180, 240, 300]  # nothing in the first two minutes
    assert sum(watts for _, watts in blocks) == 8000
    assert max(watts for _, watts in blocks) < 8000 / 2  # in parts, not all at once


def test_nothing_to_release_without_a_peak():
    load = OtherLoad()
    assert load.release(0) == []
    load.add(0, 500, 0)
    assert load.release(10) == []


def test_an_appliance_that_keeps_switching_is_held_in_full():
    """Found in review 28 Dec: 60 s on and 210 s off made a heater switch 27 times an hour,
    because the peak came free before the appliance was back."""
    load = OtherLoad()
    planned = []
    for second in range(0, 3600, 10):
        load.add(second, 2500 if second % 270 < 60 else 0, 0)
        planned.append(load.value(second))
    assert set(planned[600 // 10:]) == {2500.0}  # after the second time it stays held
    after = [load.add(t, 0, 0) or load.value(t) for t in range(3600, 3600 + 700, 10)]
    assert after[-1] == 0.0  # and comes free once the appliance stops


def test_one_peak_still_comes_free_gradually():
    load = OtherLoad()
    load.add(0, 300, 0)
    load.add(10, 2800, 0)
    load.add(20, 300, 0)
    for second in range(30, 240, 10):
        load.add(second, 300, 0)
    assert 300 < load.value(230) < 2800


@pytest.mark.parametrize("on, off", [(420, 210), (480, 240), (900, 200)])
def test_a_slowly_cycling_appliance_is_held_in_full_too(on, off):
    """Review 28 Dec: with rises further apart than ten minutes it was not seen as repeating."""
    load = OtherLoad()
    released = 0
    for second in range(0, 4 * 3600, 10):
        high = second % (on + off) < on
        load.add(second, 2500 if high else 0, 0)
        if second > 2 * (on + off) and load.value(second) < 2500:
            released += 1
    assert released == 0

