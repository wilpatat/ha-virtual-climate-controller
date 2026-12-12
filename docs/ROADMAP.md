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

Requested for the 0.8.1b5 release, not done as part of it: the README (installation,
first setup, operating modes, learning control, settings, diagnostics, device
compatibility, safety) has grown section by section across many releases and is due a
substantial rewrite - not just new bullets, but a pass over structure, wording and
screenshots so it reads as one coherent document for a new user, not a changelog of
features bolted on over time. Where a chart or picture would help explain what VCC
does (learning, the room picture, forecast), use real captured data from
`tests/data/` - with names and IDs already stripped - instead of a generic demo, so
screenshots show real behaviour. Deliberately not rushed into this release; a
dedicated pass follows.

## Direction, not yet planned

- Coordination between multiple controlled heat sources (a heater, central heating, radiator
  valves) in the same room: relevant once radiator valves (TRVs) are added.
- Anticipation/pre-heating on the central-heating setpoint as its own learning model (the first
  version may also just pass the setpoint through 1:1).
