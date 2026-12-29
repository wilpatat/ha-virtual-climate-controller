"""Export and restore of one heater's settings and learned data.

The export is a plain JSON-able dict, not a HA Store: it is meant to leave
the integration (download, re-import after a reinstall, or a move to a new
domain name). Only the major version gates compatibility; an unknown field
is ignored on import, the same policy as storage.py's Store migration.

This is also the migration path for the domain rename from
`eurom_virtual_climate` to `virtual_climate_controller`: renaming the
integration's folder alone drops the config entry and every Store file,
because both are keyed by the domain string. There is no in-place config
entry migration across domains, so a heater is exported under the old
domain, the old config entry removed, a new one created under the new
domain, and the export imported into it. LEGACY_DOMAINS lets
validate_backup accept such an old export.
"""
from __future__ import annotations

from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import CONF_FLOOR_HEATING, CONF_OUTDOOR_SENSOR, CONF_OUTDOOR_WEATHER, CONF_ROOM_SENSORS, DEFAULTS, DOMAIN
from .controller import MANUAL_POWERS, public_mode
from .core.learn import Learner
from .core.measure import LeadLearner
from . import room_settings as rs
from .house import async_get_house
from .storage import SettingsStore

BACKUP_MAJOR = 1
SYSTEM_MAJOR = 1
# House settings a system backup carries and restores. Not "hot_water" (today's running
# count, not a setting) - the rest is what House.ensure_loaded reads back.
HOUSE_KEYS = ("outdoor_weather", "outdoor_sensor", "p1_power_sensor", "gas_sensor", "hot_water_flow_sensor",
              "water_meter_sensor", "boiler", "sat_climate", "supply_temp_sensor", "return_temp_sensor",
              "gas_per_liter_hot_water", "gas_kwh_per_m3", "max_power_watts", "reserve_watts", "hidden_phases", "gas_max_m3h", "gas_other_appliances", "radiators_no_valve",
              "radiator_sensors")
LEGACY_DOMAINS = ("eurom_virtual_climate",)

PRESETS = ("comfort", "eco")
STRATEGIES = ("learning", "band")


def backup_room(data) -> dict:
    """The room settings (room_settings.py) a backup carries, normalized: its "room" block
    (since 0.10), or - an older backup - the same values from its settings and options.
    Only the keys it has. ValueError for a value that cannot be one."""
    block = data.get("room")
    if isinstance(block, dict):
        source = block
    else:
        settings = data.get("settings") or {}
        options = data.get("options") or {}
        source = {key: settings[key] for key in rs.ROOM_KEYS if key in settings}
        if CONF_ROOM_SENSORS in options:
            source[CONF_ROOM_SENSORS] = options[CONF_ROOM_SENSORS]
    return {key: rs.normalize(key, source[key]) for key in rs.ROOM_KEYS if key in source}


def export_backup(ctrl):
    """Everything needed to recreate this heater's settings and learned state.

    "learned" already carries the room's own shared values too when this
    device belongs to one (ctrl.learner is that shared Learner, see
    room.py) - but only in memory until the room's own save interval; see
    import_backup's explicit room.save_learner() for why that is not
    enough on its own. "house" is the one house-wide setting (fase 4d) -
    not any one device's own, so it is captured once per export, same as
    every device would show the same value. "room" is the device's room settings
    (room_settings.py) at the time of the export, kept apart from its own "settings": the
    room keeps them, so a restore asks whether they overwrite the room's.
    """
    house = ctrl.hass.data.get(f"{DOMAIN}_house")
    return {
        "backup_major": BACKUP_MAJOR,
        "domain": DOMAIN,
        "exported_at": dt_util.utcnow().isoformat(),
        "heater_entity": ctrl.source,
        # All valves of a zone (heater_entity is only the first) and the floor icon.
        "zone_entities": list(ctrl.zone_entities) if getattr(ctrl, "zone_entities", None) else None,
        "floor_heating": bool(getattr(ctrl, "floor_heating", False)),
        "name": ctrl.name,
        "options": {},
        "room": rs.clone(ctrl.room_settings),
        "house": {
            "outdoor_weather": house.outdoor_weather if house else None,
            "outdoor_sensor": house.outdoor_sensor if house else None,
        },
        "settings": {
            "target": ctrl.target,
            "mode": ctrl.mode,
            "preset": ctrl.preset,
            "fan": ctrl.fan,
            "log_level": ctrl.log_level,
            "power_control_enabled": ctrl.power_control_enabled,
            "physical_override_enabled": ctrl.physical_override_enabled,
            "fan_expires": ctrl.fan_expires.isoformat() if ctrl.fan_expires else None,
            "deviating": bool(getattr(ctrl, "deviating", False)),
            "room_target": getattr(ctrl, "room_target", None),
            "learned_power": getattr(ctrl, "learned_power", None),
            "manual_off_works": True,  # see Controller.restore
            **ctrl.values,
        },
        "learned": {
            **ctrl.learner.to_dict(),
            "heater_lead": ctrl.measurement.lead_snapshot(),
            "lead_learned": ctrl.measurement.lead_learner.to_dict(),
        },
    }


def validate_backup(data):
    """List of problems with `data` as a backup; empty means it can be imported."""
    errors = []
    if not isinstance(data, dict):
        return ["Geen geldig backupbestand (geen JSON-object)"]
    major = data.get("backup_major")
    if major != BACKUP_MAJOR:
        errors.append(f"Onbekende backupversie {major!r}, verwacht {BACKUP_MAJOR}")
        return errors  # the rest of the shape cannot be trusted either
    if data.get("domain") not in (DOMAIN, *LEGACY_DOMAINS):
        errors.append(f"Backup is van integratie {data.get('domain')!r}, niet {DOMAIN!r}")

    options = data.get("options")
    if not isinstance(options, dict):
        errors.append("'options' ontbreekt of is geen object")
    else:
        for sensor in options.get(CONF_ROOM_SENSORS, []) or []:
            if not isinstance(sensor, dict) or not str(sensor.get("entity_id", "")).startswith("sensor."):
                errors.append(f"Ongeldige kamersensor: {sensor!r}")
        weather = options.get(CONF_OUTDOOR_WEATHER)
        if weather is not None and not str(weather).startswith("weather."):
            errors.append(f"Ongeldige buiten-weerentiteit: {weather!r}")
        outdoor_sensor = options.get(CONF_OUTDOOR_SENSOR)
        if outdoor_sensor is not None and not str(outdoor_sensor).startswith("sensor."):
            errors.append(f"Ongeldige buitensensor: {outdoor_sensor!r}")

    house = data.get("house")
    if house is not None and not isinstance(house, dict):
        errors.append("'house' is geen object")
    elif isinstance(house, dict):
        weather = house.get("outdoor_weather")
        if weather is not None and not str(weather).startswith("weather."):
            errors.append(f"Ongeldige buiten-weerentiteit (huis): {weather!r}")
        outdoor_sensor = house.get("outdoor_sensor")
        if outdoor_sensor is not None and not str(outdoor_sensor).startswith("sensor."):
            errors.append(f"Ongeldige buitensensor (huis): {outdoor_sensor!r}")

    settings = data.get("settings")
    if not isinstance(settings, dict):
        errors.append("'settings' ontbreekt of is geen object")
    else:
        try:
            public_mode(settings.get("mode", "off"))
        except ValueError:
            errors.append(f"Ongeldige modus: {settings.get('mode')!r}")
        if settings.get("preset") not in PRESETS:
            errors.append(f"Ongeldig preset: {settings.get('preset')!r}")
        if settings.get("fan") not in MANUAL_POWERS:
            errors.append(f"Ongeldige stand: {settings.get('fan')!r}")
        if "strategy" in settings and settings.get("strategy") not in STRATEGIES:
            errors.append(f"Ongeldige werkwijze: {settings.get('strategy')!r}")
        for key in DEFAULTS:
            if key in settings:
                try:
                    float(settings[key])
                except (TypeError, ValueError):
                    errors.append(f"Instelling {key} is geen getal: {settings[key]!r}")
        try:
            target = float(settings.get("target"))
        except (TypeError, ValueError):
            errors.append(f"Ongeldige doeltemperatuur: {settings.get('target')!r}")
        else:
            if not 0 <= target <= 40:
                errors.append(f"Doeltemperatuur buiten bereik: {target}")

    zones = data.get("zone_entities")
    if zones is not None and not (isinstance(zones, list) and all(str(z).startswith("climate.") for z in zones)):
        errors.append("'zone_entities' is geen lijst met kranen")
    if isinstance(settings, dict):
        power = settings.get("learned_power")
        if power is not None and not (isinstance(power, dict) and (power.get("watts") is None
                                                                   or isinstance(power.get("watts"), (int, float)))):
            errors.append("'settings.learned_power' is ongeldig")

    learned = data.get("learned")
    if learned is not None and not isinstance(learned, dict):
        errors.append("'learned' is geen object")
    elif isinstance(learned, dict):
        if "sums" in learned and not isinstance(learned["sums"], dict):
            errors.append("'learned.sums' is geen object")
        if "lead_learned" in learned and learned["lead_learned"] is not None and not isinstance(learned["lead_learned"], dict):
            errors.append("'learned.lead_learned' is geen object")

    if data.get("room") is not None and not isinstance(data.get("room"), dict):
        errors.append("'room' is geen object")
    elif not errors:
        try:
            backup_room(data)
        except (TypeError, ValueError) as err:
            errors.append(f"Ongeldige ruimte-instelling: {err}")

    return errors


def _within_limits(settings):
    """A restored setting stays within what can be set by hand."""
    from .number import SPECS  # number imports the controller, which imports this module
    for key, value in settings.items():
        if key in SPECS:
            low, high = SPECS[key][1], SPECS[key][2]
            try:
                settings[key] = min(float(high), max(float(low), float(value)))
            except (TypeError, ValueError):
                pass


async def import_backup(hass, ctrl, data, room=True, room_learned=True):
    """Apply a validated backup and reload the heater so it takes effect.

    The backup's room settings (backup_room) go where the room keeps them: into this
    device's own store when it is a room of one, into its room's store when it is in an
    area - the latter only with room=True (the panel asks when others share the room).
    Raises ValueError (with every problem joined on one message) if `data`
    does not pass validate_backup.
    """
    errors = validate_backup(data)
    if errors:
        raise ValueError("; ".join(errors))

    room_values = backup_room(data)
    settings = {k: v for k, v in data["settings"].items() if k not in rs.ROOM_KEYS}
    # An older backup lacks the settings added since (the power on High, priorities, a measured
    # power): what this heater has now stays. Without this a restore silently took the heater
    # out of the power limit.
    if settings.get("learned_power") is None:
        settings.pop("learned_power", None)  # nothing learned in the file: keep what is here
    settings = {**ctrl.values, "learned_power": ctrl.learned_power, **settings}
    if ctrl.room is None:
        # A room of one: its room settings are stored with its own (room_settings.py).
        settings.update({**rs.clone(ctrl.room_settings), **rs.clone(room_values)})
    elif room and room_values:
        await ctrl.room.set_settings(hass, room_values)
    if ctrl.room is not None:
        ctrl.room.forget_target()  # the restored devices say what the target is
    _within_limits(settings)
    settings["guards"] = ctrl.measurement.guard_state()
    settings_store = SettingsStore(hass, ctrl.entry.entry_id)
    await settings_store.async_save(settings)

    learned = data.get("learned")
    if learned is not None and not room_learned:  # only this device's own calibration
        ctrl.measurement.saved_lead = learned.get("heater_lead")
        ctrl.measurement.lead_learner = LeadLearner.from_dict(learned.get("lead_learned"))
    elif learned is not None:
        learn_store = ctrl._learn_store or Store(hass, 1, f"{DOMAIN}_{ctrl.entry.entry_id}_learned")
        await learn_store.async_save(dict(learned))
        # The reload below unloads the current controller first, which saves
        # its own (still pre-restore) in-memory learner over whatever is on
        # disk. Update it here too, so that save writes back the restored
        # values instead of clobbering them. If this device belongs to a
        # room, its learner is shared (see room.py): the restored values
        # become that room's values too, not just this device's own backup.
        ctrl._own_learner = Learner.from_dict(learned)
        ctrl.learner = ctrl._own_learner
        if ctrl.room is not None:
            ctrl.room.learner = ctrl._own_learner
            for member in ctrl.room.members:
                member.learner = ctrl.room.learner
            # Without this, the room's own separate Store (room.py) keeps its
            # old value until the next periodic save - a restart right after
            # this import would silently undo it.
            await ctrl.room.save_learner(hass)
        ctrl.measurement.saved_lead = learned.get("heater_lead")
        ctrl.measurement.lead_learner = LeadLearner.from_dict(learned.get("lead_learned"))

    options = data.get("options") or {}
    house_data = data.get("house")
    if house_data is not None or options.get(CONF_OUTDOOR_WEATHER) or options.get(CONF_OUTDOOR_SENSOR):
        house = await async_get_house(hass)
        weather = (house_data or {}).get("outdoor_weather")
        sensor = (house_data or {}).get("outdoor_sensor")
        if not (weather or sensor):
            # An older backup with the device's own outdoor source: every room takes the
            # house's now (bouwplan V20), so that source becomes the house's.
            weather, sensor = options.get(CONF_OUTDOOR_WEATHER), options.get(CONF_OUTDOOR_SENSOR)
        # A backup of one heater may come from elsewhere or from before a rename: it may not
        # replace a source that works here by one that does not exist (the whole house would be
        # left without an outdoor temperature).
        works = any(hass.states.get(e) for e in (house.outdoor_weather, house.outdoor_sensor) if e)
        brings = any(hass.states.get(e) for e in (weather, sensor) if e)
        if (weather or sensor or house_data is not None) and (brings or not works):
            house.outdoor_weather, house.outdoor_sensor = weather or None, sensor or None
            await house.save(hass)

    new_options = dict(ctrl.entry.options)
    for key in (CONF_ROOM_SENSORS, CONF_OUTDOOR_WEATHER, CONF_OUTDOOR_SENSOR):
        new_options.pop(key, None)  # the room's and the house's now, not the device's
    if new_options != dict(ctrl.entry.options):
        hass.config_entries.async_update_entry(ctrl.entry, options=new_options)
    floor = data.get("floor_heating")
    if isinstance(floor, bool) and floor != bool(ctrl.entry.data.get(CONF_FLOOR_HEATING, False)):
        hass.config_entries.async_update_entry(ctrl.entry, data={**ctrl.entry.data, CONF_FLOOR_HEATING: floor})
    await hass.config_entries.async_reload(ctrl.entry.entry_id)


# --- The whole system in one file (2026-12-22, op verzoek van de eigenaar) -------------
# The house's own settings plus every device's export_backup() above, each with the name of
# its HA area so a restore elsewhere (or the wizard) can put it back in the right room. The
# per-device part stays exactly the single-device format, so one entry of a system backup
# can also be restored on its own.

async def export_system(hass):
    from homeassistant.helpers import area_registry as ar

    house = await async_get_house(hass)
    areas = ar.async_get(hass)
    devices = []
    for ctrl in hass.data.get(DOMAIN, {}).values():
        room = getattr(ctrl, "room", None)
        area = areas.async_get_area(room.area_id) if room is not None else None
        devices.append({**export_backup(ctrl), "area_name": area.name if area else None,
                        "backend_kind": getattr(ctrl, "backend_kind", None)})
    devices.sort(key=lambda d: ((d.get("area_name") or "~"), d.get("name") or ""))
    house_data = house._data()
    return {
        "system_major": SYSTEM_MAJOR,
        "domain": DOMAIN,
        "exported_at": dt_util.utcnow().isoformat(),
        "house": {key: house_data.get(key) for key in HOUSE_KEYS},
        "devices": devices,
    }


def validate_system(data):
    """List of problems with `data` as a system backup; empty means it can be imported."""
    if not isinstance(data, dict):
        return ["Geen geldig backupbestand (geen JSON-object)"]
    if data.get("system_major") != SYSTEM_MAJOR:
        if "backup_major" in data:
            return ["Dit is de backup van één apparaat - zet die terug bij de instellingen van dat apparaat"]
        return [f"Onbekende systeembackup-versie {data.get('system_major')!r}, verwacht {SYSTEM_MAJOR}"]
    errors = []
    if data.get("domain") not in (DOMAIN, *LEGACY_DOMAINS):
        errors.append(f"Backup is van integratie {data.get('domain')!r}, niet {DOMAIN!r}")
    house = data.get("house")
    if not isinstance(house, dict):
        errors.append("'house' ontbreekt of is geen object")
    elif house.get("boiler") is not None and not isinstance(house.get("boiler"), dict):
        errors.append("'house.boiler' is geen object")
    elif house.get("radiators_no_valve") is not None and not isinstance(house.get("radiators_no_valve"), dict):
        errors.append("'house.radiators_no_valve' is geen object")
    elif house.get("radiator_sensors") is not None and not isinstance(house.get("radiator_sensors"), dict):
        errors.append("'house.radiator_sensors' is geen object")
    devices = data.get("devices")
    if not isinstance(devices, list):
        errors.append("'devices' ontbreekt of is geen lijst")
    else:
        for i, device in enumerate(devices):
            for problem in validate_backup(device):
                name = device.get("name") if isinstance(device, dict) else None
                errors.append(f"{name or f'apparaat {i + 1}'}: {problem}")
    return errors


async def import_system(hass, data):
    """Restore the house settings and every device in the backup that exists here (matched on
    its heater/valve entity). Returns {"restored": [names], "missing": [{name, heater_entity,
    area_name, backend_kind}]}; a missing device is not created here - the wizard can do that
    from the same backup. Raises ValueError if `data` does not pass validate_system."""
    errors = validate_system(data)
    if errors:
        raise ValueError("; ".join(errors))
    from homeassistant.helpers import area_registry as ar

    house = await async_get_house(hass)
    for key in HOUSE_KEYS:
        if key not in data["house"]:
            continue
        value = data["house"][key]
        if key == "boiler":
            house.boiler = {k: v for k, v in (value or {}).items() if v}
        elif key == "radiators_no_valve":
            house.radiators_no_valve = {area: list(names) for area, names in (value or {}).items() if isinstance(names, list)}
        elif key == "radiator_sensors":
            house.radiator_sensors = {area: v for area, v in (value or {}).items() if isinstance(v, str) and v}
        else:
            setattr(house, key, value)
    await house.save(hass)

    by_source = {ctrl.source: ctrl for ctrl in hass.data.get(DOMAIN, {}).values()}
    by_valve = {entity_id: ctrl for ctrl in by_source.values() for entity_id in getattr(ctrl, "zone_entities", None) or ()}
    done = set()
    restored, missing, kept_room = [], [], []
    areas = ar.async_get(hass)
    plan = []
    for device in data["devices"]:
        ctrl = by_source.get(device.get("heater_entity"))
        if ctrl is None and device.get("zone_entities"):  # a zone whose valves are now in another order
            ctrl = by_valve.get(device.get("heater_entity"))
        if ctrl is None or ctrl.entry.entry_id in done:
            missing.append({key: device.get(key) for key in ("name", "heater_entity", "area_name", "backend_kind")})
            continue
        done.add(ctrl.entry.entry_id)
        room = getattr(ctrl, "room", None)
        area = areas.async_get_area(room.area_id) if room is not None else None
        # It moved since the file was made: the old room's settings and learned values do not
        # belong to the room it is in now.
        moved = area is not None and str(device.get("area_name") or "").casefold() != area.name.casefold()
        plan.append((moved, ctrl.entry.entry_id, device))
    # Moved devices last: they take the target their room then has.
    for moved, entry_id, device in sorted(plan, key=lambda item: item[0]):
        ctrl = hass.data[DOMAIN][entry_id]
        name = device.get("name") or device.get("heater_entity")
        # The device's own "house" part is the same house; the full house above already won.
        part = {**device, "house": None}
        if moved:
            kept_room.append(name)
            target = ctrl.target if ctrl.deviating else ctrl.room.target_without(ctrl)
            part["settings"] = {**device["settings"], "target": ctrl.target if target is None else target,
                                "deviating": ctrl.deviating, "room_target": ctrl.room_target}
        await import_backup(hass, ctrl, part, room=not moved, room_learned=not moved)
        restored.append(name)
    return {"restored": restored, "missing": missing, "kept_room": kept_room}
