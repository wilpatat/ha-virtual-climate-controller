# Known issues and limitations

Current version: 0.11.0b4 (beta). Partly checked against the code on 29 December 2026. Which hardware tests have passed is listed in [docs/TESTING.md](docs/TESTING.md#hardware-status-for-081).

This file lists what is known to be limited or unverified **in the current version**. Fixed problems are described in the [changelog](CHANGELOG.md), not here. Open work that someone can pick up (a bug to reproduce, a hardware test to run) belongs in [GitHub issues](https://github.com/wilpatat/ha-virtual-climate-controller/issues).

**Status terms:** *Design limitation* is a deliberate choice that will not change soon. *Open* is a known gap that may be addressed later. *Unverified* means the code exists and passes automated tests, but has not been checked on real hardware.

## Design limitations

| ID | Limitation | What to do |
|---|---|---|
| KI-07 | In Learning control, Band control and Eurom Eco VCC never writes the physical setpoint (see KI-06). The Eurom's own thermostat is therefore **not** a fallback cutoff when Home Assistant stops. | Keep the heater's built-in thermal protection and do not run unattended during testing. |
| KI-06 | On the tested Eurom, `climate.set_temperature` moves the device to its firmware Auto mode. Fan and preset commands can also change the HVAC mode as a side effect. | This is why VCC controls power with fan stages. In 1:1 passthrough the setpoint is forwarded and this side effect applies. |
| KI-08 | Band control assumes `fan_mode` values `low`, `medium` and `high`; Eurom Eco assumes a preset `eco`. Only the Eurom setup of the developer has been tested. | Check the supported attributes and the real behavior before using another device. |
| KI-10 | `hvac_action` is derived from the reported fan stage (the Eurom has no `hvac_action` of its own). It says the heater was asked to heat, not that it produced heat. | Compare with measured power if you have a power plug. |
| KI-11 | The linked physical thermostat cannot be opened from the standard climate dialog. | Use the dashboard button in the README. |
| KI-13 | Without a room sensor the Eurom's own reading is the room temperature, with at most a small *reads too warm* correction (default 1 °C, since 0.8.1). The Eurom reports whole degrees, so about one degree of swing around the target remains. A Eurom that really reads much more than 1 °C too warm then heats too little (in the simulator about 1.5 °C short at 3.5 °C). | Place a second room sensor at sitting height, away from the heater, or calibrate with a temporary sensor (see *Calibrate* in the README). Learning control needs a real room temperature anyway. |
| KI-22 | The house power limit counts each heater's draw from its *Watts on High* and the share of High per stage (the rating plate), not from a measurement per heater. Two heaters with the same *House priority* that start in the same second can both step up for a moment before the first one steps down (seen only in the simulator, under a second). | Set the watts with some margin, give heaters different House priorities, and keep the fuses: the limit is a convenience, not a protection. |
| KI-14 | The forecast in *Verwacht en gedaan* uses a rough room model (one time constant of 10 hours). It shows direction, not an exact prediction. | Judge it by the average forecast error on the room's Regelpad. |
| KI-29 | The house power limit does not step down a heater you operate by hand or a device in 1:1 passthrough; the other heaters get what is left. Without a P1 meter a running heater that cannot be reached is not counted. | Keep the fuses and set the maximum with some margin; connect a P1 meter. |

## Open or unverified

| ID | Status | Limitation |
|---|---|---|
| KI-01 | Partly verified | A setpoint changed on the Eurom is adopted, during hand control (H21) and outside it (H09), both passed on 0.8.0b8. Only turning the dial slowly to the room temperature, changed in 0.8.0b9, still needs a hardware check. |
| KI-09 | Open | A setpoint change and a fan change within one grouping window are treated as one manual change with a side effect. Two intentional actions made quickly after each other may not both be adopted. |
| KI-04 | Unverified | Startup waits until Home Assistant has started and the Eurom is available. A full restart with a late Eurom, and a reload of only the integration, have not been checked step by step on hardware. |
| KI-05 | Open | A successful OFF service call does not prove the heater switched off. VCC retries OFF every 10 seconds until the Eurom reports it; a cloud delay can make this take several attempts. |
| KI-12 | Unverified | Changing several settings at once while a manual change is being grouped has not been exercised on hardware. |
| KI-15 | Unverified | Learning control above 0 % intervention has only run in the simulator. How quickly it learns a real room, and how it copes with sun, open doors or other heat sources, is not yet known. |
| KI-16 | Design limitation | The Regelpad keeps decisions, forecasts and Smart Heating Control commands for 7 days (at most 4000 decisions), saved every 5 minutes. A crash can lose the last few minutes. Older history is only in Home Assistant's own history. |
| KI-17 | Unverified | The VCC page's control panel (new in 0.8.0) and saving sensors from the room's Sensoren panel passed automated tests and a browser check with simulated data, not yet a check in a real Home Assistant (H23, H24). |
| KI-18 | Unverified | New in 0.8.1 and only in automated tests and the simulator: the *reads too warm* maximum and safety net (H25, H26), the room sensor watch with Repairs issues (H27), one sensor per room (H28), calibration with a temporary sensor (H29) and the dashboard from standard cards (H30). |
| KI-20 | Unverified | Central heating (a setpoint thermostat, a zone of radiator valves, the OpenTherm Gateway and SAT panels, hot water today, the gas split) has only run in automated tests and the local test Home Assistant with mock devices. |
| KI-21 | Unverified | The house power limit with a P1 meter has only run in automated tests and the local test Home Assistant with a mock meter. A real meter's update interval and delay are not known yet; VCC assumes it catches up within a minute after a step down and treats a reading older than 2 minutes as missing. |
| KI-24 | Open | In the simulator learning control approaches the last half degree slowly: in one room of a two-room test house it was at 19.8 °C after 12 hours from 15 °C (target 20 °C, 3 °C outside). Band control does not have this. |
| KI-25 | Unverified | The setup wizard (add, change, remove), adding and removing room sensors in the panel, and the system backup have been checked in the local test Home Assistant, not yet in a real installation with several houses' worth of devices. |
| KI-26 | Unverified | The move of the room settings to the room (0.10.0b2 to b3 or b4; b3 could also empty the house settings on that first start, fixed in b4 by #139: the room takes its first device's values, one notice per room where another device differed, the device copies and the per-device entities removed) has run in automated tests and on copies of the local test Home Assistant (with b4 from b2 storage: house unchanged, 9 room stores), not yet in a real installation. |
| KI-19 | Mostly resolved (one evening) | On 2026-12-08, 21:39-22:53, a reference sensor in the room rose to about 1 °C above the Eurom's own reading while it heated; held right next to the Eurom's own sensor afterward, the two agreed within about 0.3 °C (five samples). So the Eurom's sensor itself reads about right for where it sits; the rest of the room gets warmer than the air right at the heater. That is the reverse of the old fitted model (2.3 / 3.5 / 5.9 °C), confirms the *reads too warm* maximum of 1 °C as a sound default, and argues for a second sensor away from the heater (at sitting height) rather than for a higher maximum. One evening and few samples: not yet a hardware test (H13, H29), since the sensor was deliberately not linked into VCC and the 0.8.1 code was not yet installed on this instance. |
| KI-27 | Unverified | The power test, including putting the devices back after a restart during a measurement, has only run in the local test Home Assistant with mock heaters and a mock P1 meter. |
| KI-28 | Open | How much wind lowers the outdoor temperature VCC calculates with (0.15 °C per m/s above 2 m/s) is a design value, not yet tuned with measurements. |
| KI-30 | Open | The sensor guards use chosen thresholds. A healthy room sensor can be left out (coarse steps, an open door, the heater in a cold spot, sun on one sensor of a group). A heater whose own reading hangs on one value while it stays available is not detected; only its own protection acts then. |
| KI-31 | Open | What the power test cannot put back is named in a Home Assistant notification (in English) and is not tried again, so check those heaters yourself. |

## Resolved items from earlier versions

These IDs appeared in older versions of this file. They are kept here only so old references still make sense.

- **KI-02** (physical fan change not adopted by the virtual fan): since 0.7.0 a physical stage change is adopted as Manual power, which is the thermostat's fan mode again since 0.8.0b4.
- **KI-03** (Smart Heating Control saw VCC changes as manual overrides, Auto/Heat confusion): since 0.7.0 VCC never changes its own target or mode except to follow a change made on the Eurom itself. Since 0.8.0b8 the thermostat offers only Off and Auto: Smart Heating Control (v2.7.1, `util.heat_mode`) picks Heat whenever a thermostat offers it and turns Auto back into Heat, so offering Heat made Auto useless. Contract tests cover this.
- **Control stalled after OFF** (never listed, found 2026-12-07): fixed in 0.6.3 and confirmed live the same day.
- **Late OFF feedback adopted as a manual Off stage**: fixed in 0.7.1.

## Reporting problems

Use the [bug report template](.github/ISSUE_TEMPLATE/bug_report.md). Separate **what VCC requested**, **the service call that was sent**, **the state Home Assistant reported** and **what the heater actually did**. Never publish IP addresses, hostnames, tokens, account IDs, context IDs or unredacted screenshots.
