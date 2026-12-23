"""Regelpad on a diet (2026-12, from real exports): fewer and smaller records, the
same complete records for every reader."""
from collections import deque

from custom_components.virtual_climate_controller.panel_log import (
    _signature,
    _sticky_of,
    _with,
    _without,
    expand,
)


def _state(**kw):
    base = {"mode": "auto", "operating_mode": "learning", "manual_power": "auto", "target": 19,
            "commanded": "low", "pending": None, "actual_power": "low", "status": "Learning control: low",
            "reason": "Requested 40 % = mix of band 40.0 % and learned 40 % at 100 %",
            "band": {"stage": "low"}, "eurom_reading": 19,
            "decision": {"stage": "low", "applied": "learning", "plan": "26 min low, 4 min off",
                         "intervention": 100, "requested": 40},
            "values": {"kp": 30}, "powers": {"low": 40}, "room_sensors": [], "outdoor_entity": "weather.x",
            "measurement": {"room_temperature": 18.9, "lead_learned": {"low": {"samples": 0}}}}
    base.update(kw)
    return base


def test_a_number_only_change_is_minor():
    a = _state()
    b = _state(reason="Requested 41 % = mix of band 40.0 % and learned 41 % at 100 %",
               decision={**a["decision"], "plan": "27 min low, 3 min off", "requested": 41})
    assert _signature(a)[0] == _signature(b)[0]  # same major: no immediate record
    assert _signature(a)[1] != _signature(b)[1]  # but a minor change (one per 5 minutes)


def test_a_text_change_is_still_major():
    a = _state()
    b = _state(reason="Learning control: band says off; off stays off, plan 30 min off")
    assert _signature(a)[0] != _signature(b)[0]
    c = _state(decision={**a["decision"], "plan": "30 min medium"})
    assert _signature(a)[0] != _signature(c)[0]


def test_sticky_fields_round_trip():
    full = _state()
    sticky = _sticky_of(full)
    thin = _without(full, list(sticky))
    assert "values" not in thin and "lead_learned" not in thin["measurement"]
    assert thin["measurement"]["room_temperature"] == 18.9
    assert _with(thin, sticky) == full


def test_expand_fills_later_records_from_the_last_stored_values():
    first = {"time": "1", "state": _state()}
    second = {"time": "2", "state": _without(_state(target=20), list(_sticky_of(_state())))}
    changed = {"time": "3", "state": _without(_state(values={"kp": 40}), ["powers", "room_sensors", "outdoor_entity"])}
    out = expand([first, second, changed])
    assert out[1]["state"]["values"] == {"kp": 30}
    assert out[1]["state"]["measurement"]["lead_learned"] == {"low": {"samples": 0}}
    assert out[2]["state"]["values"] == {"kp": 40}
    assert out[2]["state"]["powers"] == {"low": 40}


async def test_log_stores_sticky_once_and_keeps_them_across_drops(hass, controller):
    from custom_components.virtual_climate_controller.panel_log import DecisionLog

    log = DecisionLog(hass, controller, deque(maxlen=3))
    for i in range(5):
        st = _state(target=19 + i)
        log._add({"time": f"2099-01-0{i + 1}T00:00:00", "kind": "shc", "state": st}, st)
    stored = list(log.records)
    assert len(stored) == 3
    assert "values" in stored[0]["state"]  # the oldest kept record carries them
    assert all("values" not in r["state"] for r in stored[1:])
    full = log.between()
    assert all(r["state"]["values"] == {"kp": 30} for r in full)
    assert all(r["state"]["measurement"]["lead_learned"] == {"low": {"samples": 0}} for r in full)
    log.stop()  # cancels the pending save timer
