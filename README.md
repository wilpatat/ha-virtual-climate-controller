# Virtual Climate Controller for Home Assistant

[![Release](https://img.shields.io/github/v/release/wilpatat/ha-virtual-climate-controller)](https://github.com/wilpatat/ha-virtual-climate-controller/releases/latest)
[![Pre-release](https://img.shields.io/github/v/release/wilpatat/ha-virtual-climate-controller?include_prereleases&label=beta)](https://github.com/wilpatat/ha-virtual-climate-controller/releases)
[![Tests](https://github.com/wilpatat/ha-virtual-climate-controller/actions/workflows/tests.yml/badge.svg)](https://github.com/wilpatat/ha-virtual-climate-controller/actions/workflows/tests.yml)

> **Still in test.** The main functions have been tested reasonably well on real hardware; development continues and behaviour can still change. See [what has been tested](docs/TESTING.md#hardware-status-for-081).
>
> **Experimental.** Not a safety device and not meant for unattended heating. Keep the heater's own thermal protection, and test under supervision.

Virtual Climate Controller (VCC) puts a plain, well-behaved thermostat in front of a heater that is awkward to control directly. Schedulers and dashboards talk to the virtual thermostat; VCC decides how the real heater is switched, learns how much power your room actually needs, and gives you a sidebar page that shows every step of that decision.

It was built for, and has only been tested with, a **Eurom** heater in Home Assistant. That heater has no reliable setpoint control (a setpoint switches it to its own Auto mode), reports its temperature in whole degrees from a sensor in the warm air stream, and has three power stages. VCC turns that into a normal room thermostat.

![The VCC overview tab: the room picture, the key numbers and the control panel (local test data)](docs/images/panel-overview.png)

*Screenshots in this README come from the project's local test Home Assistant (see [docs/LOCAL_HA.md](docs/LOCAL_HA.md)) with a mock heater and made-up numbers — not a real home.*

## Contents

- [What you get](#what-you-get)
- [Installing with HACS](#installing-with-hacs)
- [First setup](#first-setup)
- [Using VCC day to day](#using-vcc-day-to-day)
- [The VCC sidebar panel](#the-vcc-sidebar-panel)
- [Learning control](#learning-control)
- [A dashboard from standard cards](#a-dashboard-from-standard-cards)
- [Using it with Smart Heating Control](#using-it-with-smart-heating-control)
- [Settings reference](#settings-reference)
- [Export and restore](#export-and-restore)
- [Upgrading from `eurom_virtual_climate`](#upgrading-from-eurom_virtual_climate)
- [Diagnostic entities](#diagnostic-entities)
- [Device compatibility and safety](#device-compatibility-and-safety)
- [Troubleshooting](#troubleshooting)
- [Known issues, feedback and development](#known-issues-feedback-and-development)

## What you get

Per heater, one device **Virtual Climate Controller** with:

- **A virtual thermostat** (`climate`) with the controls of a normal thermostat card: modes **Off** and **Auto**, fan buttons **Auto, Low, Medium, High** as the manual stage, a target temperature, the room temperature to a tenth of a degree, and `hvac_action` (Heating / Idle / Off). There is deliberately no Heat mode: see [Using it with Smart Heating Control](#using-it-with-smart-heating-control).
- **Operating mode** and **Manual power** selects that decide *how* the heater reaches the target.
- **Learning control**: learns how much power your room needs per heater and can gradually take over from simple band control.
- **Room sensor group and outdoor temperature**: the thermostat shows the real room temperature instead of the heater's own, too-warm reading.
- **A sidebar panel "VCC"** with an overview, the full calculation path of every decision, a learning/optimization view, the sensors, the settings (as a short wizard) and the link with Smart Heating Control.
- **A dashboard builder** that turns those entities into a ready Lovelace dashboard of Home Assistant's own cards, with gauges for the requested and learned power.
- **A few diagnostic sensors** for dashboards and history, and a decision log at Basis, Detail or Debug level.
- **Physical change detection**: a stage, setpoint or Off chosen on the heater itself or in its app is recognised and handled as hand control.

The integration domain is `virtual_climate_controller`. Versions before 0.9.0 used `eurom_virtual_climate`; see [Upgrading from `eurom_virtual_climate`](#upgrading-from-eurom_virtual_climate) if you still run that version.

## Installing with HACS

1. In Home Assistant open **HACS → ⋮ → Custom repositories**.
2. Add `https://github.com/wilpatat/ha-virtual-climate-controller` with type **Integration**.
3. Search for **Virtual Climate Controller**, open it and choose **Download**.
4. Restart Home Assistant.

New versions then appear under **Settings → Updates**, with their release notes. If you installed by hand before, HACS takes over the existing folder; settings and entity IDs are kept.

**Beta versions** (for example `0.9.0b1`) are published as GitHub pre-releases. HACS only offers them when the **Pre-release** switch of this repository is on. That switch is disabled by default: enable it first under the repository's entities in HACS, then turn it on. See [docs/RELEASING.md](docs/RELEASING.md) for how versions are made.

<details>
<summary>Manual installation (without HACS)</summary>

1. Back up your configuration.
2. Copy `custom_components/virtual_climate_controller/` into `/config/custom_components/`.
3. Restart Home Assistant.

**Upgrading:** never delete and re-add the integration to upgrade; just install the new version and restart. Settings are migrated, and an older version can still read them if you roll back.

</details>

## First setup

1. **Settings → Devices & services → Add integration → Virtual Climate Controller**, and pick the physical `climate` entity of the heater.
2. Open **Configure** on the integration to add room temperature sensors and an outdoor source (optional, but needed for learning control; see the Sensoren tab below).
3. Point your scheduler or dashboard at the **virtual** thermostat, not at the heater.
4. For a first test, open the sidebar panel's Instellingen tab and choose Operating mode **Band control** or **1:1 passthrough**, check that the heater responds as expected, and only then switch to **Learning control**.

## Using VCC day to day

| Operating mode | What VCC does with the heater |
|---|---|
| **Learning control** (default) | Mixes band control with the learned power advice, by the **Intervention factor**. At 0 % (the default) it behaves exactly like band control. |
| **Band control** | Chooses Low, Medium or High from the difference between target and room temperature (Medium from 2 °C, High from 3 °C), with hysteresis and a stability delay. Off at the target. |
| **Eurom Eco** | Requests the heater's own Eco preset and leaves the stage to the heater. |
| **1:1 passthrough** | Forwards Off/Auto (as Heat) and the target to the heater. The heater then regulates itself (and may go to its own Auto mode). |

In every mode VCC switches the heater **off** when the temperature is the *Maximum overshoot* above the target, and when the heater's own reading reaches the *Maximum heater reading* (except in 1:1 passthrough), because that reading runs ahead of the room.

**Hand control on the Eurom.** When someone changes the stage or switches the Eurom on or off on the device or in its app, VCC follows the device instead of correcting it: the thermostat shows the change and VCC sends no commands for the *Manual power and hand control duration* (120 minutes by default), except the safety Offs. Any change on the virtual thermostat (a mode, a target, a fan button, or Smart Heating Control) ends hand control at once; choosing **Auto** hands everything back to VCC. A setpoint changed on the Eurom moves the virtual target and also ends hand control.

**Manual power** is Automatic by default and is also the thermostat's fan mode, so a normal thermostat card shows it as fan buttons. Choosing Low, Medium or High fixes the stage until the hand control duration runs out (0 = never); then it returns to Automatic.

**Why no setpoint is sent:** on the tested Eurom, `climate.set_temperature` moves the heater into its own Auto mode. In Learning control, Band control and Eurom Eco, VCC therefore never writes the heater's setpoint; it switches stages, the Eco preset and Off. As a result the heater's own setpoint is **not** a fallback cutoff — see [Device compatibility and safety](#device-compatibility-and-safety).

## The VCC sidebar panel

After installation a **VCC** entry appears in the sidebar. It follows your Home Assistant language: Dutch for Dutch, English otherwise. Every user can view it; only administrators can change settings there. With more than one heater, pick a room at the top, or see them all side by side; each heater is an inline fold with its own control panel (mode, target, manual power) and a *Clear learned data* action.

| Tab | What you see |
|---|---|
| **Overzicht** (Overview) | The room picture, the key numbers (room, target, stage, outside) and a 24-hour chart. Admins can slide the intervention factor here. |
| **Regelpad** (Control path) | The live calculation path (what VCC measured, decided, mixed, executed and the effect), the *Expected and done* chart comparing the forecast with the real room temperature, and the last 7 days of decisions with filters by category — each one expandable to the exact state behind it. Decisions can be exported as JSON for a bug report. |
| **Optimalisatie** (Optimization) | Learning status, the heater reading next to the room estimate, the forecast error, heat needed per outdoor temperature, and the heater model (power and lead per stage). Admins can reset the learned values. |
| **Sensoren** (Sensors) | The room sensor group with value, correction and weight, and the outdoor sources (weather entity and/or sensor). Changes save at once, the same options as Configure. |
| **Instellingen** (Settings) | A short wizard — *Choosing the stage*, *Correcting*, *Safety*, *Your own control* — that explains each setting where you change it, plus a flat list of everything and the per-heater power/lead/calibration numbers. Export and restore live here too. |
| **SHC-koppeling** (SHC link) | Read only: which integration (such as Smart Heating Control) controls the virtual thermostat, its recent target/mode changes and commands, and any warning when it sends something the thermostat does not support. |

![Settings as a short wizard, with the per-heater power and calibration numbers below it](docs/images/panel-settings.png)

![Control path: the calculation layers and the decision log](docs/images/panel-control-path.png)

The charts have a period picker (last hour, 4, 6, 12, 24 hours or a custom period). Drag across a chart to zoom in, and hover or tap for the values and the decision of that moment.

The panel is responsive and works the same on a phone:

<img src="docs/images/panel-mobile.png" alt="The VCC overview tab on a phone" width="360">

## Learning control

Learning control watches calm 30-minute periods while the heater runs and learns how much power the room needs per °C of difference between room and outdoor, separately for each 2 °C band of outdoor temperature. Older data fades with a 7-day half-life. Periods with another heat source (for example central heating) or without room or outdoor values are skipped.

Its advice is that base power, plus a correction for the remaining shortfall and a slow integrator. The **Intervention factor** (0–100 %) sets how much of the advice is used: 0 % is band control only, 100 % is the learned advice only. Start at 0 %, watch the Optimalisatie tab, and raise the factor step by step once the advice looks sensible.

The requested percentage is carried out in 30-minute blocks between two adjacent stages (for example 20 minutes Medium and 10 minutes Low), at least 5 minutes per stage. The remainder carries over to the next block.

![Optimization tab: learning status, the heater reading next to the room estimate, and the heater model](docs/images/panel-optimization.png)

The learned values survive restarts. **Reset learned values** (on the Optimalisatie tab) discards them.

### Room and outdoor temperature

Open the Sensoren tab, or **Settings → Devices & services → Virtual Climate Controller → Configure**:

- **Room temperature sensors**: one or more sensors; per sensor *include*, *weight* and *correction* (°C). The room temperature is their weighted average. Sensors without a value drop out.
- Without room sensors, the heater's own reading is the truth, minus a small correction because its sensor reads too warm while it heats (*Maximum reads too warm*, default 1 °C). A safety net fades even that maximum correction out when heating keeps relying on it.
- **Calibrate** without a permanent sensor: link a room sensor for a while and let each stage run for about an hour; VCC measures how much that stage really reads too warm and keeps the result after you remove the sensor (Instellingen → *This heater*, Reset calibration).
- **Weather entity** and **Outdoor temperature sensor**: the weather entity is used first; the last good value is kept for at most 3 hours.

![Sensors tab: room sensor group with weight and status, and the outdoor sources](docs/images/panel-sensors.png)

## A dashboard from standard cards

VCC ships no dashboard card of its own, so updates to Home Assistant's frontend never break it. It gives the entities, a house picture per situation and a ready dashboard made of Home Assistant's own cards — the same cards Smart Heating Control uses.

Run the action **Virtual Climate Controller: Make dashboard** (`virtual_climate_controller.generate_dashboard`) in *Developer tools → Actions*, copy the `yaml` from the response, and paste it in a new dashboard under *Edit dashboard → ⋮ → Raw configuration editor*. You get a **House** view with the whole house (heaters on, average and coldest room, a table of all rooms, a 24-hour chart) and a view per room with the house picture, the thermostat, the readings, the reason in plain words, requested/learned power as gauges, and a short history. With `style: mushroom` it uses [Mushroom](https://github.com/piitaya/lovelace-mushroom) cards instead (install Mushroom from HACS first).

![House view: all heaters, the coldest room and the 24-hour history](docs/images/dashboard-huis.png)

![One room: the house picture, the thermostat and why it is heating](docs/images/dashboard-ruimte.png)

Details, the minimum versions and what VCC checks: [docs/dashboard.md](docs/dashboard.md).

## A dashboard from standard cards

VCC ships no dashboard card of its own. It gives the entities, a house picture per situation and a ready dashboard made of Home Assistant's own cards, the same cards Smart Heating Control uses. Home Assistant keeps those cards working across updates.

Run the action **Virtual Climate Controller: Make dashboard** (`virtual_climate_controller.generate_dashboard`) in *Developer tools → Actions*, copy the `yaml` from the response, and paste it in a new dashboard under *Edit dashboard → ⋮ → Raw configuration editor*. You get a **Huis** view with the whole house (heaters on, average and coldest room, a table of all rooms, a 24-hour chart) and a view per heater with the house picture, the thermostat, the readings and the reason in plain words. With `style: mushroom` it uses Mushroom cards instead (install Mushroom from HACS first).

![Dashboard from standard cards: one room](docs/images/dashboard-ruimte.png)

Details, the minimum versions and what VCC checks: [docs/dashboard.md](docs/dashboard.md).

## Using it with Smart Heating Control

VCC is designed to sit behind Smart Heating Control or any other scheduler:

- Select the **virtual** thermostat in the scheduler.
- Use the scheduler's **temperature** command mode: it only needs to send the mode and a target. The thermostat offers Off and Auto, so Smart Heating Control switches it on with Auto. Presets are not offered; fan modes are the manual stage.
- VCC never changes its own target or mode, except to follow a change made on the Eurom itself (see *Hand control on the Eurom*), which a scheduler then sees as a manual change on the device, as it should.
- `hvac_action` reports Heating only while the heater is running a stage, so a scheduler that reads it sees real demand.

The **SHC-koppeling** tab shows what the scheduler sends, and the last 50 commands it made.

![SHC link: the target, warnings and recent commands from the scheduler](docs/images/panel-shc.png)

## Settings reference

All settings are entities of the device (the *Configuration* section) and are explained inline on the Instellingen tab.

| Setting | Default | Purpose |
|---|---:|---|
| Operating mode | Learning control | See [Using VCC day to day](#using-vcc-day-to-day) |
| Intervention factor | 0 % | Share of the learned advice in learning control |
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
| Heater lead on Low / Medium / High, lead lag | 2.3 / 3.5 / 5.9 °C, 22 min | Heater model for the room estimate (entities disabled by default) |

## Export and restore

An admin can export one heater's settings, room/outdoor sources and learned data as a single backup from the Instellingen tab, and restore it on the same or a re-added heater. Restoring validates the backup first (version, domain, and every value) and refuses it, unchanged, if anything fails that check; a valid restore reloads the heater. A backup made under the old `eurom_virtual_climate` domain is still accepted, which is what the domain rename below relies on. The Instellingen tab's *Export* section also offers *Export control path* (the same diagnostic export used for bug reports) to everyone, not just admins.

## Upgrading from `eurom_virtual_climate`

Versions up to and including 0.8.1 used the domain `eurom_virtual_climate`. From 0.9.0 the domain is `virtual_climate_controller`; Home Assistant cannot rename a config entry's domain in place, so each heater needs a fresh config entry, and its entity IDs change. To upgrade:

1. On the old version, export every heater's settings and learned data (Instellingen tab, *Export*) and save the files somewhere safe.
2. Update the integration (HACS or manual copy) to this version and restart Home Assistant.
3. Remove each old `eurom_virtual_climate` heater under **Settings → Devices & services** (the integration itself may already be gone if you installed over the old folder).
4. Add the integration again for each heater (**Settings → Devices & services → Add integration → Virtual Climate Controller**) with the same heater entity and sensors.
5. On the new heater's Instellingen tab, *Restore*, upload the matching export from step 1.

Because each entity gets a new unique ID, Home Assistant may give it a new entity ID too (for example with a `_2` suffix) if the old one still exists when the new one is created. Check every entity ID after step 4 and update any automation, dashboard or script that refers to the old ones.

## Diagnostic entities

The VCC sidebar panel shows every detail of a decision. The device keeps only a few sensors, in its *Diagnostic* section, for dashboards, history graphs and automations:

| Sensor | Enabled | Notes |
|---|---|---|
| Room temperature | yes | Attributes: the source and, with a sensor group, which sensors were used or skipped. |
| Outdoor temperature | yes | Attributes: the source and its age. |
| Control status | yes | Attributes: the last decision reason, the last action, the command feedback and the last change source. |
| Requested power percent | yes | Attributes: every step of the calculation (the forecasts are not stored in the recorder). |
| Situation | yes | Not diagnostic. What the heater does in one word (Heating, At target, Too warm, …), with the reason in plain words in the attribute `explanation`, in your Home Assistant language. Used by the dashboard. |
| Heater lead | yes (new installs) | How much too warm the Eurom reads. Shown on the dashboard; existing installs keep their setting. |
| Band advice, Learned advice | no | Enable them under the device's entities if you want their history. |

The physical thermostat is not reachable from the standard climate dialog. To open it from a dashboard, add a button:

```yaml
type: button
name: Open heater
icon: mdi:open-in-new
entity: climate.your_heater
tap_action:
  action: more-info
```

The integration's icon and logo are in `custom_components/virtual_climate_controller/brand/`; Home Assistant 2026.3 and later shows them.

## Device compatibility and safety

VCC is written as a generic wrapper, but power control assumes a heater entity that reports a temperature and offers `fan_mode` values `low`, `medium` and `high`; Eurom Eco assumes a preset `eco`. Heater firmware may change its mode as a side effect of a stage or preset command. Only the developer's Eurom has been tested; other heaters need their own careful test.

This is experimental software, **not a safety device**. If Home Assistant, the network, the heater's integration or its cloud fails, VCC may be unable to switch the heater off, and the heater's own setpoint is not a fallback (see [Using VCC day to day](#using-vcc-day-to-day)). Keep the heater's built-in thermal protection, do not run it unattended while testing, and never rely on this integration as the only temperature cutoff.

## Troubleshooting

- **Start with the sidebar panel, not the logs.** The Regelpad tab shows what VCC measured, decided and sent for the last 7 days, with the reason for each step; the *Export control path* button on Instellingen turns that into a JSON file for a bug report.
- **The heater does not react.** Check Regelpad → *Hand control* and *SHC* filters first: a recent manual change on the device, or a scheduler command, can be holding the stage. The SHC-koppeling tab shows what the last controlling integration actually sent.
- **The room temperature looks wrong.** Check the Sensoren tab: a sensor shown as not *used* has dropped out (unavailable, or claimed by another VCC heater). Without a room sensor, see *Maximum reads too warm* and *Calibrate* under [Room and outdoor temperature](#room-and-outdoor-temperature).
- **Learning control looks like it is doing nothing.** At 0 % intervention factor it behaves exactly like band control by design; raise it gradually once the Optimalisatie tab's advice looks sensible.
- **A dashboard action fails or looks outdated.** Re-run **Virtual Climate Controller: Make dashboard** after adding a heater or moving one between areas; see [docs/dashboard.md](docs/dashboard.md) for the Home Assistant and Mushroom versions it needs.
- Still stuck? See [Known issues, feedback and development](#known-issues-feedback-and-development) below.

## Known issues, feedback and development

- [KNOWN_ISSUES.md](KNOWN_ISSUES.md): current limitations and what has not been tested on hardware.
- [CHANGELOG.md](CHANGELOG.md): what changed in each version; also shown as release notes in Home Assistant.
- [Report a problem](https://github.com/wilpatat/ha-virtual-climate-controller/issues/new?template=bug_report.md): include the version, Operating mode, and a Regelpad export or Detail logs. Never post tokens, IP addresses, hostnames or personal identifiers.
- [docs/TESTING.md](docs/TESTING.md): the automated tests, the hardware checklist and which hardware tests have passed.
- [docs/ROADMAP.md](docs/ROADMAP.md): phases that are agreed but not started yet.
- [docs/RELEASING.md](docs/RELEASING.md): branches, beta versions and releases.

## License

MIT. See [LICENSE](LICENSE).
