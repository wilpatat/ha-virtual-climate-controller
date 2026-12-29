# Power test

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

The house power limit works with the watts you filled in per heater. The power test measures what a heater really draws, so you can put real numbers there. It is for administrators, and needs a P1 meter set up under **Huis → Instellingen**.

![The power test: the chosen device, the progress per stage and the house consumption during the measurement](../images/panel-power-test.jpg)

## Measuring

1. Open **VCC** and choose **Vermogentest** (*Power test*) in the list on the left.
2. Pick a room or search by name, then pick the device. **Bedienkaart** (*Control card*) lets you switch it by hand first.
3. Leave **Andere kachels uit tijdens de meting** (*Other heaters off during the measurement*) on. Without it, another heater switching would be counted too.
4. Choose a stage and **Automatisch meten** (*Measure automatically*), or measure all stages in a row. **Handmatig meten** (*Measure by hand*) lets you switch the device yourself.
5. VCC switches the device on and off a few times and compares the house consumption. The outcome shows the watts per stage with how reliable it is.
6. Check the graph before you take it over: zoom in, cut off the parts that do not belong, set the base consumption per block (**Slepen: basisverbruik**, *Drag: base load*: drag across a part of the graph and let go at the level of the house without this device, or tap a single cycle; in that block the level replaces the off phases around the cycle), switch single cycles on or off and, if needed, adjust the value by hand. **Neem over als** (*Take over as*) puts it in the heater's settings.

By default VCC measures 3 cycles; high reliability needs at least 3. You can fill in the power on the rating plate and the allowed deviation: only cycles that fit then count. To take over Low or Medium, Power on High must be set first.

## What happens to the rest of the house

- While measuring, VCC does not control the tested device and does not follow changes on it as hand control.
- The other heaters go off and come back in steps (every 5 seconds by default) to avoid a power peak.
- **Stop** ends the measurement and puts everything back.
- Whatever cannot be put back is named in a Home Assistant notification. VCC does not try again later, so that it never undoes what you chose yourself.
- A manual measurement also stops by itself: when the page has not been in view for 3 minutes, or after 15 minutes. The safety guards are off while measuring, so do not leave it running.
- The measurement stops with a message when the device cannot be reached or does not switch, or when it is reloaded.
- If Home Assistant restarts during a measurement, VCC puts the devices back at the next start. If the measured device cannot be reached within 5 minutes, only the others are put back and you get a notification; the measured one is not restored later, so check it and switch its VCC thermostat on again yourself.

Other appliances switching on or off during a measurement disturb it. Measure at a quiet moment, and repeat a result that looks odd.

The power test covers electric heaters with stages and electric heaters or floor thermostats with a setpoint.
