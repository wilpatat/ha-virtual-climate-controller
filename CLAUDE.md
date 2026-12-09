# Notes for Claude

- Home Assistant integration `eurom_virtual_climate` (VCC). Pull requests go to `develop`.
- **Tests need Python ≥3.14.2** (`pytest-homeassistant`'s requirement). If the sandbox's own
  `python3` is older, run `scripts/setup-tests.sh` once (uses `uv` to install Python 3.14 and a
  `.venv`), then run tests with `.venv/bin/python -m pytest -q`. Don't skip this and fall back to
  guessing at test outcomes from reading the code - it has caused real bugs to merge unnoticed.
- **Always run the tests before pushing**, and don't merge, or ask to be merged, while CI is red.
  A failing local run (or one you could not actually run) is not something to push past "for now."
- **Sidebar panel** (`custom_components/eurom_virtual_climate/frontend/vcc-panel.js`): follow [docs/dashboard-richtlijnen.md](docs/dashboard-richtlijnen.md) for every change to the panel (navigation, cards, plain-language explanation, charts, colours, wording, per-heater data, NL/EN, never removing existing features).
- **No personal data**: screenshots, docs and demos use made-up demo data only.
- **Real measurements as test data**: the panel's Regelpad "Exporteren" button (`vcc-panel.js`)
  downloads `{heater, exported, state, records}` with every decision (Eurom reading, room
  estimate, outdoor temperature, stage, forecast, lead, warnings) and a timestamp. That export is
  normally complete enough on its own for a scenario (cold start, a setpoint jump, calibration,
  sensor dropout, a flickering reading): ask the person for it instead of reading HA live, and
  only read HA when something the export does not carry is genuinely needed.
  - Before anything from it goes into the repo, strip or genericize: `heater.name`,
    `heater.source`, `heater.source_name`, `heater.climate`, `heater.climate_name`,
    `heater.devices`, `heater.area_id`, `heater.entry_id`, and `state.outdoor.source` (a weather
    entity can name a real location). The numeric series (readings, room estimate, outdoor
    temperature, stage, forecast) are not personal and stay as they are.
  - Store a kept scenario as `tests/data/<scenario>_<date>.json`, the sanitized export itself
    (or the relevant slice of its `records`), plus a one-line note of what it's for. Add a
    matching `tests/data/<scenario>_<date>_commands.json` golden file only when the point is to
    pin VCC's resulting behavior (as `tests/test_replay.py` already does for one day).
  - Claude decides whether a given capture is worth keeping and for what - a regression-pinning
    replay test, a core-logic edge case independent of Home Assistant, or future tuning of the
    learning/forecast model - not every session's data is worth adding.
