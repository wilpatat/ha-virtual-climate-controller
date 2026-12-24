[← Developer documentation index](README.md)

# Measuring and lead estimation

All of this lives in `custom_components/virtual_climate_controller/core/measure.py`.

## The problem: "lead"

The tested Eurom heater reports its own temperature from a sensor in the warm air stream, in
whole degrees, and that sensor reads warmer than the actual room while the heater is running.
VCC calls the gap between the two the **lead**. Without correcting for it, VCC would think the
room is warmer than it is and switch off too early.

```mermaid
flowchart LR
    S["Heater's own sensor\n(whole degrees, warm air stream)"] -- "minus lead" --> R["Room estimate"]
    R --> C["Controller.evaluate()"]
```

Three cooperating pieces solve this: `LeadEstimator` makes a usable room estimate every tick,
`LeadLearner` learns the real lead per stage from an actual room sensor, and `LeadSafetyNet`
stops the correction from ever doing more harm than good.

## `LeadEstimator`: a continuous estimate between whole-degree steps

The heater's reading only moves in whole-degree steps, but VCC needs a room estimate on every
tick. `LeadEstimator`:

- On `_step()` (a reading step), it knows the sensor value exactly, so it recomputes the lead and
  room directly from that boundary.
- Between steps, `advance(seconds, stage)` decays `lead` toward a per-stage target with a time
  constant, the **lead lag** (`lag_minutes`, 22 minutes by default) — so the estimate moves
  smoothly instead of jumping only on whole-degree boundaries.
- `limit()`/`_clamp()` keep `lead` within `cap_for(stage)` (from the configured *Heater lead on
  Low/Medium/High*, or the learned value and `CALIBRATION_MARGIN` once a stage is calibrated —
  see below) and keep the implied sensor value within half a degree of the actual whole-degree
  reading, so the estimate can never drift arbitrarily far from what the heater is really
  reporting.
- `room` and `sensor` expose the current room estimate and the (possibly interpolated) sensor
  value; `start()`/`restored_lead()` seed the estimator after a restart or a stage change.

## `LeadLearner`: learning the real lead per stage

`LeadLearner` turns a real room sensor into a learned lead per stage (low/medium/high), as an
exponential moving average over two kinds of samples, both counted in `observe(stage, boundary,
room, steady_seconds, lag_minutes, ...)`:

- An **exact** sample, taken at a whole-degree reading step, once the stage has run at least
  `LEAD_STEADY_LAGS` (3) lag-times. This is the most trustworthy measurement.
- A **coarse** sample (reading minus room directly, no need for a boundary step), once the stage
  has run at least `COARSE_STEADY_LAGS` (1) lag-time, weighted at only `COARSE_WEIGHT` (0.3) of
  an exact sample. This exists because a well-regulated stage can run for a long time without
  ever crossing a whole degree, so relying on exact samples alone could leave a stage
  perpetually uncalibrated.

`value(stage)` only returns a learned value once enough weight has accumulated
(`LEAD_MIN_SAMPLES`, in exact-sample units); until then `LeadEstimator` keeps using the
configured default. `calibrated(stage)` reports whether that threshold has been reached — this
is what the Optimalisatie panel shows per stage, and what `learning.py:apply_tuning()` checks to
decide whether a stage gets the learned value and `CALIBRATION_MARGIN` cap, or the configured
default and cap.

```mermaid
flowchart TD
    Obs["LeadLearner.observe()"] -->|stage ran ≥ 3 lag-times at a whole-degree step| Exact["exact sample, weight 1.0"]
    Obs -->|stage ran ≥ 1 lag-time, any time| Coarse["coarse sample, weight 0.3"]
    Exact --> EMA["exponential moving average per stage"]
    Coarse --> EMA
    EMA -->|enough weight| Val["value(stage) returned"]
    EMA -->|not enough weight| Default["LeadEstimator keeps configured default"]
```

This is also exactly what the panel's **Calibrate** feature (described in the README's [Room and
outdoor temperature](../user/learning-control.md#room-and-outdoor-temperature) section) does: link a real
room sensor temporarily, let `LeadLearner` accumulate samples for each stage, then remove the
sensor and keep using the learned value.

## `LeadSafetyNet`: a guard against the correction itself

If the heater's own reading already implies the target is reached, but the lead-corrected room
estimate still shows a shortfall for longer than `fade_after` seconds, `LeadSafetyNet.advance()`
fades the lead correction's weight toward zero, so a wrong or stale lead value cannot keep the
heater running indefinitely on its own say-so. It restores to full strength after a real off
period (`reset()`). `trips()`/`active()` are what the panel surfaces when this safety net has had
to intervene, as a warning that the lead value for that stage may need recalibrating.

## Where this plugs into the rest of the control chain

`learning.py:apply_tuning()` is called whenever settings or learned values change, and pushes the
right lead value and cap into the `LeadEstimator` for each stage, from either `LeadLearner.value()`
or the configured setting. `Controller` reads `estimator.room` as the room temperature whenever
no room sensor is configured (see the README's note on *Maximum reads too warm*); with one or
more room sensors configured, the sensor group's weighted average is used instead and lead
estimation is informational only (it still runs, so a sensor dropout falls back to a sensible
value, and so the learner keeps calibrating in the background).
