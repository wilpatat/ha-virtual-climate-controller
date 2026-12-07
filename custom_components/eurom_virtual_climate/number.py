from homeassistant.components.number import NumberEntity
from homeassistant.core import callback
from .const import DOMAIN

SPECS = {
    "medium": ("Medium threshold", 0.5, 10, 0.5, "°C"),
    "high": ("High threshold", 1, 15, 0.5, "°C"),
    "hysteresis": ("Minimum temperature change", 0, 2, 0.1, "°C"),
    "delay": ("Stability delay", 0, 600, 10, "s"),
    "max_overshoot": ("Maximum overshoot", 0, 5, 0.1, "°C"),
    "feedback_delay": ("Command feedback delay", 0.5, 10, 0.5, "s"),
    "manual_expiry": ("Manual power expiry", 0, 1440, 15, "min"),
    "intervention": ("Intervention factor", 0, 100, 5, "%"),
    "heater_limit": ("Maximum heater reading", 20, 40, 1, "°C"),
}
DESCRIPTIONS = {
    "medium": "Temperature difference at which medium heating power becomes eligible. Hysteresis and stability delay also apply.",
    "high": "Temperature difference at which high power becomes eligible. Must exceed the medium threshold.",
    "hysteresis": "Dead band to prevent frequent power switching near a threshold.",
    "delay": "Time that a new power demand must remain stable before a normal power change. OFF is immediate.",
    "max_overshoot": "Additional software OFF threshold above virtual target. Not independent hardware protection.",
    "feedback_delay": "Time to group physical changes and verify HA-reported command feedback. Does not delay safety OFF.",
    "intervention": "How much the learned advice counts, 0 to 100 %. At 0 % VCC only watches and learns; band control alone switches the heater.",
    "heater_limit": "Hard limit on the Eurom's own reading while learning control steers (its reading runs ahead of the room). At or above it the heater goes off.",
    "manual_expiry": "How long a manual power stage (Low, Medium, High, Off) stays active before VCC returns to automatic. 0 keeps it until changed.",
}

async def async_setup_entry(hass, entry, async_add_entities):
    ctrl = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([Setting(ctrl, key) for key in SPECS])

class Setting(NumberEntity):
    _attr_should_poll = False
    def __init__(self, ctrl, key):
        self.ctrl, self.key = ctrl, key
        name, low, high, step, unit = SPECS[key]
        self._attr_name = name
        self._attr_extra_state_attributes = {"description": DESCRIPTIONS[key]}
        self._attr_unique_id = f"{DOMAIN}_{ctrl.source}_{key}"
        self._attr_native_min_value = low
        self._attr_native_max_value = high
        self._attr_native_step = step
        self._attr_native_unit_of_measurement = unit
        self._attr_device_info = {"identifiers": {(DOMAIN, ctrl.entry.entry_id)}}
    @property
    def native_value(self): return self.ctrl.values[self.key]
    async def async_added_to_hass(self): self.async_on_remove(self.ctrl.subscribe(self._changed))
    @callback
    def _changed(self): self.async_write_ha_state()
    async def async_set_native_value(self, value): await self.ctrl.set_value(self.key, value)
