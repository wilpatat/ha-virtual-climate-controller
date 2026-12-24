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
