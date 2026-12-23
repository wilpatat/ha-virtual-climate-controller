"""Bouwplan V27: a setpoint set by hand on one device itself applies to that device only.

The rest of the room keeps the room target and regulates around it. The hand change ends
when the room target is set again (Smart Heating Control resumes its schedule, or the
panel); an identical repeat of the same room target (SHC resends periodically) does not
end it. Before, a hand setpoint on a valve or CV thermostat was sent straight back by VCC.
Same Bijkeuken as tests/test_room.py: a stage heater and a setpoint thermostat.
"""
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from custom_components.virtual_climate_controller.const import DOMAIN
from custom_components.virtual_climate_controller.setpoint_backend import SetpointBackend, _PendingCommand

from .conftest import SETPOINT_PHYSICAL
from .test_room import _setup_room


async def _room_at(hass, stage, setpoint, target):
    await setpoint.set_climate_request(hvac_mode="heat", temperature=target)
    await stage.set_climate_request(hvac_mode="heat", temperature=target)
    await hass.async_block_till_done()


async def _turn_by_hand(hass, value):
    await hass.services.async_call("climate", "set_temperature", {"entity_id": SETPOINT_PHYSICAL, "temperature": value},
                                   blocking=True)
    await hass.async_block_till_done()


async def test_a_hand_setpoint_on_a_thermostat_is_for_that_device_only(hass: HomeAssistant, hass_ws_client):
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    await _room_at(hass, stage, setpoint, 21)

    await _turn_by_hand(hass, 17)

    assert setpoint.target == 17 and setpoint.deviating is True
    assert stage.target == 21 and stage.deviating is False
    assert stage.room.target == 21
    # VCC keeps the hand value on the device instead of sending 21 back.
    assert hass.states.get(SETPOINT_PHYSICAL).attributes["temperature"] == 17


async def test_the_same_room_target_again_keeps_the_hand_change(hass: HomeAssistant, hass_ws_client):
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    await _room_at(hass, stage, setpoint, 21)
    await _turn_by_hand(hass, 17)

    await stage.set_climate_request(temperature=21)  # SHC resending its schedule
    await hass.async_block_till_done()

    assert setpoint.target == 17 and setpoint.deviating is True


async def test_a_new_room_target_ends_the_hand_change(hass: HomeAssistant, hass_ws_client):
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    await _room_at(hass, stage, setpoint, 21)
    await _turn_by_hand(hass, 17)

    await stage.set_climate_request(temperature=20)  # SHC back on its schedule, or the panel
    await hass.async_block_till_done()

    assert setpoint.target == 20 and setpoint.deviating is False
    assert stage.room.target == 20


async def test_a_hand_setpoint_on_the_heater_is_for_that_device_only(hass: HomeAssistant, hass_ws_client):
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    await _room_at(hass, stage, setpoint, 21)

    await stage.apply_external("temperature", 23)  # the dial on the Eurom itself (feedback.py)

    assert stage.target == 23 and stage.deviating is True
    assert setpoint.target == 21 and setpoint.deviating is False
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/state", "entry_id": stage.entry.entry_id})
    state = (await client.receive_json())["result"]
    assert state["deviating"] is True and state["target"] == 23 and state["room_target"] == 21
    await client.send_json({"id": 2, "type": f"{DOMAIN}/panel/rooms"})
    room = next(r for r in (await client.receive_json())["result"]["rooms"] if len(r["devices"]) == 2)
    assert room["target_temperature"] == 21


async def test_the_hand_change_survives_a_restart_flag(hass: HomeAssistant, hass_ws_client, hass_storage):
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    await _room_at(hass, stage, setpoint, 21)
    await _turn_by_hand(hass, 17)
    stored = hass_storage[f"{DOMAIN}_{setpoint.entry.entry_id}"]["data"]
    assert stored["deviating"] is True and stored["target"] == 17
    assert stored["room_target"] == 21


async def test_the_room_keeps_its_target_after_a_restart_when_every_device_deviates(hass: HomeAssistant, hass_ws_client):
    """Seen live on the local test HA: after a restart the room forgot its target, and
    with both devices set by hand the room showed one of the hand values as its target."""
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    await _room_at(hass, stage, setpoint, 21)
    await _turn_by_hand(hass, 17)
    await stage.apply_external("temperature", 15)
    assert stage.deviating and setpoint.deviating

    stage.room._target = None  # what a restart leaves: the room's own target is not stored

    assert stage.room.target == 21
    assert stage.room.target_without(stage) == 21


async def test_a_valve_rounding_vcc_s_setpoint_is_not_a_hand_change(hass: HomeAssistant):
    backend = SetpointBackend(hass, SETPOINT_PHYSICAL)
    backend.commands["temperature"] = _PendingCommand(21.3, dt_util.utcnow())
    backend.on_physical_change({"temperature": 21.0}, {"temperature": 21.5})
    assert backend.manual_override is None
    backend.commands["temperature"] = _PendingCommand(21.3, dt_util.utcnow())
    backend.on_physical_change({"temperature": 21.5}, {"temperature": 18})
    assert backend.manual_override == ("temperature", 18)


async def test_a_passthrough_device_keeps_its_hand_change_while_the_room_is_still_loading(
        hass: HomeAssistant, hass_ws_client):
    """Seen live on the local test HA: a passthrough valve mirrored its own value at
    startup before the other member of its room was loaded, and so forgot that it had
    been set by hand. It now judges against the room target it last followed."""
    _, stage, setpoint = await _setup_room(hass, hass_ws_client)
    await _room_at(hass, stage, setpoint, 21)
    await _turn_by_hand(hass, 17)
    assert setpoint.deviating and setpoint.room_target == 21
    setpoint.power_control_enabled = False
    room = setpoint.room
    room.members.remove(stage)  # the heater is not loaded yet
    room._target = None

    setpoint._mirror_physical()

    assert setpoint.target == 17 and setpoint.deviating is True and setpoint.room_target == 21
    room.members.append(stage)
    assert room.target == 21
