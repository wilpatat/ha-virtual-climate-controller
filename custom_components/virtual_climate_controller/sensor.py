from homeassistant.components.sensor import SensorDeviceClass, SensorEntity, SensorStateClass
from homeassistant.const import UnitOfTemperature, UnitOfVolume
from homeassistant.core import callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity import EntityCategory
from .const import DOMAIN
from .consumption import async_setup_sensors
from .house import async_get_house
from .names import TranslatedName
from . import explain, status_text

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
# Tapwater vandaag (bouwplan V2) belongs to the house, not to one device: the first entry
# to set up hosts it (hass.data[HOT_WATER_HOST] = its entry_id); when that entry unloads the
# key is cleared (__init__.py) and the next entry to set up hosts it again.
HOT_WATER_HOST = f"{DOMAIN}_hot_water_host"


async def async_setup_entry(hass, entry, async_add_entities):
    ctrl = hass.data[DOMAIN][entry.entry_id]
    registry = er.async_get(hass)
    for key in REMOVED:
        entity_id = registry.async_get_entity_id("sensor", DOMAIN, f"{DOMAIN}_{ctrl.source}_diag_{key}")
        if entity_id:
            registry.async_remove(entity_id)
    entities = [*(Diagnosis(ctrl, key) for key in LABELS), Situation(ctrl)]
    host = hass.data.get(HOT_WATER_HOST) in (None, entry.entry_id)
    if host:
        hass.data[HOT_WATER_HOST] = entry.entry_id
        house = await async_get_house(hass)
        entities += [HotWaterToday(house), GasTotal(house, "heating"), GasTotal(house, "hot_water")]
    async_add_entities(entities)
    await async_setup_sensors(hass, entry, ctrl, async_add_entities, host)


class HotWaterToday(TranslatedName, SensorEntity):
    """Liters of hot water today: from a coupled water meter (exact), otherwise added up
    by VCC from the hot water flow - then a day with a gap (Home Assistant down) says so in
    its "complete" attribute instead of pretending to be exact. Resets at midnight."""

    _attr_has_entity_name = False
    _id_name = "Tapwater vandaag"
    _attr_translation_key = "hot_water_today"
    _attr_unique_id = f"{DOMAIN}_house_hot_water_today"
    _attr_device_class = SensorDeviceClass.WATER
    _attr_state_class = SensorStateClass.TOTAL_INCREASING
    _attr_native_unit_of_measurement = UnitOfVolume.LITERS
    _attr_icon = "mdi:water-boiler"
    _attr_should_poll = False

    def __init__(self, house):
        self._house = house
        self._attr_device_info = {"identifiers": {(DOMAIN, "house")}, "name": "VCC Huis"}

    async def async_added_to_hass(self):
        self.async_on_remove(self._house.add_hot_water_listener(self.async_write_ha_state))

    @property
    def native_value(self):
        today = self._house.hot_water_today()
        return None if today is None else today["liters"]

    @property
    def extra_state_attributes(self):
        today = self._house.hot_water_today()
        return {} if today is None else {"complete": today["complete"], "source": today["source"], "day": today["day"]}


class GasTotal(TranslatedName, SensorEntity):
    """The gas meter split into heating and hot water, counted up from when the split is set up
    (House.gas_total_tick). Both belong to the house."""

    _attr_has_entity_name = False
    _attr_device_class = SensorDeviceClass.GAS
    _attr_state_class = SensorStateClass.TOTAL_INCREASING
    _attr_native_unit_of_measurement = UnitOfVolume.CUBIC_METERS
    _attr_suggested_display_precision = 2
    _attr_icon = "mdi:fire"
    _attr_should_poll = False

    def __init__(self, house, part):
        self._house, self._part = house, part
        self._id_name = "Gas heating" if part == "heating" else "Gas hot water"
        self._attr_translation_key = f"gas_{part}"
        self._attr_unique_id = f"{DOMAIN}_house_gas_{part}"
        self._attr_device_info = {"identifiers": {(DOMAIN, "house")}, "name": "VCC Huis"}

    async def async_added_to_hass(self):
        self.async_on_remove(self._house.add_hot_water_listener(self.async_write_ha_state))

    @property
    def native_value(self):
        value = getattr(self._house.gas_totals, self._part)
        return round(value, 3) if value or self._house.gas_split_ready() else None


class Diagnosis(TranslatedName, SensorEntity):
    _attr_should_poll = False
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    # The forecasts are long lists; the sidebar keeps its own copy.
    _unrecorded_attributes = frozenset({"forecast", "forecast_without"})
    def __init__(self, ctrl, key):
        self.ctrl, self.key = ctrl, key
        self._id_name = LABELS[key]
        self._attr_translation_key = key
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
            self._attr_extra_state_attributes = {"description": "How far the heater's own reading runs ahead of the room while it heats."}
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
            "status": status_text.translate(c.status, explain.language(self.hass))[:255],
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
            attrs.update({"status_en": self.ctrl.status[:255], "reason": self.ctrl.reason[:255], "last_action": self.ctrl.last_action[:255],
                          "feedback": self.ctrl.feedback.status, "last_change_source": self.ctrl.feedback.last_source})
        if self.key == "outdoor":
            attrs.update({"source": m.outdoor.source,
                          "age_minutes": round(m.outdoor.age / 60) if m.outdoor.value is not None else None,
                          "wind_ms": round(m.wind.value, 1) if m.wind.value is not None else None,
                          "effective": round(m.outdoor_effective, 1) if m.outdoor_effective is not None else None})
        return attrs or None


def _round(value, digits=1):
    return round(value, digits) if value is not None else None


class Situation(TranslatedName, SensorEntity):
    """What the heater does and why, for dashboards built from standard cards.

    The state is a fixed key (translated by Home Assistant); the attributes carry the
    plain explanation in the Home Assistant language and the house picture to show.
    """
    _attr_should_poll = False
    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = list(explain.SITUATIONS)
    _id_name = "Situation"
    _attr_translation_key = "situation"
    _attr_icon = "mdi:home-thermometer"

    def __init__(self, ctrl):
        self.ctrl = ctrl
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
