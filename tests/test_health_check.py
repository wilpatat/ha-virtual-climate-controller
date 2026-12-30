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


def test_a_silent_p1_meter_is_a_warning():
    items = findings(_house(p1_fresh=False), [_room()])
    assert [(f["code"], f["kind"]) for f in items] == [("house_p1_silent", LIMIT)]
    assert findings(_house(p1_fresh=True), [_room()]) == []
    # Without a meter at all, only "link one" is said.
    assert _codes(findings(_house(p1_power_sensor=None, p1_fresh=False), [_room()])) == ["house_p1_missing"]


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
        # Een kraan of elektrische kachel met een eigen temperatuur telt als kamermeting: oranje.
        (BACKEND_CV_ZONE, 18.0, {"room_sensor_device_only": LIMIT}),
        # Een kraan zonder temperatuur: rood, er is niets.
        (BACKEND_CV_ZONE, None, {"room_sensor_missing": FAULT}),
        (BACKEND_STAGE, 18.0, {"room_sensor_device_only": LIMIT}),
        # Een thermostaat met een temperatuur telt niet: blijft rood.
        (BACKEND_SETPOINT, 18.0, {"room_sensor_missing": FAULT}),
        (BACKEND_STAGE, None, {"room_sensor_missing": FAULT}),
    ],
)
def test_room_without_sensor_depends_on_the_kind_of_device(kind, temperature, expected):
    """De eigenaar, 2026-12-29: een kraan of elektrische kachel telt als kamermeting. Een thermostaat niet."""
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


def test_a_chosen_outdoor_source_without_a_value_is_reported():
    silent = findings(_house(outdoor_sensor="sensor.buiten", outdoor_fresh=False), [_room()])
    assert [f["kind"] for f in silent if f["code"] == "outdoor_silent"] == [LIMIT]
    assert "outdoor_silent" not in _codes(findings(_house(outdoor_sensor="sensor.buiten", outdoor_fresh=True), [_room()]))


def test_a_linked_gas_water_or_boiler_sensor_without_a_value_is_reported():
    codes = _codes(findings(_house(gas_silent=True, water_silent=True, boiler_silent=True), [_room()]))
    assert {"gas_silent", "water_silent", "boiler_silent"} <= set(codes)
    assert not {"gas_silent", "water_silent", "boiler_silent"} & set(_codes(findings(_house(), [_room()])))


async def test_the_answer_carries_what_the_checks_tab_counts(hass, hass_ws_client, controller):
    from custom_components.virtual_climate_controller.panel_settings import async_register
    async_register(hass)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "virtual_climate_controller/panel/health_check"})
    result = (await client.receive_json())["result"]
    assert "has_phases" in result["house"]
    room = result["rooms"][0]
    assert {"house_priority", "room_max_power_watts", "sensors_unusable"} <= set(room)
    assert {"available", "power_high_watts", "learned_samples"} <= set(room["devices"][0])


def _two_rooms(first=1, second=1, **over):
    return [_room(house_priority=first, **over),
            _room(key="hal", name="Hal", house_priority=second, devices=[_device(entry_id="e2")])]


def test_a_priority_with_more_power_than_the_house_may_use_is_a_warning_with_the_numbers():
    items = findings(_house(limit_watts=3000), _two_rooms())
    crowded = [f for f in items if f["code"] == "priority_group_big"]
    assert [(f["kind"], f["params"]) for f in crowded] == [
        (LIMIT, {"priority": 1, "rooms": 2, "demand_watts": 4000, "limit_watts": 3000})]
    assert "priorities_equal" not in _codes(items), "one message, not two"


def test_priorities_spread_so_that_each_level_fits_give_no_warning():
    assert "priority_group_big" not in _codes(findings(_house(limit_watts=3000), _two_rooms(first=1, second=2)))


def test_a_level_that_fits_in_the_house_is_only_the_suggestion():
    codes = _codes(findings(_house(limit_watts=20000), _two_rooms()))
    assert "priority_group_big" not in codes and "priorities_equal" in codes


def test_equal_heaters_in_a_room_that_is_over_its_maximum_get_a_suggestion():
    pair = [_device(), _device(entry_id="e2")]
    items = findings(_house(), [_room(devices=pair, room_max_power_watts=3000)])
    assert [(f["kind"], f["params"]) for f in items if f["code"] == "room_priority_equal"] == [
        (INFO, {"demand_watts": 4000, "limit_watts": 3000})]
    ordered = [_device(room_priority=0), _device(entry_id="e2", room_priority=1)]
    assert "room_priority_equal" not in _codes(findings(_house(), [_room(devices=ordered, room_max_power_watts=3000)]))
    assert "room_priority_equal" not in _codes(findings(_house(), [_room(devices=pair, room_max_power_watts=4000)]))



def test_a_home_with_only_a_boiler_gets_no_messages_about_the_electric_connection():
    valves = [_device(entry_id=f"v{i}", backend_kind=BACKEND_CV_ZONE, power_high_watts=None, temperature=20.0) for i in range(2)]
    rooms = [_room(devices=valves, house_priority=0), _room(key="hal", name="Hal", devices=valves, house_priority=0)]
    codes = _codes(findings(_house(max_power_watts=None, p1_power_sensor=None, p1_phase_silent=True), rooms))
    assert codes == []


def test_a_home_with_only_electric_heating_gets_no_boiler_messages():
    codes = _codes(findings(_house(), [_room()]))
    assert not [c for c in codes if c.startswith(("boiler", "gas", "water"))]


def test_a_house_over_its_maximum_and_a_room_without_temperature_are_findings():
    """One source for the Attention block: what it used to work out itself is in the check now."""
    house = {"max_power_watts": 10000, "p1_power_sensor": "sensor.p1", "p1_fresh": True, "p1_watts": 12000,
             "outdoor_sensor": "sensor.o", "outdoor_fresh": True}
    device = {"entry_id": "a", "name": "Heater", "backend_kind": "stage", "available": True, "power_high_watts": 2000,
              "learned_samples": 5, "warnings": []}
    room = {"key": "hall", "name": "Hall", "sensors": ["sensor.t"], "sensors_unusable": [], "devices": [device],
            "temperature_unknown": True, "room_max_power_watts": None}
    codes = {f["code"] for f in findings(house, [room])}
    assert {"house_overload", "room_temperature_unknown"} <= codes
    assert "house_overload" not in {f["code"] for f in findings({**house, "p1_watts": 9000}, [room])}
    # A missing room sensor already says it; no second message.
    gone = {**room, "sensors": []}
    assert "room_temperature_unknown" not in {f["code"] for f in findings(house, [gone])}


async def test_a_heater_that_drops_out_reaches_a_subscribed_panel_without_asking(hass, hass_ws_client, controller):
    """Attention and the check page follow the same push: no 5 minute wait."""
    from datetime import timedelta

    from homeassistant.util import dt as dt_util
    from pytest_homeassistant.common import async_fire_time_changed

    from custom_components.virtual_climate_controller.panel_settings import async_register

    async_register(hass)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "virtual_climate_controller/panel/health/subscribe"})
    assert (await client.receive_json())["success"]
    first = (await client.receive_json())["event"]
    assert "device_unavailable" not in _codes(first["findings"])

    hass.states.async_set(controller.source, "unavailable")
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=3))
    await hass.async_block_till_done()
    second = (await client.receive_json())["event"]
    assert "device_unavailable" in _codes(second["findings"])
