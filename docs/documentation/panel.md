[← Developer documentation index](README.md)

# The sidebar panel and entities

## Backend: panel*.py

```mermaid
flowchart TD
    Panel["panel.py\n(registers sidebar entry,\nstarts/stops per-heater logging)"] --> WS["panel_ws.py\n(websocket API)"]
    WS --> Data["panel_data.py\n(pure data shaping:\nheater list, device info, area, friendly name)"]
    WS --> Log["panel_log.py\nDecisionLog"]
    WS --> Forecast["panel_forecast.py\nForecastLog"]
    WS --> Settings["panel_settings.py\n(admin-only writes)"]
    WS --> Shc["panel_shc.py\nShcWatch"]
    Settings --> Backup["backup.py"]
    Frontend["frontend/vcc-panel-dev.js"] -->|websocket commands| WS
```

- **`panel.py`** registers the static frontend files and the sidebar entry
  (`panel_custom.async_register_panel`), and starts or stops per-heater logging when a config
  entry is set up or unloaded (via `panel_ws.py`'s `async_start_heater`/`async_unload_heater`).
- **`panel_ws.py`** is the websocket command layer: `ws_heaters`/`ws_state`/`ws_subscribe` for the
  heater list and live state, and the long-running logs — `ws_path`/`ws_path_subscribe`
  (decisions), `ws_forecasts`/`ws_forecasts_subscribe` (forecast vs. actual), `ws_shc` (the SHC
  link) — each backed by a module below.
- **`panel_data.py`** has the pure, side-effect-free helpers (`panel_state`, `heater_list`,
  `vcc_device`, `room_area`, `friendly_name`, `json_safe`) that turn controller/entity-registry
  state into what the frontend renders. Keeping these pure (no Home Assistant calls, no state
  mutation) is what makes them easy to unit test directly.
- **`panel_log.py`** (`DecisionLog`) and **`panel_forecast.py`** (`ForecastLog`) are rolling,
  size- and time-bounded logs: `DecisionLog` backs the room's Regelpad and the 7-day JSON export; `ForecastLog` backs the "Expected and done" chart.
- **`panel_settings.py`** holds the admin-only websocket commands behind Instellingen (per room and on the House page):
  `ws_set_value`, `ws_set_mode`, `ws_set_options` (room/outdoor sources), `ws_reset_learning`,
  `ws_reset_calibration`, and `ws_export_settings`/`ws_import_settings`, which are thin wrappers
  around [`backup.py`](backup.md).
- **`panel_shc.py`** (`ShcWatch`) watches the service calls that target the virtual thermostat to
  work out which other integration or automation is currently driving it (`find_links`), keeps
  the recent commands, and flags one the thermostat doesn't support (`warning_for`). The old panel's SHC-koppeling tab
  showed this; the current panel does not (the owner dropped that tab on 2026-12-15).

## Frontend: `frontend/vcc-panel-dev.js`

The sidebar entry "VCC" loads `vcc-panel-dev.js`, a single web component (`vcc-panel-dev`) with a
House page and a page per room (see the README's
[sidebar panel section](../user/the-vcc-sidebar-panel.md#the-vcc-sidebar-panel) for a tour with screenshots). It
follows Home Assistant's language (Dutch/English) and the conventions in
dashboard-richtlijnen.md. The logic that is worth testing on its
own lives in small, pure modules next to it, each with a test in `tests/js/` (run them with
`node tests/js/<file>.mjs`):

- **`vcc-pipes.js`**: the supply/return pipe layout of the House network picture.
- **`vcc-sensors.js`**: which entities fit a sensor setting (unit, device class, state class),
  for the pickers under Instellingen.
- **`vcc-house-charts.js`**: the sources and series of the House charts (outdoor, room demand,
  P1, gas, boiler, hot water), including the gas rate derived from a meter.
- **`vcc-regelpad.js`**: the layered calculation path (measure, decide, mix, execute, effect) per room and device.
- **`vcc-electric.js`**: the electric heater's view of stage, power and house limit.
- **`vcc-colors.js`**: the one place for the panel's colours (`COLORS`); no other colour codes in the panel.

`panel.py` hashes these files into the path the panel is loaded from, so after an update a browser
fetches all of them again, including the modules they import. The previous panel, `vcc-panel.js`, is still in the repository as a reference but is no
longer registered.

![The House page: the house bar, gas and electric heating, and the heating network](../images/panel-house.jpg)

## Entities per heater

| Platform | Entities | Notes |
|---|---|---|
| `climate.py` | The virtual thermostat | Modes Off/Auto, fan buttons as the manual stage, target, room temperature, `hvac_action` |
| `select.py` | `OperatingMode`, `ManualPower`, `LoggingLevel` | `_ControllerSelect` base class; these are the *Operating mode*, *Manual power* and *Logging level* settings in [settings.md](settings.md) |
| `switch.py` | `PhysicalOverride` | *Physical Setpoint Override Enabled* (Keep learning is a room setting, see [settings.md](settings.md#room-settings)) |
| `number.py` | Every tunable setting | Thresholds, delays, the learning/lead tuning entities (several disabled by default — see [settings.md](settings.md)) |
| `sensor.py` | `Diagnosis` (room/outdoor temperature, control status, requested power percent, heater lead, band/learned advice), `Situation` | `Situation` is not a diagnostic sensor: it drives the dashboard's plain-language explanation (see [the README's diagnostic entities section](../user/diagnostic-entities.md#diagnostic-entities)) |
| `button.py` | `ResetLearning` (*Clear learned data*) | Export/restore and *Regelpad exporteren* (Export control path) are panel actions (`panel_settings.py`, `panel_ws.py`), not Home Assistant entities |

For exactly which sensors are enabled by default and what their attributes contain, see the
README's [Diagnostic entities](../user/diagnostic-entities.md#diagnostic-entities) table — this page only maps
entities to the modules that implement them.
