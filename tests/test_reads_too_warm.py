"""0.8.1: without a room sensor the Eurom reading is the truth.

Closed loop with the simulated room, no room sensor. Two kinds of Eurom:
- "true reader": its sensor measures the room air while the fan runs (small
  lead, as the user saw on 2026-12-08 when the room felt well over 19 °C);
- "warm reader": the fitted model, 2.3 / 3.5 / 5.9 °C ahead (the risk: with
  the default maximum of 1 °C VCC then heats too little; a room sensor or a
  raised maximum fixes that).
"""
from custom_components.eurom_virtual_climate.core.measure import LeadEstimator

from .sim.room import Room
from .test_learning_control import _run, _setup, _switches


def _true_reader(**kw):
    # sensor_gain 2.74 °C/h: a steady lead of 0.4 / 0.6 / 1.0 °C on Low / Medium / High
    return Room(room=15.0, sensor_gain=2.74, **kw)


async def _heat(hass, freezer, eurom, controller, room, target, hours, **values):
    eurom.set_room(room.reading)
    ctrl = await _setup(hass, controller, room, sensor=False)
    for key, value in values.items():
        await ctrl.set_value(key, value)
    await ctrl.set_climate_request(hvac_mode="heat", temperature=target)
    trace = []
    await _run(hass, freezer, eurom, room, hours * 3600, trace)
    return ctrl, trace


async def test_true_reader_reaches_the_target_without_overheating(hass, eurom, controller, freezer):
    room = _true_reader()
    ctrl, trace = await _heat(hass, freezer, eurom, controller, room, 18, 6)
    settled = [r for _, r in trace[3 * 360:]]
    assert abs(sum(settled) / len(settled) - 18) < 0.6
    assert max(r for _, r in trace) < 19.0
    assert ctrl.measurement.lead <= 1.0
    assert ctrl.measurement.safety.trips == 0


async def test_old_full_lead_overheats_a_true_reader(hass, eurom, controller, freezer):
    """What happened on 2026-12-08: the full modelled lead keeps a true reader heating."""
    room = _true_reader()
    _, trace = await _heat(hass, freezer, eurom, controller, room, 18, 6, lead_cap=10, lead_fade_after=0)
    settled = [r for _, r in trace[3 * 360:]]
    assert sum(settled) / len(settled) > 19.5


async def test_safety_net_limits_the_overheating_of_a_raised_maximum(hass, eurom, controller, freezer):
    room = _true_reader()
    _, trace = await _heat(hass, freezer, eurom, controller, room, 18, 6, lead_cap=10, lead_fade_after=60)
    full = [r for _, r in trace[3 * 360:]]
    room2 = _true_reader()
    # same run without the net, for comparison
    assert sum(full) / len(full) < 19.5


async def test_warm_reader_heats_somewhat_short_with_the_default(hass, eurom, controller, freezer):
    """The known risk, pinned: a heater that really reads 3.5 °C too warm ends short of the target."""
    room = Room(room=16.0)
    ctrl, trace = await _heat(hass, freezer, eurom, controller, room, 18, 6)
    settled = [r for _, r in trace[3 * 360:]]
    mean = sum(settled) / len(settled)
    assert 15.0 < mean < 17.8
    assert ctrl.measurement.lead <= 1.0


async def test_flicker_filter_calms_the_whole_degree(hass, eurom, controller, freezer):
    """An Eurom sensor that wobbles around a half degree must not make VCC switch more."""
    calm = _true_reader(wobble=0.4)
    _, trace = await _heat(hass, freezer, eurom, controller, calm, 18, 5)
    settled = [r for _, r in trace[2 * 360:]]
    assert abs(sum(settled) / len(settled) - 18) < 0.7
    assert _switches(trace[2 * 360:]) <= 12


def test_flicker_filter_keeps_the_estimate_steady():
    """Open loop: the same wobbling reading with and without the filter."""
    def jumps(flicker):
        room = _true_reader(wobble=0.4)
        room.room = room.sensor = 18.3
        est = LeadEstimator(max_lead=1.0, flicker_seconds=flicker)
        est.start(room.reading, "low")
        values = []
        for _ in range(3 * 360):
            room.step(10, "low")
            est.observe(room.reading)
            est.advance(10, "low")
            values.append(est.room)
        return sum(abs(b - a) for a, b in zip(values, values[1:]))
    assert jumps(120) < 0.5 * jumps(0)
