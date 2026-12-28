[← Developer documentation index](README.md)

# Learning the room

This lives in `custom_components/virtual_climate_controller/core/learn.py`, driven from
`learning.py`. Don't confuse `Learner` here (the room's heat loss) with `LeadLearner` in
[measuring.md](measuring.md) (the heater's own reading bias) — they learn two different things
and are deliberately separate so one can be reset without resetting the other.

```mermaid
flowchart LR
    Obs["30-min steady window\n(room, outdoor, power)"] --> L["Learner.observe()"]
    L --> Base["Learner.base_power(target, outdoor)"]
    Base --> Adv["Advisor.advise()"]
    Adv -->|+ proportional correction, + slow integrator| LP["learned percent"]
    Band["core/band.py band_advice()"] --> Mix["mix(band%, learned%, intervention)"]
    LP --> Mix
    Mix --> Exec["Executor.stage()"]
    Exec --> Stage["fan stage for this tick"]
```

## `Learner`: the room's heat loss

`Learner.observe(seconds, power=…, room=…, outdoor=…, usable=…, why_not=…)` is called every tick
from `LearningControl.learn_tick()`. It accumulates calm 30-minute (`WINDOW_SECONDS`) windows and
learns the percent power needed per °C of room-minus-outdoor difference, kept **separately per
2 °C outdoor band** (`outdoor_band()`), because a room's effective heat loss depends on how cold
it is outside (wind, the heater's own efficiency, etc.). Wind is taken into account from 0.11.0 on:
the `outdoor=` value is the effective outdoor temperature (`measurement.outdoor_effective`, see
`core/weather.py`), which is lower when the weather entity reports more than 2 m/s of wind. A window is skipped (`_skip(reason)`)
when it isn't usable — for example another heat source was active, or room/outdoor values were
missing — so only genuinely representative data is learned from.

Each band's learned value decays with a 7-day half-life (`HALF_LIFE_HOURS`) since it was last
updated, so the model slowly forgets old data and adapts to a changed room (new insulation, a
draught fixed, etc.) without needing a manual reset. `base_power(target, outdoor)` turns the
learned value for the current outdoor band into the base percent needed to hold a target;
`weight(outdoor)` reports how much data that band actually has, which the panel uses to show how
confident the learned advice is for the current conditions.

## `Advisor`: correction and integration

`Learner.base_power()` alone would always be slightly wrong, because it only knows the average
relationship, not the current moment. `Advisor.advise(learner, target, room, outdoor)` adds two
corrections on top of the base power and returns a `LearnedAdvice(base, correction, slow,
percent)`:

- A **proportional correction** for the remaining shortfall (room below target right now),
  scaled by *Learning response to shortfall* (`kp`, percent per °C).
- A **slow integrator** (`slow`) that removes a lasting bias the proportional term alone can't
  (a consistently too-low or too-high result), built up by *Learning response, slow correction*
  (`ki`, percent per °C per hour) via `integrate(seconds, shortfall, saturated)`, and leaking
  back toward zero over `I_LEAK_HOURS` (6 hours) so it can't accumulate forever or outlive a
  change in conditions. `saturated` stops it from winding up further while the heater is already
  at its maximum stage and still short.

## Mixing with band control

`mix(band_percent, learned_percent, factor, shortfall)` combines the two advices by the
*Intervention factor* (0–100 %): 0 % is exactly the band percent, 100 % is exactly the learned
percent, and in between it's a linear blend. Below 50 % intervention, an "off" decision from band
control always stays off — the learned advice can't override a legitimate "no heat needed" with
a small intervention factor, which is the main reason it's safe to leave the factor low while
still watching the learned advice build up.

## The Executor and 30-minute blocks

A fan stage is a whole level (Low/Medium/High), but the mixed advice is a percentage in between.
`Executor.stage(percent, seconds)` resolves that by alternating the two adjacent stages
(`stage_pair()`) within a 30-minute window (`block_seconds`):

1. `_new_plan(percent)` picks the stage pair that brackets the requested percent, then computes
   how many seconds of the *upper* stage are needed this block to average out to that percent,
   with at least `min_seconds` (5 minutes) per stage — a request too close to either end of the
   range is rounded to running that whole block at the nearer single stage instead, so the
   heater is never asked to switch for a sliver of time.
2. Any share of the upper stage beyond what fit in `min_seconds` increments carries over as
   `rest` into the next block, so the *average* percent over time still matches what was
   requested, even though each individual block only ever runs two stages.
3. If the percent moves but stays within the current pair's range, the plan is simply
   reshaped (`stage()`'s `elif` branch) rather than restarted, so a changing learned advice
   doesn't reset the block every tick.
4. A new block only starts (`replan`) when the current one has run its full 30 minutes, or the
   requested percent has moved outside the current pair's range entirely.

`LearningControl._run_learning()` (in `learning.py`) is what calls `Executor.stage()` with the
mixed percent on every tick and returns the resulting stage to `Controller.evaluate()` for actual
commanding. The Optimalisatie panel's description of "20 minutes Medium and 10 minutes Low" in the
README is exactly one `BlockPlan`.
