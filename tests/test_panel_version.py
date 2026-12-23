"""The panel knows which version it belongs to and asks for a restart when the running
backend is another one (files updated, Home Assistant not restarted yet)."""
import json
import re
from pathlib import Path

from homeassistant.core import HomeAssistant

from custom_components.virtual_climate_controller.const import DOMAIN

COMPONENT = Path(__file__).parent.parent / "custom_components" / DOMAIN


def _manifest_version():
    return json.loads((COMPONENT / "manifest.json").read_text(encoding="utf-8"))["version"]


def test_panel_version_matches_the_manifest():
    """A version bump must change both (docs/RELEASING.md), or every user sees a false
    "restart Home Assistant" notice."""
    panel = (COMPONENT / "frontend" / "vcc-panel-dev.js").read_text(encoding="utf-8")
    found = re.search(r'^const VCC_VERSION = "([^"]+)";$', panel, re.M)
    assert found, "VCC_VERSION missing in vcc-panel-dev.js"
    assert found.group(1) == _manifest_version()


async def test_rooms_tells_the_running_version(hass: HomeAssistant, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": f"{DOMAIN}/panel/rooms"})
    msg = await client.receive_json()
    assert msg["success"]
    assert msg["result"]["version"] == _manifest_version()


async def test_no_deprecated_device_or_climate_calls(hass: HomeAssistant, controller, monkeypatch):
    """Home Assistant 2026.12 deprecated async_get_device (breaks in 2027.8) and the old
    climate temperature names (break in 2027.11); VCC uses the new ones (ha_compat.py)."""
    from homeassistant.helpers import device_registry as dr

    from custom_components.virtual_climate_controller.climate import VirtualClimate
    from custom_components.virtual_climate_controller.ha_compat import CLIMATE_NATIVE_TEMPERATURES
    from custom_components.virtual_climate_controller.panel_data import device_ids

    def deprecated(*args, **kwargs):
        raise AssertionError("async_get_device is deprecated")

    monkeypatch.setattr(dr.DeviceRegistry, "async_get_device", deprecated)
    assert device_ids(hass, controller)["vcc"] is not None
    assert CLIMATE_NATIVE_TEMPERATURES  # this Home Assistant has the native names
    for old in ("current_temperature", "target_temperature", "_attr_temperature_unit"):
        assert old not in VirtualClimate.__dict__, old
    state = hass.states.get("climate.virtual_eurom")
    assert state.attributes.get("current_temperature") is not None or "current_temperature" in state.attributes
    assert state.attributes["temperature"] == controller.target


def test_panel_registers_its_element_only_once():
    """A page left open during the restart after an update loads the new panel file into a
    page that already defined the element; defining it again throws (seen in the test HA)."""
    panel = (COMPONENT / "frontend" / "vcc-panel-dev.js").read_text(encoding="utf-8")
    assert 'if (!customElements.get("vcc-panel-dev")) customElements.define("vcc-panel-dev", VccPanelDev);' in panel
    assert panel.count("customElements.define(") == 1
