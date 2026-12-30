"""Sanity checks for the real-measurement captures in tests/data/.

These are not replay-pinning tests (see test_replay.py for that, with its
own golden command file) - they're a smoke test so a kept capture can't
silently rot: the file still parses, every anomaly is labeled with a
reason, and the samples are internally consistent. See CLAUDE.md's "Real
measurements as test data" section for what a capture is for and why not
every one gets a full replay test.
"""
import json
from pathlib import Path

import pytest

from custom_components.virtual_climate_controller.core.anonymize import anonymize

DATA = Path(__file__).parent / "data"

DERIVED_SAMPLE_FILES = [
    "full_power_ramp_no_room_sensor_20261209.json",
    "fresh_install_no_room_sensor_heater_b_20261212.json",
    "stable_cycling_with_external_room_sensor_20261209.json",
    "frozen_room_sensor_20261228.json",
]

SEGMENTED_FILES = [
    "stage_cycling_short_bursts_20261211.json",
    "stage_cycling_after_b7_update_20261212.json",
]


def _check_anomalies(anomalies, length):
    for anomaly in anomalies:
        assert anomaly["label"]
        assert anomaly["reason"]
        idx = anomaly["sample_index"]
        bounds = idx if isinstance(idx, list) else [idx, idx]
        assert 0 <= bounds[0] <= bounds[1] < length


@pytest.mark.parametrize("filename", DERIVED_SAMPLE_FILES)
def test_derived_sample_capture_is_well_formed(filename):
    data = json.loads((DATA / filename).read_text())
    assert data["format"] == "derived_samples_v1"
    assert data["scenario"]
    assert data["description"]
    samples = data["samples"]
    assert len(samples) > 0
    _check_anomalies(data.get("anomalies", []), len(samples))


@pytest.mark.parametrize("filename", SEGMENTED_FILES)
def test_segmented_capture_is_well_formed(filename):
    data = json.loads((DATA / filename).read_text())
    assert data["note"]
    segments = data["segments"]
    assert len(segments) > 0
    _check_anomalies(data.get("anomalies", []), len(segments))


@pytest.mark.parametrize("filename", ["learning_windows_house_b_20261221.json", "learning_windows_house_a_20261221.json"])
def test_learning_windows_capture_is_well_formed(filename):
    data = json.loads((DATA / filename).read_text())
    assert data["format"] == "derived_windows_v1"
    assert data["note"]
    days = data["days"]
    assert days and all(d["label"] and d["windows"] for d in days)
    _check_anomalies(data.get("anomalies", []), sum(len(d["windows"]) for d in days))


@pytest.mark.parametrize("filename", ["backups_09x_two_houses_20261222.json", "backups_09x_third_house_20261228.json"])
def test_sanitized_backups_capture_is_well_formed(filename):
    data = json.loads((DATA / filename).read_text())
    assert data["format"] == "sanitized_backups_v1"
    assert data["note"]
    backups = data["backups"]
    assert backups and all(b["label"] and b["backup"]["learned"]["sums"] for b in backups)
    _check_anomalies(data.get("anomalies", []), len(backups))


def test_sanitized_regelpad_capture_is_well_formed():
    """Regelpad export from the owner, sanitized (CLAUDE.md): no names, no entity ids, numbers untouched."""
    text = (DATA / "woonkamer_leren_20261213.json").read_text(encoding="utf-8")
    data = json.loads(text)
    assert data["format"] == "regelpad_export_sanitized_v1"
    assert data["note"]
    assert data["records"]
    _check_anomalies(data.get("anomalies", []), len(data["records"]))
    for field in ("entity", "entry_id", "outdoor_entity", "devices", "area_id"):
        assert field not in text, field
    for entity_prefix in ("climate.", "weather.", "sensor.", "input_number."):
        assert entity_prefix not in text, entity_prefix


@pytest.mark.parametrize("path", sorted(DATA.glob("*.json")), ids=lambda p: p.name)
def test_every_capture_holds_nothing_personal(path):
    """The repository is public: nothing the anonymiser would remove may be in a kept file."""
    data = json.loads(path.read_text(encoding="utf-8"))
    assert anonymize(data) == data, "run scripts/add_testdata.py (or core.anonymize) on this file"
