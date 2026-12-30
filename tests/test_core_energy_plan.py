"""Tests for the hourly demand, the price/PV plan and the SG Ready mode (pure core)."""
import math

import pytest

from custom_components.virtual_climate_controller.core.energy_plan import cheapest_hours, plan_hours
from custom_components.virtual_climate_controller.core.hourly_demand import hourly_demand_kwh, total_kwh
from custom_components.virtual_climate_controller.core.sg_ready import (
    BLOCKED,
    FORCED,
    NORMAL,
    RECOMMENDED,
    sg_ready_mode,
)

# --- uurverbruik ---------------------------------------------------------------

def test_demand_follows_q_times_the_temperature_gap():
    # q = 4 %/°C, doel 20, buiten 8: 12 graden verschil -> 48 %. Bij 10 kW maximum is dat 4.8 kWh per uur.
    assert hourly_demand_kwh(4.0, 20.0, [8.0], max_kw=10.0) == [4.8]


def test_demand_is_capped_between_zero_and_full_power():
    assert hourly_demand_kwh(4.0, 20.0, [30.0], max_kw=10.0) == [0.0]    # warmer dan doel: niets
    assert hourly_demand_kwh(4.0, 60.0, [-40.0], max_kw=10.0) == [10.0]  # extreem: vol vermogen, niet meer


def test_missing_outdoor_hour_stays_none_and_is_not_counted():
    hours = hourly_demand_kwh(4.0, 20.0, [8.0, None, float("nan")], max_kw=10.0)
    assert hours == [4.8, None, None]
    assert total_kwh(hours) == 4.8


def test_negative_max_power_is_refused():
    with pytest.raises(ValueError):
        hourly_demand_kwh(4.0, 20.0, [8.0], max_kw=-1.0)


# --- goedkope uren ----------------------------------------------------------------

def test_cheapest_hours_are_the_lowest_prices_in_order():
    prices = [0.30, 0.10, 0.25, 0.10, 0.50]
    assert cheapest_hours(prices, 2) == [1, 3]  # gelijke prijs: vroegste uur blijft erbij
    assert cheapest_hours(prices, 0) == []


def test_cheapest_hours_skip_unknown_prices():
    assert cheapest_hours([None, 0.2, 0.1], 5) == [1, 2]


# --- uurplan met prijs en PV -------------------------------------------------------

def test_pv_covers_the_demand_when_the_sun_is_enough():
    hours, summary = plan_hours(prices=[0.30, 0.30], demand_kwh=[2.0, 2.0], pv_kwh=[3.0, 0.5], cheap_count=0)
    assert hours[0]["label"] == "zon"
    assert hours[0]["grid_kwh"] == 0.0 and hours[0]["cost_eur"] == 0.0
    assert hours[1]["grid_kwh"] == 1.5 and hours[1]["cost_eur"] == pytest.approx(0.45)
    assert summary["cost_eur"] == pytest.approx(0.45)
    assert summary["baseline_eur"] == pytest.approx(1.2)
    assert summary["saved_by_pv_eur"] == pytest.approx(0.75)


def test_cheap_hours_are_labelled_goedkoop_when_the_sun_is_not_enough():
    hours, _ = plan_hours(prices=[0.10, 0.40], demand_kwh=[1.0, 1.0], pv_kwh=[0.0, 0.0], cheap_count=1)
    assert [h["label"] for h in hours] == ["goedkoop", "normaal"]


def test_unknown_price_or_demand_is_marked_not_estimated():
    hours, summary = plan_hours(prices=[None, 0.2], demand_kwh=[1.0, None], pv_kwh=[0.0, 0.0], cheap_count=1)
    assert hours[0]["label"] == hours[1]["label"] == "onbekend"
    assert summary["cost_eur"] == 0.0


def test_plan_refuses_mismatched_lengths_and_negative_pv():
    with pytest.raises(ValueError):
        plan_hours(prices=[0.1], demand_kwh=[1.0, 1.0], pv_kwh=[0.0])
    with pytest.raises(ValueError):
        plan_hours(prices=[0.1], demand_kwh=[1.0], pv_kwh=[-0.5])


def test_non_finite_price_is_refused():
    with pytest.raises(ValueError):
        plan_hours(prices=[math.inf], demand_kwh=[1.0], pv_kwh=[0.0])


# --- SG Ready -----------------------------------------------------------------------

@pytest.mark.parametrize(
    ("kwargs", "mode"),
    [
        ({"price_eur_kwh": 0.25}, NORMAL),
        ({"price_eur_kwh": 0.05}, RECOMMENDED),
        ({"price_eur_kwh": 0.40}, BLOCKED),
        ({"price_eur_kwh": 0.40, "pv_surplus_kw": 1.5}, RECOMMENDED),
        ({"price_eur_kwh": 0.40, "pv_surplus_kw": 3.5}, FORCED),
        ({"price_eur_kwh": -0.02}, FORCED),
        ({"price_eur_kwh": 0.05, "grid_limited": True}, BLOCKED),
        ({"price_eur_kwh": None}, NORMAL),
        ({"price_eur_kwh": math.nan}, NORMAL),
    ],
)
def test_sg_ready_mode_by_price_and_surplus(kwargs, mode):
    assert sg_ready_mode(**kwargs)[0] == mode


def test_grid_limit_beats_a_negative_price():
    assert sg_ready_mode(-0.1, grid_limited=True)[0] == BLOCKED


def test_sg_ready_gives_a_reason_for_every_mode():
    for kwargs in ({"price_eur_kwh": 0.25}, {"price_eur_kwh": -0.1}, {"price_eur_kwh": 0.4}):
        mode, reason = sg_ready_mode(**kwargs)
        assert reason
