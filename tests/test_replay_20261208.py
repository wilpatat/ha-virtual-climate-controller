"""2026-12-08 open loop: the real Eurom readings and stages, old and new room estimate.

That day VCC heated from 06:25 to 16:28 at target 15 while the Eurom read
17 to 19: the full modelled lead (3.5 / 5.9 °C) kept the estimate near 14.
With the reading as the truth and at most 1 °C correction, the band would
have stopped heating within the hour.
"""
import json
from pathlib import Path

from custom_components.eurom_virtual_climate.core.band import BandSettings, band_stage
from custom_components.eurom_virtual_climate.core.measure import LeadEstimator, LeadSafetyNet

DATA = Path(__file__).parent / "data" / "replay_20261208.json"
ON, OFF = 5111, 41320


def _target(t):
    return 14 if t < ON else (15 if t < OFF else 7)


def _replay(max_lead, flicker, fade_after):
    events = json.loads(DATA.read_text())["events"]
    est = LeadEstimator(max_lead=max_lead, flicker_seconds=flicker)
    net = LeadSafetyNet(fade_after=fade_after)
    est.start(events[0][1], events[0][2])
    stage, i, band, wants = events[0][2], 0, "off", []
    for t in range(0, 56000, 10):
        while i < len(events) and events[i][0] <= t:
            stage = events[i][2]
            est.observe(events[i][1])
            i += 1
        est.advance(10, stage)
        est.fade = net.advance(10, stage, est.reading, est.room, _target(t))
        est.limit()
        band = band_stage(_target(t) - est.room, band, "auto", BandSettings(2.0, 3.0, 0.5))
        if ON <= t < OFF:
            wants.append(band != "off")
    return sum(wants) / len(wants), est


def test_old_model_wanted_heat_all_day():
    share, _ = _replay(None, 0, 0)
    assert share > 0.95


def test_new_model_stops_within_the_hour():
    share, est = _replay(1.0, 60, 90 * 60)
    assert share < 0.1  # at most an hour of the ten
    assert est.lead <= 1.0
