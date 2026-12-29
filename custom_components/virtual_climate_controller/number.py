from homeassistant.components.number import NumberEntity
from homeassistant.helpers import entity_registry as er
from .const import BACKEND_STAGE, DOMAIN, TUNING
from .room_settings import ROOM_NUMBERS
from .names import TranslatedName
from .on_change import WriteOnChange

SPECS = {
    "medium": ("Medium threshold", 0.5, 10, 0.5, "°C"),
    "high": ("High threshold", 1, 15, 0.5, "°C"),
    "hysteresis": ("Minimum temperature change", 0, 2, 0.1, "°C"),
    "delay": ("Stability delay", 0, 600, 10, "s"),
    "max_overshoot": ("Maximum overshoot", 0, 5, 0.1, "°C"),
    "feedback_delay": ("Command feedback delay", 0.5, 10, 0.5, "s"),
    "manual_expiry": ("Manual power and hand control duration", 0, 1440, 15, "min"),
    "intervention": ("Intervention factor", 0, 100, 5, "%"),
    "heater_limit": ("Maximum heater reading", 20, 40, 1, "°C"),
    "kp": ("Learning response to shortfall", 5, 100, 1, "%/°C"),
    "ki": ("Learning slow correction", 0, 50, 1, "%/°C/h"),
    "lead_low": ("Heater lead on Low", 0, 10, 0.1, "°C"),
    "lead_medium": ("Heater lead on Medium", 0, 10, 0.1, "°C"),
    "lead_high": ("Heater lead on High", 0, 15, 0.1, "°C"),
    "lag_minutes": ("Heater lead lag", 5, 60, 1, "min"),
    "power_low": ("Power on Low", 5, 95, 1, "%"),
    "power_medium": ("Power on Medium", 10, 99, 1, "%"),
    "lead_cap": ("Maximum reads too warm", 0, 3, 0.1, "°C"),
    "lead_fade_after": ("Safety net: fade out reads too warm after", 0, 480, 15, "min"),
    "anticipation_max": ("Maximum setpoint boost", 0, 5, 0.1, "°C"),
    "room_priority": ("Room priority", 0, 9, 1, ""),
    "house_priority": ("House priority", 0, 9, 1, ""),
    "power_high_watts": ("Power on High", 0, 5000, 50, "W"),
    "room_max_power_watts": ("Room power limit", 0, 10000, 100, "W"),
}
DESCRIPTIONS = {
    "medium": "Temperature difference at which medium heating power becomes eligible. Hysteresis and stability delay also apply.",
    "high": "Temperature difference at which high power becomes eligible. Must exceed the medium threshold.",
    "hysteresis": "Dead band to prevent frequent power switching near a threshold.",
    "delay": "Time that a new power demand must remain stable before a normal power change. OFF is immediate.",
    "max_overshoot": "Additional software OFF threshold above virtual target. Not independent hardware protection.",
    "feedback_delay": "Time to group physical changes and verify HA-reported command feedback. Does not delay safety OFF.",
    "intervention": "How much the learned advice counts, 0 to 100 %. At 0 % VCC only watches and learns; band control alone switches the heater.",
    "heater_limit": "Hard limit on the heater's own reading (it runs ahead of the room while heating). At or above it the heater goes off, in every operating mode except 1:1 passthrough.",
    "kp": "Learning control: extra percent of power per °C the room is below target.",
    "ki": "Learning control: how fast the slow correction builds up, in percent per °C per hour (limited to ±20 %).",
    "lead_low": "How far the heater's own reading runs ahead of the room after a while on Low. Without a room sensor VCC trusts the heater's reading and this stays 0: only a room sensor or calibration tells you whether, and how much, this heater reads too warm.",
    "lead_medium": "How far the heater's own reading runs ahead of the room after a while on Medium. Without a room sensor VCC trusts the heater's reading and this stays 0: only a room sensor or calibration tells you whether, and how much, this heater reads too warm.",
    "lead_high": "How far the heater's own reading runs ahead of the room after a while on High. Without a room sensor VCC trusts the heater's reading and this stays 0: only a room sensor or calibration tells you whether, and how much, this heater reads too warm.",
    "power_low": "Power of Low as a percent of High (Alutherm 2000: 800 of 2000 W = 40 %). Used by learning control and the block planner. Changing it changes what the learned loss number means: reset the learned data after a big change.",
    "power_medium": "Power of Medium as a percent of High (Alutherm 2000: 1200 of 2000 W = 60 %). Must be above Low.",
    "lag_minutes": "How quickly the heater lead builds up or fades after a stage change (time constant).",
    "lead_cap": "Without a room sensor the heater's own reading is the truth: the 'reads too warm' correction (the heater lead) counts for at most this much. Default 1 °C smooths the whole degrees; raise it only when a reference thermometer shows the heater reads much too warm.",
    "lead_fade_after": "Safety net: when heating has relied on the 'reads too warm' correction this long (the heater already reads the target, the estimate does not), the correction fades out in 30 minutes and the bare reading decides. It comes back after 30 minutes off. 0 switches the net off.",
    "manual_expiry": "How long a manual power stage (Low, Medium, High, Off) and hand control on the heater last before VCC regulates again (default 120 minutes, the same as Smart Heating Control's manual change). 0 keeps a manual stage until changed; hand control then lasts 120 minutes.",
    "anticipation_max": "Setpoint and valve backends only: hard ceiling on how far above the virtual target VCC may push the physical setpoint, to anticipate the room falling behind (see controller.py's demand-based anticipation). Always capped here regardless of what is learned.",
    "room_priority": "Only matters with another device in the same room (see room.py). A lower number goes first: that device gets the room's full demand, and a higher-numbered sibling only gets what is left once it is already delivering. Equal numbers (the default, 0 for every device) change nothing.",
    "house_priority": "The order in which electric heaters step down when the whole house connection (P1) runs towards its maximum: a lower number keeps its power longest (see controller.py's _power_capped_stage). Only matters once the house maximum and this heater's power on High are set. Dividing the boiler over rooms is SAT's job, not this setting's (Beslissing 10, docs/design/cv-ketelsturing-opentherm.md).",
    "power_high_watts": "This heater’s own power on High, in Watt (Alutherm 2000: 2000 W). Low and Medium (set above as a percent of High) are worked out from this automatically. 0 leaves it unset: no house or room power limit applies to this heater.",
    "room_max_power_watts": "Maximum combined power, in Watt, this room’s own group or fuse may draw (see house.py’s allocate_power()). 0 means no limit. Only matters once a heater in this room also has its own power on High set.",
}

# Settings only an electric heater with stages uses: its stages and their power, the
# Watt-based power limit (controller.py's _power_capped_stage, only for BACKEND_STAGE),
# the "reads too warm" lead of its own sensor, its reading limit, and House priority
# (since Beslissing 10 only the order in which heaters step down on a full connection).
# A CV valve or thermostat has none of these. The panel hides the same keys
# (vcc-panel-dev.js's STAGE_ONLY_KEYS); bouwplan V18, the owner, 2026-12-23.
STAGE_ONLY_KEYS = ("power_low", "power_medium", "power_high_watts", "heater_limit", "lead_low", "lead_medium",
                   "lead_high", "lead_cap", "lead_fade_after", "lag_minutes", "room_max_power_watts", "house_priority")
# And the other way round: the setpoint boost only exists for a setpoint or valve backend.
CV_ONLY_KEYS = ("anticipation_max",)


def applicable_keys(backend_kind):
    """The number entities a device of this backend_kind gets (pure, unit-testable). None for
    a room setting (room_settings.py): the room keeps those, not the device; the panel and the
    set_room_setting action change them (bouwplan V25: no entities per room)."""
    skip = CV_ONLY_KEYS if backend_kind == BACKEND_STAGE else STAGE_ONLY_KEYS
    return [k for k in SPECS if k not in skip and k not in ROOM_NUMBERS]


async def async_setup_entry(hass, entry, async_add_entities):
    ctrl = hass.data[DOMAIN][entry.entry_id]
    keys = applicable_keys(ctrl.backend_kind)
    # Entities an earlier version created for keys this device does not use stay in the
    # entity registry as "unavailable" otherwise: remove them. The stored values stay.
    registry = er.async_get(hass)
    for key in SPECS:
        if key in keys:
            continue
        entity_id = registry.async_get_entity_id("number", DOMAIN, f"{DOMAIN}_{ctrl.source}_{key}")
        if entity_id is not None:
            registry.async_remove(entity_id)
    async_add_entities([Setting(ctrl, key) for key in keys])

class Setting(TranslatedName, WriteOnChange, NumberEntity):
    _attr_should_poll = False
    def __init__(self, ctrl, key):
        self.ctrl, self.key = ctrl, key
        name, low, high, step, unit = SPECS[key]
        self._id_name = name
        self._attr_translation_key = key
        self._attr_extra_state_attributes = {"description": DESCRIPTIONS[key]}
        self._attr_unique_id = f"{DOMAIN}_{ctrl.source}_{key}"
        self._attr_native_min_value = low
        self._attr_native_max_value = high
        self._attr_native_step = step
        self._attr_native_unit_of_measurement = unit
        self._attr_device_info = {"identifiers": {(DOMAIN, ctrl.entry.entry_id)}}
        self._attr_entity_registry_enabled_default = key not in TUNING
    @property
    def native_value(self): return self.ctrl.values[self.key]
    async def async_added_to_hass(self): self.async_on_remove(self.ctrl.subscribe(self._changed))

    async def async_set_native_value(self, value): await self.ctrl.set_value(self.key, value)
