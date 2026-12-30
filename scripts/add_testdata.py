#!/usr/bin/env python3
"""Een export uit het paneel als testdata bewaren: anonimiseren, controleren en in tests/data zetten.

    python3 scripts/add_testdata.py export.json koude_start --note "Koude start na een nacht uit"

Gebruik --forbid Woord (herhaalbaar) voor woorden die niet uit de sleutels van het bestand blijken,
zoals een voornaam in een notitie. Het script toont sprongen in de kamertemperatuur; geef die in het
bestand een regel onder "anomalies" (label en reden) voor je het vastlegt.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
JUMP_C = 1.0


def _anonymizer():
    # Rechtstreeks laden: het script heeft dan geen Home Assistant nodig.
    path = ROOT / "custom_components" / "virtual_climate_controller" / "core" / "anonymize.py"
    spec = importlib.util.spec_from_file_location("vcc_anonymize", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.anonymize


def room_jumps(records):
    """(index, van, naar) voor elke sprong in de geschatte kamertemperatuur tussen twee regels."""
    jumps, last = [], None
    for index, record in enumerate(records):
        state = record.get("state") or {}
        value = (state.get("decision") or {}).get("room")
        if not isinstance(value, (int, float)):
            continue
        if last is not None and abs(value - last) >= JUMP_C:
            jumps.append((index, last, value))
        last = value
    return jumps


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("export", type=Path)
    parser.add_argument("scenario", help="korte naam, bijvoorbeeld koude_start")
    parser.add_argument("--note", required=True, help="waarvoor dit bestand dient, in een zin")
    parser.add_argument("--forbid", action="append", default=[], help="woord dat weg moet")
    parser.add_argument("--out", type=Path, default=ROOT / "tests" / "data")
    args = parser.parse_args(argv)

    data = _anonymizer()(json.loads(args.export.read_text(encoding="utf-8")), args.forbid)
    if not isinstance(data, dict):
        sys.exit("Dit is geen export uit het paneel.")
    data.setdefault("format", "vcc_capture_v1")
    data["note"] = args.note
    data.setdefault("anomalies", [])

    target = args.out / f"{args.scenario}_{date.today():%Y%m%d}.json"
    if target.exists():
        sys.exit(f"{target} bestaat al: kies een andere naam.")
    target.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")

    records = data.get("records") or []
    print(f"Bewaard: {target} ({len(records)} regels)")
    for index, before, after in room_jumps(records):
        print(f"  sprong bij regel {index}: {before:.1f} -> {after:.1f} graden; geef deze een label in anomalies")
    return target


if __name__ == "__main__":
    main()
