"""Regelpad: the last decisions of a heater, for the sidebar panel.

Kept in the panel layer: it listens to the controller and stores a compact
record whenever the decision changes. Memory only; at most MAX_RECORDS.
"""
from __future__ import annotations

from collections import deque

from homeassistant.core import callback

from .panel_data import panel_state

MAX_RECORDS = 500
# Fields that make a new record when they change.
SIGNATURE = ("mode", "operating_mode", "manual_power", "target", "eurom_reading",
             "commanded", "pending", "actual_power", "status", "reason")
DECISION_SIGNATURE = ("stage", "applied", "requested", "band", "learned", "plan", "room", "intervention")


def _signature(state):
    decision = state.get("decision") or {}
    band = state.get("band") or {}
    return (tuple(state.get(k) for k in SIGNATURE)
            + (band.get("stage"),)
            + tuple(decision.get(k) for k in DECISION_SIGNATURE))


def classify(state, previous):
    """Kind of record, used by the filters in the panel."""
    reason = f"{state.get('reason', '')} {state.get('last_action', '')}".lower()
    if previous is not None and state.get("target") != previous.get("target"):
        return "shc"
    if previous is not None and state.get("mode") != previous.get("mode"):
        return "shc"
    if "overshoot" in reason or "safety" in reason or "retry" in reason:
        return "safety"
    if state.get("manual_power") not in (None, "auto") or "manual" in reason or "physical" in reason:
        return "manual"
    if (state.get("decision") or {}).get("applied") == "learning":
        return "learning"
    return "stage"


class DecisionLog:
    def __init__(self, hass, ctrl, records=None):
        self.hass, self.ctrl = hass, ctrl
        # Shared across reloads of the same heater (an options change reloads it).
        self.records = records if records is not None else deque(maxlen=MAX_RECORDS)
        self._last_sig = None
        self._last_state = None
        self._listeners = []
        self._unsub = ctrl.subscribe(self._changed)
        self._changed()

    def stop(self):
        self._unsub()
        self._listeners.clear()

    def subscribe(self, listener):
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener) if listener in self._listeners else None

    @callback
    def note(self, text, user=None):
        """A settings change made in the panel; shown in the Regelpad."""
        state = panel_state(self.hass, self.ctrl)
        record = {"time": state["updated"], "kind": "settings", "note": text, "user": user, "state": state}
        self._add(record, state)

    @callback
    def _add(self, record, state):
        self._last_sig, self._last_state = _signature(state), state
        self.records.append(record)
        for listener in list(self._listeners):
            listener(record)

    @callback
    def _changed(self):
        state = panel_state(self.hass, self.ctrl)
        sig = _signature(state)
        if sig == self._last_sig:
            return
        self._add({"time": state["updated"], "kind": classify(state, self._last_state), "state": state}, state)
