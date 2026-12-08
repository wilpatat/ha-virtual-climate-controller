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
