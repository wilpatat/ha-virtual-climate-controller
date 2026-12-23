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
import re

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
# Settings-like fields that hardly ever change (real exports, 2026-12: `values`, `powers`,
# `room_sensors` and `outdoor_entity` did not change once in a day; the calibration table
# `measurement.lead_learned` alone was 335 of ~2 400 bytes per record). Stored only in the
# record where they change; between() fills them back in, so every reader still gets
# complete records and the export format is unchanged.
STICKY = ("values", "powers", "room_sensors", "outdoor_entity")
STICKY_MEASUREMENT = ("lead_learned",)
_NUMBER = re.compile(r"[-+]?\d+(?:[.,]\d+)?")


def _shape(value):
    """A text with its numbers blanked: "Requested 99 % = ..." and "Requested 100 % = ..."
    have the same shape. Status, reason and plan carry live numbers; before this, every
    1 % or one-minute change of one of them made an immediate record (about 40 % of all
    records in the 2026-12 exports). A number-only change now counts as a minor change
    (at most one record per ROUTINE_MINUTES); a change of the text itself still counts at once."""
    return _NUMBER.sub("#", value) if isinstance(value, str) else value


def _rounded(value):
    return round(value, 1) if isinstance(value, float) else value


def _signature(state):
    decision = state.get("decision") or {}
    band = state.get("band") or {}
    major = tuple(_shape(state.get(k)) for k in MAJOR) + (band.get("stage"),) \
        + tuple(_shape(decision.get(k)) for k in DECISION_MAJOR)
    minor = tuple(_rounded(state.get(k)) for k in MINOR) + tuple(_rounded(decision.get(k)) for k in DECISION_MINOR) \
        + (state.get("status"), state.get("reason"), decision.get("plan"))
    return major, minor


def _sticky_of(state):
    out = {k: state[k] for k in STICKY if k in state}
    measurement = state.get("measurement")
    if isinstance(measurement, dict):
        out.update({f"measurement.{k}": measurement[k] for k in STICKY_MEASUREMENT if k in measurement})
    return out


def _without(state, keys):
    """A copy of a record's state without the given sticky keys."""
    state = {k: v for k, v in state.items() if k not in keys}
    nested = [k.split(".", 1)[1] for k in keys if k.startswith("measurement.")]
    if nested and isinstance(state.get("measurement"), dict):
        state["measurement"] = {k: v for k, v in state["measurement"].items() if k not in nested}
    return state


def _with(state, sticky):
    """A copy of a record's state with missing sticky keys filled in."""
    missing = {k: v for k, v in sticky.items() if not k.startswith("measurement.") and k not in state}
    nested = {k.split(".", 1)[1]: v for k, v in sticky.items() if k.startswith("measurement.")}
    if not missing and not nested:
        return state
    state = {**state, **missing}
    if nested and isinstance(state.get("measurement"), dict):
        state["measurement"] = {**{k: v for k, v in nested.items() if k not in state["measurement"]},
                                **state["measurement"]}
    return state


def expand(records):
    """Stored records back to complete ones (see STICKY)."""
    sticky, out = {}, []
    for record in records:
        state = record.get("state")
        if isinstance(state, dict):
            sticky.update(_sticky_of(state))
            full = _with(state, sticky)
            record = record if full is state else {**record, "state": full}
        out.append(record)
    return out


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
        # Sticky values as last stored (see STICKY): a record only stores what differs.
        self._stored_sticky = {}
        for record in self.records:
            if isinstance(record.get("state"), dict):
                self._stored_sticky.update(_sticky_of(record["state"]))

    async def start(self, load=True):
        if load and not self.records:
            data = await self._store.async_load() or {}
            self.records.extend(r for r in data.get("records", []) if isinstance(r, dict) and "time" in r)
            self._prune()
            for record in self.records:
                if isinstance(record.get("state"), dict):
                    self._stored_sticky.update(_sticky_of(record["state"]))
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
        out = [r for r in expand(self.records)
               if (since is None or r["time"] >= since) and (until is None or r["time"] <= until)]
        return out[-limit:] if limit else out

    def _drop_first(self):
        """Drop the oldest record; the next one takes over the sticky values it stored, or
        they would be lost for every record after it."""
        dropped = self.records.popleft()
        if self.records and isinstance(dropped.get("state"), dict) and isinstance(self.records[0].get("state"), dict):
            self.records[0] = {**self.records[0], "state": _with(self.records[0]["state"], _sticky_of(dropped["state"]))}

    def _prune(self):
        cutoff = (dt_util.utcnow() - timedelta(days=KEEP_DAYS)).isoformat()
        while self.records and (self.records[0]["time"] < cutoff or len(self.records) > MAX_RECORDS):
            self._drop_first()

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
        stored = record
        if isinstance(record.get("state"), dict):
            sticky = _sticky_of(record["state"])
            same = [k for k, v in sticky.items() if k in self._stored_sticky and self._stored_sticky[k] == v]
            self._stored_sticky.update(sticky)
            if same:
                stored = {**record, "state": _without(record["state"], same)}
        # A full deque would drop its oldest record silently on append (maxlen).
        if self.records.maxlen is not None and len(self.records) >= self.records.maxlen:
            self._drop_first()
        self.records.append(stored)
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
