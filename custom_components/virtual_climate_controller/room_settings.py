"""Settings that belong to the room, not to one device (bouwplan V23, 2026-12-23).

A room learns as one (room.py: one shared Learner) and has one temperature (the first
member with room sensors speaks for it), but these settings were stored per device:

- the intervention factor and the strategy (learning or band control): each member mixed
  the room's learned advice with its own factor, and the room's demand was simply the first
  member's, so two different values made the room's demand depend on the device order;
- Keep learning: one shared learner, so "off" on one device and "on" on another meant the
  room kept learning anyway;
- House priority and the room power limit: already treated as one value per room (the
  first member speaks, the panel writes every member);
- the room sensors: only the first member with sensors counted, another member's own,
  different sensors were ignored without a word. A member without sensors of its own needs
  none: it already uses the room's temperature (Room.room_temperature), so it is left as it
  is; every member that does list sensors lists the room's.

They stay stored on every device (a device's backup keeps carrying them), but they are one
value per room: a change on any device goes to every device in the room, and a device that
joins a room (or differs from it after the update) takes the room's values, with a
notification saying what changed. "The room's value" is the first member's, the same member
room.py already lets speak for the room; for the room sensors it is the first member that
has any, the same rule as Room.room_temperature.
"""
from __future__ import annotations

from .const import CONF_ROOM_SENSORS, DOMAIN

ROOM_VALUE_KEYS = ("intervention", "house_priority", "room_max_power_watts")
LABELS = {"intervention": "intervention factor", "house_priority": "House priority",
          "room_max_power_watts": "room power limit", "strategy": "strategy", "keep_learning": "Keep learning",
          CONF_ROOM_SENSORS: "room sensors"}


def room_values(ctrl) -> dict:
    values = {key: ctrl.values.get(key) for key in ROOM_VALUE_KEYS}
    values["strategy"] = ctrl.strategy
    values["keep_learning"] = ctrl.keep_learning
    return values


def sensors_of(ctrl) -> list:
    return [dict(item) for item in ctrl.entry.options.get(CONF_ROOM_SENSORS, []) or []]


def _sensor_ids(sensors) -> list:
    return [item.get("entity_id") for item in sensors]


async def apply_values(ctrl, values: dict) -> list:
    """Give ctrl these room values without passing them on again; returns what changed."""
    changed = []
    new = dict(ctrl.values)
    for key in ROOM_VALUE_KEYS:
        if key in values and values[key] is not None and new.get(key) != values[key]:
            changed.append((key, new.get(key), values[key]))
            new[key] = values[key]
    if "strategy" in values and values["strategy"] in ("learning", "band") and ctrl.strategy != values["strategy"]:
        changed.append(("strategy", ctrl.strategy, values["strategy"]))
        ctrl.strategy = values["strategy"]
        ctrl.executor = ctrl.executor.__class__(powers=ctrl.powers)
        ctrl._resync = True
    if "keep_learning" in values and ctrl.keep_learning != bool(values["keep_learning"]):
        changed.append(("keep_learning", ctrl.keep_learning, bool(values["keep_learning"])))
        ctrl.keep_learning = bool(values["keep_learning"])
    if not changed:
        return changed
    if any(key == "intervention" for key, _, _ in changed):
        ctrl.executor = ctrl.executor.__class__(powers=ctrl.powers)
        ctrl.advisor.slow = 0.0
        ctrl._resync = True
    ctrl.values = new
    await ctrl.save()
    ctrl.log("Room settings from the room: " + ", ".join(f"{LABELS[k]} {a} -> {b}" for k, a, b in changed), "detail")
    ctrl.notify()
    return changed


async def push_values(ctrl, only=None) -> None:
    """A room value changed on ctrl: every other member of its room takes it."""
    room = getattr(ctrl, "room", None)
    if room is None:
        return
    values = room_values(ctrl)
    if only is not None:
        values = {key: values[key] for key in only}
    for member in room.members:
        if member is not ctrl:
            await apply_values(member, values)


def push_sensors(hass, ctrl) -> None:
    """ctrl's room sensors changed: every other member of its room takes the same list.
    Each changed entry reloads through its own update listener; equal lists stop the chain."""
    room = getattr(ctrl, "room", None)
    if room is None:
        return
    sensors = sensors_of(ctrl)
    for member in room.members:
        own = sensors_of(member)
        if member is not ctrl and (own or not sensors) and own != sensors:
            hass.config_entries.async_update_entry(member.entry, options={**member.entry.options, CONF_ROOM_SENSORS: sensors})


async def harmonize(hass, room) -> list:
    """Every member of the room takes the room's values (the first member's) and the room's
    sensors (the first member with any). Returns [(member name, [(label, old, new), ...])]."""
    from homeassistant.config_entries import ConfigEntryState

    if len(room.members) < 2:
        return []
    report = []
    first = room.members[0]
    values = room_values(first)
    with_sensors = [m for m in room.members if sensors_of(m)]
    sensors = sensors_of(with_sensors[0]) if with_sensors else None
    for member in room.members[1:]:
        changed = [(LABELS[k], a, b) for k, a, b in await apply_values(member, values)]
        if changed:
            report.append((member.name, changed))
    if sensors is not None:
        for member in room.members:
            own = sensors_of(member)
            if not own or own == sensors:
                continue
            hass.config_entries.async_update_entry(member.entry, options={**member.entry.options, CONF_ROOM_SENSORS: sensors})
            if member.entry.state is ConfigEntryState.SETUP_IN_PROGRESS:
                # No update listener yet during its own setup: reload once it is done.
                hass.config_entries.async_schedule_reload(member.entry.entry_id)
            entry = next((r for r in report if r[0] == member.name), None)
            item = (LABELS[CONF_ROOM_SENSORS], ", ".join(_sensor_ids(own)) or "none", ", ".join(_sensor_ids(sensors)))
            if entry:
                entry[1].append(item)
            else:
                report.append((member.name, [item]))
    if report:
        _notify(hass, room, first, report)
    return report


def _notify(hass, room, first, report) -> None:
    from homeassistant.components import persistent_notification
    from homeassistant.helpers import area_registry as ar

    area = ar.async_get(hass).async_get_area(room.area_id)
    lines = [f"- {name}: " + "; ".join(f"{label} {old} → {new}" for label, old, new in changes) for name, changes in report]
    message = (f"Room {area.name if area else room.area_id}: these settings are one value per room now, "
               f"taken from {first.name}:\n" + "\n".join(lines))
    persistent_notification.async_create(hass, message, title="Virtual Climate Controller",
                                         notification_id=f"{DOMAIN}_room_settings_{room.area_id}")
