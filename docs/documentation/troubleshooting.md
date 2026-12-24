[← Developer documentation index](README.md)

# Troubleshooting for developers

The README's [Troubleshooting](../user/troubleshooting.md#troubleshooting) section is for a user: start
with the panel, not the logs. This page is for reproducing the same symptoms with the test suite
or in the code, when a report needs more than the panel's own export.

| Symptom | Where to look in the code | How to reproduce in tests |
|---|---|---|
| Heater doesn't react to a target/mode change | `feedback.py`'s `FeedbackMonitor` (is a physical-change group still pending?); `Controller.evaluate()`'s hand-control branch | `tests/test_late_feedback.py`, `tests/test_operating_mode.py` |
| Room temperature looks wrong, no room sensor | `core/measure.py`'s `LeadEstimator`/`LeadSafetyNet`; check `lead_cap`, `lead_fade_after` | `tests/test_reads_too_warm.py`, `tests/test_measuring.py` |
| Room temperature looks wrong, with room sensor(s) | `core/measure.py`'s `group_average()`; check which sensors are *used* on the Sensoren panel | `tests/test_measuring.py` |
| Learning control "does nothing" | By design at 0 % *Intervention factor* — see `core/learn.py:mix()` | `tests/test_learning_control.py` |
| A stage change never happens despite a clear shortfall | `core/band.py`'s hysteresis/stability delay, or `core/learn.py`'s `Executor` mid-block | `tests/test_operating_mode.py`, `tests/test_simulator.py` |
| Dashboard action fails or looks outdated | `dashboard.py`'s `async_check_versions()`/`async_resource_loaded()` (repair issues `ISSUE_HA_OLD`/`ISSUE_MUSHROOM`); `heater_entities()` is a snapshot, re-run after adding a heater | `tests/test_dashboard.py` |
| Restore refused | `backup.py`'s `validate_backup()` — the returned list of problems says exactly what failed | `tests/test_backup.py` |
| Behaviour differs from a captured export | Replay the export against the real control chain | `tests/test_replay.py`, and see [docs/TESTING.md](../TESTING.md) for building a new scenario from `tests/data/` |

## General approach

1. Reproduce with a test before changing code, even a quick one in `tests/test_simulator.py`'s
   style — the simulator drives `Controller` with fake time and a fake heater, so most symptoms
   above can be turned into a few lines of test rather than a guess from reading the code.
2. If the report includes a Regelpad export (see the README's [note on real
   measurements](../../README.md) and the project's own rules on test data), prefer
   `tests/test_replay.py`'s approach: replay the captured records against the real modules
   instead of re-describing the scenario by hand.
3. Run only the affected test file first (`.venv/bin/python -m pytest -q tests/test_X.py`), then
   the full suite before pushing — see [docs/TESTING.md](../TESTING.md) and
   [CLAUDE.md](../../CLAUDE.md) for why the full suite needs Python ≥ 3.14.2.
