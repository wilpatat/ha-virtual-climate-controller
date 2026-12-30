# Energy and gas sensors

VCC makes sensors that Home Assistant's energy dashboard takes as they are: no helper or template needed.

## Electric heaters (estimated)

| Level | Power (W) | Energy (kWh) |
|---|---|---|
| Each electric heater | `sensor.<name>_estimated_power` | `sensor.<name>_estimated_energy` |
| Each room with an electric heater | `sensor.vcc_huis_<room>_estimated_power` | `sensor.vcc_huis_<room>_estimated_energy` |
| The whole house | `sensor.vcc_huis_electric_heating_estimated_power` | `sensor.vcc_huis_electric_heating_estimated_energy` |

- **These are estimates, not measurements.** The power is *Power on High* times the stage the heater is really on (Low and Medium by their percentage). A heater switched by hand counts too.
- A heater without *Power on High* shows *unknown* and is not counted; the room and house sensors then carry the attribute `incomplete`.
- The attribute `area` holds the Home Assistant area of the heater or room. Room sensors list their heaters in `heaters`.
- The energy sensors keep their total over a restart. Time in which Home Assistant was not running is not counted.

### In the energy dashboard

*Settings → Dashboards → Energy → Individual devices → Add device*, and pick the energy sensor.

Pick **one level**: heaters, or rooms, or the house total. Adding more than one counts the same use twice.

The panel shows the same estimate: today's use on each heater, on a room the use now, today and the largest user, and under **Elektrische verwarming** (electric heating) the house total and the room that used the most. "Today" in the panel is counted per heater from midnight; after a long stop it can differ a little from the dashboard.

## The Energy tab

![The Energy tab: gas against electricity, the split over the rooms and each room's use today with what is expected by midnight (demo data)](../images/panel-energy.png)

House → **Energie** (Energy) shows where the energy went, in kWh. From top to bottom:

- the total, what is expected by midnight, the same stretch before (for today: yesterday up to this time) and the largest user;
- two ring charts: gas against electricity for heating, and the split over the rooms;
- hot water gas and the power the rest of the house takes now;
- each room with its total in one bar, and a thin line under it with that room's share of gas and electricity.

At the top you choose the period: today, the last 6, 12 or 24 hours, 7 or 30 days, or your own from and to. Earlier periods come from Home Assistant's history of these sensors, so they start at the moment the sensors were made. Rooms with a radiator valve or thermostat have their own `sensor.vcc_huis_<room>_estimated_gas` (m³) for that.

After half an hour of counting, today also shows what is **expected by midnight** (striped): today's average use, adjusted by how the heat demand with the weather forecast compares to now. It is a forecast, not a measurement. Gas that no radiator valve or thermostat asked for is listed as *not divided*.

To add gas and electricity together, 1 m³ of gas counts as **9.8 kWh** (Dutch natural gas). Your annual bill shows the calorific value; enter yours under House → Settings → Gas → *Energy per m³ of gas*. It is the energy in the gas, not the heat that reaches the room.

A house without gas, or without electric heating, only sees what it has. The health check names a room that takes more than half of today's heating, and a missing *Gas per 100 litres*.

![The gas figures under House → Settings (demo data)](../images/panel-gas-settings.png)

### Per room

Each room page has an **Energie** block with the same periods, built like the House tab: the room's total, what is expected, its share of the house, ring charts (gas against electricity, split over the devices), a comparison with the average room and the same stretch before, and, today, a bar per device (the five largest, the rest together).

<img src="../images/panel-energy-room.png" alt="The energy block of a room (demo data)" width="480">

## Gas per room and radiator valve (estimated)

There is one gas meter for the whole house, so VCC divides the heating gas over the radiator valves and thermostats that asked for heat, each by how much it asked. Radiators of different sizes count the same: treat it as a rough picture. The panel then shows m³ instead of a percentage: on each device, on the room and, under **CV**, the house total of today and the room that used most. It needs the gas meter sensor; set *Gas per 100 litres of hot water* too, or showers are counted as heating.

## Gas for heating and hot water

`sensor.vcc_huis_gas_heating` and `sensor.vcc_huis_gas_hot_water` (m³) split your gas meter. Add them under *Gas consumption* **instead of** the gas meter itself, not beside it.

They need:

1. a gas meter sensor (House → Sensors),
2. a hot water sensor: the boiler's flow or a water meter,
3. *Gas per 100 litres of hot water* (House → Settings → Gas).

To measure the third: turn heating off, note the gas meter, draw 100 litres of hot water, note it again. The difference is the number to enter (often around 0.5 to 0.7 m³).

The split starts counting when all three are set, so it begins at zero and does not rewrite history. Gas used while Home Assistant was off is not counted. If the meter also feeds a cooker, that gas ends up under heating.
