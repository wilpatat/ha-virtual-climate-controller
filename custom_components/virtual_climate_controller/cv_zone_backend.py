"""CV-zone backend: one or more radiator valves in a single room.

Second non-stage `ActuatorBackend` (see backend.py and setpoint_backend.py),
for a room heated by one or more setpoint-driven radiator valves (e.g. IKEA
valves) instead of one fan-mode heater. Per
docs/design/cv-ketelsturing-opentherm.md, the master/slave idea (pick one
valve to lead, trim the others on its measured behaviour) is dropped: every
valve in the zone is assumed to determine its own opening from the setpoint
it is given, so `CvZoneBackend` simply sends the same virtual target to every
valve, independently, via its own `SetpointBackend`. v1 passes the target
through 1:1, same as the single-thermostat setpoint backend.
"""
import logging

from .setpoint_backend import SetpointBackend

_LOGGER = logging.getLogger(__name__)


class CvZoneBackend:
    """Drives every valve in one room with the same Heat/Off + setpoint.

    Standalone, not a `Controller` mixin, like `SetpointBackend`: a config
    entry using this backend owns one instance, calling `apply()` whenever
    the virtual desired state changes and `on_physical_change()` from a
    state-changed listener, naming which valve changed.
    """

    def __init__(self, hass, sources, log=None):
        self.hass = hass
        self.sources = list(sources)
        self._log = log or (lambda msg, level="basis", error=False: None)
        self.backends = {source: SetpointBackend(hass, source, log=log) for source in self.sources}
        self.status = "Idle"

    @property
    def available(self):
        """True once at least one valve in the zone can be driven."""
        return any(backend.available for backend in self.backends.values())

    @property
    def manual_overrides(self):
        """{source: (field, value)} for every valve with an unrequested change."""
        return {
            source: backend.manual_override
            for source, backend in self.backends.items()
            if backend.manual_override is not None
        }

    def physical_value(self, source, field):
        return self.backends[source].physical_value(field)

    def stop(self):
        for backend in self.backends.values():
            backend.stop()
        self.status = "Idle"

    async def apply(self, heating_enabled, target):
        """Send the same Heat/Off + target to every valve in the zone."""
        failed = None
        for backend in self.backends.values():
            try:
                await backend.apply(heating_enabled, target)
            except Exception as exc:  # one valve that refuses must not keep the others back
                failed = failed or exc
        if failed:
            raise failed
        statuses = {backend.status for backend in self.backends.values()}
        if len(statuses) == 1:
            self.status = next(iter(statuses))
        else:
            self.status = "; ".join(f"{source}: {backend.status}" for source, backend in self.backends.items())

    def on_physical_change(self, source, old, new):
        """Delegate a state-changed event to the valve it came from."""
        self.backends[source].on_physical_change(old, new)
