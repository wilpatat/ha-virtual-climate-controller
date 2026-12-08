"""Phase C: room temperature, sensor group and outdoor temperature in HA."""
from datetime import timedelta

from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_fire_time_changed

from custom_components.eurom_virtual_climate.const import DOMAIN

from .conftest import PHYSICAL, VIRTUAL


def _diag(hass, key):
    entity_id = er.async_get(hass).async_get_entity_id("sensor", DOMAIN, f"{DOMAIN}_{PHYSICAL}_diag_{key}")
    return hass.states.get(entity_id)


async def _advance(hass, freezer, seconds, step=30):
    for _ in range(0, int(seconds), step):
        freezer.tick(timedelta(seconds=step))
        async_fire_time_changed(hass, dt_util.utcnow())
        await hass.async_block_till_done(wait_background_tasks=True)


async def _configure(hass, controller, sensors, outdoor_weather=None, outdoor_sensor=None):
    entry = controller.entry
    result = await hass.config_entries.options.async_init(entry.entry_id)
    assert result["type"] is FlowResultType.FORM and result["step_id"] == "init"
    data = {"room_sensors": [s[0] for s in sensors]}
    if outdoor_weather:
        data["outdoor_weather"] = outdoor_weather
    if outdoor_sensor:
        data["outdoor_sensor"] = outdoor_sensor
    result = await hass.config_entries.options.async_configure(result["flow_id"], data)
    if sensors:
        assert result["step_id"] == "sensors"
        fields = {}
        for eid, include, weight, correction in sensors:
            fields.update({f"{eid} include": include, f"{eid} weight": weight, f"{eid} correction": correction})
        result = await hass.config_entries.options.async_configure(result["flow_id"], fields)
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()
    return hass.data[DOMAIN][entry.entry_id]


async def test_without_sensors_room_is_reading_minus_lead(hass, eurom, controller, freezer):
    controller = await _configure(hass, controller, [])
    eurom.set_room(15, sensor=False)
    await controller.set_climate_request(hvac_mode="heat", temperature=20)
    await _advance(hass, freezer, 60)
    await _advance(hass, freezer, 60)
    assert eurom.fan_mode == "high"
    for reading in (16, 17, 18, 19):  # the Eurom reading runs ahead while it heats
        eurom.set_room(reading, sensor=False)
        await _advance(hass, freezer, 10 * 60)
    state = hass.states.get(VIRTUAL)
    assert state.attributes["room_temperature_source"] == "heater_minus_lead"
    assert state.attributes["heater_reading"] == 19
    assert state.attributes["current_temperature"] < 17
    assert controller.measurement.lead > 3
    # Since 0.8.0b3 band control regulates on the room as the thermostat shows it.
    assert controller.delta == round(20 - controller.room_temperature, 3)
    assert eurom.hvac_mode != "off"  # reading 19 at target 20, but the room is still cold


async def test_sensor_group_with_weights_and_corrections(hass, eurom, controller):
    hass.states.async_set("sensor.kamer_a", "18.4", {"device_class": "temperature", "unit_of_measurement": "°C"})
    hass.states.async_set("sensor.kamer_b", "19.0", {"device_class": "temperature", "unit_of_measurement": "°C"})
    hass.states.async_set("sensor.kamer_c", "25.0", {"device_class": "temperature", "unit_of_measurement": "°C"})
    ctrl = await _configure(hass, controller, [
        ("sensor.kamer_a", True, 2.0, -0.4),
        ("sensor.kamer_b", True, 1.0, 0.0),
        ("sensor.kamer_c", False, 1.0, 0.0),
    ])
    state = hass.states.get(VIRTUAL)
    assert state.attributes["current_temperature"] == round((18.0 * 2 + 19.0) / 3, 1)
    assert state.attributes["room_temperature_source"] == "sensor_group"
    room = _diag(hass, "room")
    assert room.attributes["source"] == "sensor_group"
    assert room.attributes["used"] == ["sensor.kamer_a", "sensor.kamer_b"]

    # A sensor going away drops out; all gone falls back to the estimate.
    hass.states.async_set("sensor.kamer_a", "unavailable")
    await hass.async_block_till_done()
    assert hass.states.get(VIRTUAL).attributes["current_temperature"] == 19.0
    hass.states.async_set("sensor.kamer_b", "unavailable")
    await hass.async_block_till_done()
    assert ctrl.measurement.room_source == "heater_minus_lead"


async def test_outdoor_weather_first_then_sensor_then_hold(hass, eurom, controller, freezer):
    hass.states.async_set("weather.buienradar", "cloudy", {"temperature": 4.5})
    hass.states.async_set("sensor.buiten", "6.0", {"device_class": "temperature", "unit_of_measurement": "°C"})
    await _configure(hass, controller, [], outdoor_weather="weather.buienradar", outdoor_sensor="sensor.buiten")
    assert float(_diag(hass, "outdoor").state) == 4.5
    assert _diag(hass, "outdoor").attributes["source"] == "weather.buienradar"

    hass.states.async_set("weather.buienradar", "unavailable", {})
    await hass.async_block_till_done()
    assert float(_diag(hass, "outdoor").state) == 6.0

    hass.states.async_set("sensor.buiten", "unavailable")
    await hass.async_block_till_done()
    await _advance(hass, freezer, 2 * 3600, step=300)
    assert float(_diag(hass, "outdoor").state) == 6.0  # held
    await _advance(hass, freezer, 1.5 * 3600, step=300)
    assert _diag(hass, "outdoor").state == "unknown"


async def test_band_follows_the_room_the_thermostat_shows(hass, eurom, controller, freezer):
    """0.8.0b3: the Eurom reading runs ahead of the room. At target 17 a reading
    of 19 with the room at 15 must keep heating (SHC sees 15 and expects heat),
    a room sensor change alone is enough to act, and the heater limit holds."""
    VIRTUAL_ROOM = "sensor.test_room"
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 11)
    assert eurom.hvac_mode != "off"
    eurom.set_room(19, sensor=False)  # reading ahead, room still 15
    await _advance(hass, freezer, 11)
    assert eurom.hvac_mode != "off"
    assert hass.states.get(VIRTUAL).attributes["hvac_action"] == "heating"
    # Only the room sensor reaches the target: the heater goes off.
    hass.states.async_set(VIRTUAL_ROOM, "17.0", {"device_class": "temperature", "unit_of_measurement": "°C"})
    await _advance(hass, freezer, 3)
    assert eurom.hvac_mode == "off"
    # Room cold again, but the Eurom reading at the hard limit: stays off.
    hass.states.async_set(VIRTUAL_ROOM, "14.0", {"device_class": "temperature", "unit_of_measurement": "°C"})
    eurom.set_room(30, sensor=False)
    await _advance(hass, freezer, 11)
    await _advance(hass, freezer, 11)
    assert eurom.hvac_mode == "off"


async def test_removed_diagnostic_sensors_are_cleaned_up(hass, eurom, controller):
    """Sensors dropped in 0.8.1 disappear from the registry; the useful ones stay."""
    registry = er.async_get(hass)
    entry = controller.entry
    registry.async_get_or_create("sensor", DOMAIN, f"{DOMAIN}_{PHYSICAL}_diag_reason", config_entry=entry)
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert registry.async_get_entity_id("sensor", DOMAIN, f"{DOMAIN}_{PHYSICAL}_diag_reason") is None
    assert _diag(hass, "room") is not None and _diag(hass, "status") is not None
    lead = registry.async_get(registry.async_get_entity_id("sensor", DOMAIN, f"{DOMAIN}_{PHYSICAL}_diag_lead"))
    assert lead.disabled_by is not None


async def test_heater_lead_is_learned_from_the_room_sensor(hass, eurom, controller, freezer):
    """With a room sensor, VCC learns the lead per stage at each step of the
    Eurom reading once the stage has settled, and uses it instead of the setting."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=25)
    await _advance(hass, freezer, 60)
    await _advance(hass, freezer, 60)
    assert eurom.fan_mode == "high"
    await _advance(hass, freezer, 70 * 60, step=60)  # High has run for more than 3 lag times
    for reading in (20, 21, 20, 21):
        eurom.set_room(reading, sensor=False)  # the room sensor stays at 15
        await _advance(hass, freezer, 60)
    learned = controller.measurement.lead_learned["high"]
    assert learned["samples"] == 3, controller.measurement.lead_reason
    assert 5.0 <= learned["used"] <= 6.0
    assert controller.measurement.estimator.lead_per_stage["high"] == learned["used"]
    await controller.reset_learning()
    assert controller.measurement.lead_learned["high"]["samples"] == 0
    assert controller.measurement.estimator.lead_per_stage["high"] == controller.values["lead_high"]


async def test_learned_lead_stays_after_the_room_sensor_is_removed(hass, eurom, controller, freezer):
    """Calibration: link a room sensor for a while, then remove it. What VCC
    learned about the lead per stage is kept and used without the sensor."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=25)
    await _advance(hass, freezer, 60)
    await _advance(hass, freezer, 60)
    await _advance(hass, freezer, 70 * 60, step=60)
    for reading in (20, 21, 20, 21):
        eurom.set_room(reading, sensor=False)
        await _advance(hass, freezer, 60)
    used = controller.measurement.lead_learned["high"]["used"]
    assert controller.measurement.lead_learned["high"]["samples"] == 3
    assert used != controller.values["lead_high"]
    controller = await _configure(hass, controller, [])  # sensor removed, entry reloads
    assert controller.measurement.lead_learned["high"]["samples"] == 3
    assert controller.measurement.estimator.lead_per_stage["high"] == used


async def test_power_per_stage_is_a_setting(hass, eurom, controller):
    import pytest
    await controller.set_value("power_low", 30)
    await controller.set_value("power_medium", 50)
    assert controller.powers == {"off": 0, "low": 30.0, "medium": 50.0, "high": 100}
    assert controller.executor.powers == controller.powers
    with pytest.raises(ValueError):
        await controller.set_value("power_medium", 25)
    assert controller.values["power_medium"] == 50.0


async def test_keep_learning_off_freezes_what_was_learned(hass, eurom, controller, freezer):
    """With Keep learning off, VCC neither learns the loss number nor the heater lead,
    but keeps using what it learned; the choice survives a reload."""
    await controller.set_keep_learning(False)
    assert hass.states.get("switch.keep_learning").state == "off"
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=25)
    await _advance(hass, freezer, 60)
    await _advance(hass, freezer, 70 * 60, step=60)
    for reading in (20, 21, 20, 21):
        eurom.set_room(reading, sensor=False)
        await _advance(hass, freezer, 60)
    assert controller.measurement.lead_learned["high"]["samples"] == 0
    assert controller.measurement.lead_reason == "learning paused"
    assert controller.learner.skipped.get("learning paused", 0) > 0
    assert await hass.config_entries.async_reload(controller.entry.entry_id)
    await hass.async_block_till_done()
    assert hass.data[DOMAIN][controller.entry.entry_id].keep_learning is False
