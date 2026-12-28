[← Developer documentation index](README.md)

# Export and restore

Implemented in `backup.py`. For how to use this from the panel, see the README's
[Export and restore](../user/export-and-restore.md#export-and-restore) section and the [upgrade
guide](../user/upgrading-from-eurom-virtual-climate.md#upgrading-from-eurom_virtual_climate) that relies on it.

```mermaid
flowchart LR
    Export["export_backup(ctrl)"] --> Obj["backup object:\nbackup_major, domain, heater_entity, name,\noptions, settings, learned"]
    Obj --> File["Downloaded as JSON\n(panel_settings.py: ws_export_settings)"]
    File -->|later, same or re-added heater| Import["ws_import_settings"]
    Import --> Validate["validate_backup(data)"]
    Validate -->|problems found| Refuse["Refused, heater unchanged"]
    Validate -->|empty list| Apply["import_backup(hass, ctrl, data)"]
    Apply --> Reload["Config entry reload\n(or options update if\nroom/outdoor sources changed)"]
```

## What's in a backup

`export_backup(ctrl)` builds a single JSON-able object:

- `backup_major`: the schema version (currently 1); bumped only for a breaking change in shape.
- `domain`: the integration domain the backup was made from.
- `heater_entity`, `name`: which physical heater this backup belongs to.
- `options`: config entry options (empty since 0.10.0: room sensors are a room setting, the outdoor source is the house's).
- `room`: the room settings of the device's room (`room_settings.py`): strategy, keep learning, intervention factor,
  house priority, room power limit and room sensors. Restoring on a device that shares its room asks whether these
  overwrite the room; an older backup without this block still restores (its values are read from `settings`/`options`).
- `settings`: target, mode, preset, fan, log level, `power_control_enabled`,
  `physical_override_enabled`, `fan_expires`, and every tunable
  value from `ctrl.values` (the settings in [settings.md](settings.md)).
- `learned`: the `Learner` dict (room heat-loss per outdoor band), the heater-lead snapshot, and
  the `LeadLearner` dict (learned lead per stage).

## Validation

`validate_backup(data)` returns a list of problems; an empty list means the backup can be
imported. It checks:

- `backup_major` matches exactly.
- `domain` is either the current domain or one of `LEGACY_DOMAINS` (currently
  `eurom_virtual_climate`) — this is what lets a pre-0.9.0 export be restored onto a freshly
  re-added heater during the [domain-rename upgrade](../user/upgrading-from-eurom-virtual-climate.md#upgrading-from-eurom_virtual_climate).
- The shape and type of `options`, `settings` and `learned`.
- Every enum value (mode, preset, fan, strategy) is one VCC actually recognises.
- Every tunable setting is numeric and within a sane range.
- The target temperature is within range.

A backup that fails any of these checks is refused *unchanged* — nothing is written, and the
heater keeps whatever it already had.

## Applying a restore

`import_backup(hass, ctrl, data)` re-validates (never trusting that the caller already did),
writes the `SettingsStore` and the learning `Store` directly, and updates the in-memory
controller's `learner` and `lead_learner` objects immediately so a save already in progress can't
overwrite what was just restored. It then either triggers a config-entry options update (when the
room sensors or outdoor sources in the backup differ from the current ones, which itself reloads
the entry) or reloads the config entry directly.

`panel_settings.py`'s `ws_export_settings`/`ws_import_settings` (websocket commands
`panel/export_settings`/`panel/import_settings`) are the admin-only backup/restore actions behind
the Instellingen panel's *Export*/*Restore* buttons. The Instellingen panel's same Export section also
has *Regelpad exporteren* (English: *Export control path*), open to every user. It is a separate JSON file
(`panel/export_capture` in `panel_ws.py`): the current state and the logged decisions of one device,
for a bug report or as test data, not this settings/learned-data backup. It goes through
`core/anonymize.py` first, which removes names, users, entity ids, entry ids and addresses; the
numbers stay. `scripts/add_testdata.py` keeps such a file in `tests/data/`.
