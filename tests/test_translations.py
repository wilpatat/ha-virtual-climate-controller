"""The translation files are plain JSON without a key twice: Home Assistant keeps only the
last of two equal keys, so a second "issues" block silently hid the first one's texts
(found while adding the set_room_setting action, 2026-12-23)."""
import json
from pathlib import Path

import pytest

BASE = Path(__file__).parent.parent / "custom_components" / "virtual_climate_controller"
FILES = ("strings.json", "translations/en.json", "translations/nl.json")


def _no_duplicates(pairs):
    keys = [k for k, _ in pairs]
    duplicates = {k for k in keys if keys.count(k) > 1}
    assert not duplicates, f"key twice: {sorted(duplicates)}"
    return dict(pairs)


@pytest.mark.parametrize("name", FILES)
def test_no_key_twice_and_every_action_described(name):
    data = json.loads((BASE / name).read_text(encoding="utf-8"), object_pairs_hook=_no_duplicates)
    assert {"generate_dashboard", "set_room_setting"} <= set(data["services"])
    assert {"room_sensor_unavailable", "sensor_shared", "mushroom_missing"} <= set(data["issues"])
    assert {"backend_type", "dashboard_style", "room_setting"} <= set(data["selector"])
