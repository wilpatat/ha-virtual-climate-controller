"""Gezondheidscheck, situaties: per setup exact de meldingen en hun kleur (rood, oranje, grijs).

Elke situatie is een echte combinatie die je in het paneel kunt krijgen. De verwachting staat erbij,
zodat een wijziging in de regels meteen opvalt.
"""
import pytest

from custom_components.virtual_climate_controller.const import BACKEND_CV_ZONE, BACKEND_SETPOINT
from custom_components.virtual_climate_controller.health_check import FAULT, INFO, LIMIT, findings


def _house(**over):
    base = {"max_power_watts": 22000, "p1_power_sensor": "sensor.p1", "outdoor_weather": "weather.x",
            "outdoor_sensor": None}
    return {**base, **over}


def _device(**over):
    base = {"entry_id": "e1", "name": "Kachel 1", "backend_kind": "stage", "power_high_watts": 2000,
            "available": True, "learned_samples": 10, "warnings": [], "temperature": None}
    return {**base, **over}


def _room(**over):
    base = {"key": "keuken", "name": "Keuken", "house_priority": 1, "room_max_power_watts": 4000,
            "sensors": ["sensor.keuken"], "devices": [_device()]}
    return {**base, **over}


def _hal(**over):
    base = {"key": "hal", "name": "Hal", "house_priority": 2, "devices": [_device(entry_id="e2")]}
    return _room(**{**base, **over})


SITUATIONS = [
    pytest.param(
        _house(), [_room(), _hal()], set(),
        id="compleet: niets te melden",
    ),
    pytest.param(
        _house(max_power_watts=None, p1_power_sensor=None), [_room()],
        {("house_max_missing", FAULT), ("house_p1_missing", FAULT)},
        id="geen P1-meter en geen huismaximum: rood",
    ),
    pytest.param(
        _house(outdoor_weather=None, outdoor_sensor=None), [_room()],
        {("outdoor_missing", LIMIT)},
        id="geen buitenbron: oranje, geen rood",
    ),
    pytest.param(
        _house(), [_room(sensors=[], devices=[_device(backend_kind=BACKEND_CV_ZONE, temperature=18.0,
                                                       power_high_watts=None)])],
        {("room_sensor_device_only", LIMIT)},
        id="kraan met eigen temperatuur, geen kamersensor: oranje",
    ),
    pytest.param(
        _house(), [_room(sensors=[], devices=[_device(backend_kind=BACKEND_CV_ZONE, temperature=None,
                                                       power_high_watts=None)])],
        {("room_sensor_missing", FAULT)},
        id="kraan zonder temperatuur, geen kamersensor: rood",
    ),
    pytest.param(
        _house(), [_room(sensors=[], devices=[_device(backend_kind=BACKEND_SETPOINT, temperature=18.0,
                                                       power_high_watts=None)])],
        {("room_sensor_missing", FAULT)},
        id="thermostaat met temperatuur, geen kamersensor: rood (alleen een kraan telt)",
    ),
    pytest.param(
        _house(), [_room(sensors=["sensor.a", "sensor.b"], sensors_unusable=["sensor.b"])],
        {("room_sensor_gone", LIMIT)},
        id="een van twee kamersensoren weg of onbeschikbaar: oranje",
    ),
    pytest.param(
        _house(), [_room(devices=[_device(power_high_watts=None)])],
        {("power_high_missing", FAULT)},
        id="elektrische kachel zonder hoog-vermogen: rood",
    ),
    pytest.param(
        _house(), [_room(devices=[_device(available=False)])],
        {("device_unavailable", FAULT)},
        id="kachel niet bereikbaar: rood",
    ),
    pytest.param(
        _house(), [_room(house_priority=1), _hal(house_priority=1)],
        {("priorities_equal", INFO)},
        id="alle ruimtes even belangrijk: grijs, een suggestie",
    ),
    pytest.param(
        _house(), [_room(room_max_power_watts=None,
                         devices=[_device(), _device(entry_id="e2", name="Kachel 2")])],
        {("room_max_missing", LIMIT)},
        id="ruimte met twee kachels zonder maximum: oranje",
    ),
    pytest.param(
        _house(outdoor_weather=None, outdoor_sensor=None), [_room(sensors=[])],
        {("room_sensor_missing", FAULT), ("outdoor_missing", LIMIT)},
        id="rood en oranje tegelijk: beide zichtbaar, rood gaat voor",
    ),
]


@pytest.mark.parametrize(("house", "rooms", "expected"), SITUATIONS)
def test_situation_gives_exactly_these_findings(house, rooms, expected):
    got = {(f["code"], f["kind"]) for f in findings(house, rooms)}
    assert got == expected
