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

## What you get

Per device (an electric heater, a central-heating thermostat or a central-heating zone), one **Virtual Climate Controller** device with:

- **A virtual thermostat** (`climate`) with the controls of a normal thermostat card: modes **Off** and **Auto**, fan buttons **Auto, Low, Medium, High** as the manual stage, a target temperature, the room temperature to a tenth of a degree, and `hvac_action` (Heating / Idle / Off). There is deliberately no Heat mode: see [Using it with Smart Heating Control](docs/user/smart-heating-control.md#using-it-with-smart-heating-control).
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

The integration domain is `virtual_climate_controller`. Versions before 0.9.0 used `eurom_virtual_climate`; see [Upgrading from `eurom_virtual_climate`](docs/user/upgrading-from-eurom-virtual-climate.md#upgrading-from-eurom_virtual_climate) if you still run that version.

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

## Documentation

The full user guide is in [docs/user/](docs/user/):

- [Using VCC day to day](docs/user/using-vcc-day-to-day.md)
- [The VCC sidebar panel](docs/user/the-vcc-sidebar-panel.md)
- [Learning control](docs/user/learning-control.md)
- [House power limit](docs/user/house-power-limit.md)
- [A dashboard from standard cards](docs/user/dashboard-from-standard-cards.md)
- [Using it with Smart Heating Control](docs/user/smart-heating-control.md)
- [Settings reference](docs/user/settings-reference.md)
- [Export and restore](docs/user/export-and-restore.md)
- [Upgrading from `eurom_virtual_climate`](docs/user/upgrading-from-eurom-virtual-climate.md)
- [Diagnostic entities](docs/user/diagnostic-entities.md)
- [Device compatibility and safety](docs/user/device-compatibility-and-safety.md)
- [Troubleshooting](docs/user/troubleshooting.md)

For developers, see [docs/documentation/](docs/documentation/README.md).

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
