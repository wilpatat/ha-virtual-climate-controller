[← Developer documentation index](README.md)

# Configuration and settings

Every setting below is a `number`, `select` or `switch` entity defined in `number.py`,
`select.py` or `switch.py`, in the device's *Configuration* section. The description column is
each entity's own `description` attribute (shown inline on the Instellingen panel), taken directly
from the code so it can't drift from what the panel actually says. Defaults and ranges come from
`number.py`'s `SPECS` and `const.py`'s `DEFAULTS`.

| Setting | Key | Default | Range | What it does |
|---|---|---:|---|---|
| Medium threshold | `medium` | 2 °C | 0.5–10 °C | Temperature difference at which medium heating power becomes eligible. Hysteresis and stability delay also apply. |
| High threshold | `high` | 3 °C | 1–15 °C | Temperature difference at which high power becomes eligible. Must exceed the medium threshold. |
| Minimum temperature change | `hysteresis` | 0.5 °C | 0–2 °C | Dead band to prevent frequent power switching near a threshold. |
| Stability delay | `delay` | 60 s | 0–600 s | Time a new power demand must remain stable before a normal power change. Off is immediate. |
| Maximum overshoot | `max_overshoot` | 1 °C | 0–5 °C | Additional software off threshold above the virtual target. Not independent hardware protection. |
| Command feedback delay | `feedback_delay` | 2 s | 0.5–10 s | Time to group physical changes and verify the Home Assistant-reported command feedback. Does not delay a safety off. |
| Manual power and hand control duration | `manual_expiry` | 120 min | 0–1440 min | How long a manual power stage and hand control on the heater last before VCC regulates again. 0 keeps a manual stage until changed; hand control then lasts 120 minutes. |
| Maximum heater reading | `heater_limit` | 30 °C | 20–40 °C | Hard limit on the heater's own reading (it runs ahead of the room while heating). At or above it the heater goes off, in every mode except 1:1 passthrough. |
| Learning response to shortfall | `kp` | 30 %/°C | 5–100 %/°C | Learning control: extra percent of power per °C the room is below target. |
| Learning slow correction | `ki` | 10 %/°C/h | 0–50 %/°C/h | Learning control: how fast the slow correction builds up (limited to ±20 %). |
| Heater lead on Low / Medium / High | `lead_low`/`lead_medium`/`lead_high` | 0 °C each | 0–10/10/15 °C | How far the heater's own reading runs ahead of the room after a while on that stage. Without a room sensor this stays 0: only a room sensor or calibration tells you whether, and how much, the heater reads too warm. |
| Heater lead lag | `lag_minutes` | 22 min | 5–60 min | How quickly the heater lead builds up or fades after a stage change (time constant). |
| Power on Low / Medium | `power_low`/`power_medium` | 40 % / 60 % | 5–95 % / 10–99 % | Power of that stage as a percent of High. Used by learning control and the block planner. Changing it changes what the learned loss number means — reset the learned data after a big change. |
| Maximum reads too warm | `lead_cap` | 1 °C | 0–3 °C | Without a room sensor, the heater's own reading is the truth: the "reads too warm" correction counts for at most this much. Raise it only when a reference thermometer shows the heater reads much too warm. |
| Safety net: fade out reads too warm after | `lead_fade_after` | 90 min | 0–480 min | When heating has relied on the "reads too warm" correction this long, the correction fades out over 30 minutes and the bare reading decides; it returns after 30 minutes off. 0 switches the net off. |

`kp`, `ki` and the lead/power/lag entities are **disabled by default** (see the README's
[Settings reference](../user/settings-reference.md#settings-reference)); they exist for tuning the learning
and lead model, not for day-to-day use.

## Select and switch entities

| Entity | File | Options / behaviour |
|---|---|---|
| Operating mode | `select.py` (`OperatingMode`) | 1:1 passthrough / Band control / Eurom Eco / Learning control — see [modes.md](modes.md) |
| Manual power | `select.py` (`ManualPower`) | Automatic / Low / Medium / High — also the thermostat's fan mode |
| Logging level | `select.py` (`LoggingLevel`) | Basis / Detail / Debug — what the Regelpad panel's decision log records |
| Physical Setpoint Override Enabled | `switch.py` (`PhysicalOverride`) | Whether a change made on the heater itself or in its app is adopted as hand control (see [modes.md](modes.md#hand-control)) |

## Room settings

One value per room, kept once by the room in the backend (`room_settings.py`, `room.py`; a device
without an area is a room of one, kept in its own store), not a per-device entity. Changed on the
room's page (Instellingen > Ruimte-instellingen, `panel_settings.py:ws_set_room_setting`) or with
the action `virtual_climate_controller.set_room_setting` (`room_service.py`).

| Setting | Key | Default | What it does |
|---|---|---:|---|
| Way of working | `strategy` | Learning control | Learning or band control, for every device of the room set to "VCC controls" (its operating mode). |
| Keep learning | `keep_learning` | On | Keeps the room's `Learner`/`LeadLearner` observing; off freezes what was learned. |
| Intervention factor | `intervention` | 0 % (0–100 %) | How much the learned advice counts. At 0 % VCC only watches and learns; band control alone switches the heater. |
| House priority | `house_priority` | 0 | Order in which rooms step down under the house power limit (set on the House page, under Elektrische verwarming). |
| Room power limit | `room_max_power_watts` | 0 W (no limit) | What the room's own group or fuse may draw. |
| Room sensors | `room_sensors` | none | The room's one sensor list, with include/weight/correction per sensor. |
| Maximum setpoint boost | `anticipation_max` | 2 °C (0–5) | Valves and CV thermostats: how far the physical setpoint may run above the target. |
| Power on High | `power_high_watts` | 0 W (0–5000) | The heater's draw on High; without it the heater does not count for the house and room limit. |
| Room priority | `room_priority` | 0 (0–9) | Order between the devices of one room; a lower number delivers first. |

## Room sensors and outdoor sources

The room sensors are a room setting (above), edited from **Configure**, the Sensoren panel or the
room settings; the outdoor source is the house's (House > Settings). Neither is a
`number`/`select` entity — a sensor list and the
per-sensor include/weight/correction can't be represented as a single HA entity. See the README's
[Room and outdoor temperature](../user/learning-control.md#room-and-outdoor-temperature) section for what
each one does; `core/measure.py:group_average()` (see [measuring.md](measuring.md)) is what turns
the room sensor list into a single weighted value.
