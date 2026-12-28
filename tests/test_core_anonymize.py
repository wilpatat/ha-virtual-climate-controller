"""Anonymising exports: names, users and ids go, numbers stay."""
import importlib.util
import json
from pathlib import Path

from custom_components.virtual_climate_controller.core.anonymize import anonymize

ENTRY = "01MASBQE4XJ7AATQQA8ASD2MWT"
EXPORT = {
    "device": {"name": "Kachel van Anna", "entry_id": ENTRY},
    "state": {"room_sensors": [{"entity_id": "sensor.anna_slaapkamer"}],
              "outdoor": {"source": "weather.thuis_ergens", "value": 4.5},
              "used": {"sensor.anna_slaapkamer": "Anna zet de sensor uit, mail anna@example.com 192.168.1.20"}},
    "records": [{"kind": "settings", "user": "Anna", "note": "Anna: Kachel van Anna uit", "value": 21.0}],
}


def test_nothing_personal_is_left_and_numbers_stay():
    text = json.dumps(anonymize(EXPORT))
    for personal in ("Anna", "anna", "thuis_ergens", "192.168", ENTRY, "example.com"):
        assert personal not in text, personal
    assert "4.5" in text and "21.0" in text


def test_the_same_entity_keeps_the_same_alias_and_twice_is_once():
    once = anonymize(EXPORT)
    alias = once["state"]["room_sensors"][0]["entity_id"]
    assert alias.startswith("sensor.anon_") and alias in once["state"]["used"]
    assert anonymize(once) == once


def test_a_short_first_name_of_a_user_goes_from_free_text_too():
    text = json.dumps(anonymize({"records": [{"user": "Bo de Vries", "note": "Bo zette de kachel uit"}]}))
    assert "Bo " not in text and "Vries" not in text


def test_extra_words_can_be_forbidden():
    assert "Kees" not in json.dumps(anonymize({"note": "kees kwam langs"}, ["Kees"])).title()


def test_the_script_writes_an_anonymous_capture(tmp_path):
    spec = importlib.util.spec_from_file_location(
        "add_testdata", Path(__file__).parents[1] / "scripts" / "add_testdata.py")
    script = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(script)
    source = tmp_path / "export.json"
    records = [{"state": {"decision": {"room": room}}} for room in (19.0, 19.1, 17.0)]
    source.write_text(json.dumps({**EXPORT, "records": records}), encoding="utf-8")
    target = script.main([str(source), "proef", "--note", "Een proef.", "--forbid", "Anna", "--out", str(tmp_path)])
    data = json.loads(target.read_text(encoding="utf-8"))
    assert data["format"] == "vcc_capture_v1" and data["note"] == "Een proef." and data["anomalies"] == []
    assert "Anna" not in target.read_text(encoding="utf-8")
    assert script.room_jumps(data["records"]) == [(2, 19.1, 17.0)]


async def test_the_panel_export_is_anonymous(hass, controller, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json({"id": 1, "type": "virtual_climate_controller/panel/export_capture",
                            "entry_id": controller.entry.entry_id})
    result = (await client.receive_json())["result"]["capture"]
    assert result["format"] == "vcc_capture_v1" and "records" in result
    assert controller.entry.entry_id not in json.dumps(result)
    assert anonymize(result) == result
