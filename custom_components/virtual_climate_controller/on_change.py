"""Config entities follow the controller, but only write their state when something changed.

The controller notifies on every measurement. Writing every setting again each time fired an
event per entity; in a large house one sensor reading then passed Home Assistant's limit of
10000 events queued for a single event, and state changes were dropped.
"""
from homeassistant.core import callback


class WriteOnChange:
    _written = None

    @callback
    def _changed(self):
        now = (self.available, self.state, self.extra_state_attributes)
        if now == self._written:
            return
        self._written = now
        self.async_write_ha_state()
