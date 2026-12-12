from homeassistant.components.sensor import SensorDeviceClass, SensorEntity, SensorStateClass
from homeassistant.const import UnitOfTemperature
from homeassistant.core import callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity import EntityCategory
from .const import DOMAIN
from . import explain

# Since 0.8.1 the VCC sidebar page shows the details; only values that are
# useful in dashboards, history graphs or automations stay as entities.
LABELS = {
    "room": "Room temperature", "outdoor": "Outdoor temperature",
    "status": "Control status", "requested_percent": "Requested power percent",
    "lead": "Heater lead", "band_advice": "Band advice", "learned_advice": "Learned advice",
}
# The heater lead ("te warm gemeten") is shown on the dashboard, so it is on by default since 0.8.1.
DISABLED_BY_DEFAULT = ("band_advice", "learned_advice")
# Removed in 0.8.1; their registry entries are deleted at setup.
REMOVED = ("delta", "requested", "actual", "remaining", "reason", "last_action", "strategy", "feedback",
           "physical_link", "source", "room_source", "block_plan", "learning")
PERCENTS = ("band_advice", "learned_advice", "requested_percent")
TEMPERATURES = ("room", "lead", "outdoor")


async def async_setup_entry(hass, entry, async_add_entities):
    ctrl = hass.data[DOMAIN][entry.entry_id]
    registry = er.async_get(hass)
    for key in REMOVED:
        entity_id = registry.async_get_entity_id("sensor", DOMAIN, f"{DOMAIN}_{ctrl.source}_diag_{key}")
        if entity_id:
            registry.async_remove(entity_id)
    async_add_entities([*(Diagnosis(ctrl, key) for key in LABELS), Situation(ctrl)])


class Diagnosis(SensorEntity):
    _attr_should_poll = False
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    # The forecasts are long lists; the sidebar keeps its own copy.
    _unrecorded_attributes = frozenset({"forecast", "forecast_without"})
    def __init__(self, ctrl, key):
        self.ctrl, self.key = ctrl, key
        self._attr_name = LABELS[key]
        self._attr_unique_id = f"{DOMAIN}_{ctrl.source}_diag_{key}"
        self._attr_device_info = {"identifiers": {(DOMAIN, ctrl.entry.entry_id)}}
        self._attr_entity_registry_enabled_default = key not in DISABLED_BY_DEFAULT
        if key in TEMPERATURES:
            self._attr_native_unit_of_measurement = UnitOfTemperature.CELSIUS
            self._attr_state_class = SensorStateClass.MEASUREMENT
            if key != "lead":  # the lead is a difference, not a temperature
                self._attr_device_class = SensorDeviceClass.TEMPERATURE
            self._attr_suggested_display_precision = 1
        if key == "lead":
            self._attr_extra_state_attributes = {"description": "How far the Eurom's own reading runs ahead of the room while it heats."}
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
            "status": c.status,
            "room": _round(c.room_temperature),
            "lead": _round(c.measurement.lead, 2),
            "outdoor": _round(c.measurement.outdoor_temperature),
            "band_advice": c.decision.get("band"),
            "learned_advice": c.decision.get("learned"),
            "requested_percent": c.decision.get("requested"),
        }[self.key]

    @property
    def extra_state_attributes(self):
        attrs = dict(getattr(self, "_attr_extra_state_attributes", None) or {})
        m = self.ctrl.measurement
        if self.key == "room":
            attrs["source"] = m.room_source
            attrs["warnings"] = [w["code"] for w in m.warnings]
            if m.group_result:
                attrs.update({"used": list(m.group_result.used),
                              "skipped": {k: why for k, why in m.group_result.skipped}})
        if self.key == "requested_percent" and self.ctrl.decision:
            attrs.update(self.ctrl.decision)
        if self.key == "status":
            attrs.update({"reason": self.ctrl.reason[:255], "last_action": self.ctrl.last_action[:255],
                          "feedback": self.ctrl.feedback.status, "last_change_source": self.ctrl.feedback.last_source})
        if self.key == "outdoor":
            attrs.update({"source": m.outdoor.source,
                          "age_minutes": round(m.outdoor.age / 60) if m.outdoor.value is not None else None})
        return attrs or None


def _round(value, digits=1):
    return round(value, digits) if value is not None else None


class Situation(SensorEntity):
    """What the heater does and why, for dashboards built from standard cards.

    The state is a fixed key (translated by Home Assistant); the attributes carry the
    plain explanation in the Home Assistant language and the house picture to show.
    """
    _attr_should_poll = False
    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = list(explain.SITUATIONS)
    _attr_translation_key = "situation"
    _attr_icon = "mdi:home-thermometer"

    def __init__(self, ctrl):
        self.ctrl = ctrl
        self._attr_name = "Situation"
        self._attr_unique_id = f"{DOMAIN}_{ctrl.source}_situation"
        self._attr_device_info = {"identifiers": {(DOMAIN, ctrl.entry.entry_id)}}

    async def async_added_to_hass(self): self.async_on_remove(self.ctrl.subscribe(self._changed))
    @callback
    def _changed(self): self.async_write_ha_state()

    @property
    def native_value(self):
        return explain.situation(self.ctrl)

    @property
    def extra_state_attributes(self):
        c = self.ctrl
        gap = c.delta
        return {
            "explanation": explain.explanation(c, explain.language(self.hass))[:255],
            "stage": c.actual_power,
            "too_cold": _round(gap) if gap is not None else None,
            "image": explain.image(c),
        }
