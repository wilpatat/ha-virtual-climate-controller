"""Both real houses replayed in simulated rooms: a cold evening (pre-beta review, 2026-12-23).

House A (one room) and house B (three rooms), electric heaters only, each heater starting
from its own real 0.9.x backup (tests/sim/house.py). 3 °C outside, every room at 15 °C and
set to 20 °C for 12 hours. Before the fix for frost-learned bands, house B's first room
(whose backup was learned on a frost target with the heater off) was still at 19.4 °C
after 12 hours; now it reaches 20 °C in about 7.
"""
import pytest
from homeassistant.core import HomeAssistant

from .sim.house import HOUSES, build_house, controller_of, run

HOURS = 12


@pytest.mark.parametrize("house", sorted(HOUSES))
async def test_a_cold_evening_every_room_reaches_its_target(hass: HomeAssistant, hass_ws_client, freezer, house):
    sims = await build_house(hass, hass_ws_client, HOUSES[house], start=15.0, outdoor=3.0)
    for sim in sims:
        await controller_of(hass, sim).set_climate_request(hvac_mode="heat", temperature=20)
    await hass.async_block_till_done()
    trace = []
    await run(hass, freezer, sims, HOURS * 3600, trace)

    last_hour = trace[-360:]
    for i, sim in enumerate(sims):
        ctrl = controller_of(hass, sim)
        rooms = [row[i][1] for row in trace]
        stages = [row[i][0] for row in trace]
        switches = sum(1 for a, b in zip(stages, stages[1:], strict=False) if a != b)
        mean_last = sum(row[i][1] for row in last_hour) / len(last_hour)
        assert abs(mean_last - 20) < 0.5, (sim["label"], mean_last)
        assert max(rooms) < 20 + ctrl.values["max_overshoot"], (sim["label"], max(rooms))
        assert switches <= HOURS * 6, (sim["label"], switches)  # at most 6 stage changes an hour
