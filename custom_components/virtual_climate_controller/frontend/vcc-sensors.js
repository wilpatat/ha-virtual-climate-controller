// Pure logic for every entity picker in the VCC panel (bouwplan V4, 2026-12-22): one shared
// set of rules per kind of field, instead of each picker filtering in its own way. No DOM,
// so it can be unit-tested on its own (see tests/js/test_vcc_sensors.mjs).
//
// What a rule may look at - only what Home Assistant itself tells about an entity:
//   - domain (sensor., weather.) and device_class (or, for a field whose integration sets
//     none, the unit): decide whether an entity FITS the field.
//     An entity without a fitting device_class is never in the default list (the same filter
//     the integration's own config screens use via HA's EntitySelector), only under
//     "toon alle sensoren".
//   - the integration it belongs to (entity registry: platform) and that integration's own
//     fixed entity key (translation_key, e.g. opentherm_gw's "return_water_temperature"),
//     plus a generic name fragment (e.g. "_return_water_temperature"): these only RANK the
//     fitting entities, so the most likely one is on top. Never a real entity_id: the part of
//     an entity_id before such a fragment depends on how the owner added the device.
// Nothing here couples anything by itself: the person always picks.
//
// VCC's own entities (its diagnostic outdoor/room sensors) are never offered: a house source
// that is VCC's own output would feed VCC with itself.
const OWN_PLATFORM = "virtual_climate_controller";

const P1_PLATFORMS = ["dsmr", "dsmr_reader", "p1_monitor", "homewizard"];
const BOILER_PLATFORMS = ["opentherm_gw", "sat"];

export const SENSOR_FIELDS = {
  outdoor_weather: { domain: "weather", prefer: (st) => (st?.attributes?.temperature != null ? 10 : 0) },
  outdoor_sensor: { domain: "sensor", deviceClass: ["temperature"], keys: ["outside_temperature"],
    words: ["buiten", "outdoor", "outside"] },
  p1_power_sensor: { domain: "sensor", deviceClass: ["power"], platforms: P1_PLATFORMS,
    words: ["p1", "power_consumption", "electricity_meter"] },
  gas_sensor: { domain: "sensor", deviceClass: ["gas"], platforms: P1_PLATFORMS, words: ["gas"] },
  // Tapwaterdebiet is litres per minute. Op de eenheid gecontroleerd (bouwplan, bevinding 9):
  // SAT's "DHW gas consumption" heeft ook een volume_flow_rate-klasse, maar in m³/h.
  hot_water_flow_sensor: { domain: "sensor", deviceClass: ["volume_flow_rate"], units: ["L/min", "l/min", "L/s", "L/h"],
    keys: ["hot_water_flow_rate"], platforms: BOILER_PLATFORMS, words: ["hot_water_flow", "tapwater", "dhw"] },
  water_meter_sensor: { domain: "sensor", deviceClass: ["water"], words: ["water_meter", "watermeter"] },
  supply_temp_sensor: { domain: "sensor", deviceClass: ["temperature"], keys: ["central_heating_temperature_n"],
    platforms: BOILER_PLATFORMS, words: ["flow_water_temperature", "aanvoer", "supply"] },
  return_temp_sensor: { domain: "sensor", deviceClass: ["temperature"], keys: ["return_water_temperature"],
    platforms: BOILER_PLATFORMS, words: ["return_water_temperature", "retour", "return"] },
  // SAT-regeling (bouwplan stap 4): een climate met SAT's eigen attributen (stooklijn,
  // afwijking per ruimte) - op attributen, niet op naam.
  sat_climate: { domain: "climate", platforms: ["sat"],
    prefer: (st) => (st?.attributes?.heating_curve !== undefined || st?.attributes?.room_errors !== undefined ? 10 : 0) },
  // Paneel Ketel (bouwplan stap 4). Keys: opentherm_gw's own translation_keys.
  boiler_flame: { domain: "binary_sensor", deviceClass: ["heat"], keys: ["flame"],
    platforms: BOILER_PLATFORMS, words: ["flame", "vlam"] },
  boiler_ch_active: { domain: "binary_sensor", deviceClass: ["running"], keys: ["central_heating_n"],
    platforms: BOILER_PLATFORMS, words: ["central_heating"] },
  boiler_dhw_active: { domain: "binary_sensor", deviceClass: ["running"], keys: ["hot_water"],
    platforms: BOILER_PLATFORMS, words: ["hot_water", "tapwater", "dhw"] },
  boiler_fault: { domain: "binary_sensor", deviceClass: ["problem"], keys: ["fault_indication"],
    platforms: BOILER_PLATFORMS, words: ["fault", "storing"] },
  // Modulatie heeft in opentherm_gw geen device_class, alleen "%": daarom op eenheid.
  // "Max relative modulation setting" is what was asked of the boiler, not what it does.
  boiler_modulation: { domain: "sensor", units: ["%"], keys: ["relative_mod_level"],
    platforms: BOILER_PLATFORMS, words: ["modulation", "modulatie"], avoid: /(^|[ _.])(max|maximum|setting|instelling)([ _]|$)/ },
  boiler_pressure: { domain: "sensor", deviceClass: ["pressure"], keys: ["central_heating_pressure"],
    platforms: BOILER_PLATFORMS, words: ["water_pressure", "waterdruk"] },
  // Some integrations give the running total no class or unit: then the name or key decides.
  boiler_burner_hours: { domain: "sensor", deviceClass: ["duration"], keys: ["total_burner_hours"], orNamed: ["h"],
    platforms: BOILER_PLATFORMS, words: ["burner_operation_hours", "burner_hours", "branduren"] },
  // Gasverbruik van de ketel (m³/h), voor CV en voor tapwater: de gasmeter van het huis is apart.
  boiler_gas_ch: { domain: "sensor", units: ["m³/h", "m3/h"],
    platforms: BOILER_PLATFORMS, words: ["central_heating_gas", "ch_gas", "gas_ch", "gas_consumption_ch"] },
  boiler_gas_dhw: { domain: "sensor", units: ["m³/h", "m3/h"],
    platforms: BOILER_PLATFORMS, words: ["hot_water_gas", "dhw_gas", "gas_dhw", "gas_consumption_dhw"] },
};

// A ranked suggestion counts from this score: a fitting integration, an integration key or a
// name fragment - not merely having the right device_class.
export const SUGGEST_SCORE = 10;

function score(rule, id, st, reg) {
  let s = 0;
  const platform = reg?.platform;
  if (rule.keys && reg?.translation_key && rule.keys.includes(reg.translation_key)) {
    s += !rule.platforms || rule.platforms.includes(platform) ? 100 : 40;
  }
  // Only a tie-breaker: one integration (SAT) has many temperature sensors, so belonging
  // to the right integration alone is no suggestion (seen live, 2026-12-22).
  if (rule.platforms && platform && rule.platforms.includes(platform)) s += 5;
  const name = `${id} ${st?.attributes?.friendly_name || ""}`.toLowerCase();
  if (rule.words && rule.words.some((w) => name.includes(w))) s += 10;
  if (rule.prefer) s += rule.prefer(st);
  if (rule.avoid && rule.avoid.test(name)) s -= 100;
  return s;
}

// Does this entity fit the field: device class and unit, or (orNamed) a known name or key
// on an entity that has neither a class nor another unit.
function fitsRule(rule, id, st, reg) {
  const cls = st?.attributes?.device_class;
  const unit = st?.attributes?.unit_of_measurement;
  if ((!rule.deviceClass || rule.deviceClass.includes(cls)) && (!rule.units || rule.units.includes(unit))) return true;
  if (!rule.orNamed || cls || (unit && !rule.orNamed.includes(unit))) return false;
  const name = `${id} ${st?.attributes?.friendly_name || ""}`.toLowerCase();
  return rule.words.some((w) => name.includes(w)) || rule.keys.includes(reg?.translation_key);
}

// states: hass.states; entities: hass.entities (entity registry display entries, may be
// undefined). Returns { suggested, fitting, others }, each a list of entity_ids:
//   suggested - fits and scores >= SUGGEST_SCORE, best first
//   fitting   - fits but below SUGGEST_SCORE; the right integration first, then by name
//   others    - right domain but does not fit (only shown with "toon alle sensoren")
// Past deze entiteit bij het veld (domein, apparaatklasse, eenheid), en is ze niet van VCC zelf.
// Dezelfde regels als rankEntities; de kiezer van HA (V36c) filtert daarmee. Pure.
export function fitsField(field, st, entities) {
  const rule = SENSOR_FIELDS[field];
  const id = st?.entity_id;
  if (!rule || !id || !id.startsWith(`${rule.domain}.`)) return false;
  if (entities?.[id]?.platform === OWN_PLATFORM) return false;
  return fitsRule(rule, id, st, entities?.[id]);
}

export function rankEntities(field, states, entities) {
  const rule = SENSOR_FIELDS[field];
  if (!rule) throw new Error(`unknown sensor field: ${field}`);
  const label = (id) => (states[id]?.attributes?.friendly_name || id).toLowerCase();
  const byName = (a, b) => label(a).localeCompare(label(b));
  const suggested = [];
  const fitting = [];
  const others = [];
  for (const id of Object.keys(states || {})) {
    if (!id.startsWith(`${rule.domain}.`)) continue;
    if (entities?.[id]?.platform === OWN_PLATFORM) continue;
    const st = states[id];
    if (!fitsRule(rule, id, st, entities?.[id])) { others.push(id); continue; }
    // A sensor that reports nothing right now is never the suggestion.
    const s = st?.state === "unavailable" ? -1 : score(rule, id, st, entities?.[id]);
    (s >= SUGGEST_SCORE ? suggested : fitting).push([id, s]);
  }
  const ranked = (list) => list.sort((a, b) => b[1] - a[1] || byName(a[0], b[0])).map(([id]) => id);
  return { suggested: ranked(suggested), fitting: ranked(fitting), others: others.sort(byName) };
}
