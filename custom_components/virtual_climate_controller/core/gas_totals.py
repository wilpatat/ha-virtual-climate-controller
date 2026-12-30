"""Running totals of the gas for hot water and for heating. Pure, no Home Assistant.

The meter counts all gas; the hot water liters times the boiler's gas per liter say how much of it
went to the tap, the rest is heating. A smart meter passes its stand on every few minutes, so the
hot water not yet seen on the meter waits for the next gas (and lapses when none comes).
"""
from __future__ import annotations

PENDING_SECONDS = 5400  # an hourly meter, with some slack


class GasTotals:
    def __init__(self, data=None):
        data = data or {}
        self.heating = float(data.get("heating") or 0.0)      # m3
        self.hot_water = float(data.get("hot_water") or 0.0)  # m3
        self.reset()

    def reset(self):
        """Forget where we were (another meter, a setting taken away); the totals stay."""
        self._pending = 0.0
        self._pending_at = None
        self._liters = None

    def add_liters(self, day, liters, gas_per_liter, now):
        """liters is today's counter; it starts at zero on a new day."""
        if self._liters is not None:
            previous_day, previous = self._liters
            used = liters - previous if day == previous_day else liters
            if used > 0:
                self._pending += used * gas_per_liter
                self._pending_at = now
        self._liters = (day, liters)

    def add_gas(self, m3, now):
        if self._pending_at is not None and now - self._pending_at > PENDING_SECONDS:
            self._pending = 0.0
        if m3 <= 0:
            return
        tap = min(m3, self._pending)
        self._pending -= tap
        self.hot_water += tap
        self.heating += m3 - tap

    def to_dict(self):
        return {"heating": self.heating, "hot_water": self.hot_water}
