[← Developer documentation index](README.md)

# Operating modes

See the README's [Using VCC day to day](../user/using-vcc-day-to-day.md#using-vcc-day-to-day) for what each mode
means to a user. This page is how the same four modes are implemented.

`Controller.operating_mode` derives the mode shown in the panel from three internal flags, in
this order:

```mermaid
flowchart TD
    A["power_control_enabled?"] -->|False| P["1:1 passthrough"]
    A -->|True| B["preset == eco?"]
    B -->|True| E["Eurom Eco"]
    B -->|False| C["strategy"]
    C -->|band| D["Band control"]
    C -->|learning| L["Learning control"]
```

## 1:1 passthrough

`power_control_enabled = False`. `evaluate()` takes the short-circuit branch: it only applies the
room-overshoot safety, then `Controller._mirror_physical()` copies the heater's own mode, preset
and target onto the virtual thermostat, and `EuromCommands._forward_passthrough()` forwards a
change on the virtual thermostat 1:1 to the heater. Nothing in `core/band.py` or `core/learn.py`
runs in this mode.

## Eurom Eco

`preset == "eco"`. `Controller` requests the heater's own Eco preset once and otherwise leaves
the stage to the heater; VCC still applies its safety offs.

## Band control

`strategy == "band"`. `Controller._desired()` calls `core/band.py:band_advice(delta, commanded,
fan, BandSettings, powers)`:

- `delta` is target minus room temperature.
- Medium from the *Medium threshold*, High from the *High threshold* (both °C).
- Hysteresis: the stage only changes once the shortfall has moved by at least *Minimum
  temperature change*, so the heater doesn't hunt across a threshold.
- The stability delay: a stage change is requested, but only actually sent to the heater once the
  new stage has looked stable for the configured delay.

This is pure, synchronous logic with no state beyond the current and previous delta — see
`tests/test_operating_mode.py` for its behaviour at each threshold.

## Learning control

`strategy == "learning"`, and only while `learning_active` is true (auto fan, comfort preset,
mode not off, no manual hold — if any of those isn't the case, VCC falls back to the band advice
for that tick instead). `Controller.evaluate()` routes to `LearningControl._run_learning()` in
`learning.py`, which:

1. Computes the band advice (`core/band.py`), as above.
2. Computes the learned advice (`Advisor.advise()`, see [learning.md](learning.md)).
3. Mixes the two with `core/learn.py:mix()` by the *Intervention factor* — 0 % is band control
   only, 100 % is the learned advice only, and an "off" from band control stays off below 50 %
   intervention (so a small intervention factor can't override a legitimate "no heat needed").
4. Hands the resulting percentage to `Executor.stage()`, which turns it into a concrete fan stage
   for this tick as part of a 30-minute block (see [learning.md](learning.md)).

The result is the stage `Controller` actually requests, subject to the same stability delay and
safety offs as band control.

## Hand control

Independent of the mode above, the device itself can be changed by hand (a stage, preset or Off
chosen on the Eurom or in its app). `feedback.py` detects this and `Controller` then follows the
device instead of correcting it for the *Manual power and hand control duration*, except the
safety offs. A change made on the virtual thermostat (mode, target, fan button, or a command from
Smart Heating Control) ends hand control immediately; choosing fan mode Auto hands control back
to whichever strategy is configured. This applies the same way under every mode above except
passthrough, where the heater is always "in charge" by definition.

## Safety offs (every mode)

Applied in `Controller.evaluate()` before the mode-specific logic, so they can never be skipped
by a mode: *Maximum heater reading* (off at or above this heater reading, except in passthrough)
and *Maximum overshoot* (off once the room is this far above target, in every mode including
passthrough).
