"""Removing a device from VCC also removes its own stored files (pre-beta review)."""
from homeassistant.helpers.storage import Store

from custom_components.virtual_climate_controller import ENTRY_STORE_SUFFIXES
from custom_components.virtual_climate_controller.const import DOMAIN


async def test_removing_an_entry_removes_its_store_files(hass, eurom, controller, hass_storage):
    entry_id = controller.entry.entry_id
    for suffix in ENTRY_STORE_SUFFIXES:
        await Store(hass, 1, f"{DOMAIN}_{entry_id}{suffix}").async_save({"x": 1})
    room_key = f"{DOMAIN}_room_somewhere_learned"
    await Store(hass, 1, room_key).async_save({"x": 1})
    await hass.async_block_till_done()
    assert all(f"{DOMAIN}_{entry_id}{s}" in hass_storage for s in ENTRY_STORE_SUFFIXES)

    assert await hass.config_entries.async_remove(entry_id)
    await hass.async_block_till_done()

    assert not any(f"{DOMAIN}_{entry_id}{s}" in hass_storage for s in ENTRY_STORE_SUFFIXES)
    assert room_key in hass_storage  # the room's shared learning stays
