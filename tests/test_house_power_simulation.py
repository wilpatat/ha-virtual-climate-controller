"""House B replayed in simulated rooms under a tight power limit (pre-beta review, 2026-12-23).

Three heaters of 2000 W from house B's real 0.9.x backups (tests/sim/house.py), all rooms
cold, a 3680 W house limit (one 16 A group). Every 10 s the stages that are on must stay
under the limit, also when every heater has the same House priority (the default), and with
an order the first room gets the most.

When all heaters start in the same instant, the one later in the order may switch to High a
moment before the one ahead of it claims its share, and then steps down straight away; that
sub-second overlap happens before the first 10 s step and is not what this test is about.
"""
import pytest
from homeassistant.core import HomeAssistant

from custom_components.virtual_climate_controller.house import async_get_house

from .sim.house import HOUSES, build_house, controller_of, run
from .sim.room import FRACTION

LIMIT = 3680.0
HIGH = 2000.0


@pytest.mark.parametrize("priorities", [[0, 1, 2], [0, 0, 0]], ids=["ordered", "equal"])
async def test_house_b_stays_under_a_tight_house_limit(hass: HomeAssistant, hass_ws_client, freezer, priorities):
    house = await async_get_house(hass)
    house.max_power_watts = LIMIT
    sims = await build_house(hass, hass_ws_client, HOUSES["house_b"], start=14.0, outdoor=0.0,
                             power_high=HIGH, priorities=priorities)
    for sim in sims:
        await controller_of(hass, sim).set_climate_request(hvac_mode="heat", temperature=21)
    await hass.async_block_till_done(wait_background_tasks=True)
    trace = []
    await run(hass, freezer, sims, 3 * 3600, trace)

    watts = [sum(FRACTION[stage] * HIGH for stage, _ in row) for row in trace]
    assert max(watts) <= LIMIT, max(watts)
    assert sum(watts) / len(watts) > 2500.0  # the limit is used, not left idle
    if priorities == [0, 1, 2]:
        energy = [sum(FRACTION[row[i][0]] for row in trace) for i in range(len(sims))]
        assert energy[0] >= energy[1] >= energy[2], energy


async def test_manual_high_steps_a_lower_priority_heater_down(hass: HomeAssistant, hass_ws_client, freezer):
    """Room for one heater on High. The lower priority room is heating; a manual High in the
    higher priority room takes the power, and the house stays under its limit."""
    house = await async_get_house(hass)
    house.max_power_watts = 2200.0
    sims = await build_house(hass, hass_ws_client, HOUSES["house_b"][:2], start=14.0, outdoor=0.0,
                             power_high=HIGH, priorities=[0, 1])
    first, second = (controller_of(hass, sim) for sim in sims)
    await second.set_climate_request(hvac_mode="heat", temperature=21)
    await hass.async_block_till_done(wait_background_tasks=True)
    before = []
    await run(hass, freezer, sims, 1800, before)
    assert before[-1][1][0] != "off", "the lower priority room heats while it is alone"

    await first.set_climate_request(hvac_mode="heat", temperature=21)
    await first.set_fan("high")
    after = []
    await run(hass, freezer, sims, 600, after)
    assert after[-1][0][0] == "high", after[-1]
    assert after[-1][1][0] == "off", after[-1]
    watts = [sum(FRACTION[stage] * HIGH for stage, _ in row) for row in after[1:]]
    assert max(watts) <= 2200.0, max(watts)
