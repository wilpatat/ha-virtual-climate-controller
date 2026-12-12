"""Versioned storage for the controller's settings.

Minor versions only: an older VCC can still load a newer file (it ignores
what it does not know), so rolling back through HACS keeps the settings.
"""
from homeassistant.helpers.storage import Store

MAJOR = 1
MINOR = 2


class SettingsStore(Store):
    def __init__(self, hass, entry_id):
        super().__init__(hass, MAJOR, f"virtual_climate_controller_{entry_id}", minor_version=MINOR)

    async def _async_migrate_func(self, old_major_version, old_minor_version, old_data):
        data = dict(old_data)
        if old_minor_version < 2:
            # 0.6.x: Auto and Heat meant the same; the thermostat is Off/Heat now.
            if data.get("mode") == "auto":
                data["mode"] = "heat"
            data.setdefault("fan_expires", None)
        return data
