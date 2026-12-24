"""The gezondheidscheck (health_check.py): what a complete setup needs, and where to fix it."""
from homeassistant.core import HomeAssistant

from custom_components.virtual_climate_controller.const import BACKEND_CV_ZONE, BACKEND_STAGE
from custom_components.virtual_climate_controller.health_check import FAULT, INFO, LIMIT, findings


def _house(**over):
    base = {"max_power_watts": 22000, "p1_power_sensor": "sensor.p1", "outdoor_weather": "weather.x",
            "outdoor_sensor": None}
    return {**base, **over}


def _device(**over):
    base = {"entry_id": "e1", "name": "Kachel 1", "backend_kind": BACKEND_STAGE, "power_high_watts": 2000,
            "available": True, "learned_samples": 10, "warnings": []}
    return {**base, **over}


def _room(**over):
    base = {"key": "keuken", "name": "Keuken", "house_priority": 1, "room_max_power_watts": 4000,
            "sensors": ["sensor.keuken"], "devices": [_device()]}
    return {**base, **over}


def _codes(items):
    return [f["code"] for f in items]


def test_a_complete_setup_has_no_findings():
    assert findings(_house(), [_room(), _room(key="hal", name="Hal", house_priority=2, devices=[_device(entry_id="e2")])]) == []


def test_missing_house_maximum_and_p1_are_limits():
    items = findings(_house(max_power_watts=None, p1_power_sensor=None), [_room()])
    by = {f["code"]: f for f in items}
    assert by["house_max_missing"]["kind"] == LIMIT and by["house_max_missing"]["scope"] == "house"
    assert by["house_p1_missing"]["kind"] == LIMIT


def test_no_outdoor_reading_is_only_a_suggestion():
    items = findings(_house(outdoor_weather=None, outdoor_sensor=None), [_room()])
    assert [(f["code"], f["kind"]) for f in items] == [("outdoor_missing", INFO)]


def test_room_without_sensor_is_a_limit_on_that_room():
    items = findings(_house(), [_room(sensors=[])])
    assert ("room_sensor_missing", "keuken") in [(f["code"], f["key"]) for f in items]
    assert [f["kind"] for f in items if f["code"] == "room_sensor_missing"] == [LIMIT]


def test_room_maximum_only_asked_for_a_room_with_several_heaters():
    one = findings(_house(), [_room(room_max_power_watts=None)])
    assert "room_max_missing" not in _codes(one)
    two = findings(_house(), [_room(room_max_power_watts=None, devices=[_device(), _device(entry_id="e2")])])
    assert "room_max_missing" in _codes(two)


def test_a_cv_zone_is_not_asked_for_a_high_setting_or_learning():
    zone = _device(backend_kind=BACKEND_CV_ZONE, power_high_watts=None, learned_samples=0)
    assert _codes(findings(_house(), [_room(devices=[zone])])) == []


def test_eurom_without_high_setting_is_a_limit_and_no_learning_is_a_suggestion():
    items = findings(_house(), [_room(devices=[_device(power_high_watts=None, learned_samples=0)])])
    kinds = {f["code"]: f["kind"] for f in items}
    assert kinds == {"power_high_missing": LIMIT, "learning_not_started": INFO}


def test_an_unreachable_device_is_a_fault():
    items = findings(_house(), [_room(devices=[_device(available=False)])])
    assert [(f["code"], f["kind"]) for f in items] == [("device_unavailable", FAULT)]


def test_equal_priorities_across_rooms_is_a_suggestion():
    items = findings(_house(), [_room(house_priority=2), _room(key="hal", name="Hal", house_priority=2,
                                                              devices=[_device(entry_id="e2")])])
    assert ("priorities_equal", INFO) in [(f["code"], f["kind"]) for f in items]


def test_the_heaters_own_warnings_pass_with_their_kind_and_details():
    warnings = [{"code": "sensor_shared", "entity_id": "sensor.keuken", "sensors": ["sensor.keuken"], "heaters": ["a", "b"]},
                {"code": "reads_too_warm_often", "trips": 4}]
    items = findings(_house(), [_room(devices=[_device(warnings=warnings)])])
    by = {f["code"]: f for f in items}
    assert by["sensor_shared"]["kind"] == FAULT and by["sensor_shared"]["params"]["heaters"] == ["a", "b"]
    assert by["reads_too_warm_often"]["kind"] == LIMIT and by["reads_too_warm_often"]["params"] == {"trips": 4}


async def test_the_panel_command_returns_the_findings(hass: HomeAssistant, controller, hass_ws_client):
    """The fixture has no house maximum, but it does have a room sensor, so only the first is reported."""
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": "virtual_climate_controller/panel/health_check"})
    reply = await client.receive_json()
    assert reply["success"] is True
    codes = _codes(reply["result"]["findings"])
    assert "house_max_missing" in codes
    assert "room_sensor_missing" not in codes
