"""Derive a momentary gas flow rate (m3/h) from a cumulative gas-meter
reading (state_class total/total_increasing, unit m3) for a sensor that
reports a meter stand rather than a rate - see House._gas_rate, house.py.
Pure, no I/O: given two consecutive (reading, time) points, works out m3/h.
"""

MIN_INTERVAL_SECONDS = 30  # a near-zero interval (fast poll, HA restart replaying
# the last state) would blow up into a wild/jittery rate - no rate beats a wrong one.


# A smart meter passes the gas stand on only every 5 minutes (older ones: once an hour), so the
# rate is measured from one change to the next and held in between.
UNKNOWN_UNTIL_SECONDS = 600  # no change seen yet: say nothing, then "no gas"
MIN_HOLD_SECONDS = 120
MAX_HOLD_SECONDS = 5400  # an hourly meter, with some slack


def rate_without_change(held, elapsed):
    """The rate while the stand has not moved for `elapsed` seconds. held is (rate, interval) of
    the last change, or None before the first one."""
    if held is None:
        return None if elapsed < UNKNOWN_UNTIL_SECONDS else 0.0
    rate, interval = held
    hold = min(MAX_HOLD_SECONDS, max(MIN_HOLD_SECONDS, 1.5 * interval))
    return rate if elapsed <= hold else 0.0


def derive_gas_rate_m3_per_hour(prev_reading, prev_time, reading, now, min_interval_seconds=MIN_INTERVAL_SECONDS):
    """None whenever a rate can't honestly be derived: no previous reading yet,
    the readings are too close together in time, or the counter went backwards
    (a meter reset or replacement) - never a guessed or negative rate.
    """
    if prev_reading is None or prev_time is None or reading is None:
        return None
    interval = (now - prev_time).total_seconds()
    if interval < min_interval_seconds:
        return None
    if reading < prev_reading:
        return None
    return round((reading - prev_reading) / interval * 3600.0, 4)
