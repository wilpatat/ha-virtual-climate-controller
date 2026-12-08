"""Measuring in the core: heater lead, sensor group, held outdoor value."""
from custom_components.eurom_virtual_climate.core.measure import (
    GroupSensor,
    HeldValue,
    LeadEstimator,
    group_average,
)

from .sim.room import Room


def test_lead_settles_per_stage():
    est = LeadEstimator()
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
    est = LeadEstimator()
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
    est = LeadEstimator()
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
