"""Tapwater vandaag (bouwplan V2, 2026-12-22): liters warm water per dag, pure logic.

Two sources, the owner wanted both:
  - a water meter (a cumulative stand, L or m3): exact - today's liters are the stand now
    minus the stand at the start of the day, and the meter keeps counting while Home
    Assistant is down;
  - otherwise VCC adds up the hot water flow (L/min) itself between readings. That misses
    whatever ran while Home Assistant was down, so the day is then marked incomplete
    instead of pretending to be exact.

No Home Assistant here (house.py feeds it readings and a clock), so it is unit-testable.
"""
from __future__ import annotations

from datetime import datetime, timedelta

# A longer gap than this between two flow readings is not bridged: Home Assistant was
# probably down, and guessing the flow during that time would invent liters.
MAX_GAP = timedelta(minutes=10)


def liters_per_minute(value, unit):
    """A flow reading in L/min, from L/min (default), L/h or m3/h; None if unknown."""
    if value is None:
        return None
    unit = (unit or "L/min").replace("³", "3").lower()
    if unit in ("l/min", "lpm"):
        return float(value)
    if unit == "l/h":
        return float(value) / 60
    if unit == "m3/h":
        return float(value) * 1000 / 60
    return None


def liters(value, unit):
    """A meter stand in liters, from L (default) or m3; None if unknown."""
    if value is None:
        return None
    unit = (unit or "L").replace("³", "3").lower()
    if unit == "l":
        return float(value)
    if unit == "m3":
        return float(value) * 1000
    return None


class DailyHotWater:
    """Today's hot water liters. tick() with the local time and the current reading(s)."""

    def __init__(self):
        self.day = None          # local date (ISO) these liters belong to
        self.liters = 0.0
        self.complete = False    # True only when counted without a gap since midnight
        self.source = None       # "meter" | "flow" | None
        self.meter_base = None   # meter stand (L) at the start of the day
        self.last_time = None    # datetime of the previous flow reading
        self.last_flow = None    # L/min at the previous reading

    def tick(self, now: datetime, flow_l_min=None, meter_l=None):
        day = now.date().isoformat()
        if meter_l is None and flow_l_min is None and self.source == "meter" and day == self.day:
            return self.snapshot()  # the meter is away for a moment: its next stand has it all
        if day != self.day:
            # A new day counts as complete only when we were counting right up to midnight.
            was_live = self.last_time is not None and now - self.last_time <= MAX_GAP
            self.day, self.liters, self.meter_base = day, 0.0, None
            self.complete = was_live
        if meter_l is not None:
            if self.source != "meter" and (self.meter_base is None or meter_l - self.meter_base < self.liters):
                # Switching to (or starting with) a meter: today's liters so far stay, the
                # meter continues from them. A meter that was only away keeps its start of the
                # day: its stand holds everything, also what the flow sensor missed.
                self.meter_base = None
            self.source = "meter"
            if self.meter_base is None:
                self.meter_base = meter_l - self.liters
            if meter_l < self.meter_base:
                # Meter replaced or reset: start again from here, the day is no longer exact.
                self.meter_base, self.complete = meter_l - self.liters, False
            self.liters = meter_l - self.meter_base
        else:
            if self.source == "meter":
                self.complete = False
            self.source = "flow" if flow_l_min is not None or self.source == "flow" else self.source
            if self.last_time is not None and self.last_flow is not None:
                gap = now - self.last_time
                if gap <= MAX_GAP:
                    self.liters += max(0.0, self.last_flow) * gap.total_seconds() / 60
                else:
                    self.complete = False
            elif self.last_time is None and self.liters == 0.0 and not self.complete:
                pass  # first reading ever: nothing to add yet
        self.last_time = now
        self.last_flow = flow_l_min
        return self.snapshot()

    def snapshot(self):
        return {"day": self.day, "liters": round(self.liters, 1), "complete": self.complete, "source": self.source}

    def to_dict(self):
        return {"day": self.day, "liters": self.liters, "complete": self.complete, "source": self.source,
                "meter_base": self.meter_base,
                "last_time": self.last_time.isoformat() if self.last_time else None,
                "last_flow": self.last_flow}

    @classmethod
    def from_dict(cls, data):
        c = cls()
        if not data:
            return c
        c.day = data.get("day")
        c.liters = float(data.get("liters") or 0.0)
        c.complete = bool(data.get("complete"))
        c.source = data.get("source")
        c.meter_base = data.get("meter_base")
        try:
            c.last_time = datetime.fromisoformat(data["last_time"]) if data.get("last_time") else None
        except ValueError:
            c.last_time = None
        c.last_flow = data.get("last_flow")
        return c
