"""What the heater is doing and why, in plain words, for dashboards built from standard cards.

The situation is a short fixed key (translated by Home Assistant and used to pick
the house picture); the explanation is one or two sentences in the Home Assistant
language, Dutch or English.
"""
from __future__ import annotations

from .const import BACKEND_STAGE, DOMAIN

SITUATIONS = (
    "heating", "at_target", "too_warm", "waiting", "manual", "hand_control",
    "off", "eco", "passthrough", "starting", "unavailable",
)
# The house picture per situation (files in frontend/huis/).
IMAGES = {
    "heating": "heating", "manual": "heating", "hand_control": "heating",
    "at_target": "at_target", "too_warm": "cooling", "waiting": "cooling",
    "off": "off", "eco": "at_target", "passthrough": "at_target",
    "starting": "off", "unavailable": "unavailable",
}
IMAGE_URL = f"/{DOMAIN}_panel/huis/{{}}.svg"
ON = ("low", "medium", "high")
# Above the target by this much the room counts as too warm rather than at target.
TOO_WARM = 0.5

TEXT = {
    "nl": {
        "unavailable": "De kachel is niet bereikbaar. VCC stuurt niets tot hij terug is.",
        "starting": "VCC wacht nog op een temperatuur van de kachel of de kamer.",
        "no_reading": "Uit: de kachel geeft geen temperatuur en er is geen kamersensor.",
        "off": "De thermostaat staat uit. De kachel blijft uit tot de thermostaat weer op Automatisch gaat.",
        "passthrough": "VCC geeft het doel 1-op-1 door; de kachel kiest zelf de stand.",
        "eco": "De kachel regelt zelf in zijn Eco-stand.",
        "hand_control": "Iemand bedient de kachel met de hand. VCC volgt tot {until} en stuurt tot dan niets.",
        "manual": "De stand staat met de hand op {stage}. Daarna kiest VCC weer zelf.",
        "heating": "{stage}, want het is {gap} te koud.",
        "heating_out": "{stage}, want het is {gap} te koud en buiten is het {outdoor}.",
        "at_target": "Het doel is bereikt, de kachel staat uit.",
        "too_warm": "Uit, want het is {over} te warm.",
        "waiting": "Uit: het is {gap} te koud, maar nog niet genoeg om de kachel aan te zetten.",
        "pending": "Het is {gap} te koud. VCC wacht nog {remaining} s of dat zo blijft en zet de kachel dan op {pending}.",
        "room": " Kamer {room}, doel {target}.",
    },
    "en": {
        "unavailable": "The heater cannot be reached. VCC sends nothing until it is back.",
        "starting": "VCC is waiting for a temperature from the heater or the room.",
        "no_reading": "Off: the heater gives no temperature and there is no room sensor.",
        "off": "The thermostat is off. The heater stays off until the thermostat is set to Auto again.",
        "passthrough": "VCC passes the target on as it is; the heater picks the stage itself.",
        "eco": "The heater controls itself in its Eco mode.",
        "hand_control": "Someone operates the heater by hand. VCC follows until {until} and sends nothing until then.",
        "manual": "The stage is set to {stage} by hand. After that VCC chooses again.",
        "heating": "{stage}, because it is {gap} too cold.",
        "heating_out": "{stage}, because it is {gap} too cold and {outdoor} outside.",
        "at_target": "The target is reached, the heater is off.",
        "too_warm": "Off, because it is {over} too warm.",
        "waiting": "Off: it is {gap} too cold, but not enough to switch the heater on.",
        "pending": "It is {gap} too cold. VCC waits {remaining} s to see if that stays, then sets the heater to {pending}.",
        "room": " Room {room}, target {target}.",
    },
}


def _num(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def situation(ctrl) -> str:
    """The one-word situation of a heater."""
    if not ctrl.available:
        return "unavailable"
    if ctrl.mode == "off":
        return "off"
    mode = ctrl.operating_mode
    if mode in ("passthrough", "eco"):
        return mode
    if ctrl.hold_active:
        return "hand_control"
    if ctrl.fan not in (None, "auto"):
        return "manual"
    gap = ctrl.delta
    if gap is None:
        return "starting"
    if ctrl.actual_power in ON:
        return "heating"
    if gap > 0:
        return "waiting"
    return "too_warm" if gap <= -TOO_WARM else "at_target"


def language(hass) -> str:
    return "nl" if str(hass.config.language or "").lower().startswith("nl") else "en"


def explanation(ctrl, lang: str = "en") -> str:
    """One or two plain sentences: what the heater does and why."""
    text = TEXT.get(lang, TEXT["en"])
    key = situation(ctrl)

    def temp(value, digits=1):
        value = _num(value)
        if value is None:
            return "?"
        shown = f"{value:.{digits}f}"
        return (shown.replace(".", ",") if lang == "nl" else shown) + " °C"

    gap = _num(ctrl.delta)
    values = {
        "stage": str(ctrl.actual_power if key != "manual" else ctrl.fan).capitalize(),
        "gap": temp(gap),
        "over": temp(-gap if gap is not None else None),
        "outdoor": temp(ctrl.measurement.outdoor_temperature, 0),
        "room": temp(ctrl.room_temperature if ctrl.room_temperature is not None else ctrl.current),
        "target": temp(ctrl.target),
        "until": "",
        "pending": str(getattr(ctrl, "pending", None) or "").capitalize(),
        "remaining": getattr(ctrl, "remaining", 0),
    }
    if key == "hand_control" and ctrl.hold_until is not None:
        from homeassistant.util import dt as dt_util
        values["until"] = f"{dt_util.as_local(ctrl.hold_until):%H:%M}"
    if key in ("starting", "waiting", "at_target", "too_warm") and getattr(ctrl, "backend_kind", None) == BACKEND_STAGE \
            and ctrl.current is None and not ctrl.has_room_sensor:
        key = "no_reading"
    elif key == "waiting" and getattr(ctrl, "pending", None) in ON:
        key = "pending"
    if key == "heating" and _num(ctrl.measurement.outdoor_temperature) is not None:
        key = "heating_out"
    sentence = text[key].format(**values)
    if key in ("heating", "heating_out", "at_target", "too_warm", "waiting", "pending", "manual", "hand_control"):
        sentence += text["room"].format(**values)
    return sentence


def image(ctrl) -> str:
    return IMAGE_URL.format(IMAGES[situation(ctrl)])
