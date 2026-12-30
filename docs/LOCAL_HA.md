# Local test Home Assistant

A disposable Home Assistant, running on this machine, with Virtual Climate
Controller, a mock Eurom heater, a mock CV thermostat (setpoint backend),
a mock CV zone of two radiator valves (cv_zone backend, see
docs/design/cv-ketelsturing-opentherm.md)
and mock sensors. Use it to click through the VCC sidebar page, build a
dashboard, and check a UI change actually works, without touching the
maintainer's own Home Assistant.

It cannot replace multi-day hardware tests (H14, H15, H29 and the like): the
mock heater only reacts to commands the way the real Eurom does, it does not
model room heat-up over hours or days. Those still need the maintainer's own
exports and hardware checklist in [TESTING.md](TESTING.md).

## What it sets up

- Home Assistant core 2026.12.1 (Python 3.14), in its own venv — no
  Home Assistant OS, no Docker. `requirements_test.txt`'s `pytest-homeassistant`
  pin is 2026.12.2, one patch release higher, so the local test HA and the
  automated test suite are not on exactly the same version (controle 24-12).
- Virtual Climate Controller (`custom_components/virtual_climate_controller`,
  symlinked from this checkout, so an edit is picked up on the next restart).
- A mock Eurom heater (`scripts/local_ha/custom_components/mock_eurom`):
  the same fan-mode and HVAC-mode behavior as the real device, as described
  in `tests/conftest.py`'s `FakeEurom` (no `hvac_action`, fan modes
  off/low/medium/high, Medium/High switch the heater on from Off, HVAC off
  also reports fan_mode off).
- A mock CV thermostat (`scripts/local_ha/custom_components/mock_setpoint_thermostat`):
  a plain Heat/Off + setpoint device, no fan modes, matching
  `tests/conftest.py`'s `FakeSetpointThermostat` — to try VCC's setpoint
  backend (see design/cv-ketelsturing-opentherm.md)
  without real OpenTherm hardware.
- More of that same mock device, one radiator valve (IKEA-TRV mock profile)
  per room: `Mock kraan woonkamer 1`/`2` (the living room has two, on one
  cv_zone entry driving both with the same target, independently, no
  master/slave), plus one each for the kitchen, utility room, hall, guest
  room, shower room and bedroom.
- One free mock valve, `Mock kraan vrij` (not assigned to a room): it appears
  in the setup wizard under Kranen, so the "Kraan koppelen" step (radiator
  without a valve) can be tried end-to-end. `Mock kraan spaarkamer` (in
  `climate.yaml`) does not count as free either, and `configure_vcc.js` does not
  couple it to a room.
- A mock gas meter: `sensor.demo_meter_gas` (total_increasing, m³) driven by
  the slider `input_number.mock_gas_total`. Move the slider up to give VCC a gas
  rate; VCC derives the m³/h from two readings a minute apart, so the gas card
  shows a rate only after the second reading. Pick it as the house gas sensor
  under Instellingen (Huis-energiesensoren) if it is not set yet.
- A mock house layout: one area per room (Woonkamer, Keuken, Bijkeuken, Hal,
  Logeerkamer, Douche, Slaapkamer), with every valve assigned to its room,
  the Eurom assigned to the utility room alongside its valve, and a VCC
  cv_zone entry per room's valve(s). The extra mock Euroms in `climate.yaml`
  (Keuken 1 and 2, Hal 1 and 2, Slaapkamer 1 to 3, Logeerkamer 1 and 2, Douche 1
  and 2, Bijkeuken 1, Overloop 1 and 2, Zolder 1) get a stage entry and the area
  of their room from `configure_vcc.js`; Overloop and Zolder are areas of their own.
  `scripts/local_ha/configure_vcc.js`
  creates the areas and entries; rerunning it is safe.
- A mock room sensor and outdoor sensor, each backed by a slider
  (`input_number.mock_room_temp`, `input_number.mock_outdoor_temp`) so a
  value can be changed from the dashboard while clicking around. The room
  sensor stands in for a Tado-style room thermostat in the living room; it
  feeds the Eurom stage entry's room estimate, same as the maintainer's own
  setup. The outdoor sensor is hooked up to every VCC entry (the Eurom, the
  CV thermostat and every room's cv_zone), not just the Eurom.
- `recorder`, `history` and `logbook` enabled, so the sidebar panel's charts
  and the dashboard's "Last 24 hours" graphs have data instead of showing
  "History integration disabled".
- Two users: `admin` / `localtest123` (administrator) and `viewer` /
  `localtest123` (no admin rights — for the H17-style "sidebar as a
  non-admin" check).

### Added on 2026-12-27

- **Nine rooms, not seven.** Overloop and Zolder are added, with their own sliders
  (`input_number.mock_room_temp_overloop` and `_zolder`) and their own mock valves.
- **A bigger generated house** (`scripts/local_ha/gen_extra_mocks.py`, `--off` to go back): 40 extra mock Euroms, 15 electric heaters, 60 valves and 70 temperature
  sensors, spread over ten rooms in the generator (the nine above, plus Spaarkamer). It writes only into the test HA's
  config directory, never into `config_template/`, and setup puts it back while it is switched on.
- **Third-party integrations, kept locally.** SAT (Alexwijn/SAT) and `advanced_climate` are not
  in this repository. Their code lives in `.local_ha/vendor/<domain>/` (git-ignored), and
  `setup_local_ha.sh` links every folder there into the config. Without that link their config
  entries stay but their entities go unavailable (this happened on 2026-12-27 after a setup run).
  Four boiler sensors (device fault, pressure, modulation sync, power) stay unavailable without
  a real OpenTherm Gateway; that is expected.
- **`sensor.huis_kamertemperatuur_mediaan`**: the median of the nine room estimates, meant as
  SAT's inside sensor. Wiring it into SAT's settings is a manual step on the test HA.
- **Mock thermostats have a `services.yaml`** for `set_current_temperature`, so Home Assistant
  no longer warns about a missing file at startup.
- **Scenario runner in the browser**: `scripts/local_ha/run_scenarios_browser.js` runs the four
  standard scenarios on all nine rooms with the admin session already open. It needs no access
  token. Paste it into the console, or load it from the test HA's `www/` folder. Wait 120 s per
  scenario: the room estimate follows a changed valve reading only after roughly 100 s.
  `run_scenarios.py` still needs a long-lived token and covers only the original seven rooms.
- **Re-linking after setup**: `setup_local_ha.sh` rebuilds `custom_components/` on every run.
  Anything that is not a symlink there (such as SAT) disappears, so keep it in `.local_ha/vendor/`.

Everything lives under `.local_ha/` at the repository root (git-ignored):
a Python venv and a Home Assistant config directory. Nothing is installed
outside the repository, and nothing here reaches the maintainer's own
Home Assistant.

## Requirements

- [`uv`](https://docs.astral.sh/uv/).
- A Python 3.14 build uv can use (uv downloads one automatically if needed).
- Network access to PyPI, once, to install Home Assistant.

Home Assistant's own dependencies pull in `PyRIC`, a Bluetooth package whose
`setup.py` no longer builds on current Python/setuptools. The setup script
builds a tiny empty stub package instead (`scripts/local_ha/pyric_stub`) and
installs that; VCC's test setup has no Bluetooth hardware and never uses it.

The same goes for `pymicro-vad` and `pyspeex-noise`, which Assist's voice
pipeline needs and which also don't build on current Python (they need a C
toolchain). The setup script installs stubs for those too
(`scripts/local_ha/pymicro_vad_stub`, `scripts/local_ha/pyspeex_noise_stub`);
VCC's test setup has no Assist voice pipeline configured and never uses them.

## Use

```bash
scripts/local_ha/setup_local_ha.sh   # once, or after deleting .local_ha/
scripts/local_ha/start_local_ha.sh   # every time; Ctrl-C to stop
```

Then open `http://localhost:8123` and log in as `admin` / `localtest123`.
Both integrations are symlinked into the config directory, so an edit to
`custom_components/virtual_climate_controller` is picked up on the next restart
without rerunning setup.

The mock heater, mock CV thermostat, mock valves and sensors are on the
Overview dashboard from the start. Add Virtual Climate Controller itself
once, the same way a user would: **Settings → Devices & services → Add
integration → Eurom Virtual Climate**. The flow first asks the control
type — pick "Fan-mode stages" and `Mock Eurom kachel` for the stage
backend, run the flow again and pick "Setpoint" and `Mock CV thermostaat`
to try the setpoint backend, or run it again and pick "CV zone" and one or
more of the room valves (both `Mock kraan woonkamer 1` and `Mock kraan
woonkamer 2` for the living room's zone, one valve for every other room) to
try the cv_zone backend. Open the stage entry's **Configure** to add `Mock
kamersensor` as a room sensor and `Mock buitensensor` as the outdoor
sensor. The VCC sidebar page appears once an entry is configured.

To skip that clicking (for example from an automated check), run the same
steps through Home Assistant's own config-entry API:

```bash
node scripts/local_ha/configure_vcc.js
```

This needs Node with Playwright's Chromium, already present in Claude's
cloud sessions; elsewhere, `npm install playwright` first.

## On Windows, via WSL

If this checkout and the local test HA run inside WSL, double-click, from
Windows Explorer, one of the `.bat` files in `scripts/local_ha/windows/`:

- `vcc-update.bat` — pulls the latest `develop` branch and reruns setup.
- `vcc-setup.bat` — runs setup only (first time, or after deleting `.local_ha/`).
- `vcc-start.bat` — starts the test HA in that window; Ctrl-C or closing the
  window stops it again.
- `vcc-stop.bat` — stops a test HA that was started some other way (for
  example in the background).
- `vcc-restart.bat` — stops whatever is running, then starts it again in
  that window.

Each one assumes the checkout is at `~/ha-virtual-climate-controller` inside
WSL's default distro; edit the `cd` line in the `.bat` file if yours lives
elsewhere.

## Pitfalls

- SAT's own control loop settles over tens of seconds: a snapshot right after changing an input can
  still show the previous state.
- A big jump in a valve's reading is damped by VCC's lead-corrected estimate (`heater_minus_lead`).
  That is noise rejection, not a bug.
- `climate.mock_cv_thermostaat` is the design's fallback thermostat and is not driven by VCC or SAT,
  so it staying off while SAT heats is expected.
- The mock's `set_current_temperature` service method must stay `async def`; Home Assistant raises a
  thread-safety error otherwise.
- The panel's module URL is registered when the integration sets up and the browser caches it, so
  a JavaScript edit also needs a restart.

## Checks and restart

```bash
bash scripts/local_ha/checks.sh            # restart the test HA, then all checks
bash scripts/local_ha/checks.sh --checks   # pytest, ruff, node tests, node --check
bash scripts/local_ha/checks.sh --restart  # only restart and wait
```

## Resetting

```bash
rm -rf .local_ha
scripts/local_ha/setup_local_ha.sh
```

## What this does not cover

- Real heat-up and cool-down over hours or days (H12, H14, H15, H16, H29):
  the mock heater has no thermal model of a room.
- The physical Eurom's own quirks beyond what `tests/conftest.py` already
  encodes (late feedback, firmware Auto on a dial turn, and so on) — those
  are covered by the automated tests in [TESTING.md](TESTING.md), not here.
- Anything that needs the maintainer's real sensors, network, or Smart
  Heating Control installation.
