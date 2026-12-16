"""Sidebar page VCC: one panel for all heaters of this integration."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig

from .const import DOMAIN
from . import panel_settings, panel_ws

PANEL_URL = "vcc"
STATIC_URL = f"/{DOMAIN}_panel"
FRONTEND_DIR = Path(__file__).parent / "frontend"
_STATIC_DONE = f"{DOMAIN}_panel_static"
_PANEL_DONE = f"{DOMAIN}_panel_registered"
# Tijdelijk dev-paneel voor het UI-herontwerp (fase 4e); verdwijnt weer bij de cutover.
DEV_PANEL_URL = "vcc_new"
_DEV_PANEL_DONE = f"{DOMAIN}_panel_dev_registered"


def _version():
    try:
        return json.loads((Path(__file__).parent / "manifest.json").read_text())["version"]
    except (OSError, ValueError, KeyError):
        return "0"


def _dev_panel_version():
    """Cachebuster for the dev panel: its own manifest version never changes while this
    is being built in small steps, so a browser restart alone would keep serving the old
    cached vcc-panel-dev.js. Hash the file(s) themselves instead, so every edit forces a
    fresh fetch."""
    try:
        data = b"".join((FRONTEND_DIR / name).read_bytes() for name in ("vcc-panel-dev.js", "vcc-pipes.js"))
        return hashlib.sha1(data).hexdigest()[:12]
    except OSError:
        return _version()


async def async_setup_panel(hass):
    """Register the static files, websocket commands and the sidebar entry once."""
    # Several heaters start at the same time: mark each step as done before the
    # first await, or a second heater registers it again and fails to set up.
    if not hass.data.get(_STATIC_DONE):
        # Static routes and commands cannot be removed; register them once per run.
        hass.data[_STATIC_DONE] = True
        panel_ws.async_register(hass)
        panel_settings.async_register(hass)
        if hass.http is not None:
            await hass.http.async_register_static_paths(
                [StaticPathConfig(STATIC_URL, str(FRONTEND_DIR), False)])
    if hass.data.get(_PANEL_DONE) or "frontend" not in hass.config.components:
        # Without the frontend (tests, headless installs) there is no sidebar.
        return
    hass.data[_PANEL_DONE] = True
    version = await hass.async_add_executor_job(_version)
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL,
        webcomponent_name="vcc-panel",
        sidebar_title="VCC",
        sidebar_icon="mdi:radiator",
        module_url=f"{STATIC_URL}/vcc-panel.js?v={version}",
        require_admin=False,
        config={"domain": DOMAIN},
    )
    if not hass.data.get(_DEV_PANEL_DONE):
        hass.data[_DEV_PANEL_DONE] = True
        dev_version = await hass.async_add_executor_job(_dev_panel_version)
        await panel_custom.async_register_panel(
            hass,
            frontend_url_path=DEV_PANEL_URL,
            webcomponent_name="vcc-panel-dev",
            sidebar_title="VCC (nieuw)",
            sidebar_icon="mdi:tools",
            module_url=f"{STATIC_URL}/vcc-panel-dev.js?v={dev_version}",
            require_admin=False,
            config={"domain": DOMAIN},
        )


async def async_start_heater(hass, ctrl):
    """Start recording the heater's decisions and forecasts for the panel."""
    await panel_ws.start_decision_log(hass, ctrl)
    await panel_ws.start_forecast_log(hass, ctrl)
    await panel_ws.start_shc_watch(hass, ctrl)


async def async_unload_heater(hass, entry_id):
    """Stop the heater's logs; drop the sidebar entry after the last heater."""
    await panel_ws.stop_decision_log(hass, entry_id)
    await panel_ws.stop_forecast_log(hass, entry_id)
    await panel_ws.stop_shc_watch(hass, entry_id)
    async_remove_panel_if_unused(hass)


def async_remove_panel_if_unused(hass):
    """Take the sidebar entry away when the last heater is removed."""
    if hass.data.get(DOMAIN):
        return
    if hass.data.pop(_PANEL_DONE, False):
        frontend.async_remove_panel(hass, PANEL_URL, warn_if_unknown=False)
    if hass.data.pop(_DEV_PANEL_DONE, False):
        frontend.async_remove_panel(hass, DEV_PANEL_URL, warn_if_unknown=False)
