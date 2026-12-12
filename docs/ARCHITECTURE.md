# Architecture

For what VCC does today, read the [README](../README.md) first; this document does not repeat
it. This is for a developer or advanced user who wants to know which module does what and how
the pieces fit together. It describes the current code on `develop`, not planned work (see
[ROADMAP.md](ROADMAP.md)).

## The control chain

The entry point is `controller.py`, class `Controller` (it mixes in `EuromCommands` from
`eurom.py` and `LearningControl` from `learning.py`).

1. `Controller._changed` runs on every state change of the physical heater entity
   (`async_track_state_change_event`). It updates the measurement state (`core/measure.py`),
   feeds `feedback.py` so a manual change on the device is recognised, and schedules
   `evaluate()`.
2. `Controller.evaluate()` is the single decision function, run under a lock. In order it:
   waits for Home Assistant startup to finish; defers if `feedback.py` has a physical change
   still "pending" (grouping rapid state changes so one manual action isn't read as several);
   applies the safety offs (maximum heater reading, hand control, then room overshoot); and
   then dispatches by mode.
3. Depending on the mode (see below) this ends in either an "off" (`_apply_off`) or a stage
   request that waits out the stability delay and is then sent to the heater through
   `EuromCommands` in `eurom.py`, which makes the actual Home Assistant service call.
4. `feedback.py` (`FeedbackMonitor`) watches whether the heater actually followed a command and
   is what distinguishes a command's own side effect from an independent manual change.
5. `timers.py` wraps delayed calls (`call_later`) so the whole chain can be driven by fake time
   in tests instead of real `asyncio` timers.

## The three operating modes

`Controller.operating_mode` derives the mode shown in the UI from three internal flags:
`power_control_enabled` (off → **1:1 passthrough**), the preset (`eco` → **Eurom Eco**), and
otherwise `strategy` (`"band"` or `"learning"`).

- **1:1 passthrough** (`power_control_enabled = False`): `evaluate()` only applies the overshoot
  safety; `_mirror_physical()` copies the device's own mode/preset/target onto the virtual
  thermostat, and commands are forwarded 1:1 by `eurom.py`.
- **Band control** (`strategy == "band"`): `_desired()` calls `core/band.py:band_advice()`, pure
  threshold/hysteresis logic — Medium/High from the configured thresholds, hysteresis from
  *Minimum temperature change*, and the stability delay before a stage actually changes.
- **Learning control** (`strategy == "learning"`, and only once `learning_active` — auto fan,
  comfort preset, mode not off, no manual hold): `evaluate()` routes to `_run_learning()` in
  `learning.py`, which blends band advice with the learned advice (below) and runs the result
  through the `Executor`'s 30-minute blocks.

## LeadEstimator and LeadLearner (`core/measure.py`)

"Lead" is how much the heater's own sensor reads warmer than the room actually is while it is
heating, because the sensor sits in the warm air stream.

- **`LeadEstimator`** turns the heater's whole-degree reading steps into a continuous room
  estimate between those steps. At each reading step it knows the sensor value exactly and
  recomputes the room from it; between steps `advance()` decays `lead` toward the per-stage
  target with a time constant (*lead lag*, 22 minutes by default). `lead` is always kept within
  the configured cap per stage and within half a degree of what the last whole-degree reading
  implies.
- **`LeadLearner`** is what actually learns the steady lead per stage from a real room sensor, as
  an exponential moving average over two kinds of samples: exact samples once a stage has run
  several lag-times, and lower-weighted coarse samples (reading minus room directly) after a
  shorter time, since a well-regulated stage may rarely cross a whole degree at all.
  `LeadLearner.value(stage)` only returns a learned value once enough weight has accumulated;
  until then `LeadEstimator` keeps using the configured default (*Heater lead on Low/Medium/High*).
- **`LeadSafetyNet`** is a separate guard: if the heater's own reading implies the target is
  already reached but the lead-corrected room estimate still shows a shortfall for a while, it
  fades the lead correction's weight, so the correction cannot keep the heater on indefinitely; it
  restores after a real off period.
- `learning.py:apply_tuning()` wires these together whenever settings or learned values change:
  it feeds `LeadLearner.value(stage)` (once calibrated) or the configured default into the
  estimator, and gives a calibrated stage its own higher cap above the learned value.

## Learner, Advisor and Executor: the 30-minute blocks (`core/learn.py`, driven from `learning.py`)

- **`Learner`** (the room's heat loss, not to be confused with `LeadLearner` above) learns the
  percent power needed per °C of room-minus-outdoor difference, per 2 °C outdoor band, from
  calm 30-minute windows, with a 7-day half-life per band. `Learner.base_power(target, outdoor)`
  turns that into the base percent needed to hold a target.
- **`Advisor`** wraps `Learner` with a proportional correction for the remaining shortfall and a
  slow integrator that leaks back to zero over several hours, to remove lasting error.
  `Advisor.advise()` returns the base power, the correction and the integrator term together.
- **`mix()`** combines the band advice and the learned advice by the *Intervention factor* (0 %
  is band control only, 100 % is the learned advice only), with the rule that an "off" from band
  control stays off below 50 % intervention.
- **`Executor`** is the 30-minute block scheduler: it turns a requested percent into a plan of
  two adjacent stages inside a 30-minute window (at least 5 minutes per stage), carrying any
  leftover share into the next block. `Executor.stage()` is called on every tick and returns
  which stage should run right now.
- `LearningControl.learn_tick()` feeds `Learner.observe()` and `Advisor`'s integrator
  periodically; `LearningControl._run_learning()` (called from `Controller.evaluate()`) computes
  the band/learned mix for the panel and calls `Executor.stage()` for the actual stage to
  command.

## The sidebar panel

- `panel.py` registers the frontend files and the sidebar entry, and starts/stops per-heater
  logging.
- `panel_ws.py` is the websocket command layer: heater list and state, live subscriptions, and
  the long-running logs (decision log, forecast log, SHC watch) with matching stop commands.
- `panel_data.py` has the pure data-shaping helpers (heater list, device info, area, friendly
  name, JSON-safe conversion) the websocket handlers use to build what the frontend renders.
- `panel_log.py` (`DecisionLog`) and `panel_forecast.py` (`ForecastLog`) are rolling, size- and
  time-bounded logs: decisions behind the Regelpad tab's history and export, and forecast-vs-
  actual points behind the "Expected and done" chart.
- `panel_settings.py` has the admin-only websocket commands for the Instellingen tab: setting
  values, mode, sensor/outdoor options, resetting learning or calibration, and export/import
  (thin wrappers around `backup.py`).
- `panel_shc.py` (`ShcWatch`) detects which other integration or automation is driving the
  virtual thermostat by watching the service calls that target it, keeps the recent commands,
  and flags one the thermostat does not support — the SHC-koppeling tab's data source.
- `frontend/vcc-panel.js` is the single web component that renders every tab (Overzicht,
  Regelpad, Optimalisatie, Sensoren, Instellingen, SHC-koppeling) over the websocket API above.
  Follow [dashboard-richtlijnen.md](dashboard-richtlijnen.md) for any change to it.

## The dashboard builder (`dashboard.py`)

The service `virtual_climate_controller.generate_dashboard` (`style`: `standard` or `mushroom`)
collects each heater's entities and area from the entity/device/area registries, builds a House
view (heaters on, averages, coldest room, a table of all rooms, 24-hour history) and one view per
room (house picture, thermostat, readings, the plain-language reason, gauges for the requested
and learned power, and a short history), then serialises the result to YAML and returns it as the
service response. Before building, it checks the installed Home Assistant version and, for the
Mushroom style, that the Mushroom frontend resource is present, and raises a repair issue instead
of a broken dashboard if either is missing or too old (see [dashboard.md](dashboard.md) for the
exact versions it checks).

## Export and restore (`backup.py`)

`export_backup()` builds a single JSON-able object: a schema version, the domain, the heater
entity, the room/outdoor options, every setting (mode, preset, fan, log level, strategy, all
tunables), and the learned data (the heat-loss learner, the heater-lead snapshot, and the lead
learner). `validate_backup()` checks the schema version, that the domain is the current one or a
known legacy domain (`eurom_virtual_climate`, for the pre-0.9.0 upgrade path), the shape and type
of every section, every enum value, and the numeric range of every setting; it returns the list
of problems found, empty meaning the backup can be imported. `import_backup()` re-validates,
writes the settings and learned-data stores directly, updates the in-memory learner so an
in-progress save cannot overwrite the restore, and then reloads the config entry (through an
options update when the room/outdoor sources themselves changed).
