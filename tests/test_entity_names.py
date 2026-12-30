"""Entity names follow the Home Assistant language; entity ids and unique ids do not.

The ids below are the ones VCC made before the names were translated. Dashboards and the
docs use them, so a new install must get exactly these in every language.
"""
import json
from pathlib import Path

import pytest
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant.common import MockConfigEntry

from custom_components.virtual_climate_controller.const import CONF_BACKEND_TYPE, CONF_HEATER_ENTITY, DOMAIN

from .conftest import PHYSICAL, SETPOINT_PHYSICAL

BASE = Path(__file__).parent.parent / "custom_components" / "virtual_climate_controller"
LANGUAGES = ["en", "nl", "de"]

# (platform, unique id suffix) -> object id after "virtual_eurom_"
SHARED = {
    ("button", "reset_learning"): "reset_learned_values",
    ("number", "medium"): "medium_threshold",
    ("number", "high"): "high_threshold",
    ("number", "hysteresis"): "minimum_temperature_change",
    ("number", "delay"): "stability_delay",
    ("number", "max_overshoot"): "maximum_overshoot",
    ("number", "feedback_delay"): "command_feedback_delay",
    ("number", "manual_expiry"): "manual_power_and_hand_control_duration",
    ("number", "kp"): "learning_response_to_shortfall",
    ("number", "ki"): "learning_slow_correction",
    ("number", "room_priority"): "room_priority",
    ("select", "logging_level"): "logging_level",
    ("select", "operating_mode"): "operating_mode",
    ("select", "manual_power"): "manual_power",
    ("switch", "physical_override_enabled"): "physical_setpoint_override_enabled",
    ("sensor", "diag_room"): "room_temperature",
    ("sensor", "diag_outdoor"): "outdoor_temperature",
    ("sensor", "diag_status"): "control_status",
    ("sensor", "diag_requested_percent"): "requested_power_percent",
    ("sensor", "diag_lead"): "heater_lead",
    ("sensor", "diag_band_advice"): "band_advice",
    ("sensor", "diag_learned_advice"): "learned_advice",
    ("sensor", "situation"): "situation",
}
STAGE_ONLY = {
    ("number", "heater_limit"): "maximum_heater_reading",
    ("number", "lead_low"): "heater_lead_on_low",
    ("number", "lead_medium"): "heater_lead_on_medium",
    ("number", "lead_high"): "heater_lead_on_high",
    ("number", "power_low"): "power_on_low",
    ("number", "power_medium"): "power_on_medium",
    ("number", "lead_cap"): "maximum_reads_too_warm",
    ("number", "lead_fade_after"): "safety_net_fade_out_reads_too_warm_after",
    ("number", "power_high_watts"): "power_on_high",
    ("number", "lag_minutes"): "heater_lead_lag",
    ("sensor", "estimated_power"): "estimated_power",
    ("sensor", "estimated_energy"): "estimated_energy",
}
CV_ONLY = {("number", "anticipation_max"): "maximum_setpoint_boost"}
HOUSE = {("sensor.vcc_huis_tapwater_vandaag", f"{DOMAIN}_house_hot_water_today"),
         ("sensor.vcc_huis_gas_heating", f"{DOMAIN}_house_gas_heating"),
         ("sensor.vcc_huis_gas_hot_water", f"{DOMAIN}_house_gas_hot_water")}
# Only with an electric heater in the house.
HOUSE_ELECTRIC = {(f"sensor.vcc_huis_electric_heating_{suffix}", f"{DOMAIN}_house_{suffix}")
                  for suffix in ("estimated_power", "estimated_energy")}


def expected(source, extra):
    ids = {(f"{platform}.virtual_eurom_{object_id}", f"{DOMAIN}_{source}_{suffix}")
           for (platform, suffix), object_id in {**SHARED, **extra}.items()}
    return ids | HOUSE | (HOUSE_ELECTRIC if extra is STAGE_ONLY else set())


async def setup_vcc(hass, language, data):
    hass.config.language = language
    entry = MockConfigEntry(domain=DOMAIN, data=data, title="Virtual Eurom")
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return [e for e in er.async_get(hass).entities.values() if e.platform == DOMAIN and e.domain != "climate"]


@pytest.mark.parametrize("language", LANGUAGES)
async def test_heater_entity_ids(hass, eurom, language):
    entries = await setup_vcc(hass, language, {CONF_HEATER_ENTITY: PHYSICAL})
    assert {(e.entity_id, e.unique_id) for e in entries} == expected(PHYSICAL, STAGE_ONLY)
    if language != "de":
        assert_translated(language, entries)


@pytest.mark.parametrize("language", LANGUAGES)
async def test_thermostat_entity_ids(hass, setpoint_thermostat, language):
    entries = await setup_vcc(hass, language, {CONF_HEATER_ENTITY: SETPOINT_PHYSICAL, CONF_BACKEND_TYPE: "setpoint"})
    assert {(e.entity_id, e.unique_id) for e in entries} == expected(SETPOINT_PHYSICAL, CV_ONLY)
    if language != "de":
        assert_translated(language, entries)


def names(entries):
    return {e.entity_id: e.original_name for e in entries}


def friendly(hass, entity_id):
    return hass.states.get(entity_id).attributes["friendly_name"]


async def test_dutch_names(hass, eurom):
    entries = await setup_vcc(hass, "nl", {CONF_HEATER_ENTITY: PHYSICAL})
    found = names(entries)
    assert found["button.virtual_eurom_reset_learned_values"] == "Geleerde waarden wissen"
    assert found["number.virtual_eurom_medium_threshold"] == "Grens voor Midden"
    assert found["number.virtual_eurom_heater_lead_on_low"] == "Te warm gemeten op Laag"  # disabled by default
    assert found["select.virtual_eurom_operating_mode"] == "Werkwijze"
    assert found["sensor.virtual_eurom_situation"] == "Situatie"
    assert found["sensor.vcc_huis_tapwater_vandaag"] == "Tapwater vandaag"
    assert friendly(hass, "sensor.virtual_eurom_control_status") == "Virtual Eurom Status van de regeling"
    assert friendly(hass, "switch.virtual_eurom_physical_setpoint_override_enabled") == \
        "Virtual Eurom Instelling overnemen van de kachel"


@pytest.mark.parametrize("language", ["en", "de"])  # no German file: Home Assistant falls back to English
async def test_english_names(hass, eurom, language):
    entries = await setup_vcc(hass, language, {CONF_HEATER_ENTITY: PHYSICAL})
    found = names(entries)
    assert found["number.virtual_eurom_medium_threshold"] == "Medium threshold"
    assert found["sensor.vcc_huis_tapwater_vandaag"] == "Hot water today"
    assert friendly(hass, "sensor.virtual_eurom_control_status") == "Virtual Eurom Control status"


def assert_translated(language, entries):
    """A missing translation would silently fall back to the English id name."""
    translations = json.loads((BASE / "translations" / f"{language}.json").read_text(encoding="utf-8"))["entity"]
    for entry in entries:
        assert entry.original_name == translations[entry.domain][entry.translation_key]["name"], entry.entity_id
