// Wizard voor een nieuw apparaat (bouwplan stap 6a, akkoord van de eigenaar 2026-12-22): de
// pure, DOM-vrije delen, zodat ze los te testen zijn (tests/js/test_vcc_wizard.mjs). Het
// scherm zelf staat in vcc-panel-dev.js. De wizard maakt een gewoon HA-integratie-item aan
// (via de config flow van VCC) en past daarna het sjabloon toe met de bestaande
// backup-logica (panel/import_settings): geen tweede manier van opslaan.
import { SENSOR_FIELDS } from "./vcc-sensors.js";

const OWN_PLATFORM = "virtual_climate_controller";
// Climate-entiteiten die zelf een regelaar boven de apparaten zijn, nooit een apparaat om te
// laten regelen: VCC zelf, en SAT (die regelt de ketel en leest juist VCC's ruimtes).
const NOT_A_DEVICE = [OWN_PLATFORM, "sat"];
// De OpenTherm Gateway (opentherm_gw) is de verbinding met de ketel, geen ruimte-apparaat: de
// Thermostaat mag wel als CV-thermostaat (huis-breed), de DHW Control (tapwater) nooit.
const GATEWAY_PLATFORM = "opentherm_gw";
export function gatewayLeftOut(kind, id, entities, states) {
  if (entities?.[id]?.platform !== GATEWAY_PLATFORM) return false;
  if (kind !== "setpoint") return true;
  const name = `${id} ${states?.[id]?.attributes?.friendly_name || ""}`.toLowerCase();
  return /dhw/.test(name);
}

// De elektrische thermostaat (vloerverwarming) heeft een eigen, vast type-naam: latere apparaten
// kunnen niet op dezelfde naam botsen (de eigenaar, 2026-12-26).
export const KINDS = ["stage", "setpoint", "cv_zone", "electric_setpoint"];

// De stappen, in volgorde. Vermogen bestaat alleen voor een kachel met standen.
export function wizardSteps(kind) {
  // Een radiator zonder kraan: alleen een naam en een ruimte. VCC stuurt hem niet aan.
  if (kind === "radiator") return ["apparaat", "ruimte", "controle"];
  return ["apparaat", "ruimte", "beginpunt", ...(kind === "stage" || kind === "electric_setpoint" ? ["vermogen"] : []), "temperatuur", "regeling", "controle"];
}

// Apparaat wijzigen (bouwplan stap 6c, de eigenaar 2026-12-23): het apparaat en zijn soort
// liggen vast, dus geen stap Apparaat en geen Beginpunt. Eerst kies je welk apparaat; daar
// staat ook "uit VCC verwijderen".
export function editSteps(kind) {
  return ["kiezen", "ruimte", ...(kind === "stage" || kind === "electric_setpoint" ? ["vermogen"] : []), "temperatuur", "regeling", "controle"];
}

// De kamersensoren na het wijzigen: een sensor die blijft, houdt zijn eigen instellingen
// (meetellen, gewicht, correctie); een nieuwe begint met de standaard.
export function keptSensors(chosen, existing) {
  const old = new Map((existing || []).map((s) => [s.entity_id, s]));
  return (chosen || []).map((id) => (old.has(id) ? { ...old.get(id) } : { entity_id: id }));
}

// Past een climate-entiteit bij een soort? Een kachel met standen moet standen hebben
// (fan_modes: daarmee schakelt VCC hem). Een CV-thermostaat of kraan moet een doeltemperatuur
// kunnen krijgen en heeft geen standen: een apparaat met standen is een elektrische kachel,
// nooit een thermostaat (de eigenaar, 2026-12-23: zo'n combinatie mag niet kunnen). Zonder
// state (onbereikbaar) is niets na te gaan, dus past het niet.
// De soorten waar een apparaat wel bij past (voor "toevoegen als ..." bij een apparaat dat
// niet bij de gekozen soort past).
export function fittingKinds(st) {
  return KINDS.filter((k) => deviceFits(k, st));
}

export function deviceFits(kind, st) {
  if (!st || st.state === "unavailable" || st.state === "unknown") return false;
  const a = st.attributes || {};
  const hasFan = Array.isArray(a.fan_modes) && a.fan_modes.length > 0;
  const hasTarget = (Number(a.supported_features || 0) & 1) === 1 || a.temperature !== undefined;
  return kind === "stage" ? hasFan : !hasFan && hasTarget;  // elektrische thermostaat: zoals een thermostaat
}

// Climate-entiteiten die nog niet door VCC geregeld worden. Alleen wat past is te kiezen
// (suggested); others telt wat er niet bij past, alleen om te kunnen zeggen waarom iets
// ontbreekt. Nooit VCC's eigen virtuele climate-entiteiten of SAT.
export function candidateEntities(kind, states, entities, usedSources) {
  const used = new Set(usedSources || []);
  const label = (id) => (states[id]?.attributes?.friendly_name || id).toLowerCase();
  const list = Object.keys(states || {}).filter((id) => id.startsWith("climate.")
    && !NOT_A_DEVICE.includes(entities?.[id]?.platform) && !used.has(id)
    && !gatewayLeftOut(kind, id, entities, states));
  const fits = (id) => deviceFits(kind, states[id]);
  return {
    suggested: list.filter(fits).sort((a, b) => label(a).localeCompare(label(b))),
    others: list.filter((id) => !fits(id)).sort((a, b) => label(a).localeCompare(label(b))),
  };
}

// De HA-ruimte van een entiteit: die van de entiteit zelf, anders die van zijn apparaat.
export function areaOf(id, entities, devices) {
  return entities?.[id]?.area_id || devices?.[entities?.[id]?.device_id]?.area_id || null;
}

// Temperatuursensoren voor de kamer: die in dezelfde HA-ruimte, en onder "toon meer" alleen
// sensoren zonder ruimte. Een sensor die in HA in een andere ruimte hangt, meet die andere
// ruimte en is nooit te kiezen. Geen sensoren van VCC of SAT, geen doel- of
// setpointtemperaturen, en geen die al bij een ander VCC-apparaat horen (dat weigert de
// backend ook).
export function roomSensorChoices(areaId, states, entities, devices, usedSensors) {
  const used = new Set(usedSensors || []);
  const area = (id) => areaOf(id, entities, devices);
  const label = (id) => (states[id]?.attributes?.friendly_name || id).toLowerCase();
  // Geen doel- of setpoint-temperaturen (die zeggen niets over hoe warm het is) en niets van
  // een regelaar zelf (VCC, SAT).
  // Ook geen buiten-, aanvoer- of retourtemperatuur: dezelfde regels (integratie-sleutel en
  // naamdeel) waarmee de sensor-koppeling die sensoren juist bovenaan zet (vcc-sensors.js),
  // en niets van de ketel-integratie zelf.
  const notRoomFields = ["outdoor_sensor", "supply_temp_sensor", "return_temp_sensor"].map((f) => SENSOR_FIELDS[f]);
  const notARoom = (id) => {
    const reg = entities?.[id] || {};
    const text = `${id} ${states[id]?.attributes?.friendly_name || ""}`.toLowerCase();
    if (/target|setpoint/.test(`${id} ${reg.translation_key || ""}`) || reg.platform === "opentherm_gw") return true;
    return notRoomFields.some((r) => (r.keys || []).includes(reg.translation_key) || (r.words || []).some((w) => text.includes(w)));
  };
  const list = Object.keys(states || {}).filter((id) => id.startsWith("sensor.")
    && states[id]?.attributes?.device_class === "temperature"
    && !NOT_A_DEVICE.includes(entities?.[id]?.platform) && !notARoom(id) && !used.has(id));
  const byName = (a, b) => label(a).localeCompare(label(b));
  return {
    inRoom: areaId ? list.filter((id) => area(id) === areaId).sort(byName) : [],
    others: list.filter((id) => !area(id)).sort(byName),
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

// De instellingen van een ruimte (room_settings.py): de ruimte bewaart ze één keer, niet elk
// apparaat. Een backup draagt ze als eigen blok "room" (sinds 0.10).
export const ROOM_KEYS = ["intervention", "house_priority", "room_max_power_watts", "strategy", "keep_learning", "room_sensors"];

// Het ruimteblok van een backup: zijn "room", of - een oudere backup - dezelfde waarden uit
// "settings" en "options". Alleen de sleutels die erin staan.
export function roomOf(backup) {
  if (backup?.room && typeof backup.room === "object") return { ...backup.room };
  const settings = backup?.settings || {};
  const out = {};
  for (const key of ROOM_KEYS) if (key in settings) out[key] = settings[key];
  if (backup?.options && "room_sensors" in backup.options) out.room_sensors = backup.options.room_sensors;
  return out;
}

// Het backupobject dat de wizard aan panel/import_settings geeft: het sjabloon met de keuzes
// uit de wizard erin. De ruimte-instellingen gaan in het blok "room" (bovenop roomSettings:
// wat de ruimte nu al heeft, als er al apparaten staan). Zonder vinkje gaat de geleerde data
// er niet in mee, en het huis wordt nooit overschreven (dat is geen eigenschap van één apparaat).
export function buildBackup(template, choice, roomSettings = null) {
  const base = JSON.parse(JSON.stringify(template || {}));
  delete base.area_name;
  delete base.backend_kind;
  base.house = null;
  base.heater_entity = choice.source;
  if (choice.name) base.name = choice.name;
  const room = { ...roomOf(base), ...(roomSettings || {}) };
  base.settings = { ...(base.settings || {}) };
  for (const key of ROOM_KEYS) delete base.settings[key];
  base.options = { ...(base.options || {}) };
  delete base.options.room_sensors;
  room.room_sensors = choice.sensorList || (choice.sensors || []).map((entity_id) => ({ entity_id }));
  if (typeof choice.floorHeating === "boolean") base.floor_heating = choice.floorHeating; // not what the template had
  const set = (key) => choice[key] !== undefined && choice[key] !== null && choice[key] !== "";
  for (const key of ["strategy", "intervention", "room_max_power_watts", "house_priority"]) if (set(key)) room[key] = choice[key];
  for (const key of ["target", "power_high_watts", "power_low", "power_medium", "room_priority"]) if (set(key)) base.settings[key] = choice[key];
  base.room = room;
  for (const [key, standard] of [["power_low", 40], ["power_medium", 60]]) if (choice[key] === "") base.settings[key] = standard;
  if (choice.isNew) {
    base.settings.fan = "auto"; // a manual stage is temporary: never part of a new device
    delete base.settings.fan_expires;
    // A copy of another device: VCC controls it, so the chosen target and On count.
    if (template?.heater_entity !== choice.source) base.settings.power_control_enabled = true;
  }
  if (!choice.keepLearned) delete base.settings.learned_power;
  if (choice.isNew || choice.moved || set("target")) {
    delete base.settings.deviating;
    delete base.settings.room_target;
  }
  // Keuze 1 (de eigenaar 2026-12-26): een nieuw apparaat start aan (auto) als de wizard dat vraagt; zonder
  // keuze (bv. een wijziging) blijft de modus van het sjabloon. Het is een echte keuze, geen stille default.
  if (typeof choice.startOn === "boolean") base.settings.mode = choice.startOn ? "auto" : "off";
  if (!choice.keepLearned) delete base.learned;
  return base;
}

// Het soort van een sjabloon: "stage" of "cv" (thermostaat en kraan delen dezelfde instellingen),
// of null als het niet na te gaan is. Een systeembackup en een kopie weten hun backend_kind;
// een losse backup niet, dan kijken we naar zijn apparaat als dat in HA bestaat.
export function templateClass(template, states, knownKind = null) {
  const kind = knownKind || template?.backend_kind;
  if (kind) return kind === "stage" ? "stage" : "cv";
  const st = states?.[template?.heater_entity];
  if (!st) return null;
  return deviceFits("stage", st) ? "stage" : "cv";
}

// De som van de elektrische kachels in de ruimte, met de nieuwe (of gewijzigde) erbij
// (bouwplan V12, de eigenaar 2026-12-23): komt die boven het maximum van de ruimte, dan een
// melding, geen blokkade - als ze tegelijk willen, verdeelt de Ruimteprioriteit het vermogen.
// others: [{ name, watts }] van de andere kachels in die ruimte. Geeft null of
// { total, room, others } (alleen de kachels met een ingesteld vermogen).
export function roomPowerNotice(w, others) {
  const high = Number(w.power_high_watts);
  const room = Number(w.room_max_power_watts);
  if (!(high > 0) || !(room > 0)) return null;
  const counted = (others || []).filter((o) => Number(o.watts) > 0);
  if (!counted.length) return null;
  const total = high + counted.reduce((sum, o) => sum + Number(o.watts), 0);
  return total > room ? { total, room, others: counted } : null;
}

const inRange = (v, min, max, whole = false) => v !== "" && v !== null && v !== undefined
  && Number.isFinite(Number(v)) && Number(v) >= min && Number(v) <= max && (!whole || Number.isInteger(Number(v)));

// Wat de wizard bij een stap NIET laat doorgaan: [tekst, ...waarden] (tekst met {} voor de
// waarden, voor de vertaling), of null. Alleen echte onmogelijkheden of gevaar, geen smaak.
// ctx: { states, entities, devices, areaIdChosen (bestaande area_id of null), areaNames
// (alle bestaande namen), houseMax, templateClass }.
export function wizardProblem(step, w, ctx) {
  const { states = {}, entities = {}, devices = {} } = ctx;
  const name = (id) => states[id]?.attributes?.friendly_name || id;
  if (w.kind === "radiator") {
    if (step === "apparaat") {
      if (!String(w.zoneName || "").trim()) return ["Geef de naam van de radiator."];
      return null;
    }
    if (step === "ruimte") {
      if (w.areaId === "__new__" && !String(w.newArea || "").trim()) return ["Geef de naam van de nieuwe ruimte."];
      if (!w.areaId) return ["Kies de ruimte waar deze radiator hangt."];
      const dup = (ctx.noValveByRoom?.[w.areaId] || []).find((n) => n.toLowerCase() === String(w.zoneName || "").trim().toLowerCase());
      if (dup) return ["{} staat al in deze ruimte.", dup];
    }
  }
  if (step === "kiezen") {
    if (!w.entryId) return ["Kies eerst een apparaat."];
    if (!w.template) return ["De huidige instellingen van dit apparaat zijn niet te laden."];
  }
  if (step === "apparaat") {
    if (!w.sources.length) return ["Kies eerst een apparaat."];
    const bad = w.sources.find((id) => !deviceFits(w.kind, states[id]));
    if (bad) return ["{} past niet bij deze soort apparaat.", name(bad)];
    if (w.kind === "cv_zone") {
      const areas = new Set(w.sources.map((id) => areaOf(id, entities, devices)).filter(Boolean));
      if (areas.size > 1) return ["De gekozen kranen hangen in verschillende ruimtes; een zone is één ruimte."];
    }
  }
  if (step === "ruimte") {
    if (!w.areaId || (w.areaId === "__new__" && !String(w.newArea || "").trim())) return ["Kies of maak een ruimte."];
    if (w.areaId === "__new__" && (ctx.areaNames || []).some((n) => n.toLowerCase() === w.newArea.trim().toLowerCase())) {
      return ["Die ruimte bestaat al; kies hem in de lijst."];
    }
    for (const id of w.sources) {
      const area = areaOf(id, entities, devices);
      if (area && area !== (w.areaId === "__new__" ? null : w.areaId)) {
        return ["{} hangt in Home Assistant in een andere ruimte. Kies die ruimte, of verplaats het apparaat eerst in Home Assistant.", name(id)];
      }
    }
  }
  if (step === "beginpunt") {
    if (w.start === "copy" && !w.copyEntry) return ["Kies het apparaat om van te kopiëren."];
    if (w.start === "file" && !w.fileTemplates?.length) return ["Kies een backupbestand."];
    const own = w.kind === "stage" ? "stage" : "cv";
    if (w.start !== "default" && ctx.templateClass && ctx.templateClass !== own) {
      return ["Dit sjabloon is van een ander soort apparaat; kies er een van hetzelfde soort."];
    }
  }
  if (step === "vermogen" && w.kind === "electric_setpoint") {
    // Elektrische thermostaat: alleen het Watt telt (geen standen, geen ruimtemaximum, geen Laag/Midden).
    if (!inRange(w.power_high_watts, 50, 5000)) return ["Vul het vermogen als hij aan staat in (50 tot 5000 W)."];
    if (!(Number(ctx.houseMax) > 0 || Number(w.house_max) > 0)) return ["Vul het huismaximum in."];
    return null;
  }
  if (step === "vermogen") {
    const high = Number(w.power_high_watts);
    const room = Number(w.room_max_power_watts);
    const fuse = Number(ctx.houseMax) > 0 ? Number(ctx.houseMax) : Number(w.house_max);
    const reserve = Number(Number(ctx.houseMax) > 0 ? ctx.houseReserve : w.house_reserve) || 0;
    const house = fuse - reserve;
    if (!inRange(w.power_high_watts, 50, 5000)) return ["Vul het vermogen op Hoog in (50 tot 5000 W)."];
    if (!inRange(w.room_max_power_watts, 100, 10000)) return ["Vul het maximum van de ruimte (groep) in (100 tot 10000 W)."];
    if (!(fuse > 0)) return ["Vul het huismaximum in."];
    if (!(house > 0)) return ["De reserve moet lager zijn dan het huismaximum."];
    if (room > house) return ["Het maximum van de ruimte kan niet hoger zijn dan het huismaximum."];
    if (high > house) return ["Het vermogen op Hoog is hoger dan het huismaximum."];
    if (high > room) return ["Het vermogen op Hoog is hoger dan het maximum van de ruimte."];
    if (w.power_low !== "" && !inRange(w.power_low, 5, 95, true)) return ["Laag moet tussen 5 en 95% liggen."];
    if (w.power_medium !== "" && !inRange(w.power_medium, 10, 99, true)) return ["Midden moet tussen 10 en 99% liggen."];
    const low = w.power_low === "" ? 40 : Number(w.power_low);
    const mid = w.power_medium === "" ? 60 : Number(w.power_medium);
    if (low >= mid) return ["Laag moet kleiner zijn dan Midden."];
  }
  if (step === "regeling" && ctx.targetRange && Number(w.target) !== Number(ctx.targetKept)) {
    const [low, high] = ctx.targetRange;
    if (!inRange(w.target, low, high)) return ["Het doel moet tussen {} en {} °C liggen.", low, high];
  }
  if (step === "temperatuur") {
    const area = w.areaId === "__new__" ? null : w.areaId;
    const bad = (w.sensors || []).find((id) => states[id]?.attributes?.device_class !== "temperature"
      || (areaOf(id, entities, devices) && areaOf(id, entities, devices) !== area));
    if (bad) return ["{} meet niet deze ruimte.", name(bad)];
  }
  if (step === "regeling") {
    if (!inRange(w.target, 5, 30)) return ["De doeltemperatuur moet tussen 5 en 30 °C liggen."];
    if (!inRange(w.intervention, 0, 100)) return ["De ingrijpfactor moet tussen 0 en 100% liggen."];
    if (!inRange(w.house_priority ?? 0, 0, 9, true) || !inRange(w.room_priority ?? 0, 0, 9, true)) return ["Een prioriteit is een heel getal van 0 tot 9."];
  }
  return null;
}
