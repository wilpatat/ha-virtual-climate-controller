"""Closed loop: the controller with the fake Eurom on the simulated room.

These scenarios pin today's band control. The learning control (phase D) has
to do better on the same scenarios.
"""
from datetime import timedelta

from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_fire_time_changed

from .sim.room import FRACTION, Room

STEP = 10


def _stage(eurom):
    if eurom.hvac_mode == "off":
        return "off"
    return eurom.fan_mode if eurom.fan_mode in FRACTION else "off"


async def _run(hass, freezer, eurom, room, seconds, trace):
    for _ in range(0, int(seconds), STEP):
        stage = _stage(eurom)
        room.step(STEP, stage)
        if room.reading != eurom.current_temperature:
            eurom.set_room(room.reading)
        freezer.tick(timedelta(seconds=STEP))
        async_fire_time_changed(hass, dt_util.utcnow())
        await hass.async_block_till_done(wait_background_tasks=True)
        await hass.async_block_till_done(wait_background_tasks=True)
        trace.append((stage, room.room))


def _switches(trace):
    return sum(1 for a, b in zip(trace, trace[1:]) if a[0] != b[0])


def test_model_matches_fitted_sensor_lead():
    for stage, lead in (("low", 2.3), ("medium", 3.5), ("high", 5.9)):
        room = Room(room=18, room_gain=0, room_loss=0)
        for _ in range(6 * 360):
            room.step(10, stage)
        assert abs((room.sensor - room.room) - lead) < 0.1


async def test_cold_start_reaches_target_and_never_stalls(hass, eurom, controller, freezer):
    room = Room(room=14.0)
    eurom.set_room(room.reading)
    await controller.set_climate_request(hvac_mode="heat", temperature=18)
    trace = []
    await _run(hass, freezer, eurom, room, 6 * 3600, trace)

    hours = [trace[i:i + 360] for i in range(0, len(trace), 360)]
    # Heats within the first hour and never overshoots the target.
    assert any(stage != "off" for stage, _ in hours[0])
    assert max(r for _, r in trace) < 18.5
    # Never stalls: whenever the room is clearly cold, the heater runs within 5 minutes.
    for i, (stage, r) in enumerate(trace[:-30]):
        if r < 17:
            assert any(s != "off" for s, _ in trace[i:i + 30]), f"stalled at step {i}"
    # Known limitation of band control, fixed by phases C and D: it regulates
    # the Eurom reading, which runs ahead of the room, so the room settles
    # about two degrees short of the target while the heater switches often.
    settled = [r for _, r in trace[3 * 360:]]
    assert 15.0 < sum(settled) / len(settled) < 17.0
    assert _switches(trace) > 100


async def test_central_heating_keeps_heater_off(hass, eurom, controller, freezer):
    room = Room(room=18.0, extra_heat=2.5)
    eurom.set_room(room.reading)
    await controller.set_climate_request(hvac_mode="heat", temperature=17)
    trace = []
    await _run(hass, freezer, eurom, room, 2 * 3600, trace)
    assert all(stage == "off" for stage, _ in trace[60:])
