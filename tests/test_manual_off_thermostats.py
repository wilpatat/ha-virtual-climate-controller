"""The manual stage Off for thermostats and valves, and what a switched-off one counts as
(found by a review on 29 Dec: the panel's button gave an error and the device kept heating)."""
from types import SimpleNamespace

import pytest
from homeassistant.exceptions import HomeAssistantError

from custom_components.virtual_climate_controller.const import DOMAIN
from custom_components.virtual_climate_controller.controller import Controller
from custom_components.virtual_climate_controller.panel_data import _device_rows, _heating_on, virtual_entity_id

from .conftest import CV_ZONE_PHYSICALS  # noqa: F401
from .test_controller_cv_zone_backend import _setup_cv_zone_entry
from .test_controller_setpoint_backend import _setup_setpoint_entry


async def _set_manual(hass, hass_ws_client, ctrl, power):
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": f"{DOMAIN}/panel/set_manual",
                                    "entry_id": ctrl.entry.entry_id, "manual_power": power})
    result = await client.receive_json()
    await hass.async_block_till_done()
    return result


async def _heating(hass, ctrl):
    ctrl.mode = "auto"
    ctrl.target = 19
    ctrl.values["anticipation_max"] = 2.0
    ctrl.decision = {"requested": 50}
    await ctrl.evaluate()
    await hass.async_block_till_done()


async def test_manual_off_stops_a_thermostat_and_auto_brings_it_back(hass, hass_ws_client, setpoint_thermostat):
    ctrl = await _setup_setpoint_entry(hass)
    await _heating(hass, ctrl)
    assert setpoint_thermostat.hvac_mode == "heat"
    result = await _set_manual(hass, hass_ws_client, ctrl, "off")
    assert result["success"] and ctrl.fan == "off" and ctrl.fan_expires is not None
    assert setpoint_thermostat.hvac_mode == "off"
    assert ctrl.output_percent == 0
    assert ctrl.reason == "Off: manual stage is Off"
    await _set_manual(hass, hass_ws_client, ctrl, "auto")
    assert setpoint_thermostat.hvac_mode == "heat"
    assert ctrl.reason.startswith("Setpoint ")


async def test_manual_off_stops_every_valve(hass, hass_ws_client, cv_zone_valves):
    ctrl = await _setup_cv_zone_entry(hass)
    await _heating(hass, ctrl)
    await _set_manual(hass, hass_ws_client, ctrl, "off")
    assert [v.hvac_mode for v in cv_zone_valves] == ["off", "off"]
    assert ctrl.output_percent == 0


async def test_a_switched_off_valve_delivers_nothing(hass, cv_zone_valves):
    ctrl = await _setup_cv_zone_entry(hass)
    await _heating(hass, ctrl)
    ctrl.decision = {"requested": 50}
    ctrl.mode = "off"
    assert ctrl.output_percent == 0


async def test_no_manual_off_when_the_device_decides_for_itself(hass, hass_ws_client, setpoint_thermostat):
    ctrl = await _setup_setpoint_entry(hass)
    await _heating(hass, ctrl)
    await _set_manual(hass, hass_ws_client, ctrl, "off")
    await ctrl.set_power_control(False)
    assert ctrl.fan == "auto"  # a manual Off does not linger
    result = await _set_manual(hass, hass_ws_client, ctrl, "off")
    assert not result["success"] and ctrl.fan == "auto"


async def test_manual_off_needs_the_right_to_control(hass, hass_ws_client, setpoint_thermostat,
                                                     hass_read_only_access_token):
    ctrl = await _setup_setpoint_entry(hass)
    await _heating(hass, ctrl)
    viewer = await hass_ws_client(hass, hass_read_only_access_token)
    await viewer.send_json_auto_id({"type": f"{DOMAIN}/panel/set_manual",
                                    "entry_id": ctrl.entry.entry_id, "manual_power": "off"})
    assert not (await viewer.receive_json())["success"]
    assert ctrl.fan == "auto"


def test_an_electric_thermostat_shows_its_relay_not_just_heat_mode():
    ctrl = SimpleNamespace(backend_kind="electric_setpoint", available=True,
                           physical=SimpleNamespace(state="heat"), output_percent=0.0)
    assert _heating_on(ctrl) is False
    ctrl.output_percent = 100.0
    assert _heating_on(ctrl) is True


async def test_on_means_what_each_valve_says_it_does(hass, cv_zone_valves):
    ctrl = await _setup_cv_zone_entry(hass)
    await _heating(hass, ctrl)
    first, second = ctrl.zone_entities
    state = hass.states.get(second)
    hass.states.async_set(second, "heat", {**state.attributes, "hvac_action": "idle"})
    assert ctrl.entity_shows_heating(first) and not ctrl.entity_shows_heating(second)
    rows = {r["key"].split(":")[1]: r["heating_on"] for r in _device_rows(hass, ctrl)}
    assert rows == {first: True, second: False}
    virtual = virtual_entity_id(hass, ctrl)
    hass.states.async_set(first, "heat", {**hass.states.get(first).attributes, "hvac_action": "idle"})
    ctrl.notify()
    await hass.async_block_till_done()
    assert hass.states.get(virtual).attributes["hvac_action"] == "idle"


@pytest.mark.parametrize("state", ["heat", "off"])
def test_in_passthrough_an_electric_thermostat_without_hvac_action_says_it_itself(state):
    """Found by a review on 29 Dec: VCC's own last command was counted against the power
    limit, so it could claim 1500 W while the thermostat was off and 0 W while it was on."""
    backend = SimpleNamespace(physical=SimpleNamespace(state=state, attributes={}), commands={})
    ctrl = SimpleNamespace(setpoint_backend=backend, power_control_enabled=False, hold_active=False,
                           _electric_on=state == "off")  # stale: the opposite of the truth
    assert Controller._electric_claims_power(ctrl) is (state == "heat")


async def test_manual_off_is_refused_from_any_door_in_passthrough(hass, setpoint_thermostat):
    ctrl = await _setup_setpoint_entry(hass)
    await _heating(hass, ctrl)
    await ctrl.set_power_control(False)
    with pytest.raises(HomeAssistantError):
        await ctrl.set_fan("off")
    assert ctrl.fan == "auto"


@pytest.mark.parametrize("marker, fan", [(False, "auto"), (True, "off")])
async def test_a_manual_off_from_before_it_worked_does_not_start_working(hass, setpoint_thermostat, marker, fan):
    """Up to 0.11.0b3 it did nothing for a thermostat; after the upgrade it must not suddenly
    keep the heating off."""
    ctrl = await _setup_setpoint_entry(hass)
    await ctrl.set_fan("off")
    data = await ctrl.store.async_load()
    if not marker:
        data.pop("manual_off_works")
    data["fan_expires"] = None
    data["manual_expiry"] = 0
    await ctrl.store.async_save(data)

    async def keep():  # the unload must not write over what the test stored
        return None

    ctrl.save = keep
    await hass.config_entries.async_reload(ctrl.entry.entry_id)
    await hass.async_block_till_done()
    assert hass.data[DOMAIN][ctrl.entry.entry_id].fan == fan

