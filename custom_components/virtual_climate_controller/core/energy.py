"""Energy from power over time, per key (a heater, a room, the house). Pure, no Home Assistant.

Each key has its own total, so a room or the house never goes down when a heater is removed or moved:
Home Assistant's energy dashboard reads these as total_increasing.
"""
from __future__ import annotations

# A longer gap between two readings is not filled in: VCC did not see what happened.
MAX_GAP_SECONDS = 600
# Upper heating value of Dutch natural gas, to add gas and electricity together. The default of the house
# setting gas_kwh_per_m3; the panel has the same default.
KWH_PER_M3 = 9.8


def room_kwh(power_kwh, gas_m3, per_m3=None):
    """What a room used, electricity and its gas together."""
    return power_kwh + gas_m3 * (per_m3 or KWH_PER_M3)


def period_totals(rooms, gas_meter_m3, tap_m3, per_m3=None):
    """Totals of one period from the rooms' [{kwh, m3}] and the gas meter. The heating gas is what the
    meter counted minus the hot water, and at least what was divided over the rooms."""
    heating = sum(r["m3"] for r in rooms)
    if gas_meter_m3 is not None:
        heating = max(heating, gas_meter_m3 - tap_m3)
    power = sum(r["kwh"] for r in rooms)
    return {"heating_m3": round(heating, 3), "power_kwh": round(power, 3), "total_kwh": round(room_kwh(power, heating, per_m3), 3)}


class EnergyCounter:
    def __init__(self, totals=None):
        self.totals = {key: float(value) for key, value in (totals or {}).items()}  # kWh
        self._watts = {}
        self._time = None

    def tick(self, now, watts):
        """Add what the previous power used until now (seconds), then remember the new power."""
        if self._time is not None and 0 < now - self._time <= MAX_GAP_SECONDS:
            for key, value in self._watts.items():
                self.totals[key] = self.totals.get(key, 0.0) + value * (now - self._time) / 3_600_000
        self._watts = dict(watts)
        self._time = now
        for key in watts:
            self.totals.setdefault(key, 0.0)
