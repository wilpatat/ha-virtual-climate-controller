"""Units, gaps and meter changes in the house's readings (found 29 Dec)."""
from datetime import datetime, timedelta

from homeassistant.util import dt as dt_util

from custom_components.virtual_climate_controller.core.hot_water import DailyHotWater
from custom_components.virtual_climate_controller.house import async_get_house

METER = {"state_class": "total_increasing", "unit_of_measurement": "m\u00b3"}


async def test_the_snapshot_is_in_watts_and_litres_per_minute(hass):
    house = await async_get_house(hass)
    hass.states.async_set("sensor.p1", "7.2", {"unit_of_measurement": "kW"})
    hass.states.async_set("sensor.flow", "360", {"unit_of_measurement": "L/h"})
    house.p1_power_sensor, house.hot_water_flow_sensor = "sensor.p1", "sensor.flow"
    snapshot = house.energy_snapshot(hass)
    assert snapshot["p1_power"] == 7200
    assert snapshot["hot_water_flow"] == 6


async def test_an_hourly_meter_and_a_stopped_boiler_are_no_leak(hass, freezer):
    house = await async_get_house(hass)
    house.gas_sensor = "sensor.gas"
    house.boiler = {**house.boiler, "gas_ch": "sensor.ch", "gas_dhw": "sensor.dhw"}
    hass.states.async_set("sensor.dhw", "0")
    for minute in range(200):
        burning = minute < 120
        hass.states.async_set("sensor.ch", "1.0" if burning else "0")
        hass.states.async_set("sensor.gas", str(1000 + min(120, minute // 60 * 60) / 60), METER)
        house.gas_check(hass, dt_util.utcnow())
        assert house._gas_warning() is None, minute
        freezer.tick(timedelta(minutes=1))


async def test_another_meter_starts_afresh(hass):
    house = await async_get_house(hass)
    house.gas_sensor = "sensor.old"
    house._new_meters()
    house._gas_prev_reading, house._gas_prev_time = 5.0, dt_util.utcnow() - timedelta(hours=1)
    house.gas_sensor = "sensor.new"
    house._new_meters()
    assert house._gas_prev_reading is None


def test_a_meter_that_is_away_for_a_moment_loses_no_litres():
    water, start = DailyHotWater(), datetime(2026, 12, 29, 10, 0)
    water.tick(start, meter_l=1000)
    water.tick(start + timedelta(minutes=1), meter_l=1050)
    water.tick(start + timedelta(minutes=2))
    assert water.tick(start + timedelta(minutes=3), meter_l=1150)["liters"] == 150


async def _burn(hass, freezer, house, minutes, meter, warnings):
    for minute in range(minutes):
        burning, stand = meter(minute)
        hass.states.async_set("sensor.ch", "1.0" if burning else "0")
        hass.states.async_set("sensor.gas", str(stand), METER)
        house.gas_check(hass, dt_util.utcnow())
        if house._gas_warning():
            warnings.append(minute)
        freezer.tick(timedelta(minutes=1))


async def _boiler_house(hass):
    house = await async_get_house(hass)
    house.gas_sensor = "sensor.gas"
    house.boiler = {**house.boiler, "gas_ch": "sensor.ch", "gas_dhw": "sensor.dhw"}
    hass.states.async_set("sensor.dhw", "0")
    return house


async def test_a_meter_that_is_stuck_since_the_start_is_noticed(hass, freezer):
    house, warnings = await _boiler_house(hass), []
    await _burn(hass, freezer, house, 180, lambda minute: (True, 1000.0), warnings)
    assert warnings and warnings[0] <= 130


async def test_an_hourly_meter_after_a_restart_and_a_night_is_no_leak(hass, freezer):
    house, warnings = await _boiler_house(hass), []

    def meter(minute):  # burns, rests seven hours, burns again; the meter reports on the hour
        def burning(m):
            return m < 180 or m >= 600
        hour = minute // 60
        return burning(minute), round(1000 + sum(burning(m) for m in range(hour * 60)) / 60, 3)

    await _burn(hass, freezer, house, 800, meter, warnings)
    assert warnings == []


async def test_a_stand_in_m3_without_state_class_is_not_a_flow(hass):
    house = await _boiler_house(hass)
    hass.states.async_set("sensor.gas", "100", {"unit_of_measurement": "m\u00b3"})
    house.gas_check(hass, dt_util.utcnow())
    assert house.energy_snapshot(hass)["gas_rate"] is None


async def test_a_water_meter_that_stays_away_hands_over_to_the_flow_sensor(hass, freezer):
    freezer.move_to("2026-12-29 20:00:00+00:00")  # noon where the test clock is: not across midnight
    house = await async_get_house(hass)
    house.water_meter_sensor, house.hot_water_flow_sensor = "sensor.water", "sensor.flow"
    hass.states.async_set("sensor.water", "unavailable", {"unit_of_measurement": "L"})
    hass.states.async_set("sensor.flow", "8", {"unit_of_measurement": "L/min"})
    for _ in range(30):
        house.hot_water_tick(hass)
        freezer.tick(timedelta(minutes=1))
    assert house.hot_water_today()["liters"] > 100


async def test_a_stuck_meter_is_noticed_after_a_sensor_hiccup(hass, freezer):
    house, warnings = await _boiler_house(hass), []
    await _burn(hass, freezer, house, 30, lambda minute: (True, 1000.0), warnings)
    hass.states.async_set("sensor.ch", "unavailable")
    house.gas_check(hass, dt_util.utcnow())
    freezer.tick(timedelta(minutes=1))
    await _burn(hass, freezer, house, 180, lambda minute: (True, 1000.0), warnings)
    assert warnings


async def test_a_cycling_boiler_and_a_late_meter_are_no_leak(hass, freezer):
    house, warnings = await _boiler_house(hass), []

    def meter(minute):  # five on, five off; the meter reports every five minutes, two late
        def burning(m):
            return (m // 5) % 2 == 0
        seen = max(0, (minute - 2) // 5 * 5)
        return burning(minute), round(1000 + 1.0 * sum(burning(m) for m in range(seen)) / 60, 3)

    await _burn(hass, freezer, house, 480, meter, warnings)
    assert warnings == []


async def test_a_real_leak_is_still_found(hass, freezer):
    house, warnings = await _boiler_house(hass), []

    def meter(minute):  # the meter counts 0.3 m3/h more than the boiler burns
        return True, round(1000 + 1.3 * (minute // 5 * 5) / 60, 3)

    await _burn(hass, freezer, house, 300, meter, warnings)
    assert warnings and warnings[0] <= 120


def test_a_meter_away_for_a_long_time_keeps_the_day():
    water, start = DailyHotWater(), datetime(2026, 12, 29, 10, 0)
    water.tick(start, meter_l=1000)
    water.tick(start + timedelta(minutes=1), meter_l=1050)
    water.tick(start + timedelta(minutes=20), flow_l_min=0)
    water.tick(start + timedelta(minutes=21), flow_l_min=0)
    assert water.tick(start + timedelta(minutes=22), meter_l=1150)["liters"] == 150
