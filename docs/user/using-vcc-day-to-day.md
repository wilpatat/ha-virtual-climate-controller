# Using VCC day to day

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

| Operating mode | What VCC does with the heater |
|---|---|
| **Learning control** (default) | Mixes band control with the learned power advice, by the **Intervention factor**. At 0 % (the default) it behaves exactly like band control. |
| **Band control** | Chooses Low, Medium or High from the difference between target and room temperature (Medium from 2 °C, High from 3 °C), with hysteresis and a stability delay. Off at the target. |
| **Eurom Eco** | Requests the heater's own Eco preset and leaves the stage to the heater. |
| **1:1 passthrough** | Forwards Off/Auto (as Heat) and the target to the heater. The heater then regulates itself (and may go to its own Auto mode). A valve or thermostat gets Off/Heat and the target; a target set on any valve of a zone is taken over, Off and Heat are followed from the first valve that answers. |

In every mode VCC switches the heater **off** when the temperature is the *Maximum overshoot* above the target, and when the heater's own reading reaches the *Maximum heater reading* (except in 1:1 passthrough), because that reading runs ahead of the room.

An electric heater with stages is also stopped when its own reading does not change during an hour and a half on Medium or High after a cold start (at least 30 minutes off), or three hours in any run (not in 1:1 passthrough).

**Hand control on the Eurom.** When someone changes the stage or switches the Eurom on or off on the device or in its app, VCC follows the device instead of correcting it: the thermostat shows the change and VCC sends no commands for the *Manual power and hand control duration* (120 minutes by default), except the safety Offs. Any change on the virtual thermostat (a mode, a target, a fan button, or Smart Heating Control) ends hand control at once; choosing **Auto** hands everything back to VCC. A setpoint changed on the Eurom moves the virtual target and also ends hand control.

**Manual power** is Automatic by default. For a heater with stages it is also the thermostat's fan mode, so a normal thermostat card shows it as fan buttons; Off, Low, Medium or High fixes the stage. A radiator valve or thermostat has only Automatic and Off (under **Bediening** on the room's page, or the *Manual power* select); Off is not offered in 1:1 passthrough. A manual choice lasts for the hand control duration (0 = never ends); then it returns to Automatic.

**Why no setpoint is sent:** on the tested Eurom, `climate.set_temperature` moves the heater into its own Auto mode. In Learning control, Band control and Eurom Eco, VCC therefore never writes the heater's setpoint; it switches stages, the Eco preset and Off. As a result the heater's own setpoint is **not** a fallback cutoff — see [Device compatibility and safety](device-compatibility-and-safety.md#device-compatibility-and-safety).

