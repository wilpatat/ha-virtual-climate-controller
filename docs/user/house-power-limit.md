# House power limit

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

Electric heaters and electric (floor) thermostats share the house's electricity connection, and often one circuit (group) per room. VCC keeps them under both limits:

- **Watts on High** per heater (required in the wizard; VCC derives Low and Medium from their share of High), a **room maximum** per room (the circuit or fuse) and a **house maximum** (the connection, for example 3 × 25 A × 230 V = 17250 W).
- When the room is too small, heaters step down in the order of **House priority**: a lower number keeps its power longest. Within one room, **Room priority** decides which device delivers first.
- **Without a P1 meter** VCC only counts what its own heaters draw.
- **With a P1 meter** (Huis → Instellingen) the rest of the house counts too: room for the heaters = house maximum − reserve − (P1 − what the heaters draw). The **reserve** (Huis → Instellingen) is power you keep free for the rest of the house; it is 0 until you fill it in. An oven, a washing machine or a charging car then also steps the heaters down. Stepping down happens at once; after a peak the power stays kept free for 2 minutes and then comes free evenly until all of it is back at 5 minutes, so heaters step up one after another (each with 200 W to spare) and a kettle does not make them switch back and forth. A peak that comes back (two rises of 500 W or more within 20 minutes, with a drop between, such as an oven or a washing machine heating in bursts) is held for the full 5 minutes, so heaters do not switch along with bursts less than 5 minutes apart. After a step down, VCC keeps counting the heater's old draw for 20 seconds, because the meter reports with a delay. A reading older than 2 minutes counts as none: then only the heaters count again, never "no limit". A meter in kW is read as watts.
- A heater with stages that you operate by hand (on the device or in its app), and a device in 1:1 passthrough, is not stepped down by the limit. It counts in full and the other heaters get what is left; if those devices alone take more than the maximum allows, the total stays above it.
- The reason is on the heater's card, in **Elektrische verwarming** and in the **Regelpad**: "Teruggeschakeld: huisaansluiting vol (wil High)" (stepped down: house connection full, wants High) when it runs on a lower stage, "Uit: geen vermogen over op de huisaansluiting (wil High)" (off: no power left on the house connection) when it is kept off.

This is a convenience, **not a protection**: keep the fuses and the heaters' own protection, and set the maximums with some margin.

