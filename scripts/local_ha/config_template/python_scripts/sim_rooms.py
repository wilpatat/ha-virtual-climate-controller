# Kamersimulatie voor de testomgeving (mock). Elke minuut, per ruimte met Euroms:
# - de Euroms die aan staan (fan_mode low/medium/high, hvac_mode niet off) geven warmte;
# - de kamer verliest warmte evenredig met het verschil met buiten.
# Het resultaat schrijft het kamer-invoerveld (input_number.mock_room_temp_<ruimte>), en de
# bestaande automatie zet dat door naar de kraan of de sensor. Alleen de testomgeving.
ROOMS = {
    "bijkeuken": ("input_number.mock_room_temp_bijkeuken",
                  ["climate.mock_eurom_kachel", "climate.mock_eurom_bijkeuken_1"]),
    "douche": ("input_number.mock_room_temp_douche",
               ["climate.mock_eurom_douche_1", "climate.mock_eurom_douche_2"]),
    "hal": ("input_number.mock_room_temp_hal",
            ["climate.mock_eurom_hal_1", "climate.mock_eurom_hal_2"]),
    "keuken": ("input_number.mock_room_temp_keuken",
               ["climate.mock_eurom_keuken_1", "climate.mock_eurom_keuken_2"]),
    "logeerkamer": ("input_number.mock_room_temp_logeerkamer",
                    ["climate.mock_eurom_logeerkamer_1", "climate.mock_eurom_logeerkamer_2"]),
    "overloop": ("input_number.mock_room_temp_overloop",
                 ["climate.mock_eurom_overloop_1", "climate.mock_eurom_overloop_2"]),
    "slaapkamer": ("input_number.mock_room_temp_slaapkamer",
                   ["climate.mock_eurom_slaapkamer_1", "climate.mock_eurom_slaapkamer_2",
                    "climate.mock_eurom_slaapkamer_3"]),
    "zolder": ("input_number.mock_room_temp_zolder",
               ["climate.mock_eurom_zolder_1"]),
}
OUTDOOR = "input_number.mock_outdoor_temp"
FAN = {"off": 0.0, "low": 0.4, "medium": 0.6, "high": 1.0}
HEAT_PER_MIN = 0.08   # graden per minuut bij volle stand van één Eurom (volle stand houdt ~20 graden boven buiten)
LOSS_PER_MIN = 0.004  # graden per minuut per graad verschil met buiten

out_state = hass.states.get(OUTDOOR)
outdoor = float(out_state.state) if out_state and out_state.state not in ("unknown", "unavailable") else 10.0

for room, (inp, euroms) in ROOMS.items():
    st = hass.states.get(inp)
    if st is None or st.state in ("unknown", "unavailable"):
        continue
    temp = float(st.state)
    heat = 0.0
    for eid in euroms:
        es = hass.states.get(eid)
        if es is None or es.state == "off":
            continue
        heat += FAN.get(es.attributes.get("fan_mode", "off"), 0.0) * HEAT_PER_MIN
    new = temp + heat - LOSS_PER_MIN * (temp - outdoor)
    # Twee decimalen: met één decimaal zou een minuut van 0,04 graad steeds wegvallen (afronding).
    new = round(max(5.0, min(35.0, new)), 2)
    if new != round(temp, 2):
        hass.services.call("input_number", "set_value", {"entity_id": inp, "value": new}, False)
