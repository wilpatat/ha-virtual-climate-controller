"""Huis-energie (fase 4d vervolg): House.energy_snapshot() leest P1/gas/
tapwater-sensoren en levert de gas-opsplitsing - puur meten/berekenen, geen
sturing. Zie docs/design/cv-ketelsturing-opentherm.md's "Huis-energie"-sectie.
"""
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
    saved.gas_per_liter_hot_water = 0.0021
    await saved.save(hass)

    reloaded = House()
    await reloaded.ensure_loaded(hass)
    assert reloaded.p1_power_sensor == "sensor.p1_vermogen"
    assert reloaded.gas_sensor == "sensor.gasdebiet"
    assert reloaded.gas_per_liter_hot_water == 0.0021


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
