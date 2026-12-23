"""Small bridges between Home Assistant versions.

VCC supports Home Assistant from 2024.10 (hacs.json), while newer versions deprecate
APIs VCC used: use the new one where it exists, the old one otherwise, so neither an
old installation breaks nor a new one logs a deprecation that will turn into an error.
"""
from homeassistant.components.climate import ClimateEntity
from homeassistant.helpers import device_registry as dr

from .const import DOMAIN

# Home Assistant 2026.12 moved climate temperatures to native_* (the old names stop
# working in 2027.11); older versions only know the old names.
CLIMATE_NATIVE_TEMPERATURES = hasattr(ClimateEntity, "native_target_temperature")


def vcc_device(hass, entry_id):
    """The VCC device of a config entry. Home Assistant 2026.12 deprecated
    async_get_device (identifiers are only unique per config entry now; it stops
    working in 2027.8) for async_get_device_by_identifier."""
    registry = dr.async_get(hass)
    by_identifier = getattr(registry, "async_get_device_by_identifier", None)
    if by_identifier is not None:
        return by_identifier((DOMAIN, entry_id), entry_id)
    return registry.async_get_device(identifiers={(DOMAIN, entry_id)})
