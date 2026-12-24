"""Stap 4: panel/rooms/subscribe stuurt de ruimtes meteen, en opnieuw bij elke wijziging."""
from custom_components.virtual_climate_controller.const import DOMAIN


async def test_rooms_subscribe_pushes_at_once_and_when_a_controller_changes(hass, eurom, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/rooms/subscribe"})
    msg = await client.receive_json()
    assert msg["success"]
    first = await client.receive_json()
    assert first["type"] == "event"
    assert "rooms" in first["event"]

    controller.notify()
    await hass.async_block_till_done()
    second = await client.receive_json()
    assert second["type"] == "event"
    assert "rooms" in second["event"]


async def test_rooms_subscribe_stops_after_unsubscribe(hass, eurom, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/rooms/subscribe"})
    await client.receive_json()  # result
    await client.receive_json()  # eerste push
    await client.send_json({"id": 2, "type": "unsubscribe_events", "subscription": 1})
    await client.receive_json()  # result van unsubscribe
    assert not hass.data.get(f"{DOMAIN}_rooms_listeners")
