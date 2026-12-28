"""The Huis-kaart "Elektrische verwarming" (bouwplan V34) needs each heater's own power on High
in the panel data. A heater without it reports None, which the panel shows as unknown:
VCC never guesses a Watt figure (see panel_data._device_rows)."""
from custom_components.virtual_climate_controller.panel_data import _device_rows


def test_stage_heater_carries_its_power_on_high(hass, controller):
    controller.values["power_high_watts"] = 2000.0
    rows = _device_rows(hass, controller)
    assert rows[0]["backend_kind"] == "stage"
    assert rows[0]["power_high_watts"] == 2000.0


def test_unset_power_on_high_is_none_not_zero(hass, controller):
    controller.values["power_high_watts"] = 0.0
    assert _device_rows(hass, controller)[0]["power_high_watts"] is None
    controller.values.pop("power_high_watts", None)
    assert _device_rows(hass, controller)[0]["power_high_watts"] is None


def test_power_on_high_is_stage_only(hass, controller):
    controller.values["power_high_watts"] = 2000.0
    controller.backend_kind = "setpoint"
    row = _device_rows(hass, controller)[0]
    assert row["power_high_watts"] is None
