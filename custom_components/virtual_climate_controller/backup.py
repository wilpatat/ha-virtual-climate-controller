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

from .const import CONF_OUTDOOR_SENSOR, CONF_OUTDOOR_WEATHER, CONF_ROOM_SENSORS, DEFAULTS, DOMAIN
from .controller import MANUAL_POWERS, public_mode
from .core.learn import Learner
from .core.measure import LeadLearner
from .house import async_get_house
from .storage import SettingsStore

BACKUP_MAJOR = 1
LEGACY_DOMAINS = ("eurom_virtual_climate",)

PRESETS = ("comfort", "eco")
STRATEGIES = ("learning", "band")


def export_backup(ctrl):
    """Everything needed to recreate this heater's settings and learned state.

    "learned" already carries the room's own shared values too when this
    device belongs to one (ctrl.learner is that shared Learner, see
    room.py) - but only in memory until the room's own save interval; see
    import_backup's explicit room.save_learner() for why that is not
    enough on its own. "house" is the one house-wide setting (fase 4d) -
    not any one device's own, so it is captured once per export, same as
    every device would show the same value.
    """
    options = ctrl.entry.options
    house = ctrl.hass.data.get(f"{DOMAIN}_house")
    return {
        "backup_major": BACKUP_MAJOR,
        "domain": DOMAIN,
        "exported_at": dt_util.utcnow().isoformat(),
        "heater_entity": ctrl.source,
        "name": ctrl.name,
        "options": {
            CONF_ROOM_SENSORS: [dict(s) for s in options.get(CONF_ROOM_SENSORS, []) or []],
            CONF_OUTDOOR_WEATHER: options.get(CONF_OUTDOOR_WEATHER),
            CONF_OUTDOOR_SENSOR: options.get(CONF_OUTDOOR_SENSOR),
        },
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
            "strategy": ctrl.strategy,
            "keep_learning": ctrl.keep_learning,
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
        if settings.get("strategy") not in STRATEGIES:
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

    learned = data.get("learned")
    if learned is not None and not isinstance(learned, dict):
        errors.append("'learned' is geen object")
    elif isinstance(learned, dict):
        if "sums" in learned and not isinstance(learned["sums"], dict):
            errors.append("'learned.sums' is geen object")
        if "lead_learned" in learned and learned["lead_learned"] is not None and not isinstance(learned["lead_learned"], dict):
            errors.append("'learned.lead_learned' is geen object")

    return errors


async def import_backup(hass, ctrl, data):
    """Apply a validated backup and reload the heater so it takes effect.

    Raises ValueError (with every problem joined on one message) if `data`
    does not pass validate_backup.
    """
    errors = validate_backup(data)
    if errors:
        raise ValueError("; ".join(errors))

    settings_store = SettingsStore(hass, ctrl.entry.entry_id)
    await settings_store.async_save(dict(data["settings"]))

    learned = data.get("learned")
    if learned is not None:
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

    house_data = data.get("house")
    if house_data is not None:
        house = await async_get_house(hass)
        house.outdoor_weather = house_data.get("outdoor_weather")
        house.outdoor_sensor = house_data.get("outdoor_sensor")
        await house.save(hass)

    options = data.get("options") or {}
    new_options = dict(ctrl.entry.options)
    new_options[CONF_ROOM_SENSORS] = [dict(s) for s in options.get(CONF_ROOM_SENSORS, []) or []]
    new_options[CONF_OUTDOOR_WEATHER] = options.get(CONF_OUTDOOR_WEATHER)
    new_options[CONF_OUTDOOR_SENSOR] = options.get(CONF_OUTDOOR_SENSOR)
    if new_options != dict(ctrl.entry.options):
        hass.config_entries.async_update_entry(ctrl.entry, options=new_options)
        # async_update_entry already schedules the reload via the update listener.
        return
    await hass.config_entries.async_reload(ctrl.entry.entry_id)
