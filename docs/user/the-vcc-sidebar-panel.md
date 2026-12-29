# The VCC sidebar panel

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

After installation a **VCC** entry appears in the sidebar. It follows your Home Assistant language: Dutch for Dutch, English otherwise. Every user can view it; only administrators can change settings there.

![The House page with the house bar, the room list and the house network](../images/panel-house.jpg)

*Screenshots show the local test Home Assistant with mock devices and made-up numbers.*

## The house bar

At the top, the **house bar** sums up the whole house: central heating, electric heating, outside temperature, rooms at target and which rooms are heating. Click a segment to open its part of the House page. On a windy day the outside segment also shows the wind and the temperature VCC calculates with.

## The room list

On the left are **Huis** (*House*), **Vermogentest** (*Power test*, administrators, only with electric heating) and the rooms, grouped by floor. Click the **Ruimtes** (*Rooms*) heading to switch between large cards and small tiles. A wide screen starts with large cards and a phone with small tiles; the panel remembers your choice per browser.

Each room has a ring around its temperature: an arc over 5–30 °C with a dot on the target. A room heated by central heating has a red ring, one with electric heaters a purple ring, and a room with both has two (central heating outside, electric inside); a ring is full while that source heats and tinted while it does not. On a large card a coloured dot says *on target*, *too cold*, *device unreachable* or *no reading*. Rooms and cards work with the keyboard (Tab, Enter) and have a label for screen readers.

The colours are the same everywhere in the panel: central heating red (supply) and blue (return), electricity purple, gas amber, hot water light blue.

## The House page

A short overview of gas, electric heating and anything that needs attention, with three buttons on top: **Gezondheidscheck** (*Health check*), **Apparaat wijzigen** (*Change device*) and **Apparaat toevoegen** (*Add device*). Below it, buttons open the parts you want to see; any combination can be open at once.

| Button | What you see |
|---|---|
| **Netwerk** (Network) | The gas connection, the boiler and hot water, the supply and return pipes to every room per floor, and the electric heaters on the electricity connection. The pipes turn grey while the boiler is off, and a radiator without a valve heats along with the boiler. Click a block or a room for its detail. |
| **Grafieken** (Charts) | Outside temperature with every room's heat demand, house electricity and gas use, boiler temperatures and modulation, and hot water. Each chart zooms and its lines switch on and off. |
| **Energie** (Energy) | Where the energy went, gas and electricity, over the whole house and per room, today or any period. See [Energy and gas](energy-and-gas.md#the-energy-tab). |
| **CV** (Boiler) | Temperatures, flame, modulation, pressure, burner hours and the SAT control loop, with a 24-hour trend and buttons to the raw sensors. |
| **Tapwater** (Hot water) | Flow and today's use, with a trend. |
| **Elektrische verwarming** (Electric heating) | Every electric heater with its stage, estimated power, room maximum and house priority, next to the whole house (P1); why a heater was stepped down or kept off. See [House power limit](house-power-limit.md). |
| **Instellingen** (Settings) | Outdoor temperature, house power limit, the house sensors (P1, gas meter, boiler, hot water, SAT), the gas figures (energy per m³, gas per 100 litres of hot water) and the backup of the whole system. |

![The house network: boiler, pipes and every room, with the electric heaters beside it](../images/panel-network.jpg)

## Health check

The check follows changes as they happen. **Meldingen** (*Messages*) lists what is not connected, not set or not working; red is missing or broken, orange limits something or would make it better, grey is a tip. Each message says where to set it. **Controles** (*Checks*) shows everything VCC looks at, what it sees now and what you can do.

Red and orange messages also appear under **Aandacht** (*Attention*) on the House page, one line per kind, worst first. **Bekijk** (*View*) opens the message; **Demp** (*Mute*) hides it.

## A room page

A room that only has a radiator without a valve shows its temperature and graph, with a sensor you can optionally choose.

![A room: the thermostat dial, demand now and next hour, temperatures, heating and learning](../images/panel-room.jpg)

The thermostat dial and what the room asks for now and in the coming hour, a detail card (temperatures, heating, learning, sensors) and a card per device. Buttons open:

| Button | What you do there |
|---|---|
| **Bediening** (Control) | Mode, target and manual power |
| **Regelpad** (Control path) | How each decision was reached: measure, decide, mix, execute, effect |
| **SAT** | Only in a room with a radiator valve or setpoint thermostat |
| **Grafieken** (Charts) | Temperatures and stages of the room and each device over time |
| **Energie** (Energy) | What this room used, today or any period, and each device; only in a room with heating VCC counts |
| **Optimalisatie** (Optimisation) | What was learned and the heater model, and per stage how much the heater reads too warm; administrators can clear it |
| **Sensoren** (Sensors) | Add or remove room sensors, see each value, correction and whether it counts, and the outdoor sources |
| **Instellingen** (Settings) | Every setting of the device with an explanation, backup, restore and the export for bug reports |

The charts have a period picker. Drag across a chart to zoom in, and hover or tap for the values of that moment.

## Power test

Measures what an electric heater really draws with your P1 meter. See [Power test](power-test.md).

## On a phone

<img src="../images/panel-phone.png" alt="The panel on a phone: the room list as small tiles, and a room page" width="600">
