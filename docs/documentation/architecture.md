[← Developer documentation index](README.md)

# Architecture and the control chain

## Module map

| Module | Role |
|---|---|
| `controller.py` | `Controller`: the decision loop, mixing in `EuromCommands` and `LearningControl` |
| `eurom.py` | `EuromCommands`: turns a decision into the actual Home Assistant service call on the heater |
| `feedback.py` | `FeedbackMonitor`: tells a command's own side effect apart from an independent manual change |
| `timers.py` | `call_later`: a thin, fake-time-friendly wrapper instead of `asyncio` timers directly |
| `core/band.py` | Pure band-control threshold/hysteresis logic |
| `core/measure.py` | `LeadEstimator`, `LeadLearner`, `LeadSafetyNet` — see [measuring.md](measuring.md) |
| `core/learn.py` | `Learner`, `Advisor`, `Executor` — see [learning.md](learning.md) |
| `learning.py` | `LearningControl`: wires the learning modules into `Controller` |
| `climate.py` | The virtual `climate` entity itself (modes, fan buttons, target, `hvac_action`) |
| `panel*.py` | The sidebar panel's backend — see [panel.md](panel.md) |
| `dashboard.py` | The dashboard-builder service — see [dashboard-builder.md](dashboard-builder.md) |
| `backup.py` | Export/restore — see [backup.md](backup.md) |
| `config_flow.py`, `number.py`, `select.py`, `switch.py` | Config entry setup and the settings entities — see [settings.md](settings.md) |
| `room.py`, `room_settings.py`, `room_service.py` | `Room`: devices in one area share one target and one `Learner`. The room's own settings are kept once per room, and `room_service.py` is the `set_room_setting` action |
| `house.py`, `storage.py` | `House`: the house-wide settings (outdoor source, house maximum, P1, gas, boiler, hot water, SAT) and its live energy snapshot. `storage.py` is the versioned settings store |
| `backend.py`, `setpoint_backend.py`, `cv_zone_backend.py` | The actuator-backend contract, the only code that commands a physical device. `setpoint_backend.py` (Heat/Off and a target) and `cv_zone_backend.py` (central-heating radiator valves) are the non-fan-mode backends |
| `core/power_limit.py`, `core/house_load.py` | The pure power-limit arithmetic, and what the rest of the house draws according to the P1 meter |
| `core/hot_water.py`, `core/gas_rate.py`, `core/gas_split.py` | Hot water today, the gas rate from a cumulative meter, and the gas split between heating and hot water |
| `core/weather.py` | Wind correction of the outdoor temperature (effective outdoor for learning and forecast; 0.11.0) |
| `core/hourly_demand.py`, `core/energy_plan.py`, `core/sg_ready.py` | Expected heat demand per hour, the price/PV plan with its cost, and the SG Ready mode (0.11.0; calculation only, not yet connected to sensors or the panel) |
| `measuring.py`, `explain.py`, `sensor_check.py` | Feeds live states into the estimators; the situation in plain words for dashboards; room-sensor checks (one sensor belongs to one room, warnings go to Repairs) |

## One decision, end to end

```mermaid
sequenceDiagram
    participant HA as Home Assistant
    participant Ctrl as Controller
    participant FB as FeedbackMonitor
    participant Learn as LearningControl
    participant Band as core/band.py
    participant Eurom as EuromCommands

    HA->>Ctrl: state_changed (heater entity)
    Ctrl->>FB: state_changed()
    FB-->>Ctrl: pending? (grouping rapid changes)
    Ctrl->>Ctrl: evaluate() [under lock]
    alt startup not finished, or FB pending
        Ctrl->>Ctrl: defer, nothing sent
    else safety trip (heater limit, hand control, overshoot)
        Ctrl->>Eurom: off
    else operating_mode == passthrough
        Ctrl->>Ctrl: _mirror_physical()
        Ctrl->>Eurom: forward mode/preset/target 1:1
    else strategy == learning and learning_active
        Ctrl->>Learn: _run_learning()
        Learn->>Band: band_advice() (for the mix)
        Learn->>Learn: mix(band%, learned%, intervention)
        Learn->>Learn: Executor.stage() [30‑min block]
        Learn-->>Ctrl: stage to run
        Ctrl->>Eurom: set fan stage
    else strategy == band
        Ctrl->>Band: band_advice()
        Band-->>Ctrl: stage to run
        Ctrl->>Eurom: set fan stage
    end
    Eurom->>HA: service call (climate.set_fan_mode / set_preset_mode / turn_off)
    HA-->>FB: resulting state change (own side effect, not manual)
```

`Controller.evaluate()` is the single function behind every box after "evaluate()" above. It
always runs under a lock, so two triggers (a sensor update and a timer, for example) can't race
each other into two different commands.

## Why a separate `FeedbackMonitor`

Home Assistant reports the heater's new state asynchronously after a command, and a person can
change the stage on the device itself at any moment. `feedback.py` groups state changes that
follow shortly after VCC's own command into one event (so that isn't mistaken for a manual
change), and separately detects a change that VCC did *not* just request as a manual override —
see [modes.md](modes.md#hand-control) for what happens next. This is also why `evaluate()` can
defer: while a physical-change group is still being resolved, VCC does not yet know whether to
treat the new state as its own command completing or as hand control starting.

## Testability

`timers.py` exists so every delay in the control chain (the stability delay, the hand-control
duration, the command feedback delay, the 30-minute learning blocks) can be driven by a fake
clock in tests instead of real wall-clock time. This is why the test suite
(`tests/test_operating_mode.py` and friends) can simulate hours of heating in milliseconds — see
[../TESTING.md](../TESTING.md).
