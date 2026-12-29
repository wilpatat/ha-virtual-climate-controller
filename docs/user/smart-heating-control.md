# Using it with Smart Heating Control

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

VCC is designed to sit behind Smart Heating Control or any other scheduler:

- Select the **virtual** thermostat in the scheduler. Its entity ID starts with `climate.virtual_`; thermostats added before 0.11.0b4 keep their old ID, so check that the scheduler does not point at the device itself.
- Use the scheduler's **temperature** command mode: it only needs to send the mode and a target. For a heater with stages the thermostat offers Off and Auto, so Smart Heating Control switches it on with Auto, and its fan modes are the manual stage. For a radiator valve or thermostat it offers Off and Heat, without fan modes. Presets are not offered.
- VCC never changes its own target or mode, except to follow a change made on the heater itself (see *Hand control on the Eurom*), which a scheduler then sees as a manual change on the device, as it should.
- `hvac_action` shows when heat is asked for. Electric heater with stages: the heater's own value if it reports one, otherwise Heating while a stage runs (the heater's own setpoint does not count: in a fixed stage the tested Eurom ignores it). Radiator valves and thermostats: what the valve or thermostat reports itself, per valve of a zone; one that reports nothing counts as Heating while the room is below the target.

A target or mode the scheduler sets shows up in the room's **Regelpad**, like every other decision.

