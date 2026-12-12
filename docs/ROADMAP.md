# Roadmap

Phases that are agreed but not started yet, so expectations are set before
work on them begins. Finished releases are in [`CHANGELOG.md`](../CHANGELOG.md).

## Setpoint thermostats (central heating)

Design agreed, not started: see [`docs/design/setpoint-thermostats.md`](design/setpoint-thermostats.md)
for how a setpoint-only thermostat (Heat/Off plus a target, no stages; the first case is a Tado
thermostat via Matter) joins fan-mode heaters under VCC. The domain rename below is done, so this can start.

## Generic fan-mode control

Make the band/learning/block control that is now Eurom-specific as device-independent as
practical, on the fixed assumption that every fan-mode heater has the same four stages in the
same ratio (0/40/60/100 %). See the same design document as the setpoint phase above.

## Rename the integration domain (drop "eurom")

Done. The domain is now `virtual_climate_controller` (was
`eurom_virtual_climate`). Home Assistant cannot rename a config entry's
domain in place, so this is not a silent upgrade: each heater needs a new
config entry, carried over with the existing
[export/restore](#settings-and-learned-data-export-restore) feature, and
its entity IDs may change. See the README's "Upgrading from
`eurom_virtual_climate`" section for the steps, and the changelog for this
release for the breaking-change notice.

## Settings and learned data export/restore

Done. `backup.py` exports one heater's config entry options, settings and
learned data as a single JSON-able object (`panel/export_settings`,
`panel/import_settings`, admin only), validated on import. This both gives
users a way to back up and restore a heater, and gives the domain-rename
phase above a way to carry a heater's state across the rename without
needing code that can read the old domain's storage.

## Move the export button

The export/restore action on the panel moves to Settings, as its own "Export" section; tracked in
a separate thread.

## Dashboard clarity pass, data retention, external-sensor calibration visibility

Tracked separately; see the project thread for the current state of each.

## README overhaul

Done for 0.9.0: the README was restructured (what it is, HACS install, first setup,
day-to-day use, the sidebar panel, learning control, the dashboard, upgrading from
`eurom_virtual_climate`, troubleshooting) with screenshots captured from the local
test Home Assistant instead of the old, now out-of-date ones.

## Direction, not yet planned

- Coordination between multiple controlled heat sources (a heater, central heating, radiator
  valves) in the same room: relevant once radiator valves (TRVs) are added.
- Anticipation/pre-heating on the central-heating setpoint as its own learning model (the first
  version may also just pass the setpoint through 1:1).
- **Future request: multi-zone central heating via OpenTherm.** See
  [`docs/design/cv-ketelsturing-opentherm.md`](design/cv-ketelsturing-opentherm.md) for the
  researched design: multiple central-heating zones (radiator valves) combined into one boiler
  setpoint via an OpenTherm gateway, with the existing central-heating thermostat as physical
  fallback. Comes after the single-thermostat setpoint phase above. This is a future request, not
  an agreed build: hardware for it has been ordered, but implementation has not started and would
  get its own branch when picked up.
- **Several heaters in one room.** One target per room (the heaters in one area follow each
  other's target); sharing a room sensor within a room (today one sensor belongs to one VCC
  heater; sharing across different areas stays refused); learning the room's heat loss with all
  its heaters together instead of per heater; and, with little demand, one heater heating first
  with the others joining when it is not enough.
