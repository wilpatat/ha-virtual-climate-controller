# Virtual Climate Controller for Home Assistant

[![Release](https://img.shields.io/github/v/release/wilpatat/ha-virtual-climate-controller)](https://github.com/wilpatat/ha-virtual-climate-controller/releases/latest)
[![Pre-release](https://img.shields.io/github/v/release/wilpatat/ha-virtual-climate-controller?include_prereleases&label=beta)](https://github.com/wilpatat/ha-virtual-climate-controller/releases)
[![Tests](https://github.com/wilpatat/ha-virtual-climate-controller/actions/workflows/tests.yml/badge.svg)](https://github.com/wilpatat/ha-virtual-climate-controller/actions/workflows/tests.yml)

> **Still in test.** The main functions have been tested reasonably well on real hardware; development continues and behaviour can still change. See [what has been tested](docs/TESTING.md#hardware-status-for-081).
>
> **Experimental.** Not a safety device and not meant for unattended heating. Keep the heater's own thermal protection, and test under supervision.

Virtual Climate Controller (VCC) puts a plain, well-behaved thermostat in front of a heater that is awkward to control directly. Schedulers and dashboards talk to the virtual thermostat; VCC decides how the real heater is switched, learns how much power your room actually needs, and gives you a sidebar page that shows every step of that decision.

It was built for, and has only been tested with, a **Eurom** heater in Home Assistant. That heater has no reliable setpoint control (a setpoint switches it to its own Auto mode), reports its temperature in whole degrees from a sensor in the warm air stream, and has three power stages. VCC turns that into a normal room thermostat.

Since 0.10 VCC thinks in **rooms**. A room can hold several devices: electric heaters with stages, a central-heating thermostat that takes a setpoint, and the radiator valves of a central-heating zone. The room learns how much heat it needs; each device translates that into what it can do. Electric heaters share the house's electricity connection, and VCC keeps them under the house maximum, with the real P1 measurement if you have one. Only electric heaters have been tested on real hardware so far; central heating is shown and controlled in the local test Home Assistant.

![The VCC panel's House page: the house bar, gas and electric heating at a glance, and the heating network with every room (local test data)](docs/images/panel-house.jpg)

*Screenshots in this README come from the project's local test Home Assistant (see [docs/LOCAL_HA.md](docs/LOCAL_HA.md)) with a mock heater and made-up numbers — not a real home.*

## Contents

- [What you get](#what-you-get)
- [Installing with HACS](#installing-with-hacs)
- [First setup](#first-setup)
- [Using VCC day to day](#using-vcc-day-to-day)
- [The VCC sidebar panel](#the-vcc-sidebar-panel)
- [Learning control](#learning-control)
- [House power limit](#house-power-limit)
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

Per device (an electric heater, a central-heating thermostat or a central-heating zone), one **Virtual Climate Controller** device with:

- **A virtual thermostat** (`climate`) with the controls of a normal thermostat card: modes **Off** and **Auto**, fan buttons **Auto, Low, Medium, High** as the manual stage, a target temperature, the room temperature to a tenth of a degree, and `hvac_action` (Heating / Idle / Off). There is deliberately no Heat mode: see [Using it with Smart Heating Control](#using-it-with-smart-heating-control).
- **Operating mode** and **Manual power** selects that decide *how* the heater reaches the target.
- **Learning control**: learns how much power your room needs per heater and can gradually take over from simple band control.
- **Room sensor group and outdoor temperature**: the thermostat shows the real room temperature instead of the heater's own, too-warm reading.
- **Rooms**: the devices in one Home Assistant area share one target and learn together. With several devices in a room, *Room priority* decides which one delivers first.
- **A setup wizard** in the panel: add a device to a room, change it later, or remove it from VCC, with checks that only allow combinations that work.
- **A house power limit** for electric heaters: watts per heater, a maximum per room (circuit) and for the house (connection), and the order in which heaters step down. With a P1 meter the rest of the house counts too.
- **A sidebar panel "VCC"** with a House page (the heating network, charts, central heating, hot water, electric heating and house settings) and a page per room (thermostat, devices, the calculation path of every decision, charts, learning, sensors and settings).
- **A dashboard builder** that turns those entities into a ready Lovelace dashboard of Home Assistant's own cards, with gauges for the requested and learned power.
- **A few diagnostic sensors** for dashboards and history, and a decision log at Basis, Detail or Debug level.
- **Backups**: one device, or the whole system in one file (house settings plus every device with its learned data).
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

1. Open **VCC** in the sidebar, go to **Huis** and choose **Apparaat toevoegen** (Add device). The wizard walks through:
   - **Device**: an electric heater with stages, a thermostat with a setpoint, or radiator valves; then the entity. Only entities that fit the chosen kind, and that VCC does not control yet, are offered. A radiator without a valve is only a name and a room: it gets no device in Home Assistant or VCC, and VCC does not control it. When you add a valve, the wizard offers the radiators that have none, under *Kraan koppelen* (Link valve), to link it to.
   - **Room**: an existing Home Assistant area or a new one. Devices already in that room are shown; the new one shares their target and learned values.
   - **Starting point**: default values, a copy of an existing device, or a backup file (optionally with its learned data, only for the same device in the same room).
   - **Power** (electric heaters only): the watts on High (required, see the heater's rating plate), Low and Medium as a share of High, the room's maximum and, the first time, the house maximum. These keep a circuit or the house connection from being overloaded.
   - **Temperature**: room sensors from the same area (or without an area).
   - **Control**: learning or band control, the intervention factor (start at 0 %), the target and the priorities.
   - **Check**: a summary before anything is saved.

   *Next* stays disabled, with the reason shown, until a step is valid. **Apparaat wijzigen** (Change device) runs the same steps for an existing device and can also remove it from VCC (with an offer to download a backup first; the Home Assistant device itself stays).
2. Set the house-wide parts under **Huis → Instellingen**: the outdoor temperature source, the house maximum and, if you have them, the sensors of your house: the P1 power meter, the gas meter (a cumulative meter in m³; VCC works out the rate from two readings), the boiler's maximum gas use, the hot water flow or water meter, the supply and return temperatures, the boiler's OpenTherm Gateway sensors (flame, central heating, hot water, fault, modulation, pressure and burner hours) and the SAT climate entity. Each one is offered with the sensors that fit it. Leave out what you do not have; VCC then shows no value for it.
3. Point your scheduler or dashboard at the **virtual** thermostat, not at the heater.
4. For a first test, open the room in the sidebar panel, open **Bediening**, choose Operating mode **Band control** or **1:1 passthrough**, check that the heater responds as expected, and only then switch to **Learning control**.

Adding the integration under **Settings → Devices & services** still works too; the wizard creates the same kind of entry and then applies its settings.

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

After installation a **VCC** entry appears in the sidebar. It follows your Home Assistant language: Dutch for Dutch, English otherwise. Every user can view it; only administrators can change settings there.

At the top, the **house bar** sums up the whole house: central heating, electric heating, outside temperature, rooms at target and which rooms are heating. Click a segment to open its part of the House page. On the left are **Huis** (House) and the rooms, grouped by floor; the panel remembers what you had open, per browser.

Each room in the list has a ring around its temperature: an arc over 5–30 °C with a dot on the target. A room heated by central heating has a red ring, one with electric heaters a purple ring, and a room with both has two (central heating outside, electric inside); a ring is full while that source heats and tinted while it does not. A coloured dot before the room's line says *on target*, *too cold*, *device unreachable* or *no reading*. The colours are the same everywhere in the panel: central heating red (supply) and blue (return), electricity purple, gas amber, hot water light blue. Rooms and cards work with the keyboard (Tab, Enter) and have a label for screen readers.

**Huis (House).** A short overview of gas (now and today, and how much went to heating and to hot water when a split is available), electric heating (now, the house maximum and the load) and anything that needs attention. Below it, buttons open the parts you want to see; any combination can be open at once:

| Button | What you see |
|---|---|
| **Netwerk** (Network) | The heating network as a picture: the gas connection, the boiler and hot water, the supply and return pipes to every room per floor, and the electric heaters on the house's electricity connection. Click the boiler, hot water or gas card, or a room, to open its detail. |
| **Grafieken** (Charts) | Outside temperature with every room's heat demand, house electricity and gas use, boiler temperatures and modulation, and hot water. Each chart can be zoomed and its lines switched on and off. |
| **CV** (Central heating) | The boiler (temperatures, flame, modulation, pressure, burner hours) and the SAT control loop, a 24-hour trend, and buttons that open the raw sensors in Home Assistant. |
| **Tapwater** (Hot water) | Hot water flow and today's use, with a trend. |
| **Vermogen** (Power) | Every electric heater with its stage, estimated power, room maximum and house priority, next to the whole house's electricity (P1) and the rest of the house; why a heater was stepped down; see [House power limit](#house-power-limit). |
| **Instellingen** (Settings) | The house-wide settings: outdoor temperature, house power limit, the house sensors (P1 meter, gas meter, boiler, hot water and SAT), and the backup of the whole system. |

**A room.** The thermostat dial and what the room asks for now and in the coming hour, a detail card (temperatures, heating, learning, sensors), and a card per device in the room (an electric heater's stage, a radiator valve, a central heating zone). Buttons open **Bediening** (control: mode, target, manual power), **Regelpad** (the calculation path of each decision), **SAT** (only in a room with a central-heating valve or thermostat), **Grafieken** (the room and each device's temperatures and stages over time), **Optimalisatie** (learning status and the heater model; admins can reset learned values here), **Sensoren** (each room sensor with value, correction and weight, and the outdoor sources; admins add and remove room sensors here, with the same rules as the wizard) and **Instellingen** (every setting of the device, with a short explanation where you change it; backup, restore and the control-path export for bug reports live here too).

![A room: the thermostat, the detail card and the cards of the devices in that room (local test data)](docs/images/panel-room.jpg)

The charts have a period picker (6 or 12 hours, the whole period or a custom period). Drag across a chart to zoom in, and hover or tap for the values of that moment.

The panel is responsive and works the same on a phone:

<img src="docs/images/panel-phone.jpg" alt="The VCC panel on a phone: the house bar and the room list" width="360">

## Learning control

Learning control watches calm 30-minute periods while the heater runs and learns how much power the room needs per °C of difference between room and outdoor, separately for each 2 °C band of outdoor temperature. The room learns, not the device: all devices in a room share the learned values. Periods when the room is more than 1 °C above its target (for example a frost target with the heater off) are not learned, so a low target does not teach the room that it needs no heat. Older data fades with a 7-day half-life. Periods with another heat source (for example central heating) or without room or outdoor values are skipped.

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

The learned values survive restarts. **Reset learned values** (under Optimalisatie on the room's page) discards them.

### Room and outdoor temperature

Open **Sensoren** on the room's page, or **Settings → Devices & services → Virtual Climate Controller → Configure**:

- **Room temperature sensors**: one or more sensors; per sensor *include*, *weight* and *correction* (°C). The room temperature is their weighted average. Sensors without a value drop out.
- Without room sensors, the heater's own reading is the truth, minus a small correction because its sensor reads too warm while it heats (*Maximum reads too warm*, default 1 °C). A safety net fades even that maximum correction out when heating keeps relying on it.
- **Calibrate** without a permanent sensor: link a room sensor for a while and let each stage run for about an hour; VCC measures how much that stage really reads too warm and keeps the result after you remove the sensor (Instellingen → *This heater*, Reset calibration).
- **Weather entity** and **Outdoor temperature sensor**: the weather entity is used first; the last good value is kept for at most 3 hours.

## House power limit

Electric heaters share the house's electricity connection, and often one circuit (group) per room. VCC keeps them under both limits:

- **Watts on High** per heater (required in the wizard; VCC derives Low and Medium from their share of High), a **room maximum** per room (the circuit or fuse) and a **house maximum** (the connection, for example 3 × 25 A × 230 V = 17250 W).
- When the room is too small, heaters step down in the order of **House priority**: a lower number keeps its power longest. Within one room, **Room priority** decides which device delivers first.
- **Without a P1 meter** VCC only counts what its own heaters draw.
- **With a P1 meter** (Huis → Instellingen) the rest of the house counts too: room for the heaters = house maximum − (P1 − what the heaters draw). An oven, a washing machine or a charging car then also steps the heaters down. Stepping down happens at once; stepping up again only once the rest of the house has stayed low for 5 minutes and 200 W is to spare, so a kettle does not make the heaters switch back and forth. After a step down, VCC keeps counting the heater's old draw for a minute, because the meter reports with a delay. A reading older than 2 minutes counts as none: then only the heaters count again, never "no limit". A meter in kW is read as watts.
- The reason ("Teruggeschakeld: huisaansluiting vol (wil High)" — stepped down: house connection full, wants High) is on the heater's card, in **Elektrische verwarming** and in the **Regelpad**.

This is a convenience, **not a protection**: keep the fuses and the heaters' own protection, and set the maximums with some margin.

## A dashboard from standard cards

VCC ships no dashboard card of its own, so updates to Home Assistant's frontend never break it. It gives the entities, a house picture per situation and a ready dashboard made of Home Assistant's own cards — the same cards Smart Heating Control uses.

Run the action **Virtual Climate Controller: Make dashboard** (`virtual_climate_controller.generate_dashboard`) in *Developer tools → Actions*, copy the `yaml` from the response, and paste it in a new dashboard under *Edit dashboard → ⋮ → Raw configuration editor*. You get a **House** view with the whole house (heaters on, average and coldest room, a table of all rooms, a 24-hour chart) and a view per room with the house picture, the thermostat, the readings, the reason in plain words, requested/learned power as gauges, and a short history. With `style: mushroom` it uses [Mushroom](https://github.com/piitaya/lovelace-mushroom) cards instead (install Mushroom from HACS first).

![House view: all heaters, the coldest room and the 24-hour history](docs/images/dashboard-huis.png)

![One room: the house picture, the thermostat and why it is heating](docs/images/dashboard-ruimte.png)

Details, the minimum versions and what VCC checks: [docs/dashboard.md](docs/dashboard.md).

## Using it with Smart Heating Control

VCC is designed to sit behind Smart Heating Control or any other scheduler:

- Select the **virtual** thermostat in the scheduler.
- Use the scheduler's **temperature** command mode: it only needs to send the mode and a target. The thermostat offers Off and Auto, so Smart Heating Control switches it on with Auto. Presets are not offered; fan modes are the manual stage.
- VCC never changes its own target or mode, except to follow a change made on the heater itself (see *Hand control on the Eurom*), which a scheduler then sees as a manual change on the device, as it should.
- `hvac_action` reports Heating only while the heater is running a stage, so a scheduler that reads it sees real demand.

A target or mode the scheduler sets shows up in the room's **Regelpad**, like every other decision.

## Settings reference

All settings are entities of the device (the *Configuration* section) and are explained inline under **Instellingen** on the room's page. The intervention factor, the strategy, Keep learning, House priority, the room power limit and the room sensors are settings of the **room**, kept once for all its devices: change them on the room's page (Room settings) or with the action `virtual_climate_controller.set_room_setting`.

| Setting | Default | Purpose |
|---|---:|---|
| Operating mode | Learning control | See [Using VCC day to day](#using-vcc-day-to-day) |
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

## Export and restore

**The whole system** (admins, **Huis → Instellingen**): *Alles downloaden* saves the house settings and every device with its settings, sources and learned data in one file. *Alles terugzetten* restores every device from that file that exists here (the same heater or valve) and names the ones it could not place; the wizard can add those from the same file.

**One device**: an admin can export one heater's settings, room/outdoor sources and learned data as a single backup from **Instellingen** on the room's page, and restore it on the same or a re-added heater. Restoring validates the backup first (version, domain, and every value) and refuses it, unchanged, if anything fails that check; a valid restore reloads the heater. A backup made under the old `eurom_virtual_climate` domain is still accepted, which is what the domain rename below relies on. **Instellingen** also offers *Regelpad exporteren* (Export control path in English; the same diagnostic export used for bug reports) to everyone, not just admins.

Removing a device from VCC (in the wizard, or under Settings → Devices & services) also removes its stored learned data and control path. Download a backup first if you may want it back; the wizard offers that before it removes anything.

## Upgrading from `eurom_virtual_climate`

Versions up to and including 0.8.1 used the domain `eurom_virtual_climate`. From 0.9.0 the domain is `virtual_climate_controller`; Home Assistant cannot rename a config entry's domain in place, so each heater needs a fresh config entry, and its entity IDs change. To upgrade:

1. On the old version, export every heater's settings and learned data (**Instellingen** on the room's page, *Backup downloaden*) and save the files somewhere safe.
2. Update the integration (HACS or manual copy) to this version and restart Home Assistant.
3. Remove each old `eurom_virtual_climate` heater under **Settings → Devices & services** (the integration itself may already be gone if you installed over the old folder).
4. Add the integration again for each heater (**Settings → Devices & services → Add integration → Virtual Climate Controller**) with the same heater entity and sensors.
5. Under the new heater's **Instellingen**, *Backup herstellen*, upload the matching export from step 1.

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
| Tapwater vandaag (Hot water today) | yes | A house sensor (device *VCC Huis*, not a heater): litres of hot water today, from the water meter, or counted from the flow where there is no meter. |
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

- **Start with the sidebar panel, not the logs.** The room's **Regelpad** shows what VCC measured and decided, and why; *Regelpad exporteren* under **Instellingen** saves the last 7 days of decisions as a JSON file for a bug report.
- **The heater does not react.** Check the room's **Regelpad** first: a recent manual change on the device (hand control), or a scheduler command, can be holding the stage.
- **The room temperature looks wrong.** Check **Sensoren** on the room's page: a sensor shown as not *used* has dropped out (unavailable, or claimed by another VCC heater). Without a room sensor, see *Maximum reads too warm* and *Calibrate* under [Room and outdoor temperature](#room-and-outdoor-temperature).
- **A heater stays on a lower stage than expected.** Look for "Teruggeschakeld" on its card or in **Elektrische verwarming**: the room or house maximum is reached. See [House power limit](#house-power-limit).
- **Learning control looks like it is doing nothing.** At 0 % intervention factor it behaves exactly like band control by design; raise it gradually once the advice under **Optimalisatie** looks sensible.
- **A dashboard action fails or looks outdated.** Re-run **Virtual Climate Controller: Make dashboard** after adding a heater or moving one between areas; see [docs/dashboard.md](docs/dashboard.md) for the Home Assistant and Mushroom versions it needs.
- Still stuck? See [Known issues, feedback and development](#known-issues-feedback-and-development) below.

## Known issues, feedback and development

- [KNOWN_ISSUES.md](KNOWN_ISSUES.md): current limitations and what has not been tested on hardware.
- [CHANGELOG.md](CHANGELOG.md): what changed in each version; also shown as release notes in Home Assistant.
- [Report a problem](https://github.com/wilpatat/ha-virtual-climate-controller/issues/new?template=bug_report.md): include the version, Operating mode, and a Regelpad export or Detail logs. Never post tokens, IP addresses, hostnames or personal identifiers.
- [docs/TESTING.md](docs/TESTING.md): the automated tests, the hardware checklist and which hardware tests have passed.
- [docs/documentation/](docs/documentation/README.md): developer documentation — which module does what and how the control chain, learning and the panel fit together.
- [docs/ROADMAP.md](docs/ROADMAP.md): what is done, what is left before 1.0, and what comes after.
- [docs/RELEASING.md](docs/RELEASING.md): branches, beta versions and releases.

## License

MIT. See [LICENSE](LICENSE).
