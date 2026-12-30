"""A ready dashboard for all VCC heaters, built from standard (or Mushroom) cards.

VCC ships no dashboard card of its own: it provides the entities and the house
pictures, and the action ``virtual_climate_controller.generate_dashboard`` returns a
dashboard in YAML with the real entity ids filled in. The user pastes it in a new
dashboard. Home Assistant (and Mushroom) keep the cards working across updates.
"""
from __future__ import annotations

import json
from pathlib import Path

import voluptuous as vol
from homeassistant.core import HomeAssistant, ServiceCall, ServiceResponse, SupportsResponse
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers import issue_registry as ir
import yaml

from . import explain, ha_compat
from .const import BACKEND_STAGE, DOMAIN

SERVICE = "generate_dashboard"
STYLES = ("standard", "mushroom")
SCHEMA = vol.Schema({vol.Optional("style", default="standard"): vol.In(STYLES)})
ISSUE_MUSHROOM = "mushroom_missing"
ISSUE_HA_OLD = "ha_too_old"
DEPENDENCIES = Path(__file__).parent / "dashboard_dependencies.json"
DOCS = "https://github.com/wilpatat/ha-virtual-climate-controller/blob/main/docs/dashboard.md"

WORDS = {
    "nl": {"house": "Huis", "whole": "Hele huis", "now": "Nu", "room": "Kamer (geschat)", "eurom": "Kachel meet",
           "lead": "Te warm gemeten", "outdoor": "Buiten", "why": "Waarom", "history": "Laatste 6 uur",
           "day": "Laatste 24 uur", "on": "kachels aan", "avg": "Gemiddeld binnen", "cold": "Koudste ruimte",
           "col": "| Ruimte | Kamer | Doel | Situatie |", "open": "Open VCC", "rooms": "Ruimtes",
           "band": "Bandadvies", "learned": "Lerend advies", "requested": "Gevraagd vermogen"},
    "en": {"house": "House", "whole": "Whole house", "now": "Now", "room": "Room (estimated)", "eurom": "Heater reads",
           "lead": "Reads too warm", "outdoor": "Outside", "why": "Why", "history": "Last 6 hours",
           "day": "Last 24 hours", "on": "heaters on", "avg": "Average inside", "cold": "Coldest room",
           "col": "| Room | Room temp | Target | Situation |", "open": "Open VCC", "rooms": "Rooms",
           "band": "Band advice", "learned": "Learned advice", "requested": "Requested power"},
}


async def async_check_versions(hass: HomeAssistant) -> None:
    """A repair issue when Home Assistant is older than the dashboard cards need.

    HACS refuses such an install already; this covers manual installs and downgrades.
    """
    from awesomeversion import AwesomeVersion
    from homeassistant.const import __version__ as ha_version

    needed = (await hass.async_add_executor_job(_dependencies))["homeassistant"]
    if AwesomeVersion(ha_version) < AwesomeVersion(needed):
        ir.async_create_issue(hass, DOMAIN, ISSUE_HA_OLD, is_fixable=False, severity=ir.IssueSeverity.WARNING,
                              translation_key=ISSUE_HA_OLD, translation_placeholders={"needed": needed, "current": ha_version},
                              learn_more_url=DOCS)
    else:
        ir.async_delete_issue(hass, DOMAIN, ISSUE_HA_OLD)


def async_register(hass: HomeAssistant) -> None:
    async def _generate(call: ServiceCall) -> ServiceResponse:
        return await async_generate(hass, call.data.get("style", "standard"))

    hass.services.async_register(DOMAIN, SERVICE, _generate, schema=SCHEMA,
                                 supports_response=SupportsResponse.ONLY)


async def async_generate(hass: HomeAssistant, style: str = "standard") -> dict:
    """The dashboard as YAML text, plus warnings about missing cards."""
    lang = explain.language(hass)
    heaters = heater_entities(hass)
    warnings = []
    if style == "mushroom":
        found = await async_resource_loaded(hass, "mushroom")
        if found is False:
            ir.async_create_issue(hass, DOMAIN, ISSUE_MUSHROOM, is_fixable=False, is_persistent=False,
                                  severity=ir.IssueSeverity.WARNING, translation_key=ISSUE_MUSHROOM,
                                  learn_more_url=DOCS)
            warnings.append("Mushroom is not loaded as a dashboard resource; install it from HACS first.")
        elif found:
            ir.async_delete_issue(hass, DOMAIN, ISSUE_MUSHROOM)
    config = build(heaters, style, lang)
    deps = await hass.async_add_executor_job(_dependencies)
    header = (f"# VCC dashboard, style {style}, made by VCC {deps.get('vcc', '')}."
              f" Needs Home Assistant {deps['homeassistant']} or newer"
              + (f" and Mushroom {deps['mushroom']} or newer." if style == "mushroom" else ".")
              + "\n")
    return {"yaml": header + dump(config), "heaters": len(heaters), "warnings": warnings}


class _Dumper(yaml.SafeDumper):
    """Templates as readable | blocks, keys in the order the cards define them."""


def _str(dumper, value):
    style = "|" if "\n" in value else None
    return dumper.represent_scalar("tag:yaml.org,2002:str", value, style=style)


_Dumper.add_representer(str, _str)


def dump(config: dict) -> str:
    return yaml.dump(config, Dumper=_Dumper, sort_keys=False, allow_unicode=True, width=1000)


def _dependencies() -> dict:
    data = json.loads(DEPENDENCIES.read_text())
    try:
        data["vcc"] = json.loads((Path(__file__).parent / "manifest.json").read_text())["version"]
    except (OSError, ValueError, KeyError):
        pass
    return data


async def async_resource_loaded(hass: HomeAssistant, name: str) -> bool | None:
    """Whether a dashboard resource whose url contains ``name`` is loaded; None if unknown."""
    data = hass.data.get("lovelace")
    resources = getattr(data, "resources", None)
    if resources is None and isinstance(data, dict):
        resources = data.get("resources")
    if resources is None:
        return None
    try:
        if not getattr(resources, "loaded", True):
            await resources.async_load()
            resources.loaded = True
        items = resources.async_items()
    except Exception:  # noqa: BLE001 - an internal API; never fail the action on it
        return None
    return any(name in str(item.get("url", "")).lower() for item in items)


def heater_entities(hass: HomeAssistant) -> list[dict]:
    """Per heater: its name (the area when it has one) and the entity ids the cards use."""
    ents = er.async_get(hass)
    areas = ar.async_get(hass)
    found = []
    for ctrl in hass.data.get(DOMAIN, {}).values():
        base = f"{DOMAIN}_{ctrl.source}"

        # base is bound as a default: these helpers are only called inside this iteration, but a
        # closure over the loop variable would silently change if they ever outlived it.
        def entity(domain, suffix="", base=base):
            return ents.async_get_entity_id(domain, DOMAIN, base + suffix)

        def enabled_entity(domain, suffix="", base=base):
            # band_advice and learned_advice are disabled by default (see sensor.py); only put
            # them in the generated dashboard once the person has actually enabled them, or the
            # gauge just shows "unavailable".
            entity_id = entity(domain, suffix)
            if entity_id is None:
                return None
            reg_entry = ents.async_get(entity_id)
            return entity_id if reg_entry and reg_entry.disabled_by is None else None

        climate = entity("climate")
        if climate is None:
            continue
        device = ha_compat.vcc_device(hass, ctrl.entry.entry_id)
        area_id = device.area_id if device else None
        if area_id is None:
            physical = ents.async_get(ctrl.source)
            area_id = physical.area_id if physical else None
        area = areas.async_get_area(area_id) if area_id else None
        found.append({
            "name": area.name if area else ctrl.name,
            "climate": climate,
            # Alleen de stage-kachels kennen Automatisch; een CV-thermostaat heeft Uit en Verwarmen.
            "hvac_modes": ["off", "auto"] if ctrl.backend_kind == BACKEND_STAGE else ["off", "heat"],
            "physical": ctrl.source,
            "situation": entity("sensor", "_situation"),
            "room": entity("sensor", "_diag_room"),
            "outdoor": entity("sensor", "_diag_outdoor"),
            "lead": entity("sensor", "_diag_lead"),
            "requested": entity("sensor", "_diag_requested_percent"),
            "band": enabled_entity("sensor", "_diag_band_advice"),
            "learned": enabled_entity("sensor", "_diag_learned_advice"),
        })
    return sorted(found, key=lambda h: h["name"].lower())


def _slug(name: str) -> str:
    return "".join(c if c.isalnum() else "-" for c in name.lower()).strip("-") or "kachel"


def build(heaters: list[dict], style: str, lang: str) -> dict:
    # Only "views": pasting this into a dashboard's raw configuration editor replaces that
    # dashboard's own config, and HA expects the YAML to start with "views:" there; a top-level
    # "title" here would shadow the dashboard's own title and is not needed (the house view
    # already carries its own title).
    w = WORDS.get(lang, WORDS["en"])
    views = [_house_view(heaters, style, w)]
    views += [_heater_view(h, style, w) for h in heaters]
    return {"views": views}


def _house_view(heaters, style, w):
    rows = [{"n": h["name"], "c": h["climate"], "s": h["situation"]} for h in heaters if h["situation"]]
    setup = (
        "{%- set rooms = " + json.dumps(rows, ensure_ascii=False) + " -%}\n"
        "{%- set on = rooms | map(attribute='s') | map('state_attr', 'stage')"
        " | select('in', ['low', 'medium', 'high']) | list | count -%}\n"
        "{%- set ns = namespace(t=none, n='', sum=0, count=0) -%}\n"
        "{%- for r in rooms -%}{%- set t = state_attr(r.c, 'current_temperature') -%}"
        "{%- if t is number -%}{%- set ns.sum = ns.sum + t -%}{%- set ns.count = ns.count + 1 -%}"
        "{%- if ns.t is none or t < ns.t -%}{%- set ns.t = t -%}{%- set ns.n = r.n -%}{%- endif -%}"
        "{%- endif -%}{%- endfor -%}\n"
    )
    summary = f"{{{{ on }}}}/{{{{ rooms | count }}}} {w['on']}"
    totals = (
        setup + f"**{summary}**"
        f"{{% if ns.count %}} · {w['avg']} {{{{ (ns.sum / ns.count) | round(1) }}}} °C"
        f" · {w['cold']}: {{{{ ns.n }}}} {{{{ ns.t }}}} °C{{% endif %}}\n\n"
        f"{w['col']}\n|---|---|---|---|\n"
        "{% for r in rooms %}| {{ r.n }} | {{ state_attr(r.c, 'current_temperature') }}°"
        " | {{ state_attr(r.c, 'temperature') }}° | {{ state_translated(r.s) }} |\n{% endfor %}"
    )
    outdoor = next((h["outdoor"] for h in heaters if h["outdoor"]), None)
    overview = [{"type": "heading", "heading": w["whole"]}]
    if style == "mushroom":
        chips = [{"type": "template", "icon": "mdi:radiator", "content": setup + summary}]
        if outdoor:
            chips.append({"type": "entity", "entity": outdoor, "icon": "mdi:weather-partly-cloudy"})
        chips.append({"type": "action", "icon": "mdi:open-in-new",
                      "tap_action": {"action": "navigate", "navigation_path": "/vcc"}})
        overview.append({"type": "custom:mushroom-chips-card", "chips": chips})
    overview.append({"type": "markdown", "content": totals})
    if outdoor and style != "mushroom":
        overview.append({"type": "tile", "entity": outdoor, "name": w["outdoor"]})
    rooms = [{"type": "heading", "heading": w["rooms"]}]
    for h in heaters:
        if style == "mushroom":
            rooms.append({"type": "custom:mushroom-climate-card", "entity": h["climate"], "name": h["name"],
                          "hvac_modes": h["hvac_modes"], "show_temperature_control": True,
                          "tap_action": {"action": "navigate", "navigation_path": _slug(h["name"])}})
        else:
            rooms.append({"type": "tile", "entity": h["climate"], "name": h["name"],
                          "state_content": "current_temperature",
                          "tap_action": {"action": "navigate", "navigation_path": _slug(h["name"])},
                          "features": [{"type": "target-temperature"}], "grid_options": {"columns": 6}})
    graph = [{"type": "heading", "heading": w["day"]},
             {"type": "history-graph", "hours_to_show": 24,
              "entities": [{"entity": h["room"] or h["climate"], "name": h["name"]} for h in heaters]}]
    return {"title": w["house"], "path": "huis", "type": "sections",
            "max_columns": 3,
            "sections": [{"type": "grid", "column_span": 2, "cards": overview}, {"type": "grid", "cards": rooms},
                         {"type": "grid", "cards": graph}]}


def _picture(h, w):
    label = {"background-color": "rgba(255,255,255,0.9)", "border-radius": "10px", "padding": "2px 8px",
             "font-weight": "600", "color": "#18212b"}
    elements = [
        {"type": "state-label", "entity": h["room"] or h["climate"], **({} if h["room"] else {"attribute": "current_temperature", "suffix": " °C"}),
         "style": {**label, "left": "47%", "top": "56%", "color": "#d9774f", "font-size": "18px"}},
        {"type": "state-label", "entity": h["situation"],
         "style": {**label, "left": "50%", "top": "91%", "font-size": "13px"}},
    ]
    if h["outdoor"]:
        elements.append({"type": "state-label", "entity": h["outdoor"],
                         "style": {**label, "left": "90%", "top": "36%", "color": "#4f73a8", "font-size": "16px"}})
    return {"type": "picture-elements", "entity": h["situation"],
            "image": explain.IMAGE_URL.format("off"),
            "state_image": {s: explain.IMAGE_URL.format(img) for s, img in explain.IMAGES.items()},
            "elements": elements}


def _heater_view(h, style, w):
    why = (f"**{{{{ state_translated('{h['situation']}') }}}}**\n\n"
           f"{{{{ state_attr('{h['situation']}', 'explanation') }}}}") if h["situation"] else ""
    left = [{"type": "heading", "heading": h["name"]}]
    if h["situation"]:
        left.append(_picture(h, w))
    if style == "mushroom":
        left.append({"type": "custom:mushroom-climate-card", "entity": h["climate"], "name": h["name"],
                     "hvac_modes": h["hvac_modes"], "show_temperature_control": True})
    else:
        left.append({"type": "thermostat", "entity": h["climate"], "name": h["name"],
                     "features": [{"type": "climate-hvac-modes", "hvac_modes": h["hvac_modes"]},
                                  {"type": "climate-fan-modes", "style": "dropdown"}]})
    tiles = [(h["room"], w["room"], {}),
             (h["physical"], w["eurom"], {"state_content": "current_temperature", "icon": "mdi:radiator"}),
             (h["lead"], w["lead"], {"icon": "mdi:thermometer-chevron-up"}),
             (h["outdoor"], w["outdoor"], {"icon": "mdi:weather-partly-cloudy"})]
    # The same chain the panel shows graphically ("Aansturing nu"): band advice, learned advice,
    # requested power. As gauges so it reads at a glance, not as three more lines of text.
    gauges = [(h["band"], w["band"], "mdi:signal"), (h["learned"], w["learned"], "mdi:school"),
              (h["requested"], w["requested"], "mdi:radiator")]
    right = [{"type": "heading", "heading": w["now"]}]
    if style == "mushroom":
        chips = [{"type": "entity", "entity": e, "content_info": "state", "name": n}
                 for e, n, extra in tiles if e and not extra]
        chips += [{"type": "entity", "entity": e, "content_info": "state", "name": n, "icon": icon}
                  for e, n, icon in gauges if e]
        chips.append({"type": "action", "icon": "mdi:open-in-new",
                      "tap_action": {"action": "navigate", "navigation_path": "/vcc"}})
        right.append({"type": "custom:mushroom-chips-card", "chips": chips})
        if h["situation"]:
            right.append({"type": "custom:mushroom-template-card", "entity": h["situation"],
                          "primary": f"{{{{ state_translated('{h['situation']}') }}}}",
                          "secondary": f"{{{{ state_attr('{h['situation']}', 'explanation') }}}}",
                          "multiline_secondary": True, "icon": "mdi:help-circle-outline",
                          "color": "{% set s = states(entity) %}{{ 'deep-orange' if s in ['heating', 'manual', 'hand_control']"
                                   " else 'blue' if s in ['too_warm', 'waiting'] else 'green' if s == 'at_target' else 'grey' }}"})
    else:
        for entity_id, name, extra in tiles:
            if entity_id:
                right.append({"type": "tile", "entity": entity_id, "name": name,
                              "grid_options": {"columns": 4}, **extra})
        for entity_id, name, icon in gauges:
            if entity_id:
                right.append({"type": "gauge", "entity": entity_id, "name": name, "icon": icon,
                              "min": 0, "max": 100, "needle": True, "grid_options": {"columns": 4}})
        if why:
            right.append({"type": "markdown", "title": w["why"], "content": why})
    right += [{"type": "history-graph", "title": w["history"], "hours_to_show": 6,
               "entities": [{"entity": h["climate"], "name": h["name"]}]}]
    return {"title": h["name"], "path": _slug(h["name"]), "type": "sections",
            "max_columns": 2,
            "sections": [{"type": "grid", "cards": left}, {"type": "grid", "cards": right}]}
