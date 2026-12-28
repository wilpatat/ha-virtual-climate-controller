# The VCC sidebar panel

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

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
| **Vermogen** (Power) | Every electric heater with its stage, estimated power, room maximum and house priority, next to the whole house's electricity (P1) and the rest of the house; why a heater was stepped down; see [House power limit](house-power-limit.md#house-power-limit). |
| **Instellingen** (Settings) | The house-wide settings: outdoor temperature, house power limit, the house sensors (P1 meter, gas meter, boiler, hot water and SAT), and the backup of the whole system. |

**A room.** The thermostat dial and what the room asks for now and in the coming hour, a detail card (temperatures, heating, learning, sensors), and a card per device in the room (an electric heater's stage, a radiator valve, a central heating zone). Buttons open **Bediening** (control: mode, target, manual power), **Regelpad** (the calculation path of each decision), **SAT** (only in a room with a central-heating valve or thermostat), **Grafieken** (the room and each device's temperatures and stages over time), **Optimalisatie** (learning status and the heater model; admins can reset learned values here), **Sensoren** (each room sensor with value, correction and weight, and the outdoor sources; admins add and remove room sensors here, with the same rules as the wizard) and **Instellingen** (every setting of the device, with a short explanation where you change it; backup, restore and the control-path export for bug reports live here too).

![A room: the thermostat, the detail card and the cards of the devices in that room (local test data)](../images/panel-room.jpg)

The charts have a period picker (6 or 12 hours, the whole period or a custom period). Drag across a chart to zoom in, and hover or tap for the values of that moment.

The panel is responsive and works the same on a phone:

<img src="docs/images/panel-phone.jpg" alt="The VCC panel on a phone: the house bar and the room list" width="360">

