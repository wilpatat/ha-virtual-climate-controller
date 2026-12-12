"""Regelpad: the decisions of a heater, for the sidebar panel.

Kept in the panel layer: it listens to the controller and stores a record
whenever the decision changes. A change of stage, command, status, mode or
target always makes a record; a change of only measured or computed numbers
(room, requested power) makes at most one record per ROUTINE_MINUTES. Records
are kept for KEEP_DAYS (at most MAX_RECORDS) in their own storage file, so
the chart can show the decision of any moment of the last week.
"""
from __future__ import annotations

from collections import deque
from datetime import timedelta

from homeassistant.core import callback
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN
from .panel_data import panel_state

KEEP_DAYS = 7
MAX_RECORDS = 4000
ROUTINE_MINUTES = 5
SAVE_DELAY = 300
# Fields that always make a new record when they change.
MAJOR = ("mode", "operating_mode", "manual_power", "target", "commanded", "pending",
         "actual_power", "status", "reason")
DECISION_MAJOR = ("stage", "applied", "plan", "intervention")
# Fields that make a record at most every ROUTINE_MINUTES.
MINOR = ("eurom_reading",)
DECISION_MINOR = ("requested", "band", "learned", "room")
# Not needed to replay a decision; left out of stored records.
DROP = ("learner", "schema", "name", "source", "climate", "entry_id")


def _rounded(value):
    return round(value, 1) if isinstance(value, float) else value


def _signature(state):
    decision = state.get("decision") or {}
    band = state.get("band") or {}
    major = tuple(state.get(k) for k in MAJOR) + (band.get("stage"),) + tuple(decision.get(k) for k in DECISION_MAJOR)
    minor = tuple(_rounded(state.get(k)) for k in MINOR) + tuple(_rounded(decision.get(k)) for k in DECISION_MINOR)
    return major, minor


def classify(state, previous):
    """Kind of record, used by the filters in the panel."""
    reason = f"{state.get('reason', '')} {state.get('last_action', '')}".lower()
    status = str(state.get("status", "")).lower()
    if previous is not None and state.get("target") != previous.get("target"):
        return "shc"
    if previous is not None and state.get("mode") != previous.get("mode"):
        return "shc"
    if "overshoot" in reason or "safety" in reason or "retry" in reason or "limit" in reason:
        return "safety"
    # Only a change made by a person: a manual stage, hand control, or a change adopted from the Eurom
    # or its app. VCC's own commands being confirmed ("Physical fan confirmed") are not manual.
    adopted = (state.get("feedback") or {}).get("last_source") == "physical_or_app" and "adopted" in reason
    if state.get("manual_power") not in (None, "auto") or "manual" in reason or adopted \
            or "hand control" in status or "hand control" in reason:
        return "manual"
    if (state.get("decision") or {}).get("applied") == "learning":
        return "learning"
    return "stage"


def _compact(state):
    return {k: v for k, v in state.items() if k not in DROP}


class DecisionLog:
    def __init__(self, hass, ctrl, records=None):
        self.hass, self.ctrl = hass, ctrl
        # Shared across reloads of the same heater (an options change reloads it).
        self.records = records if records is not None else deque(maxlen=MAX_RECORDS)
        self._store = Store(hass, 1, f"{DOMAIN}_{ctrl.entry.entry_id}_regelpad")
        self._last_sig = None
        self._last_state = None
        self._last_time = None
        self._listeners = []
        self._save_timer = None
        self._unsub = None

    async def start(self, load=True):
        if load and not self.records:
            data = await self._store.async_load() or {}
            self.records.extend(r for r in data.get("records", []) if isinstance(r, dict) and "time" in r)
            self._prune()
        self._unsub = self.ctrl.subscribe(self._changed)
        self._changed()

    def stop(self):
        if self._unsub:
            self._unsub()
            self._unsub = None
        if self._save_timer:
            self._save_timer()
            self._save_timer = None
        self._listeners.clear()

    async def async_flush(self):
        await self._store.async_save({"records": list(self.records)})

    def subscribe(self, listener):
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener) if listener in self._listeners else None

    def between(self, since=None, until=None, limit=None):
        out = [r for r in self.records
               if (since is None or r["time"] >= since) and (until is None or r["time"] <= until)]
        return out[-limit:] if limit else out

    def _prune(self):
        cutoff = (dt_util.utcnow() - timedelta(days=KEEP_DAYS)).isoformat()
        while self.records and self.records[0]["time"] < cutoff:
            self.records.popleft()

    @callback
    def note(self, text, user=None):
        """A settings change made in the panel; shown in the Regelpad."""
        state = panel_state(self.hass, self.ctrl)
        self._add({"time": state["updated"], "kind": "settings", "note": text, "user": user,
                   "state": _compact(state)}, state)

    @callback
    def _add(self, record, state):
        self._last_sig, self._last_state = _signature(state), state
        self._last_time = dt_util.utcnow()
        self.records.append(record)
        self._prune()
        for listener in list(self._listeners):
            listener(record)
        if self._save_timer is None:
            self._save_timer = async_call_later(self.hass, SAVE_DELAY, self._save_due)

    @callback
    def _save_due(self, _now):
        self._save_timer = None
        self._store.async_delay_save(lambda: {"records": list(self.records)}, 0)

    @callback
    def _changed(self):
        state = panel_state(self.hass, self.ctrl)
        major, minor = _signature(state)
        if self._last_sig is not None:
            last_major, last_minor = self._last_sig
            if major == last_major:
                if minor == last_minor:
                    return
                if dt_util.utcnow() - self._last_time < timedelta(minutes=ROUTINE_MINUTES):
                    return
        kind = classify(state, self._last_state)
        self._add({"time": state["updated"], "kind": kind, "state": _compact(state)}, state)
