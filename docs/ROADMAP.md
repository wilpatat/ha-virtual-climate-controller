# Roadmap

Phases that are agreed but not started yet, so expectations are set before
work on them begins. Finished releases are in [`CHANGELOG.md`](../CHANGELOG.md).

## Setpoint thermostats (central heating)

Design agreed, not started: see [`docs/design/setpoint-thermostats.md`](design/setpoint-thermostats.md)
for how a setpoint-only thermostat (Heat/Off plus a target, no stages; the first case is a Tado
thermostat via Matter) joins fan-mode heaters under VCC. Starts **after** the domain rename below.

## Generic fan-mode control

Make the band/learning/block control that is now Eurom-specific as device-independent as
practical, on the fixed assumption that every fan-mode heater has the same four stages in the
same ratio (0/40/60/100 %). See the same design document as the setpoint phase above.

## Rename the integration domain (drop "eurom")

The integration's domain is `eurom_virtual_climate`. The name predates
support for other brands and no longer fits where VCC is heading. Renaming
it is a **separate phase**, not part of the settings export/import work
below, and has not started.

Renaming only the `custom_components/eurom_virtual_climate` folder is **not
enough**: Home Assistant keys a config entry, and every one of VCC's
storage files (settings, learned data, decision log, forecasts, SHC watch),
by the domain string. A folder rename alone leaves the old config entry and
storage behind under the old domain and starts the new folder with nothing
configured — effectively a fresh install that has lost its settings and
learned data.

The migration needs to, for each existing config entry:
1. Create a new config entry under the new domain with the same data/options.
2. Carry over the settings and learned data (now possible without new code,
   by piping an [export](#settings-and-learned-data-export-restore) of the
   old entry into an import on the new one).
3. Remove the old config entry and its storage files, and the entity
   registry entries under the old domain (so existing automations and
   dashboards need their entity IDs updated — this is a breaking change for
   users, to be called out clearly in the release notes).

Until this phase starts, the domain stays `eurom_virtual_climate`.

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
