"""Bouwplan V11 (2026-12-23): what a power block does to the control loops.

Three heaters of 2000 W from house B's real 0.9.x backups (tests/sim/house.py), learning
control at an intervention factor of 50 %, a 3680 W house limit and a simulated P1 meter
(the rest of the house plus what the heaters draw). First an hour in which the rest of the
house leaves (almost) no room, then the connection is free again. Checked:

- the room does not learn "I need more" from the blocked hour (the learner only counts what
  was really delivered, and a cooling room is not steady);
- no demand winds up during the block that shoots out once the heaters are free (the slow
  correction does not integrate while the power limit holds the stage lower);
- after the release the heaters step up in their order without swinging up and down, and
  the total stays under the limit at every 10 s step.
"""
from homeassistant.core import HomeAssistant

from custom_components.virtual_climate_controller.house import async_get_house

from .sim.house import HOUSES, build_house, controller_of, run, stage_of
from .sim.room import FRACTION

LIMIT = 3680.0
HIGH = 2000.0
P1 = "sensor.sim_p1"
RELEASED = 300.0


async def _simulate(hass, hass_ws_client, freezer, *, start, blocked_rest, blocked_seconds=3600, free_seconds=3600):
    house = await async_get_house(hass)
    house.max_power_watts = LIMIT
    house.p1_power_sensor = P1
    sims = await build_house(hass, hass_ws_client, HOUSES["house_b"], start=start, outdoor=0.0,
                             power_high=HIGH, priorities=[0, 1, 2])
    for sim in sims:
        ctrl = controller_of(hass, sim)
        # Room settings (intervention, strategy) are kept by the room since #131.
        await ctrl.set_room_setting("intervention", 50.0)
        await ctrl.set_room_setting("strategy", "learning")
        await ctrl.set_climate_request(hvac_mode="heat", temperature=20)
    house.start_power_tracking(hass)
    rest = {"w": blocked_rest}

    def heaters():
        return sum(FRACTION[stage_of(s["eurom"])] * HIGH for s in sims)

    def p1():
        hass.states.async_set(P1, str(rest["w"] + heaters()),
                              {"device_class": "power", "unit_of_measurement": "W"}, force_update=True)

    p1()
    await hass.async_block_till_done(wait_background_tasks=True)
    ctrls = [controller_of(hass, s) for s in sims]
    samples_before = [c.learner.samples for c in ctrls]
    trace, totals = [], []
    for watts, seconds in ((blocked_rest, blocked_seconds), (RELEASED, free_seconds)):
        rest["w"] = watts
        for _ in range(seconds // 10):
            p1()
            await run(hass, freezer, sims, 10, trace)
            totals.append(rest["w"] + heaters())
        if watts == blocked_rest:
            at_release = {"slow": [c.advisor.slow for c in ctrls],
                          "samples": [c.learner.samples for c in ctrls]}
    house.stop_power_tracking()
    return ctrls, trace, totals, samples_before, at_release


async def test_a_full_connection_teaches_nothing_and_releases_cleanly(hass: HomeAssistant, hass_ws_client, freezer):
    ctrls, trace, totals, samples_before, at_release = await _simulate(
        hass, hass_ws_client, freezer, start=17.0, blocked_rest=3500.0)
    blocked = len(trace) // 2
    assert all(row == ("off",) * 3 for row in (tuple(s for s, _ in r) for r in trace[:blocked]))
    assert at_release["samples"] == samples_before  # nothing learned from the blocked hour
    assert max(totals) <= LIMIT, max(totals)
    after = trace[blocked:]
    # The held power comes free gradually, so a heater may climb stand by stand - but only up.
    order = ("off", "low", "medium", "high")
    for k in range(3):
        stands = [order.index(row[k][0]) for row in after]
        assert stands == sorted(stands), (k, stands)
    assert after[-1][0][0] == "high"  # the first in the order gets the most


async def test_a_partial_block_near_the_target_winds_nothing_up(hass: HomeAssistant, hass_ws_client, freezer):
    # 3680 - 2600 = 1080 W: the first heater may run Low (800 W) and wants more; the others stay off.
    ctrls, trace, totals, samples_before, at_release = await _simulate(
        hass, hass_ws_client, freezer, start=19.6, blocked_rest=2600.0)
    blocked = len(trace) // 2
    assert {row[0][0] for row in trace[30:blocked]} == {"low"}
    assert max(at_release["slow"]) < 2.0, at_release["slow"]  # was 8 to 13 before the fix
    assert max(totals[blocked:]) <= LIMIT, max(totals[blocked:])
    assert ctrls[0].advisor.slow < 2.0, ctrls[0].advisor.slow  # and no 20 % stuck on once free


async def test_a_cycling_appliance_does_not_make_the_heater_switch_along(hass: HomeAssistant, hass_ws_client, freezer):
    """Review 28 Dec: 2.5 kW for 60 s, then off for 210 s, under a 4600 W house limit. With the
    peak coming free after 2 minutes the heater switched 27 times in an hour."""
    house = await async_get_house(hass)
    house.max_power_watts = 4600.0
    house.p1_power_sensor = P1
    sims = await build_house(hass, hass_ws_client, HOUSES["house_b"][:1], start=16.0, outdoor=0.0,
                             power_high=HIGH, priorities=[0])
    ctrl = controller_of(hass, sims[0])
    await ctrl.set_climate_request(hvac_mode="heat", temperature=22)
    house.start_power_tracking(hass)
    stands, totals = [], []
    for step in range(360):  # an hour in steps of 10 s
        second = step * 10
        rest = 300.0 + (2500.0 if second % 270 < 60 else 0.0)
        watts = rest + FRACTION[stage_of(sims[0]["eurom"])] * HIGH
        hass.states.async_set(P1, str(watts), {"device_class": "power", "unit_of_measurement": "W"}, force_update=True)
        await run(hass, freezer, sims, 10, [])
        stands.append(stage_of(sims[0]["eurom"]))
        totals.append(rest + FRACTION[stands[-1]] * HIGH)
    house.stop_power_tracking()
    changes = sum(1 for a, b in zip(stands, stands[1:], strict=False) if a != b)
    print("CHANGES", changes, "over", sum(1 for w in totals if w > 4600) * 10, "s")
    assert changes <= 4, (changes, stands)

