"""Create the local test Home Assistant's two users and skip onboarding.

Run once against a fresh config directory, before the first `hass` start.
See docs/LOCAL_HA.md. Not part of the shipped integration.
"""
from __future__ import annotations

import asyncio
import sys

from homeassistant.auth import auth_manager_from_config
from homeassistant.auth.const import GROUP_ID_ADMIN, GROUP_ID_USER
from homeassistant.config_entries import ConfigEntries
from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar, device_registry as dr, entity_registry as er
from homeassistant.helpers.storage import Store

ADMIN_USERNAME = "admin"
ADMIN_PASSWORD = "localtest123"
VIEWER_USERNAME = "viewer"
VIEWER_PASSWORD = "localtest123"

ONBOARDING_STORAGE_KEY = "onboarding"
ONBOARDING_STORAGE_VERSION = 4


async def _create_user(hass: HomeAssistant, provider, *, username, password, name, group_id):
    provider.data.add_auth(username, password)
    await provider.data.async_save()
    credentials = await provider.async_get_or_create_credentials({"username": username})
    # The first user created becomes the owner automatically (auth store rule).
    user = await hass.auth.async_create_user(name, group_ids=[group_id])
    await hass.auth.async_link_user(user, credentials)


async def main(config_dir: str) -> None:
    hass = HomeAssistant(config_dir)
    # The auth store (since HA's 2025 registry rewrite) reads the device/entity/area
    # registries, which in turn wait on config_entries, while loading; set up that
    # minimal slice of what a full bootstrap does before anything touches it.
    hass.config_entries = ConfigEntries(hass, {})
    await hass.config_entries.async_initialize()
    # Unlike entity/area, device_registry has no @singleton async_get: it needs an
    # explicit async_setup before it can be loaded.
    dr.async_setup(hass)
    await dr.async_load(hass, load_empty=True)
    await er.async_load(hass, load_empty=True)
    await ar.async_load(hass, load_empty=True)
    hass.auth = await auth_manager_from_config(hass, [{"type": "homeassistant"}], [])
    provider = hass.auth.auth_providers[0]
    await provider.async_initialize()

    await _create_user(
        hass, provider,
        username=ADMIN_USERNAME, password=ADMIN_PASSWORD, name="Admin",
        group_id=GROUP_ID_ADMIN,
    )
    await _create_user(
        hass, provider,
        username=VIEWER_USERNAME, password=VIEWER_PASSWORD, name="Viewer",
        group_id=GROUP_ID_USER,
    )

    onboarding_store = Store(hass, ONBOARDING_STORAGE_VERSION, ONBOARDING_STORAGE_KEY)
    await onboarding_store.async_save(
        {"done": ["user", "core_config", "integration", "analytics"]}
    )

    # async_create_user/async_link_user only schedule a debounced save; force
    # it now since this script exits right after (no event loop left to fire it).
    await hass.auth._store._store.async_save(hass.auth._store._data_to_save())

    await hass.async_stop()
    print(f"Admin:  {ADMIN_USERNAME} / {ADMIN_PASSWORD}")
    print(f"Viewer: {VIEWER_USERNAME} / {VIEWER_PASSWORD}")


if __name__ == "__main__":
    config_dir = sys.argv[1] if len(sys.argv) > 1 else "."
    asyncio.run(main(config_dir))
