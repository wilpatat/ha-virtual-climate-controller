"""Tapwater vandaag (core/hot_water.py): pure daily counter, no Home Assistant."""
from datetime import datetime, timedelta

from custom_components.virtual_climate_controller.core.hot_water import (
    DailyHotWater, liters, liters_per_minute,
)

T0 = datetime(2026, 12, 22, 8, 0)


def test_flow_is_added_up_between_readings():
    c = DailyHotWater()
    c.tick(T0, flow_l_min=6.0)
    c.tick(T0 + timedelta(minutes=2), flow_l_min=0.0)  # 2 min at 6 L/min
    snap = c.tick(T0 + timedelta(minutes=30), flow_l_min=0.0)
    assert snap["liters"] == 12.0
    assert snap["source"] == "flow"


def test_a_gap_is_not_bridged_and_marks_the_day_incomplete():
    c = DailyHotWater()
    c.tick(T0, flow_l_min=6.0)
    snap = c.tick(T0 + timedelta(hours=2), flow_l_min=0.0)  # HA was down
    assert snap["liters"] == 0.0
    assert snap["complete"] is False


def test_midnight_resets_and_counts_as_complete_when_live():
    c = DailyHotWater()
    c.tick(datetime(2026, 12, 22, 23, 58), flow_l_min=0.0)
    c.tick(datetime(2026, 12, 22, 23, 59), flow_l_min=5.0)
    snap = c.tick(datetime(2026, 12, 23, 0, 1), flow_l_min=0.0)
    assert snap["day"] == "2026-12-23"
    assert snap["complete"] is True
    # the two minutes across midnight are counted on the new day (one reading interval)
    assert snap["liters"] == 10.0


def test_first_day_ever_is_incomplete():
    c = DailyHotWater()
    assert c.tick(T0, flow_l_min=0.0)["complete"] is False


def test_meter_is_exact_from_its_own_stand():
    c = DailyHotWater()
    c.tick(datetime(2026, 12, 22, 23, 59), meter_l=1000.0)
    c.tick(datetime(2026, 12, 23, 0, 0), meter_l=1000.0)
    snap = c.tick(datetime(2026, 12, 23, 9, 0), meter_l=1042.5)
    assert snap["liters"] == 42.5
    assert snap["source"] == "meter"
    assert snap["complete"] is True


def test_meter_survives_a_restart_through_to_dict():
    c = DailyHotWater()
    c.tick(datetime(2026, 12, 23, 0, 0), meter_l=1000.0)
    c.tick(datetime(2026, 12, 23, 8, 0), meter_l=1010.0)
    restored = DailyHotWater.from_dict(c.to_dict())
    assert restored.tick(datetime(2026, 12, 23, 12, 0), meter_l=1030.0)["liters"] == 30.0


def test_a_meter_that_goes_backwards_restarts_and_is_not_exact():
    c = DailyHotWater()
    c.tick(datetime(2026, 12, 23, 0, 0), meter_l=1000.0)
    c.tick(datetime(2026, 12, 23, 8, 0), meter_l=1010.0)
    snap = c.tick(datetime(2026, 12, 23, 9, 0), meter_l=5.0)
    assert snap["liters"] == 10.0
    assert snap["complete"] is False


def test_unit_conversion():
    assert liters_per_minute(6, "L/min") == 6
    assert liters_per_minute(0.36, "m³/h") == 6
    assert liters_per_minute(360, "L/h") == 6
    assert liters_per_minute(1, "W") is None
    assert liters(1.5, "m³") == 1500
    assert liters(20, "L") == 20
