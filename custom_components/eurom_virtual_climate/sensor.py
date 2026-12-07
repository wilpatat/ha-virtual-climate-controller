from homeassistant.components.sensor import SensorDeviceClass, SensorEntity, SensorStateClass
from homeassistant.const import UnitOfTemperature
from homeassistant.core import callback
from .const import DOMAIN

LABELS = {
    "delta": "Temperature difference", "requested": "Requested power",
    "actual": "Physical power", "status": "Control status",
    "remaining": "Remaining delay", "reason": "Last decision reason",
    "last_action": "Last control action", "strategy": "Control strategy",
    "feedback": "Command feedback status",
    "physical_link": "Physical climate entity", "source": "Last change source",
    "room": "Room temperature", "lead": "Heater lead",
    "room_source": "Room temperature source", "outdoor": "Outdoor temperature",
    "band_advice": "Band advice", "learned_advice": "Learned advice",
    "requested_percent": "Requested power percent", "block_plan": "Block plan",
    "learning": "Learning status",
}
PERCENTS = ("band_advice", "learned_advice", "requested_percent")
TEMPERATURES = ("room", "lead", "outdoor")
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
        if key in TEMPERATURES:
            self._attr_native_unit_of_measurement = UnitOfTemperature.CELSIUS
            self._attr_state_class = SensorStateClass.MEASUREMENT
            if key != "lead":  # the lead is a difference, not a temperature
                self._attr_device_class = SensorDeviceClass.TEMPERATURE
            self._attr_suggested_display_precision = 1
        if key == "lead":
            self._attr_extra_state_attributes = {"description": "How far the Eurom's own reading runs ahead of the room while it heats."}
        if key == "remaining": self._attr_native_unit_of_measurement = "s"
        if key in PERCENTS:
            self._attr_native_unit_of_measurement = "%"
            self._attr_state_class = SensorStateClass.MEASUREMENT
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
            "strategy": "Off" if c.mode == "off" else {"learning": "Learning control", "band": "Custom power control", "eco": "Eurom Eco passthrough", "passthrough": "1:1 passthrough"}[c.operating_mode],
            "feedback": c.feedback.status, "source": c.feedback.last_source,
            "physical_link": c.source,
            "room": _round(c.room_temperature),
            "lead": _round(c.measurement.lead, 2),
            "room_source": c.measurement.room_source,
            "outdoor": _round(c.measurement.outdoor_temperature),
            "band_advice": c.decision.get("band"),
            "learned_advice": c.decision.get("learned"),
            "requested_percent": c.decision.get("requested"),
            "block_plan": c.decision.get("plan"),
            "learning": c.learner.last_reason,
        }[self.key]

    @property
    def extra_state_attributes(self):
        attrs = dict(getattr(self, "_attr_extra_state_attributes", None) or {})
        m = self.ctrl.measurement
        if self.key == "room_source" and m.group_result:
            attrs.update({"used": list(m.group_result.used),
                          "skipped": {k: why for k, why in m.group_result.skipped}})
        if self.key == "requested_percent" and self.ctrl.decision:
            attrs.update(self.ctrl.decision)
        if self.key == "learning":
            attrs.update({"samples": self.ctrl.learner.samples,
                          "weight_per_outdoor_band": {k: round(v[0], 2) for k, v in self.ctrl.learner.sums.items()},
                          "skipped": dict(self.ctrl.learner.skipped)})
        if self.key == "outdoor":
            attrs.update({"source": m.outdoor.source,
                          "age_minutes": round(m.outdoor.age / 60) if m.outdoor.value is not None else None})
        return attrs or None


def _round(value, digits=1):
    return round(value, digits) if value is not None else None
