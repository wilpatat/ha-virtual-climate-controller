<div align="center">

<img src="custom_components/virtual_climate_controller/brand/icon.png" alt="" width="112">

# Virtual Climate Controller

**One thermostat per room for Home Assistant, whatever is heating it: electric heaters, radiator valves or a central-heating thermostat.**

[![Release](https://img.shields.io/github/v/release/wilpatat/ha-virtual-climate-controller?style=for-the-badge)](https://github.com/wilpatat/ha-virtual-climate-controller/releases/latest)
[![Beta](https://img.shields.io/github/v/release/wilpatat/ha-virtual-climate-controller?include_prereleases&label=beta&style=for-the-badge)](https://github.com/wilpatat/ha-virtual-climate-controller/releases)
[![Tests](https://img.shields.io/github/actions/workflow/status/wilpatat/ha-virtual-climate-controller/tests.yml?label=tests&style=for-the-badge)](https://github.com/wilpatat/ha-virtual-climate-controller/actions/workflows/tests.yml)
[![HACS custom](https://img.shields.io/badge/HACS-custom-orange?style=for-the-badge)](https://hacs.xyz)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue?style=for-the-badge)](LICENSE)

[Install](#install) · [Quick start](#quick-start) · [User guide](#documentation) · [Changelog](CHANGELOG.md)

</div>

![The VCC House page: the house bar with boiler, electric heating, outside temperature with wind and rooms on target, the room list, and the heating network](docs/images/panel-house.jpg)

<sub>All screenshots come from the project's local test Home Assistant with mock devices and made-up numbers, not from a real home.</sub>

> [!WARNING]
> **Experimental, and still in test.** VCC is not a safety device and not meant for unattended heating. Keep the heater's own thermal protection and test under supervision. Only electric heaters have been tested on real hardware; central heating has run in automated tests and the local test Home Assistant. See [what has been tested](docs/TESTING.md#hardware-status-for-081) and [known issues](KNOWN_ISSUES.md).

## Why

Some heaters are awkward to control. A setpoint switches them into their own automatic mode, their thermometer sits in the warm air stream, or all they offer is Low, Medium and High. VCC puts a plain, well-behaved thermostat in front of them. Your scheduler sets a temperature; VCC decides how the real devices are switched, learns how much heat the room needs, and shows you every step of that decision.

```mermaid
flowchart LR
    S["Scheduler or dashboard<br/>(for example Smart Heating Control)"] -->|mode and target| T["Virtual thermostat"]
    T --> R["Room<br/>sensors, learning, demand"]
    W["Outdoor temperature<br/>and wind"] --> R
    R --> E["Electric heaters<br/>Low · Medium · High"]
    R --> C["Radiator valves and<br/>central-heating thermostat"]
    P["House limit<br/>P1 meter and circuits"] --> E
    R -.-> V["VCC sidebar panel<br/>what it measured and why"]
```

## A look around

| The whole house at a glance | One room, one thermostat |
|:---:|:---:|
| <img src="docs/images/panel-network.jpg" alt="The house network: gas connection, boiler and hot water, supply and return pipes to every room per floor, and the electric heaters on the electricity connection" width="340"> | <img src="docs/images/panel-room.jpg" alt="A room page: the thermostat dial, what the room asks for now and in the coming hour, temperatures, heating and learning" width="520"> |
| Pipes, boiler and every heater in one picture | What the room needs, what the devices give, and why |

| Where the energy goes | Per room |
|:---:|:---:|
| <img src="docs/images/panel-energy.png" alt="The Energy tab: ring charts for gas against electricity and for the split over the rooms, and a bar per room with its share of gas and electricity and what is expected by midnight" width="420"> | <img src="docs/images/panel-energy-room.png" alt="The energy block of a room: the total, what is expected by midnight, gas and electricity, and each device" width="420"> |
| Gas and electricity, today or any period, with a forecast until midnight | Each room's own figures and its largest users |

<p align="center">
<img src="docs/images/panel-power-test.jpg" alt="The power test: house consumption per stage as measured by the P1 meter, the steps the device went through and the outcome in watts per stage" width="600"><br/>
<sub><b>Power test:</b> measure what a heater really draws, stage by stage, with your own P1 meter.</sub>
</p>

<p align="center">
<img src="docs/images/panel-phone.png" alt="The panel on a phone: the room list as small tiles with a ring per room, and a room page" width="600"><br/>
<sub>The same panel on a phone. The room list switches between small tiles and large cards, on any screen.</sub>
</p>

## What you get

**Control**
- A virtual `climate` thermostat per device, with the room temperature to a tenth of a degree and an `hvac_action` that follows the heating. Heaters with stages: Off and Auto, fan buttons as a manual stage. Radiator valves and thermostats: Off and Heat, with a temporary manual Off in the panel.
- Band control, learning control, the heater's own Eco, or 1:1 passthrough.
- Hand control is respected: a stage or setpoint chosen on the heater or in its app is followed, not fought.

**Rooms and learning**
- Devices in one Home Assistant area share a target, the room sensors and what the room has learned. *Room priority* decides who delivers first.
- Learning control finds out how much power your room needs at a given outdoor temperature, and takes over from band control as fast as you allow it.
- Wind counts: on a windy day VCC calculates with a lower outdoor temperature, and says so.

**Electricity**
- A house limit with an optional reserve and a limit per room (circuit), with the order in which heaters step down. With a P1 meter the oven and the charging car count too.
- A **power test** that switches one heater through its stages and reads the real consumption from your P1 meter, then puts everything back the way it was.

**Energy**
- Estimated power (W) and energy (kWh) per electric heater, room and house, and the gas meter split into heating and hot water: sensors [ready for the energy dashboard](docs/user/energy-and-gas.md), without helpers.
- An **Energy tab** and an energy block on every room page: where it went today or over any period, what is expected by midnight, and the largest user.
- Works for gas only, electricity only or both; the energy in a cubic metre of gas is yours to set.

**Central heating**
- Radiator-valve zones and setpoint thermostats, OpenTherm Gateway boiler data, the SAT control loop, hot water use and the gas split between heating and water.

**Insight and safety net**
- A sidebar panel in Dutch and English: House page, room pages, charts, a calculation path for every decision, a health check that tells you what is not connected yet.
- Backups of one device or the whole system, including what was learned.
- A dashboard builder that makes a ready dashboard from Home Assistant's own cards.

## Install

[![Open this repository in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=wilpatat&repository=ha-virtual-climate-controller&category=integration)

1. Use the button above, or in Home Assistant open **HACS → ⋮ → Custom repositories** and add `https://github.com/wilpatat/ha-virtual-climate-controller` with type **Integration**.
2. Choose **Download**, then restart Home Assistant.
3. Add your first device here (the **VCC** sidebar panel appears after that):

[![Add the integration](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=virtual_climate_controller)

Needs Home Assistant 2024.10 or newer. New versions appear under **Settings → Updates** with their release notes.

<details>
<summary><b>Beta versions, manual installation and upgrading</b></summary>

**Beta versions** are GitHub pre-releases. HACS offers them only when the **Pre-release** switch of this repository is on; enable that entity first, then turn it on. See [how versions are made](docs/RELEASING.md).

**Without HACS:** back up your configuration, copy `custom_components/virtual_climate_controller/` into `/config/custom_components/` and restart.

**Upgrading:** never remove and re-add the integration to upgrade. Install the new version and restart; settings are migrated. Coming from the old `eurom_virtual_climate` domain? Follow [the upgrade steps](docs/user/upgrading-from-eurom-virtual-climate.md).

</details>

## Quick start

1. Open **VCC** in the sidebar and choose **Apparaat toevoegen** (*Add device*). The wizard asks which device, which room, where to start from, the watts (electric heaters), the room sensors and the way of control, and shows a summary before it saves anything.
2. Under **Huis → Instellingen** (*House → Settings*) set the outdoor temperature source, the house maximum (and a reserve if you want power kept free) and whatever sensors you have (P1, gas meter, boiler, hot water, SAT). Leave out what you do not have. With a gas meter, *Gas per 100 litres of hot water* lets VCC keep showers apart from heating.
3. Run the **Gezondheidscheck** (*Health check*): red is missing, orange limits or weakens something, grey is a tip.
4. Point your scheduler or dashboard at the **virtual** thermostat, not at the heater.
5. Try a room with **Band control** first. When the heater responds as expected, switch to **Learning control** and raise the intervention factor step by step.
6. Updated VCC and the panel warns that the versions differ, or looks odd? Use **Pagina vers laden** (*Load page afresh*) on the warning, reload without cache (Ctrl+F5), or restart the companion app.

## Documentation

| Start here | Going further | For developers |
|---|---|---|
| [Using VCC day to day](docs/user/using-vcc-day-to-day.md) | [Learning control](docs/user/learning-control.md) | [Developer documentation](docs/documentation/README.md) |
| [The VCC sidebar panel](docs/user/the-vcc-sidebar-panel.md) | [House power limit](docs/user/house-power-limit.md) · [Energy and gas](docs/user/energy-and-gas.md) | [Testing and hardware checklist](docs/TESTING.md) |
| [Power test](docs/user/power-test.md) | [Smart Heating Control](docs/user/smart-heating-control.md) | [Local test Home Assistant](docs/LOCAL_HA.md) |
| [Troubleshooting](docs/user/troubleshooting.md) | [Settings reference](docs/user/settings-reference.md) | [Known issues](KNOWN_ISSUES.md) |
| [Compatibility and safety](docs/user/device-compatibility-and-safety.md) | [Dashboard from standard cards](docs/user/dashboard-from-standard-cards.md) | [Releasing](docs/RELEASING.md) |
| [Export and restore](docs/user/export-and-restore.md) | [Diagnostic entities](docs/user/diagnostic-entities.md) | [Upgrading from the old domain](docs/user/upgrading-from-eurom-virtual-climate.md) |

## Questions

<details>
<summary><b>Does VCC replace my scheduler?</b></summary>

No. Keep Smart Heating Control, a schedule helper or your own automations; let them set the virtual thermostat.
</details>

<details>
<summary><b>Why is there no Heat mode?</b></summary>

On purpose: the thermostat offers Off and Auto. See [Smart Heating Control](docs/user/smart-heating-control.md).
</details>

<details>
<summary><b>Do I need a P1 meter or room sensors?</b></summary>

Neither is required. Without a P1 meter the house limit only counts VCC's own heaters, and the power test cannot measure. Without a room sensor VCC uses the heater's own reading; learning control needs a real room temperature.
</details>

<details>
<summary><b>Which heaters work?</b></summary>

Electric heaters with a temperature reading and the fan modes `low`, `medium` and `high`; electric heaters and thermostats that take a setpoint; radiator valves. It was built for, and tested on, a Eurom heater. See [compatibility and safety](docs/user/device-compatibility-and-safety.md).
</details>

## Words used

| Word | Meaning |
|---|---|
| **Room** | A Home Assistant area with one target, shared by its devices |
| **Demand** | How much heat the room needs now, as a percentage |
| **Intervention factor** | How much of the learned advice is used, 0 to 100 % |
| **House priority** | Which room keeps its power longest when the house limit is reached (lower is longer) |
| **Reads too warm** | How much a heater's own thermometer reads above the room |

## Feedback and contributing

Found a problem? [Report it](https://github.com/wilpatat/ha-virtual-climate-controller/issues/new?template=bug_report.md) with the version, the operating mode and an export of the control path (**Regelpad exporteren**) or Detail logs. Never post tokens, IP addresses, hostnames or personal details. Pull requests go to `develop`.

## License

[MIT](LICENSE).
