"""Een echte storing komt in Notificaties; een beperking niet (besluit eigenaar, 2026-12-24).

Het paneel laat een apparaat rood zien als het niet bereikbaar is. De melding in Notificaties volgt
dezelfde definitie (Controller.available), zodat de zijbalk en het paneel het zelfde zeggen.
"""
from unittest.mock import patch

from custom_components.virtual_climate_controller.const import DOMAIN


async def test_an_unreachable_heater_gets_one_notice_that_goes_when_it_is_back(hass, controller):
    controller._startup_ready = True
    notice_id = f"{DOMAIN}_unavailable_{controller.entry.entry_id}"
    with patch("homeassistant.components.persistent_notification.async_create") as create,          patch("homeassistant.components.persistent_notification.async_dismiss") as dismiss:
        hass.states.async_set(controller.source, "unavailable")
        await hass.async_block_till_done()
        assert create.call_count == 1
        assert create.call_args.kwargs["notification_id"] == notice_id
        hass.states.async_set(controller.source, "unavailable")  # still gone: no second notice
        await hass.async_block_till_done()
        assert create.call_count == 1
        hass.states.async_set(controller.source, "off")
        await hass.async_block_till_done()
        dismiss.assert_called_once_with(hass, notice_id)


async def test_a_power_limit_gets_no_notice(hass, controller):
    controller._startup_ready = True
    with patch("homeassistant.components.persistent_notification.async_create") as create:
        controller._set_power_limit({"by": "house", "desired": "high", "stage": "low",
                                     "budget_watts": 800, "other_load_watts": 500})
        assert create.call_count == 0


async def test_a_muted_notice_stays_gone_for_this_fault_and_returns_on_a_new_one(hass, controller):
    controller._startup_ready = True
    notice_id = f"{DOMAIN}_unavailable_{controller.entry.entry_id}"
    with patch("homeassistant.components.persistent_notification.async_create") as create,          patch("homeassistant.components.persistent_notification.async_dismiss") as dismiss:
        hass.states.async_set(controller.source, "unavailable")
        await hass.async_block_till_done()
        assert create.call_count == 1
        controller.dismiss_fault_notice()  # gedempt vanuit het Huis-overzicht
        dismiss.assert_called_once_with(hass, notice_id)
        hass.states.async_set(controller.source, "unavailable")  # dezelfde storing: geen nieuwe melding
        await hass.async_block_till_done()
        assert create.call_count == 1
        hass.states.async_set(controller.source, "off")  # weer bereikbaar: de demping vervalt
        await hass.async_block_till_done()
        hass.states.async_set(controller.source, "unavailable")  # een nieuwe storing komt weer in beeld
        await hass.async_block_till_done()
        assert create.call_count == 2


async def test_the_dismiss_command_removes_the_notice_for_an_admin(hass, controller, hass_ws_client):
    notice_id = f"{DOMAIN}_unavailable_{controller.entry.entry_id}"
    client = await hass_ws_client(hass)
    with patch("homeassistant.components.persistent_notification.async_dismiss") as dismiss:
        await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/dismiss_fault_notice",
                                "entry_id": controller.entry.entry_id})
        reply = await client.receive_json()
    assert reply["success"] is True
    assert reply["result"] == {"dismissed": True}
    dismiss.assert_called_once_with(hass, notice_id)


async def test_the_dismiss_command_is_refused_for_a_non_admin(hass, controller, hass_ws_client,
                                                             hass_read_only_access_token):
    client = await hass_ws_client(hass, hass_read_only_access_token)
    with patch("homeassistant.components.persistent_notification.async_dismiss") as dismiss:
        await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/dismiss_fault_notice",
                                "entry_id": controller.entry.entry_id})
        reply = await client.receive_json()
    assert reply["success"] is False
    dismiss.assert_not_called()
