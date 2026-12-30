# Learning control

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

Learning control watches calm 30-minute periods while the heater runs and learns how much power the room needs per °C of difference between room and outdoor, separately for each 2 °C band of outdoor temperature. The room learns, not the device: all devices in a room share the learned values. In a room with an electric heater with stages, VCC measures one heater at a time. Periods in which another device in that room also heats (a second heater, a radiator valve or a thermostat) are skipped. Periods when the room is more than 1 °C above its target (for example a frost target with the heater off) are not learned, so a low target does not teach the room that it needs no heat. Older data fades with a 7-day half-life. Periods with another heat source (for example central heating) or without room or outdoor values are skipped.

Its advice is that base power, plus a correction for the remaining shortfall and a slow integrator. The **Intervention factor** (0–100 %) sets how much of the advice is used:

| Intervention factor | What VCC does |
|---:|---|
| 0 % | Band control only. VCC watches and learns. |
| 25 % | Three quarters band, one quarter learned advice. When band control says off, the heater goes off. |
| 50 % | Half and half. When band control says off, the learned share carries on until just above the target. |
| 75 % | One quarter band, three quarters learned advice; otherwise as at 50 %. |
| 100 % | Learned advice only. |

The same table is shown next to the setting in the panel. Start at 0 %, watch **Optimalisatie** on the room's page, and raise the factor step by step once the advice looks sensible.

The requested percentage is carried out in 30-minute blocks between two adjacent stages (for example 20 minutes Medium and 10 minutes Low), at least 5 minutes per stage. The remainder carries over to the next block.

The learned values survive restarts. **Geleerde waarden wissen** (*Clear learned values*, under Optimalisatie on the room's page) discards them.

### Room and outdoor temperature

Open **Sensoren** on the room's page, or **Settings → Devices & services → Virtual Climate Controller → Configure**:

- **Room temperature sensors**: one or more sensors. Add or remove them under **Sensoren** on the room's page; *include*, *weight* and *correction* (°C) per sensor are set under **Settings → Devices & services → Virtual Climate Controller → Configure**. The room temperature is their weighted average. Sensors without a value drop out. So do impossible values (outside -30 to 45 °C). A sensor that stops moving is left out too, see [Troubleshooting](troubleshooting.md).
- Without room sensors, the heater's own reading is the truth, minus a small correction because its sensor reads too warm while it heats (*Maximum reads too warm*, default 1 °C). A safety net fades even that maximum correction out when heating keeps relying on it.
- **Calibrate** without a permanent sensor: link a room sensor for a while and let each stage run for about an hour; VCC measures how much that stage really reads too warm and keeps the result after you remove the sensor (to discard it: **Optimalisatie → Per apparaat → Kalibratie wissen** on the room's page). The learned value is at most 6 °C on Low, 8 °C on Medium and 10 °C on High.
- **Weather entity** and **Outdoor temperature sensor**: the weather entity is used first; the last good value is kept for at most 3 hours.

