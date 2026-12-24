"""The actuator-backend contract.

A backend is the only code allowed to send commands to the physical device
for a config entry. `Controller` drives a backend through this interface
instead of calling device-specific methods directly, so a new kind of
actuator (e.g. a setpoint-only CV thermostat) can be added without touching
`Controller`'s own state/decision logic.

`StageBackend` (eurom.py, formerly `EuromCommands`) is the first and, for
now, only implementation: it is still mixed into `Controller` the same way
it always was, so this file documents the contract without changing any
behaviour. A future backend only needs to provide the same methods; whether
`Controller` gains them by composition (`self.backend`) or by mixin
inheritance is an implementation detail decided when that backend is added.
"""
from typing import Protocol


class ActuatorBackend(Protocol):
    """Methods `Controller` calls to act on the physical device.

    Each one takes `self` as the `Controller` instance it is mixed into (or
    composed with); the backend reads the controller's state (`target`,
    `mode`, `preset`, `physical`, ...) and is the only place that calls
    `climate.*` services for that device.
    """

    async def _apply_off(self, reason: str) -> None:
        """Request OFF, verify the physical device reports it, retry if not."""
        ...

    async def _sync_eco(self) -> None:
        """Request the device's own eco/away behaviour, if it has one."""
        ...

    async def _sync_comfort(self, power) -> None:
        """Drive the device towards `power` (a backend-specific demand unit)."""
        ...

    async def retry_command(self, field: str, value) -> None:
        """Re-send a command that was not yet confirmed, if still desired."""
        ...

    async def _forward_passthrough(self, service: str, **kwargs) -> None:
        """Forward a service call to the physical device 1:1."""
        ...
