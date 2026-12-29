"""Sidebar page VCC: one panel for all heaters of this integration.

Fase 7 (cutover, 2026-12-17): het herontworpen paneel (vcc-panel-dev.js, fase 4e) is nu
het enige geregistreerde paneel, op de gewone "vcc"-URL. Het oude paneelbestand
(vcc-panel.js) blijft in de repo staan als referentie/backup, maar wordt hier niet meer
geregistreerd of geladen.
"""
from __future__ import annotations

import hashlib
from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig

from .const import DOMAIN
from . import panel_power_learn, panel_settings, panel_ws

PANEL_URL = "vcc"
STATIC_URL = f"/{DOMAIN}_panel"
FRONTEND_DIR = Path(__file__).parent / "frontend"
_STATIC_DONE = f"{DOMAIN}_panel_static"
_PANEL_DONE = f"{DOMAIN}_panel_registered"


def _panel_version():
    """Cachebuster: hash every panel file (also the modules in frontend/panel/), so every edit forces a
    fresh fetch instead of a browser restart alone keeping an old cached file."""
    try:
        data = b"".join(path.read_bytes() for path in sorted(FRONTEND_DIR.rglob("*.js")))
        return hashlib.sha1(data).hexdigest()[:12]
    except OSError:
        return "0"


async def async_setup_panel(hass):
    """Register the static files, websocket commands and the sidebar entry once."""
    # Several heaters start at the same time: mark each step as done before the
    # first await, or a second heater registers it again and fails to set up.
    if not hass.data.get(_STATIC_DONE):
        # Static routes and commands cannot be removed; register them once per run.
        hass.data[_STATIC_DONE] = True
        panel_ws.async_register(hass)
        panel_settings.async_register(hass)
        panel_power_learn.async_register(hass)
        if hass.http is not None:
            # Twee paden naar dezelfde map: het vaste voor de plaatjes in dashboards, en een pad met
            # de versie voor het paneel. De modules importeren elkaar relatief, dus alleen met de
            # versie in het pad haalt de browser na een update ook die allemaal opnieuw op.
            version = await hass.async_add_executor_job(_panel_version)
            await hass.http.async_register_static_paths(
                [StaticPathConfig(STATIC_URL, str(FRONTEND_DIR), False),
                 StaticPathConfig(f"{STATIC_URL}-{version}", str(FRONTEND_DIR), False)])
    if hass.data.get(_PANEL_DONE) or "frontend" not in hass.config.components:
        # Without the frontend (tests, headless installs) there is no sidebar.
        return
    hass.data[_PANEL_DONE] = True
    version = await hass.async_add_executor_job(_panel_version)
    await panel_custom.async_register_panel(
        hass,
        frontend_url_path=PANEL_URL,
        webcomponent_name="vcc-panel-dev",
        sidebar_title="VCC",
        sidebar_icon="mdi:radiator",
        module_url=f"{STATIC_URL}-{version}/vcc-panel-dev.js",
        require_admin=False,
        config={"domain": DOMAIN},
    )


async def async_start_heater(hass, ctrl):
    """Start recording the heater's decisions and forecasts for the panel."""
    await panel_ws.start_decision_log(hass, ctrl)
    await panel_ws.start_forecast_log(hass, ctrl)
    await panel_ws.start_shc_watch(hass, ctrl)


async def async_unload_heater(hass, entry_id):
    """Stop the heater's logs; drop the sidebar entry when no heater is left (not on a reload)."""
    await panel_ws.stop_decision_log(hass, entry_id)
    await panel_ws.stop_forecast_log(hass, entry_id)
    await panel_ws.stop_shc_watch(hass, entry_id)
    async_remove_panel_if_unused(hass)


def async_remove_panel_if_unused(hass, leaving=None):
    """Take the sidebar entry away when the last heater is removed or disabled.

    Not while it is only reloading: a panel that disappears for a moment sends a browser on
    that page to the default dashboard (seen on a house with one device, 29 Dec).
    leaving is the entry that is being removed."""
    if hass.data.get(DOMAIN) or any(e.entry_id != leaving and not e.disabled_by
                                    for e in hass.config_entries.async_entries(DOMAIN)):
        return
    if hass.data.pop(_PANEL_DONE, False):
        frontend.async_remove_panel(hass, PANEL_URL, warn_if_unknown=False)
