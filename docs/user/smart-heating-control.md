# Using it with Smart Heating Control

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

VCC is designed to sit behind Smart Heating Control or any other scheduler:

- Select the **virtual** thermostat in the scheduler.
- Use the scheduler's **temperature** command mode: it only needs to send the mode and a target. The thermostat offers Off and Auto, so Smart Heating Control switches it on with Auto. Presets are not offered; fan modes are the manual stage.
- VCC never changes its own target or mode, except to follow a change made on the heater itself (see *Hand control on the Eurom*), which a scheduler then sees as a manual change on the device, as it should.
- `hvac_action` reports Heating only while the heater is running a stage, so a scheduler that reads it sees real demand.

A target or mode the scheduler sets shows up in the room's **Regelpad**, like every other decision.

