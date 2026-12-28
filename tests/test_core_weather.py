"""Tests for the wind correction of the outdoor temperature (core/weather.py)."""
import math

import pytest

from custom_components.virtual_climate_controller.core.weather import (
    WIND_FREE_MS,
    WIND_K,
    kmh_to_ms,
    valid_wind_ms,
    wind_adjusted_outdoor,
)


def test_kmh_to_ms_converts_wind_speed():
    assert kmh_to_ms(36.0) == pytest.approx(10.0)
    assert kmh_to_ms(0.0) == 0.0


@pytest.mark.parametrize("wind", [None, "", "onbekend", float("nan"), -1.0, 61.0])
def test_invalid_wind_is_ignored(wind):
    assert valid_wind_ms(wind) is None
    assert wind_adjusted_outdoor(5.0, wind) == 5.0


def test_calm_or_light_wind_leaves_outdoor_unchanged():
    assert wind_adjusted_outdoor(4.0, 0.0) == 4.0
    assert wind_adjusted_outdoor(4.0, WIND_FREE_MS) == 4.0


def test_strong_wind_lowers_effective_outdoor():
    # 10 m/s: 8 m/s boven de vrije grens, dus 8 * WIND_K lager.
    assert wind_adjusted_outdoor(4.0, 10.0) == pytest.approx(4.0 - WIND_K * 8.0)


def test_correction_grows_linearly_with_wind():
    values = [wind_adjusted_outdoor(0.0, w) for w in (3.0, 5.0, 7.0, 9.0)]
    steps = [a - b for a, b in zip(values, values[1:])]
    assert all(math.isclose(s, 2 * WIND_K) for s in steps)


def test_no_outdoor_temperature_gives_none():
    assert wind_adjusted_outdoor(None, 8.0) is None


def test_result_is_a_float_and_never_higher_than_measured():
    for wind in (0.0, 2.0, 2.5, 8.0, 30.0):
        result = wind_adjusted_outdoor(7, wind)
        assert isinstance(result, float)
        assert result <= 7.0


def test_wind_from_the_weather_station_keeps_its_unit():
    from custom_components.virtual_climate_controller.core.weather import wind_to_ms

    assert round(wind_to_ms(36, "km/h"), 2) == 10.0
    assert round(wind_to_ms(36, None), 2) == 10.0
    assert wind_to_ms(5, "m/s") == 5.0
    assert wind_to_ms(5, "Beaufort") is None
