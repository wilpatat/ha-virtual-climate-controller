# Changelog

Experimental development history. No stable release has been declared. Entries describe implemented code, not guaranteed device behavior.

Each `## <version>` section becomes the release notes of the GitHub release `v<version>`. Home Assistant and HACS show those notes under "Read release announcement".

## 0.11.0 - Energy, power test and sensor guards

Everything from the 0.11.0 betas; the sections below describe each in detail.

### Before you update

- On a Dutch Home Assistant the state of *Control status* is now Dutch ("Lerende regeling: Hoog"). An automation that compares that state can use the attribute `status_en`, which stays English.
- *Room-prioriteit* is now *Ruimteprioriteit*, and the House tab *Vermogen* is now *Elektrische verwarming*.

### Added

- Energy: estimated power (W) and energy (kWh) sensors per electric heater, room and house, ready for the energy dashboard; an **Energie** tab with gas against electricity and the split over the rooms, over periods you choose; an estimated gas sensor per room with radiator valves.
- Power test: measure with the P1 meter what a heater really draws, per stage, trim the measurement and take the value over.
- Health check: a tab that lists every check with what VCC measures now and what you can do.
- Power limit: a reserve under the house maximum, gradual release after a peak and the load per phase.
- Wind: learning and the forecast use a lower outdoor temperature when it is windy.
- The house card shows the VCC version and whether HACS offers a newer one.

### Changed

- The panel is much faster and lighter, with one Dutch or English wording and entity names that follow the language of Home Assistant.

### Fixed

- Manual Off works for radiator valves and thermostats; a zone keeps working when one valve is unreachable.
- The power limit counts heaters operated by hand, restores them after a restart and no longer refuses a heater that asks for Low.
- A room sensor that stops moving is left out; a steady heater is no longer switched off because its own reading stays the same.
- Learning works in rooms with more than one device and no longer switches the heater every few seconds around the target.
- Backup and restore keep room settings and learned values.

## 0.11.0b9 - The learned graph shows what VCC calculates with (beta)

### Fixed

- The learned graph draws the line and the "now" point VCC really calculates with: its own value per 2 °C band, instead of one average over all bands.

## 0.11.0b8 - No false stop of a steady heater (beta)

### Fixed

- Rooms show the outdoor temperature VCC calculates with when wind makes it differ from the measured one, and the learned graph marks "now" at that temperature.
- A heater is no longer stopped because its own reading stays the same: a heater that holds a room steadily shows that too. VCC only looks at whether the reading is there.
- A heater that is reachable but reports no temperature no longer makes control fail while it keeps heating: with a room sensor VCC carries on, without one it switches the heater off until a temperature is back.

## 0.11.0b7 - Energy sensors and Energy tab (beta)

### Added

- Estimated power (W) and energy (kWh) sensors for each electric heater, each room and the house, ready for Home Assistant's energy dashboard without helpers. They carry the room as `area`.
- A new **Energie** (energy) tab on the House page: ring charts for gas against electricity and for the split over the rooms, each room's total in one bar with its share of gas and electricity under it, what is expected by midnight, and earlier periods (6 hours to 30 days, or your own). Rooms with radiator valves get an estimated gas sensor (m³).
- New house setting *Energy per m³ of gas* (default 9.8 kWh), and a button on the version warning that loads the page afresh.
- Each room page has its own energy block with the same periods: ring charts, a comparison with the average room and the time before, and a bar per device. Houses without gas or without electric heating see only what they have.
- The Energy tab compares with the period before and names the largest user; the health check points out a room that takes more than half of the heating and a missing gas per 100 litres.
- Two gas sensors that split the gas meter into heating and hot water (m³), with the new house setting *Gas per 100 litres of hot water*.
- The panel shows the estimated use: now and today, per room the largest user, for the house the room that used the most.
- Where the kind of energy is known the panel shows it instead of a percentage: watts for electric heaters, and an estimated part of the gas for radiator valves and thermostats (per device, room and house).

### Fixed

- The phases of a P1 meter whose sensors have Dutch entity ids (ending in `_fase_1` or `_fase_l1`, for example HomeWizard on a Dutch Home Assistant) are found: the phase bars appear and the health check no longer says there are no phase sensors.

## 0.11.0b6 - Housekeeping (beta)

No changes to how VCC heats or to the panel you see. This beta is also a way to check that the panel
announces a new version.

### Removed

- The old sidebar panel file `vcc-panel.js`. It was no longer loaded; nothing changes in the panel you see.

## 0.11.0b5 - Found on a real installation (beta)

### Added

- The house card shows the VCC version with a dot, and the new version or beta when HACS offers one (betas need the *Pre-release* switch of the repository in HACS). The *i* next to it opens VCC in HACS, or the release notes where there is no HACS.
- Power test: besides cutting out a piece of time you can set the base consumption per block in the chart; everything below it is left out of the result. The expected window is hatched, and a start-up peak no longer flattens the chart.
- Power test: overlapping cuts are merged, and Low and Medium can only be taken over after a measured High, since they are stored as a percentage of High.

### Fixed

- The Dutch panel says Laag, Midden and Hoog everywhere, writes numbers with a comma, and no longer shows raw codes such as valves_closed or cloudy.
- Charts put round numbers on their value axis.
- A room sensor that does not change during an hour and a half on Medium or High, while the heater itself reads warmer and the room is short of its target, is left out: a copy of VCC's own value kept a heater on High.
- A house with a boiler but no valves or CV thermostat in VCC now shows the boiler's demand: in the house chart, the header and the radiators without valve.
- Health check: a room without a room sensor is orange, not red, when an electric heater (or a radiator valve) reports a temperature there.
- The boiler card shows no flow target while SAT does not drive the boiler (it showed SAT's minimum).
- The names of VCC's entities (and the options of *Logging level*) follow the Home Assistant language, Dutch or English; before, most were English and the hot water sensor Dutch. Entity ids do not change, and new installs get the same ids in every language.
- The state of *Control status* is Dutch on a Dutch Home Assistant ("Lerende regeling: Hoog"). An automation that compares that state can use the new attribute `status_en`, which stays English.
- Power test: a measurement during which the device also reported another stage counts as low reliability, and the wording no longer uses "hoog" for two things at once.
- Room sensors: the text says that changes are kept after *Save*; "1 periode" instead of "1 periodes".
- *Last updated* under the house drawing follows new data instead of showing when the page was opened.
- A radiator without a valve now follows the boiler, and an electric heater no longer colours the boiler drawing, the room's radiator or its share of the boiler demand.
- The supply pipes are grey while the boiler is off, and no longer run through the room cards on a second row.
- The thermostat says Heating again while a fan stage runs, also when the heater's own setpoint is low: in a fixed stage a Eurom ignores it. The guard for a heater reading that does not move works in that situation too (it was switched off there since 0.11.0b4).
- With only one device, saving a boiler sensor (or anything else that reloads it) no longer throws you out of the VCC page to your default dashboard.
- A sensor field no longer shows *Not saved* when nothing changed, and after adding a radiator without a valve the wizard no longer says your schedule should control it.
- Settings suggestions: the boiler's real modulation is offered above its maximum setting, a sensor that reports nothing is not suggested, and total burner hours without a class or unit are in the short list.

## 0.11.0b4 - Sensor guards, power limit and power test (beta)

### Added

- House reserve (W): VCC keeps the house this far under the house maximum, for peaks from a kettle or washing machine. Default 0, so nothing changes after an upgrade.
- Health check: a second tab lists every check with what VCC measures now, how long it watches and what you can do, including gas, hot water and boiler sensors.
- A room with only radiators without a valve can have a room sensor: it shows the temperature and the last 24 hours.
- Power test: fill in the power on the type plate, fine-tune a measured value, zoom the chart, cut out a disturbed piece or switch single cycles off.

### Changed

- After a peak in the rest of the house, power comes free gradually: held for 2 minutes, then evenly until all of it is back after 5 minutes (before: all at once after 5 minutes). Stepping down is still immediate. A peak that keeps coming back (two rises of 500 W or more within 20 minutes) is held for the full 5 minutes.
- The house card and the electric page show the same power bar, with the reserve and the power held after a peak as separate parts, one plain sentence on what the limit is doing, and the load per phase when the P1 meter reports it.
- Attention and the health check now come from one source that updates at once; messages are one line each, worst first, and the same message for several rooms is shown once.
- A room page groups its devices under *Boiler heating* and *Electric heating*, and shows per device what that device is asked for.
- Settings and the health check only show what fits the home (no boiler blocks without a boiler, no electric blocks without electric heating).
- *Room-prioriteit* is now *Ruimteprioriteit*. Input fields and dropdowns share one style.
- The panel is much faster and lighter, especially with many heaters; it no longer flickers or loses its browser connection.

### Fixed

**Radiator valves and thermostats**
- Manual Off now works: the panel buttons gave an error and the *Manual power* select had no effect. An Off stored by an earlier version is reset to Automatic once. Not available in 1:1 passthrough.
- A zone keeps working when one valve is unreachable, also when the first one is; the valve is named in the notification and the health check.
- In 1:1 passthrough a target set on any valve of a zone is taken over.
- "On" and "Heating" follow what the valve or thermostat itself reports; an electric thermostat shows On only while its relay is on.
- A switched-off thermostat or valve no longer counts as delivering heat (it could keep a heater with a lower priority off), and no longer makes its room show 0 % demand.
- The setpoint is sent in the device's own step; before, VCC sent it again every 10 seconds.

**Power limit**
- Control decides again as soon as a guard changes what VCC takes as the room temperature (a sensor left out, a stuck reading over, the estimate): a cold room could stay unheated for hours.
- Power test: a device reloaded or removed during a measurement is no longer switched back on by the old controller; one heater that cannot be put back no longer keeps the others off (a notification names it; VCC does not switch it later behind your back); two starts at once are refused; a manual measurement stops by itself (page gone for 3 minutes, or after 15 minutes); a P1 meter in kW is read right; a device that drops out or does not switch stops the measurement; the page opens on the device being measured.
- A heater switched or operated by hand, or left in 1:1, that takes more makes the others check the limit at once, also without a P1 meter.
- After a restart during a power test the other heaters come back at once, also when the measured one cannot be reached (with a notification; that one is not restored later, switch it on again yourself).
- A heater operated by hand or left in 1:1 counts in full before the others share what is left.
- After a restart, heaters running above the limit step down at once, and heaters still loading no longer count as the rest of the house.
- A heater that is off because of the limit says so; one whose room had warmed up no longer stays marked as waiting.
- Power that a room maximum keeps a heater from using goes to other rooms.
- With a P1 meter in kW the bar and the warning are right; the status says so when the meter stops reporting.

**Learning and safety**
- A room with a heater and another device now learns (before, they erased each other's measurements).
- Learning control no longer switches the heater every few seconds around the target.
- A room sensor that stops moving is left out: on a heater with stages after two to five hours of heating (one sensor of a group when the others warm up), on any device after six hours.
- A heater with stages whose own reading does not move is stopped with a warning.
- A left-out sensor and a stopped heater stay so after a restart of Home Assistant.
- A heater that was unreachable is taken over again when it returns, instead of being seen as operated by hand.
- Impossible sensor values are ignored; "reads too warm" is at most 6, 8 and 10 °C (Low, Medium, High), with a warning when more was learned.

**Backup**
- Restoring everything keeps the room settings and learned values of the room a device is in now when it was moved or the room renamed (and says so), takes the room target from the file, keeps a hand-set target of one device, and follows a changed water sensor at once.
- A backup carries every valve of a zone, the floor heating icon and the learned power of an electric thermostat.
- Restoring an older backup keeps the settings it does not have; restoring one heater can no longer leave the house without outdoor temperature.

**Panel, meters and power test**
- Electric thermostats now show on the electric heating page, in the network and in the priority lists.
- Reasons, history and statuses say what really happens, and are translated.
- On a phone the network drawing is readable: two rooms side by side, scrolling sideways.
- Radiators without a valve: one plain room page, shown in the boiler network, not counted in *Rooms on target*.
- Unreachable devices get a red card; a new room or a room without a sensor value says so instead of 0 %.
- Saving priorities or room maximums no longer leaves empty or old values on screen; a target that a child lock puts back is reported.
- Gas: flow from a meter stand is right, no false leak warning, hot water in L/h or m3/h counts, another meter starts afresh.
- Power test: measures three cycles by default, allows for a slow P1 meter, judges reliability better, warns about an unexpected level, and speaks your language.
- Wizard: changing a device saves only what you change (not the state from when it was opened), moving it shows the new room's settings, a copy starts without the source's manual stage, and the typed target counts for the whole room.
- Wizard: moving a device to a room applies the target shown there, the target stays within what the device can take, and a sensor another room uses is not taken from a backup file.
- The power sentences, heater cards and health check say what really happens: stepped down or off, manual Off, more than the fuse, and the power test messages are also in English.
- The thermostat no longer says Heating while the heater's own setpoint is far below its reading.
- New thermostats get the `virtual_` prefix; VCC's own thermostats can no longer be picked as heater; the wizard no longer gets stuck on an electric thermostat without a house maximum.

## 0.11.0b3 - Calculation layers, room limits and panel design (beta)

### Added

- Power test (administrators, under *Huis*): measure what an electric heater or a Eurom really draws with the house P1 meter, per stage or all stages in a row. Choose by room or by searching, with a control card for the chosen device. The other heaters go off during the measurement and come back in steps of 5 seconds, also after a restart of Home Assistant in the middle of a measurement. Cycles that deviate too much are left out, and each cycle is explained. A measured value can be taken over as the heater's power setting.
- The outdoor block of the house overview also shows the wind, and the temperature VCC calculates with when the wind lowers it. Wind from a weather station in another unit than km/h is now read correctly.
- House graphs with more than one panel (such as tap water) name each panel and its unit, and two texts that showed in English in the Dutch panel are translated.
- Energy: a stress test with generated cases covers power allocation, house limit, on/off decisions, learning and the relay observer. Two ten-million-case runs passed after a fix (see Fixed).
- Calculation layers, not yet visible in the panel: heat demand per hour (kWh), an hourly plan with dynamic prices and solar, and SG Ready modes 1 to 4 with a reason.
- Electric floor thermostat: the device wizard offers a *Vloerverwarming* icon option, shown on the device card only; it does not change control.
- *Export control path* now saves the last 7 days of decisions next to the current state, without names, users or ids, so the file can be shared as it is.
- Radiator without a valve: it can be converted to a CV thermostat in the wizard; the room card works without a VCC device.

### Changed

- The room list switches between large cards and small tiles by clicking its heading, on any screen. A phone starts with small tiles; the choice is remembered per browser.
- A change to a room's maximum power is applied at once (within about 2 seconds) instead of at the next evaluation.
- Status cards use one glass-look style across the panel; warnings use one box per message.
- Radiator and valve icons share one square frame; floor-heating tiles use a square frame too.
- English texts for the new panel and several backend reasons and statuses.

### Fixed

- After an update the browser could keep old panel modules next to the new main file; the version is now part of the path, so all are fetched again.
- *Keep learning* on a room card showed whether the learned advice steers the heater, not whether VCC keeps learning.
- Reasons of the controller that still showed in English in the Dutch panel are translated, as are the reliability notes of the power test in the English panel. Small layout and wording points (zoom hint, one suggestion, thermostat dial and wind on a phone).
- Learning: a heater whose readings spread just above the limit is no longer marked as reliable; the display shows four decimals so it matches the decision. Found by the ten-million-case run.

## 0.11.0b2 - Room list target and beta fixes (beta)

### Fixed

- Room list: the target shows one decimal, like the room page (19.7 is no longer shown as 20). Issue #180.

## 0.11.0b1 - Wind, energy calculations and fixes (beta)

### Added

- Wind in the calculations: learning and the rough forecast use an outdoor temperature that is lower when it is windy (0.15 °C per m/s above 2 m/s, a design value that still needs tuning with measurements). The panel keeps showing the measured outdoor temperature. The outdoor sensor shows the wind speed (`wind_ms`) and the effective temperature (`effective`) as attributes. Without wind data nothing changes.
- Calculation layers, not yet visible in the panel: expected heat demand per hour in kWh, an hourly plan with dynamic prices and solar (cheapest hours, hours covered by PV, cost and saving against heating every hour), and the SG Ready modes 1 to 4 with a reason. They are tested, but not yet connected to price or PV sensors.
- Estimated energy use per heater: the room card shows "Geschat vandaag" (estimated today) in kWh, from the time a heater was on times its power. It is an estimate, not a meter reading, it resets at midnight and after a restart, and it does not count towards the house limit. The card says how many hours have been measured so far while that is still under an hour.

### Changed

- CV overview: *Modulatie* is now the real modulation reported by SAT. The boiler's maximum setting is shown on its own line, *Max. modulatie (instelling)*. Before, the setting was shown as the modulation.
- The *Automatisch* button in Settings is blue, as the button style guide asks.
- Room card: a *CV-brander* row, translated reasons for the heater's state and shorter learning rows.
- House page: an electric floor thermostat counts as an electric heater in the *Elektrische verwarming* tile and its total. The House page tab that was called *Vermogen* is now called *Elektrische verwarming*.
- Wizard and dashboard: a CV thermostat no longer offers *Automatisch*, which VCC does not accept for it. The step *Apparaat* shows one line of help per kind of device, and the devices that do not fit that kind sit in a collapsed list.
- Health check: *Vermogen hoog* accepts 50 to 5000 W in steps of 50; a value outside that range is refused before it is saved.

### Fixed

- House power limit: the share of the budget is now handed out in whole stands. Before, 36 heaters that all wanted Low (660 W) and 21100 W free each got 586 W, so none reached Low and the room said "huisaansluiting vol" while the house used 5 %. Now 31 get Low and 5 stay off. A heater still reserves what it wants, so the limit keeps its safety margin.
- House power limit with a measured P1 meter: a heater that asks for Low was never granted it, because the step-up margin made Low cost more than the request. The request now counts the same margin, so the heaters that want Low get it while the house stays within its maximum.
- Room page: the backend's English reasons "Below restart hysteresis threshold" and "Echo of own temperature=… ignored" are translated.
- Learning: a heater whose readings spread just above the limit is no longer marked as reliable. A stress test with ten million generated cases found 13 such cases; the display now shows four decimals so it matches the decision.
- English texts for several backend reasons and statuses.

## 0.10.0b10 - Live panel, health check and load balancing (beta)

### Breaking change

- VCC thermostats were meant to get the `virtual_` prefix in their entity ID. This did not work until 0.11.0b4 (new thermostats only), so no IDs changed in this version.

### Added

- Health check (gezondheidscheck): a read-only review of the setup, with a button next to *Apparaat wijzigen* on the House page. It has four steps (Huis, Ruimtes, Apparaten, Klaar) and a side menu. Problems are sorted by severity: red means a required setting is missing, orange a warning, grey a suggestion. A missing room sensor can be chosen and saved right there, and the check refreshes itself every five minutes while it is open.
- Room sensors: a sensor that is set but gone or unavailable gives a warning with the number of missing sensors. A room without a sensor is only a warning when a CV valve or CV thermostat with its own temperature reading is in the room; without such a device it is an error.
- Load balancing: the house maximum is shared across the electric heaters in priority order. The Vermogen block on the House page shows the split, a maximum per room, and a table of priorities that can be saved per room.
- Panel: the panel updates changed values live over Home Assistant's push channel instead of redrawing the whole page; settings refresh every five minutes.
- Panel: a Regelpad history block that can be folded, grouped per time window.
- Test environment: a simulated P1 meter, room sensors per Eurom, extra mock heaters and a gas meter mock, to test the power limit and the gas card.

### Changed

- Warnings and errors use one colour rule across the panel: red only for a real fault, orange for a limit or a warning, and a coloured edge on every card that needs attention.
- Stage and setpoint changes made in the panel are shown as *not saved* until you press *Opslaan*; *Negeren* discards them.
- The panel code is split into modules (no change in behaviour).

### Fixed

- The House page did not load settings when a gas field was missing from the sensor list (#168).
- A saved sensor choice in the health check was only visible after reloading the page.

## 0.10.0 - Rooms, setup wizard, house power limit and central heating

### Breaking change

- VCC thermostats were meant to get the `virtual_` prefix in their entity ID. This did not work until 0.11.0b4 (new thermostats only), so no IDs changed in this version.

### Added

- Health check (gezondheidscheck): a read-only review of the setup, with a button next to *Apparaat wijzigen* on the House page. It has four steps (Huis, Ruimtes, Apparaten, Klaar). Problems are sorted by severity: red means a required setting is missing, orange a warning, grey a suggestion. A missing room sensor can be chosen and saved right there.
- Load balancing: the house maximum is shared across the electric heaters in priority order. The Vermogen block on the House page shows the split, a maximum per room, and a table of priorities.
- Panel: changed values arrive live over Home Assistant's push channel instead of redrawing the whole page; settings refresh every five minutes.
- Panel: a Regelpad history block that can be folded, grouped per time window.

- Panel (beta b9): the optimisation chart is two separate cards, a table and a chart. The chart has axis titles, a legend, and dots that grow with the number of periods; a band with few periods is marked (#159).
- Panel (beta b9): each device shows one line with its influence on the room: what it asks, what it gets after priority from another device in the room, and its stand (#161).
- CV network (beta b9): radiators without a valve, set under the room's settings, are drawn next to the valved radiators, two per row, in the room's demand colour and the same size; they are grey when no heat is on (#162).
- Wizard (beta b9): a radiator without a valve is added by name to an existing room. 'Link valve' on such a radiator opens the valve wizard with that name filled in, and the radiator leaves the list once the valve is added (#164).
- Wizard (beta b9): a CV valve or CV thermostat can get an optional name, which becomes its title (#164).
- Panel (beta b9): the electricity connection on the Huis network is one card in the same style as the CV overview, with its own title and rows (#163).
- Fix (beta b9): a setpoint VCC sends to a valve or CV thermostat that comes back rounded (within 0.5 °C) is no longer taken as a manual change (#160).
- Panel (beta b8): the electricity connection's meter needle follows the house load (P1 over the house maximum), like the CV overview bar; without a P1 reading or house maximum it stays empty.
- Panel (beta b8): the gas connection's meter needle follows the gas use of the last hour against the boiler maximum (m³ per hour), set under Electric heating; empty until that maximum is entered.
- Panel (beta b8): the room's Regelpad is shown in two layers: the room once (measuring and deciding), then each device (mixing, acting, effect), each step a single line that opens on request.
- Panel (beta b8): electric heating on the Huis page is a card with the heaters that are on, their power now, the total, the house limit and, with a P1 meter, the room left over. A heater without a power on High counts as unknown.
- Panel (beta b8): a CV room's radiator is drawn with its valve on top and a heat fill that shows the demand, grey at 0 % and red at 100 %.
- Panel (beta b8): sensor choices in the house settings use Home Assistant's own picker with the best suggestion as a button and a 'show all sensors' option.
- Panel (beta b8): changes to the house or room settings are first marked 'not saved', with a Save and Discard button per card; leaving the page with unsaved changes asks first. The address (view, room, open blocks) is kept in the page address.
- Panel (beta b8): the SAT block is hidden for a room without a CV valve or CV thermostat, the DHW flow sensor accepts L/min units, and the wizard explains how the CV chain fits together.
- Gas maximum (m³ per hour) for the boiler is a house setting; it is kept in the house backup.

- The CV network and the boiler come from the house now (OpenTherm at house level): the boiler card appears as soon as SAT, a boiler field, gas, supply or return is linked under Huis → Instellingen, with the SAT regulator's name, flow target and status, also without a CV thermostat in VCC. The CV network only shows rooms with a CV valve or CV thermostat (a room with only an electric heater no longer shows up as a CV room), and a CV thermostat is an ordinary room, no longer the boiler.
- V27 follow-up: a room keeps its target across a restart when every device in it was set by hand (each device stores the room target it last followed), a passthrough valve no longer forgets its hand change at startup, and each ring of the double ring always shows its own devices' target.
- A setpoint set by hand on one device itself (heater, valve or CV thermostat) is for that device only (V27): the rest of the room keeps the room target and makes up for it, the double ring shows that device's own dot, and its card says so with a "Back to the room" button. A new room target (Smart Heating Control back on its schedule, the panel) ends it; the same target sent again does not. Before, a valve or CV thermostat on "VCC controls" had a hand setpoint sent straight back.
- **Way of working and Keep learning on the room** (bouwplan V26): the room's Room settings card now holds the way of working (learning or band control) and Keep learning, next to the intervention factor, room power limit, House priority and room sensors. A device's Control card only says who picks its stage: "VCC controls" (with the room's way of working), the heater's own Eco (only on a heater with stages; a valve or CV thermostat has none), or 1:1 passthrough. Before, the Control card offered Learning and Band per device while choosing one changed the whole room, and Keep learning sat on every device although it is one value per room (since the room settings moved to the room).
- Panel: when the panel files are newer than the running backend (updated through HACS, Home Assistant not restarted yet), a line at the top says so and asks for a restart, instead of failing on calls the old backend does not know. The panel's `VCC_VERSION` must equal `manifest.json`'s version; `tests/test_panel_version.py` checks it.
- The Mushroom style of the generated dashboard is checked with Mushroom 5.5.0 (`mushroom_checked`): every card type it uses renders, and the target buttons work. Mushroom 5.5.0 itself needs Home Assistant 2026.9 or later; on an older Home Assistant, stay on Mushroom 5.4.0 (VCC still accepts 5.0.0 and newer).
- **Detail window on a click** (bouwplan V22): a card in the CV diagram (boiler, gas, hot water, electricity connection), a segment in the house bar (CV, electric heating, outdoor, rooms on target, heating now) and the Details button on the Gas and Electric heating overview open a small window first: the main figures, buttons to Home Assistant's own window for the linked entities (SAT, the thermostat, the meters), and "More" to the panel on the House page. Rooms in it open with one click. Escape or a click beside it closes it. Before this, a click jumped straight to the panel, and the gas card straight to the chart.
- Panel: the target dot is on every ring now, also on the inner (electric) ring of a room with both central heating and electric heaters, at the same angle.
- Wizard, Power step (also when changing a device): when the heaters already in the room plus this one add up to more than the room maximum, a notice says so with the names and watts. It does not block: when they all want to heat, the room priority shares the power and the group stays under its maximum (bouwplan V12).
- Home Assistant entities per kind of device (bouwplan V18): a CV valve or CV thermostat no longer gets the number entities only an electric heater with stages uses (Low/Medium %, power on High, heater reading limit, the "reads too warm" lead per stage and its limits, room power limit, House priority), and an electric heater no longer gets the setpoint boost. Entities an earlier version created for those are removed from the entity registry at startup, so they do not linger as "unavailable"; the stored values stay. Same keys the panel already hid.
- Panel styling (bouwplan 6d): rings around the room temperature in the room list and on the room's main dial - an arc over 5-30 °C with a dot on the target; a room heated by central heating and electric heaters gets two rings, central heating red outside and electric purple inside, full while that source heats and tinted while it does not. A coloured dot in front of each room's line says on target, too cold, device unreachable or no reading.
- Panel: all colours come from one module, `frontend/vcc-colors.js`, one colour per meaning (central heating supply red, return blue, electricity purple, gas amber, hot water light blue, statuses), set as CSS variables and overridable per theme with `--vcc-color-<name>`. Electric heating is purple everywhere now (list icon, house bar, heater drawing, schema, P1 line, stage strip) instead of yellow/amber; "off/frozen" buttons keep their own amber; the forecast line is teal so purple only means electricity. Tested in `tests/js/test_vcc_colors.mjs`.
- Panel: buttons have an icon and a label (add, change, download, restore, open in Home Assistant, remove); "Apparaat toevoegen" is the filled primary button. Short plain-language lines under the room's Vraag, Levert, Doorleren and expected demand.

- Panel: the intervention factor now has a short table of what 0, 25, 50, 75 and 100 % do (as `mix` in `core/learn.py` really works), with the current value marked, in the device settings and in the wizard.
- Panel: room sensors can be added and removed under Sensoren (admins), with the same rules as the wizard: only temperature sensors from that room or without a room, no outdoor/supply/return temperature, none already used by another device. The list is the room's; measuring takes it at once, without a reload.
- Panel accessibility: room cards (list and network schema) and the Huis card work with the keyboard (Tab, Enter/space), have a screen-reader label (room, temperature, target, what is heating), mark the selected room, and keep their focus when the panel redraws; the pipe of a room still waiting for data is dimmed, its text no longer.
- **Change or remove a device** (House, next to "+ Add device"): "✎ Change device" opens the same
  wizard with the device's current values filled in (room, power, room sensors, control,
  priorities) and the same checks; a room sensor that stays keeps its own weight and correction.
  From there a device can also be removed from VCC, after a confirmation that says what goes, that
  the device itself stays in Home Assistant and that it cannot be undone, with a backup button.
- Wizard "Apparaat toevoegen" (Huis, for admins): adds a heater, CV thermostat or valve(s) to a room in seven short steps - device, room (or a new one), starting point (defaults, a copy of another device or a backup file, learned values only for the same device in the same room), power, room sensors, control and a check. It creates a normal integration entry and applies the settings with the existing backup logic. What cannot work cannot be chosen: only devices that fit the kind are listed (a device with stages is never a thermostat or valve; "add as ..." switches kind for one that fits another), only room sensors in that room or without one, power on High, the room limit and the house limit are required and must add up, a template must be of the same kind, and Next stays disabled with the reason shown until a step is valid. Values that belong to a room (target, room limit, house priority) are taken from devices already there.
- Backup of the whole system: Huis → Instellingen can download the house settings and every device, with what it learned, in one file, and restore it. Devices that do not exist in this installation are listed by name and room.
- The Huis page only shows what the house has: without valves, a CV thermostat or boiler sensors there is no CV, tap water or gas part; without electric heaters no electric heating part. Settings stay complete.
- **The power limit counts the whole house with a P1 meter**: room for the electric heaters is
  the house maximum minus what the rest of the house uses (P1 minus the heaters themselves), so
  an oven or a charging car steps heaters down too. Stepping down happens at once, in House
  priority order; stepping up again only after 5 minutes of room and with 200 W to spare, so a
  kettle does not make heaters switch back and forth. A P1 reading older than 2 minutes counts
  as none: then only the heaters count, as before, never "no limit". A meter in kW is read as
  watts. The heater card, the Electric heating tab and the control path say why a heater is
  held lower ("Stepped down: house connection full"), and the Electric heating tab shows the
  rest of the house. The local test Home Assistant has a mock P1 meter for this.
- **New backend types**: alongside the existing fan-mode/stage backend (e.g. a Eurom heater), an
  entry can now be a **setpoint** backend (a thermostat that takes a target temperature directly,
  e.g. a CV thermostat) or a **CV-zone** backend (several radiator valves in one room, each getting
  the same zone target independently, with no master/slave). See
  `docs/design/cv-ketelsturing-opentherm.md` and `docs/design/setpoint-thermostats.md`.
- **Sidebar panel**: each backend type now gets its own picture (Eurom-style tower, a round
  thermostat dial, a radiator-with-valve for a zone, with a `×N` badge for multiple valves),
  instead of every device showing the same icon.
- **Sidebar panel, House page**: a basic overview (power now against the house maximum, what
  needs attention) with panels for the network diagram, the boiler (OpenTherm Gateway, read-only),
  SAT (read-only, also per room), hot water and settings. The panel remembers the last room and
  open panels per browser.
- **House energy (measuring only)**: P1 power, gas (a flow sensor or a cumulative meter, turned
  into m³/h), hot water flow, supply and return temperature, and the gas split between heating
  and hot water. The CV pipes in the diagram colour on the measured supply/return.
- **Power limit for Euroms**: power on High per Eurom, a room (fuse group) maximum and a house
  maximum; above it Euroms step down in House priority order. Off by default.
- **"Tapwater vandaag" sensor**: litres of hot water today, exact from a coupled water meter, or
  added up by VCC from the flow (then marked incomplete when Home Assistant was off part of the
  day). Resets at midnight.
- **House page, charts and new layout**: the House buttons are now Network, Charts, Heating
  (CV: boiler and SAT together), Hot water, Electric heating and Settings. The overview gains a
  Gas section (now, today from the midnight meter reading, split heating/hot water), and
  "Power" is now called "Electric heating". The Electric heating tab lists every electric heater
  with its stage, estimated power, limits and step-down order. Charts show the last 24 hours of
  outdoor and demand per room, P1 and gas, the boiler, and hot water.
- **Click behaviour**: a card in the House diagram or a segment in the house bar opens its
  panel on the House page (boiler → Heating, hot water → Hot water, gas → the energy chart)
  and scrolls to it. Heating and Hot water show a small 24-hour trend and "Open in Home
  Assistant" buttons for the raw sensors. Fixed: the boiler card opened the gas meter.
- **Sensor pickers**: every entity picker in the panel shows matching entities only (domain and
  device class), with a suggestion on top from the integration's own entity key, and always a
  "show all sensors" option. No fixed entity ids.

### Changed
- **Room settings are kept by the room, once** (bouwplan V23-V25): the intervention factor, the strategy (learning or band control), Keep learning, House priority, the room power limit and the room sensors belong to the room, not to one device. They are stored in one place in the backend: the room's own store (`virtual_climate_controller_room_<area>_settings`, next to its learner) for a device in an area, the device's own store for a device without an area (a room of one). No device keeps a copy, and the panel is never where they are kept. The panel has one "Room settings" card per room and writes it with a new `panel/set_room_setting` command; automations use the new action `virtual_climate_controller.set_room_setting` (room by area, or a VCC thermostat for a room of one). The per-device entities for these settings (the Intervention factor, House priority and Room power limit numbers and the Keep learning switch) are removed, also from the entity registry. The room sensors are no longer config entry options: changing them (panel, Configure dialog, action) needs no reload any more, and every device of the room measures with the room's one list. Upgrading from 0.10.0b2, where every device stored its own copy: the room takes the values of its first device, removes every copy, and one Home Assistant notification per room lists where another device differed; a device that later joins a room takes the room's values the same way. A device backup carries the room settings as their own "room" block; restoring it on a device that shares its room asks whether the room's settings are overwritten too (older backups still restore, their room values read from "settings" and "options"). Before this, two devices in one room with a different intervention factor made the room's demand depend on the device order, Keep learning off on one device did not stop the shared learner, and a second device's own room sensors were ignored without a word.
- A room sensor of another device in the same room can be chosen in the wizard and under Sensoren (the backend already allowed it; KI-23 is gone).
- **The outdoor temperature always comes from the house** (bouwplan V20): a device can no longer set its own weather entity or outdoor sensor; every room uses the house's (House > Settings). The device's Configure dialog only has room sensors now. Once, at the first start after the update, an old own source moves: to the house when the house has none yet (nothing stops working), otherwise it is dropped. Either way a Home Assistant notification says what happened. An older backup with a device's own outdoor source restores it as the house's when the backup carries none for the house.
- **Documentation cleanup.** Removed 16 screenshots in `docs/images` that no page used any more (they showed the old panel), and two design notes that only served the panel rebuild (`docs/design/dashboard-audit.md`, `docs/design/pr-beschrijving-fase-4e.md`); both stay in the git history. The changes below were collected for 0.9.2, which was never released.
- **Merged `docs/IDEAS.md` into `docs/ROADMAP.md`.** The one idea in it that wasn't already
  covered by the roadmap (several heaters sharing one room) moved into the roadmap's "Direction,
  not yet planned" section; the rest of the roadmap already covered everything else, so the
  separate "Ideas for later" file was removed.
- **Added `docs/documentation/`**, a developer documentation set with an index and one page per
  topic: architecture and the control chain, the operating modes, measuring/lead estimation,
  learning, the sidebar panel and entities, configuration and settings, the dashboard builder,
  export/restore, and troubleshooting for developers, with Mermaid diagrams and links to the
  existing screenshots. Replaces the single `docs/ARCHITECTURE.md` added earlier for 0.9.2.
- **README** describes the current sidebar panel (House page and room pages) with new
  screenshots; the old tab-by-tab tour is gone.
- **Brand-neutral log texts**: decision reasons and the lead sensor's description say "heater"
  instead of "Eurom"; the config flow class is `VirtualClimateConfigFlow`.
- **Brand-neutral wording**: visible panel texts say "electric heating" or "electric heaters"
  instead of "Euroms"; Eurom remains only where it names the heater type itself.
- **House priority no longer divides the boiler between rooms** (Beslissing 10 in
  `docs/design/cv-ketelsturing-opentherm.md`): SAT divides the boiler, and House priority only
  orders which Euroms step down first when the house connection runs full. The old boiler
  fairness was still active and could switch a Eurom in one room down because a radiator valve in
  another room was using its anticipation margin. Room priority (within one room) is unchanged.
- **CV valves and CV thermostats** no longer show the stage heater's settings (power on
  Low/Medium, lead per stage, heater limit) in the panel.

### Fixed

- A valve or CV thermostat on 1:1 passthrough no longer gets VCC's own command (target plus margin, or off when the room is warm). That command was read back as the device's own target and shared with the room, so a room's target could walk away on its own (21 to 29 or 12 °C). A passthrough command now also reaches every valve of a CV zone, not just the first.
- Update to 0.10.0b3: the house settings (P1 sensor, power limit, boiler, SAT, gas, weather source) could be emptied on the first start. Devices that set up together got the house before it was loaded, and the move of an old per-device outdoor source then saved that empty house. The house now loads once, and every device waits for it.
- Panel: a browser tab left open while Home Assistant restarted after an update loaded the new panel file into a page that already had the old one, and the log showed "the name vcc-panel-dev has already been used". The panel now registers itself only once; the version line then says that this page runs another VCC version than Home Assistant and asks to restart Home Assistant (if that did not happen yet) and reload the page. It used to say only "restart", which was wrong for this case.
- Home Assistant 2026.12 deprecations: the VCC device is looked up with `async_get_device_by_identifier` (the old `async_get_device` stops working in 2027.8) and the thermostat reports its temperatures under the `native_*` names (the old names stop working in 2027.11). Older Home Assistant versions keep using the old calls (`ha_compat.py`).
- Developer documentation (`settings.md`, `panel.md`, `backup.md`) still described the room settings as per-device entities and options; it now has a Room settings section and the backup's `room` block. The Leren tab's "Keep learning per device" heading is now "Per device".
- Wizard "Apparaat toevoegen": when a step after creating the device failed (for example applying the settings), the half-made device stayed behind, and the next try said "This device is already controlled by VCC". The wizard now removes what that attempt created (the device, and a room it made new), says so, and a retry works. Found by the owner in the test installation.
- House network: the electricity connection card opens its detail window from anywhere on the card, also from its text and meter (before only its edge reacted), like the gas card. The gas, hot water and electricity connection cards say "Not linked" when no sensor is linked, and "–" while a linked sensor has no value, instead of the old "No function yet - coming later". The gas meter no longer has an "Open in Home Assistant" button (the owner: it added nothing).
- **Control loops during a power block** (bouwplan V11): while the house or room power limit held a heater lower than asked, learning control kept adding slow correction, as it did whenever the learned advice was already at 100 % but the mixed request was lower (at an intervention factor of 50 %: 0.5 × 60 + 0.5 × 100 = 80 %). In a simulation of three heaters with one hour on a nearly full connection, that correction wound up to 8-13 % during the block and to its 20 % limit afterwards, a demand that overshoots near the target. It no longer integrates while it cannot change anything (anti-windup). Also checked in the same simulation: nothing is learned from the blocked hour (the learner only counts what was really delivered), and after the release the heaters step up once each in their order, under the limit at every 10 s step (`tests/test_power_block_release.py`).
- P1 power limit: after a step down the heater's old draw counts 20 s instead of 60 s (two reports of a meter that reports about every 10 s), so a heater is free sooner again.
- Room grouping runs one at a time, and only for devices that finished starting. After a restart devices start side by side: one still loading could be taken into its room with default values (and its own learner not yet loaded), and two groupings at once could copy a room's half-done state over a device's own stored settings. Found while checking the room-settings migration on a copy of the test installation.
- Translations: `strings.json`, `en.json` and `nl.json` had the `issues` and `selector` keys twice, so Home Assistant kept only the second and the texts of the room-sensor Repairs issues and of the device-kind choice were never shown. Merged; `tests/test_translations.py` keeps it that way.
- Panel, found in the end test: the wizard's screen after adding a device now has a Close button (it only offered "add another" and "go to the room"); the electric load bar on the House overview is purple like the rest of electric heating; on a phone the room list uses the full width.

- CI now runs the panel's JS module tests too (`tests/test_js_modules.py` runs each `tests/js/*.mjs` with node); before, they only ran locally.
- **Removing a device left its files behind**: its settings, learned data, forecasts, decision log
  (often several MB) and SHC log stayed in `.storage`. They are now removed with the device; the
  room's shared learning stays.
- **Wizard**: the power on High can no longer be above the room maximum (it already could not be
  above the house maximum).
- Chart axis labels in the new panel were hard to read: every chart was drawn at a fixed 320 wide and then scaled, so in a narrow card the labels shrank to about 6 px and in a wide card the chart stayed small. Charts are now drawn at the measured width of their card (redrawn when the panel resizes), with 11 px labels and as many time labels as fit.
- Restoring a device backup that changes its room sensors no longer answers "Heater not found" while the restore worked (the device reloads at that moment).
- House priority and Room priority only show where they mean something: House priority for rooms with an electric heater, Room priority in rooms with more than one device. The room power limit is no longer in the house-wide settings (it belongs to a room), and the stage thresholds and the setpoint boost there are only written to the devices they apply to.
- **Power limit, found in the pre-beta review**:
  - learning control ignored the house and room power limit; only band control applied it. Now
    both do.
  - two heaters with the same House priority (the default 0 for all) did not count each other, so
    each saw the whole budget and both could go to High, over the limit. Every heater now has one
    fixed place in the step-down order (priority, then entry), and a stage that was just sent but
    not yet confirmed already counts.
  - a step-down for the limit no longer waits for the stable-demand delay (60 s by default), and a
    heater that takes more power makes the other heaters check the limit at once.
  - changing only the house maximum no longer reloads every device; the heaters check the new
    limit at once instead.
- Learned data from before the fix above: an outdoor band that holds nothing but "no heat needed" (learned on a frost target with the heater off) is cleared once on the first start, so that band starts from the default again instead of keeping the room too cold.
- **Learning no longer learns from a room sitting well above its target**: a room on a frost target
  that stays warm without its heater taught VCC that it needs no heat at all, which left rooms
  settling below target once heated again.
- **The control path stores about half as much**: a change of only a number in the status, reason
  or plan no longer makes an immediate record, and settings that rarely change are stored once
  instead of in every record (readers and the export still get complete records).
- **Upgrading from 0.9.x keeps the learned data**: a room (new in 0.10.0) without learned data of
  its own now starts from what its heaters already learned, instead of from nothing.
- **Tests and CI**: tests run against Home Assistant 2026.12.2 (`pytest-homeassistant`
  2026.12.2); `habluetooth` stays below 10, because version 10 removed a function the test
  package still patches. Dependabot updates now go to `develop` instead of `main`.
- **Bumped the integration version** so the sidebar panel's JavaScript (`vcc-panel.js`) is no
  longer served from the browser's cache after an update: Home Assistant only re-fetches it when
  the version in its URL changes (`panel.py`'s `module_url`), and this had been left at 0.9.1 for
  several merged changes. If you don't see new panel features after an update, a manual hard
  refresh (Ctrl+Shift+R) clears the stale cached copy too.

## 0.9.1 - Dashboard raw-editor paste fix

### Fixed
- **A generated dashboard could not be pasted into a dashboard's raw configuration editor.**
  `generate_dashboard` added a top-level `title: VCC` key before `views:`; Home Assistant's raw
  editor replaces a dashboard's whole configuration and expects it to start with `views:` (after
  any comment lines), so it refused the pasted YAML. The dashboard's own title was not needed
  there anyway (the first view already carries its own title), so it is simply dropped.

## 0.9.0 - Domain renamed, drop "eurom" (unreleased)

### Breaking (unreleased)
- **Integration domain renamed** from `eurom_virtual_climate` to
  `virtual_climate_controller`, to match the display name "Virtual Climate
  Controller" from 0.8.0 (the technical domain was left unchanged then).
  Home Assistant cannot rename a config entry's domain in place, so this is
  **not** a silent upgrade: every heater needs a new config entry, and its
  entity IDs may change. Use *Export* on the old version before upgrading
  and *Restore* on the new config entry to carry over settings and learned
  data; see the README's "Upgrading from `eurom_virtual_climate`" for the
  exact steps. `validate_backup` still accepts an export made under the old
  domain, specifically for this move.
- Cleaned up remaining references to the old domain name in docs, scripts
  and the release workflow; code and docs that describe the physical Eurom
  heater itself (the only device this is tested against) are unchanged.

### Fixed in 0.9.0b3
- **Manual power on the Eurom could be overridden within seconds with Smart Heating Control in Auto.** Two causes: the room-overshoot safety ran before the hand-control check and ahead of the physical-change grouping window, so it could answer a manual stage with Off before hand control recognised it (the same class of bug as the main-branch fix in #64, now ported to develop); and SHC's periodic repeat of its own schedule unconditionally ended hand control on every repeat, silently cancelling a just-set manual stage.
- **The gear icon for Settings looked like a little sun**, not a gear; replaced with a filled gear icon with clear teeth.

### Changed in 0.9.0b3
- **Generated dashboard**: `generate_dashboard` now also shows band advice, learned advice and requested power as gauges (standard and Mushroom style), the same three values the panel's "control path now" chain already shows graphically. Band/learned advice are only included if their entity is enabled (otherwise the gauge would show "unavailable"). Tiles slightly more compact (more per row), matching the panel's current style; nothing removed.

### Fixed in 0.9.0b2
- **Restoring a backup into a freshly added heater could silently lose the
  learned data.** Restore writes the learn store, then reloads the config
  entry; unloading the old (empty, just-added) controller as part of that
  reload saved its own learned data in the background without waiting,
  which could land after the restore's write and overwrite it. Unloading
  now awaits that save instead of firing it in the background, so it
  always finishes before the reload reads the store back.

### Changed (unreleased)
- **A coarse lead sample now needs only one lag time steady (was 1.5), not three.** On a real
  installation (0.8.1b7, after the accumulation fix above) Low still took about five days to
  calibrate, because most of its real runs are 10-25 minutes and the sample itself needed 33
  minutes steady. At one lag time (22 minutes here) the heater has already reached about 63% of
  its steady lead, so the systematic shortfall stays small; any point below one lag time was
  judged too large a bias to accept just for speed. Expected effect on the same real data: about
  1.5x more coarse samples per day for a stage like this.

### Added in 0.8.1b6
- **Export and restore from the panel**: each heater's Settings tab gets a collapsed **Export**
  section with *Export control path* (the same diagnostic export that used to sit on the Control
  path tab, moved here so every export/restore action lives in one place, open to everyone),
  *Download backup* (admin only, saves settings and learned data as `vcc-backup-<heater>.json`)
  and *Restore backup* (admin only, validates the file and reloads the heater on success).
- **Settings and Learning are more compact.** Settings: each field now shows only its label,
  range and value; the explanation and its effect sit behind a small **(i)** button, the same
  pattern the Control path already uses for its calculation blocks - nothing is removed, a click
  shows it again. Learning → Heater model: the per-stage numbers table and the "what is a
  measurement?" explanation move behind their own folds; the calibration cards (value, samples,
  calibration date, sensor) stay visible as before.
- **Room picture: "power drawn" instead of a misleading "loss"**, and the room shows **"room,
  current"** once a room sensor counts towards it, not just "room, estimated". The arrows out of
  the wall no longer carry a number; the percentage sits at the heater itself as "power drawn",
  with a tooltip explaining it mixes heat loss and the room still warming up, not loss alone. The
  separate sensor dots in the picture are gone; the room circle's tooltip now lists every counted
  sensor with its weight, and the per-heater estimate without a sensor for comparison.

### Fixed in 0.8.1b7
- **Short, interrupted stage runs now add up towards a calibration too**, not only a long
  uninterrupted one. On a real installation (0.8.1b6, after the previous fix below) a heater
  cycling low/medium on and off every 5-25 minutes against its target still calibrated nothing
  after two days, because any drop to "off" - even a brief one - reset the steady-time counter
  to zero, so no single run ever reached even the lowered coarse threshold (33 minutes) on its
  own. A stage's steady time is now kept across a gap shorter than one lag time (about the same
  order as the short "off" dips band control already makes), and only reset by a longer gap or a
  genuine switch to a different stage - matching `tests/data/stage_cycling_short_bursts_20261211.json`,
  a derived version of that real cycling pattern. A long, uninterrupted run now also earns more
  than one coarse sample over time (one per 1.5 lag times), instead of just the first.
  The displayed calibration reason also no longer gets stuck on an old disturbance ("other heat
  source") once that has cleared and the real reason has become "stage not steady yet" - it was
  only being refreshed once eligible, which never happened while this bug was in the way.
- **A stage held near its target now calibrates its heater lead too.** `LeadLearner` could only
  ever learn from a *step* of the Eurom's whole-degree reading, taken once the stage had been
  steady for three lag times (~66 minutes). In normal use the room is held near its target by
  short low/medium runs, and the reading often never steps a whole degree at all - on a real
  session (`tests/data/stable_cycling_with_external_room_sensor_20261209.json`) it stayed pinned
  at one value for 2h45 of active cycling, so that stage would never have calibrated, however
  long it ran. A stage now also takes one *coarse* sample per steady run directly from the plain
  current reading, once steady for 1.5 lag times (no step needed) - up to half a degree less
  precise than a step, so it counts for less in the running average and needs several such runs
  to calibrate on its own, same as a few exact samples would. Short, interrupted cycling across
  many runs and conditions now adds up to a calibration instead of never reaching one.

### Fixed in 0.8.1b5
- **Learned outdoor-temperature bands no longer fade just from calendar time.** The per-2°C-band
  loss factor (`Learner`, used for base power) used to decay *every* band by the same 7-day
  half-life on every tick, whether or not that band was the one being measured - a band nothing
  was learned for in a while (say, a mild spell before a frost week) still lost ~95% of its
  learned weight after 30 days and >99% after 60, purely because time passed elsewhere. Each band
  now only decays - by the time since *its own* last sample - at the moment a new sample for that
  same band actually arrives, so a frost band learned in an earlier cold spell is still there,
  undamaged, the next time it's needed. Per-stage heater-lead calibration (`LeadLearner`) was
  checked for the same issue and already updates only on a genuine new sample for that stage,
  with no time-based decay at all - no change needed there.

### Added in 0.8.1b5
- **Settings and learned data export/restore**: the panel can export one heater's config entry
  options, settings and learned data (learner and heater lead) as a single file, and import it
  back with full validation before anything is applied (admin only). Besides a backup, this is
  what later lets the domain-rename phase (see the roadmap) carry a heater's state across the
  rename without reading the old domain's storage directly.
- Room picture: the dotted connection lines (heater → room, sensor → room) are now always black
  with a light halo, so they stay readable on the dark theme, where they used to nearly disappear.
- Overview: a **Calibration (room sensor)** card, shown only when a room sensor is linked, shows
  how many stages (of 3) are calibrated, which ones, and the progress of the one still being
  measured - that status already existed on the Learning tab, but not where it's seen first.

### Added in 0.8.1b4
- **Generic naming**: the integration is shown in Home Assistant, HACS and the wizard as **Virtual Climate Controller**, not "Eurom Virtual Climate" — it is meant for more than one heater brand, with a central-heating (CV) controller planned. The technical domain (`eurom_virtual_climate`) and existing entity IDs are unchanged, so existing installations keep working without any action. The "Eurom Eco" operating mode is now labelled "Eco van de kachel" / "Heater eco" for the same reason; its stored value is unchanged.
- **Heater lead on Low/Medium/High now default to 0 °C**, not the old fitted 2.3/3.5/5.9 °C. Those values came from one heater's history and, with the *reads too warm* maximum (0.8.1b3) already capping what they count for, they served no purpose except as a hidden risk: raising the maximum later without calibrating would have silently brought them back. Without a sensor or calibration there is no way to know whether, or how much, a given heater reads too warm, so VCC now assumes none. A migration resets an existing installation's Low/Medium/High to 0 once, only when all three still have the exact old factory values (a deliberately set value is left alone).
- Wording: the wizard, README and KNOWN_ISSUES now say plainly that without a room sensor VCC regulates on the Eurom's own reading, and that only a room sensor or calibration can tell you whether a heater reads too warm.
- KNOWN_ISSUES KI-19: evidence from 2026-12-08 (a reference sensor compared to the Eurom's own reading, in the room and then right next to the heater) suggests the Eurom's own sensor reads fairly accurately for where it sits, and that the rest of the room runs warmer while heating. One evening; not a hardware test.
- docs/TESTING.md: phase F split into F1 (a second sensor) and F2 (raising the intervention factor). A second sensor is required to test and release F2, not for VCC to run.


### Added after 0.8.1b3
- **Calibration is kept and used**: a stage with 3 or more samples measured with a room sensor is *calibrated*. It counts with its measured *reads too warm* (up to that value plus 0.5 °C) instead of the general maximum of 1 °C, also after the sensor is removed. The safety net trusts the calibrated part and only acts beyond it.
- **Reset learned data keeps the calibration**; a separate *Reset calibration* (page: Learning, Heater model, and websocket `panel/reset_calibration`, admins only) wipes it.
- The page shows per stage when it was calibrated and with which sensor, and for a stage that is not calibrated what it counts for at most.
- The warning *learned reads too warm above the maximum* is gone: a calibrated stage now counts in full.
- **Heat loss at the room picture**: arrows through the wall (thicker for more loss) with what the room loses now, as a part of its heaters' full power, and the learned loss per °C between inside and outside; the *Outside* card says the same in words. With nothing learned yet it is the start assumption, marked with *.
- **Room picture details**: point at, tap or focus a part of the picture for its details: a heater (reading, stage, reads too warm, its thermostat's target and control mode, status), a room sensor (value, correction, weight, whether it counts, which heater), the room (per heater what it measures and from where, the targets), outside (value, source) and the heat loss. A tap pins the details, a tap elsewhere closes them.
- **Room sensors on the wall** of the picture, with their value: only linked sensors that count and have a value (up to 4, +N for more). A linked sensor without a value is a warning above the picture instead. The dashed lines to the room are in the text colour.
- Panel state now includes `measurement.warnings`, `room_sensors` and `outdoor_entity` (the warnings did not reach the page before).
- **Settings: no more duplicate list for a heater.** The per-heater step of the wizard already showed every value on one, unpaginated screen; the separate *All settings in one list* below it repeated the same fields. That list now shows only where the wizard is paginated (the shared settings, four steps): there it still gives the full picture on one screen. The per-heater wizard field now also shows the value's range, so no detail is lost.

### Added in 0.8.1b3
- **The Eurom's reading is the truth without a room sensor**: the *reads too warm* correction (heater lead) now counts for at most 1 °C (*Maximum reads too warm*, per heater, 0 to 3 °C). With the full modelled lead (3.5 / 5.9 °C) a Eurom that reads the room correctly kept heating for hours above the target; now it stops in time.
- **Safety net**: when heating has relied on the correction for *Safety net: fade out reads too warm after* minutes (default 90; the Eurom's sensor already surely at the target, the estimate not), the correction fades out in 30 minutes and the bare reading decides. It comes back after 30 minutes off, gradually; a stage change alone does not bring it back. Three times in 24 hours raises a warning to place a second room sensor.
- **Calmer around the whole degree**: a one-degree step of the Eurom reading that flips back within a minute is ignored by the room estimate (bigger jumps are taken at once), and the correction no longer grows while the heater cools down after switching off.
- **Room sensor watch**: when every included room sensor has had no value for 5 minutes, or was removed, VCC warns (Repairs and the page) and regulates on the Eurom's reading; the warning clears when the sensor is back.
- **One sensor, one room**: the measuring options refuse a room sensor that another VCC heater already uses; a sensor shared from before is reported as an error in Repairs and on the page.
- Measurement warnings are available as `measurement.warnings` (codes `room_sensor_unavailable`, `sensor_shared`, `reads_too_warm_often`, `learned_reads_too_warm`, `safety_net_active`).
- **Learning after switching off**: a rising room in the first hour after the heater switches off no longer counts as *another heat source*. The estimate still settles then (the Eurom's sensor cools down, the heater gives off its last heat), which paused learning for an hour after every stop.
- **Calibrate with a temporary sensor**: what VCC learned about *reads too warm* per stage is kept when a room sensor is removed, and used without it. The page says so, and suggests a permanent second sensor as the better route.
- Panel: warnings from the integration (room sensor unavailable or gone, a sensor shared between rooms, the Eurom often reading much too warm) show above the room picture, with a mark in the room bar, and in the heater step of Settings. *Maximum reads too warm* and the *safety net* are in that step too.
- Panel, *Sensors*: saving a room sensor that another VCC heater already uses is refused with a clear message (one sensor, one room). The warnings *learned reads too warm above the maximum* and *safety net active* also show on the page.

### Added in 0.8.1b2
- **One view for everyone**: every tab now uses the plain style. It opens with an *In plain words* block and the main chart; the numbers and calculations sit in folded blocks below it, so nothing is lost. There is no Simple/All details switch any more.
- **Settings as a wizard**, with *All settings in one list* folded below it: the shared settings in four steps (choosing the stage, learning, safety, your own control), each value with a line on what it does, updated while you type.
- **Shared and per-heater settings**: Settings first shows what applies to all heaters (saving writes it to every heater, and a badge shows where heaters still differ), then per heater what belongs to that heater: power per stage, heater lead, lag and the hard limit on the Eurom reading.
- **Keep learning** on or off, per heater, in Controls and as a switch entity. VCC learns continuously by default (newer samples count most); off freezes what was learned and keeps using it.
- **Chart ranges** are now Last hour, 4, 6, 12 and 24 hours, plus Custom period; zoom buttons, slider, drag-to-zoom, hover and legend toggles stay.
- **Rooms**: a bar at the top lists every Home Assistant area with a heater (average room temperature, stages, number of heaters); one click switches room and every tab shows only that room's heaters. The room of a heater is the area of its VCC device, else the Eurom's. *Controls → Room* changes it (new websocket command `panel/set_area`, admins only, noted in the log).
- **Room picture** on the overview: a cutaway of the room with each heater, its reading and stage, how much it reads too warm, the estimated room, the target and outside, plus four cards (room, target, heaters, outside).
- **Learning pictures**: *Heat needed per outdoor temperature* (learned points per 2 °C band, the line VCC derives, the start assumption, Low and now), *What is a quiet period?* explained, and cards per stage for how much the Eurom reads too warm with its samples (and why 3).
- **Settings pictures**: the thresholds as a scale around the target, and the power per stage with the intervention factor as bars; both update while you type.
- **Intervention factor per heater**: it moved from the shared settings to each heater.
- Wording: "heater lead" is now **reads too warm** (NL *te warm gemeten*) on the page.
- docs/dashboard-richtlijnen.md: rules the panel follows.

![Overview with the room bar and room picture](https://raw.githubusercontent.com/wilpatat/ha-virtual-climate-controller/main/docs/images/panel-overzicht.png)
- Leren, *Heater model*: clearer text on power versus lead, and a clear warning when there is no room sensor (then VCC cannot measure the lead and the room estimate depends on the set values).

### Fixed in 0.8.1b2
- The Regelpad filed VCC's own confirmed commands ("Physical fan confirmed") under *Hand control*. Only a manual stage, hand control and changes adopted from the Eurom or its app count as hand control now.

### Changed
- **Most diagnostic sensors are removed**: the VCC sidebar page shows the same information, and better. Removed: Temperature difference, Requested power, Physical power, Remaining delay, Last decision reason, Last control action, Control strategy, Command feedback status, Physical climate entity, Last change source, Room temperature source, Block plan and Learning status.
- **Kept**, now in the device's *Diagnostic* section: Room temperature (now with its source and the sensors used as attributes), Outdoor temperature, Control status (with the last reason, action, feedback and change source as attributes) and Requested power percent. Heater lead, Band advice and Learned advice stay available but are disabled by default for new installations; existing ones keep their setting.
- The forecasts in the attributes of Requested power percent are no longer stored in the recorder (the sidebar keeps its own copy for 7 days).

### Added
- **Power per stage is a setting**: *Power on Low* and *Power on Medium*, as a percent of High (default 40 and 60 %, the Alutherm 2000). Learning control, the block planner and the advice use the heater's own values. After a big change, reset the learned data: the learned loss number is in the same percent.
- **VCC learns the heater lead per stage** when there is a room sensor: at each step of the Eurom reading, once the stage has run for three lag times, it compares the Eurom's sensor with the room. From 3 samples per stage the learned lead replaces the setting, which is now the start value. Not learned without a room sensor, under hand control or a manual stage, while off, or with another heat source. *Reset learned data* also resets these.
- The Leren tab shows per stage the power, the lead setting, what was learned (with the number of samples) and what is used.

### Added (dashboard)
- **A dashboard from standard cards**: the action *Make dashboard* (`eurom_virtual_climate.generate_dashboard`) returns a ready dashboard in YAML with your entity ids: a *Huis* view with the whole house (heaters on, average and coldest room, a table of all rooms, 24 hours of history) and a view per heater with a house picture, the thermostat, the readings and the reason in plain words. Only Home Assistant's own cards, like Smart Heating Control; `style: mushroom` uses Mushroom cards instead. See [docs/dashboard.md](docs/dashboard.md).
- **Situation** sensor per heater: Heating, At target, Too warm, Waiting, Manual stage, Hand control, Off, Eco, Passthrough, Starting or Heater unavailable, with the reason in plain words (Dutch or English) in the attribute `explanation`.
- House pictures per situation, served with the sidebar page's files.
- **Heater lead** is enabled by default for new installations; the dashboard shows it as "te warm gemeten".
- Repair issues when Home Assistant is older than 2024.10.0 (the dashboard cards need it; `hacs.json` now asks for it too) and when the Mushroom style is made without Mushroom installed.
- CI: a weekly run on the newest Home Assistant and a check for new Mushroom releases, each opening an issue when needed, and Dependabot for the actions and the test package.

### Fixed
- With more than one heater, Home Assistant sometimes failed to set up all but one of them at startup ("Overwriting panel vcc"): the heaters registered the sidebar page at the same time.

### Changed (panel)
- **Every tab lists the heaters**: the heater drop-down in the top bar is gone. Each tab shows every heater as a fold with a one-line summary; opening one shows everything that tab has for it, one heater at a time.
- **Uniform sections**: every block on every tab folds to one line with a summary, like the layers of the calculation path. *Controls* is one of them, on every tab; *Calculation path now* sits under the heater on the Control path tab.
- **Control mode explains who chooses the power**: each mode is a button with one line saying who decides the stage (VCC learning, VCC with fixed thresholds, the Eurom's own Eco, or the Eurom itself with VCC only passing on the target). The choice is made in *Controls* only; Settings no longer repeats it.
- Settings show their explanation in Dutch on a Dutch Home Assistant.
- **The chart always has a slider** under it: drag a handle to zoom in, drag the window to move it, or click to jump. Zoom buttons and *Custom period* with *Apply* stay.
- **Heater status in the page's language**: texts such as *Heating requested: high* or *Waiting for …* now show in Dutch on a Dutch Home Assistant.

### Upgrading
- The removed sensors are deleted from the entity registry automatically when the integration starts; nothing to do by hand. Their old history stays in the recorder until it is purged. If a dashboard card or automation used one of them, it shows the entity as unavailable: use the VCC page, or the attributes of Control status or Room temperature instead.
- The decision log in Home Assistant's logbook is unchanged.

## 0.8.0 - Self-learning control and sidebar panel

> **Still in test.** This is the first release in which the main functions have been tested reasonably well on real hardware, but it is not finished: development continues and behaviour can still change. Use it under supervision and keep the heater's own protection. What has and has not been tested is in [docs/TESTING.md](https://github.com/wilpatat/ha-virtual-climate-controller/blob/main/docs/TESTING.md#hardware-status-for-080) and [KNOWN_ISSUES.md](https://github.com/wilpatat/ha-virtual-climate-controller/blob/main/KNOWN_ISSUES.md).

### Highlights
- **Learning control**: VCC learns how much power the room needs and can gradually take over from band control (the *Intervention factor*, 0 % by default, so nothing changes until you raise it).
- **Room and outdoor temperature**: a room sensor group and an outdoor source, so the thermostat shows and regulates on the real room temperature.
- **A plain thermostat for Smart Heating Control**: modes Off and Auto only, fan buttons as manual power, and hand control on the Eurom itself is followed instead of fought.
- **The VCC sidebar page**: overview, the full calculation path of every decision, what was expected next to what happened, learning, sensors, settings, the link with Smart Heating Control, and a control panel per heater.

![Overview](https://raw.githubusercontent.com/wilpatat/ha-virtual-climate-controller/main/docs/images/overzicht.png)
![Regelpad with the control panel](https://raw.githubusercontent.com/wilpatat/ha-virtual-climate-controller/main/docs/images/regelpad.png)
![Verwacht en gedaan, zoomed in](https://raw.githubusercontent.com/wilpatat/ha-virtual-climate-controller/main/docs/images/verwacht.png)

*Screenshots with demo data.*

**Tested on hardware** (one Eurom with Smart Heating Control): band control, Off at the target and restart after Off, manual power, hand control on the Eurom (stage, on/off and setpoint), fan buttons in Auto, and Smart Heating Control with the dashboard. **Not yet on hardware**: learning control above 0 %, Eurom Eco and 1:1 passthrough, a full restart with a late heater, and the new control panel and sensor saving in the sidebar page.

**Upgrading from 0.7.x:** install over the old version and restart; do not remove the integration. Settings are migrated. The thermostat now offers Off and Auto (no Heat): a Heat request is taken as Auto. Learning control is the new default operating mode but behaves as band control at 0 %.

### Added
- **Learning control** operating mode, now the default. It learns the power the room needs per °C between room and outdoor, per 2 °C outdoor band, from calm 30-minute periods (7-day half-life). Periods with another heat source, or without room or outdoor values, are skipped.
- **Intervention factor** (0–100 %, default 0 %): the share of the learned advice. At 0 % the heater is switched exactly as in band control; at 100 % only the learned advice is used.
- The requested percentage is carried out in 30-minute blocks between two adjacent stages, at least 5 minutes per stage; the remainder carries over to the next block.
- **Maximum heater reading** (default 30 °C) and the room overshoot limit switch the heater off while learning control is active.
- **Reset learned values** button, and diagnostic sensors Band advice, Learned advice, Requested power percent (with the full calculation as attributes), Block plan and Learning status.
- The learned data is kept across restarts.
- `forecast` and `forecast_without` in the decision (attributes of Requested power percent): the expected room temperature every 5 minutes for the next hour, with the current intervention factor and with band control only. A rough model (one time constant of 10 hours), meant for the sidebar's "expected vs. done" view.
- Tuning settings, disabled by default: Learning response to shortfall (30 %/°C), Learning slow correction (10 %/°C/h), Heater lead on Low / Medium / High (2.3 / 3.5 / 5.9 °C) and Heater lead lag (22 min).
- Sidebar page **VCC** (all users may view): heater picker, the tabs Overzicht, Regelpad, Leren, Sensoren, Instellingen and SHC-koppeling. Overzicht shows room temperature, target, band advice, learned advice, requested power, stage, the reason of the last decision and a 24-hour chart from HA history. 
- Read-only websocket commands `eurom_virtual_climate/panel/heaters`, `/panel/state` and `/panel/subscribe` (live updates). They pass through the learning controller's `decision` data once it exists.
- Regelpad tab: the live calculation path in five soft-coloured layers (Meten, Beslissen, Mengen, Uitvoeren, Effect) with plain names, an info button and a Berekening expander per block showing the formula with current values and where each number comes from. Blocks that are off (no sensor group, no outdoor source, learning not yet active, no manual stage) stay visible, dashed and grey, marked as skipped. Below it the decisions of the past 7 days with filters (Stand, Veiligheid, SHC, Handbediening, Leren, Instellingen), each opening the calculation path of that moment, and a JSON export for diagnosis (`/panel/path`, `/panel/path/subscribe`; stored for 7 days).
- Verwacht en gedaan (Regelpad tab): every forecast of the learning controller is stored, one per block of 30 minutes or per stage change, for 7 days in its own storage file. The chart shows the real room temperature, older forecasts as grey dashed lines, the forecast from now with and without intervention, requested power next to the delivered stage, and the average forecast error after an hour (`/panel/forecasts`, `/panel/forecasts/subscribe`).
- Instellingen tab: operating mode and every number setting (limits from the number entities, grouped as learning, heater model, band control, safety and operation), with plain names and explanations. Sensoren tab: the room sensor group with live value, correction, corrected value, counts, weight and status (used, not included, no value), plus the outdoor sources. Everyone can view; only admins can change (`/panel/settings`, `/panel/set_value`, `/panel/set_operating_mode`, `/panel/set_options`). Sensor and outdoor changes are saved as the same options as Configure and reload the heater. Every change from the panel appears in the Regelpad with who made it, under the new filter Instellingen; the Regelpad keeps its history across a reload.
- Leren tab: learning status, the Eurom reading next to the room estimate, the forecast error after an hour, the learned loss factor per outdoor band with its weight and bounds, what the learned advice would request at each intervention factor (with the rough split per 30-minute block), the heater model values and the skipped periods. Admins can wipe the learned values after a confirmation (`/panel/reset_learning`).
- SHC-koppeling tab (read only): the thermostat's target and mode, other integrations that name the virtual thermostat in their configuration with their entities (otherwise "SHC niet gevonden"), the last 50 climate commands to the virtual thermostat with who sent them, and warnings when presets, fan modes or HVAC modes other than Off/Heat arrive (`/panel/shc`).
- Overzicht: admins can slide the intervention factor once the learning controller offers it.

### Changed (panel, 0.8.0)

- **The VCC page is now also in English.** It follows the language of the Home Assistant user: Dutch when that is Dutch, English otherwise, including dates and numbers. The configuration dialog and the entities already had English and Dutch.
- Instellingen and the control panel explain the selected operating mode in one line (what changes for the heater), under the clearer heading *Regeling: hoe VCC de kachel stuurt*.
- Fixed: *Geleerde waarden wissen* showed "Cannot read properties of null (reading 'reloading')". The learned values were reset anyway; only the confirmation failed. It now says *Geleerde waarden gewist*.
- Every tab starts with a fold per heater: closed it is one line (room → target, stage, operating mode, status); open it is a control panel with thermostat Off/Auto and the target, the operating mode, manual power and *Leerdata wissen* (with a confirmation), plus the links to the thermostat, the heater and both devices. The five layers of the live calculation path fold too, each with a one-line summary. Which folds are open is remembered per browser.
- Charts: Eigen periode is applied with Toepassen (with a check that the start is before the end), and the chosen dates are no longer reset while the page refreshes. Drag across a chart or use the zoom buttons to zoom in, ◀ ▶ to move, Hele periode to go back. While zoomed, a strip under the chart shows the whole period with the part in view, which you can drag.
- SHC-koppeling: the thermostat mode reads Uit or Automatisch; a Heat request is shown as Automatisch, in line with 0.8.0b8.
- Sensoren tab: adding, removing or changing a room sensor and picking an outdoor source is now saved at once, in the same options as Configure, so it is kept after a restart. Before, "Toevoegen" only changed the page until the separate Opslaan button was pressed. After saving, the panel waits for the heater to reload and shows what was saved. A button opens the integration settings.

### Fixed (0.8.0b9)
- **Turning the setpoint on the Eurom is no longer fought.** While the dial is turned, the Eurom switches to its own Auto every few seconds. On 0.8.0b8 VCC answered each time with Off (five Offs in 15 seconds when the setpoint was turned to the room temperature). VCC now waits 10 seconds after a setpoint on the Eurom, restarting on every further turn, and then regulates to the new target. The safety Offs still apply.

### Changed (0.8.0b8)
- **The thermostat offers Off and Auto only.** Smart Heating Control always picks Heat when a thermostat offers it, and switches a thermostat that is in Auto back to Heat, because for radiator valves Auto means the valve's own schedule (SHC v2.7.1, `util.heat_mode`: "heat, else auto"). That is not configurable in SHC. Without Heat, SHC switches the thermostat on with Auto, so Auto is VCC's regulation everywhere. A manual stage is a fan button or a stage set on the Eurom; hand control on the Eurom works as before. A Heat request (automation, `turn_on`) is taken as Auto; 1:1 passthrough still sends Heat to the Eurom. A stored Heat mode becomes Auto.
- A target sent by a scheduler together with the same mode no longer clears a fan stage chosen on the card; only a real mode switch or choosing Auto on the card does.

### Changed (0.8.0b7)
- **The mode stays what you chose.** A fan button (Manual power) or hand control on the Eurom no longer turns Auto into Heat; only you or Smart Heating Control change the mode. Auto with a fixed stage regulates on and off on that stage. Choosing Auto still clears a manual stage and hand control. Switching the Eurom off and on again at the device returns to the mode it had (Auto or Heat).
- **A setpoint on the Eurom ends hand control.** Changing the temperature on the device means "regulate to this": VCC takes the new target and regulates again after the stability delay (10 s), also during hand control. Live on 0.8.0b6 hand control kept running for two hours after the owner changed the setpoint.
- **A stage set by hand ends with hand control.** When hand control ends (a request on the thermostat, a setpoint on the Eurom, or the time running out), a stage that was set on the Eurom is dropped and VCC chooses the stage again. A stage chosen on the card stays. Live on 0.8.0b6 an Off stage from the device outlived hand control and VCC switched the heater off below target.
- The setting *Manual power expiry* is now called **Manual power and hand control duration**: the one local setting for both (default 120 minutes, the same as Smart Heating Control's default manual change). The entity id does not change.

### Changed (0.8.0b6)
- **Auto is back on the thermostat**, with a defined meaning: **Auto** = VCC regulates entirely by itself (automatic stage; a manual stage and hand control are cleared); **Heat** = also heats to the target, but keeps a manual stage or hand control while one is active. A manual stage or hand control turns Auto into Heat, and when it ends the thermostat returns to Auto. Smart Heating Control's Heat behaves like Auto when nothing manual is active.
- **Hand control on the Eurom**: a stage change, or switching the Eurom off or on at the device or in its app, makes VCC follow the device for the Manual power expiry time (120 minutes) instead of correcting it; only the safety Offs remain. Any request on the virtual thermostat ends it at once. A setpoint change on the Eurom alone still only moves the target and VCC keeps regulating. Live on 0.8.0b5 VCC kept switching the Eurom off while it was operated by hand.

### Fixed (0.8.0b5)
- **Setpoint on the Eurom**: only the temperature moves to the virtual thermostat; the firmware Auto that comes with it is overridden by VCC's own stage. A setpoint is treated as a firmware side effect only when it comes with an Eco/Comfort switch (0.8.0b4 ignored every setpoint within 15 seconds of any VCC command, including a real turn of the dial).
- Choosing the stage VCC itself sent earlier (for example High) on the Eurom is adopted; an "echo" of VCC's own command is only recognised within 15 seconds of it.
- **Switching the Eurom on at the device while Manual power is Off** ends the manual Off (Manual power follows the Eurom's stage, or Automatic) instead of VCC switching it off again and again.

### Changed (0.8.0b4)
- The thermostat has fan modes again: **Auto, Off, Low, Medium, High** are Manual power, so the standard thermostat card shows them as buttons. Smart Heating Control does not use fan modes; presets stay off the thermostat because SHC reads and sets presets itself.

### Fixed (0.8.0b4)
- A manual stage that got its end time at start-up did not store it, so every restart pushed the end time two hours further.
- A fan command from VCC can take the Eurom out of Eco, and its firmware then restores the Comfort setpoint (21). VCC adopted that as a new target, which Smart Heating Control sees as a manual change. A setpoint change within 15 seconds of any VCC command is now treated as a firmware side effect; turning the dial later is still adopted.

### Changed (0.8.0b3)
- **Band control (and learning control at 0 %) regulates on the room temperature the thermostat shows**, instead of the Eurom's own reading, which runs 2–6 °C ahead while heating. Before, the heater stopped when the Eurom read the target while the room was still about 2 °C colder; Smart Heating Control then saw "idle below target" and reported *Verwarmt niet: binnen tolerantie*. The overshoot limit also uses the room now.
- The **Maximum heater reading** (default 30 °C) applies in every operating mode except 1:1 passthrough.
- A change of a room sensor triggers control directly, without waiting for the next Eurom update.

### Fixed (0.8.0b3)
- On Eurom Eco the firmware sets its own setpoint (16) and stops the fan. VCC adopted that as a manual target change, which Smart Heating Control saw as a manual override. Setpoint and fan changes within 15 seconds of VCC's own preset command are now ignored as side effects.

### Changed (panel review)
- Names instead of entity ids everywhere in the panel; a click on a name opens the Home Assistant details window, and buttons lead to the Eurom and VCC device pages. Cards no longer scroll sideways; only wide tables do.
- With more than one heater the panel opens on a card per heater; the heater picker has "Alle kachels".
- Charts: period choice (6 hours, 12 hours, 24 hours, 7 days or a custom period), a cursor with all values of that moment and the decision of that moment (click to pin, then open its calculation path), lines that can be switched off in the legend, axes with units and clock times, the heater stage as a coloured band, and a one-line summary on Overzicht. Chart width follows the screen, so text stays readable on a phone.
- The Regelpad is kept for 7 days in its own storage file (a change of stage, command, status, mode or target always; changing numbers at most every 5 minutes), so older moments can be explained after a restart.
- Weather source, outdoor sensor and new room sensors are picked from lists of matching entities (by name) instead of typed, so the setting cannot be broken by a typo.
- SHC-koppeling: Smart Heating Control is recognised by its domain (`advanced_climate`) and its rooms (config subentries), and the tab says which room drives the virtual thermostat. Every change of target or mode is recorded with who caused it (user, automation or integration and the service), and kept with the commands for 7 days across restarts. Commands addressed by device or area are recognised too. A fan mode (the manual power stage) is not counted as a warning; presets and HVAC modes other than Off/Heat are.
- Panel: the HVAC mode Auto is shown as "automatisch", and decisions during hand control on the Eurom fall under the Regelpad filter Handbediening.

### Fixed (0.8.0b2)
- Switching operating modes (for example via Eurom Eco and 1:1 passthrough back to learning) could leave **Manual power** on Off without an end time, so the heater never switched on again. Passthrough no longer copies the Eurom's fan into Manual power, a manual stage always gets its expiry when VCC takes control again, and a stuck manual stage from 0.8.0b1 gets an expiry at start-up.
- After a restart the room estimate assumed the full heater lead of the running stage (room shown 2.3 °C too low when Low had only just started). The lead is now saved and restored.

## 0.7.2 - Room temperature, sensor group and outdoor temperature (alpha)

### Changed
- The thermostat's current temperature is now the room temperature as VCC sees it, to a tenth of a degree, instead of the Eurom reading. Smart Heating Control sees the room, not the warm air stream.
- Band control still regulates on the Eurom reading, so how the heater is switched does not change in this version.

### Added
- **Heater lead estimate**: the Eurom's sensor runs ahead of the room while it heats (about 2.3 / 3.5 / 5.9 °C on Low / Medium / High, lag about 22 minutes). VCC follows that lead and uses each whole-degree step of the reading as an exact moment. In the simulator the room estimate stays within 0.8 °C of the room, where the raw reading is up to 5 °C off.
- **Room sensors** (Configure / Options): pick one or more temperature sensors; per sensor choose whether it counts, its weight and a correction in °C. The room temperature is their weighted average; sensors without a value drop out, and with none left VCC uses the estimate.
- **Outdoor temperature** (Options): a weather entity first, then an outdoor sensor; the last good value is kept for at most 3 hours.
- Diagnostic sensors: Room temperature, Heater lead, Room temperature source (with the sensors used and skipped), Outdoor temperature (with source and age).
- Thermostat attributes `room_temperature_source` and `heater_reading`.

## 0.7.1 - Control core split out, replay and simulator tests (alpha)

### Fixed
- When the Eurom reported VCC's own OFF late (cloud delay), the fan-off side effect could be adopted as a manual Off stage, keeping the heater off. Fan off together with HVAC off, and HVAC off while VCC itself requested off, are no longer treated as manual changes.

### Changed
- Band control moved to `core/band.py`: pure Python without Home Assistant imports, working in percent of full power (Off 0, Low 40, Medium 60, High 100). The stage is chosen exactly as before.
- All commands to the Eurom live in `eurom.py`; all timers go through one helper that always runs them on the event loop.
- Settings storage has a version and a migration step (minor version 2). An older VCC can still read it, so rolling back keeps the settings.

### Added
- Replay test: the real Eurom readings of 2026-12-07 run through the controller and must give the same commands as 0.7.0.
- Simulator of the room and the Eurom sensor (two-node model fitted on HA history) with closed-loop scenarios: cold start, no stall, central heating.
- A fake Eurom that can report state late, and unit tests for the band adviser.

### Unchanged
- What Smart Heating Control sees, and how the heater is controlled.

## 0.7.0 - A plain thermostat for Smart Heating Control (alpha)

### Changed (breaking)
- The virtual climate entity is now a plain heating thermostat: HVAC modes **Off** and **Heat**, target temperature, turn on and turn off. Presets, fan modes and the Auto mode are no longer on the thermostat. Smart Heating Control only ever used Heat and a target temperature (live history 2026-12-06/07) and set Heat again whenever Auto was chosen.
- Auto stored by 0.6.x, or requested by internal callers, is treated as Heat. A `climate.set_hvac_mode` call with `auto` is now refused by Home Assistant.
- The **Power Control Enabled** switch is replaced by the **Operating mode** select (Band control, Eurom Eco, 1:1 passthrough). The old switch entity is removed from the entity registry.
- The virtual Eco/Comfort preset moved to Operating mode; the virtual fan mode moved to the **Manual power** select.
- `hvac_action` is Off when the thermostat is off, Heating while the Eurom reports a heating stage, and Idle otherwise.
- Target step is 0.5 °C in Band control and Eurom Eco (the target never goes to the Eurom); in passthrough it follows the Eurom.

### Added
- **Manual power expiry** (default 120 minutes): a manual stage, chosen in VCC or adopted from the Eurom, returns to Automatic after this time.
- Dutch and English translations for the new selects.
- Contract tests with a fake Smart Heating Control: only standard thermostat attributes, schedule levels, combined requests, turn on/off, Auto refused, and VCC never changing target or mode by itself.
- Tests for migrating a 0.6.3 store and for the manual power expiry.

### Unchanged
- Band control, Eco passthrough, overshoot safety, physical change detection and the 0.6.3 fixes behave as before.

## 0.6.3 - Control no longer stalls after OFF (alpha)

### Fixed
- After switching the Eurom off at the setpoint, the controller could stay idle for hours and never restart heating (observed 2026-12-07, 14:47 to 16:37). The Eurom also reports `fan_mode: off` after an HVAC off; that was grouped as a possible manual change, and the grouping timer never completed, so every evaluation stayed deferred.
- Timer callbacks in `feedback.py` are now marked `@callback`. Without it Home Assistant ran them in a worker thread, where `hass.async_create_task` raises an error, so physical change verification and command verification never ran.
- A `fan_mode: off` that follows the controller's own HVAC off is treated as a side effect, not as a manual fan override.
- A pending physical change group expires after the feedback delay plus 5 seconds, and a re-evaluation is scheduled, so control can never be blocked indefinitely.
- The virtual climate uses the standard `temperature_unit`, `current_temperature` and `target_temperature` properties (the `native_*` names are not part of the climate entity API).

### Added
- Automated tests with `pytest-homeassistant-custom-component` and a fake Eurom that mimics the observed device behavior, plus a GitHub Actions workflow (tests and hassfest).
- Installation and updates through HACS as a custom repository (`hacs.json`, HACS validation in CI).
- Brand images (icon and logo) in `custom_components/eurom_virtual_climate/brand/`. Home Assistant 2026.3 and later shows them for the integration; older versions ignore the folder.
- GitHub releases are created automatically from this changelog when the version in `manifest.json` changes on `main`.

### Validation status
- Tests pass against Home Assistant 2026.2.3 in the test harness.
- Hardware check on 2026-12-07 (20:02 to 20:32): heating restarted on its own twice after OFF at the setpoint, without changing the HVAC mode.

## 0.6.2 - Standard climate interface consistency (alpha)

### Changed
- Public HVAC Off / Auto / Heat is never derived from the physical Eurom; Heat and Auto both permit the internal power regulation.
- A combined `climate.set_temperature` call with `temperature` and `hvac_mode` is applied as one virtual update and one evaluation.
- `hvac_action` uses the physical `hvac_action` when reported, otherwise an estimate from fan and command.
- Extra attributes: `control_strategy`, `heating_permitted`, `physical_hvac_mode`, `heating_feedback_source`.

### Validation status
- Python syntax and isolated service tests only. Not validated on hardware or with Smart Heating Control.

## 0.6.0 - Grouped physical changes and startup coordination (alpha)

### Added
- A grouped physical-change collector: changes observed during the configurable feedback window (2 seconds by default) are verified together.
- Per-property command records, with pending/confirmed/not-confirmed reporting, supersession and time-bounded echo filtering.
- Explicit wait for Home Assistant startup (`homeassistant_started`), or immediate startup path if HA is already running.
- A fixed 1.5-second debounce for normal setting-triggered reevaluations. Settings are persisted immediately.
- Explanatory setting descriptions in entity attributes.
- A diagnostic sensor exposing the linked physical climate entity ID, plus a standard dashboard navigation example in the packaged README.

### Changed
- Physical setpoint changes can update the virtual target without changing virtual HVAC or Eco/Comfort.
- Independent physical fan changes can be adopted as virtual fan overrides; fan changes grouped with a setpoint change are treated as possible firmware side effects.
- Physical Auto/Heat transitions do not automatically change virtual HVAC. A verified external physical Off can switch the virtual climate Off.
- Normal control reevaluations are deferred while a physical change group is pending; immediate safety OFF remains prioritized.
- Unconfirmed non-OFF commands use a delayed retry path; the existing OFF retry path is retained.

### Preserved
- Power Control Enabled ON/OFF behavior, Comfort power bands, Eco passthrough, hysteresis, stability delay and software OFF/overshoot cutoff.
- Existing integration domain (`eurom_virtual_climate`), entity unique IDs and stored settings.

### Validation status
- Python syntax checks and simulated grouped-change cases were performed.
- **Not yet validated on the physical Eurom or with Smart Heating Control after upgrading to 0.6.0.**

## 0.5.2 - Feedback diagnostics
- Explicit accepted/rejected/error outcomes for physical-change candidates.
- Improved debounce timer handling and verification logging.

## 0.5.1 - HVAC mapping guard
- Prevent physical `heat`/`auto` transitions from being interpreted as virtual HVAC mode changes in custom power control.

## 0.5.0 - Physical change monitor
- Introduced per-property command feedback and candidate external-change detection.
- Added feedback delay and physical override controls.

## 0.4.4 - OFF feedback and temperature step
- OFF requests, HA state confirmation and a 10-second retry interval.
- Virtual temperature step and limits sourced from physical entity attributes.

## 0.4.3 - Reduced physical commands
- Stopped physical setpoint writes in custom power mode after observing Auto-mode side effects.

## 0.4.2 - Power Control Enabled
- Added switch between one-to-one mirror and custom power control.

## 0.4.1 - Startup and overshoot
- Initial reconciliation and overshoot cutoff, later refined.

## 0.4.0 - Fan override and logging
- Added virtual fan Auto/Off/Low/Medium/High and Basis/Detail/Debug.

## 0.3.0 - Eco and Comfort
- Added virtual HVAC Auto/Heat and Eco passthrough.

## 0.2.0 - Power bands
- Added thresholds, hysteresis, stability delay and diagnostics.

## 0.1.0 - Virtual wrapper
- Initial one-to-one climate wrapper.
