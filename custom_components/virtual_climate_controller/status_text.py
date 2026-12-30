"""The Control status sensor's state in the Home Assistant language (Dutch or English).

The controller keeps its English text: the log and the exports use it, and the panel
translates it itself (frontend/panel/common.js, backendText; same Dutch wording here).
A status without a translation is shown as it is; tests/test_status_text.py fails for
a new one in the code.
"""
from __future__ import annotations

import re

STAGE_NL = {"off": "Uit", "low": "Laag", "medium": "Midden", "high": "Hoog"}

EXACT_NL = {
    "Starting": "Opstarten",
    "Synchronizing": "Synchroniseren",
    "Waiting for Home Assistant startup": "Wacht tot Home Assistant is gestart",
    "Waiting for physical heater": "Wacht tot het apparaat bereikbaar is",
    "Waiting for physical heater; OFF required": "Wacht op de kachel; die moet eerst uit",
    "Waiting for temperature": "Wacht op een temperatuur",
    "Virtual HVAC off": "Uit: de VCC-thermostaat staat uit",
    "Off: manual stage is Off": "Uit: handmatige stand staat op Uit",
    "Off for the power limit": "Uit: geen vermogen over binnen de vermogensgrens",
    "Off confirmed": "Uit bevestigd",
    "OFF requested; awaiting physical confirmation": "Uit gevraagd; wacht op bevestiging van de kachel",
    "Setpoint reached": "Doel bereikt",
    "Command failed": "Commando mislukt",
    "Eco passthrough": "Eco: 1-op-1 doorgeven",
    "1:1 passthrough": "1-op-1 doorgeven",
}


def _stage(word):
    return STAGE_NL[word]


def _number(text):
    return text.replace(".", ",")


_STAGE = r"(off|low|medium|high)"
_NUMBER = r"(-?\d+(?:\.\d+)?)"
# (pattern, Dutch text, how to write each captured part)
PATTERNS_NL = tuple((re.compile(pattern), text, parts) for pattern, text, parts in (
    (rf"Learning control: {_STAGE}", "Lerende regeling: {}", (_stage,)),
    (rf"Heating requested: {_STAGE}", "Verwarmen gevraagd: {}", (_stage,)),
    (rf"Holding {_STAGE}", "Houdt {} aan", (_stage,)),
    (rf"Waiting for {_STAGE}", "Wacht op {}", (_stage,)),
    (r"Hand control on the Eurom until (\d\d:\d\d)", "Handbediening op de kachel tot {}", (str,)),
    (rf"Electric heating on, setpoint {_NUMBER}", "Elektrische verwarming aan, instelpunt {} °C", (_number,)),
    (rf"Setpoint {_NUMBER} \((?:zone, )?target {_NUMBER} \+ {_NUMBER} anticipation\)",
     "Instelpunt {} °C (doel {} °C plus {} °C vooruit)", (_number, _number, _number)),
    (rf"Setpoint {_NUMBER} \((?:zone, )?no anticipation\)", "Instelpunt {} °C (niets vooruit)", (_number,)),
))


def translate(status: str, language: str) -> str:
    """The status in ``language`` ("nl" or "en", see explain.language)."""
    if language != "nl":
        return status
    if status in EXACT_NL:
        return EXACT_NL[status]
    for pattern, text, parts in PATTERNS_NL:
        match = pattern.fullmatch(status)
        if match:
            return text.format(*(write(value) for write, value in zip(parts, match.groups())))
    return status
