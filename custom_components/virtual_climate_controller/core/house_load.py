"""What the rest of the house uses, from the P1 meter (bouwplan stap 6b, 2026-12-23).

The house power limit used to count only VCC's own electric heaters: an oven, a washing
machine or a charging car was invisible, so the connection could still run full while VCC
thought there was room. With a P1 meter the room left for the heaters is

    house maximum - (P1 now - what the heaters themselves use now)

The part in brackets is the "other load". Pure logic, no Home Assistant:

- The other load is never below 0 (a heater that uses less than its configured power on High,
  or solar panels feeding back, never makes room beyond the house maximum).
- After a rise it stays at its highest value for HOLD_SECONDS, so a short peak (a kettle)
  steps heaters down at once but does not make them switch back and forth: they step up only
  once the house has had room for that long.
- A P1 reading older than MAX_AGE_SECONDS counts as no reading: the caller then falls back to
  the fixed division by configured heater power, never to "no limit".
"""
from collections import deque

HOLD_SECONDS = 300.0
MAX_AGE_SECONDS = 120.0

_TO_WATTS = {"W": 1.0, "kW": 1000.0, "MW": 1_000_000.0}


def watts_from(value, unit):
    """A power reading in W, from its own unit (a DSMR meter reports kW). None for a unit
    that is not a power unit; no unit at all is taken as W."""
    if value is None:
        return None
    factor = _TO_WATTS.get(unit or "W")
    return None if factor is None else float(value) * factor


class OtherLoad:
    """The other load over time; times are plain seconds (any monotonic clock)."""

    def __init__(self, hold_seconds=HOLD_SECONDS, max_age_seconds=MAX_AGE_SECONDS):
        self.hold = hold_seconds
        self.max_age = max_age_seconds
        self._samples = deque()  # (time, other_watts), oldest first

    def add(self, time, p1_watts, heaters_watts):
        """One P1 reading taken at `time`, and what VCC's heaters used at that moment."""
        if p1_watts is None:
            return
        other = max(0.0, float(p1_watts) - float(heaters_watts or 0.0))
        if self._samples and time <= self._samples[-1][0]:
            if time == self._samples[-1][0]:
                self._samples[-1] = (time, max(other, self._samples[-1][1]))
            return
        self._samples.append((time, other))

    def value(self, now):
        """The other load to plan with at `now`: the highest of the last HOLD_SECONDS, or
        None when there is no reading newer than MAX_AGE_SECONDS."""
        if not self._samples or self._samples[-1][0] < now - self.max_age:
            return None
        while len(self._samples) > 1 and self._samples[0][0] < now - self.hold:
            self._samples.popleft()
        return max(w for _, w in self._samples)

    def clear(self):
        self._samples.clear()


# The owner's P1 meter reports about every 10 s (2026-12-23): two reports, so at least one
# fresh reading has come in after a step down. Was 60 s.
SETTLE_SECONDS = 20.0


class HeldDraw:
    """A heater's draw as the P1 meter may still see it.

    After a step down the meter still shows the old, higher draw for a few seconds (the
    heater and the meter both lag). Counting the new, lower draw at once would make the rest
    of the house look busier than it is, and with the hold that false peak would keep the
    heaters down for minutes. So after a step down the old draw counts for SETTLE_SECONDS;
    a step up counts at once (the meter cannot have seen it yet, which only errs on the
    safe side: the other load looks smaller, never larger).
    """

    def __init__(self, settle_seconds=SETTLE_SECONDS):
        self.settle = settle_seconds
        self._peak = {}  # key -> (watts, last time it drew that much)

    def value(self, key, now, watts):
        peak = self._peak.get(key)
        if peak is None or watts >= peak[0] or now - peak[1] > self.settle:
            self._peak[key] = (watts, now)
            return watts
        return peak[0]

    def clear(self):
        self._peak.clear()
