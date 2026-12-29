"""Phase C: room temperature, sensor group and outdoor temperature in HA."""
from datetime import timedelta

from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import async_fire_time_changed

from custom_components.virtual_climate_controller.const import DOMAIN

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
    """Room sensors through the options flow; an outdoor source is the house's (bouwplan V20)."""
    if outdoor_weather or outdoor_sensor:
        from custom_components.virtual_climate_controller.house import async_get_house

        house = await async_get_house(hass)
        house.outdoor_weather, house.outdoor_sensor = outdoor_weather, outdoor_sensor
        # As the panel's House > Settings does (panel_settings.ws_set_house): a reload.
        await hass.config_entries.async_reload(controller.entry.entry_id)
        await hass.async_block_till_done()
    entry = controller.entry
    result = await hass.config_entries.options.async_init(entry.entry_id)
    assert result["type"] is FlowResultType.FORM and result["step_id"] == "init"
    data = {"room_sensors": [s[0] for s in sensors]}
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
    """A calibrated heater (maximum raised): the full modelled lead counts."""
    controller = await _configure(hass, controller, [])
    await controller.set_value("lead_cap", 10)
    await controller.set_value("lead_fade_after", 0)
    # The fitted lead (2.3/3.5/5.9 °C), as if calibrated: the factory default is 0 since 0.8.1b4.
    await controller.set_value("lead_low", 2.3)
    await controller.set_value("lead_medium", 3.5)
    await controller.set_value("lead_high", 5.9)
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


async def test_without_sensors_the_reading_is_the_truth(hass, eurom, controller, freezer):
    """Default since 0.8.1: the correction is at most max_lead (1 °C) either way, not just
    the half-degree band of the sensor itself - a fast-rising reading can briefly push the
    room estimate above the reading by close to that much before it settles back."""
    controller = await _configure(hass, controller, [])
    eurom.set_room(15, sensor=False)
    await controller.set_climate_request(hvac_mode="heat", temperature=20)
    await _advance(hass, freezer, 120)
    for reading in (16, 17, 18, 19):
        eurom.set_room(reading, sensor=False)
        await _advance(hass, freezer, 15 * 60)
    m = controller.measurement
    assert abs(m.lead) <= 1.0
    assert 18.0 <= controller.room_temperature <= 20.5
    assert m.warnings == []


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
    assert lead.disabled_by is None  # on by default: the dashboard shows it as "te warm gemeten"
    band = registry.async_get(registry.async_get_entity_id("sensor", DOMAIN, f"{DOMAIN}_{PHYSICAL}_diag_band_advice"))
    assert band.disabled_by is not None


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
    # 3 exact samples (weight 1.0 each) plus 3 coarse samples taken during the long
    # steady wait before any step (weight 0.3 each, once per lag time): 3.9, rounds to 4.
    assert learned["samples"] == 4, controller.measurement.lead_reason
    assert 4.0 <= learned["used"] <= 6.0
    assert controller.measurement.estimator.lead_per_stage["high"] == learned["used"]
    assert learned["calibrated"] and learned["at"] and learned["sensors"]
    await controller.reset_learning()  # the loss numbers only: the calibration stays
    assert controller.measurement.lead_learned["high"]["samples"] == 4
    await controller.reset_calibration()
    assert controller.measurement.lead_learned["high"]["samples"] == 0
    assert controller.measurement.estimator.lead_per_stage["high"] == controller.values["lead_high"]


async def test_heater_lead_learns_coarse_when_the_reading_never_steps(hass, eurom, controller, freezer):
    """A stage held near its target can hold the Eurom's whole-degree reading
    steady for hours without ever stepping it (seen on a real installation:
    ~2h45 of low/medium cycling with the reading pinned at one value) - with
    only exact, step-based samples this would never calibrate at all, no
    matter how long it ran. A coarse sample (the plain reading, no step)
    fills that gap once the stage has been steady for one lag time."""
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=25)
    await _advance(hass, freezer, 60)
    await _advance(hass, freezer, 60)
    assert eurom.fan_mode == "high"
    eurom.set_room(20, sensor=False)  # the reading steps once, then holds - the sensor stays at 15
    eurom.calls.clear()
    await _advance(hass, freezer, 15 * 60, step=60)  # under one lag time (22 min): nothing yet
    assert controller.measurement.lead_learned["high"]["samples"] == 0
    assert controller.measurement.lead_learner.learned.get("high", (None, 0.0))[1] == 0.0
    await _advance(hass, freezer, 10 * 60, step=60)  # past one lag time, reading still hasn't stepped
    learned = controller.measurement.lead_learned["high"]
    assert learned["learned"] == 5.0  # the plain reading (20) minus the room (15)
    assert 0 < controller.measurement.lead_learner.learned["high"][1] < 1
    # A further lag time of the same steady run earns another coarse sample
    # (not a repeat of the same one): running on keeps adding, every interval.
    weight_after_first = controller.measurement.lead_learner.learned["high"][1]
    await _advance(hass, freezer, 60 * 60, step=60)
    assert controller.measurement.lead_learner.learned["high"][1] > weight_after_first


async def test_short_cycling_runs_still_add_up_to_a_calibration(hass, eurom, controller, freezer, monkeypatch):
    """Real installation data (a Regelpad export, 2026-12-11): a heater with its target
    mostly met cycles low/medium on and off every 5-25 minutes. Some of these runs are
    short enough that, alone, they would never reach even the coarse steady threshold
    (one lag time). Before this fix, any drop to "off" reset the steady-time counter to
    zero, so a stage held near its target like this one almost never calibrated, no
    matter how long it ran in total. This replays that exact stage/duration sequence and
    checks it now does calibrate, by accumulating steady time across the short "off"
    gaps in between."""
    import json
    from pathlib import Path

    from custom_components.virtual_climate_controller.core.measure import COARSE_STEADY_LAGS, LeadLearner

    capture = json.loads((Path(__file__).parent / "data" / "stage_cycling_short_bursts_20261211.json").read_text())
    segments = [(s["stage"], s["seconds"]) for s in capture["segments"]]
    lag_seconds = capture["lag_minutes"] * 60
    shortest_active = min(seconds for stage, seconds in segments if stage != "off")
    assert shortest_active < COARSE_STEADY_LAGS * lag_seconds  # too short to calibrate alone

    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=25)
    measurement = controller.measurement
    monkeypatch.setattr(measurement, "_refresh_group", lambda: None)
    from custom_components.virtual_climate_controller.core.measure import GroupResult
    measurement.group_result = GroupResult(15.0, ("sensor.room",), ())
    measurement.estimator.reading = 20.0
    measurement.lead_learner = LeadLearner()  # start uncalibrated, independent of fixture setup

    forced_stage = {"value": "off"}
    monkeypatch.setattr(type(measurement), "stage", property(lambda self: forced_stage["value"]))

    for stage, seconds in segments:
        forced_stage["value"] = stage
        remaining = seconds
        while remaining > 0:
            step = min(60.0, remaining)
            measurement._track_stage(step)
            measurement._maybe_learn_lead_coarse()
            remaining -= step

    assert measurement.lead_learner.learned["low"][1] > 0  # some weight accumulated, from nothing
    assert measurement.lead_learner.samples("low") >= 1


async def test_a_stage_that_never_runs_stays_at_zero_not_broken(hass, eurom, controller, freezer, monkeypatch):
    """Real installation data (a Regelpad export, 2026-12-12), from the point the heater had
    updated to the accumulation fix: Medium and High both cycled extensively and both picked
    up real coarse samples in production, confirming the fix works there. Low did not run at
    all in this window. This replays the same sequence and checks Medium calibrates (long
    real runs easily clear the threshold) while Low, having had no run, stays at exactly zero
    - the same zero as a broken calibration, but for an entirely different, unremarkable
    reason: nothing to learn from yet, not a bug."""
    import json
    from pathlib import Path

    from custom_components.virtual_climate_controller.core.measure import GroupResult, LeadLearner

    capture = json.loads(
        (Path(__file__).parent / "data" / "stage_cycling_after_b7_update_20261212.json").read_text())
    segments = [(s["stage"], s["seconds"]) for s in capture["segments"]]

    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=25)
    measurement = controller.measurement
    monkeypatch.setattr(measurement, "_refresh_group", lambda: None)
    measurement.group_result = GroupResult(15.0, ("sensor.room",), ())
    measurement.estimator.reading = 20.0
    measurement.lead_learner = LeadLearner()

    forced_stage = {"value": "off"}
    monkeypatch.setattr(type(measurement), "stage", property(lambda self: forced_stage["value"]))

    for stage, seconds in segments:
        forced_stage["value"] = stage
        remaining = seconds
        while remaining > 0:
            step = min(60.0, remaining)
            measurement._track_stage(step)
            measurement._maybe_learn_lead_coarse()
            remaining -= step

    assert measurement.lead_learner.value("medium") is not None  # calibrated: long real runs add up
    assert "low" not in measurement.lead_learner.learned  # no run at all: zero, not broken


async def test_learned_lead_stays_after_the_room_sensor_is_removed(hass, eurom, controller, freezer):
    """Calibration: link a room sensor for a while, then remove it. What VCC
    learned about the lead per stage is kept and used without the sensor."""
    # A manually set Medium lead (the factory default is 0.0 since 0.8.1b4): shows
    # that an uncalibrated stage still only counts up to the general maximum.
    await controller.set_value("lead_medium", 3.5)
    eurom.set_room(15)
    await controller.set_climate_request(hvac_mode="heat", temperature=25)
    await _advance(hass, freezer, 60)
    await _advance(hass, freezer, 60)
    await _advance(hass, freezer, 70 * 60, step=60)
    for reading in (20, 21, 20, 21):
        eurom.set_room(reading, sensor=False)
        await _advance(hass, freezer, 60)
    used = controller.measurement.lead_learned["high"]["used"]
    assert controller.measurement.lead_learned["high"]["samples"] == 4
    assert used != controller.values["lead_high"]
    controller = await _configure(hass, controller, [])  # sensor removed, entry reloads
    assert controller.measurement.lead_learned["high"]["samples"] == 4
    assert controller.measurement.estimator.lead_per_stage["high"] == used
    # Calibrated: it counts in full without the sensor, not just the 1 °C maximum.
    assert controller.measurement.lead_learned["high"]["calibrated"]
    assert controller.measurement.estimator._target("high") == used
    assert controller.measurement.estimator._target("medium") == controller.values.get("lead_cap", 1.0)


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
    assert controller.keep_learning is False
    # A room setting since 0.10 (room_settings.py): no switch per device any more.
    assert hass.states.get("switch.virtual_eurom_keep_learning") is None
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


# --- 0.8.1: warnings and Repairs ------------------------------------------

from homeassistant.helpers import issue_registry as ir  # noqa: E402
from pytest_homeassistant.common import MockConfigEntry  # noqa: E402

from custom_components.virtual_climate_controller.const import CONF_HEATER_ENTITY  # noqa: E402


def _issue(hass, code, ctrl):
    return ir.async_get(hass).async_get_issue(DOMAIN, f"{code}_{ctrl.entry.entry_id}")


async def test_unavailable_room_sensor_warns_and_falls_back(hass, eurom, controller, freezer):
    hass.states.async_set("sensor.kamer", "18.0", {"device_class": "temperature", "unit_of_measurement": "°C"})
    ctrl = await _configure(hass, controller, [("sensor.kamer", True, 1.0, 0.0)])
    await _advance(hass, freezer, 60)
    assert ctrl.measurement.room_source == "sensor_group" and ctrl.measurement.warnings == []
    hass.states.async_set("sensor.kamer", "unavailable")
    await _advance(hass, freezer, 240)
    assert ctrl.measurement.room_source == "heater_minus_lead"  # falls back at once
    assert ctrl.measurement.warnings == []  # a short drop-out is not worth a warning
    await _advance(hass, freezer, 120)
    codes = [w["code"] for w in ctrl.measurement.warnings]
    assert codes == ["room_sensor_unavailable"]
    assert ctrl.measurement.warnings[0]["sensors"] == ["sensor.kamer"]
    assert _issue(hass, "room_sensor_unavailable", ctrl) is not None
    hass.states.async_remove("sensor.kamer")  # removed altogether: still the same warning
    await _advance(hass, freezer, 60)
    assert _issue(hass, "room_sensor_unavailable", ctrl) is not None
    hass.states.async_set("sensor.kamer", "18.2", {"device_class": "temperature", "unit_of_measurement": "°C"})
    await _advance(hass, freezer, 60)
    assert ctrl.measurement.warnings == []
    assert _issue(hass, "room_sensor_unavailable", ctrl) is None


async def test_a_sensor_of_another_room_is_refused(hass, eurom, controller):
    hass.states.async_set("sensor.kamer", "18.0", {"device_class": "temperature", "unit_of_measurement": "°C"})
    other = MockConfigEntry(domain=DOMAIN, data={CONF_HEATER_ENTITY: "climate.other"}, title="Virtual Other",
                            options={"room_sensors": [{"entity_id": "sensor.kamer"}]})
    other.add_to_hass(hass)
    result = await hass.config_entries.options.async_init(controller.entry.entry_id)
    result = await hass.config_entries.options.async_configure(result["flow_id"], {"room_sensors": ["sensor.kamer"]})
    assert result["type"] is FlowResultType.FORM and result["step_id"] == "init"
    assert result["errors"] == {"room_sensors": "sensor_shared"}
    assert "Virtual Other" in result["description_placeholders"]["heaters"]


async def test_a_sensor_shared_before_the_rule_is_reported(hass, eurom, controller, freezer):
    ctrl = await _configure(hass, controller, [("sensor.kamer", True, 1.0, 0.0)])
    other = MockConfigEntry(domain=DOMAIN, data={CONF_HEATER_ENTITY: "climate.other"}, title="Virtual Other",
                            options={"room_sensors": [{"entity_id": "sensor.kamer"}]})
    other.add_to_hass(hass)
    await _advance(hass, freezer, 60)
    shared = [w for w in ctrl.measurement.warnings if w["code"] == "sensor_shared"]
    assert shared and shared[0]["heaters"] == ["Virtual Other"]
    assert _issue(hass, "sensor_shared", ctrl).severity == ir.IssueSeverity.ERROR


async def test_safety_net_takes_over_when_heating_leans_on_the_correction(hass, eurom, controller, freezer):
    ctrl = await _configure(hass, controller, [])
    await ctrl.set_value("lead_fade_after", 30)
    ctrl.values.update({"delay": 10.0})
    eurom.set_room(15, sensor=False)
    await ctrl.set_climate_request(hvac_mode="heat", temperature=15)
    await _advance(hass, freezer, 60)
    m = ctrl.measurement
    # Force heating on the correction: the reading sits at the target, the estimate just below it.
    for _ in range(3):
        m.safety.advance(30 * 60, "medium", 16, 14.8, 15)
    assert m.safety.active and m.safety.trips == 1
    assert {"code": "safety_net_active", "factor": round(m.safety.factor, 2)} in m.warnings
    m.safety.trip_ages += [0.0, 0.0]
    await _advance(hass, freezer, 60)
    assert any(w["code"] == "reads_too_warm_often" for w in m.warnings)
    assert _issue(hass, "reads_too_warm_often", ctrl) is not None
    assert m.lead <= 1.0 * m.safety.factor + 1e-9


async def test_wind_from_the_weather_entity_lowers_the_effective_outdoor_temperature(hass, eurom, controller, freezer):
    """Wind (km/h from HA, 36 km/h = 10 m/s) lowers the temperature the learning and forecast use.

    The measured outdoor temperature stays as it is; only the effective one moves.
    """
    from custom_components.virtual_climate_controller.core.weather import WIND_K

    hass.states.async_set("weather.buienradar", "windy", {"temperature": 4.0, "wind_speed": 36.0})
    controller = await _configure(hass, controller, [], outdoor_weather="weather.buienradar")
    diag = _diag(hass, "outdoor")
    assert float(diag.state) == 4.0
    assert diag.attributes["wind_ms"] == 10.0
    assert diag.attributes["effective"] == round(4.0 - WIND_K * (10.0 - 2.0), 1)
    assert controller.measurement.outdoor_temperature == 4.0
    assert controller.measurement.outdoor_effective < 4.0


async def test_an_off_heater_decides_again_when_the_room_it_sees_changes(hass, controller, monkeypatch):
    """A sensor left out, or the estimate drifting down, with the heater off: nothing else
    asked for a new decision and a cold room stayed unheated."""
    measurement = controller.measurement
    seen, asked = [19.0], []
    monkeypatch.setattr(type(measurement), "room_temperature", property(lambda self: seen[0]))
    monkeypatch.setattr(type(measurement), "stage", property(lambda self: "off"))
    measurement._timer()  # the running tick would otherwise stay behind after the test
    monkeypatch.setattr(measurement, "_schedule", lambda: None)
    monkeypatch.setattr(controller, "room_changed", lambda: asked.append(True))

    measurement._tick(None)
    asked.clear()
    seen[0] = 18.9  # noise: not worth a decision
    measurement._tick(None)
    assert not asked
    seen[0] = 17.5
    measurement._tick(None)
    assert asked
