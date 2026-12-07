"""Verwacht en gedaan: keep every forecast the controller made.

The learning controller publishes ctrl.decision["forecast"] (a list of
[minutes ahead, expected room °C]) and "forecast_without" (band only). This
module stores one forecast per block (at most one every BLOCK_MINUTES, or
sooner when the stage changes), for KEEP_DAYS, in its own storage file, so
old expectations stay visible after their time has passed.
"""
from __future__ import annotations

from datetime import timedelta

from homeassistant.core import callback
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN
from .panel_data import json_safe

KEEP_DAYS = 7
BLOCK_MINUTES = 30
SAVE_DELAY = 60


def _points(value):
    """Valid [minutes, °C] pairs, or None."""
    if not isinstance(value, (list, tuple)):
        return None
    out = []
    for item in value:
        try:
            minutes, temp = float(item[0]), float(item[1])
        except (TypeError, ValueError, IndexError):
            continue
        out.append([minutes, round(temp, 2)])
    return out or None


class ForecastLog:
    def __init__(self, hass, ctrl):
        self.hass, self.ctrl = hass, ctrl
        self.records = []
        self._store = Store(hass, 1, f"{DOMAIN}_{ctrl.entry.entry_id}_forecasts")
        self._listeners = []
        self._unsub = None
        self._save_timer = None

    async def start(self):
        data = await self._store.async_load() or {}
        self.records = [r for r in data.get("records", []) if isinstance(r, dict) and "time" in r]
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
        await self._store.async_save({"records": self.records})

    def subscribe(self, listener):
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener) if listener in self._listeners else None

    def _prune(self):
        cutoff = dt_util.utcnow() - timedelta(days=KEEP_DAYS)
        self.records = [r for r in self.records if (dt_util.parse_datetime(r["time"]) or cutoff) > cutoff]

    @callback
    def _changed(self):
        decision = getattr(self.ctrl, "decision", None) or {}
        forecast = _points(decision.get("forecast"))
        if forecast is None:
            return
        now = dt_util.utcnow()
        stage = decision.get("stage") or self.ctrl.pending or self.ctrl.commanded
        if self.records:
            last = self.records[-1]
            last_time = dt_util.parse_datetime(last["time"])
            if last_time and now - last_time < timedelta(minutes=BLOCK_MINUTES) and last.get("stage") == stage:
                return
        record = {
            "time": now.isoformat(),
            "stage": stage,
            "room": json_safe(decision.get("room")),
            "target": json_safe(decision.get("target", self.ctrl.target)),
            "requested": json_safe(decision.get("requested")),
            "band": json_safe(decision.get("band")),
            "intervention": json_safe(decision.get("intervention")),
            "forecast": forecast,
            "forecast_without": _points(decision.get("forecast_without")),
        }
        self.records.append(record)
        self._prune()
        for listener in list(self._listeners):
            listener(record)
        self._schedule_save()

    def _schedule_save(self):
        if self._save_timer is None:
            self._save_timer = async_call_later(self.hass, SAVE_DELAY, self._save_due)

    @callback
    def _save_due(self, _now):
        self._save_timer = None
        self._store.async_delay_save(lambda: {"records": self.records}, 0)
