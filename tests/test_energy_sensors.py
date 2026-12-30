"""Estimated electric use (consumption.py) and the gas split (core/gas_totals.py)."""
from datetime import timedelta

from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry, async_fire_time_changed

from custom_components.virtual_climate_controller.consumption import CONSUMPTION
from custom_components.virtual_climate_controller.core.energy import EnergyCounter, period_totals
from custom_components.virtual_climate_controller.health_check import findings
from custom_components.virtual_climate_controller.core.gas_shares import GasShares
from custom_components.virtual_climate_controller.core.gas_totals import PENDING_SECONDS, GasTotals
from custom_components.virtual_climate_controller.const import CONF_BACKEND_TYPE, CONF_HEATER_ENTITY, DOMAIN
from custom_components.virtual_climate_controller.house import async_get_house
from custom_components.virtual_climate_controller.panel_data import rooms_overview, vcc_device

from .conftest import PHYSICAL, SETPOINT_PHYSICAL

POWER = "sensor.virtual_eurom_estimated_power"
ENERGY = "sensor.virtual_eurom_estimated_energy"
HOUSE_POWER = "sensor.vcc_huis_electric_heating_estimated_power"


def test_energy_counter_counts_the_previous_power_and_skips_gaps():
    counter = EnergyCounter({"a": 1.0})
    counter.tick(0, {"a": 1000})
    counter.tick(360, {"a": 0})
    assert counter.totals["a"] == 1.1
    counter.tick(720, {"a": 2000, "b": 500})
    counter.tick(720 + 3600, {"a": 2000, "b": 500})  # VCC did not look: nothing is made up
    assert counter.totals == {"a": 1.1, "b": 0.0}


def test_gas_totals_split_waits_for_the_meter():
    gas = GasTotals()
    gas.add_liters("2026-01-01", 0, 0.006, 0)
    gas.add_liters("2026-01-01", 100, 0.006, 60)  # 0.6 m3 for the tap, not on the meter yet
    gas.add_gas(0.0, 60)
    gas.add_gas(1.0, 300)
    assert round(gas.hot_water, 3) == 0.6 and round(gas.heating, 3) == 0.4
    gas.add_liters("2026-01-02", 50, 0.006, 400)  # a new day starts at zero
    gas.add_gas(0.1, 500)
    assert round(gas.hot_water, 3) == 0.7 and round(gas.heating, 3) == 0.4


def test_gas_totals_hot_water_without_gas_lapses():
    gas = GasTotals()
    gas.add_liters("d", 0, 0.006, 0)
    gas.add_liters("d", 100, 0.006, 10)  # e.g. water from an electric boiler
    gas.add_gas(1.0, 10 + PENDING_SECONDS + 1)
    assert gas.hot_water == 0 and gas.heating == 1.0
    assert GasTotals(gas.to_dict()).to_dict() == {"heating": 1.0, "hot_water": 0.0}


def test_gas_shares_divide_by_who_asked_since_the_previous_gas():
    shares = GasShares()
    shares.weigh({"a": 100, "b": 50})
    shares.weigh({"a": 50})
    shares.add_gas("d1", 2.0)
    assert shares.used("a", "d1") == 1.5 and shares.used("b", "d1") == 0.5
    assert shares.rate("a", 0.8) == 0.8 and shares.rate("b", 0.8) == 0
    shares.weigh({})
    shares.add_gas("d1", 1.0)  # nobody asked since: the last who did keep nothing extra
    assert shares.used("a", "d1") == 1.5
    shares.add_gas("d2", 0.0)
    assert shares.used("a", "d2") == 0 and GasShares(shares.to_dict()).day == "d2"


async def _minutes(hass, freezer, count):
    for _ in range(count):
        freezer.tick(timedelta(minutes=1))
        async_fire_time_changed(hass, dt_util.utcnow())
        await hass.async_block_till_done()


async def test_heater_and_house_power_follow_the_real_stand(hass, controller, eurom, freezer):
    controller.values["power_high_watts"] = 2000
    hass.states.async_set(PHYSICAL, "heat", {**hass.states.get(PHYSICAL).attributes, "fan_mode": "high"})
    await hass.async_block_till_done()
    assert hass.states.get(POWER).state == "2000"
    assert hass.states.get(HOUSE_POWER).state == "2000"
    attributes = hass.states.get(ENERGY).attributes
    assert attributes["estimated"] is True and attributes["area"] is None
    assert attributes["device_class"] == "energy" and attributes["state_class"] == "total_increasing"
    start = float(hass.states.get(ENERGY).state)
    await _minutes(hass, freezer, 3)
    assert round(float(hass.states.get(ENERGY).state) - start, 2) == 0.10


async def test_a_heater_in_a_room_gives_room_sensors(hass, controller, eurom):
    area = ar.async_get(hass).async_create("Zolder")
    from homeassistant.helpers import device_registry as dr
    dr.async_get(hass).async_update_device(vcc_device(hass, controller).id, area_id=area.id)
    controller.values["power_high_watts"] = 1500
    hass.data[CONSUMPTION].tick()
    await hass.async_block_till_done()
    state = hass.states.get("sensor.vcc_huis_zolder_estimated_power")
    assert state.attributes["area"] == "Zolder" and state.attributes["heaters"] == [controller.name]
    assert hass.states.get(ENERGY).attributes["area"] == "Zolder"
    assert er.async_get(hass).async_get("sensor.vcc_huis_zolder_estimated_energy").area_id == area.id


async def test_without_wattage_the_power_is_unknown(hass, controller, eurom):
    hass.data[CONSUMPTION].tick()
    await hass.async_block_till_done()
    assert hass.states.get(POWER).state == "unknown"
    assert hass.states.get(HOUSE_POWER).attributes["incomplete"] is True


async def test_today_survives_a_reload(hass, controller, eurom):
    today = dt_util.now().date()
    controller.energy.restore([today.isoformat(), 250.0, 60.0], today)
    hass.data[CONSUMPTION].tick()
    assert await hass.config_entries.async_reload(controller.entry.entry_id)
    await hass.async_block_till_done()
    assert round(hass.data[DOMAIN][controller.entry.entry_id].energy.wh_today) == 250


async def test_gas_meter_is_split_over_tap_and_heating(hass, controller, freezer, hass_ws_client):
    client = await hass_ws_client(hass)
    meter = {"unit_of_measurement": "m³", "state_class": "total_increasing", "device_class": "gas"}
    flow = {"unit_of_measurement": "L/min"}
    hass.states.async_set("sensor.gas", "1000.000", meter)
    hass.states.async_set("sensor.tap", "0", flow)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/set_house", "gas_sensor": "sensor.gas",
                            "hot_water_flow_sensor": "sensor.tap", "gas_per_liter_hot_water": 0.006})
    assert (await client.receive_json())["success"]
    await hass.async_block_till_done()
    house = await async_get_house(hass)
    assert house.gas_per_liter_hot_water == 0.006
    await _minutes(hass, freezer, 1)
    hass.states.async_set("sensor.tap", "10", flow)
    await _minutes(hass, freezer, 5)
    hass.states.async_set("sensor.tap", "0", flow)
    await _minutes(hass, freezer, 1)
    hass.states.async_set("sensor.gas", "1001.000", meter)
    await _minutes(hass, freezer, 1)
    tap = float(hass.states.get("sensor.vcc_huis_gas_hot_water").state)
    heating = float(hass.states.get("sensor.vcc_huis_gas_heating").state)
    assert 0.2 < tap < 0.45 and round(tap + heating, 3) == 1.0


async def test_a_cv_device_gets_its_part_of_the_heating_gas(hass, setpoint_thermostat, freezer, monkeypatch):
    entry = MockConfigEntry(domain=DOMAIN, title="Virtual CV",
                            data={CONF_HEATER_ENTITY: SETPOINT_PHYSICAL, CONF_BACKEND_TYPE: "setpoint"})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    ctrl = hass.data[DOMAIN][entry.entry_id]
    meter = {"unit_of_measurement": "m³", "state_class": "total_increasing", "device_class": "gas"}
    hass.states.async_set("sensor.gas", "1000.0", meter)
    house = await async_get_house(hass)
    house.gas_sensor = "sensor.gas"
    # A thermostat that asks for heat; the control loop would switch this test one off again.
    monkeypatch.setattr(type(ctrl), "heating_now", property(lambda self: True))
    await _minutes(hass, freezer, 2)
    hass.states.async_set("sensor.gas", "1000.5", meter)
    await _minutes(hass, freezer, 1)
    today, rate = house.gas_share(hass, ctrl.source)
    assert today == 0.5 and rate is not None
    row = rooms_overview(hass)[0]["devices"][0]
    assert row["gas_today_m3"] == 0.5


async def test_an_earlier_period_comes_from_the_history(hass, controller, monkeypatch, hass_ws_client):
    area = ar.async_get(hass).async_create("Zolder")
    from homeassistant.helpers import device_registry as dr
    dr.async_get(hass).async_update_device(vcc_device(hass, controller).id, area_id=area.id)
    controller.values["power_high_watts"] = 1500
    hass.data[CONSUMPTION].tick()
    await hass.async_block_till_done()
    hass.config.components.add("recorder")

    def history(hass, start, end, ids, period, units, types):
        assert period == "5minute" and types == {"change"}
        at = start.timestamp()
        return {i: [{"start": at, "change": 1.0}, {"start": at + 300, "change": 0.5}] for i in ids if i.endswith("zolder_estimated_energy")}

    class Instance:
        async def async_add_executor_job(self, job, *args):
            return job(*args)

    monkeypatch.setattr("homeassistant.components.recorder.statistics.statistics_during_period", history)
    monkeypatch.setattr("homeassistant.components.recorder.get_instance", lambda hass: Instance())
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/energy_period",
                            "start": "2026-01-01T00:00:00Z", "end": "2026-01-02T00:00:00Z"})
    result = (await client.receive_json())["result"]
    assert result["rooms"] == [{"key": area.id, "name": "Zolder", "kwh": 1.5, "m3": 0}] and result["gas_meter_m3"] is None
    assert result["previous_rooms"] == {area.id: 1.5}
    assert result["total_kwh"] == 1.5 and result["previous_total_kwh"] == 1.5


def test_gas_per_room_counts_up():
    shares = GasShares()
    shares.weigh({"a": 1, "b": 1})
    shares.add_gas("d1", 2.0, {"a": "hall"})
    shares.weigh({"a": 1})
    shares.add_gas("d2", 1.0, {"a": "hall"})
    assert shares.rooms == {"hall": 2.0} and GasShares(shares.to_dict()).rooms == {"hall": 2.0}


def test_period_totals_take_the_meter_but_never_less_than_the_rooms():
    rooms = [{"kwh": 2.0, "m3": 0.5}]
    assert period_totals(rooms, 1.0, 0.2) == {"heating_m3": 0.8, "power_kwh": 2.0, "total_kwh": 9.84}
    assert period_totals(rooms, 0.0, 0.2)["heating_m3"] == 0.5


def test_health_names_a_room_that_takes_most_and_a_missing_gas_per_liter():
    rooms = [{"key": k, "name": k, "use_kwh": use, "devices": [], "sensors": ["s"]} for k, use in (("a", 8), ("b", 1), ("c", 1))]
    house = {"gas_sensor": "sensor.gas", "water_sensors": ["sensor.tap"], "outdoor_sensor": "sensor.out"}
    found = {f["code"]: f for f in findings(house, rooms)}
    assert found["room_uses_most"]["key"] == "a" and found["room_uses_most"]["params"] == {"percent": 80}
    assert "gas_liter_missing" in found
    quiet = [{**r, "use_kwh": r["use_kwh"] / 10} for r in rooms]
    assert "room_uses_most" not in {f["code"] for f in findings({**house, "gas_per_liter": 0.006}, quiet)}


async def test_the_gas_of_a_valve_zone_is_shared_over_its_valves(hass, cv_zone_valves, freezer, monkeypatch):
    from custom_components.virtual_climate_controller.const import CONF_ZONE_ENTITIES
    from .conftest import CV_ZONE_PHYSICALS

    entry = MockConfigEntry(domain=DOMAIN, title="Virtual CV zone", data={
        CONF_HEATER_ENTITY: CV_ZONE_PHYSICALS[0], CONF_ZONE_ENTITIES: CV_ZONE_PHYSICALS, CONF_BACKEND_TYPE: "cv_zone"})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    ctrl = hass.data[DOMAIN][entry.entry_id]
    meter = {"unit_of_measurement": "m³", "state_class": "total_increasing", "device_class": "gas"}
    hass.states.async_set("sensor.gas", "1000.0", meter)
    house = await async_get_house(hass)
    house.gas_sensor = "sensor.gas"
    monkeypatch.setattr(type(ctrl), "heating_now", property(lambda self: True))
    await _minutes(hass, freezer, 2)
    hass.states.async_set("sensor.gas", "1000.5", meter)
    await _minutes(hass, freezer, 1)
    assert [row["gas_today_m3"] for row in rooms_overview(hass)[0]["devices"]] == [0.25, 0.25]


async def test_the_energy_per_m3_of_gas_is_a_house_setting(hass, controller, hass_ws_client):
    assert period_totals([{"kwh": 0, "m3": 1}], None, 0)["total_kwh"] == 9.8
    assert period_totals([{"kwh": 0, "m3": 1}], None, 0, 11.5)["total_kwh"] == 11.5
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/set_house", "gas_kwh_per_m3": 11.5})
    assert (await client.receive_json())["success"]
    house = await async_get_house(hass)
    assert house.gas_kwh_per_m3 == 11.5 and house._data()["gas_kwh_per_m3"] == 11.5
