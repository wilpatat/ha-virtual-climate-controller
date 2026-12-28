"""Drive the local test Home Assistant through the standard VCC scenarios and
report a table: per room hvac_action and demand, plus SAT's boiler setpoint.

Replaces doing this by hand through the browser console every time (see
CLAUDE.md's "Local test Home Assistant" section and docs/LOCAL_HA.md). Needs
the local HA already running and a long-lived access token (Profile ->
Security -> Long-lived access tokens, as the admin user).

Usage:
    python scripts/local_ha/run_scenarios.py --token <token> [--url http://localhost:8123]
    HA_TOKEN=<token> python scripts/local_ha/run_scenarios.py

Only the standard 7-room mock layout is supported (see CLAUDE.md); a custom
local setup may need different entity ids below.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request

ROOMS = {
    "woonkamer": {
        "zone": "climate.virtual_mock_kraan_woonkamer_1_zone",
        "sliders": ["input_number.mock_room_temp_woonkamer_1", "input_number.mock_room_temp_woonkamer_2"],
    },
    "keuken": {"zone": "climate.virtual_mock_kraan_keuken_zone", "sliders": ["input_number.mock_room_temp_keuken"]},
    "bijkeuken": {"zone": "climate.virtual_mock_kraan_bijkeuken_zone", "sliders": ["input_number.mock_room_temp_bijkeuken"]},
    "hal": {"zone": "climate.virtual_mock_kraan_hal_zone", "sliders": ["input_number.mock_room_temp_hal"]},
    "logeerkamer": {"zone": "climate.virtual_mock_kraan_logeerkamer_zone", "sliders": ["input_number.mock_room_temp_logeerkamer"]},
    "douche": {"zone": "climate.virtual_mock_kraan_douche_zone", "sliders": ["input_number.mock_room_temp_douche"]},
    "slaapkamer": {"zone": "climate.virtual_mock_kraan_slaapkamer_zone", "sliders": ["input_number.mock_room_temp_slaapkamer"]},
}
OUTDOOR_SLIDER = "input_number.mock_outdoor_temp"
SAT_CLIMATE = "climate.huis"
SAT_DEVICE_STATUS = "sensor.huis_device_status"

# Each scenario sets every room's slider(s) to one value (°C) and the outdoor
# slider; None leaves a room's slider(s) untouched. See CLAUDE.md for what
# each is meant to exercise.
SCENARIOS = {
    "koud_huis": {
        "outdoor": 2.0,
        "rooms": {r: 14.0 for r in ROOMS},
    },
    "een_koude_kamer": {
        "outdoor": 9.0,
        "rooms": {"woonkamer": 25.0, "keuken": 18.0, "bijkeuken": 20.2, "hal": 18.0,
                  "logeerkamer": 19.2, "douche": 18.0, "slaapkamer": 10.0},
    },
    "bijna_op_doel": {
        "outdoor": 14.0,
        "rooms": {r: 17.5 for r in ROOMS},
    },
    "vorst_buiten": {
        "outdoor": -5.0,
        "rooms": {},  # keeps whatever the previous scenario left the rooms at
    },
}

# SAT's own control loop settles over tens of seconds (see CLAUDE.md's "known
# pitfalls"): read too soon and the table still shows the previous scenario.
SETTLE_SECONDS = 20


def _call(url: str, token: str, method: str, path: str, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url.rstrip("/") + path, data=data, method=method,
                                  headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read() or b"null")
    except urllib.error.HTTPError as err:
        raise SystemExit(f"{method} {path} -> HTTP {err.code}: {err.read().decode(errors='replace')}")


def set_value(url, token, entity_id, value):
    _call(url, token, "POST", "/api/services/input_number/set_value", {"entity_id": entity_id, "value": value})


def get_state(url, token, entity_id):
    try:
        return _call(url, token, "GET", f"/api/states/{entity_id}")
    except SystemExit:
        return None


def run_scenario(url, token, name, spec):
    if spec.get("outdoor") is not None:
        set_value(url, token, OUTDOOR_SLIDER, spec["outdoor"])
    for room, value in spec.get("rooms", {}).items():
        for slider in ROOMS[room]["sliders"]:
            set_value(url, token, slider, value)
    time.sleep(SETTLE_SECONDS)

    rows = []
    for room, cfg in ROOMS.items():
        st = get_state(url, token, cfg["zone"])
        if st is None:
            rows.append((room, "-", "-", "-"))
            continue
        a = st["attributes"]
        rows.append((room, a.get("current_temperature"), a.get("temperature"), a.get("hvac_action")))

    sat = get_state(url, token, SAT_CLIMATE)
    dev = get_state(url, token, SAT_DEVICE_STATUS)
    sat_row = {
        "setpoint": sat["attributes"].get("requested_setpoint") if sat else None,
        "action": sat["attributes"].get("hvac_action") if sat else None,
        "device_status": dev["state"] if dev else None,
    }
    return rows, sat_row


def print_table(name, rows, sat_row):
    print(f"\n== {name} ==")
    print(f"{'kamer':<14}{'actueel':>9}{'doel':>8}{'hvac_action':>14}")
    for room, cur, target, action in rows:
        print(f"{room:<14}{str(cur):>9}{str(target):>8}{str(action):>14}")
    print(f"SAT: setpoint={sat_row['setpoint']} action={sat_row['action']} device_status={sat_row['device_status']}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default=os.environ.get("HA_URL", "http://localhost:8123"))
    parser.add_argument("--token", default=os.environ.get("HA_TOKEN"))
    parser.add_argument("--scenario", choices=list(SCENARIOS), help="Run only this one (default: all, in order)")
    parser.add_argument("--json-out", help="Also write the raw results to this file")
    args = parser.parse_args()
    if not args.token:
        sys.exit("Need a long-lived access token: --token or HA_TOKEN (Profile -> Security in the local HA).")

    names = [args.scenario] if args.scenario else list(SCENARIOS)
    results = {}
    for name in names:
        rows, sat_row = run_scenario(args.url, args.token, name, SCENARIOS[name])
        print_table(name, rows, sat_row)
        results[name] = {"rooms": rows, "sat": sat_row}

    if args.json_out:
        with open(args.json_out, "w", encoding="utf-8") as f:
            json.dump(results, f, indent=2)
        print(f"\nWritten to {args.json_out}")


if __name__ == "__main__":
    main()
