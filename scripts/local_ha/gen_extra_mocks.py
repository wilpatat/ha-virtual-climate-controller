"""Voegt de grote testopstelling toe aan de lokale test-HA (verzonnen namen, geen persoonsgegevens).

Schrijft alleen in de config van de test-HA (.local_ha/config), nooit in config_template/, zodat de
opstelling niet in git terechtkomt. De vier bestanden worden vers uit de template opgebouwd; daarna de
test-HA herstarten. setup_local_ha.sh draait dit opnieuw zolang de grote opstelling aan staat.

    python3 scripts/local_ha/gen_extra_mocks.py          aan
    python3 scripts/local_ha/gen_extra_mocks.py --off    terug naar de kleine opstelling

Per ruimte (10 ruimtes): radiatorkranen (mock_setpoint_thermostat), Euroms (mock_eurom), elektrische
aan/uit-kachels (mock_electric_thermostat) en temperatuursensoren met een eigen slider, plus uit
big_house/ een P1-totaal over alle nepapparaten, de mediaan van de kamers en twee automations.
"""

import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
TEMPLATE = HERE / "config_template"
EXTRA = HERE / "big_house"
STATE = HERE.parents[1] / ".local_ha"
CONFIG = STATE / "config"
MARKER = STATE / "big_house"
FILES = ("climate.yaml", "template.yaml", "input_number.yaml", "automation.yaml")
BEGIN = "# --- BEGIN grote testopstelling (gen_extra_mocks.py) ---"
END = "# --- END grote testopstelling (gen_extra_mocks.py) ---"

ROOMS = ["woonkamer", "keuken", "bijkeuken", "hal", "logeerkamer", "douche", "slaapkamer", "overloop", "zolder", "spaarkamer"]

# Aantal per ruimte, zodat elke ruimte een eigen mix krijgt (som per soort = 20 / 20 / 5 / 30).
KRANEN = {"woonkamer": 7, "keuken": 7, "bijkeuken": 6, "hal": 6, "logeerkamer": 6, "douche": 6,
          "slaapkamer": 6, "overloop": 6, "zolder": 5, "spaarkamer": 5}
EUROMS = {"woonkamer": 4, "keuken": 4, "bijkeuken": 4, "hal": 4, "logeerkamer": 4, "douche": 4,
          "slaapkamer": 4, "overloop": 4, "zolder": 4, "spaarkamer": 4}
ELEK = {"douche": 3, "bijkeuken": 3, "zolder": 3, "slaapkamer": 3, "spaarkamer": 3}
# Elke thermostaat (kraan) krijgt een eigen temperatuurmeting: 7 per ruimte = 70 metingen.
SENSOREN = {r: 7 for r in ROOMS}

assert sum(KRANEN.values()) == 60 and sum(EUROMS.values()) == 40 and sum(ELEK.values()) == 15
assert sum(SENSOREN.values()) == 70


def label(room: str) -> str:
    return room.capitalize()


def climate_block() -> str:
    lines = [BEGIN]
    for room in ROOMS:
        for n in range(1, KRANEN.get(room, 0) + 1):
            lines += ["- platform: mock_setpoint_thermostat", f"  name: Mock kraan extra {room} {n}"]
    for room in ROOMS:
        for n in range(1, EUROMS.get(room, 0) + 1):
            lines += ["- platform: mock_eurom", f"  name: Mock Eurom extra {room} {n}", "  low_starts: true"]
    for room in ROOMS:
        for n in range(1, ELEK.get(room, 0) + 1):
            lines += ["- platform: mock_electric_thermostat", f"  name: Mock elektrische kachel {room} {n}"]
    lines.append(END)
    return "\n".join(lines) + "\n"


def sensor_entries():
    out = []
    for room in ROOMS:
        for n in range(1, SENSOREN.get(room, 0) + 1):
            out.append((room, n))
    return out


def template_block() -> str:
    lines = [BEGIN]
    for i, (room, n) in enumerate(sensor_entries(), start=1):
        slug = f"mock_sensor_extra_{room}_{n}"
        lines += [
            "- sensor:",
            f"    - name: \"Mock sensor {label(room)} {n}\"",
            f"      unique_id: {slug}",
            "      unit_of_measurement: \"°C\"",
            "      device_class: temperature",
            "      state_class: measurement",
            f"      state: \"{{{{ states('input_number.{slug}') | float }}}}\"",
        ]
    lines.append(END)
    return "\n".join(lines) + "\n"


def input_block() -> str:
    lines = [BEGIN]
    for room, n in sensor_entries():
        slug = f"mock_sensor_extra_{room}_{n}"
        lines += [
            f"{slug}:",
            f"  name: Mock temperatuur {label(room)} {n}",
            "  min: 5",
            "  max: 35",
            "  step: 0.1",
            "  unit_of_measurement: \"°C\"",
            "  initial: 19.0",
            "  icon: mdi:thermometer",
        ]
    lines.append(END)
    return "\n".join(lines) + "\n"


def append(name: str, *blocks: str) -> None:
    path = CONFIG / name
    parts = [path.read_text(encoding="utf-8").rstrip("\n"), BEGIN, *(b.rstrip("\n") for b in blocks), END]
    path.write_text("\n".join(parts) + "\n", encoding="utf-8")


def body(block: str) -> str:
    """Een blok zonder zijn eigen begin- en eindregel."""
    return "\n".join(line for line in block.splitlines() if line not in (BEGIN, END))


def extra(name: str) -> str:
    return (EXTRA / name).read_text(encoding="utf-8")


def main() -> None:
    if not CONFIG.is_dir():
        sys.exit("Eerst scripts/local_ha/setup_local_ha.sh draaien.")
    for name in FILES:
        shutil.copy(TEMPLATE / name, CONFIG / name)
    if "--off" in sys.argv:
        MARKER.unlink(missing_ok=True)
        print("kleine testopstelling teruggezet; herstart de test-HA")
        return
    append("climate.yaml", body(climate_block()))
    append("template.yaml", body(template_block()), extra("template.yaml"))
    append("input_number.yaml", body(input_block()))
    append("automation.yaml", extra("automation.yaml"))
    MARKER.touch()
    print("grote testopstelling in .local_ha/config gezet; herstart de test-HA")


if __name__ == "__main__":
    main()
