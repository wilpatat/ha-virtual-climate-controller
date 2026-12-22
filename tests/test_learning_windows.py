"""Learning on real days (house B, 2026-12-21/22, tests/data): the rooms spent the night on a
frost target of 7 C with the heater off, sitting at 15-17 C on heat from elsewhere. Those
windows taught the learner q = 0 and pulled its base power down; they are skipped now, while
windows near the target are learned from as before."""
import json
from pathlib import Path

import pytest

from custom_components.virtual_climate_controller.core.learn import ABOVE_TARGET_LEARN_MARGIN, Learner

DAYS = json.loads((Path(__file__).parent / "data" / "learning_windows_house_b_20261221.json").read_text())["days"]


def _learn(day, *, with_target):
    learner = Learner()
    for w in day["windows"]:
        if w["room_mean"] is None or not w["usable"] or w["target_changed"]:
            continue
        target = w["target"] if with_target else None
        # Two halves, so the learner sees the window's own trend (start to end).
        learner.observe(900, power=w["power"], room=w["room_start"], outdoor=w["outdoor"], usable=True, target=target)
        learner.observe(900, power=w["power"], room=w["room_end"], outdoor=w["outdoor"], usable=True, target=target)
    return learner


def _mean_q(learner):
    w = sum(v[0] for v in learner.sums.values())
    return sum(v[1] for v in learner.sums.values()) / w if w else None


@pytest.mark.parametrize("day", DAYS, ids=[d["label"] for d in DAYS])
def test_real_day_learns_only_near_target(day):
    above = [w for w in day["windows"] if w["room_mean"] is not None and w["usable"]
             and w["room_mean"] > w["target"] + ABOVE_TARGET_LEARN_MARGIN]
    assert above, "the capture should contain frost-target windows"
    old = _learn(day, with_target=False)
    new = _learn(day, with_target=True)
    assert new.skipped.get("room above target")
    assert new.samples < old.samples
    assert _mean_q(new) > _mean_q(old)


HOUSE_A = json.loads((Path(__file__).parent / "data" / "learning_windows_house_a_20261221.json").read_text())["days"][0]


def test_a_frost_target_day_no_longer_teaches_no_heat_needed():
    """House A, 2026-12-21/22: the old rule learned q = 0 in every band of this day; now the
    frost-target windows are skipped and nothing wrong is learned."""
    old = _learn(HOUSE_A, with_target=False)
    assert old.sums and all(weighted == 0 for _, weighted in old.sums.values())
    new = _learn(HOUSE_A, with_target=True)
    assert new.samples == 0
    assert new.skipped.get("room above target")
