"""The gezondheidscheck (health_check.py): what a complete setup needs, and where to fix it."""
import pytest
from homeassistant.core import HomeAssistant

from custom_components.virtual_climate_controller.const import BACKEND_CV_ZONE, BACKEND_SETPOINT, BACKEND_STAGE
from custom_components.virtual_climate_controller.health_check import FAULT, INFO, LIMIT, _high_watts, findings


def _house(**over):
    base = {"max_power_watts": 22000, "p1_power_sensor": "sensor.p1", "outdoor_weather": "weather.x",
            "outdoor_sensor": None}
    return {**base, **over}


def _device(**over):
    base = {"entry_id": "e1", "name": "Kachel 1", "backend_kind": BACKEND_STAGE, "power_high_watts": 2000,
            "available": True, "learned_samples": 10, "warnings": [], "temperature": None}
    return {**base, **over}


def _room(**over):
    base = {"key": "keuken", "name": "Keuken", "house_priority": 1, "room_max_power_watts": 4000,
            "sensors": ["sensor.keuken"], "devices": [_device()]}
    return {**base, **over}


def _codes(items):
    return [f["code"] for f in items]


def test_one_of_two_room_sensors_gone_is_a_warning_that_says_how_many():
    items = findings(_house(), [_room(sensors=["sensor.a", "sensor.b"], sensors_unusable=["sensor.b"])])
    gone = [f for f in items if f["code"] == "room_sensor_gone"]
    assert [(f["kind"], f["key"], f["params"]) for f in gone] == [(LIMIT, "keuken", {"missing": 1})]
    assert "room_sensor_missing" not in _codes(items)


def test_all_room_sensors_gone_counts_as_no_sensor_at_all():
    items = findings(_house(), [_room(sensors=["sensor.a"], sensors_unusable=["sensor.a"])])
    assert "room_sensor_gone" not in _codes(items)
    assert [f["kind"] for f in items if f["code"] == "room_sensor_missing"] == [FAULT]


def test_room_sensors_that_all_work_give_no_room_sensor_finding():
    assert findings(_house(), [_room(sensors=["sensor.a", "sensor.b"], sensors_unusable=[])]) == []


def test_a_sensor_is_usable_only_when_home_assistant_has_a_value_for_it():
    from custom_components.virtual_climate_controller.health_check import _sensor_usable

    class _States:
        def __init__(self, values):
            self._values = values

        def get(self, entity_id):
            return self._values.get(entity_id)

    class _State:
        def __init__(self, state):
            self.state = state

    class _Hass:
        states = _States({"sensor.ok": _State("19.2"), "sensor.down": _State("unavailable"),
                          "sensor.unknown": _State("unknown")})

    assert _sensor_usable(_Hass, "sensor.ok") is True
    assert _sensor_usable(_Hass, "sensor.down") is False
    assert _sensor_usable(_Hass, "sensor.unknown") is False
    assert _sensor_usable(_Hass, "sensor.removed") is False


def test_a_complete_setup_has_no_findings():
    assert findings(_house(), [_room(), _room(key="hal", name="Hal", house_priority=2, devices=[_device(entry_id="e2")])]) == []


def test_missing_house_maximum_and_p1_are_faults_that_must_be_linked():
    items = findings(_house(max_power_watts=None, p1_power_sensor=None), [_room()])
    by = {f["code"]: f for f in items}
    assert by["house_max_missing"]["kind"] == FAULT and by["house_max_missing"]["scope"] == "house"
    assert by["house_p1_missing"]["kind"] == FAULT


def test_no_outdoor_reading_is_a_warning_not_a_must():
    items = findings(_house(outdoor_weather=None, outdoor_sensor=None), [_room()])
    assert [(f["code"], f["kind"]) for f in items] == [("outdoor_missing", LIMIT)]


def test_room_without_sensor_is_a_fault_on_that_room():
    items = findings(_house(), [_room(sensors=[])])
    assert ("room_sensor_missing", "keuken") in [(f["code"], f["key"]) for f in items]
    assert [f["kind"] for f in items if f["code"] == "room_sensor_missing"] == [FAULT]


@pytest.mark.parametrize(
    ("kind", "temperature", "expected"),
    [
        # Alleen een kraan met een eigen temperatuur telt als kamermeting: oranje.
        (BACKEND_CV_ZONE, 18.0, {"room_sensor_device_only": LIMIT}),
        # Een kraan zonder temperatuur: rood, er is niets.
        (BACKEND_CV_ZONE, None, {"room_sensor_missing": FAULT}),
        # Een thermostaat of kachel met een temperatuur telt niet: blijft rood.
        (BACKEND_SETPOINT, 18.0, {"room_sensor_missing": FAULT}),
        (BACKEND_STAGE, 18.0, {"room_sensor_missing": FAULT}),
        (BACKEND_STAGE, None, {"room_sensor_missing": FAULT}),
    ],
)
def test_room_without_sensor_depends_on_the_kind_of_device(kind, temperature, expected):
    """De eigenaar, 2026-12-24: alleen een kraan telt als kamermeting. Een thermostaat of kachel niet."""
    device = _device(backend_kind=kind, temperature=temperature, power_high_watts=None)
    items = findings(_house(), [_room(sensors=[], devices=[device])])
    by = {f["code"]: f["kind"] for f in items if f["scope"] == "room"}
    assert by == expected


def test_a_room_with_a_sensor_has_no_room_finding_whatever_the_device_reads():
    items = findings(_house(), [_room(devices=[_device(backend_kind=BACKEND_SETPOINT, temperature=18.0)])])
    assert "room_sensor_missing" not in _codes(items) and "room_sensor_device_only" not in _codes(items)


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
    assert kinds == {"power_high_missing": FAULT, "learning_not_started": INFO}


def test_the_high_setting_reaches_the_check_for_electric_heaters_too():
    """Regressie: de snapshot gaf het Hoog-vermogen alleen voor een Eurom door; een kachel met 1000 W werd toch gemeld."""
    from custom_components.virtual_climate_controller.const import BACKEND_ELECTRIC_SETPOINT, BACKEND_CV_ZONE
    assert _high_watts(BACKEND_ELECTRIC_SETPOINT, {"power_high_watts": 1000}) == 1000
    assert _high_watts(BACKEND_STAGE, {"power_high_watts": 2000}) == 2000
    assert _high_watts(BACKEND_CV_ZONE, {"power_high_watts": 1000}) is None


def test_an_electric_heater_without_high_setting_is_a_limit_too():
    """Een elektrische thermostaat zonder vermogen op Hoog telt niet in de huisgrens: ook een fout."""
    from custom_components.virtual_climate_controller.const import BACKEND_ELECTRIC_SETPOINT
    device = _device(backend_kind=BACKEND_ELECTRIC_SETPOINT, power_high_watts=None, learned_samples=0)
    assert [(f["code"], f["kind"]) for f in findings(_house(), [_room(devices=[device])]) if f["scope"] == "device"] == [("power_high_missing", FAULT)]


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
    assert "house" in reply["result"] and "rooms" in reply["result"]
