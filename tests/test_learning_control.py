"""Phase D: learning control in the closed loop with the simulated room."""
from datetime import timedelta

from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import async_fire_time_changed

from custom_components.virtual_climate_controller.const import DOMAIN

from .sim.room import FRACTION, Room
from .test_measuring import _configure

STEP = 10
ORDER = ("off", "low", "medium", "high")


def _stage(eurom):
    if eurom.hvac_mode == "off":
        return "off"
    return eurom.fan_mode if eurom.fan_mode in FRACTION else "off"


async def _run(hass, freezer, eurom, room, seconds, trace, room_sensor=None):
    for _ in range(0, int(seconds), STEP):
        stage = _stage(eurom)
        room.step(STEP, stage)
        if room.reading != eurom.current_temperature:
            eurom.set_room(room.reading)
        if room_sensor:
            hass.states.async_set(room_sensor, f"{room.room:.2f}",
                                  {"device_class": "temperature", "unit_of_measurement": "°C"})
        freezer.tick(timedelta(seconds=STEP))
        async_fire_time_changed(hass, dt_util.utcnow())
        await hass.async_block_till_done(wait_background_tasks=True)
        await hass.async_block_till_done(wait_background_tasks=True)
        trace.append((stage, room.room))


def _switches(trace):
    return sum(1 for a, b in zip(trace, trace[1:], strict=False) if a[0] != b[0])


async def _setup(hass, controller, room, *, sensor=True, intervention=100):
    hass.states.async_set("sensor.buiten", "8.0", {"device_class": "temperature", "unit_of_measurement": "°C"})
    if sensor:
        hass.states.async_set("sensor.kamer", f"{room.room:.2f}",
                              {"device_class": "temperature", "unit_of_measurement": "°C"})
    ctrl = await _configure(hass, controller, [("sensor.kamer", True, 1.0, 0.0)] if sensor else [],
                            outdoor_sensor="sensor.buiten")
    ctrl.values.update({"medium": 0.5, "high": 1.5, "hysteresis": 0.5, "delay": 10.0,
                        "max_overshoot": 2.0, "feedback_delay": 2.0})
    await ctrl.set_value("intervention", intervention)
    return ctrl


async def test_watching_phase_changes_nothing(hass, eurom, controller, freezer):
    """At 0 % the learned advice is shown but band control alone switches."""
    room = Room(room=16.0)
    eurom.set_room(room.reading)
    ctrl = await _setup(hass, controller, room, intervention=0)
    await ctrl.set_climate_request(hvac_mode="heat", temperature=18)
    trace = []
    await _run(hass, freezer, eurom, room, 2 * 3600, trace, "sensor.kamer")
    assert ctrl.decision["applied"] == "band"
    assert ctrl.decision["learned"] > 0
    # Since 0.8.0b3 band control regulates on the room, not the Eurom reading:
    # it heats steadily towards the target instead of cycling on the reading.
    assert _switches(trace) < 10
    assert trace[-1][1] > 17.5


async def test_full_intervention_holds_the_room(hass, eurom, controller, freezer):
    room = Room(room=16.0)
    eurom.set_room(room.reading)
    ctrl = await _setup(hass, controller, room)
    await ctrl.set_climate_request(hvac_mode="heat", temperature=18)
    trace = []
    await _run(hass, freezer, eurom, room, 6 * 3600, trace, "sensor.kamer")

    settled = [r for _, r in trace[3 * 360:]]
    assert abs(sum(settled) / len(settled) - 18) < 0.3
    assert max(abs(r - 18) for r in settled) < 0.6
    assert _switches(trace) < 40
    # Only adjacent stages follow each other.
    for (a, _), (b, _) in zip(trace, trace[1:], strict=False):
        assert abs(ORDER.index(a) - ORDER.index(b)) <= 1
    assert ctrl.decision["applied"] == "learning"
    assert ctrl.learner.samples > 0


async def test_full_intervention_on_the_estimate_alone(hass, eurom, controller, freezer):
    """Without a room sensor, on the heater-lead estimate of a calibrated heater (maximum raised)."""
    room = Room(room=16.0)
    eurom.set_room(room.reading)
    ctrl = await _setup(hass, controller, room, sensor=False)
    await ctrl.set_value("lead_cap", 10)
    await ctrl.set_value("lead_fade_after", 0)
    # The fitted lead (2.3/3.5/5.9 °C), as if calibrated: the factory default is 0 since 0.8.1b4.
    await ctrl.set_value("lead_low", 2.3)
    await ctrl.set_value("lead_medium", 3.5)
    await ctrl.set_value("lead_high", 5.9)
    await ctrl.set_climate_request(hvac_mode="heat", temperature=18)
    trace = []
    await _run(hass, freezer, eurom, room, 6 * 3600, trace)
    settled = [r for _, r in trace[3 * 360:]]
    assert abs(sum(settled) / len(settled) - 18) < 0.6
    assert ctrl.measurement.room_source == "heater_minus_lead"


async def test_heater_limit_and_room_overshoot_switch_off(hass, eurom, controller, freezer):
    room = Room(room=16.0)
    eurom.set_room(room.reading)
    ctrl = await _setup(hass, controller, room)
    await ctrl.set_climate_request(hvac_mode="heat", temperature=18)
    await _run(hass, freezer, eurom, room, 600, [], "sensor.kamer")
    assert eurom.hvac_mode == "heat"
    eurom.set_room(30)  # Eurom reading at the hard limit
    await hass.async_block_till_done()
    assert eurom.hvac_mode == "off"
    assert "limit" in ctrl.reason


async def test_reset_learning_falls_back_cleanly(hass, eurom, controller, freezer):
    room = Room(room=18.0)
    eurom.set_room(room.reading)
    ctrl = await _setup(hass, controller, room)
    await ctrl.set_climate_request(hvac_mode="heat", temperature=18)
    await _run(hass, freezer, eurom, room, 3 * 3600, [], "sensor.kamer")
    assert ctrl.learner.samples > 0
    entity_id = next(e for e in hass.states.async_entity_ids("button"))
    await hass.services.async_call("button", "press", {"entity_id": entity_id}, blocking=True)
    assert ctrl.learner.samples == 0
    assert ctrl.update_decision()["base_source"] == "default"
    await _run(hass, freezer, eurom, room, 600, [], "sensor.kamer")
    assert ctrl.decision["base_source"] == "default"
    assert ctrl.decision["applied"] == "learning"
    assert hass.data[DOMAIN]


async def test_decision_has_forecasts_and_tuning(hass, eurom, controller, freezer):
    room = Room(room=16.0)
    eurom.set_room(room.reading)
    ctrl = await _setup(hass, controller, room, intervention=100)
    await ctrl.set_climate_request(hvac_mode="heat", temperature=18)
    await _run(hass, freezer, eurom, room, 600, [], "sensor.kamer")
    with_, without = ctrl.decision["forecast"], ctrl.decision["forecast_without"]
    assert len(with_) == len(without) == 13
    assert with_[-1][1] > with_[0][1]          # heating below target
    await ctrl.set_value("lead_high", 7.0)
    await ctrl.set_value("lag_minutes", 30)
    await ctrl.set_value("kp", 40)
    assert ctrl.measurement.estimator.lead_per_stage["high"] == 7.0
    assert ctrl.measurement.estimator.lag_minutes == 30
    assert ctrl.advisor.kp == 40


async def test_demand_percent_matches_requested(hass, eurom, controller, freezer):
    """demand_percent is the same generic 0-100 number as decision["requested"]
    (see docs/design/setpoint-thermostats.md, "Bijgesteld 2026-12-14")."""
    room = Room(room=16.0)
    eurom.set_room(room.reading)
    ctrl = await _setup(hass, controller, room, intervention=100)
    await ctrl.set_climate_request(hvac_mode="heat", temperature=18)
    await _run(hass, freezer, eurom, room, 600, [], "sensor.kamer")
    assert ctrl.demand_percent == ctrl.decision["requested"]
    assert ctrl.demand_percent is not None


async def test_learning_control_respects_the_house_power_limit(hass, eurom, controller, freezer):
    """Pre-beta review 2026-12-23: the house/room power limit was only applied
    in band control; learning control could switch to High past the limit."""
    from custom_components.virtual_climate_controller.house import async_get_house

    room = Room(room=12.0)
    eurom.set_room(room.reading)
    ctrl = await _setup(hass, controller, room)
    house = await async_get_house(hass)
    house.max_power_watts = 1000.0
    ctrl.values["power_high_watts"] = 2000.0  # low = 800 W is all that fits
    await ctrl.set_climate_request(hvac_mode="heat", temperature=22)
    trace = []
    await _run(hass, freezer, eurom, room, 2 * 3600, trace, "sensor.kamer")
    assert ctrl.decision["applied"] == "learning"
    assert {stage for stage, _ in trace} <= {"off", "low"}
    assert any(stage == "low" for stage, _ in trace)
