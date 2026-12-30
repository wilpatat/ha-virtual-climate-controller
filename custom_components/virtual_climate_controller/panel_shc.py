"""SHC-koppeling: read-only view of who steers the virtual thermostat.

VCC never steers Smart Heating Control. This only looks:
- which integration manages the virtual climate. Smart Heating Control has
  the domain advanced_climate and keeps its rooms as config subentries, so
  both the entry and its subentries are searched;
- every change of the target or HVAC mode of the virtual climate, with who
  caused it (from the state change's context and the matching service call),
  kept for KEEP_DAYS so the list is not empty after a restart;
- warnings when presets or HVAC modes other than Off/Heat arrive (fan mode is
  the manual power stage and is allowed).
"""
from __future__ import annotations

from collections import deque
from datetime import timedelta
import json
import re

from homeassistant.const import EVENT_CALL_SERVICE, EVENT_STATE_CHANGED
from homeassistant.core import callback
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN
from .panel_data import json_safe

SHC_DOMAINS = ("advanced_climate", "smart_heating_control")
MAX_CALLS = 100
MAX_CHANGES = 300
MAX_ENTITIES = 20
KEEP_DAYS = 7
SAVE_DELAY = 30
# set_fan_mode is the manual power stage of the virtual thermostat (0.8.0b4).
PLAIN_SERVICES = ("set_temperature", "set_hvac_mode", "set_fan_mode", "turn_on", "turn_off", "toggle")


def _mentions(blob, entity_id):
    try:
        # The whole id only: climate.woonkamer is not climate.woonkamer_2.
        return re.search(rf"(?<![\w.]){re.escape(entity_id)}(?!\w)", json.dumps(blob, default=str)) is not None
    except (TypeError, ValueError):
        return False


def _entity_row(hass, reg):
    state = hass.states.get(reg.entity_id)
    return {
        "entity_id": reg.entity_id,
        "name": (state.attributes.get("friendly_name") if state else None) or reg.name or reg.original_name,
        "state": state.state if state else None,
        "unit": state.attributes.get("unit_of_measurement") if state else None,
    }


def find_links(hass, climate_id):
    """Integrations that manage the virtual climate, with the matching rooms."""
    if not climate_id:
        return []
    registry = er.async_get(hass)
    links = []
    for entry in hass.config_entries.async_entries():
        if entry.domain == DOMAIN:
            continue
        subentries = getattr(entry, "subentries", {}) or {}
        rooms = [{"id": sid, "title": sub.title}
                 for sid, sub in subentries.items() if _mentions(dict(sub.data), climate_id)]
        in_entry = _mentions(dict(entry.data), climate_id) or _mentions(dict(entry.options), climate_id)
        is_shc = entry.domain in SHC_DOMAINS
        if not (rooms or in_entry or is_shc):
            continue
        entries = er.async_entries_for_config_entry(registry, entry.entry_id)
        if rooms:
            ids = {r["id"] for r in rooms}
            entries = [e for e in entries if getattr(e, "config_subentry_id", None) in ids] or entries
        links.append({
            "domain": entry.domain,
            "title": entry.title,
            "entry_id": entry.entry_id,
            "is_shc": is_shc,
            # True when this entry or one of its rooms names the virtual climate.
            "manages": bool(rooms or in_entry),
            "rooms": rooms,
            "entities": [_entity_row(hass, e) for e in entries[:MAX_ENTITIES]],
        })
    links.sort(key=lambda link: (not link["manages"], not link["is_shc"], link["title"]))
    return links


def warning_for(service, data):
    if service not in PLAIN_SERVICES:
        return f"stuurt {service}"
    mode = data.get("hvac_mode")
    if mode is not None and str(mode) not in ("heat", "auto", "off"):
        return f"stuurt hvac_mode {mode}"
    return None


def _as_list(value):
    if value is None:
        return []
    if isinstance(value, str):
        return [v.strip() for v in value.split(",")]
    return list(value)


class ShcWatch:
    """Records commands to, and target/mode changes of, the virtual climate."""

    def __init__(self, hass, ctrl, climate_id):
        self.hass, self.ctrl, self.climate_id = hass, ctrl, climate_id
        self.calls = deque(maxlen=MAX_CALLS)
        self.changes = deque(maxlen=MAX_CHANGES)
        self._recent_calls = {}  # context id -> call, to name who changed the target
        self._store = Store(hass, 1, f"{DOMAIN}_{ctrl.entry.entry_id}_shc")
        self._unsubs = []
        self._save_timer = None

    async def start(self):
        data = await self._store.async_load() or {}
        cutoff = (dt_util.utcnow() - timedelta(days=KEEP_DAYS)).isoformat()
        self.calls.extend(c for c in data.get("calls", []) if c.get("time", "") >= cutoff)
        self.changes.extend(c for c in data.get("changes", []) if c.get("time", "") >= cutoff)
        if self.climate_id:
            self._unsubs.append(self.hass.bus.async_listen(EVENT_CALL_SERVICE, self._call))
            self._unsubs.append(self.hass.bus.async_listen(EVENT_STATE_CHANGED, self._state))

    def stop(self):
        for unsub in self._unsubs:
            unsub()
        self._unsubs.clear()
        if self._save_timer:
            self._save_timer()
            self._save_timer = None

    async def async_flush(self):
        await self._store.async_save(self._data())

    def _data(self):
        return {"calls": list(self.calls), "changes": list(self.changes)}

    def _schedule_save(self):
        if self._save_timer is None:
            self._save_timer = async_call_later(self.hass, SAVE_DELAY, self._save_due)

    @callback
    def _save_due(self, _now):
        self._save_timer = None
        self._store.async_delay_save(self._data, 0)

    def _targets(self, service_data):
        if self.climate_id in _as_list(service_data.get("entity_id")):
            return True
        devices, areas = _as_list(service_data.get("device_id")), _as_list(service_data.get("area_id"))
        if not devices and not areas:
            return False
        reg = er.async_get(self.hass).async_get(self.climate_id)
        if reg is None:
            return False
        if reg.device_id and reg.device_id in devices:
            return True
        area = reg.area_id
        if area is None and reg.device_id:
            device = dr.async_get(self.hass).async_get(reg.device_id)
            area = device.area_id if device else None
        return area is not None and area in areas

    @staticmethod
    def _by(context):
        if context.user_id:
            return "user"
        if context.parent_id:
            return "automation"
        return "integration"

    @callback
    def _call(self, event):
        data = event.data
        if data.get("domain") != "climate":
            return
        service_data = data.get("service_data") or {}
        if not self._targets(service_data):
            return
        service = data.get("service")
        payload = {k: json_safe(v) for k, v in service_data.items() if k not in ("entity_id", "device_id", "area_id")}
        call = {
            "time": dt_util.utcnow().isoformat(),
            "service": service,
            "data": payload,
            "by": self._by(event.context),
            "user_id": event.context.user_id,
            "warning": warning_for(service, payload),
        }
        self.calls.append(call)
        self._recent_calls[event.context.id] = call
        if len(self._recent_calls) > 20:
            self._recent_calls.pop(next(iter(self._recent_calls)))
        self._schedule_save()

    @callback
    def _state(self, event):
        if event.data.get("entity_id") != self.climate_id:
            return
        old, new = event.data.get("old_state"), event.data.get("new_state")
        if new is None:
            return
        old_target = old.attributes.get("temperature") if old else None
        new_target = new.attributes.get("temperature")
        old_mode = old.state if old else None
        if old is not None and old_target == new_target and old_mode == new.state:
            return
        call = self._recent_calls.get(event.context.id)
        self.changes.append({
            "time": new.last_updated.isoformat(),
            "target_from": json_safe(old_target),
            "target": json_safe(new_target),
            "mode_from": old_mode,
            "mode": new.state,
            "by": call["by"] if call else self._by(event.context),
            "user_id": event.context.user_id,
            "service": call["service"] if call else None,
        })
        self._schedule_save()


async def _user_names(hass, items):
    names = {}
    for item in items:
        uid = item.get("user_id")
        if uid and uid not in names:
            user = await hass.auth.async_get_user(uid)
            names[uid] = user.name if user else None
    return names


async def shc_state(hass, ctrl, watch):
    calls = list(watch.calls) if watch else []
    changes = list(watch.changes) if watch else []
    names = await _user_names(hass, calls + changes)
    calls = [{**c, "user": names.get(c.get("user_id"))} for c in calls]
    changes = [{**c, "user": names.get(c.get("user_id"))} for c in changes]
    since = (dt_util.utcnow() - timedelta(hours=24)).isoformat()
    warnings = sorted({c["warning"] for c in calls if c.get("warning") and c["time"] >= since})
    climate = watch.climate_id if watch else None
    state = hass.states.get(climate) if climate else None
    return {
        "climate": climate,
        "climate_name": state.attributes.get("friendly_name") if state else None,
        "links": find_links(hass, climate),
        "calls": calls,
        "changes": changes,
        "warnings": warnings,
        "target": json_safe(ctrl.target),
        "mode": ctrl.mode,
    }
