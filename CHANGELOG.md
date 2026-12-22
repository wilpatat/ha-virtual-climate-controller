# Changelog

Experimental development history. No stable release has been declared. Entries describe implemented code, not guaranteed device behavior.

Each `## <version>` section becomes the release notes of the GitHub release `v<version>`. Home Assistant and HACS show those notes under "Read release announcement".

## 0.10.0 - Setpoint/CV-zone backends, per-device panel icons (unreleased)

### Added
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
- **Sensor pickers**: every entity picker in the panel shows matching entities only (domain and
  device class), with a suggestion on top from the integration's own entity key, and always a
  "show all sensors" option. No fixed entity ids.

### Changed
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

- **Upgrading from 0.9.x keeps the learned data**: a room (new in 0.10.0) without learned data of
  its own now starts from what its heaters already learned, instead of from nothing.
