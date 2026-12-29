"""Which central heating device got which part of the heating gas today. Pure, no Home Assistant.

Only the whole house has a gas meter, so this is an estimate: the gas is divided over the radiator
valves and thermostats that asked for heat since the previous gas, each by how much it asked.
Radiators of different sizes count the same.
"""
from __future__ import annotations


class GasShares:
    def __init__(self, data=None):
        data = data or {}
        self.day = data.get("day")
        self.today = dict(data.get("today") or {})  # device -> m3
        self.rooms = dict(data.get("rooms") or {})  # room -> m3, counted up for good
        self.weights = {}  # who asks for heat now
        self._since = {}   # the same, summed since the previous gas

    def weigh(self, weights):
        self.weights = dict(weights)
        for key, weight in weights.items():
            self._since[key] = self._since.get(key, 0.0) + weight

    def add_gas(self, day, m3, rooms=None):
        """Gas burned for heating; gas that no device asked for stays undivided."""
        if day != self.day:
            self.day, self.today = day, {}
        if m3 <= 0:
            return
        basis = self._since or self.weights
        total = sum(basis.values())
        for key, weight in basis.items():
            part = m3 * weight / total
            self.today[key] = self.today.get(key, 0.0) + part
            room = (rooms or {}).get(key)
            if room:
                self.rooms[room] = self.rooms.get(room, 0.0) + part
        self._since = {}

    def used(self, key, day):
        return self.today.get(key, 0.0) if day == self.day else 0.0

    def rate(self, key, heating_m3h):
        total = sum(self.weights.values())
        return heating_m3h * self.weights.get(key, 0.0) / total if total else 0.0

    def to_dict(self):
        return {"day": self.day, "today": dict(self.today), "rooms": dict(self.rooms)}
