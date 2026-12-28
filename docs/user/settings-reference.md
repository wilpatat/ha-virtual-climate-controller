# Settings reference

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

All settings are entities of the device (the *Configuration* section) and are explained inline under **Instellingen** on the room's page. The intervention factor, the strategy, Keep learning, House priority, the room power limit and the room sensors are settings of the **room**, kept once for all its devices: change them on the room's page (Room settings) or with the action `virtual_climate_controller.set_room_setting`.

| Setting | Default | Purpose |
|---|---:|---|
| Operating mode | Learning control | See [Using VCC day to day](using-vcc-day-to-day.md#using-vcc-day-to-day) |
| Intervention factor (room) | 0 % | Share of the learned advice in learning control |
| Manual power | Automatic | Temporary fixed stage |
| Manual power and hand control duration | 120 min | When a manual stage returns to Automatic (0 = never) and how long hand control on the Eurom lasts (0 = 120 min) |
| Medium threshold | 2 °C | Band control: Medium from this difference |
| High threshold | 3 °C | Band control: High from this difference |
| Minimum temperature change | 0.5 °C | Hysteresis |
| Stability delay | 60 s | Demand must be stable this long before the stage changes |
| Maximum overshoot | 1 °C | Off when the temperature is this far above target |
| Maximum heater reading | 30 °C | Off at or above this heater reading (all modes except 1:1 passthrough) |
| Command feedback delay | 2 s | Wait before checking that the heater followed a command |
| Physical Setpoint Override Enabled | On | Adopt changes made on the heater itself or in its app |
| Logging level | Basis | Basis / Detail / Debug |
| Learning response to shortfall, slow correction | 30 %/°C, 10 %/°C/h | Tuning of the learned advice (entities disabled by default) |
| Heater lead on Low / Medium / High, lead lag | 0 / 0 / 0 °C (calibrated per heater), 22 min | Heater model for the room estimate (entities disabled by default) |

