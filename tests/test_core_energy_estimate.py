"""Geschat verbruik per kachel (core/energy_estimate.py, buffer V10)."""
from datetime import date

from custom_components.virtual_climate_controller.core.energy_estimate import (
    RELIABLE_SECONDS,
    EnergyEstimate,
)

DAY = date(2026, 12, 27)


def test_a_steady_heater_uses_its_watts_over_the_time_it_was_on():
    e = EnergyEstimate()
    e.update(0.0, 2000.0, DAY)  # 2000 W vanaf t=0
    e.update(1800.0, 2000.0, DAY)  # half uur later nog steeds 2000 W
    e.update(3600.0, 0.0, DAY)  # uit om een uur
    # 2000 W x 1 uur = 2000 Wh
    assert round(e.wh_today) == 2000
    assert e.observed_seconds == 3600.0


def test_the_power_before_a_change_counts_until_the_change():
    e = EnergyEstimate()
    e.update(0.0, 660.0, DAY)  # Low
    e.update(600.0, 1320.0, DAY)  # 10 minuten Low, dan Medium
    e.update(1200.0, 0.0, DAY)  # 10 minuten Medium, dan uit
    assert round(e.wh_today, 1) == round(660 * 600 / 3600 + 1320 * 600 / 3600, 1)


def test_a_new_day_starts_at_zero():
    e = EnergyEstimate()
    e.update(0.0, 1000.0, DAY)
    e.update(3600.0, 1000.0, DAY)
    assert round(e.wh_today) == 1000
    e.update(3600.0, 1000.0, date(2026, 12, 28))
    assert e.wh_today == 0.0
    assert e.observed_seconds == 0.0


def test_no_time_passing_adds_nothing_and_negative_watts_count_as_zero():
    e = EnergyEstimate()
    e.update(10.0, -50.0, DAY)
    e.update(10.0, 2000.0, DAY)  # zelfde tijdstip: niets erbij
    e.update(3610.0, 0.0, DAY)  # 2000 W van t=10 tot t=3610 is precies een uur
    assert round(e.wh_today) == 2000
    assert e.observed_seconds == 3600.0


def test_reliable_only_after_enough_measured_time():
    e = EnergyEstimate()
    e.update(0.0, 1000.0, DAY)
    e.update(RELIABLE_SECONDS - 1, 1000.0, DAY)
    assert not e.reliable
    e.update(RELIABLE_SECONDS, 1000.0, DAY)
    assert e.reliable
