"""Meetgegevens zonder persoonsgegevens: namen, gebruikers en ids eruit, getallen ongemoeid.

Gebruikt door de export in het paneel (zodat een bestand meteen te delen is) en door
scripts/add_testdata.py (zodat testdata in de repo niets persoonlijks bevat). Puur Python, geen
Home Assistant. Twee keer toepassen geeft hetzelfde als een keer: daarop controleert de test van
tests/data.
"""
from __future__ import annotations

import re

# Sleutels die een naam of herkomst dragen: ze vervallen. Hun waarden worden ook uit andere teksten gehaald.
DROP_KEYS = frozenset({
    "user", "user_id", "user_name", "context", "context_id", "name", "friendly_name", "source_name",
    "climate_name", "title", "area", "area_id", "room_name", "devices", "device_info",
})

_DOMAINS = ("air_quality|automation|binary_sensor|button|climate|cover|device_tracker|fan|input_boolean|"
            "input_number|input_select|light|number|person|select|sensor|switch|weather|zone")
# Al anoniem of nagebootst: die blijven staan (anders is een tweede keer anonimiseren niet gelijk).
_SAFE_OBJECT = re.compile(r"^(anon_\d+|demo(_\w+)?|mock(_\w+)?)$")
_ENTITY = re.compile(rf"\b({_DOMAINS})\.([a-z0-9_]+)\b")
_ENTRY_ID = re.compile(r"\b01[0-9A-HJKMNP-TV-Z]{24}\b")
_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_IPV4 = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")
_MAC = re.compile(r"\b(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}\b")
REDACTED = "redacted"
USER_KEYS = frozenset({"user", "user_name"})


def _names(data, found):
    """Alle tekstwaarden onder een weg te laten sleutel (namen van mensen, apparaten en ruimtes)."""
    if isinstance(data, dict):
        for key, value in data.items():
            if key in USER_KEYS and isinstance(value, str):
                # Een gebruiker ook op voor- en achternaam apart, hoe kort ook.
                found.update(w for w in [value.strip(), *value.split()] if len(w) >= 2)
            elif key in DROP_KEYS:
                _texts(value, found)
            else:
                _names(value, found)
    elif isinstance(data, list):
        for value in data:
            _names(value, found)


def _texts(value, found):
    if isinstance(value, str):
        # Heel korte of technische woorden niet: die zouden gewone tekst stukmaken.
        if len(value.strip()) >= 4 and not _ENTITY.fullmatch(value):
            found.add(value.strip())
    elif isinstance(value, dict):
        for item in value.values():
            _texts(item, found)
    elif isinstance(value, list):
        for item in value:
            _texts(item, found)


class _Scrubber:
    def __init__(self, names):
        self.names = re.compile("|".join(rf"\b{re.escape(n)}\b" for n in sorted(names, key=len, reverse=True)),
                                re.IGNORECASE) if names else None
        self.entities: dict[str, str] = {}
        self.entries: dict[str, str] = {}

    def _entity(self, match):
        domain, object_id = match.group(1), match.group(2)
        if _SAFE_OBJECT.match(object_id):
            return match.group(0)
        return self.entities.setdefault(match.group(0), f"{domain}.anon_{len(self.entities) + 1}")

    def text(self, value: str) -> str:
        value = _ENTITY.sub(self._entity, value)
        value = _ENTRY_ID.sub(lambda m: self.entries.setdefault(m.group(0), f"entry_{len(self.entries) + 1}"), value)
        for pattern in (_EMAIL, _IPV4, _MAC):
            value = pattern.sub(REDACTED, value)
        if self.names:
            value = self.names.sub(REDACTED, value)
        return value

    def walk(self, data):
        if isinstance(data, dict):
            return {self.text(str(k)): self.walk(v) for k, v in data.items() if k not in DROP_KEYS}
        if isinstance(data, list):
            return [self.walk(v) for v in data]
        if isinstance(data, str):
            return self.text(data)
        return data


def anonymize(data, forbidden=()):
    """Een kopie van `data` zonder persoonsgegevens. `forbidden`: extra woorden die weg moeten."""
    names = {w for w in forbidden if w}
    _names(data, names)
    return _Scrubber(names).walk(data)
