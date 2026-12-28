# Power test

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

The house power limit works with the watts you filled in per heater. The power test measures what a heater really draws, so you can put real numbers there. It is for administrators, and needs a P1 meter set up under **Huis → Instellingen**.

![The power test: the chosen device, the progress per stage and the house consumption during the measurement](../images/panel-power-test.jpg)

## Measuring

1. Open **VCC** and choose **Vermogentest** (*Power test*) in the list on the left.
2. Pick a room or search by name, then pick the device. **Bedienkaart** (*Control card*) lets you switch it by hand first.
3. Leave **Andere kachels uit tijdens de meting** (*Other heaters off during the measurement*) on. Without it, another heater switching would be counted too.
4. Choose a stage and **Automatisch meten** (*Measure automatically*), or measure all stages in a row. **Handmatig meten** (*Measure by hand*) lets you switch the device yourself.
5. VCC switches the device on and off a few times and compares the house consumption. The outcome shows the watts per stage; take it over into the heater's settings with one button.

## What happens to the rest of the house

- While measuring, VCC does not control the tested device and does not follow changes on it as hand control.
- The other heaters go off and come back in steps (every 5 seconds by default) to avoid a power peak.
- **Stop** ends the measurement and puts everything back.
- If Home Assistant restarts during a measurement, VCC puts the devices back at the next start.

Other appliances switching on or off during a measurement disturb it. Measure at a quiet moment, and repeat a result that looks odd.

The power test covers electric heaters with stages and electric heaters or floor thermostats with a setpoint.
