from homeassistant.components.sensor import SensorEntity
from homeassistant.core import callback
from .const import DOMAIN

LABELS = {
    "delta": "Temperature difference", "requested": "Requested power",
    "actual": "Physical power", "status": "Control status",
    "remaining": "Remaining delay", "reason": "Last decision reason",
    "last_action": "Last control action", "strategy": "Control strategy",
    "feedback": "Command feedback status",
    "physical_link": "Physical climate entity", "source": "Last change source",
}
async def async_setup_entry(hass, entry, async_add_entities):
    ctrl = hass.data[DOMAIN][entry.entry_id]
    async_add_entities([Diagnosis(ctrl, key) for key in LABELS])

class Diagnosis(SensorEntity):
    _attr_should_poll = False
    def __init__(self, ctrl, key):
        self.ctrl, self.key = ctrl, key
        self._attr_name = LABELS[key]
        self._attr_unique_id = f"{DOMAIN}_{ctrl.source}_diag_{key}"
        self._attr_device_info = {"identifiers": {(DOMAIN, ctrl.entry.entry_id)}}
        if key == "physical_link":
            self._attr_extra_state_attributes = {"physical_entity_id": ctrl.source,
                "description": "Use the supplied dashboard button example to open this entity's More Info dialog."}
        if key == "delta": self._attr_native_unit_of_measurement = "°C"
        if key == "remaining": self._attr_native_unit_of_measurement = "s"
    async def async_added_to_hass(self): self.async_on_remove(self.ctrl.subscribe(self._changed))
    @callback
    def _changed(self): self.async_write_ha_state()
    @property
    def native_value(self):
        c = self.ctrl
        return {
            "delta": c.delta, "requested": c.pending or c.commanded,
            "actual": c.actual_power, "status": c.status,
            "remaining": c.remaining, "reason": c.reason[:255],
            "last_action": c.last_action[:255],
            "strategy": "Off" if c.mode == "off" else {"band": "Custom power control", "eco": "Eurom Eco passthrough", "passthrough": "1:1 passthrough"}[c.operating_mode],
            "feedback": c.feedback.status, "source": c.feedback.last_source,
            "physical_link": c.source,
        }[self.key]
