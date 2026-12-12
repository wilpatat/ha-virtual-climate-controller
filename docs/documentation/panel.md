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
    Frontend["frontend/vcc-panel.js"] -->|websocket commands| WS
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
  size- and time-bounded logs: `DecisionLog` backs the Regelpad tab's 7-day decision history and
  its JSON export; `ForecastLog` backs the "Expected and done" chart.
- **`panel_settings.py`** holds the admin-only websocket commands behind the Instellingen tab:
  `ws_set_value`, `ws_set_mode`, `ws_set_options` (room/outdoor sources), `ws_reset_learning`,
  `ws_reset_calibration`, and `ws_export_settings`/`ws_import_settings`, which are thin wrappers
  around [`backup.py`](backup.md).
- **`panel_shc.py`** (`ShcWatch`) watches the service calls that target the virtual thermostat to
  work out which other integration or automation is currently driving it (`find_links`), keeps
  the recent commands, and flags one the thermostat doesn't support (`warning_for`) — this is the
  SHC-koppeling tab's data source.

## Frontend: `frontend/vcc-panel.js`

A single web component (`vcc-panel`) renders every tab (Overzicht, Regelpad, Optimalisatie,
Sensoren, Instellingen, SHC-koppeling) by subscribing to the websocket commands above. It follows
Home Assistant's language (Dutch/English) and the per-feature conventions in
[dashboard-richtlijnen.md](../dashboard-richtlijnen.md) (navigation, cards, plain-language
explanations, charts, colours, NL/EN wording, and never removing an existing feature). See the
README's [sidebar panel section](../../README.md#the-vcc-sidebar-panel) for a tab-by-tab tour
with screenshots, for example:

![Control path: the calculation layers and the decision log](../images/panel-control-path.png)

## Entities per heater

| Platform | Entities | Notes |
|---|---|---|
| `climate.py` | The virtual thermostat | Modes Off/Auto, fan buttons as the manual stage, target, room temperature, `hvac_action` |
| `select.py` | `OperatingMode`, `ManualPower`, `LoggingLevel` | `_ControllerSelect` base class; these are the *Operating mode*, *Manual power* and *Logging level* settings in [settings.md](settings.md) |
| `switch.py` | `KeepLearning`, `PhysicalOverride` | Keep learning while in a non-learning mode; *Physical Setpoint Override Enabled* |
| `number.py` | Every tunable setting | Thresholds, delays, the learning/lead tuning entities (several disabled by default — see [settings.md](settings.md)) |
| `sensor.py` | `Diagnosis` (room/outdoor temperature, control status, requested power percent, heater lead, band/learned advice), `Situation` | `Situation` is not a diagnostic sensor: it drives the dashboard's plain-language explanation (see [the README's diagnostic entities section](../../README.md#diagnostic-entities)) |
| `button.py` | `ResetLearning` (*Clear learned data*) | Export/restore and *Export control path* are panel actions (`panel_settings.py`), not Home Assistant entities |

For exactly which sensors are enabled by default and what their attributes contain, see the
README's [Diagnostic entities](../../README.md#diagnostic-entities) table — this page only maps
entities to the modules that implement them.
