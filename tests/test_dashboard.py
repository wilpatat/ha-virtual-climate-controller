"""Dashboard from standard cards: the Situation sensor, the house pictures and the generated YAML."""
import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import yaml
from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir

from custom_components.virtual_climate_controller import dashboard, explain
from custom_components.virtual_climate_controller.const import DOMAIN

from .conftest import PHYSICAL, VIRTUAL

ROOT = Path(__file__).parent.parent
COMPONENT = ROOT / "custom_components" / DOMAIN
SITUATION = "sensor.virtual_eurom_situation"


def fake(**kw):
    base = dict(available=True, mode="auto", operating_mode="band", hold_active=False, hold_until=None,
                fan="auto", delta=1.1, actual_power="medium", target=19.0, room_temperature=17.9, current=19,
                measurement=SimpleNamespace(outdoor_temperature=4.0))
    base.update(kw)
    return SimpleNamespace(**base)


def test_situations_cover_every_branch():
    cases = {
        "unavailable": fake(available=False), "off": fake(mode="off"), "eco": fake(operating_mode="eco"),
        "passthrough": fake(operating_mode="passthrough"), "hand_control": fake(hold_active=True),
        "manual": fake(fan="high"), "starting": fake(delta=None), "heating": fake(),
        "waiting": fake(actual_power="off", delta=0.3), "at_target": fake(actual_power="off", delta=-0.2),
        "too_warm": fake(actual_power="off", delta=-1.4),
    }
    for key, ctrl in cases.items():
        assert explain.situation(ctrl) == key, key
    assert set(cases) == set(explain.SITUATIONS)
    assert set(explain.IMAGES) == set(explain.SITUATIONS)


def test_explanation_in_dutch_and_english():
    nl = explain.explanation(fake(), "nl")
    assert nl == "Medium, want het is 1,1 °C te koud en buiten is het 4 °C. Kamer 17,9 °C, doel 19,0 °C."
    en = explain.explanation(fake(actual_power="off", delta=-1.4, room_temperature=20.4), "en")
    assert en == "Off, because it is 1.4 °C too warm. Room 20.4 °C, target 19.0 °C."
    assert "?" not in explain.explanation(fake(measurement=SimpleNamespace(outdoor_temperature=None)), "nl")
    waiting = explain.explanation(fake(actual_power="off", delta=1.1, pending="low", remaining=40), "nl")
    assert waiting.startswith("Het is 1,1 °C te koud. VCC wacht nog 40 s of dat zo blijft en zet de kachel dan op Low.")


def test_every_situation_has_a_picture_and_a_translation():
    for img in set(explain.IMAGES.values()):
        assert (COMPONENT / "frontend" / "huis" / f"{img}.svg").is_file()
    for fn in ("strings.json", "translations/en.json", "translations/nl.json"):
        states = json.loads((COMPONENT / fn).read_text())["entity"]["sensor"]["situation"]["state"]
        assert set(states) == set(explain.SITUATIONS), fn


def test_minimum_versions_agree():
    deps = json.loads((COMPONENT / "dashboard_dependencies.json").read_text())
    assert json.loads((ROOT / "hacs.json").read_text())["homeassistant"] == deps["homeassistant"]


async def test_situation_sensor(hass: HomeAssistant, controller, eurom):
    state = hass.states.get(SITUATION)
    assert state is not None
    assert state.state in explain.SITUATIONS
    assert state.attributes["options"] == list(explain.SITUATIONS)
    assert state.attributes["image"].startswith(f"/{DOMAIN}_panel/huis/")
    assert state.attributes["explanation"]


async def test_lead_sensor_is_enabled_for_new_installs(hass: HomeAssistant, controller):
    assert hass.states.get("sensor.virtual_eurom_heater_lead") is not None


async def test_generate_standard_dashboard(hass: HomeAssistant, controller):
    result = await hass.services.async_call(DOMAIN, dashboard.SERVICE, {}, blocking=True, return_response=True)
    assert result["heaters"] == 1 and result["warnings"] == []
    text = result["yaml"]
    assert text.startswith("# VCC dashboard, style standard")
    # Pasting this into a dashboard's raw configuration editor replaces its whole config, which
    # Home Assistant only accepts starting with "views:" (besides comment lines); a leading
    # "title: VCC" line used to sit between the header comment and "views:" and got rejected.
    first_code_line = next(line for line in text.splitlines() if not line.startswith("#") and line.strip())
    assert first_code_line == "views:"
    config = yaml.safe_load(text)
    assert "title" not in config
    house, room = config["views"]
    assert house["path"] == "huis"
    cards = [c for s in room["sections"] for c in s["cards"]]
    types = {c["type"] for c in cards}
    assert {"picture-elements", "thermostat", "tile", "markdown", "history-graph"} <= types
    assert not any(t.startswith("custom:") for t in types)
    thermostat = next(c for c in cards if c["type"] == "thermostat")
    assert thermostat["entity"] == VIRTUAL
    picture = next(c for c in cards if c["type"] == "picture-elements")
    assert picture["entity"] == SITUATION and set(picture["state_image"]) == set(explain.SITUATIONS)
    assert any(c.get("entity") == PHYSICAL for c in cards)
    totals = next(c for s in house["sections"] for c in s["cards"] if c["type"] == "markdown")
    assert VIRTUAL in totals["content"] and SITUATION in totals["content"]


async def test_thermostat_card_offers_only_the_modes_the_heater_has(hass: HomeAssistant, controller, monkeypatch):
    """A fan-mode heater offers Automatisch; a CV thermostat (setpoint) only Uit and Verwarmen,
    so the picker never offers a mode that VCC rejects with "HVAC mode auto is not valid"."""
    async def thermostat_modes():
        result = await hass.services.async_call(DOMAIN, dashboard.SERVICE, {}, blocking=True, return_response=True)
        config = yaml.safe_load(result["yaml"])
        cards = [c for v in config["views"] for s in v["sections"] for c in s["cards"]]
        thermostat = next(c for c in cards if c["type"] == "thermostat")
        return thermostat["features"][0]["hvac_modes"]

    assert await thermostat_modes() == ["off", "auto"]
    monkeypatch.setattr(controller, "backend_kind", "setpoint")
    assert await thermostat_modes() == ["off", "heat"]


async def test_requested_power_gauge_in_standard_dashboard(hass: HomeAssistant, controller):
    result = await dashboard.async_generate(hass, "standard")
    config = yaml.safe_load(result["yaml"])
    room = config["views"][1]
    gauges = [c for s in room["sections"] for c in s["cards"] if c["type"] == "gauge"]
    # requested_percent is enabled by default; band_advice and learned_advice are not, so
    # on a fresh install only one gauge is generated, not three broken ones.
    assert [g["entity"] for g in gauges] == ["sensor.virtual_eurom_requested_power_percent"]


async def test_house_totals_template_renders(hass: HomeAssistant, controller):
    from homeassistant.helpers.template import Template

    result = await dashboard.async_generate(hass, "standard")
    house = yaml.safe_load(result["yaml"])["views"][0]
    content = next(c for s in house["sections"] for c in s["cards"] if c["type"] == "markdown")["content"]
    rendered = Template(content, hass).async_render(parse_result=False)
    assert "/1 heaters on" in rendered
    assert "| Virtual Eurom |" in rendered


async def test_mushroom_without_resource_raises_a_repair(hass: HomeAssistant, controller):
    with patch.object(dashboard, "async_resource_loaded", return_value=False):
        result = await dashboard.async_generate(hass, "mushroom")
    assert result["warnings"]
    assert ir.async_get(hass).async_get_issue(DOMAIN, dashboard.ISSUE_MUSHROOM)
    types = {c["type"] for v in yaml.safe_load(result["yaml"])["views"] for s in v["sections"] for c in s["cards"]}
    assert "custom:mushroom-climate-card" in types
    with patch.object(dashboard, "async_resource_loaded", return_value=True):
        result = await dashboard.async_generate(hass, "mushroom")
    assert not result["warnings"]
    assert ir.async_get(hass).async_get_issue(DOMAIN, dashboard.ISSUE_MUSHROOM) is None


async def test_resource_check_reads_lovelace_resources(hass: HomeAssistant):
    class Resources:
        loaded = True
        def async_items(self):
            return [{"url": "/hacsfiles/lovelace-mushroom/mushroom.js?hacstag=1", "type": "module"}]

    assert await dashboard.async_resource_loaded(hass, "mushroom") is None
    hass.data["lovelace"] = SimpleNamespace(resources=Resources())
    assert await dashboard.async_resource_loaded(hass, "mushroom") is True
    assert await dashboard.async_resource_loaded(hass, "bubble") is False


async def test_old_home_assistant_gets_a_repair(hass: HomeAssistant):
    with patch("homeassistant.const.__version__", "2024.5.0"):
        await dashboard.async_check_versions(hass)
    assert ir.async_get(hass).async_get_issue(DOMAIN, dashboard.ISSUE_HA_OLD)
    await dashboard.async_check_versions(hass)
    assert ir.async_get(hass).async_get_issue(DOMAIN, dashboard.ISSUE_HA_OLD) is None
