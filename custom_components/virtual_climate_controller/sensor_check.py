"""Room sensor checks: one sensor belongs to one room, and warnings go to Repairs.

A room sensor of one VCC heater may not be used by another VCC heater: each
VCC heater regulates one room, and a sensor in two rooms would let one room's
heating switch the other off. measurement.warnings lists what is wrong now;
the same warnings are raised as Home Assistant Repairs issues (not fixable
there: the VCC page or the integration options fix them).
"""
from homeassistant.helpers import issue_registry as ir

from .const import CONF_ROOM_SENSORS, DOMAIN
from .panel_data import room_area

# code -> severity of the Repairs issue
ISSUES = {
    "room_sensor_unavailable": ir.IssueSeverity.WARNING,
    "room_sensor_frozen": ir.IssueSeverity.WARNING,
    "heater_reading_stuck": ir.IssueSeverity.WARNING,
    "sensor_shared": ir.IssueSeverity.ERROR,
    "reads_too_warm_often": ir.IssueSeverity.WARNING,
}


def sensor_used_elsewhere(hass, entry_id, entity_ids) -> dict:
    """Which of these sensors another VCC heater already uses: {entity_id: that heater's title}.

    Two devices in the same Home Assistant Area are the same room, not two
    rooms, so a sensor group they share is not a conflict (see room.py).
    """
    wanted = set(entity_ids or [])
    found = {}
    own_ctrl = hass.data.get(DOMAIN, {}).get(entry_id)
    own_area = room_area(hass, own_ctrl) if own_ctrl else None
    for other_id, other_ctrl in hass.data.get(DOMAIN, {}).items():
        if other_id == entry_id or not hasattr(other_ctrl, "room_settings"):
            continue
        if own_area and room_area(hass, other_ctrl) == own_area:
            continue
        # The room's sensors are a room setting (room_settings.py), kept by the room.
        for item in other_ctrl.room_settings.get(CONF_ROOM_SENSORS) or []:
            entity_id = item.get("entity_id") if isinstance(item, dict) else item
            if entity_id in wanted:
                found.setdefault(entity_id, other_ctrl.name)
    for entry in hass.config_entries.async_entries(DOMAIN):
        if entry.entry_id == entry_id or entry.entry_id in hass.data.get(DOMAIN, {}):
            continue
        # Not loaded (yet): its room sensors may still be in its options, from before 0.10.
        for item in entry.options.get(CONF_ROOM_SENSORS, []) or []:
            entity_id = item.get("entity_id") if isinstance(item, dict) else item
            if entity_id in wanted:
                found.setdefault(entity_id, entry.title)
    return found


def issue_id(code, entry_id) -> str:
    return f"{code}_{entry_id}"


def sync_issues(hass, entry, warnings, raised: set) -> set:
    """Raise the Repairs issues for these warnings and clear the ones that went away."""
    now = set()
    for warning in warnings:
        code = warning["code"]
        if code not in ISSUES:
            continue
        now.add(code)
        placeholders = {"name": entry.title}
        placeholders.update({k: _text(v) for k, v in warning.items() if k != "code"})
        ir.async_create_issue(
            hass, DOMAIN, issue_id(code, entry.entry_id), is_fixable=False, is_persistent=False,
            severity=ISSUES[code], translation_key=code, translation_placeholders=placeholders)
    for code in raised - now:
        ir.async_delete_issue(hass, DOMAIN, issue_id(code, entry.entry_id))
    return now


def clear_issues(hass, entry) -> None:
    for code in ISSUES:
        ir.async_delete_issue(hass, DOMAIN, issue_id(code, entry.entry_id))


def _text(value) -> str:
    if isinstance(value, (list, tuple)):
        return ", ".join(str(v) for v in value)
    return str(value)
