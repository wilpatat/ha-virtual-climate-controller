# Roadmap

Where VCC stands and what comes next. What changed per version is in
[`CHANGELOG.md`](../CHANGELOG.md); the step-by-step build plan for the panel and the road to
1.0 is kept with the owner. Updated 24 December 2026 (release 0.10.0).

## Done

- **Domain rename** (0.9.0): `eurom_virtual_climate` became `virtual_climate_controller`; each
  heater moves over with export/restore. See the README's "Upgrading from
  `eurom_virtual_climate`".
- **Export and restore** (0.9.0): one heater's settings, sources and learned data as one
  validated JSON file.
- **Setpoint thermostats and central-heating zones** (0.10): besides fan-mode heaters, VCC
  controls a thermostat that only takes Heat/Off and a target, and a central-heating zone of one
  or more radiator valves. Design: [`design/setpoint-thermostats.md`](design/setpoint-thermostats.md).
- **Generic fan-mode control** (0.10): band, learning and block control work for any heater with
  Low/Medium/High; the share of High per stage is a setting (default 40/60/100 %).
- **Rooms** (0.10): devices in one Home Assistant area share one target, the room's sensors and
  what the room has learned; *Room priority* decides which device delivers first, and the
  devices in a room are filled by priority.
- **House power limit** (0.10): watts per heater, a maximum per room and for the house, and the
  order in which heaters step down (*House priority*). With a P1 meter the rest of the house
  counts too, with a hold before stepping up and a fallback when the reading drops out.
- **Learning fixes** (0.10): a room on a frost target no longer learns "no heat needed"; rooms
  that only learned zeros start again once, at the first start after the update; the control
  path store is about half its old size.
- **New panel** (0.10): House page (network, charts, central heating, hot water, electric
  heating, settings), a page per room, NL/EN, one set of colours, keyboard support.
- **Setup wizard and system backup** (0.10): add, change or remove a device in the panel with
  checks on valid combinations; the whole system in one backup file.
- **Central heating, read-only** (0.10): OpenTherm Gateway boiler data, the SAT control loop per
  house and per room, hot water today, gas split between heating and hot water.

## Before 1.0

- **Test in a real house**: the owner's own Home Assistant with the OpenTherm Gateway and SAT
  shown one-to-one (read only), and the electric heater control validated again there, including
  the house power limit with the real P1 meter. The local test Home Assistant has mocks for all
  of this, but not real heating behaviour.
- **Release path**: feature PRs go to `develop`; a beta (for example 0.10.0b10) is a pre-release
  from `develop`; the final release goes from `develop` to `main` with a merge commit (not squash),
  see [`RELEASING.md`](RELEASING.md).
- **Checklist pass**: the whole panel against [`dashboard-richtlijnen.md`](dashboard-richtlijnen.md)
  in Dutch and English, on desktop and phone. Checked on 24 December: the Huis and room pages at
  1530 px, 1280 px and 375 px (no overflow). Not yet checked: the English text and the button
  style in detail.

## After 1.0

- **VCC drives central heating per room.** VCC hands a target per room to SAT, which turns the
  rooms into one boiler setpoint via the OpenTherm Gateway; the existing central-heating
  thermostat stays the physical fallback. Researched design:
  [`design/cv-ketelsturing-opentherm.md`](design/cv-ketelsturing-opentherm.md). Open point there:
  SAT's own multi-area mode versus a VCC aggregator.
- **Mixed devices in one room.** A backend that combines a radiator valve and an electric heater
  in one room as one control loop, instead of two devices
  that only share a target.
- **Anticipation on central heating**: pre-heating learned per room, so a room is warm at the
  scheduled time instead of starting then.

## Direction, not planned

- Per-heater power measurement (a smart plug) instead of the watts from the rating plate.
- Removing the old `vcc-panel.js` from the repository once the new panel has run through a
  release (it is no longer loaded).
