"""Huis-energie (fase 4d vervolg): House.energy_snapshot() leest P1/gas/
tapwater-sensoren en levert de gas-opsplitsing - puur meten/berekenen, geen
sturing. Zie docs/design/cv-ketelsturing-opentherm.md's "Huis-energie"-sectie.
"""
from datetime import timedelta

import pytest

from homeassistant.util import dt as dt_util

from custom_components.virtual_climate_controller.house import House, async_get_house


async def test_snapshot_is_all_none_without_any_sensor_configured(hass):
    house = await async_get_house(hass)
    assert house.energy_snapshot(hass) == {
        "p1_power": None,
        "gas_rate": None,
        "hot_water_flow": None,
        "supply_temp": None,
        "return_temp": None,
        "gas_split": None,
        "hot_water_today": None,
        "other_load": None,
        "gas_leak_warning": None,
        "gas_diff": None,
    }


async def test_snapshot_reads_configured_sensors(hass):
    house = await async_get_house(hass)
    house.p1_power_sensor = "sensor.p1_vermogen"
    house.gas_sensor = "sensor.gasdebiet"
    house.hot_water_flow_sensor = "sensor.warmwaterdebiet"
    house.supply_temp_sensor = "sensor.cv_aanvoer"
    house.return_temp_sensor = "sensor.cv_retour"
    house.gas_per_liter_hot_water = 0.002
    hass.states.async_set("sensor.p1_vermogen", "1800")
    hass.states.async_set("sensor.gasdebiet", "2.0")
    hass.states.async_set("sensor.warmwaterdebiet", "5.0")
    hass.states.async_set("sensor.cv_aanvoer", "55.0")
    hass.states.async_set("sensor.cv_retour", "45.0")

    snap = house.energy_snapshot(hass)

    assert snap["p1_power"] == 1800.0
    assert snap["gas_rate"] == 2.0
    assert snap["hot_water_flow"] == 5.0
    assert snap["supply_temp"] == 55.0
    assert snap["return_temp"] == 45.0
    assert snap["gas_split"] == {"gas_for_hot_water": 0.6, "gas_for_heating": 1.4}


async def test_snapshot_treats_unavailable_sensor_as_none(hass):
    house = await async_get_house(hass)
    house.p1_power_sensor = "sensor.p1_vermogen"
    hass.states.async_set("sensor.p1_vermogen", "unavailable")
    assert house.energy_snapshot(hass)["p1_power"] is None


async def test_house_energy_settings_persist_and_reload(hass):
    """A fresh House() loading the same Store sees what an earlier one saved -
    the real round-trip, not just the process-lifetime hass.data cache."""
    saved = House()
    await saved.ensure_loaded(hass)
    saved.p1_power_sensor = "sensor.p1_vermogen"
    saved.gas_sensor = "sensor.gasdebiet"
    saved.water_meter_sensor = "sensor.watermeter"
    saved.gas_per_liter_hot_water = 0.0021
    await saved.save(hass)

    reloaded = House()
    await reloaded.ensure_loaded(hass)
    assert reloaded.p1_power_sensor == "sensor.p1_vermogen"
    assert reloaded.gas_sensor == "sensor.gasdebiet"
    assert reloaded.water_meter_sensor == "sensor.watermeter"
    assert reloaded.gas_per_liter_hot_water == 0.0021


async def test_cumulative_gas_meter_derives_rate_from_two_readings(hass):
    """The owner's own test gas meter is a cumulative m3-teller (state_class
    total_increasing), not a m3/h flow sensor - energy_snapshot() must read that from
    the sensor's own properties, not assume, and derive a rate instead of reporting
    the raw meter stand as if it were already m3/h (2026-12-21)."""
    house = await async_get_house(hass)
    house.gas_sensor = "sensor.gasmeter_stand"
    hass.states.async_set("sensor.gasmeter_stand", "1000.0",
                           {"state_class": "total_increasing", "unit_of_measurement": "m³"})
    house.gas_check(hass, dt_util.utcnow())  # the minute tick: the first reading, no rate yet
    assert house.energy_snapshot(hass)["gas_rate"] is None

    house._gas_prev_time = dt_util.utcnow() - timedelta(hours=1)
    hass.states.async_set("sensor.gasmeter_stand", "1002.0",
                           {"state_class": "total_increasing", "unit_of_measurement": "m³"})
    house.gas_check(hass, dt_util.utcnow())
    assert house.energy_snapshot(hass)["gas_rate"] == 2.0


async def test_panel_updates_do_not_reset_the_gas_rate_window(hass):
    """Regression: energy_snapshot() is called on every panel update. It used to derive the
    rate too, which moved the previous reading forward each time, so the minute tick never
    saw a 30 s interval and the rate stayed None (the gas card showed "–")."""
    house = await async_get_house(hass)
    house.gas_sensor = "sensor.gasmeter_stand"
    hass.states.async_set("sensor.gasmeter_stand", "1000.0",
                           {"state_class": "total_increasing", "unit_of_measurement": "m³"})
    house.gas_check(hass, dt_util.utcnow())
    house._gas_prev_time = dt_util.utcnow() - timedelta(hours=1)
    house._gas_prev_reading = 1000.0
    hass.states.async_set("sensor.gasmeter_stand", "1000.2",
                           {"state_class": "total_increasing", "unit_of_measurement": "m³"})
    before = house._gas_prev_time
    for _ in range(3):
        house.energy_snapshot(hass)
    assert house._gas_prev_time == before
    house.gas_check(hass, dt_util.utcnow())
    assert house.energy_snapshot(hass)["gas_rate"] == pytest.approx(0.2, rel=0.01)


async def test_gas_rate_sensor_without_total_state_class_is_read_directly(hass):
    """A sensor that already reports a flow rate (no state_class, or "measurement")
    is trusted as-is, same behaviour as before this change."""
    house = await async_get_house(hass)
    house.gas_sensor = "sensor.gasdebiet_rate"
    hass.states.async_set("sensor.gasdebiet_rate", "1.5", {"unit_of_measurement": "m³/h"})
    assert house.energy_snapshot(hass)["gas_rate"] == 1.5


async def test_allocate_power_with_no_max_grants_every_request(hass):
    house = await async_get_house(hass)
    result = house.allocate_power([("eurom_1", 0, 2000.0), ("eurom_2", 0, 1200.0)])
    assert result == {"eurom_1": 2000.0, "eurom_2": 1200.0}


async def test_allocate_power_respects_configured_max(hass):
    house = await async_get_house(hass)
    house.max_power_watts = 2500.0
    result = house.allocate_power([("eurom_1", 0, 2000.0), ("eurom_2", 1, 2000.0)])
    assert result == {"eurom_1": 2000.0, "eurom_2": 500.0}


async def test_max_power_watts_persists_and_reloads(hass):
    saved = House()
    await saved.ensure_loaded(hass)
    saved.max_power_watts = 5750.0
    await saved.save(hass)

    reloaded = House()
    await reloaded.ensure_loaded(hass)
    assert reloaded.max_power_watts == 5750.0


async def test_hot_water_today_counts_the_flow_sensor_and_prefers_a_meter(hass):
    """Bouwplan V2 (2026-12-22): House feeds the daily counter from the coupled sensors,
    with their own units; a coupled water meter wins over adding up the flow."""
    house = await async_get_house(hass)
    assert house.energy_snapshot(hass)["hot_water_today"] is None  # nothing coupled
    house.hot_water_flow_sensor = "sensor.tapdebiet"
    now = dt_util.now().replace(hour=10, minute=0, second=0, microsecond=0)
    hass.states.async_set("sensor.tapdebiet", "0.36", {"unit_of_measurement": "m³/h"})  # 6 L/min
    house.hot_water_tick(hass, now)
    hass.states.async_set("sensor.tapdebiet", "0", {"unit_of_measurement": "m³/h"})
    house.hot_water_tick(hass, now + timedelta(minutes=2))
    assert house.hot_water.snapshot()["liters"] == 12.0
    assert house.hot_water.snapshot()["source"] == "flow"

    house.water_meter_sensor = "sensor.watermeter"
    hass.states.async_set("sensor.watermeter", "1.5", {"unit_of_measurement": "m³"})
    house.hot_water_tick(hass, now + timedelta(minutes=3))
    hass.states.async_set("sensor.watermeter", "1.51", {"unit_of_measurement": "m³"})
    house.hot_water_tick(hass, now + timedelta(minutes=4))
    assert house.hot_water.snapshot()["source"] == "meter"
    assert house.hot_water.snapshot()["liters"] == 22.0  # the 12 L so far, plus 10 L on the meter
