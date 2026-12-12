# Virtual Climate Controller for Home Assistant

[![Release](https://img.shields.io/github/v/release/wilpatat/ha-virtual-climate-controller)](https://github.com/wilpatat/ha-virtual-climate-controller/releases/latest)
[![Pre-release](https://img.shields.io/github/v/release/wilpatat/ha-virtual-climate-controller?include_prereleases&label=beta)](https://github.com/wilpatat/ha-virtual-climate-controller/releases)
[![Tests](https://github.com/wilpatat/ha-virtual-climate-controller/actions/workflows/tests.yml/badge.svg)](https://github.com/wilpatat/ha-virtual-climate-controller/actions/workflows/tests.yml)

> **Still in test.** 0.8.0 is the first release in which the main functions have been tested reasonably well on real hardware; development continues and behaviour can still change. See [what has been tested](docs/TESTING.md#hardware-status-for-081).
>
> **Experimental.** Not a safety device and not meant for unattended heating. Keep the heater's own thermal protection, and test under supervision.

Virtual Climate Controller (VCC) puts a plain, well-behaved thermostat in front of a heater that is awkward to control directly. Schedulers and dashboards talk to the virtual thermostat; VCC decides how the real heater is switched.

It was built for, and has only been tested with, a **Eurom** heater in Home Assistant. That heater has no reliable setpoint control (a setpoint switches it to its own Auto mode), reports its temperature in whole degrees from a sensor in the warm air stream, and has three power stages. VCC turns that into a normal room thermostat.

![The VCC sidebar page: room bar and the picture of the living room (demo data)](docs/images/panel-overzicht.png)

*Screenshots in this README use demo data.*

## Contents

- [What you get](#what-you-get)
- [Installation](#installation)
- [First setup](#first-setup)
- [Operating modes](#operating-modes)
- [Learning control](#learning-control)
- [Room and outdoor temperature](#room-and-outdoor-temperature)
- [The VCC sidebar page](#the-vcc-sidebar-page)
- [A dashboard from standard cards](#a-dashboard-from-standard-cards)
- [Using it with Smart Heating Control](#using-it-with-smart-heating-control)
- [Settings](#settings)
- [Export and restore settings](#export-and-restore-settings)
- [Upgrading from `eurom_virtual_climate`](#upgrading-from-eurom_virtual_climate)
- [Diagnostic entities](#diagnostic-entities)
- [Device compatibility](#device-compatibility)
- [Safety](#safety)
- [Known issues, feedback and development](#known-issues-feedback-and-development)

## What you get

Per heater, one device **Virtual Climate Controller** with:

- **A virtual thermostat** (`climate`) with the controls of a normal thermostat card:
  - modes **Off** and **Auto**. *Auto* means VCC heats to the target by itself. A manual stage is a fan button, or a stage set by hand on the Eurom; choosing Auto again clears it. There is deliberately no Heat: Smart Heating Control always picks Heat when a thermostat offers it (and switches Auto back to Heat), and sends Auto only when Heat is missing. A Heat request from an automation or `turn_on` is taken as Auto. Only you or a scheduler change the mode: a fan button or hand control never does.
  - fan buttons **Auto, Off, Low, Medium, High** = Manual power,
  - a target temperature (steps of 0.5 °C, except in 1:1 passthrough), the room temperature to a tenth of a degree, and `hvac_action` (Heating / Idle / Off).
- **Operating mode** and **Manual power** selects that decide *how* the heater reaches the target (see below).
- **Learning control**: learns how much power your room needs and can gradually take over from simple band control.
- **Room sensor group and outdoor temperature**: the thermostat shows the real room temperature instead of the heater's warm air reading.
- **A sidebar page "VCC"** with an overview, the full calculation path of every decision, what was expected versus what happened, the sensors, the learning state, the settings and the link with Smart Heating Control.
- **A few diagnostic sensors** for dashboards and history, and a decision log at Basis, Detail or Debug level.
- **Physical change detection**: a stage, setpoint or Off chosen on the heater itself or in its app is recognised and handled.

The integration domain is `virtual_climate_controller`. Versions before this change used `eurom_virtual_climate`; see [Upgrading from `eurom_virtual_climate`](#upgrading-from-eurom_virtual_climate) below if you still run that version.

## Installation

### Via HACS (recommended)

1. In Home Assistant open **HACS → ⋮ → Custom repositories**.
2. Add `https://github.com/wilpatat/ha-virtual-climate-controller` with type **Integration**.
3. Search for **Virtual Climate Controller**, open it and choose **Download**.
4. Restart Home Assistant.

New versions then appear under **Settings → Updates**, with their release notes. If you installed by hand before, HACS takes over the existing folder; settings and entity IDs are kept.

**Beta versions** (for example `0.8.0b1`) are published as GitHub pre-releases. HACS only offers them when the **Pre-release** switch of this repository is on. That switch is disabled by default: enable it first under the repository's entities in HACS, then turn it on. See [docs/RELEASING.md](docs/RELEASING.md) for how versions are made.

### Manual

1. Back up your configuration.
2. Copy `custom_components/virtual_climate_controller/` into `/config/custom_components/`.
3. Restart Home Assistant.

**Upgrading:** never delete and re-add the integration to upgrade; just install the new version and restart. Settings are migrated, and an older version can still read them if you roll back.

## First setup

1. **Settings → Devices & services → Add integration → Virtual Climate Controller**, and pick the physical `climate` entity of the heater.
2. Open **Configure** on the integration to add room temperature sensors and an outdoor source (optional, but needed for learning control; see [Room and outdoor temperature](#room-and-outdoor-temperature)).
3. Point your scheduler or dashboard at the **virtual** thermostat, not at the heater.
4. For a first test, choose Operating mode **1:1 passthrough** or **Band control**, check that the heater responds as expected, and only then use **Learning control**.

## Operating modes

| Operating mode | What VCC does with the heater |
|---|---|
| **Learning control** (default) | Mixes band control with the learned power advice, by the **Intervention factor**. At 0 % (the default) it behaves exactly like band control. |
| **Band control** | Chooses Low, Medium or High from the difference between target and room temperature, the same value the thermostat shows (Medium from 2 °C, High from 3 °C), with hysteresis and a stability delay. Off at the target. |
| **Eurom Eco** | Requests the heater's own Eco preset and leaves the stage to the heater. |
| **1:1 passthrough** | Forwards Off/Auto (as Heat) and the target to the heater. The heater then regulates itself (and may go to its Auto mode). |

In every mode VCC switches the heater **off** when the temperature is the *Maximum overshoot* above the target. It also switches off when the heater's own reading reaches the *Maximum heater reading* (except in 1:1 passthrough), because that reading runs ahead of the room.

**Hand control on the Eurom.** When someone changes the stage or switches the Eurom on or off on the device or in its app, VCC follows the device instead of correcting it: the thermostat shows the change (the stage, or Off) and VCC sends no commands for the *Manual power and hand control duration* (120 minutes, the same as Smart Heating Control's default manual change), except the safety Offs. Any change on the virtual thermostat (a mode, a target, a fan button, or Smart Heating Control) ends hand control at once; choosing **Auto** hands everything back to VCC. A setpoint changed on the Eurom moves the virtual target and also ends hand control: VCC waits 10 seconds while the dial settles, then regulates to the new target and overrides the Eurom's own Auto that comes with it. When hand control ends, a stage that was set on the Eurom is dropped; a stage chosen on the card stays.

**Manual power** is Automatic by default. It is also the thermostat's fan mode, so the normal thermostat card shows it as fan buttons (Auto, Off, Low, Medium, High). Choosing Low, Medium, High or Off fixes the stage until the *Manual power and hand control duration* (120 minutes, 0 = never); then it returns to Automatic. A stage changed on the heater itself is adopted as Manual power in the same way. Manual power changes the power, not the temperature cutoff.

**Why no setpoint is sent:** on the tested Eurom, `climate.set_temperature` moves the heater into its own Auto mode. In Learning control, Band control and Eurom Eco VCC therefore never writes the heater's setpoint; it switches stages, the Eco preset and Off. As a result the heater's own setpoint is **not** a fallback cutoff.

## Learning control

Learning control watches calm 30-minute periods while the heater runs and learns how much power the room needs per °C of difference between room and outdoor, separately for each 2 °C band of outdoor temperature. Older data fades with a 7-day half-life. Periods with another heat source (for example central heating) or without room or outdoor values are skipped.

Its advice is that base power, plus a correction for the remaining shortfall and a slow integrator. The **Intervention factor** (0–100 %) sets how much of the advice is used: 0 % is band control only, 100 % is the learned advice only. Start at 0 %, watch the *Learned advice* sensor or the Leren tab, and raise the factor step by step once the advice looks sensible.

The requested percentage is carried out in 30-minute blocks between two adjacent stages (for example 20 minutes Medium and 10 minutes Low), at least 5 minutes per stage. The remainder carries over to the next block.

The learned values survive restarts. **Reset learned values** (button, or the Leren tab) discards them.

## Room and outdoor temperature

Open **Settings → Devices & services → Virtual Climate Controller → Configure**:

- **Room temperature sensors**: one or more sensors; per sensor *include*, *weight* and *correction* (°C). The room temperature is their weighted average. Sensors without a value drop out.
- Without room sensors, the heater's own reading is the truth, minus a small correction because its sensor reads too warm while it heats (*Maximum reads too warm*, default 1 °C). *Heater lead on Low/Medium/High* default to 0 °C: without a sensor or calibration VCC has no way to know whether, or how much, a given heater reads too warm, so it assumes none and trusts the reading. A safety net fades even the maximum correction out when heating keeps relying on it. A sensor that becomes unavailable or is used by another VCC heater raises a warning (Repairs and the page).
- **Calibrate** without a permanent sensor: link a room sensor for a while and let each stage run for about an hour. From 3 samples per stage the measured *reads too warm* is that stage's calibration: it counts in full (up to the measured value plus 0.5 °C), not just the maximum, and it is kept after you remove the sensor. Without a sensor VCC never changes it; *Reset learned data* keeps it, *Reset calibration* on the page (Learning, Heater model) wipes it.
- **Weather entity** and **Outdoor temperature sensor**: the weather entity is used first; the last good value is kept for at most 3 hours.

The thermostat shows the room temperature, and band and learning control regulate on that same value. Learning control also uses the outdoor value.

## The VCC sidebar page

After installation a **VCC** entry appears in the sidebar. It follows your Home Assistant language: Dutch for Dutch, English otherwise. (The tab names below are the Dutch ones; in English they are Overview, Control path, Learning, Sensors, Settings and SHC link.) Every user can view it; only administrators can change settings there. With more than one heater, pick the heater at the top, or see them all side by side.

At the top of every tab is a fold per heater. Closed, it is one line: room → target, the stage, the operating mode and the status. Opened, it is the **control panel**: thermostat Off/Auto and the target, the operating mode, manual power, and *Leerdata wissen* (with a confirmation), plus links to the thermostat, the heater and both devices. The five layers of the calculation path fold the same way, each with a one-line summary.

![Regelpad tab with the control panel open](docs/images/regelpad.png)

| Tab | What you see |
|---|---|
| **Overzicht** | Room temperature, target, band advice, learned advice, requested power, stage, the reason for the last decision and a 24-hour chart. Admins can slide the intervention factor here. |
| **Regelpad** | The live calculation path in five layers (Meten, Beslissen, Mengen, Uitvoeren, Effect), each with its formula and current values; the decisions of the past 7 days with filters, each opening the calculation path of that moment; *Verwacht en gedaan*: forecasts next to the real room temperature, requested next to delivered power, and the average forecast error. Decisions can be exported as JSON for a bug report. |
| **Leren** | Learning status, heater reading next to the room estimate, the learned loss factor per outdoor band, what each intervention factor would request, and the skipped periods. Admins can reset the learned values. |
| **Sensoren** | The room sensor group with value, correction, weight and status, and the outdoor sources. Changes are saved at once in the same options as Configure. |
| **Instellingen** | Operating mode and all number settings, grouped and explained. Changes are logged in the Regelpad with who made them. |
| **SHC-koppeling** | Read only: which integration (such as Smart Heating Control) controls the virtual thermostat, the last 50 commands it sent, and warnings when it sends something the thermostat does not support. |

The charts have a period picker (6, 12, 24 hours, 7 days or *Eigen periode* with *Toepassen*). Drag across a chart to zoom in; a strip below then shows which part of the period you are looking at, and you can drag it. Hover or tap for the values and the decision of that moment.

![Verwacht en gedaan, zoomed in](docs/images/verwacht.png)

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

The **SHC-koppeling** tab shows what the scheduler sends.

## Settings

All settings are entities of the device (the *Configuration* section) and are also on the Instellingen tab.

| Setting | Default | Purpose |
|---|---:|---|
| Operating mode | Learning control | See [Operating modes](#operating-modes) |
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

## Export and restore settings

An admin can export one heater's settings, room/outdoor sources and learned
data as a single backup from the Instellingen tab, and restore it on the
same or a re-added heater. Restoring validates the backup first (version,
domain, and every value) and refuses it, unchanged, if anything fails that
check; a valid restore reloads the heater. A backup made under the old
`eurom_virtual_climate` domain is still accepted, which is what the domain
rename below relies on.

## Upgrading from `eurom_virtual_climate`

Versions up to and including 0.8.1 used the domain `eurom_virtual_climate`.
From this version the domain is `virtual_climate_controller`; Home Assistant
cannot rename a config entry's domain in place, so each heater needs a fresh
config entry, and its entity IDs change. To upgrade:

1. On the old version, export every heater's settings and learned data
   (Instellingen tab, *Export*) and save the files somewhere safe.
2. Update the integration (HACS or manual copy) to this version and restart
   Home Assistant.
3. Remove each old `eurom_virtual_climate` heater under
   **Settings → Devices & services** (the integration itself may already be
   gone if you installed over the old folder).
4. Add the integration again for each heater (**Settings → Devices &
   services → Add integration → Virtual Climate Controller**) with the same
   heater entity and sensors.
5. On the new heater's Instellingen tab, *Restore*, upload the matching
   export from step 1.

Because each entity gets a new unique ID, Home Assistant may give it a new
entity ID too (for example with a `_2` suffix) if the old one still exists
when the new one is created. Check every entity ID after step 4 and update
any automation, dashboard or script that refers to the old ones.

## Diagnostic entities

The VCC sidebar page shows every detail of a decision. The device keeps only a few sensors, in its *Diagnostic* section, for dashboards, history graphs and automations:

| Sensor | Enabled | Notes |
|---|---|---|
| Room temperature | yes | Attributes: the source and, with a sensor group, which sensors were used or skipped. |
| Outdoor temperature | yes | Attributes: the source and its age. |
| Control status | yes | Attributes: the last decision reason, the last action, the command feedback and the last change source. |
| Requested power percent | yes | Attributes: every step of the calculation (the forecasts are not stored in the recorder). |
| Situation | yes | Not diagnostic. What the heater does in one word (Heating, At target, Too warm, …), with the reason in plain words in the attribute `explanation`, in your Home Assistant language. Used by the dashboard. |
| Heater lead | yes (new installs) | How much too warm the Eurom reads ("te warm gemeten"). Shown on the dashboard; existing installs keep their setting. |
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

## Device compatibility

VCC is written as a generic wrapper, but power control assumes a heater entity that reports a temperature and offers `fan_mode` values `low`, `medium` and `high`; Eurom Eco assumes a preset `eco`. Heater firmware may change its mode as a side effect of a stage or preset command. Only the developer's Eurom has been tested; other heaters need their own careful test.

## Safety

This is experimental software, **not a safety device**. If Home Assistant, the network, the heater's integration or its cloud fails, VCC may be unable to switch the heater off, and the heater's own setpoint is not a fallback (see above). Keep the heater's built-in thermal protection, do not run it unattended while testing, and never rely on this integration as the only temperature cutoff.

## Known issues, feedback and development

- [KNOWN_ISSUES.md](KNOWN_ISSUES.md): current limitations and what has not been tested on hardware.
- [CHANGELOG.md](CHANGELOG.md): what changed in each version; also shown as release notes in Home Assistant.
- [Report a problem](https://github.com/wilpatat/ha-virtual-climate-controller/issues/new?template=bug_report.md): include the version, Operating mode, and a Regelpad export or Detail logs. Never post tokens, IP addresses, hostnames or personal identifiers.
- [docs/TESTING.md](docs/TESTING.md): the automated tests, the hardware checklist and which hardware tests have passed.
- [docs/RELEASING.md](docs/RELEASING.md): branches, beta versions and releases.

## License

MIT. See [LICENSE](LICENSE).
