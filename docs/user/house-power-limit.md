# House power limit

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

Electric heaters share the house's electricity connection, and often one circuit (group) per room. VCC keeps them under both limits:

- **Watts on High** per heater (required in the wizard; VCC derives Low and Medium from their share of High), a **room maximum** per room (the circuit or fuse) and a **house maximum** (the connection, for example 3 × 25 A × 230 V = 17250 W).
- When the room is too small, heaters step down in the order of **House priority**: a lower number keeps its power longest. Within one room, **Room priority** decides which device delivers first.
- **Without a P1 meter** VCC only counts what its own heaters draw.
- **With a P1 meter** (Huis → Instellingen) the rest of the house counts too: room for the heaters = house maximum − (P1 − what the heaters draw). An oven, a washing machine or a charging car then also steps the heaters down. Stepping down happens at once; stepping up again only once the rest of the house has stayed low for 5 minutes and 200 W is to spare, so a kettle does not make the heaters switch back and forth. After a step down, VCC keeps counting the heater's old draw for a minute, because the meter reports with a delay. A reading older than 2 minutes counts as none: then only the heaters count again, never "no limit". A meter in kW is read as watts.
- The reason ("Teruggeschakeld: huisaansluiting vol (wil High)" — stepped down: house connection full, wants High) is on the heater's card, in **Elektrische verwarming** and in the **Regelpad**.

This is a convenience, **not a protection**: keep the fuses and the heaters' own protection, and set the maximums with some margin.

