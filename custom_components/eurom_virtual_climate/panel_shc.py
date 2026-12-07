"""SHC-koppeling: read-only view of who steers the virtual thermostat.

VCC never steers Smart Heating Control. This only looks:
- which other integrations name the virtual climate in their configuration
  (Smart Heating Control does), with their entities' current states;
- which climate service calls reach the virtual climate, so the panel can
  warn when something sends presets, fan modes or other HVAC modes.
"""
from __future__ import annotations

from collections import deque
import json

from homeassistant.const import EVENT_CALL_SERVICE
from homeassistant.core import callback
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util

from .const import DOMAIN
from .panel_data import json_safe

MAX_CALLS = 50
MAX_ENTITIES = 20
PLAIN_SERVICES = ("set_temperature", "set_hvac_mode", "turn_on", "turn_off", "toggle")


def _mentions(blob, entity_id):
    try:
        return entity_id in json.dumps(blob, default=str)
    except (TypeError, ValueError):
        return False


def find_links(hass, climate_id):
    """Config entries of other integrations that name the virtual climate."""
    if not climate_id:
        return []
    registry = er.async_get(hass)
    links = []
    for entry in hass.config_entries.async_entries():
        if entry.domain == DOMAIN:
            continue
        if not (_mentions(entry.data, climate_id) or _mentions(entry.options, climate_id)):
            continue
        entities = []
        for reg in er.async_entries_for_config_entry(registry, entry.entry_id)[:MAX_ENTITIES]:
            state = hass.states.get(reg.entity_id)
            entities.append({
                "entity_id": reg.entity_id,
                "name": state.attributes.get("friendly_name") if state else reg.original_name,
                "state": state.state if state else None,
                "unit": state.attributes.get("unit_of_measurement") if state else None,
            })
        links.append({"domain": entry.domain, "title": entry.title, "entry_id": entry.entry_id, "entities": entities})
    return links


def _targets(service_data, entity_id):
    ids = service_data.get("entity_id")
    if ids is None:
        return False
    if isinstance(ids, str):
        ids = [i.strip() for i in ids.split(",")]
    return entity_id in ids


def warning_for(service, data):
    if service not in PLAIN_SERVICES:
        return f"stuurt {service}"
    mode = data.get("hvac_mode")
    if mode is not None and str(mode) not in ("heat", "off"):
        return f"stuurt hvac_mode {mode}"
    return None


class CallWatch:
    """Remembers the last climate service calls to the virtual climate."""

    def __init__(self, hass, ctrl, climate_id):
        self.hass, self.ctrl, self.climate_id = hass, ctrl, climate_id
        self.calls = deque(maxlen=MAX_CALLS)
        self._unsub = hass.bus.async_listen(EVENT_CALL_SERVICE, self._event) if climate_id else None

    def stop(self):
        if self._unsub:
            self._unsub()
            self._unsub = None

    @callback
    def _event(self, event):
        data = event.data
        if data.get("domain") != "climate":
            return
        service_data = data.get("service_data") or {}
        if not _targets(service_data, self.climate_id):
            return
        context = event.context
        user = None
        if context.user_id:
            # Name lookup is async; keep the id, the panel shows "gebruiker".
            user = context.user_id
        service = data.get("service")
        payload = {k: json_safe(v) for k, v in service_data.items() if k != "entity_id"}
        self.calls.append({
            "time": dt_util.utcnow().isoformat(),
            "service": service,
            "data": payload,
            "by": "user" if user else ("automation" if context.parent_id else "integration"),
            "warning": warning_for(service, payload),
        })


def shc_state(hass, ctrl, watch):
    calls = list(watch.calls) if watch else []
    warnings = sorted({c["warning"] for c in calls if c["warning"]})
    return {
        "climate": watch.climate_id if watch else None,
        "links": find_links(hass, watch.climate_id if watch else None),
        "calls": calls,
        "warnings": warnings,
        "target": json_safe(ctrl.target),
        "mode": ctrl.mode,
    }
