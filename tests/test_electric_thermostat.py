"""Elektrische thermostaat (vloerverwarming): aan/uit binnen de grenzen, het Watt in de huisgrens,
en de preset die op manual blijft. De eigenaar, 2026-12-26: "moet als een elektrisch apparaat
werken naast de Eurom". Zie docs/design/setpoint-thermostats.md.
"""
from types import SimpleNamespace

from custom_components.virtual_climate_controller.const import BACKEND_ELECTRIC_SETPOINT, DOMAIN
from custom_components.virtual_climate_controller.core.power_limit import electric_claims_power, electric_within_budgets
from custom_components.virtual_climate_controller.house import House
from custom_components.virtual_climate_controller.setpoint_backend import SetpointBackend


def test_no_limit_means_on():
    on, by_house = electric_within_budgets(2000.0, 0.0, None, None, 0.0)
    assert (on, by_house) == (True, False)


def test_house_budget_below_its_watts_switches_off():
    on, by_house = electric_within_budgets(2000.0, 0.0, 1000.0, None, 0.0)
    assert (on, by_house) == (False, True)


def test_house_budget_with_room_to_spare_stays_on():
    on, _ = electric_within_budgets(2000.0, 0.0, 2500.0, None, 0.0)
    assert on is True


def test_switching_on_needs_the_step_up_margin():
    # Budget exactly the heater's own watts: fine without a margin, too tight with one (P1 noise).
    assert electric_within_budgets(2000.0, 0.0, 2000.0, None, 0.0)[0] is True
    assert electric_within_budgets(2000.0, 0.0, 2000.0, None, 100.0)[0] is False


def test_already_on_is_not_dropped_by_the_step_up_margin():
    # Staying on uses the margin only when stepping up; its own claim is already counted.
    assert electric_within_budgets(2000.0, 2000.0, 2000.0, None, 100.0)[0] is True


def test_room_budget_also_switches_off():
    on, by_house = electric_within_budgets(2000.0, 0.0, None, 1500.0, 0.0)
    assert (on, by_house) == (False, False)


def test_relay_heating_claims_the_watts():
    assert electric_claims_power("heating", False, False) is True


def test_relay_idle_claims_nothing_unless_an_on_command_is_pending():
    assert electric_claims_power("idle", True, False) is False
    assert electric_claims_power("idle", True, True) is True
    assert electric_claims_power("off", False, False) is False


def test_without_a_relay_signal_the_own_command_decides():
    assert electric_claims_power(None, True, False) is True
    assert electric_claims_power("unknown", False, False) is False


def test_heaters_watts_counts_an_electric_thermostat_when_on():
    device = SimpleNamespace(
        backend_kind=BACKEND_ELECTRIC_SETPOINT,
        values={"power_high_watts": 1500.0},
        output_percent=100.0,
        powers={},
        commanded=None,
    )
    hass = SimpleNamespace(data={DOMAIN: {"vloer": device}})
    assert House().heaters_watts(hass) == 1500.0
    device.output_percent = 0.0
    assert House().heaters_watts(hass) == 0.0


def test_a_plain_cv_thermostat_does_not_count_in_the_house_limit():
    device = SimpleNamespace(
        backend_kind="setpoint",
        values={"power_high_watts": 1500.0},
        output_percent=100.0,
        powers={},
        commanded=None,
    )
    hass = SimpleNamespace(data={DOMAIN: {"cv": device}})
    assert House().heaters_watts(hass) == 0.0


async def test_sync_preset_does_nothing_without_a_manual_preset(hass):
    """A device without preset_modes (a plain CV thermostat) gets no preset command at all."""
    hass.states.async_set("climate.vloer_test", "heat", {"temperature": 15})
    backend = SetpointBackend(hass, "climate.vloer_test")
    await backend.sync_preset("manual")
    assert backend.commands == {}


async def test_sync_preset_sends_manual_when_the_device_is_on_another_preset(hass):
    calls = []

    async def fake_set_preset(call):
        calls.append(call.data["preset_mode"])

    hass.services.async_register("climate", "set_preset_mode", fake_set_preset)
    hass.states.async_set(
        "climate.vloer_test", "heat",
        {"temperature": 15, "preset_mode": "program", "preset_modes": ["manual", "eco", "program"]},
    )
    backend = SetpointBackend(hass, "climate.vloer_test")
    await backend.sync_preset("manual")
    await hass.async_block_till_done()
    assert calls == ["manual"]
    backend.stop()  # cancels the verify timer the command left behind
