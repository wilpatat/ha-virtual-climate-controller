"""Measuring in the core: heater lead, sensor group, held outdoor value."""
from custom_components.eurom_virtual_climate.core.measure import (
    GroupSensor,
    HeldValue,
    LeadEstimator,
    group_average,
)

from .sim.room import Room


def test_lead_settles_per_stage():
    # 2.3 °C is the pre-0.8.1 fitted value for Low, not the current factory default (0.0).
    est = LeadEstimator(lead_per_stage={"off": 0.0, "low": 2.3, "medium": 3.5, "high": 5.9})
    est.start(18, "off")
    for _ in range(6 * 60):
        est.advance(60, "low")
    assert abs(est.lead - 2.3) < 0.05
    for _ in range(6 * 60):
        est.advance(60, "off")
    assert est.lead < 0.05


def _follow(room, est, schedule):
    errors = []
    for minutes, stage in schedule:
        for _ in range(minutes * 6):
            room.step(10, stage)
            est.advance(10, stage)
            est.observe(room.reading)
            errors.append(est.room - room.room)
    return errors


def test_room_estimate_tracks_simulated_room():
    """Heat on High, hold on Low, switch off: the estimate stays within 0.8 °C of the room.

    The Eurom reading alone is up to 5 °C off while heating. Whole degrees
    alone already give up to half a degree of error.
    """
    room = Room(room=15.0)
    # Matches the simulator's fitted sensor gains (2.3/3.5/5.9 °C); the factory
    # default (0.0) is for when nobody has calibrated these yet.
    est = LeadEstimator(lead_per_stage={"off": 0.0, "low": 2.3, "medium": 3.5, "high": 5.9})
    est.start(room.reading, "off")
    errors = _follow(room, est, [(60, "high"), (90, "low"), (30, "medium"), (90, "off")])
    assert max(abs(e) for e in errors) < 0.8
    assert sum(abs(e) for e in errors) / len(errors) < 0.45


def test_group_average_with_corrections_and_weights():
    sensors = [
        GroupSensor("sensor.a", weight=2, correction=-0.5),
        GroupSensor("sensor.b", weight=1),
        GroupSensor("sensor.c", include=False),
        GroupSensor("sensor.d"),
    ]
    result = group_average(sensors, {"sensor.a": 18.5, "sensor.b": 19.0, "sensor.c": 30, "sensor.d": None})
    assert result.value == (18.0 * 2 + 19.0) / 3
    assert result.used == ("sensor.a", "sensor.b")
    assert dict(result.skipped) == {"sensor.c": "not included", "sensor.d": "no value"}
    assert group_average(sensors, {}).value is None


def test_held_value_expires_after_three_hours():
    held = HeldValue()
    held.update(4.2, "weather.buienradar")
    held.tick(2 * 3600)
    assert held.value == 4.2
    held.update(None, "weather.buienradar")  # a missing update keeps the last value
    held.tick(1.5 * 3600)
    assert held.value is None and held.source is None


def test_restored_lead_after_restart():
    """Live 2026-12-07: a restart one minute after Low started assumed the full
    Low lead (2.3 °C) and showed the room at 13.7 °C. The saved lead is used now."""
    from custom_components.eurom_virtual_climate.core.measure import LeadEstimator
    est = LeadEstimator(lead_per_stage={"off": 0.0, "low": 2.3, "medium": 3.5, "high": 5.9})
    lead = est.restored_lead({"lead": 0.1, "stage": "low"}, 60)
    assert 0.1 < lead < 0.3
    est.start(16, "low", lead)
    assert est.room > 15.5
    assert est.restored_lead({"lead": 2.0, "stage": "off"}, 7 * 3600) is None
    assert est.restored_lead(None, 10) is None


def test_lead_learner_learns_per_stage_only_when_steady():
    from custom_components.eurom_virtual_climate.core.measure import LeadLearner
    lead = LeadLearner()
    assert not lead.observe("high", 20.5, 15.5, 10 * 60, 22)  # stage not settled
    assert lead.last_reason == "stage not steady yet"
    assert not lead.observe("high", 20.5, None, 3 * 3600, 22)  # no room sensor
    assert lead.last_reason == "no room sensor"
    assert not lead.observe("off", 20.5, 15.5, 3 * 3600, 22)
    assert not lead.observe("high", 20.5, 15.5, 3 * 3600, 22, usable=False, why_not="manual stage")
    assert lead.last_reason == "manual stage"
    assert not lead.observe("high", 40.5, 15.5, 3 * 3600, 22)  # 25 °C lead is not plausible
    for boundary in (20.5, 21.5, 20.5):
        assert lead.observe("high", boundary, 15.5, 3 * 3600, 22)
    assert lead.samples("high") == 3
    assert 5.0 <= lead.value("high") <= 6.0
    assert lead.value("low") is None  # nothing learned on Low
    again = LeadLearner.from_dict(lead.to_dict())
    assert again.value("high") == lead.value("high")
    lead.reset()
    assert lead.value("high") is None


def test_lead_learner_needs_three_samples():
    from custom_components.eurom_virtual_climate.core.measure import LeadLearner
    lead = LeadLearner()
    lead.observe("low", 18.5, 16.0, 3 * 3600, 22)
    lead.observe("low", 18.5, 16.0, 3 * 3600, 22)
    assert lead.value("low") is None
    lead.observe("low", 18.5, 16.0, 3 * 3600, 22)
    assert lead.value("low") == 2.5
    assert LeadLearner.from_dict({"low": ["x", 1]}.get("none")).learned == {}


# --- 0.8.1: the reading is the truth, the lead a small correction ---------

from custom_components.eurom_virtual_climate.core.measure import LeadSafetyNet  # noqa: E402


def test_lead_counts_for_at_most_the_maximum():
    est = LeadEstimator(lead_per_stage={"off": 0.0, "low": 2.3, "medium": 3.5, "high": 5.9}, max_lead=1.0)
    est.start(19, "high")
    assert est.lead == 1.0 and est.room == 18.0
    for _ in range(120):
        est.advance(30, "high")
    assert est.lead <= 1.0
    assert 18.0 <= est.room <= 18.5


def test_lowering_the_cap_keeps_the_sensor_and_raises_the_room():
    est = LeadEstimator(lead_per_stage={"off": 0.0, "low": 2.3, "medium": 3.5, "high": 5.9}, max_lead=3.0)
    est.start(19, "medium")
    sensor = est.sensor
    est.fade = 0.5
    est.limit()
    assert est.lead == 1.5 and abs(est.sensor - sensor) < 1e-9 and est.room == 17.5


def test_flicker_of_the_reading_is_ignored():
    est = LeadEstimator(max_lead=1.0, flicker_seconds=120)
    est.start(18, "medium")
    room = est.room
    est.observe(19)
    est.advance(30, "medium")
    est.observe(18)  # back within two minutes: flicker
    est.advance(300, "medium")
    assert est.reading == 18 and abs(est.room - room) < 0.05


def test_a_step_that_holds_is_taken_after_the_flicker_time():
    est = LeadEstimator(max_lead=1.0, flicker_seconds=120)
    est.start(18, "medium")
    est.observe(19)
    est.advance(60, "medium")
    assert est.reading == 18
    est.advance(60, "medium")
    assert est.reading == 19
    assert abs(est.room - (18.5 - est.lead)) < 0.01


def test_a_big_jump_is_taken_at_once():
    est = LeadEstimator(max_lead=1.0, flicker_seconds=120)
    est.start(20, "off")
    est.observe(15)
    assert est.reading == 15 and abs(est.room - 15) <= 0.5


def _run_net(net, minutes, stage, reading, room, target=15):
    for _ in range(minutes * 2):
        net.advance(30, stage, reading, room, target)


def test_safety_net_waits_while_heating_does_not_rely_on_the_correction():
    net = LeadSafetyNet(fade_after=90 * 60)
    _run_net(net, 240, "medium", 13, 12.2)  # reading below target: the room is cold, no fading
    _run_net(net, 240, "medium", 15, 14.3)  # reading 15 at target 15: the sensor may still be at 14.5
    assert net.factor == 1.0 and net.trips == 0


def test_safety_net_fades_the_correction_and_counts_a_trip():
    net = LeadSafetyNet(fade_after=90 * 60)
    _run_net(net, 89, "medium", 16, 14.8)
    assert net.factor == 1.0
    _run_net(net, 16, "medium", 16, 14.8)
    assert 0.4 < net.factor < 0.6 and net.trips == 1 and net.active
    _run_net(net, 30, "high", 16, 14.8)  # a stage change does not bring it back
    assert net.factor == 0.0 and net.trips == 1


def test_safety_net_restores_after_a_real_off_period():
    net = LeadSafetyNet(fade_after=60 * 60)
    _run_net(net, 120, "medium", 16, 14.8)
    assert net.factor == 0.0
    _run_net(net, 20, "off", 15, 15)
    assert net.factor == 0.0  # 20 minutes off is not enough
    _run_net(net, 10, "low", 14, 13.5)
    _run_net(net, 30, "off", 15, 15)
    assert net.factor == 0.0  # the off period starts again after heating
    _run_net(net, 30, "off", 15, 15)
    assert net.factor == 1.0


def test_safety_net_off_and_trips_age_out():
    net = LeadSafetyNet(fade_after=0)
    _run_net(net, 600, "medium", 16, 14.8)
    assert net.factor == 1.0 and net.trips == 0
    net = LeadSafetyNet(fade_after=30 * 60)
    _run_net(net, 40, "medium", 16, 14.8)
    assert net.trips == 1
    _run_net(net, 24 * 60, "off", 15, 15)
    assert net.trips == 0


def test_calibrated_stage_counts_above_the_maximum():
    from custom_components.eurom_virtual_climate.core.measure import CALIBRATION_MARGIN, LeadEstimator
    est = LeadEstimator(lead_per_stage={"off": 0.0, "low": 2.3, "medium": 3.5, "high": 5.9}, max_lead=1.0)
    est.stage_max = {"medium": 3.5 + CALIBRATION_MARGIN}  # medium calibrated at 3.5 °C
    assert est._target("medium") == 3.5
    assert est._target("high") == 1.0  # not calibrated: the maximum holds
    est.start(20, "medium")
    assert est.lead == 3.5 and est.room == 16.5
    est.fade = 0.5  # the safety net still scales a calibrated stage
    assert est.cap_for("medium") == 2.0


def test_safety_net_trusts_a_calibrated_lead():
    from custom_components.eurom_virtual_climate.core.measure import LeadSafetyNet
    net = LeadSafetyNet(fade_after=60)
    # Reading 20, target 18, estimate 16.5: with 3.5 °C calibrated the room is really below target.
    for _ in range(10):
        net.advance(30, "medium", 20, 16.5, 18, trusted=3.5)
    assert net.factor == 1.0 and net.relied == 0
    # Without calibration the same situation relies on the correction.
    for _ in range(10):
        net.advance(30, "medium", 20, 16.5, 18)
    assert net.relied > 60 and net.factor < 1.0


def test_lead_learner_keeps_when_and_with_which_sensor():
    from custom_components.eurom_virtual_climate.core.measure import LeadLearner
    learner = LeadLearner(learned={"high": [5.2, 4]})
    learner.note("high", "2026-12-01T10:00:00+00:00", ["sensor.demo"])
    back = LeadLearner.from_dict(learner.to_dict())
    assert back.learned == {"high": [5.2, 4]} and back.calibrated("high") and not back.calibrated("low")
    assert back.meta["high"] == {"at": "2026-12-01T10:00:00+00:00", "sensors": ["sensor.demo"]}
    assert LeadLearner.from_dict({"high": [5.2, 4]}).meta == {}  # older saved data still loads


def test_lead_never_goes_negative_from_the_heating_trend():
    """0.8.1b4 bug: with lead_per_stage all 0 (the new factory default), a
    rising trend between whole-degree steps drove the lead negative without
    bound. _clamp() only bounds the virtual sensor (room + lead) within half
    a degree of the reading, not the room directly, so a very negative lead
    let the room run away above the reading uncontrolled (room = sensor -
    lead). advance() floors the per-tick heating trend at 0 for this reason:
    the sensor node warms with the room, so this term alone should never
    push the lead below zero. (limit() still keeps the lead within [-cap,
    cap] generally for a lead that arrives another way - the Eurom has been
    observed reading a little cooler than an external sensor in practice -
    but that is not what this term models.)"""
    est = LeadEstimator(max_lead=1.0)  # production default: lead_cap = 1.0
    est.start(15, "high")
    for _ in range(4):
        est.advance(30, "high")
    for reading in (16, 17, 18, 19):
        est.observe(reading)
        for _ in range(30):
            est.advance(30, "high")
        assert est.lead >= 0.0
        assert est.room <= reading + 0.5
