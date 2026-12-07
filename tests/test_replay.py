"""Replay test: real Eurom readings from 2026-12-07 through the controller.

The commands VCC sends for this day are pinned in a golden file recorded with
0.7.0. Refactoring must not change them. To re-record after an intended
behavior change, run with VCC_RECORD_GOLDEN=1 and review the diff.
"""
import csv
import json
import os
from datetime import timedelta
from pathlib import Path

from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_fire_time_changed

DATA = Path(__file__).parent / "data"
READINGS = DATA / "replay_20261207.csv"
GOLDEN = DATA / "replay_20261207_commands.json"
TARGET = 17
STEP = 10  # seconds between timer ticks
DURATION = 13 * 3600


def _readings():
    with READINGS.open() as f:
        rows = [r for r in csv.reader(f) if r and not r[0].startswith("#")][1:]
    return [(int(t), int(c)) for t, c in rows]


async def _settle(hass):
    # State events raised inside a service call are delivered one loop
    # iteration later; settle twice so they arrive at the same frozen time.
    await hass.async_block_till_done(wait_background_tasks=True)
    await hass.async_block_till_done(wait_background_tasks=True)


async def test_replay_matches_golden(hass, eurom, controller, freezer):
    readings = _readings()
    eurom.set_room(readings[0][1])
    await controller.set_climate_request(hvac_mode="heat", temperature=TARGET)
    await hass.async_block_till_done()
    eurom.calls.clear()

    commands, seen, pending = [], 0, list(readings[1:])
    for now in range(0, DURATION + STEP, STEP):
        while pending and pending[0][0] <= now:
            eurom.set_room(pending.pop(0)[1])
            await _settle(hass)
        freezer.tick(timedelta(seconds=STEP))
        async_fire_time_changed(hass, dt_util.utcnow())
        await _settle(hass)
        for call in eurom.calls[seen:]:
            commands.append([now, call[0], call[1]])
        seen = len(eurom.calls)

    if os.environ.get("VCC_RECORD_GOLDEN"):
        GOLDEN.write_text(json.dumps(commands, indent=0) + "\n")
    golden = json.loads(GOLDEN.read_text())
    assert commands == golden
