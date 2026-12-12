"""Band adviser in the core: pure Python, in percent."""
import ast
from pathlib import Path

import pytest

from custom_components.virtual_climate_controller.core.band import (
    BandSettings,
    band_advice,
    band_stage,
    stage_percent,
)

LIVE = BandSettings(medium=0.5, high=1.5, hysteresis=0.5)  # live values 2026-12-07
CORE = Path(__file__).parent.parent / "custom_components" / "virtual_climate_controller" / "core"


def test_core_has_no_home_assistant_imports():
    for path in CORE.glob("*.py"):
        for node in ast.walk(ast.parse(path.read_text())):
            if isinstance(node, (ast.Import, ast.ImportFrom)):
                names = [a.name for a in node.names] + [getattr(node, "module", "") or ""]
                assert not any(n.startswith("homeassistant") for n in names), path.name


@pytest.mark.parametrize(
    ("delta", "active", "expected"),
    [
        (0.0, "low", "off"),          # at target: off
        (-0.5, "high", "off"),
        (0.4, "off", "off"),          # below restart hysteresis
        (0.5, "off", "low"),
        (1.0, "off", "medium"),       # medium + hysteresis
        (2.0, "off", "high"),         # high + hysteresis
        (1.0, "unknown", "medium"),
        (0.2, "low", "low"),          # keeps low until target
        (0.0, "medium", "off"),
        (0.1, "medium", "medium"),    # inside medium hysteresis band
        (1.1, "high", "high"),
        (1.0, "high", "medium"),      # high - hysteresis
        (0.01, "high", "medium"),      # steps down one band at a time
    ],
)
def test_band_thresholds(delta, active, expected):
    assert band_stage(delta, active, "auto", LIVE) == expected


def test_manual_stage_overrides_power_not_cutoff():
    assert band_stage(0.3, "off", "high", LIVE) == "off"   # not enough shortfall to restart
    assert band_stage(0.6, "off", "high", LIVE) == "high"
    assert band_stage(0.0, "high", "high", LIVE) == "off"  # target still cuts off
    assert band_stage(2.0, "low", "off", LIVE) == "off"


def test_percent_and_explanation():
    assert [stage_percent(s) for s in ("off", "low", "medium", "high", "unknown")] == [0, 40, 60, 100, 0]
    advice = band_advice(1.0, "off", "auto", LIVE)
    assert (advice.stage, advice.percent) == ("medium", 60)
    assert "shortfall 1.00" in advice.explanation


def test_stage_powers_can_be_set_per_heater():
    from custom_components.virtual_climate_controller.core.band import stage_powers
    powers = stage_powers(30, 55)
    assert [stage_percent(s, powers) for s in ("off", "low", "medium", "high", "unknown")] == [0, 30, 55, 100, 0]
    assert band_advice(1.0, "off", "auto", LIVE, powers).percent in (30, 55, 100)
    assert band_advice(1.0, "off", "auto", LIVE).percent in (40, 60, 100)
