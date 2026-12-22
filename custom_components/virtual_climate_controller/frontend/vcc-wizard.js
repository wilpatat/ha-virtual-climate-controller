// Wizard voor een nieuw apparaat (bouwplan stap 6a, akkoord van de eigenaar 2026-12-22): de
// pure, DOM-vrije delen, zodat ze los te testen zijn (tests/js/test_vcc_wizard.mjs). Het
// scherm zelf staat in vcc-panel-dev.js. De wizard maakt een gewoon HA-integratie-item aan
// (via de config flow van VCC) en past daarna het sjabloon toe met de bestaande
// backup-logica (panel/import_settings): geen tweede manier van opslaan.
const OWN_PLATFORM = "virtual_climate_controller";
// Climate-entiteiten die zelf een regelaar boven de apparaten zijn, nooit een apparaat om te
// laten regelen: VCC zelf, en SAT (die regelt de ketel en leest juist VCC's ruimtes).
const NOT_A_DEVICE = [OWN_PLATFORM, "sat"];

export const KINDS = ["stage", "setpoint", "cv_zone"];

// De stappen, in volgorde. Vermogen bestaat alleen voor een kachel met standen.
export function wizardSteps(kind) {
  return ["apparaat", "ruimte", "beginpunt", ...(kind === "stage" ? ["vermogen"] : []), "temperatuur", "regeling", "controle"];
}

// Climate-entiteiten die nog niet door VCC geregeld worden, het best passende eerst: een
// kachel met standen heeft fan_modes, een thermostaat of kraan niet. Nooit VCC's eigen
// virtuele climate-entiteiten.
export function candidateEntities(kind, states, entities, usedSources) {
  const used = new Set(usedSources || []);
  const label = (id) => (states[id]?.attributes?.friendly_name || id).toLowerCase();
  const list = Object.keys(states || {}).filter((id) => id.startsWith("climate.")
    && !NOT_A_DEVICE.includes(entities?.[id]?.platform) && !used.has(id));
  const fits = (id) => {
    const hasFan = Array.isArray(states[id]?.attributes?.fan_modes) && states[id].attributes.fan_modes.length > 0;
    return kind === "stage" ? hasFan : !hasFan;
  };
  return {
    suggested: list.filter(fits).sort((a, b) => label(a).localeCompare(label(b))),
    others: list.filter((id) => !fits(id)).sort((a, b) => label(a).localeCompare(label(b))),
  };
}

// Temperatuursensoren voor de kamer: die in dezelfde HA-ruimte eerst (eigen ruimte van de
// entiteit, anders die van zijn apparaat). Geen sensoren van VCC of SAT, geen doel- of
// setpointtemperaturen, en geen die al bij een ander VCC-apparaat horen (dat weigert de
// backend ook).
export function roomSensorChoices(areaId, states, entities, devices, usedSensors) {
  const used = new Set(usedSensors || []);
  const areaOf = (id) => entities?.[id]?.area_id || devices?.[entities?.[id]?.device_id]?.area_id || null;
  const label = (id) => (states[id]?.attributes?.friendly_name || id).toLowerCase();
  // Geen doel- of setpoint-temperaturen (die zeggen niets over hoe warm het is) en niets van
  // een regelaar zelf (VCC, SAT).
  const notARoom = (id) => /target|setpoint/.test(`${id} ${entities?.[id]?.translation_key || ""}`);
  const list = Object.keys(states || {}).filter((id) => id.startsWith("sensor.")
    && states[id]?.attributes?.device_class === "temperature"
    && !NOT_A_DEVICE.includes(entities?.[id]?.platform) && !notARoom(id) && !used.has(id));
  const byName = (a, b) => label(a).localeCompare(label(b));
  return {
    inRoom: areaId ? list.filter((id) => areaOf(id) === areaId).sort(byName) : [],
    others: list.filter((id) => !areaId || areaOf(id) !== areaId).sort(byName),
  };
}

// Wat een gekozen backupbestand aanbiedt: een losse apparaatbackup is één sjabloon, een
// systeembackup één per apparaat (met zijn ruimte). Een onbekend bestand: een lege lijst.
export function templatesFromFile(data) {
  if (data && typeof data === "object" && data.system_major != null && Array.isArray(data.devices)) {
    return data.devices.filter((d) => d && typeof d === "object" && d.settings).map((d) => ({
      label: d.area_name ? `${d.name || d.heater_entity} (${d.area_name})` : (d.name || d.heater_entity),
      backup: d,
    }));
  }
  if (data && typeof data === "object" && data.backup_major != null && data.settings) {
    return [{ label: data.name || data.heater_entity || "backup", backup: data }];
  }
  return [];
}

// Geleerde data alleen meenemen bij hetzelfde apparaat in dezelfde ruimte (V6): een andere
// kamer heeft een ander warmteverlies. Weet het sjabloon zijn ruimte niet (een losse
// apparaatbackup), dan telt alleen hetzelfde apparaat.
export function canKeepLearned(template, source, areaName) {
  if (!template?.learned || !source || template.heater_entity !== source) return false;
  return !template.area_name || !areaName || template.area_name === areaName;
}

// Het backupobject dat de wizard aan panel/import_settings geeft: het sjabloon met de keuzes
// uit de wizard erin. Zonder vinkje gaat de geleerde data er niet in mee, en het huis wordt
// nooit overschreven (dat is geen eigenschap van één apparaat).
export function buildBackup(template, choice) {
  const base = JSON.parse(JSON.stringify(template || {}));
  delete base.area_name;
  delete base.backend_kind;
  base.house = null;
  base.heater_entity = choice.source;
  if (choice.name) base.name = choice.name;
  base.options = { ...(base.options || {}), room_sensors: (choice.sensors || []).map((entity_id) => ({ entity_id })) };
  base.settings = { ...(base.settings || {}) };
  for (const key of ["target", "strategy", "intervention", "power_high_watts", "power_low", "power_medium", "room_max_power_watts"]) {
    if (choice[key] !== undefined && choice[key] !== null && choice[key] !== "") base.settings[key] = choice[key];
  }
  if (!choice.keepLearned) delete base.learned;
  return base;
}
