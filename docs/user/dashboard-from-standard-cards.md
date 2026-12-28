# A dashboard from standard cards

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

VCC ships no dashboard card of its own, so updates to Home Assistant's frontend never break it. It gives the entities, a house picture per situation and a ready dashboard made of Home Assistant's own cards — the same cards Smart Heating Control uses.

Run the action **Virtual Climate Controller: Make dashboard** (`virtual_climate_controller.generate_dashboard`) in *Developer tools → Actions*, copy the `yaml` from the response, and paste it in a new dashboard under *Edit dashboard → ⋮ → Raw configuration editor*. You get a **House** view with the whole house (heaters on, average and coldest room, a table of all rooms, a 24-hour chart) and a view per room with the house picture, the thermostat, the readings, the reason in plain words, requested/learned power as gauges, and a short history. With `style: mushroom` it uses [Mushroom](https://github.com/piitaya/lovelace-mushroom) cards instead (install Mushroom from HACS first).

![House view: all heaters, the coldest room and the 24-hour history](../images/dashboard-huis.png)

![One room: the house picture, the thermostat and why it is heating](../images/dashboard-ruimte.png)

Details, the minimum versions and what VCC checks: [docs/dashboard.md](../dashboard.md).

