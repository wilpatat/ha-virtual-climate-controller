"""derive_gas_rate_m3_per_hour: a pure function, see core/gas_rate.py."""
from datetime import timedelta

from custom_components.virtual_climate_controller.core.gas_rate import derive_gas_rate_m3_per_hour, rate_without_change
from homeassistant.util import dt as dt_util


def test_no_previous_reading_yet():
    assert derive_gas_rate_m3_per_hour(None, None, 100.0, dt_util.utcnow()) is None


def test_normal_case_m3_per_hour():
    now = dt_util.utcnow()
    prev_time = now - timedelta(hours=1)
    assert derive_gas_rate_m3_per_hour(1000.0, prev_time, 1002.0, now) == 2.0


def test_interval_too_short_is_rejected():
    now = dt_util.utcnow()
    prev_time = now - timedelta(seconds=5)
    assert derive_gas_rate_m3_per_hour(1000.0, prev_time, 1002.0, now) is None


def test_counter_reset_is_rejected_not_negative():
    now = dt_util.utcnow()
    prev_time = now - timedelta(hours=1)
    assert derive_gas_rate_m3_per_hour(1000.0, prev_time, 4.0, now) is None


def test_a_five_minute_meter_keeps_its_rate_between_updates():
    held = (0.6, 300.0)
    assert [rate_without_change(held, s) for s in (60, 240, 450, 451)] == [0.6, 0.6, 0.6, 0.0]


def test_no_change_seen_yet_is_unknown_first_and_zero_later():
    assert rate_without_change(None, 60) is None
    assert rate_without_change(None, 600) == 0.0
