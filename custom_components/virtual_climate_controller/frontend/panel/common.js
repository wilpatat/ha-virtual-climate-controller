// Stap 6 (opsplitsing): gedeelde helpers, constanten en vertalingen van het dev-paneel.
import { buildRiserSegments } from "../vcc-pipes.js";
import { rankEntities, fitsField, SENSOR_FIELDS } from "../vcc-sensors.js";
import { KINDS, wizardSteps, editSteps, keptSensors, candidateEntities, roomSensorChoices, templatesFromFile, canKeepLearned, buildBackup, roomOf, wizardProblem, templateClass, fittingKinds, roomPowerNotice } from "../vcc-wizard.js";
import { colorVars, colorVar, roomStatus, ringSvg, heatColor } from "../vcc-colors.js";
import { roomLayers, deviceLayers, firstDecision, interventionRelevant, noValveRadiators, deviceInfluence, lossDotRadius, fewPeriods } from "../vcc-regelpad.js";
import { encodeAddress, decodeAddress } from "../vcc-address.js";
import { electricSummary, meterFraction } from "../vcc-electric.js";
import { houseChartSources, sourceIds, houseChartSeries, gasIsMeter, numericPoints, houseHeatKinds, cvRooms, boilerSummary } from "../vcc-house-charts.js";

// Tijdelijk dev-paneel voor het UI-herontwerp (fase 4e). Groeit fase voor fase naar de
// echte schermindeling; bewijst elke fase dat de sidebar-entry werkt met dezelfde data als
// het bestaande paneel (vcc-panel.js). Geen framework, geen bundler - verdwijnt weer zodra
// de cutover naar het nieuwe ontwerp klaar is.

export const DOMAIN = "virtual_climate_controller";
// The version this panel file belongs to; equal to manifest.json's (tests/test_panel_version.py
// checks that). After an update the files are new straight away but the backend only after a
// restart, and a page left open keeps the old panel until it is reloaded: when the two differ
// the panel says so instead of failing on calls the other side does not know.

// Taal: volgt de taal van de Home Assistant-gebruiker, net als vcc-panel.js. Nederlands is
// de brontekst in dit bestand zelf; EN (onderaan) houdt de Engelse vertaling per Nederlandse
// zin. Letterlijke port van vcc-panel.js's LANG/t/T.
export let LANG = "nl";
export let LOC = "nl";
export const t = (s) => (LANG === "nl" ? s : (EN[s] ?? s));
// Tagged template: T`Kamer ${x}` zoekt "Kamer {}" op en vult de waarden op volgorde in ({0}, {1} om te verwisselen).
export const T = (strings, ...vals) => {
  const key = strings.join("{}");
  const tpl = LANG === "nl" ? key : (EN[key] ?? key);
  let i = 0;
  return tpl.replace(/\{(\d*)\}/g, (_, n) => String(n === "" ? vals[i++] ?? "" : vals[Number(n)] ?? ""));
};

// Bedieningsblok: letterlijke tekst-port van vcc-panel.js's eigen MODE_NAMES/MODE_WHO/MODE_HELP
// en MANUAL_POWERS - dezelfde namen en uitleg, niet een eigen, afwijkende formulering.
// Waarom SAT niet stookt (attribuut heating_blocked_by van de SAT-thermostaat), in woorden.
export const SAT_BLOCK = { hvac_off: "SAT staat uit", inputs_missing: "er ontbreekt een meting", window: "raam open",
  hot_water: "warm water gaat voor", valves_closed: "alle kranen dicht" };
export const MODE_NAMES = { learning: "Lerende regeling", band: "Bandregeling", eco: "Eco van de kachel", passthrough: "1-op-1 doorgeven" };
// V26: op de apparaatkaart alleen wie regelt; Lerend/Band is de werkwijze van de ruimte.
export const DEVICE_MODE_NAMES = { vcc: "VCC regelt", eco: "Eco van de kachel", passthrough: "1-op-1 doorgeven" };
export const MODE_WHO = {
  learning: "VCC kiest, en leert van je kamer", band: "VCC kiest met vaste drempels",
  eco: "de kachel kiest zelf (Eco)", passthrough: "de kachel kiest zelf; VCC geeft alleen het doel door",
};
export const MODE_HELP = {
  learning: "VCC mengt de bandregeling met wat het over je kamer geleerd heeft, volgens de ingrijpfactor. Bij 0% werkt het precies als de bandregeling.",
  band: "VCC kiest Laag, Midden of Hoog uit het verschil tussen doel en kamer, en zet de kachel uit op het doel. Er wordt niets geleerd dat meestuurt.",
  eco: "VCC zet de kachel in zijn eigen Eco-stand en laat de stand aan de kachel. VCC zet hem alleen uit als de thermostaat uit staat of het te warm wordt.",
  passthrough: "VCC stuurt Uit/Aan en het doel 1-op-1 door; de kachel regelt zelf (en kan naar zijn eigen Auto gaan).",
};
export const MANUAL_POWERS = ["auto", "off", "low", "medium", "high"];
// Een elektrische verwarming: een kachel met standen of een elektrische (vloer)thermostaat.
// Waar VCC het huis onder houdt: het huismaximum (de aansluiting) min de reserve. 0 = geen maximum.
export const houseLimit = (house) => {
  const max = Number(house?.max_power_watts) || 0;
  return max > 0 ? Math.max(0, max - (Number(house?.reserve_watts) || 0)) : 0;
};

export const isElectric = (d) => d.backend_kind === "stage" || d.backend_kind === "electric_setpoint";
// Vermogen nu van een elektrische kachel: Vermogen op Hoog x de stand (geschat). 0 zonder ingesteld vermogen.
export const heaterWatts = (d) => {
  const high = Number(d.power_high_watts) || 0;
  // Een elektrische thermostaat kent alleen aan (zijn volle vermogen) en uit.
  const stand = d.backend_kind === "electric_setpoint" ? (d.heating_on ? "on" : "off") : d.actual_power;
  const pct = stand === "high" || stand === "on" ? 100 : stand === "medium" ? Number(d.power_medium) : stand === "low" ? Number(d.power_low) : 0;
  return high && Number.isFinite(pct) ? (high * pct) / 100 : 0;
};

// Wat apparaten nu leveren, in energie: W voor elektrisch, m³/uur gas voor CV (allebei geschat). null als
// het van een van ze niet bekend is; het paneel toont dan het percentage.
export const nowText = (devices) => {
  const electric = devices.filter(isElectric);
  const cv = devices.filter((d) => !isElectric(d));
  if (!devices.length || electric.some((d) => !(Number(d.power_high_watts) > 0)) || cv.some((d) => d.gas_rate_m3h == null)) return null;
  const parts = [];
  if (cv.length) parts.push(`${fmt(cv.reduce((s, d) => s + Number(d.gas_rate_m3h), 0), 2)} m³/${t("uur")}`);
  if (electric.length) parts.push(fmt(electric.reduce((s, d) => s + heaterWatts(d), 0), 0, " W"));
  return parts.join(" · ");
};

export const MANUAL_POWER_LABEL = { auto: "Automatisch", off: "Uit", low: "Laag", medium: "Midden", high: "Hoog" };

// V31, variant A (24-12): de legenda onder de Optimalisatie-grafiek, in de plaats van de
// losse uitleg eronder. Elk symbool is een klein SVG dat dezelfde stijl herhaalt als de grafiek.
export function lossSwatch(kind) {
  const shapes = {
    dot: '<circle cx="9" cy="6" r="4" fill="var(--vcc-delivered)" fill-opacity=".85"/>',
    line: '<line x1="0" x2="18" y1="6" y2="6" stroke="var(--primary-text-color, #fff)" stroke-width="1.6"/>',
    dash: '<line x1="0" x2="18" y1="6" y2="6" stroke="var(--secondary-text-color, #999)" stroke-width="1.2" stroke-dasharray="2 4"/>',
    amber: '<line x1="0" x2="18" y1="6" y2="6" stroke="rgba(230,160,90,.9)" stroke-dasharray="4 4"/>',
    bar: '<rect x="0" y="2" width="18" height="8" rx="2" fill="var(--vcc-delivered)" fill-opacity=".6"/>',
    now: '<circle cx="9" cy="6" r="4" fill="var(--vcc-room)"/>',
    stage: '<rect x="0" y="2" width="5" height="8" rx="1" fill="var(--vcc-low)"/><rect x="6.5" y="2" width="5" height="8" rx="1" fill="var(--vcc-medium)"/><rect x="13" y="2" width="5" height="8" rx="1" fill="var(--vcc-high)"/>',
  };
  return `<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true" style="flex:none">${shapes[kind]}</svg>`;
}
// Het verliesgetal waar VCC bij deze buitentemperatuur mee rekent, uit de geleerde banden
// [{b, w, q}]. Gelijk aan Learner.base_power (core/learn.py): de eigen band van 2 °C; heeft die
// minder dan een halve periode, dan alle banden samen. Startgetal 4 telt als halve periode mee.
export function lossFactorUsed(bands, outdoor) {
  const band = Math.floor(outdoor / 2) * 2;
  let used = bands.filter((x) => x.b === band && x.w >= 0.5);
  if (!used.length) used = bands;
  const w = used.reduce((a, x) => a + x.w, 0), wq = used.reduce((a, x) => a + x.w * x.q, 0);
  return (wq + 0.5 * 4) / (w + 0.5);
}

export function lossLegend() {
  const items = [
    ["dot", t("stip = een buitentemperatuurband; groter = meer periodes")],
    ["line", t("volle lijn = waar VCC mee rekent, een stap per band")],
    ["dash", t("stippellijn = startaanname")],
    ["bar", t("balk onder de grafiek = periodes per band (donker = meer)")],
    ["now", t("nu = de buitentemperatuur nu")],
  ];
  return `<ul class="loss-legend" style="list-style:none;margin:6px 0 0;padding:0;display:grid;gap:4px 14px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));font-size:12px;color:var(--secondary-text-color, #999)">${items.map(([k, label]) => `<li style="display:flex;align-items:center;gap:6px">${lossSwatch(k)}<span>${esc(label)}</span></li>`).join("")}</ul>`;
}

// Instellingen: letterlijke port van vcc-panel.js's SPEC_NAMES/SPEC_DESC_NL (de Nederlandse
// namen/uitleg voor number.SPECS, die zelf alleen Engels teruggeeft), aangevuld met de drie
// velden waar het oude paneel zelf nog geen Nederlandse tekst voor heeft (room_priority/
// house_priority/anticipation_max) - dezelfde bewoording als Stap D al gebruikte.
export const NAME_NL = {
  power_low: "Vermogen Laag", power_medium: "Vermogen Midden",
  intervention: "Ingrijpfactor", kp: "Bijstuurkracht", ki: "Trage correctie", lead_low: "Te warm gemeten op Laag",
  lead_medium: "Te warm gemeten op Midden", lead_high: "Te warm gemeten op Hoog", lag_minutes: "Naijltijd",
  lead_cap: "Maximaal te warm gemeten", lead_fade_after: "Vangnet: te warm gemeten afbouwen na",
  medium: "Drempel Midden", high: "Drempel Hoog", hysteresis: "Opnieuw aan vanaf", delay: "Stabiliteitsvertraging",
  max_overshoot: "Maximale overshoot", heater_limit: "Harde grens kachelmeting", manual_expiry: "Handmatige stand en handbediening duren",
  feedback_delay: "Wachttijd terugmelding", room_priority: "Ruimteprioriteit", house_priority: "Huisprioriteit",
  anticipation_max: "Maximale boost op het doel",
  power_high_watts: "Vermogen op Hoog (W)", room_max_power_watts: "Ruimte-maximum vermogen (W)",
};
export const DESC_NL = {
  medium: "Tekort waarbij Midden in aanmerking komt. Hysterese en stabiliteitsvertraging gelden ook.",
  high: "Tekort waarbij Hoog in aanmerking komt. Moet groter zijn dan de drempel voor Midden.",
  hysteresis: "Dode zone om snel heen en weer schakelen rond een drempel te voorkomen.",
  delay: "Zo lang moet een nieuwe vraag gelijk blijven voor een gewone standwissel. Uit gaat meteen.",
  max_overshoot: "Extra uitschakelgrens boven het doel, in software. Geen vervanging van de beveiliging van de kachel.",
  feedback_delay: "Wachttijd om wijzigingen aan de kachel te bundelen en de terugmelding te controleren. Vertraagt een veiligheids-uit niet.",
  intervention: "Hoeveel het lerend advies meetelt, 0 tot 100 %. Bij 0 % kijkt VCC alleen mee en leert; de bandregeling schakelt.",
  heater_limit: "Harde grens op de eigen meting van de kachel (die loopt voor op de kamer). Op of boven deze waarde gaat de kachel uit, in elke regeling behalve 1-op-1 doorgeven.",
  kp: "Lerende regeling: extra procent vermogen per °C dat de kamer onder het doel zit.",
  ki: "Lerende regeling: hoe snel de trage correctie opbouwt, in procent per °C per uur (begrensd op ±20 %).",
  lead_low: "Hoeveel de eigen meting van de kachel voorloopt op de kamer na een tijdje op Laag. Startwaarde: met een kamersensor leert VCC dit zelf.",
  lead_medium: "Hoeveel de eigen meting van de kachel voorloopt op de kamer na een tijdje op Midden. Startwaarde: met een kamersensor leert VCC dit zelf.",
  lead_high: "Hoeveel de eigen meting van de kachel voorloopt op de kamer na een tijdje op Hoog. Startwaarde: met een kamersensor leert VCC dit zelf.",
  power_low: "Vermogen van Laag als procent van Hoog (Alutherm 2000: 800 van 2000 W = 40 %). Gebruikt door de lerende regeling en de blokplanner. Een andere waarde verandert wat het geleerde verliesgetal betekent: wis de leerdata na een grote wijziging.",
  power_medium: "Vermogen van Midden als procent van Hoog (Alutherm 2000: 1200 van 2000 W = 60 %). Moet boven Laag liggen.",
  lag_minutes: "Hoe snel het te warm meten opbouwt of wegzakt na een standwissel (tijdconstante).",
  lead_cap: "Zoveel graden trekt VCC hooguit af van de kachelmeting, wat er ook geleerd of ingesteld is. Een kleine correctie is veilig; meet de kachel veel meer te warm, plaats dan een tweede sensor.",
  lead_fade_after: "Vangnet: zit de kachelmeting al op het doel maar de schatting niet, en stookt de kachel al zo lang achter elkaar, dan bouwt VCC de correctie in 30 minuten af naar 0. Na 30 minuten uit geldt de gewone correctie weer. 0 zet het vangnet uit.",
  manual_expiry: "Zo lang duren een handmatige stand en handbediening op de kachel voordat VCC weer regelt (standaard 120 minuten, net als een handmatige wijziging in Smart Heating Control). 0 houdt een handmatige stand vast tot je hem wijzigt; handbediening duurt dan 120 minuten.",
  room_priority: "Geldt voor de hele ruimte: bij een tekort krijgt het apparaat met de hoogste prioriteit in deze ruimte voorrang.",
  house_priority: "Huisbrede prioriteit: de volgorde waarin elektrische kachels terugschakelen als de huisaansluiting vol raakt. Een lager nummer houdt zijn vermogen het langst.",
  anticipation_max: "Hoeveel het doel hooguit vooruit mag lopen om een koude start eerder te verwarmen.",
  power_high_watts: "Het eigen vermogen van deze kachel op Hoog, in Watt. Laag en Midden (bij Vermogen hierboven) worden hier automatisch uit teruggerekend. 0 laat het open: dan geldt geen huis- of ruimtegrens voor deze kachel.",
  room_max_power_watts: "Maximaal gecombineerd vermogen, in Watt, dat de groep/zekering van deze ruimte mag trekken. 0 betekent geen grens.",
};

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Eén vaste stijl voor een melding (ontwerpregel 9): een oranje kader, een korte kop, per punt een
// regel wat er gebeurt, en een regel waar je het instelt. De regels en de laatste regel zijn al
// vertaald (en voor T`` al ge-escaped); de kop wordt hier ge-escaped.
// kind: "limit" (oranje, een grens of een ontbrekend maximum) of "fault" (rood, een echte fout).
export const noticeBox = (heading, lines, where, kind = "limit") =>
  `<div class="warnbox state-${kind}" role="status"><p><b>${esc(heading)}</b></p>${lines.map((l) => `<p>${l}</p>`).join("")}${where ? `<p>${where}</p>` : ""}</div>`;
// Laatste keuze onthouden (2026-12-22, besluit van de eigenaar: per browser, via
// localStorage): welke ruimte of Huis open stond, en welke panelen in de knoppenrij -
// één keuze voor alle ruimtes en een aparte voor Huis. Ontbreekt/faalt de opslag
// (privévenster, geblokkeerd), dan gewoon de standaard: Huis, niets open.
export const PREFS_KEY = "vcc-panel.prefs.v1";
export const loadPrefs = () => {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch (e) { return {}; }
};
export const num = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
export const dec = (v, digits) =>
  Number(v).toLocaleString(LOC, { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
export const fmt = (v, digits = 0, unit = "") =>
  v === null || v === undefined || Number.isNaN(Number(v)) ? "–" : `${Number(v).toLocaleString(LOC, { minimumFractionDigits: digits, maximumFractionDigits: digits })}${unit}`;

// Stap 6c: wat de ingrijpfactor doet, als korte tabel (core/learn.py's mix): het gevraagde
// vermogen is (1 - f) x band + f x geleerd; onder 50% wint "de band zegt uit" altijd, vanaf
// 50% loopt het geleerde deel door tot net boven het doel. De rij die bij de huidige waarde
// hoort staat gemarkeerd.
export const INTERVENTION_ROWS = [
  [0, "Alleen de bandregeling. VCC kijkt mee en leert."],
  [25, "Driekwart band, een kwart geleerd advies. Zegt de band uit, dan gaat de kachel uit."],
  [50, "Half om half. Zegt de band uit, dan loopt het geleerde deel door tot net boven het doel."],
  [75, "Een kwart band, driekwart geleerd advies; verder als bij 50%."],
  [100, "Alleen het geleerde advies."],
];
export function interventionTable(value) {
  const v = Number(value);
  const near = Number.isFinite(v) ? INTERVENTION_ROWS.reduce((a, b) => (Math.abs(b[0] - v) < Math.abs(a[0] - v) ? b : a))[0] : null;
  return `<table class="sensor-table intervention-table"><tr><th>${t("Ingrijpfactor")}</th><th>${t("Wat VCC doet")}</th></tr>
    ${INTERVENTION_ROWS.map(([pct, text]) => `<tr${pct === near ? ' class="current"' : ""}><td>${pct}%</td><td>${esc(t(text))}</td></tr>`).join("")}</table>`;
}

// Stap 6d: knoppen met icoon en label. Kleine lijn-iconen in currentColor, zodat ze de
// tekstkleur van de knop volgen.
export const BTN_ICONS = {
  add: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 6l4 4"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5"/><path d="M5 4h14"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v6H4V6h6"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  health: '<path d="M3 12h4l2-5 3 9 2-6 1 2h6"/><path d="M12 21s-7-4.4-7-9.2A3.8 3.8 0 0 1 12 9a3.8 3.8 0 0 1 7 2.8C19 16.6 12 21 12 21z"/>',
};
export function btnIcon(name) {
  return `<svg class="btn-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${BTN_ICONS[name]}</svg>`;
}

// Vergelijkingssleutel van een apparaat-stand: alles behalve het tijdstempel "updated".
export function stateSig(st) {
  if (!st) return "null";
  const { updated, ...rest } = st; // eslint-disable-line no-unused-vars
  return JSON.stringify(rest);
}


// Stap G: letterlijke port van vcc-panel.js's chartSeries(data, heater) - zelfde vorm
// (een object met heater.source/heater.climate) zodat deze functie straks ongewijzigd
// meekan naar de volledige zoom/pan-grafiek; alleen de aanroeper hier geeft een device
// (met climate_entity_id i.p.v. climate) in plaats van vcc-panel.js's heater-object door.
export function chartSeries(data, heater) {
  const pts = (id, pick) => (data[id] || [])
    .map((r) => ({ t: (r.lu ?? r.lc) * 1000 || Date.parse(r.last_updated || r.last_changed), v: pick(r) }))
    .filter((p) => p.v !== null && p.v !== undefined && !Number.isNaN(Number(p.v)))
    .map((p) => ({ t: p.t, v: Number(p.v) }));
  const attr = (r) => r.a || r.attributes || {};
  const climate = heater.climate ?? heater.climate_entity_id;
  const eurom = pts(heater.source, (r) => attr(r).current_temperature);
  const target = climate ? pts(climate, (r) => ((r.s ?? r.state) === "off" ? null : attr(r).temperature)) : [];
  const room = climate ? pts(climate, (r) => attr(r).current_temperature) : [];
  const heating = (data[heater.source] || []).map((r) => ({
    t: (r.lu ?? r.lc) * 1000 || Date.parse(r.last_updated || r.last_changed),
    on: (r.s ?? r.state) !== "off" && attr(r).fan_mode && attr(r).fan_mode !== "off",
    fan: attr(r).fan_mode,
  }));
  return { eurom, target, room, heating };
}

export const STAGE_FILL = { low: "var(--vcc-low)", medium: "var(--vcc-medium)", high: "var(--vcc-high)" };

export const STAGE_LEGEND = ["low", "medium", "high"].map((k) => ({ color: STAGE_FILL[k], label: MANUAL_POWER_LABEL[k] }));
export const STAGE_PCT = { off: 0, low: 40, medium: 60, high: 100 };

// Kleine 16px-lijniconen voor de huisstatus-kaart's segment-labels - puur decoratief, geen
// aparte kleurenset nodig (erft currentColor), dus geen nieuwe stijlafspraak.
export const ICONS_SM = {
  house: `<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 3 2 12h3v8h5v-6h4v6h5v-8h3z"/></svg>`,
  ketel: `<svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M12 2c1.2 2.6-1.6 4-1.9 6.6-.2 1.7 1 2.9 2.4 2.5 1-.3 1.4-1.3 1.1-2.3 1.7 1 2.9 3 2.9 5.2a5 5 0 0 1-10 0c0-4.8 3.6-7.3 5.5-12Z"/></svg>`,
  eurom: `<svg viewBox="0 0 24 24" width="14" height="14"><rect x="7" y="3" width="10" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9 8h6M9 12h6M9 16h6" stroke="currentColor" stroke-width="1.4"/></svg>`,
  outdoor: `<svg viewBox="0 0 24 24" width="14" height="14"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" stroke-width="1.6"/></svg>`,
  wind: `<svg viewBox="0 0 24 24" width="16" height="16"><path d="M3 8h10a2.5 2.5 0 1 0-2.5-2.5M3 12h15a2.5 2.5 0 1 1-2.5 2.5M3 16h7a2.5 2.5 0 1 1-2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  target: `<svg viewBox="0 0 24 24" width="14" height="14"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/></svg>`,
  flame: `<svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M12 2c1.2 2.6-1.6 4-1.9 6.6-.2 1.7 1 2.9 2.4 2.5 1-.3 1.4-1.3 1.1-2.3 1.7 1 2.9 3 2.9 5.2a5 5 0 0 1-10 0c0-4.8 3.6-7.3 5.5-12Z"/></svg>`,
  // Tweede "verwarmt nu"-icoon, naast de vlam, voor een elektrische kachel (stage-backend,
  // bv. Eurom): een vereenvoudigd paneelradiatortje (drie ribben, twee voetjes) met drie
  // golvende warmtelijntjes erboven - zelfde lijndikte/stijl als de vlam, eigen tekening
  // (geen kopie van een referentiebeeld), 2026-12-16 op verzoek van de eigenaar.
  elecHeat: `<svg viewBox="0 0 24 24" width="14" height="14"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" d="M6 20v-8a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v8M5 20h14M8 11V8M12 11V8M16 11V8"/><path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" d="M7 5.5c.7-.8.7-1.7 0-2.5M12 5.5c.7-.8.7-1.7 0-2.5M17 5.5c.7-.8.7-1.7 0-2.5"/></svg>`,
  flameBig: `<svg width="22" height="22" viewBox="0 0 24 24"><path fill="var(--vcc-supply)"
    d="M12 2c1 3-2 4-2 7a3 3 0 0 0 6 0c0-1-.5-2-.5-2 1 .5 2 2 2 4a5.5 5.5 0 0 1-11 0c0-3 2-4 3-6 .5-1 .5-2 .5-3z"/></svg>`,
  network: `<svg viewBox="0 0 24 24" width="14" height="14"><path fill="none" stroke="currentColor" stroke-width="1.6"
    d="M4 6h5v4H4zM15 6h5v4h-5zM9.5 8h5M12 10v4M4 14h5v4H4zM15 14h5v4h-5zM9.5 16h5"/></svg>`,
  gasMeter: `<svg viewBox="0 0 24 24" width="14" height="14"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.6"/>
    <path d="M8 13.5 10.3 9l1.7 3 2-3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  chevron: `<svg viewBox="0 0 24 24" width="14" height="14"><path fill="none" stroke="currentColor" stroke-width="2"
    stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7"/></svg>`,
};
// Instellingen die per kachel verschillen (vermogen, te warm gemeten, ingrijpfactor, grens) -
// de rest (medium/high/hysterese/kp/ki/.../house_priority) geldt voor alle kachels tegelijk.
// Letterlijke kopie van vcc-panel.js's HEATER_KEYS.
// Algemene instellingen die maar voor één soort apparaat gelden (2026-12-23, de eigenaar:
// "alleen waar een elektrische heater is, tenzij huisbreed"): de standen-drempels alleen voor
// elektrische kachels, de setpoint-boost alleen voor CV. Het ruimte-maximum is geen algemene
// instelling: het hoort bij een ruimte en staat daar (alleen bij een elektrische kachel).
export const GENERAL_STAGE_KEYS = ["medium", "high"];
export const GENERAL_CV_KEYS = ["anticipation_max"];
export const NOT_GENERAL_KEYS = ["room_priority", "house_priority", "room_max_power_watts"];
// Ruimte-instellingen: één waarde per ruimte (room_settings.py), getoond in _roomSettingsCard.
export const ROOM_KEYS = ["intervention", "house_priority", "room_max_power_watts"];
export const STAGE_ONLY_KEYS = ["power_low", "power_medium", "power_high_watts", "heater_limit", "lead_low", "lead_medium", "lead_high", "lead_cap", "lead_fade_after", "lag_minutes"];
// Stap 6b: één zin waarom de vermogensgrens een kachel lager houdt (kachelkaart, tab
// Elektrische verwarming, regelpad) - zelfde tekst op elke plek.
// De redenen van de bandadvies en de ingrijpfactor (vcc-regelpad.js) in NL en EN. Een reden die
// niet herkend wordt, staat als ruwe tekst (ontbreekt de vertaling, dan blijft het Engels).
export function bandReasonText(r, labels) {
  const stage = (s) => labels?.[s] ?? s;
  switch (r.code) {
    case "atTarget": return t("op of boven het doel");
    case "restart": return T`tekort ${fmt(r.delta, 2, " °C")}, onder de herstartgrens van ${fmt(r.hysteresis, 2, " °C")}`;
    case "thresholds": return T`tekort ${fmt(r.delta, 2, " °C")}; drempels medium ${fmt(r.medium, 2, " °C")}, high ${fmt(r.high, 2, " °C")}, hysterese ${fmt(r.hysteresis, 2, " °C")}; was ${stage(r.was)}`;
    case "manual": return T`handmatige stand ${stage(r.stage)}`;
    default: return esc(r.text);
  }
}

export function mixReasonText(r) {
  switch (r.code) {
    case "mixed": return t("gemengd: band en geleerd advies samen");
    case "bandOffLearned": return t("band zegt uit; het geleerde deel loopt door tot net boven het doel");
    case "bandOffStays": return t("band zegt uit; uit blijft uit");
    default: return esc(r.text);
  }
}

// Redenen en statusregels van de backend staan in het Engels (core/, controller.py, learning.py). Deze
// functie zet ze om naar de Nederlandse brontekst, zodat t() en T`` de juiste taal geven. Een zin die hier
// niet in staat, blijft ongewijzigd staan.
const BACKEND_MIX_NL = {
  "band says off; learned share continues near target": "band zegt uit; het geleerde deel loopt door tot net boven het doel",
  "band says off; off stays off": "band zegt uit; uit blijft uit",
  "mixed": "gemengd: band en geleerd advies samen",
};
const BACKEND_STATE_NL = {
  "Physical heater state mirrored": "Stand van het apparaat overgenomen",
  "Setpoint reached or virtual fan Off": "Doel bereikt of virtuele ventilator uit",
  "Home Assistant started; physical synchronization enabled": "Home Assistant gestart; synchronisatie met de kachel aan",
  "nothing going on": "Niets aan de hand",
  "Waiting for physical heater": "Wacht tot het apparaat bereikbaar is",
  "Physical heater unavailable": "Kachel niet beschikbaar",
  "Physical heater available: resynchronizing": "Kachel weer beschikbaar: opnieuw synchroniseren",
  "Virtual HVAC off": "Uit: de VCC-thermostaat staat uit",
  "Below restart hysteresis threshold": "Nog niet ver genoeg onder het doel om aan te gaan",
  "Off for the power limit": "Uit: geen vermogen over binnen de vermogensgrens",
  "Off: manual stage is Off": "Uit: handmatige stand staat op Uit",
  "Virtual HVAC off / heating not permitted": "Thermostaat uit: VCC verwarmt niet",
  "Physical heater controls power": "De kachel regelt zelf het vermogen",
  "Passthrough command not sent: physical heater unavailable": "Niet doorgegeven: kachel niet beschikbaar",
  "Overshoot safety in passthrough": "Te warm: beveiliging bij 1-op-1 doorgeven",
  "Setpoint reached": "Doel bereikt",
  "Waiting for temperature": "Wacht op een temperatuur",
  "Waiting for Home Assistant startup": "Wacht tot Home Assistant is gestart",
  "Waiting for physical thermostat": "Wacht op de thermostaat",
  "Waiting for physical heater; OFF required": "Wacht op de kachel; die moet eerst uit",
  "Synchronizing": "Synchroniseren",
  "Idle": "In rust",
  "Command failed": "Commando mislukt",
  "Off confirmed": "Uit bevestigd",
  "OFF requested; awaiting physical confirmation": "Uit gevraagd; wacht op bevestiging van de kachel",
  "Eco passthrough": "Eco: 1-op-1 doorgeven",
  "1:1 passthrough": "1-op-1 doorgeven",
  "Power limit: switched off": "Vermogensgrens: uitgezet",
  "Physical change group expired": "Wijziging aan de kachel verlopen",
  "Physical change rejected: unavailable or disabled": "Wijziging aan de kachel niet overgenomen: niet beschikbaar of uitgezet",
  "Physical changes rejected after verification": "Wijzigingen aan de kachel na controle niet overgenomen",
};
const BACKEND_NOTES_NL = new Set(["Doorleren aan", "Doorleren uit: geleerde waarden bevroren", "Gewijzigd: kamersensoren van de ruimte",
  "Geleerde waarden gewist", "Kalibratie te warm gemeten gewist", "Instellingen en geleerde waarden herladen uit backup"]);
// Instellingen van de ruimte in de geschiedenis: de backend noemt ze in het Engels.
const BACKEND_ROOM_SETTING_NL = { "intervention factor": "Ingrijpfactor", "House priority": "Huisprioriteit",
  "room power limit": "Vermogensgrens van de ruimte", strategy: "Werkwijze", "Keep learning": "Doorleren",
  "room sensors": "Kamersensoren", "radiators without valve": "Radiatoren zonder kraan" };
const BACKEND_STAGE_NL = { auto: "Automatisch", off: "Uit", low: "Laag", medium: "Midden", high: "Hoog" };
const stageWord = (w) => t(BACKEND_STAGE_NL[w] ?? w);
const planText = (plan) => plan.replace(/\b(off|low|medium|high)\b/g, (w) => stageWord(w));
const mixText = (m) => (BACKEND_MIX_NL[m] ? t(BACKEND_MIX_NL[m]) : m);
// "temperature=20.0" uit het logboek in gewone woorden.
function changeText(field, value) {
  if (field === "temperature") return T`instelpunt ${value} °C`;
  if (field === "fan_mode") return T`ventilatorstand ${stageWord(value)}`;
  if (field === "hvac_mode") return value === "off" ? t("kachel uit") : T`werkstand ${modeText(value)}`;
  if (field === "preset_mode") return T`voorkeurstand ${value}`;
  return `${field}=${value}`;
}
const modeText = (mode) => (mode === "off" ? t("uit") : mode === "heat" ? t("verwarmen") : mode === "auto" ? t("Automatisch") : mode);
// De overige logregels, die bij "Laatste beslissing" kunnen staan: [patroon, tekst, wat er in de gaten komt].
// Een gewijzigde instelling (panel_settings.ws_set_value): Engelse naam in de log, hier het woord van het paneel.
const SETTING_NAMES = {
  "Medium threshold": "Grens voor Midden",
  "High threshold": "Grens voor Hoog",
  "Minimum temperature change": "Kleinste temperatuurverschil",
  "Stability delay": "Wachttijd voor een andere stand",
  "Maximum overshoot": "Maximaal te warm",
  "Command feedback delay": "Wachttijd op bevestiging",
  "Manual power and hand control duration": "Duur handmatige stand en handbediening",
  "Intervention factor": "Ingrijpfactor",
  "Maximum heater reading": "Maximale kachelmeting",
  "Learning response to shortfall": "Reactie van het leren op tekort",
  "Learning slow correction": "Langzame bijsturing van het leren",
  "Heater lead on Low": "Te warm gemeten op Laag",
  "Heater lead on Medium": "Te warm gemeten op Midden",
  "Heater lead on High": "Te warm gemeten op Hoog",
  "Heater lead lag": "Traagheid van te warm gemeten",
  "Power on Low": "Vermogen op Laag",
  "Power on Medium": "Vermogen op Midden",
  "Maximum reads too warm": "Maximaal te warm gemeten",
  "Safety net: fade out reads too warm after": "Vangnet: te warm gemeten uitfaseren na",
  "Maximum setpoint boost": "Maximale verhoging van het instelpunt",
  "Room priority": "Prioriteit in de ruimte",
  "House priority": "Huisprioriteit",
  "Power on High": "Vermogen op Hoog",
  "Room power limit": "Ruimtemaximum",
};
const SETTING_LINE = new RegExp(`^(${Object.keys(SETTING_NAMES).join("|")}): (\\S+) → (\\S+)(.*)$`);

const BACKEND_LINES = [
  [/^Geen bruikbare cyclus: er is geen uit-fase voor en na een aan-fase gemeten\.$/, "Geen bruikbare cyclus: er is geen uit-fase voor en na een aan-fase gemeten.", (m) => m.slice(1)],
  [/^Het verschil is (\d+) W: te weinig om betrouwbaar te meten tegen het gewone verbruik\.$/, "Het verschil is {} W: te weinig om betrouwbaar te meten tegen het gewone verbruik.", (m) => m.slice(1)],
  [/^Aantal cycli moet tussen (\d+) en (\d+) liggen\.$/, "Aantal cycli moet tussen {} en {} liggen.", (m) => m.slice(1)],
  [/^Duur van de aan-fase moet tussen (\d+) en (\d+) seconden liggen\.$/, "Duur van de aan-fase moet tussen {} en {} seconden liggen.", (m) => m.slice(1)],
  [/^Duur van de uit-fase moet tussen (\d+) en (\d+) seconden liggen\.$/, "Duur van de uit-fase moet tussen {} en {} seconden liggen.", (m) => m.slice(1)],
  [/^Terugzetten mislukt: (.*)$/, "Terugzetten mislukt: {}", (m) => m.slice(1)],
  [/^De meting is onverwacht gestopt; controleer de kachels\.$/, "De meting is onverwacht gestopt; controleer de kachels.", (m) => m.slice(1)],
  [/^De P1-meter \((.+)\) geeft geen waarde$/, "De P1-meter ({}) geeft geen waarde", (m) => [m[1]]],
  [/^Schakelen duurde langer dan (\d+) s; de meting is gestopt\.$/, "Schakelen duurde langer dan {} s; de meting is gestopt.", (m) => [m[1]]],
  [SETTING_LINE, "{}: {} → {}{}", (m) => [t(SETTING_NAMES[m[1]]), m[2], m[3], m[4]]],
  [/^Room sensor (.+) does not move while the others do; left out$/, "Kamersensor {} beweegt niet terwijl de andere dat wel doen; niet gebruikt", (m) => m.slice(1)],
  [/^Physical change detected: (\w+)=([^\s;]+) \(not a pending command\)$/, "Aan de kachel gewijzigd: {}", (m) => [changeText(m[1], m[2])]],
  [/^Retry of (\w+)=([^\s;]+) failed: (.+)$/, "Opnieuw proberen mislukt: {}", (m) => [`${changeText(m[1], m[2])} (${m[3]})`]],
  [/^Physical change group expired without verification: .*$/, "Wijzigingen aan de kachel niet bevestigd; niet overgenomen", () => []],
  [/^OFF request #\d+: .*$/, "Uit naar de kachel gestuurd", () => []],
  [/^Hand control on the heater \(.*\); VCC follows the device until (.+)$/, "Handbediening op de kachel tot {}", (m) => [m[1]]],
  [/^No temperature from the heater or a room sensor$/, "Uit: geen temperatuur van de kachel of een kamersensor", () => []],
  [/^Recent command side effect ignored (\w+)=([^\s;]+)$/, "Bijwerking van eigen commando ({}), genegeerd", (m) => [changeText(m[1], m[2])]],
  [/^1:1 command failed: (.+)$/, "Doorgeven mislukt: {}", (m) => m.slice(1)],
  [/^1:1 forwarded ([\w.]+): .*$/, "Rechtstreeks doorgegeven ({})", (m) => m.slice(1)],
  [/^1:1 passthrough$/, "Rechtstreeks doorgeven", () => []],
  [/^Calibration of reads too warm reset$/, "Kalibratie van te warm meten gewist", () => []],
  [/^Command failed$/, "Commando mislukt", () => []],
  [/^Command (\w+)=([^\s;]+) superseded by ([^\s;]+)$/, "Commando {} vervangen door {}", (m) => [changeText(m[1], m[2]), changeText(m[1], m[3])]],
  [/^Echo of own command ignored (\w+)=([^\s;]+)$/, "Eigen commando teruggemeld ({}), genegeerd", (m) => [changeText(m[1], m[2])]],
  [/^Echo of own setpoint ignored (temperature)=([^\s;]+)$/, "Eigen commando teruggemeld ({}), genegeerd", (m) => [changeText(m[1], m[2])]],
  [/^Eco passthrough$/, "Eco-stand doorgegeven", () => []],
  [/^(?:Eco|Fan) retry failed: (.+)$/, "Opnieuw proberen mislukt: {}", (m) => m.slice(1)],
  [/^Evaluate delta=.*$/, "Opnieuw beoordeeld", () => []],
  [/^Evaluation deferred: physical change group pending$/, "Beoordeling uitgesteld: wijzigingen aan de kachel komen nog binnen", () => []],
  [/^Fan change grouped with setpoint: treated as firmware side effect$/, "Ventilator veranderde mee met het instelpunt; geen handbediening", () => []],
  [/^Fan off with HVAC off ignored \(side effect\)$/, "Ventilator uit bij kachel uit; genegeerd", () => []],
  [/^HA physical feedback confirmed (\w+)=([^\s;]+) after ([\d.]+)s$/, "Bevestigd na {} s: {}", (m) => [m[3], changeText(m[1], m[2])]],
  [/^HVAC off matches own OFF request; not a manual change$/, "Uit was VCC's eigen opdracht; geen handbediening", () => []],
  [/^Hand control ended \((.+)\); VCC regulates again$/, "Handbediening voorbij; VCC regelt weer", () => []],
  [/^Heater switched on at the device; virtual HVAC -> (\w+)$/, "Op de kachel aangezet; VCC staat nu ook aan", () => []],
  [/^Intermediate (\w+)=([^\s;]+) while awaiting .+$/, "Tussenstand gemeld ({}), wachten op bevestiging", (m) => [changeText(m[1], m[2])]],
  [/^Learned values reset$/, "Geleerde waarden gewist", () => []],
  [/^Learned values unreadable, starting fresh: (.+)$/, "Geleerde waarden niet leesbaar; begint opnieuw", () => []],
  [/^Logging level -> (\w+)$/, "Logniveau: {}", (m) => m.slice(1)],
  [/^Manual power (\w+) expired; back to automatic$/, "Handmatige stand {} verlopen; weer automatisch", (m) => [stageWord(m[1])]],
  [/^Physical OFF confirmed after (\d+) request\(s\)$/, "Uit bevestigd na {} keer vragen", (m) => m.slice(1)],
  [/^Physical Setpoint Override Enabled -> (\w+)$/, "Instelling overnemen van de kachel: {}", (m) => [t(/^(true|on|1)$/i.test(m[1]) ? "aan" : "uit")]],
  [/^Power Control Enabled -> (\w+)$/, "Vermogen regelen: {}", (m) => [t(/^(true|on|1)$/i.test(m[1]) ? "aan" : "uit")]],
  [/^Physical change candidate (\w+)=([^\s;]+); grouping$/, "Mogelijk aan de kachel gewijzigd: {}", (m) => [changeText(m[1], m[2])]],
  [/^Physical fan already reports (\w+); no command$/, "Ventilator staat al op {}", (m) => [stageWord(m[1])]],
  [/^Physical fan confirmed: (\w+)$/, "Ventilatorstand {} bevestigd", (m) => [stageWord(m[1])]],
  [/^Physical fan drift: expected (\w+), reported (\w+)$/, "Ventilator wijkt af: verwacht {}, gemeld {}", (m) => [stageWord(m[1]), stageWord(m[2])]],
  [/^Physical fan override adopted: (\w+)$/, "Stand van de kachel overgenomen: {}", (m) => [stageWord(m[1])]],
  [/^Physical fan reports requested value: (\w+)$/, "Ventilator meldt de gevraagde stand: {}", (m) => [stageWord(m[1])]],
  [/^Physical heater switched off externally; virtual HVAC -> off$/, "Aan de kachel uitgezet; VCC staat nu ook uit", () => []],
  [/^Physical setpoint adopted: ([\d.]+)(?:; preserving .+)?$/, "Instelpunt van de kachel overgenomen: {} °C", (m) => m.slice(1)],
  [/^Physical switch-on candidate \(hvac_mode=\w+\); grouping$/, "Mogelijk aan de kachel aangezet", () => []],
  [/^Physical switch-on rejected: heater is off again$/, "Aanzetten niet overgenomen: de kachel is alweer uit", () => []],
  [/^Physical (\w+)=([^\s;]+) rejected: .+$/, "Wijziging aan de kachel niet overgenomen ({})", (m) => [changeText(m[1], m[2])]],
  [/^Power limit: stepping down to (\w+) at once$/, "Vermogensgrens: meteen terug naar {}", (m) => [stageWord(m[1])]],
  [/^Requested (\w+); delta ([+-]?[\d.]+) C \(await physical feedback\)$/, "{} gevraagd; wacht op de kachel", (m) => [stageWord(m[1])]],
  [/^Room sensor stays at ([\d.]+) C(?: while heating)?; VCC uses the heater reading$/, "Kamersensor blijft op {} °C; VCC gebruikt de meting van de kachel", (m) => m.slice(1)],
  [/^Room setting .+$/, "Ruimte-instelling gewijzigd", () => []],
  [/^Sending physical fan command: (\w+) \(previous=\w+\)$/, "Ventilatorstand {} verstuurd", (m) => [stageWord(m[1])]],
  [/^Sent physical ECO preset request.*$/, "Eco-stand naar de kachel gestuurd", () => []],
  [/^Setting .+ -> .+; reevaluation queued$/, "Instelling gewijzigd; opnieuw beoordelen", () => []],
  [/^Settings settled: recalculating desired power$/, "Instellingen verwerkt; vermogen opnieuw bepaald", () => []],
  [/^Strategy -> (\w+)$/, "Werkwijze gewijzigd", () => []],
  [/^Synchronization failed: (.+)$/, "Gelijkzetten mislukt: {}", (m) => m.slice(1)],
  [/^Virtual HVAC -> (\w+)$/, "Werkstand: {}", (m) => [modeText(m[1])]],
  [/^Virtual climate request: HVAC=(\w+), target=([\d.]+)$/, "Commando: {}, doel {} °C", (m) => [modeText(m[1]), m[2]]],
  [/^Virtual (?:fan|preset) -> (\w+)$/, "Stand gekozen: {}", (m) => [stageWord(m[1])]],
  [/^Waiting for (\w+): delta ([+-]?[\d.]+) C; delay ([\d.]+) s$/, "Wacht {2} s voor {0}", (m) => [stageWord(m[1]), m[2], m[3]]],
  [/^(\w+)=([^\s;]+) (?:with a preset switch|after own preset command) ignored.*$/, "Bijwerking van de voorkeurstand ({}), genegeerd", (m) => [changeText(m[1], m[2])]],
  [/^(.+): VCC waits (\d+) s, then regulates to .+$/, "VCC wacht {1} s en regelt dan verder", (m) => [m[1], m[2]]],
];
function backendLine(s) {
  for (const [pattern, text, fill] of BACKEND_LINES) {
    const m = s.match(pattern);
    if (!m) continue;
    const parts = fill(m);
    let next = 0;
    const out = t(text).replace(/\{(\d*)\}/g, (_w, at) => parts[at === "" ? next++ : Number(at)] ?? "");
    return out.charAt(0).toUpperCase() + out.slice(1);
  }
  return null;
}
export function backendText(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  const rest = "Niet alles is teruggezet: zie de melding in Home Assistant en zet die kachels zelf goed.";
  if (s !== rest && s.endsWith(rest)) return `${backendText(s.slice(0, -rest.length))} ${t(rest)}`;
  if (BACKEND_STATE_NL[s]) return t(BACKEND_STATE_NL[s]);
  if (BACKEND_MIX_NL[s]) return t(BACKEND_MIX_NL[s]);
  let m = s.match(/^Learning control: (\w+) \((\d+) %, plan (.+)\)$/);
  if (m) return T`Lerende regeling: ${stageWord(m[1])} (${m[2]} %, plan ${planText(m[3])})`;
  m = s.match(/^Learning control: (.+), plan (.+)$/);
  if (m) return T`Lerende regeling: ${mixText(m[1])}, plan ${planText(m[2])}`;
  m = s.match(/^Learning control: (off|low|medium|high)$/);
  if (m) return T`Lerende regeling: ${stageWord(m[1])}`;
  m = s.match(/^Requested (\d+) % = mix of band (\d+) % and learned (\d+) % at (\d+) %$/);
  if (m) return T`Gevraagd ${m[1]} % = mix van band ${m[2]} % en geleerd ${m[3]} % bij ${m[4]} %`;
  m = s.match(/^Power limit: (\w+) -> (\w+)$/);
  if (m) return T`Vermogensgrens: ${stageWord(m[1])} -> ${stageWord(m[2])}`;
  m = s.match(/^Heater reading ([\d.]+) at the limit ([\d.]+) C$/);
  if (m) return T`Kachelmeting ${m[1]} °C op de grens van ${m[2]} °C`;
  m = s.match(/^Overshoot safety: room ([\d.]+) >= ([\d.]+) \+ ([\d.]+) C$/);
  if (m) return T`Te warm: kamer ${m[1]} °C, doel ${m[2]} °C plus ${m[3]} °C`;
  m = s.match(/^Stable demand required for (\d+) s$/);
  if (m) return T`Wacht tot de vraag ${m[1]} s gelijk blijft`;
  m = s.match(/^Stable demand; delta ([+-][\d.]+) C$/);
  if (m) return T`Vraag is stabiel; verschil ${m[1]} °C`;
  m = s.match(/^Command sent (\w+)=([\w.]+)(?:; attempt (\d+))?$/);
  if (m) return m[3] ? T`Commando verstuurd: ${changeText(m[1], m[2])}; poging ${m[3]}` : T`Commando verstuurd: ${changeText(m[1], m[2])}`;
  m = s.match(/^Echo of own (\w+)=([\w.]+) ignored$/);
  if (m) return T`Eigen commando teruggemeld (${changeText(m[1], m[2])}), genegeerd`;
  m = s.match(/^Heating requested: (\w+)$/);
  if (m) return T`Verwarmen gevraagd: ${stageWord(m[1])}`;
  m = s.match(/^Manual stage (\w+)$/);
  if (m) return T`Handmatige stand: ${stageWord(m[1])}`;
  m = s.match(/^Held at (\w+) for the power limit$/);
  if (m) return T`Lager gehouden voor de vermogensgrens: ${stageWord(m[1])}`;
  m = s.match(/^Electric heating on, setpoint ([\d.]+)$/);
  if (m) return T`Elektrische verwarming aan, instelpunt ${m[1]} °C`;
  m = s.match(/^Setpoint ([\d.]+) \((zone, )?target ([\d.]+) \+ ([\d.]+) anticipation\)$/);
  if (m) return T`Instelpunt ${m[1]} °C (doel ${m[3]} °C plus ${m[4]} °C vooruit)`;
  m = s.match(/^Setpoint ([\d.]+) \((?:zone, )?no anticipation\)$/);
  if (m) return T`Instelpunt ${m[1]} °C (niets vooruit)`;
  m = s.match(/^Pending (\w+)=([\w.]+)(?: \(attempt (\d+)\))?$/);
  if (m) return T`Wacht op bevestiging: ${changeText(m[1], m[2])}`;
  m = s.match(/^Confirmed (\w+)=([\w.]+)$/);
  if (m) return T`Bevestigd: ${changeText(m[1], m[2])}`;
  m = s.match(/^Not confirmed (\w+): requested ([\w.]+), HA reports ([\w.]+)$/);
  if (m) return T`Niet bevestigd: gevraagd ${changeText(m[1], m[2])}, Home Assistant meldt ${m[3]}`;
  m = s.match(/^Physical change candidate (\w+)=([\w.]+)$/);
  if (m) return T`Mogelijk aan de kachel gewijzigd: ${changeText(m[1], m[2])}`;
  m = s.match(/^Physical change: (\w+)=([\w.]+)$/);
  if (m) return T`Aan de kachel gewijzigd: ${changeText(m[1], m[2])}`;
  m = s.match(/^Physical change apply failed: (\w+)$/);
  if (m) return T`Wijziging aan de kachel overnemen mislukt: ${m[1]}`;
  m = s.match(/^Hand control on the Eurom until ([\d:]+)$/);
  if (m) return T`Handbediening op de kachel tot ${m[1]}`;
  m = s.match(/^Holding (off|low|medium|high)$/);
  if (m) return T`Houdt ${stageWord(m[1])} aan`;
  m = s.match(/^Waiting for (off|low|medium|high)$/);
  if (m) return T`Wacht op ${stageWord(m[1])}`;
  m = s.match(/^Physical changes accepted: (.+)$/);
  if (m) return T`Wijzigingen aan de kachel overgenomen: ${m[1].split(", ").map((part) => changeText(...part.split("="))).join(", ")}`;
  m = s.match(/^(.+); this device only, the room keeps its target$/);
  if (m) return T`${backendText(m[1])}; alleen dit apparaat, de ruimte houdt zijn doel`;
  m = s.match(/^Werkwijze: (\w+) → (\w+)$/);
  if (m) return `${t("Werkwijze")}: ${t(MODE_NAMES[m[1]] || m[1])} → ${t(MODE_NAMES[m[2]] || m[2])}`;
  m = s.match(/^(Werkwijze|Vloerverwarming|Ruimte): (.*)$/);
  if (m) return `${t(m[1])}: ${t(m[2])}`;
  if (BACKEND_NOTES_NL.has(s)) return t(s);
  m = s.match(/^Ruimte, (.+?): (.*)$/);
  if (m && BACKEND_ROOM_SETTING_NL[m[1]]) return `${t("Ruimte")}, ${t(BACKEND_ROOM_SETTING_NL[m[1]])}: ${m[2]}`;
  return backendLine(s) ?? t(s);
}

export function powerLimitText(limit, labels) {
  const want = labels?.[limit.desired] ?? limit.desired;
  if (limit.stage === "off") {
    return limit.by === "house" ? T`Uit: geen vermogen over op de huisaansluiting (wil ${want}).`
      : T`Uit: geen vermogen over in de groep van de ruimte (wil ${want}).`;
  }
  return limit.by === "house" ? T`Teruggeschakeld: huisaansluiting vol (wil ${want}).`
    : T`Teruggeschakeld: groep van de ruimte vol (wil ${want}).`;
}

export const HEATER_KEYS = ["intervention", "power_low", "power_medium", "lead_low", "lead_medium", "lead_high", "lead_cap", "lead_fade_after", "lag_minutes", "heater_limit", "power_high_watts"];
export const CL = 42, CR = 8;
export const HOUSE_HISTORY = "__house";

export function viewBounds(view, f0, f1) {
  const span = Math.min(view.t1 - view.t0, f1 - f0);
  let a = Math.max(f0, view.t0);
  if (a + span > f1) a = f1 - span;
  return [a, a + span];
}

export function timeLabel(t, span) {
  const d = new Date(t);
  if (span > 36 * 3600 * 1000) return d.toLocaleDateString(LOC, { weekday: "short", day: "numeric" }) + " " + d.toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" });
}

// Voor <input type="datetime-local">: lokale tijd zonder tijdzone-suffix, precisie op de minuut.
export function isoLocal(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function periodLabel(t0, t1) {
  const d = (t) => new Date(t).toLocaleString(LOC, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return `${d(t0)} - ${d(t1)}`;
}

// Zoveel tijdlabels als er naast elkaar passen (een label ~55 px breed), hooguit 7.
export function niceStep(span, cw = 320) {
  const steps = [15, 30, 60, 120, 180, 360, 720, 1440].map((m) => m * 60000);
  const max = Math.max(3, Math.min(7, Math.floor((cw - CL - CR) / 55)));
  return steps.find((st) => span / st <= max) || steps[steps.length - 1];
}

// Ronde getallen langs de waarde-as (1, 2, 5, 10, 20, ...), hooguit een stuk of vijf.
export function niceValueStep(span, min = 0) {
  const raw = Math.max(span, 1e-9) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  return Math.max(min, [1, 2, 5, 10].map((m) => m * mag).find((step) => step >= raw * (1 - 1e-9)));
}

// Value at time t: last point at or before t (step) or interpolated (line) - letterlijke port.
export function seriesAt(ser, t) {
  const pts = ser.points;
  if (!pts.length || t < pts[0].t) return null;
  let i = 0;
  while (i + 1 < pts.length && pts[i + 1].t <= t) i++;
  if (ser.step || i + 1 >= pts.length) return ser.future && i + 1 >= pts.length && t > pts[i].t + 6e5 ? null : pts[i].v;
  const a = pts[i], b = pts[i + 1];
  return a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t);
}

// Merge consecutive history rows with the same stage into one block - letterlijke port.
export function stageBands(heating, t1, y, h) {
  const blocks = [];
  heating.forEach((p, i) => {
    const st = p.on && STAGE_FILL[p.fan] ? p.fan : null;
    const end = i + 1 < heating.length ? heating[i + 1].t : t1;
    const last = blocks[blocks.length - 1];
    if (last && last.stage === st) last.t1 = end;
    else blocks.push({ stage: st, t0: p.t, t1: end });
  });
  return blocks.filter((b) => b.stage)
    .map((b) => ({ t0: b.t0, t1: b.t1, color: STAGE_FILL[b.stage], label: MANUAL_POWER_LABEL[b.stage], y, h, rx: 2 }));
}

// Een grafiek met een of meer panelen die één tijd-as delen - letterlijke port van
// vcc-panel.js's renderTimeChart (zelfde assen/paden/banden/legenda-logica), zonder de
// pin/ghost-ondersteuning (geen voorspellingen hier - die horen bij de verwacht-en-gedaan-
// grafiek, een apart, nog niet gebouwd stuk).
export function renderTimeChart(spec, hidden, below = "") {
  const { t0, t1 } = spec;
  const CW = spec.cw || 320;
  const span = t1 - t0;
  const x = (t) => CL + ((Math.min(t1, Math.max(t0, t)) - t0) / span) * (CW - CL - CR);
  const now = Date.now();
  let svgs = "";
  spec.panels.forEach((panel, pi) => {
    const H = panel.height, T = 6, B = pi === spec.panels.length - 1 ? 20 : 4;
    const visible = panel.series.filter((ser) => !hidden.has(ser.key));
    let lo = panel.min, hi = panel.max;
    if (lo === undefined || hi === undefined) {
      // Huis-grafieken (2026-12-22): een paneel mag alleen een ondergrens geven (min, bv. 0
      // voor gas of debiet) en zijn eigen marge/minimale bereik (pad/minSpan) - de standaard
      // blijft wat de temperatuurgrafieken altijd hadden (0,5 marge, minstens 3 breed).
      const pad = panel.pad ?? 0.5, minSpan = panel.minSpan ?? 3;
      const vals = visible.flatMap((ser) => ser.points.filter((p) => p.t >= t0 - 3600e3 && p.t <= t1).map((p) => p.v));
      if (!vals.length) vals.push(panel.min ?? 15, (panel.min ?? 15) + minSpan);
      const round = minSpan >= 3 ? Math.floor : (v) => Math.floor(v * 10) / 10;
      const roundUp = minSpan >= 3 ? Math.ceil : (v) => Math.ceil(v * 10) / 10;
      if (lo === undefined) lo = round(Math.min(...vals) - pad);
      if (hi === undefined) hi = roundUp(Math.max(...vals) + pad);
      if (hi - lo < minSpan) hi = lo + minSpan;
    }
    const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    const path = (ser) => {
      const pts = ser.points.filter((p, i, a) => p.t <= t1 && (p.t >= t0 || (a[i + 1] && a[i + 1].t >= t0)));
      if (!pts.length) return "";
      let d = `M${x(pts[0].t).toFixed(1)},${y(pts[0].v).toFixed(1)}`;
      for (let i = 1; i < pts.length; i++) d += ser.step ? `H${x(pts[i].t).toFixed(1)}V${y(pts[i].v).toFixed(1)}` : `L${x(pts[i].t).toFixed(1)},${y(pts[i].v).toFixed(1)}`;
      if (ser.step && !ser.future) d += `H${x(Math.min(t1, now)).toFixed(1)}`;
      return d;
    };
    let g = "";
    const ystep = niceValueStep(hi - lo, panel.unit === "%" ? 50 : hi - lo < 3 ? 0 : 1);
    const ylabel = (v) => (Math.abs(v) >= 10000 ? `${Math.round(v / 1000)}k` : v.toLocaleString(LOC, { maximumFractionDigits: 2, useGrouping: false }));
    for (let v = Math.ceil(lo / ystep - 1e-9) * ystep + 0; panel.series.length && v <= hi + 1e-9; v += ystep) {
      g += `<line x1="${CL}" x2="${CW - CR}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" stroke-opacity="0.08"/>
        <text x="${CL - 5}" y="${y(v) + 3}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity="0.7">${ylabel(v)}${panel.unit === "%" ? "%" : ""}</text>`;
    }
    if (B > 8) {
      const st = niceStep(span, CW);
      for (let t = Math.ceil(t0 / st) * st; t <= t1; t += st) {
        g += `<line x1="${x(t)}" x2="${x(t)}" y1="${T}" y2="${H - B}" stroke="currentColor" stroke-opacity="0.05"/>
          <text x="${x(t)}" y="${H - 5}" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity="0.7">${esc(timeLabel(t, span))}</text>`;
      }
    }
    const bands = (panel.bands || []).filter((b) => b.t1 > t0 && b.t0 < t1).map((b) => {
      const w = Math.max(0.5, x(b.t1) - x(b.t0));
      return `<rect x="${x(b.t0).toFixed(1)}" y="${b.y ?? T}" width="${w.toFixed(1)}" height="${b.h ?? H - T - B}" fill="${b.color}" rx="${b.rx ?? 0}"/>${b.label && w > 34 ? `<text x="${(x(b.t0) + w / 2).toFixed(1)}" y="${((b.y ?? T) + (b.h ?? H - T - B) / 2 + 4).toFixed(1)}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity="0.85">${esc(t(b.label))}</text>` : ""}`;
    }).join("");
    const lines = visible.map((ser) => `<path d="${path(ser)}" fill="none" stroke="${ser.color}" stroke-width="${ser.width || 2}"
      ${ser.dash ? `stroke-dasharray="${ser.dash}"` : ""} stroke-linejoin="round" stroke-linecap="round"/>`).join("");
    const nowLine = now > t0 && now < t1 ? `<line x1="${x(now)}" x2="${x(now)}" y1="${T}" y2="${H - B}" stroke="currentColor" stroke-opacity="0.35" stroke-dasharray="2 2"/>` : "";
    // Grafieken met meer vakken onder elkaar (de huisgrafieken) krijgen per vak een kopje met de eenheid.
    if (spec.captions && panel.label) svgs += `<div class="sub" style="margin:6px 0 0;font-size:0.85em">${esc(panel.label)}${panel.unit ? ` (${esc(panel.unit)})` : ""}</div>`;
    svgs += `<svg viewBox="0 0 ${CW} ${H}" data-panel="${pi}" width="100%" height="${H}" aria-label="${esc(panel.label || "")}">${bands}${g}${lines}${nowLine}
      <line class="cursor" x1="-10" x2="-10" y1="${T}" y2="${H - B}" stroke="currentColor" stroke-opacity="0.5"/></svg>`;
  });
  const legend = [];
  spec.panels.forEach((panel) => {
    panel.series.forEach((ser) => legend.push(`<button type="button" class="chip" data-series="${esc(ser.key)}" aria-pressed="${!hidden.has(ser.key)}">
      <i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${ser.color};margin-right:3px"></i>${esc(ser.label)}</button>`));
    (panel.bandLegend || []).forEach((b) => legend.push(`<span class="sub"><i style="display:inline-block;width:8px;height:8px;background:${b.color};margin-right:3px"></i>${esc(t(b.label))}</span>`));
  });
  return `<div class="tchart" data-chart="${esc(spec.id)}" data-chart-box="${esc(spec.id)}" style="position:relative">${svgs}<div class="sel" hidden style="position:absolute;top:0;bottom:0;background:rgba(127,127,127,.2);pointer-events:none"></div><div class="tip" hidden style="position:absolute;top:0;background:var(--card-background-color,#222);border:1px solid currentColor;border-radius:4px;padding:4px 6px;font-size:12px;pointer-events:none;z-index:2"></div></div>${below}
    <div class="legend" style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:2px">${legend.join("")}</div>`;
}

// Strook onder een gezoomde grafiek: de hele periode, de kamerlijn, en het deel in beeld -
// letterlijke port van vcc-panel.js's renderNav.
export function renderNav(spec, room) {
  const { full0, full1, t0, t1 } = spec;
  const W = spec.cw || 320, H = 24;
  const x = (t) => ((Math.min(full1, Math.max(full0, t)) - full0) / (full1 - full0)) * W;
  const pts = room.filter((p) => p.t >= full0 && p.t <= full1);
  let line = "";
  if (pts.length) {
    const lo = Math.min(...pts.map((p) => p.v)), hi = Math.max(...pts.map((p) => p.v)) + 0.01;
    const y = (v) => 3 + (1 - (v - lo) / (hi - lo)) * (H - 6);
    line = `<path d="${pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("")}" fill="none" stroke="var(--vcc-room)" stroke-width="1" stroke-opacity=".7"/>`;
  }
  const a = x(t0), b = x(t1);
  return `<div class="nav" data-chart="${esc(spec.id)}" style="touch-action:none" title="${t("Sleep de grepen om in te zoomen, of het venster om te verschuiven")}"><svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" preserveAspectRatio="none" style="display:block;cursor:pointer">
    <rect x="0" y="0" width="${W}" height="${H}" fill="currentColor" fill-opacity=".04" rx="3"/>${line}
    <rect class="shade0" x="0" y="0" width="${a.toFixed(1)}" height="${H}" fill="currentColor" fill-opacity=".14"/>
    <rect class="shade1" x="${b.toFixed(1)}" y="0" width="${(W - b).toFixed(1)}" height="${H}" fill="currentColor" fill-opacity=".14"/>
    <rect class="win" x="${a.toFixed(1)}" y="1" width="${Math.max(3, b - a).toFixed(1)}" height="${H - 2}" fill="var(--primary-color, #03a9f4)" fill-opacity=".10"
      stroke="var(--primary-color, #03a9f4)" stroke-width="1.5" rx="2"/>
    <rect class="h0" x="${Math.max(0, Math.min(W - 10, a - 5)).toFixed(1)}" y="4" width="10" height="${H - 8}" rx="2" fill="var(--primary-color, #03a9f4)"/>
    <rect class="h1" x="${Math.max(0, Math.min(W - 10, b - 5)).toFixed(1)}" y="4" width="10" height="${H - 8}" rx="2" fill="var(--primary-color, #03a9f4)"/></svg></div>`;
}

// Engelse vertaling per Nederlandse brontekst (NL/EN-pass, 2026-12-16) - zelfde opzet als
// vcc-panel.js's eigen EN-dictionary: de sleutel is de letterlijke Nederlandse tekst zoals
// die in dit bestand in t()/T() staat (voor T`` is dat de tekst met {} als plaatshouder).
export const EN = {
  "Niet alles is teruggezet: zie de melding in Home Assistant en zet die kachels zelf goed.": "Not everything was put back: see the notification in Home Assistant and set those heaters yourself.",
  "Het apparaat is opnieuw geladen of verwijderd; de meting is gestopt.": "The device was reloaded or removed; the measurement stopped.",
  "Het apparaat is niet bereikbaar; de meting is gestopt.": "The device cannot be reached; the measurement stopped.",
  "Het apparaat ging niet aan; de meting is gestopt.": "The device did not switch on; the measurement stopped.",
  "Het apparaat ging niet uit; de meting is gestopt.": "The device did not switch off; the measurement stopped.",
  "De meting is vanzelf gestopt: de pagina was 3 minuten niet in beeld.": "The measurement stopped by itself: the page was out of sight for 3 minutes.",
  "De meting is vanzelf gestopt na 15 minuten.": "The measurement stopped by itself after 15 minutes.",
  "Instellingen en leerwaarden van de ruimte niet teruggezet bij: {}. Die hangen nu in een andere ruimte dan in het bestand.": "Room settings and learned values not restored for: {}. These now hang in another room than in the file.",
  "Geen bruikbare cyclus: er is geen uit-fase voor en na een aan-fase gemeten.": "No usable cycle: no off phase was measured before and after an on phase.",
  "Het verschil is {} W: te weinig om betrouwbaar te meten tegen het gewone verbruik.": "The difference is {} W: too little to measure reliably against normal use.",
  "Aantal cycli moet tussen {} en {} liggen.": "The number of cycles must be between {} and {}.",
  "Duur van de aan-fase moet tussen {} en {} seconden liggen.": "The on phase must last between {} and {} seconds.",
  "Duur van de uit-fase moet tussen {} en {} seconden liggen.": "The off phase must last between {} and {} seconds.",
  "Terugzetten mislukt: {}": "Restoring failed: {}",
  "De meting is onverwacht gestopt; controleer de kachels.": "The measurement stopped unexpectedly; check the heaters.",
  "Het doel moet tussen {} en {} °C liggen.": "The target must be between {} and {} °C.",
  "Er is weer ruimte; de kachel schakelt zo bij (wil {}).": "There is room again; the heater steps up shortly (wants {}).",
  "Huis vol: 1 kachel krijgt nu minder dan hij wil.": "House full: 1 heater gets less than it wants now.",
  "Huis vol: {} kachels krijgen nu minder dan ze willen.": "House full: {} heaters get less than they want now.",
  "1 kachel krijgt minder dan hij wil omdat zijn ruimte vol zit.": "1 heater gets less than it wants because its room is full.",
  "{} kachels krijgen minder dan ze willen omdat hun ruimte vol zit.": "{} heaters get less than they want because their room is full.",
  "1 apparaat staat uit door de vermogensgrens.": "1 device is off because of the power limit.",
  "{} apparaten staan uit door de vermogensgrens.": "{} devices are off because of the power limit.",
  "Stel de volgorde in bij Elektrische verwarming → Prioriteiten per ruimte en apparaat.": "Set the order under Electric heating → Priorities per room and device.",
  "Prioriteiten": "Priorities",
  "Automatisch laat VCC regelen. Uit is tijdelijk en loopt na de ingestelde tijd af.": "Automatic lets VCC control. Off is temporary and ends after the set time.",
  "Het apparaat regelt zelf; VCC geeft alleen Uit/Aan en het doel 1-op-1 door.": "The device regulates itself; VCC only passes on Off/On and the target.",
  "Bij 1-op-1 doorgeven beslist het apparaat zelf; de handmatige stand Uit kan dan niet.": "In 1:1 passthrough the device decides for itself, so manual Off is not possible.",
  "Uit: handmatige stand staat op Uit": "Off: the manual stage is Off",
  "Handmatige stand: {}": "Manual stage: {}",
  "Lager gehouden voor de vermogensgrens: {}": "Held lower for the power limit: {}",
  "Uit: geen vermogen over op de huisaansluiting (wil {}).": "Off: no power left on the house connection (wants {}).",
  "Uit: geen vermogen over in de groep van de ruimte (wil {}).": "Off: no power left in the room's group (wants {}).",
  "Verwarmt.": "Heating.",
  "Verwarmt nu niet.": "Not heating now.",
  "Staat uit: een ander apparaat met voorrang levert al.": "Off: another device with priority already delivers.",
  "een ander apparaat met voorrang levert al": "another device with priority already delivers",
  "Een slimme radiatorkraan. VCC geeft hem de doeltemperatuur.": "A smart radiator valve. VCC gives it the target temperature.",
  "VCC regelt de thermostaat of de kraan, niet de ketel. Daarvoor heb je een ketelthermostaat of SAT nodig.": "VCC controls the thermostat or the valve, not the boiler. For that you need a boiler thermostat or SAT.",
  "Gebruik je SAT? Koppel dan de thermostaat of VCC-ruimte in de instellingen van SAT. Volgt SAT de thermostaat al, dan is er niets meer te doen. Een kraan zonder iets dat de ketel laat branden verwarmt niets.": "Do you use SAT? Then add the thermostat or VCC room in the settings of SAT. If SAT already follows the thermostat, there is nothing left to do. A valve without something that makes the boiler burn heats nothing.",
  "Begin veilig: op 0% regelt VCC met vaste drempels en leert op de achtergrond. Het geleerde stuurt nog niet mee.": "Start safe: at 0% VCC controls with fixed thresholds and learns in the background. What it learned does not steer yet.",
  "Algemeen (geldt voor alle CV-apparaten)": "General (applies to every central heating device)",
  "Bij een CV-kraan of CV-thermostaat bepaalt de factor mee hoeveel voorsprong de ruimte krijgt. De maximale verhoging van het instelpunt stel je in bij Huis > Instellingen, onder Algemeen.": "For a radiator valve or CV thermostat the factor also decides how much head start the room gets. Set the maximum setpoint boost under House > Settings, in General.",
  "De P1-meter (huisverbruik) is nodig om de huisaansluiting goed te bewaken en voor de vermogentest. De andere sensoren zijn voor het ketelblok en de kleur van de CV-leidingen. Niets gekozen? Dan telt VCC alleen de kachels zelf.": "The P1 meter (house consumption) is needed to guard the house connection well and for the power test. The other sensors are for the boiler panel and the colour of the heating pipes. Nothing chosen? Then VCC counts only the heaters themselves.",
  "Deze volgorde geldt niet voor de CV-ketel: die verdeelt SAT.": "This order does not apply to the boiler; SAT divides the boiler's heat.",
  "Wat de hele huisaansluiting mag leveren, in Watt. Bijvoorbeeld 3 × 25 A × 230 V = 17250 W. Leeg: VCC bewaakt de aansluiting niet.": "What the whole house connection may deliver, in watts. For example 3 × 25 A × 230 V = 17250 W. Empty: VCC does not guard the connection.",
  "Andere kachels terug: seconden ertussen": "Other heaters back on: seconds in between",
  "Toegestane afwijking van het typeplaatje (%)": "Allowed deviation from the rating plate (%)",
  "Geen elektrische kachel of vloerverwarming gevonden. Voeg er eerst een toe met Apparaat toevoegen.": "No electric heater or floor heating found. First add one with Add device.",
  "VCC meet wat een elektrische kachel trekt door hem een paar keer aan en uit te zetten en op de P1-meter te kijken. Je hebt een P1-meter nodig (koppelen bij Huis > Instellingen > Huis-energiesensoren). Zet tijdens de meting geen waterkoker, oven of wasmachine aan.": "VCC measures what an electric heater draws by switching it on and off a few times and watching the P1 meter. You need a P1 meter (couple it under House > Settings > House energy sensors). Do not use a kettle, oven or washing machine during the measurement.",
  "De P1-meter ({}) geeft geen waarde": "The P1 meter ({}) gives no value",
  "Schakelen duurde langer dan {} s; de meting is gestopt.": "Switching took longer than {} s; the measurement stopped.",
  "Er is geen P1-meter gekoppeld aan het huis.": "No P1 meter is coupled to the house.",
  "Er loopt al een meting of het terugzetten is nog bezig. Wacht tot die klaar is.": "A measurement is running or devices are still being restored. Wait until it is done.",
  "Terugzetten per: kies 0 tot 60 seconden (0 is meteen).": "Seconds in between: choose 0 to 60 (0 is at once).",
  "Kies een stand die dit apparaat heeft (laag, midden of hoog).": "Choose a stage this device has (low, medium or high).",
  "Dit apparaat bestaat niet (meer).": "This device does not exist (any more).",
  "Het vermogen leren werkt voor elektrische apparaten en de Euroms.": "Measuring power works for electric devices.",
  "Er loopt geen handmatige meting voor dit apparaat.": "No manual measurement is running for this device.",
  "{}: {} → {}{}": "{}: {} → {}{}",
  "Grens voor Midden": "Medium threshold",
  "Grens voor Hoog": "High threshold",
  "Kleinste temperatuurverschil": "Minimum temperature change",
  "Wachttijd voor een andere stand": "Stability delay",
  "Maximaal te warm": "Maximum overshoot",
  "Wachttijd op bevestiging": "Command feedback delay",
  "Duur handmatige stand en handbediening": "Manual power and hand control duration",
  "Invloed van het leren": "Intervention factor",
  "Maximale kachelmeting": "Maximum heater reading",
  "Reactie van het leren op tekort": "Learning response to shortfall",
  "Langzame bijsturing van het leren": "Learning slow correction",
  "Traagheid van te warm gemeten": "Heater lead lag",
  "Vermogen op Laag": "Power on Low",
  "Vermogen op Midden": "Power on Medium",
  "Vangnet: te warm gemeten uitfaseren na": "Safety net: fade out reads too warm after",
  "Maximale verhoging van het instelpunt": "Maximum setpoint boost",
  "Prioriteit in de ruimte": "Room priority",
  "Vermogen op Hoog": "Power on High",
  "Ruimtemaximum": "Room power limit",
  "verwarmen": "heat",
  "Doorgeven mislukt: {}": "Passing on failed: {}",
  "Opnieuw proberen mislukt: {}": "Retry failed: {}",
  "Beoordeling uitgesteld: wijzigingen aan de kachel komen nog binnen": "Assessment postponed: changes on the heater are still coming in",
  "Bevestigd na {} s: {}": "Confirmed after {} s: {}",
  "Logniveau: {}": "Log level: {}",
  "Instelling overnemen van de kachel: {}": "Adopting changes made on the heater: {}",
  "Vermogen regelen: {}": "Power control: {}",
  "Ventilator wijkt af: verwacht {}, gemeld {}": "Fan differs: expected {}, reported {}",
  "Stand van de kachel overgenomen: {}": "Heater setting copied over: {}",
  "Ventilator meldt de gevraagde stand: {}": "Fan reports the requested stage: {}",
  "Instelpunt van de kachel overgenomen: {} °C": "Setpoint taken over from the heater: {} °C",
  "Aanzetten niet overgenomen: de kachel is alweer uit": "Switch-on not taken over: the heater is off again",
  "Vermogensgrens: meteen terug naar {}": "Power limit: straight back to {}",
  "Gelijkzetten mislukt: {}": "Synchronising failed: {}",
  "Werkstand: {}": "Mode: {}",
  "Commando: {}, doel {} °C": "Command: {}, target {} °C",
  "Stand gekozen: {}": "Stage chosen: {}",
  "Kamersensor {} beweegt niet terwijl de andere dat wel doen; niet gebruikt": "Room sensor {} does not move while the others do; left out",
  "Wijzigingen aan de kachel niet bevestigd; niet overgenomen": "Changes on the heater not verified; not taken over",
  "Uit naar de kachel gestuurd": "Off sent to the heater",
  "Handbediening op de kachel tot {}": "Manual control on the heater until {}",
  "De kamersensor \"{}\" beweegt niet terwijl de andere sensoren van deze ruimte warmer worden. VCC gebruikt hem niet tot hij weer beweegt.": "The room sensor \"{}\" does not move while the other sensors of this room warm up. VCC leaves it out until it moves again.",
  "Laat je schema of Smart Heating Control voortaan de VCC-thermostaat sturen, niet het apparaat zelf.": "From now on let your schedule or Smart Heating Control steer VCC's thermostat, not the device itself.",
  "Uit: geen temperatuur van de kachel of een kamersensor": "Off: no temperature from the heater or a room sensor",
  "Bijwerking van eigen commando ({}), genegeerd": "Side effect of own command ({}), ignored",
  "Rechtstreeks doorgegeven ({})": "Passed straight on ({})",
  "Rechtstreeks doorgeven": "Passing straight through",
  "Kalibratie van te warm meten gewist": "Reads-too-warm calibration cleared",
  "Commando {} vervangen door {}": "Command {} replaced by {}",
  "Eco-stand doorgegeven": "Eco passed on",
  "Opnieuw beoordeeld": "Assessed again",
  "Ventilator veranderde mee met het instelpunt; geen handbediening": "Fan changed along with the temperature; not manual",
  "Ventilator uit bij kachel uit; genegeerd": "Fan off with heater off; ignored",
  "Uit was VCC's eigen opdracht; geen handbediening": "Off was VCC's own command; not manual",
  "Handbediening voorbij; VCC regelt weer": "Manual control ended; VCC regulates again",
  "Op de kachel aangezet; VCC staat nu ook aan": "Switched on at the heater; VCC is on too",
  "Tussenstand gemeld ({}), wachten op bevestiging": "In-between report ({}), waiting for confirmation",
  "Geleerde waarden niet leesbaar; begint opnieuw": "Learned values unreadable; starting over",
  "Handmatige stand {} verlopen; weer automatisch": "Manual stage {} expired; automatic again",
  "Uit bevestigd na {} keer vragen": "Off confirmed after {} requests",
  "Ventilator staat al op {}": "Fan already on {}",
  "Ventilatorstand {} bevestigd": "Fan stage {} confirmed",
  "Aan de kachel uitgezet; VCC staat nu ook uit": "Switched off at the heater; VCC is off too",
  "Mogelijk aan de kachel aangezet": "Possibly switched on at the heater",
  "Wijziging aan de kachel niet overgenomen ({})": "Change on the heater not taken over ({})",
  "{} gevraagd; wacht op de kachel": "{} requested; waiting for the heater",
  "Kamersensor blijft op {} °C; VCC gebruikt de meting van de kachel": "Room sensor stays at {} °C; VCC uses the heater's reading",
  "Ruimte-instelling gewijzigd": "Room setting changed",
  "Ventilatorstand {} verstuurd": "Fan stage {} sent",
  "Eco-stand naar de kachel gestuurd": "Eco preset sent to the heater",
  "Instelling gewijzigd; opnieuw beoordelen": "Setting changed; assessing again",
  "Instellingen verwerkt; vermogen opnieuw bepaald": "Settings applied; power recalculated",
  "Werkwijze gewijzigd": "Strategy changed",
  "Wacht {2} s voor {0}": "Waiting {2} s for {0}",
  "Bijwerking van de voorkeurstand ({}), genegeerd": "Side effect of the preset ({}), ignored",
  "VCC wacht {1} s en regelt dan verder": "VCC waits {1} s, then carries on",
  "Waar: Elektrische verwarming.": "Where: Electric heating.",
  "Geef per ruimte een huisprioriteit bij Elektrische verwarming.": "Give each room a house priority under Electric heating.",
  "Bij stroomtekort heeft dan geen ruimte voorrang. Geef een ruimte een lagere huisprioriteit als die voor moet gaan.": "No room then goes first when power is short. Give a room a lower house priority if it should.",
  "VCC weet niet wat dit apparaat trekt. Het telt niet mee in de grenzen en wordt niet teruggeschakeld.": "VCC does not know what this device draws. It does not count towards the limits and is not stepped down.",
  "1 kachel wacht op zijn beurt en schakelt zo bij.": "1 heater is waiting its turn and switches on shortly.",
  "De gezondheidscheck lukt nu niet.": "The health check is not working right now.",
  "Geen ruimte geselecteerd.": "No room selected.",
  "Vul het vermogen als hij aan staat in (50 tot 5000 W).": "Fill in the power when it is on (50 to 5000 W).",
  "gekalibreerd op {}, {} metingen": "calibrated on {}, {} samples",
  "gekalibreerd, {} metingen": "calibrated, {} samples",
  "met {}": "with {}",
  "{} van 3 metingen, nog startwaarde": "{} of 3 samples, still the starting value",
  "Te warm op {}": "Reads too warm on {}",
  "Kalibreren zonder vaste kamersensor": "Calibrate without a permanent room sensor",
  "Als de kachel lang genoeg in dezelfde stand staat, ongeveer drie keer de naijltijd, is de meter in de kachel op temperatuur. Het verschil met de kamersensor op dat moment is één meting. Vanaf 3 metingen vertrouwt VCC het gemiddelde.": "When the heater has stayed on one stage long enough, about three times the lag, its own meter has settled. The difference with the room sensor at that moment is one sample. From 3 samples VCC trusts the average.",
  "Geen verdieping": "No floor",
  // Vermogen leren (2026-12-28)
  "Vermogen leren": "Learn power",
  "Test wat een elektrisch apparaat werkelijk gebruikt, met de P1-meter van het huis. Het apparaat moet op Uit staan. De uitkomst past VCC nergens zelf toe: u kiest dat hier.": "Test what an electric device really uses, with the house P1 meter. The device must be off. VCC does not apply the result by itself: you choose that here.",
  "Geen elektrische apparaten gevonden.": "No electric devices found.",
  "Aantal cycli": "Number of cycles",
  "Aan (seconden)": "On (seconds)",
  "Uit (seconden)": "Off (seconds)",
  "Automatisch meten": "Measure automatically",
  "Handmatig meten": "Measure manually",
  "Bezig met meten": "Measuring",
  "Stop": "Stop",
  "Status verversen": "Refresh status",
  "hoog": "high",
  "midden": "medium",
  "laag": "low",
  "niet meetbaar": "not measurable",
  "Betrouwbaarheid": "Reliability",
  "Gebruik als Vermogen op Hoog": "Use as Power on High",
  "Meten mislukt": "Measuring failed",
  "Gestopt. De kachel staat uit.": "Stopped. The heater is off.",
  "Kies het apparaat": "Choose the device",
  "Per gemeten stand": "Per measured stand",
  "Totaal": "Total",
  "Meting": "Measurement",
  "Zoeken": "Search",
  "Naam of ruimte": "Name or room",
  "Alle ruimtes": "All rooms",
  "gevonden, kies een apparaat": "found, choose a device",
  "Bedienkaart": "Control card",
  "Tijdens de meting niet te bedienen.": "Not operable during the measurement.",
  "Gestopt. Alles is weer teruggezet.": "Stopped. Everything has been restored.",
  "Bezig met terugzetten": "Restoring the heater",
  "Per cyclus": "Per cycle",
  "Doel teruggezet": "Target put back",
  "Wacht op beurt": "Waiting its turn",
  "{} van 24 uur niets": "nothing for {} of 24 hours",
  "Direct bij een wijziging, en elke 30 seconden. Laatst bijgewerkt {}.": "At once on a change, and every 30 seconds. Last updated {}.",
  "De P1 meet {}, het huismaximum is {}.": "The P1 reads {}, the house maximum is {}.",
  "Huisgrens overschreden": "House limit exceeded", "Waar: Vermogen.": "Where: Power.",
  "Temperatuur onbekend": "Temperature unknown", "Geen enkele sensor of apparaat in deze ruimte geeft nu een temperatuur.": "No sensor or device in this room reports a temperature.",
  "Waar: de ruimte, blok Sensoren.": "Where: the room, Sensors block.",
  "{} van {} in gebruik: {} uit de reserve": "{} of {} in use: {} from the reserve",
  "Vul het in bij Huis > Instellingen, met daarnaast de reserve.": "Fill it in under House > Settings, with the reserve next to it.",
  "Is de meter gekoppeld en geeft hij waarden. Na 2 minuten stilte telt VCC alleen de kachels.": "Is the meter linked and does it give values. After 2 minutes of silence VCC counts only the heaters.",
  "Kies de meter bij Huis > Instellingen, of kijk in Home Assistant of hij nog meet.": "Choose the meter under House > Settings, or check in Home Assistant whether it still measures.",
  "VCC kijkt een dag lang: pas als een fase zo lang niets geeft, meldt hij het.": "VCC watches for a day: only when a phase gives nothing that long does it report it.",
  "Zet hieronder per fase aan wat je wilt zien.": "Below, switch on the phases you want to see.",
  "Kies een andere bron bij Huis > Instellingen.": "Choose another source under House > Settings.",
  "Warm water": "Hot water",
  "Optioneel. Geeft de gekoppelde meter iets.": "Optional. Does the linked meter give something.",
  "Kijk in Home Assistant of de meter nog meet.": "Check in Home Assistant whether the meter still measures.",
  "Optioneel. Geven de watersensoren iets.": "Optional. Do the water sensors give something.",
  "Kijk in Home Assistant of de sensor nog meet.": "Check in Home Assistant whether the sensor still measures.",
  "Optioneel. Geven de gekoppelde ketelsensoren en de CV-regeling iets.": "Optional. Do the linked boiler sensors and the heating control give something.",
  "Kijk in Home Assistant of de ketelkoppeling nog werkt.": "Check in Home Assistant whether the boiler link still works.",
  "Meting van een kachel": "Heater measurement", "{} keer": "{} times", "Bekijk": "View",
  "Vastgehouden na een piek": "Held after a peak", "VCC houdt nog {} W vrij voor de piek van de laatste 5 minuten.": "VCC still keeps {} W free for the peak of the last 5 minutes.", "{} in gebruik, {} vastgehouden na een piek, {} vrij van {}": "{} in use, {} held after a peak, {} free of {}",
  "Per apparaat: thermostaat aan of uit, wie de stand kiest (VCC of de kachel) en handmatig. Werkwijze en Doorleren gelden voor de hele ruimte (Instellingen > Ruimte-instellingen).": "Per device: thermostat on or off, who picks the setting (VCC or the heater) and manual. Strategy and Keep learning apply to the whole room (Settings > Room settings).",
  "Wist alles wat deze ruimte geleerd heeft, niet de kalibratie per apparaat. Niet terug te draaien: download eerst een backup.": "Erases everything this room has learned, not the calibration per device. Cannot be undone: download a backup first.",
  "Welke sensoren VCC per apparaat gebruikt, met waarschuwingen. Zonder kamersensor schat VCC de kamer uit het apparaat.": "Which sensors VCC uses per device, with warnings. Without a room sensor VCC estimates the room from the device.",
  "{} over {} min": "{} in {} min", "Komt weer vrij": "Comes free again", "{} in gebruik, {} vrij, {} komt later vrij": "{} in use, {} free, {} comes free later", "Na een piek houdt VCC dat vermogen 2 minuten vrij en geeft het dan in stappen terug; onder de balk staat wanneer.": "After a peak VCC keeps that power free for 2 minutes and then gives it back in steps; below the bar you see when.",
  "Ruimte vrij": "Room to spare", "Geen P1-meting: alleen de kachels tellen": "No P1 reading: only the heaters count", "Wacht na een piek": "Waiting after a peak", "Bijna vol": "Nearly full", "Boven het maximum: kachels schakelen terug": "Over the maximum: heaters step down", "Boven het maximum door de rest van het huis: de kachels staan uit": "Over the maximum because of the rest of the house: the heaters are off", "Huismaximum: {} W": "House maximum: {} W", "Reserve in gebruik": "Using the reserve", "{} kW komt binnen {} min weer vrij": "{} kW comes free within {} min", "Geen huismaximum ingesteld": "No house maximum set",
  "Geef per ruimte een huisprioriteit bij Vermogen.": "Give each room a house priority under Power.",
  "Te veel vermogen op één prioriteit": "Too much power on one priority",
  "Kachels in de ruimte even belangrijk": "Heaters in the room equally important",
  "In deze ruimtes delen de kachels wat de ruimte mag. Moet er een voorgaan, geef die een lager getal.": "In these rooms the heaters share what the room may use. If one should go first, give it a lower number.",
  "{}: samen {}, de ruimte mag {}": "{}: {} together, the room may use {}",
  "Heeft één prioriteit niet meer vermogen dan het huis mag, en heeft een volle ruimte een volgorde.": "Does no single priority ask more than the house may use, and does a full room have an order.",
  "Prioriteit {}: {} ruimtes vragen samen {}, het huis mag {}. Bij tekort krijgt ieder weinig en sommige niets. Geef de belangrijkste ruimtes een lager getal (0 gaat voor).": "Priority {}: {} rooms ask {} together, the house may use {}. In a shortage each gets little and some get nothing. Give the most important rooms a lower number (0 goes first).",
  "Samen {}, de ruimte mag {}. Ze delen dat. Moet er een voorgaan, geef die een lager getal.": "{} together, the room may use {}. They share it. If one should go first, give it a lower number.",
  "prioriteit {}: {} ruimtes, {}": "priority {}: {} rooms, {}", "prioriteit {}: 1 ruimte, {}": "priority {}: 1 room, {}",
  "Kies sensoren bij de ruimte.": "Choose sensors at the room.",
  "Vul het in bij de ruimte.": "Fill it in at the room.",
  "Controleer stroom en wifi van het apparaat.": "Check the power and wifi of the device.",
  "Vul het in bij het apparaat, of meet het met de vermogentest.": "Fill it in at the device, or measure it with the power test.",
  "Niets doen: VCC leert dit vanzelf tijdens het stoken.": "Nothing to do: VCC learns this by itself while heating.",
  "Open de melding: daar staat wat je kunt doen.": "Open the message: it says what you can do.",
  "Wat je kunt doen": "What you can do",
  "al een dag niets": "nothing for a day",
  "niet gekoppeld": "not linked",
  "Een fase geeft al een dag niets. Kies bij Controles welke fasen je ziet; de stroomgrens werkt gewoon door.": "A phase has given nothing for a day. Choose the phases to show under Checks; the power limit keeps working.",
  "Gasmeter geeft niets": "Gas meter gives nothing",
  "Watersensor geeft niets": "Water sensor gives nothing",
  "Ketel geeft niets": "Boiler gives nothing",
  "De gekoppelde gasmeter geeft geen waarde. Het gasverbruik ontbreekt tot hij weer meet.": "The linked gas meter gives no value. Gas use is missing until it measures again.",
  "Een gekoppelde watersensor geeft geen waarde. Het tapwaterverbruik klopt dan niet.": "A linked water sensor gives no value. Hot water use is then not correct.",
  "Een gekoppelde ketelsensor of de CV-regeling geeft geen waarde.": "A linked boiler sensor or the heating control gives no value.",
  "Waar: controleer de meter in Home Assistant.": "Where: check the meter in Home Assistant.",
  "Waar: controleer de sensor in Home Assistant.": "Where: check the sensor in Home Assistant.",
  "Waar: controleer de ketelkoppeling in Home Assistant.": "Where: check the boiler link in Home Assistant.",
  "{} kachels wachten op hun beurt en schakelen zo bij.": "{} heaters are waiting their turn and will switch on shortly.",
  "Nu is dat {} W. VCC rekent nog even met de piek van de laatste 5 minuten, zodat een waterkoker of wasmachine die terugkomt niet meteen over de grens gaat.": "Right now that is {} W. VCC still counts the peak of the last 5 minutes for a while, so that a kettle or washing machine that comes back does not go straight over the limit.",
  "Al een dag geen waarde van een van de drie fasen. Laat de balkjes per fase staan of zet ze uit; de stroomgrens rekent met het totaal en werkt gewoon.": "No value from one of the three phases for a day. Keep the bars per phase or switch them off; the power limit uses the total and works as usual.",
  "Balkjes per fase tonen": "Show the bars per phase",
  "Meldingen": "Messages",
  "Controles": "Checks",
  "Geen fasesensoren gevonden: er zijn geen balkjes.": "No phase sensors found: there are no bars.",
  "Dit kijkt VCC na, elke 5 minuten en als je op Opnieuw controleren drukt.": "VCC checks these every 5 minutes and when you press Check again.",
  "Fasen van de P1-meter": "Phases of the P1 meter",
  "Ruimteprioriteiten": "Room priorities",
  "Maximum per ruimte": "Maximum per room",
  "Apparaten bereikbaar": "Devices reachable",
  "Metingen van de kachels": "Heater measurements",
  "Is er een maximum voor de huisaansluiting ingevuld.": "Is a maximum for the house connection filled in.",
  "Is de meter gekoppeld en geeft hij waarden.": "Is the meter linked and does it give values.",
  "Geven alle drie de fasen de afgelopen dag een waarde.": "Did all three phases give a value in the past day.",
  "Is er een weer of buitensensor, en geeft die iets.": "Is there a weather or outdoor sensor, and does it give something.",
  "Zijn niet alle ruimtes even belangrijk.": "Are not all rooms equally important.",
  "Heeft elke ruimte een werkende meting.": "Does every room have a working reading.",
  "Is bij meer apparaten een maximum voor de ruimte ingevuld.": "Is a room maximum filled in where there are more devices.",
  "Geeft elk apparaat zijn stand door.": "Does every device report its state.",
  "Weet VCC wat elke elektrische kachel trekt.": "Does VCC know what every electric heater draws.",
  "Is het opwarmgedrag van elke kachel al geleerd.": "Has the warm-up behaviour of every heater been learned.",
  "Klopt wat de kachels melden met wat je verwacht.": "Do the heaters report what you expect.",
  "Een fase van de P1-meter geeft niets": "One phase of the P1 meter gives nothing",
  "Al een dag geen waarde van een van de drie fasen. De balkjes per fase staan daarom uit. De stroomgrens rekent met het totaal en werkt gewoon.": "No value from one of the three phases for a day. The bars per phase are therefore off. The power limit uses the total and works as usual.",
  "Waar: controleer de fasesensoren van je P1-meter in Home Assistant.": "Where: check the phase sensors of your P1 meter in Home Assistant.",
  "Grijs: rest van het huis": "Grey: rest of the house",
  "Rest van het huis": "Rest of the house",
  "Reserve": "Reserve",
  "Zoveel houdt VCC vrij onder het huismaximum, voor pieken van bijvoorbeeld een waterkoker of wasmachine. Leeg: geen reserve.": "VCC keeps this much free under the house maximum, for peaks from for example a kettle or washing machine. Empty: no reserve.",
  "Gereserveerd: {} W. VCC blijft onder {} W.": "Reserved: {} W. VCC stays under {} W.",
  "De reserve moet lager zijn dan het huismaximum.": "The reserve must be lower than the house maximum.",
  "Het huis gebruikt meer dan het maximum: VCC schakelt kachels terug.": "The house uses more than the maximum: VCC is stepping heaters down.",
  "Huis vol: 1 kachel wacht op stroom.": "House full: 1 heater is waiting for power.",
  "Huis vol: {} kachels wachten op stroom.": "House full: {} heaters are waiting for power.",
  "1 kachel wacht omdat zijn ruimte vol zit.": "1 heater is waiting because its room is full.",
  "{} kachels wachten omdat hun ruimte vol zit.": "{} heaters are waiting because their room is full.",
  "Genoeg stroom: geen kachel wordt tegengehouden.": "Enough power: no heater is held back.",
  "Een volle balk is een derde van het huismaximum.": "A full bar is one third of the house maximum.",
  "Balken ten opzichte van de zwaarste fase.": "Bars relative to the heaviest phase.",
  "Buitentemperatuur geeft geen waarde": "Outdoor temperature gives no value",
  "Het gekozen weer of de buitensensor geeft niets. VCC rekent nu zonder buitentemperatuur en kijkt niet vooruit.": "The chosen weather or outdoor sensor gives nothing. VCC now works without an outdoor temperature and does not look ahead.",
  "Waar: controleer de sensor in Home Assistant, of kies een andere bij Instellingen → Huis → Buitentemperatuur.": "Where: check the sensor in Home Assistant, or choose another under Settings → House → Outdoor temperature.",
  "Het blijft in de stand waarin het nu staat. Zet een kachel eerst uit als hij niet meer moet verwarmen.": "It stays in the state it is in now. Turn a heater off first if it should stop heating.",
  "Geen van de kamersensoren geeft een waarde. VCC werkt nu met de temperatuur die de apparaten zelf melden; dat is minder nauwkeurig. Controleer de sensoren, of kies andere bij Sensoren.": "None of the room sensors gives a value. VCC now uses the temperature the devices report themselves, which is less accurate. Check the sensors, or choose others under Sensors.",
  "Kamersensoren niet beschikbaar": "Room sensors unavailable",
  "VCC kan dit apparaat nu niet aansturen. Controleer de voeding en de verbinding.": "VCC cannot control this device now. Check its power and connection.",
  "Niet bereikbaar.": "Not reachable.",
  "% van vol vermogen": "% of full power",
  "In deze ruimte zit alleen een radiator zonder kraan. VCC regelt hier niets en leert niets; de radiator wordt warm zodra de CV draait.": "This room has only a radiator without a valve. VCC controls and learns nothing here; the radiator gets warm whenever the boiler runs.",
  "P1-meter geeft geen waarde": "P1 meter gives no reading",
  "VCC heeft al twee minuten niets van de meter gehoord. Het telt nu alleen de eigen kachels mee, niet de rest van het huis.": "VCC has heard nothing from the meter for two minutes. It now counts only its own heaters, not the rest of the house.",
  "Waar: controleer de meter in Home Assistant, of kies een andere bij Instellingen → Huis → P1-meter.": "Where: check the meter in Home Assistant, or pick another under Settings → House → P1 meter.",
  "Het nieuwe doel is meteen weer op {} gezet. Iets anders bepaalt het doel van deze kamer, bijvoorbeeld het schema of kinderslot van Smart Heating Control. Pas het daar aan.": "The new target was put straight back to {}. Something else decides this room's target, for example the schedule or child lock of Smart Heating Control. Change it there.",
  "De gemeten waarde staat ingevuld; stel hem nog bij als je het beter weet en neem hem dan over.": "The measured value is filled in; adjust it if you know better, then take it over.",
  "Voor een hoge betrouwbaarheid zijn minstens 3 cycli nodig.": "High reliability needs at least 3 cycles.",
  "1 cyclus telt mee": "1 cycle counts",
  "{} cycli tellen mee": "{} cycles count",
  "onderling {}% verschil": "{}% apart from each other",
  "tijdens Aan {}% van de tijd vlak": "steady for {}% of the time while on",
  "Voor een hoge betrouwbaarheid zijn 3 cycli nodig, hooguit 10% verschil en 85% vlak.": "High reliability needs 3 cycles, at most 10% apart and 85% steady.",
  "het apparaat meldde ook een andere stand": "the device also reported another stage",
  "1 periode": "1 period",
  "1 bruikbare periode geleerd": "1 usable period learned",
  "niet meegeteld: buiten het verwachte venster": "not counted: outside the expected window",
  "door jou uitgezet": "switched off by you",
  "door jou aangezet": "switched on by you",
  "{}% vlak": "{}% steady",
  "Slepen: inzoomen": "Drag: zoom in",
  "Slepen: wegknippen": "Drag: cut out",
  "Slepen: basisverbruik": "Drag: base load",
  "Sleep over een blok en laat los op de hoogte van het verbruik zonder dit apparaat. Een tik geldt voor die ene cyclus.": "Drag across a block and let go at the level of the consumption without this device. A tap applies to that one cycle.",
  "Basis {} W van {} tot {} s": "Base {} W from {} to {} s",
  "Basisverbruik (telt niet mee)": "Base load (left out)",
  "Alles": "All",
  "Alles tonen": "Show all",
  "Na de meting kun je stukken wegknippen.": "After the measurement you can cut pieces out.",
  "Sleep over een stuk dat niet klopt (er ging bijvoorbeeld een koelkast aan); de uitkomst rekent meteen opnieuw.": "Drag over a piece that is not right (a fridge switched on, say); the result is worked out again at once.",
  "Geknipt {} tot {} s": "Cut {} to {} s",
  "Let op: bij {} meldde het apparaat ook stand {}. Meet die stand opnieuw.": "Note: during {} the device also reported level {}. Measure that level again.",
  "Let op: {} trekt niet meer dan {}. Klopt de stand op de kachel?": "Note: {} draws no more than {}. Is the level on the heater right?",
  "Het apparaat meldde de hele meting zelf deze stand.": "The device itself reported this level for the whole measurement.",
  "Tijdens Aan schommelt het verbruik: waarschijnlijk liep er iets anders mee. Knip dat stuk weg of meet opnieuw.": "The use wobbles while on: something else was probably running. Cut that piece out or measure again.",
  "Alle cycli staan uit: zet er minstens een weer aan.": "All cycles are off: switch at least one back on.",
  "Er is geen afgeronde meting om opnieuw te berekenen: meet opnieuw.": "There is no finished measurement to work out again: measure again.",
  "betrouwbaarheid": "reliability",
  "Typeplaatje: vermogen (W)": "Type plate: power (W)",
  "Marge van het venster (%)": "Window margin (%)",
  "Staat er op het typeplaatje bijvoorbeeld 1000 W, vul dat in: dan tellen alleen cycli mee die daarbij passen. Niet verplicht: leeg meet alles gewoon, zonder venster.": "If the type plate says 1000 W, for instance, fill that in: only cycles that fit it then count. Optional: left empty, everything is measured as usual, without a window.",
  "Verwacht {} W; een cyclus telt mee van {} tot {} W.": "Expected {} W; a cycle counts from {} to {} W.",
  "Weggelaten cycli: {}.": "Cycles left out: {}.",
  "die vielen buiten het verwachte venster.": "they fell outside the expected window.",
  "die week sterk af, waarschijnlijk schakelde er een ander apparaat mee.": "they differed strongly, another appliance probably switched along.",
  "Geen enkele cyclus valt binnen het verwachte venster: controleer het typeplaatje en de stand.": "Not a single cycle falls within the expected window: check the type plate and the level.",
  "Voor een zekerder getal: neem Aan en Uit minstens {} s.": "For a more certain number: make On and Off at least {} s.",
  "De meter loopt ongeveer {} s achter op het schakelen; daar is in de uitkomst en de grafiek rekening mee gehouden.": "The meter lags about {} s behind the switching; the result and the chart allow for that.",
  "Gemeten per cyclus": "Measured per cycle",
  "Verwacht venster": "Expected window",
  "Cyclus": "Cycle",
  "aan van": "on from",
  "tot": "to",
  "meegeteld": "counted",
  "niet meegeteld: week sterk af van de andere cycli, waarschijnlijk schakelde er een ander apparaat mee": "not counted: differs strongly from the other cycles, probably another device switched on too",
  "Vermogensinstellingen": "Power settings",
  "Neem over als Hoog": "Take over as High",
  "Neem over als": "Take over as",
  "Meet eerst een stand om over te nemen.": "Measure a stand first to take it over.",
  "SAT staat uit": "SAT is off", "er ontbreekt een meting": "a measurement is missing", "raam open": "window open",
  "warm water gaat voor": "hot water goes first", "alle kranen dicht": "all valves closed",
  "Stel eerst Vermogen op Hoog in": "Set Power on High first",
  "Neem eerst Hoog over: Laag en Midden worden als percentage van Hoog bewaard.": "Take over High first: Low and Medium are stored as a percentage of High.",
  "Terugzetten per (seconden)": "Restore every (seconds)",
  "Andere kachels uit tijdens de meting (daarna weer terug)": "Other heaters off during the measurement (back on afterwards)",
  "Alle standen na elkaar meten": "Measure all stands one after another",
  "Nog geen gemeten stand.": "No stand measured yet.",
  "Vermogentest": "Power test",
  "Vermogen per apparaat meten": "Measure power per device",
  "Vermogen van elektrische apparaten en Euroms meten": "Measure the power of electric heaters and Euroms",
  "Grafiek van het huisverbruik": "Chart of house consumption",
  "Huisverbruik (P1-meter)": "House consumption (P1 meter)",
  "Apparaat aan": "Device on",
  "Nog geen meting.": "No measurement yet.",
  "Nog geen schakeling.": "No switching yet.",
  "vanaf": "from",
  "Huisverbruik tijdens de meting": "House consumption during the measurement",
  "Wat het apparaat deed": "What the device did",
  "Uitkomst": "Outcome",
  "Nog geen uitkomst.": "No outcome yet.",
  "Bedien-opties": "Control options",
  "Standen van de Euroms: kies de stand die u test. De uitkomst hoort bij die stand.": "Euroms stands: choose the stand you want to test. The outcome belongs to that stand.",
  "Elektrische kachel: aan en uit. Automatisch schakelt VCC in cycli; handmatig schakelt u zelf.": "Electric heater: on and off. Automatic switches VCC in cycles; manual you switch yourself.",
  "Geen standen gevonden.": "No stands found.",
  "VCC vermogentest": "VCC power test",
  "Test wat een elektrisch apparaat of een Euroms werkelijk gebruikt, met de P1-meter van het huis. Het apparaat moet op Uit staan. De uitkomst past VCC nergens zelf toe: u kiest dat hier.": "Test what an electric heater or a Euroms really uses, with the house P1 meter. The device must be off. VCC never applies the outcome itself: you choose that here.",
  "Geen elektrische apparaten of Euroms gevonden.": "No electric heaters or Euroms found.",
  "Stap 1: zet het apparaat op Uit. Stap 2: kies hoe u meet.": "Step 1: set the device to Off. Step 2: choose how to measure.",
  "Let op: zet de andere kachels in het huis uit tijdens de meting; anders schommelt het huisvermogen en klopt de uitkomst niet.": "Note: switch the other heaters in the house off during the measurement; otherwise the house load fluctuates and the result will not be right.",
  "Zet het apparaat met de knoppen Aan en Uit op de tijd die u wilt. Stop daarna om de uitkomst te zien.": "Set the device with the On and Off buttons for the time you want. Then stop to see the result.",
  "VCC schakelt het apparaat zelf in de gekozen cycli. Dit duurt even.": "VCC switches the device itself in the chosen cycles. This takes a while.",
  "Omzetten naar CV-thermostaat": "Convert to CV thermostat",
  "Omzetten naar radiator zonder kraan": "Convert to radiator without valve",
  "Omzetten naar radiator zonder kraan…": "Convert to radiator without valve…",
  "Maakt er een radiator zonder kraan van in dezelfde ruimte. Het apparaat verdwijnt uit VCC, net als bij verwijderen.": "Makes it a radiator without valve in the same room. The device leaves VCC, just as with removing.",
  "Omzetten…": "Converting…",
  "Dit apparaat hoort bij geen ruimte; een radiator zonder kraan hoort in een ruimte.": "This device has no room; a radiator without valve belongs in a room.",
  "{} omzetten naar een radiator zonder kraan?": "Convert {} to a radiator without valve?",
  "VCC stopt met regelen en wist de instellingen, het geleerde en het regelpad van dit apparaat. In de ruimte blijft een radiator zonder kraan met deze naam staan.": "VCC stops controlling and erases the settings, the learned values and the control path of this device. A radiator without valve with this name stays in the room.",
  "Niet omzetten": "Do not convert",
  "Ja, omzetten": "Yes, convert",
  "Omgezet naar radiator zonder kraan: {}.": "Converted to radiator without valve: {}.",
  "Deze radiator zonder kraan ({}) wordt een CV-thermostaat. Zodra het apparaat is toegevoegd, verdwijnt de naam uit de ruimte.": "This radiator without valve ({}) becomes a CV thermostat. Once the device is added, the name leaves the room.",
  "Stand van het apparaat overgenomen": "Device state taken over",
  "Niets aan de hand": "Nothing going on",
  "Wacht tot het apparaat bereikbaar is": "Waiting for the device to respond",
  "Kachel niet beschikbaar": "Heater unavailable",
  "Kachel weer beschikbaar: opnieuw synchroniseren": "Heater available again: resynchronizing",
  "Uit: de VCC-thermostaat staat uit": "Off: the VCC thermostat is off",
  "Lerende regeling: {}, plan {}": "Learning control: {}, plan {}",
  "Lerende regeling: {} ({} %, plan {})": "Learning control: {} ({} %, plan {})",
  "Lerende regeling: {}": "Learning control: {}",
  "Eigen commando teruggemeld ({}), genegeerd": "Own command reported back ({}), ignored", "instelpunt {} °C": "setpoint {} °C", "ventilatorstand {}": "fan {}", "kachel uit": "heater off", "werkstand {}": "mode {}", "voorkeurstand {}": "preset {}",
  "Geschat vandaag: {} kWh.": "Estimated today: {} kWh.",
  "Verbruik (geschat)": "Use (estimated)",
  "Minder tonen": "Show less",
  "Nog {} ruimtes ▾": "{} more rooms ▾",
  "Nog {} apparaten ▾": "{} more devices ▾",
  "Verdeling over de apparaten": "Split over the devices",
  "apparaten": "devices",
  "Vergelijk": "Compare",
  "Gemiddelde ruimte": "Average room",
  "nog geen gegevens": "no data yet",
  "Per apparaat is er alleen voor vandaag.": "Per device there is only today.",
  "Oplossen: laad de pagina vers. Blijft dit staan, herstart dan Home Assistant.": "Fix: load the page afresh. If this stays, restart Home Assistant.",
  "Pagina vers laden": "Load page afresh",
  "Energie per m³ gas": "Energy per m³ of gas",
  "Om gas en stroom bij elkaar op te tellen. Standaard 9,8 (Nederlands aardgas); op je jaarafrekening staat de calorische waarde.": "To add gas and electricity together. Default 9.8 (Dutch natural gas); your annual bill shows the calorific value.",
  "De verdeling over de ruimtes is een schatting. 1 m³ gas telt als {} kWh.": "The split over the rooms is an estimate. 1 m³ of gas counts as {} kWh.",
  "Koppel een gasmeter bij Huis > Instellingen om het gas per ruimte te zien.": "Link a gas meter under House > Settings to see the gas per room.",
  "Hier is geen verwarming die VCC telt.": "There is no heating here that VCC counts.",
  "Aandeel van het huis": "Share of the house",
  "De verdeling over de ruimtes is een schatting.": "The split over the rooms is an estimate.",
  "Gisteren tot dit tijdstip": "Yesterday up to this time",
  "De periode ervoor": "The period before",
  "Grootste verbruiker": "Largest user",
  "Gas per 100 liter niet ingesteld": "Gas per 100 liters not set",
  "VCC weet niet hoeveel gas het warme water kost. Warm water telt dan mee als verwarmen, en de gassensoren voor verwarmen en tapwater blijven leeg.": "VCC does not know how much gas the hot water takes. Hot water then counts as heating, and the gas sensors for heating and hot water stay empty.",
  "Waar: Instellingen → Huis → Gas → Gas per 100 liter warm water.": "Where: Settings → House → Gas → Gas per 100 liters of hot water.",
  "Gas per 100 liter warm water (m³)": "Gas per 100 liters of hot water (m³)",
  "Een ruimte gebruikt het meeste": "One room uses the most",
  "Waar: Huis → Energie.": "Where: House → Energy.",
  "Deze ruimte gebruikte vandaag ongeveer {}% van alle verwarming. Klopt dat niet met wat je verwacht, kijk dan naar het doel, een open raam of de sensor.": "This room used about {}% of all heating today. If that is not what you expect, look at its target, an open window or the sensor.",
  "Verdeling van het verbruik": "Split of the use",
  "Gebruikt een ruimte vandaag meer dan de helft van de verwarming.": "Does one room use more than half of today's heating.",
  "Kijk bij die ruimte of het doel, een open raam of de sensor klopt.": "Check that room's target, an open window or the sensor.",
  "{} dagen": "{} days",
  "De geschiedenis kon niet worden gelezen.": "The history could not be read.",
  "Kies van en tot, en daarna Toepassen.": "Choose from and to, then Apply.",
  "Tapwater: {} gas.": "Hot water: {} of gas.",
  "Er is geschiedenis vanaf het moment dat deze sensoren zijn gemaakt.": "There is history from the moment these sensors were made.",
  "Niets geteld in deze periode.": "Nothing counted in this period.",
  "In deze periode (geschat)": "In this period (estimated)",
  "Rest van het huis nu: {}.": "Rest of the house now: {}.",
  "Tot nu toe (geschat)": "So far (estimated)",
  "Verwacht tot middernacht": "Expected by midnight",
  "Verwarming: gas en stroom": "Heating: gas and electricity",
  "Verdeling over de ruimtes": "Split over the rooms",
  "ruimtes": "rooms",
  "De verwachting volgt na een half uur tellen.": "The forecast appears after half an hour of counting.",
  "Vol is al geteld, gestreept komt er naar verwachting nog bij, volgens het verbruik van vandaag en de warmtevraag met het weer.": "Solid is what is counted, striped is what is still expected, from today's use and the heat demand with the weather.",
  "Gas voor verwarmen": "Gas for heating",
  "Gas voor tapwater": "Gas for hot water",
  "Vandaag nog niets geteld.": "Nothing counted yet today.",
  "Niet verdeeld": "Not divided",
  "Per ruimte": "Per room",
  "Geschat vandaag: {} m³ gas.": "Estimated today: {} m³ of gas.",
  "Gas vandaag": "Gas today",
  "Gas voor verwarmen vandaag (geschat)": "Gas for heating today (estimated)",
  "Meeste gas vandaag": "Most gas today",
  "{} nu": "{} now",
  "Vermogen nu": "Power now",
  "Vandaag": "Today",
  "Grootste verbruiker vandaag": "Largest user today",
  "Vandaag samen (geschat)": "Today together (estimated)",
  "Meest verbruikt vandaag": "Most used today",
  "Geschat vandaag: {} kWh (nog maar {} uur gemeten).": "Estimated today: {} kWh (only {} hours measured so far).",
  "Nog niet ver genoeg onder het doel om aan te gaan": "Not far enough below target to restart yet",
  "Uit: geen vermogen over binnen de vermogensgrens": "Off: no power left within the power limit",
  "Geen vermogen over binnen de vermogensgrens.": "No power left within the power limit.",
  "Staat uit: handmatige stand Uit.": "Off: manual stage is Off.",
  "Staat uit: de VCC-thermostaat staat uit.": "Off: the VCC thermostat is off.",
  "Gevraagd {} % = mix van band {} % en geleerd {} % bij {} %": "Requested {} % = mix of band {} % and learned {} % at {} %",
  "Vermogensgrens: {} -> {}": "Power limit: {} -> {}",
  "Kies de ruimte waar deze radiator hangt.": "Choose the room this radiator hangs in.",
  "Kies de ruimte waar deze radiator hangt, of maak een nieuwe ruimte.": "Choose the room this radiator hangs in, or make a new room.",
  "Geef de naam van de nieuwe ruimte.": "Give the name of the new room.",
  "Menu": "Menu",
  "Huisgrens overschreden: {} W van {} W": "House limit exceeded: {} W of {} W",
  "Kamer {}": "Room {}",
  "Niet gevonden in deze installatie: {}": "Not found in this installation: {}",
  "Samen met {}": "Together with {}",
  "Toevoegen als {}": "Add as {}",
  "{} tot {} °C buiten: {} periodes": "{} to {} °C outside: {} periods",
  "+{} van +{}": "+{} of +{}",
  "Grafieken": "Charts",
  "Radiatorkraan": "Radiator valve",
  "Regelpad": "Control path",
  "Optimalisatie": "Optimisation",
  "7 dagen": "7 days",
  "Aan: VCC blijft doorlopend leren van je kamer; oudere metingen tellen na een week nog half mee. Zet uit om het geleerde te bevriezen.": "On: VCC keeps learning your room continuously; older measurements still count half after a week. Turn off to freeze what has been learned.",
  "Algemeen": "General",
  "Algemeen: geldt voor alle kachels": "General: applies to all heaters",
  "Alle instellingen in een lijst": "All settings in a list",
  "Alle instellingen staan ook in een lijst hieronder.": "All settings are also listed below.",
  "Alle standen gekalibreerd": "All stages calibrated",
  "Alleen een beheerder kan dit.": "Only an administrator can do this.",
  "Als de kachel lang genoeg in dezelfde stand staat, ongeveer drie keer de naijltijd, is de meter in de kachel op temperatuur: dan is ongeveer 95 % van het verschil bereikt. Het verschil tussen de kachel en de kamersensor op dat moment is één meting.": "If the heater has stayed in the same stage long enough, about three times the lag time, the meter in the heater has reached temperature: then about 95 % of the difference has been reached. The difference between the heater and the room sensor at that moment is one measurement.",
  "Altijd uit": "Always off",
  "Basisvermogen": "Base power",
  "Basisvermogen = verliesgetal × (doel − buiten). Geleerd uit rustige periodes van 30 minuten. Grenzen: 0 tot 100%.": "Base power = loss factor × (target − outside). Learned from quiet periods of 30 minutes. Limits: 0 to 100%.",
  "Basisvermogen: verliesgetal per buitentemperatuur": "Base power: loss factor per outdoor temperature",
  "Berekening": "Calculation",
  "Beslissingen": "Decisions",
  "Bevestiging kachel": "Heater confirmation",
  "Bijsturing": "Correction",
  "Blokplan": "Block plan",
  "Buiten is minstens 3 °C kouder dan binnen, anders is het verschil te klein om te rekenen.": "Outside is at least 3 °C colder than inside, otherwise the difference is too small to calculate with.",
  "Buitensensor": "Outdoor sensor",
  "Buitensensor (daarna)": "Outdoor sensor (then)",
  "Buitensensor opgeslagen": "Outdoor sensor saved",
  "CV-overzicht": "CV overview",
  "Cijfers per stand": "Figures per stage",
  "Data": "Data",
  "De balk onder het vermogen laat zien hoeveel het geleerde van deze kachel meebeslist naast de standen (de ingrijpfactor).": "The bar below the power shows how much the learned part of this heater helps decide alongside the stages (the intervention factor).",
  "De kachel is nu niet bereikbaar. VCC stuurt niets tot hij terug is.": "The heater is not reachable right now. VCC sends nothing until it is back.",
  "De kachel meet vaak veel te warm: het vangnet greep in of de correctie zat aan de grens. Plaats een tweede sensor in de kamer, op ooghoogte en uit de buurt van de kachel; dan regelt VCC op die sensor.": "The heater often measures much too warm: the safety net stepped in or the correction hit its limit. Place a second sensor in the room, at eye level and away from the heater; then VCC controls on that sensor.",
  "De kamer verandert minder dan 0,2 °C per uur. Bij opwarmen of afkoelen gaat warmte in de muren zitten of komt eruit, dan klopt de som niet.": "The room changes less than 0.2 °C per hour. When warming or cooling, heat goes into or comes out of the walls and the sum does not add up.",
  "De lerende regelaar zit nog niet in deze versie. Zodra hij er is, zie je hier wat VCC leert.": "The learning controller is not in this version yet. Once it is, you will see here what VCC learns.",
  "De mix van bandadvies en lerend advies. Kiezen de banden uit, dan blijft de kachel uit.": "The mix of band advice and learned advice. If the bands choose off, the heater stays off.",
  "De ruimte is het gebied in Home Assistant, net als bij Apparaten. Nieuwe ruimtes maak je in Home Assistant onder Instellingen, Gebieden.": "The room is the area in Home Assistant, as with Devices. You create new rooms in Home Assistant under Settings, Areas.",
  "De stand die naar de kachel gaat.": "The stage that is sent to the heater.",
  "De temperatuur die de kachel zelf meldt. Die sensor zit bij de kachel en leest hoger dan de kamer zolang de kachel aan staat.": "The temperature the heater reports itself. That sensor sits at the heater and reads higher than the room while the heater is on.",
  "De temperatuur waarop VCC regelt.": "The temperature VCC controls to.",
  "De thermostaat staat uit.": "The thermostat is off.",
  "De thermostaat staat uit. De kachel blijft uit tot de thermostaat weer op Automatisch gaat.": "The thermostat is off. The heater stays off until the thermostat is back on Automatic.",
  "Deel van het volle vermogen van de kachel, nu nodig om op temperatuur te komen of te blijven.": "Share of the heater's full power, now needed to reach or stay at temperature.",
  "Deel van het volle vermogen van de kachels samen, nu nodig om op temperatuur te komen of te blijven.": "Share of the heaters' full power together, now needed to reach or stay at temperature.",
  "Details bij Leren → Kachelmodel": "Details under Learning → Heater model",
  "Deze kachel: vermogen, te warm gemeten, ingrijpfactor en grens": "This heater: power, measured too warm, intervention factor and limit",
  "Deze stap opslaan": "Save this step",
  "Dit is niet alleen het warmteverlies: ook de kamer die nog opwarmt telt mee. Dikkere pijlen naar buiten tonen hoeveel warmte er nu wegstroomt; de grafiek staat onder Leren.": "This is not only the heat loss: the room that is still warming up counts too. Thicker arrows outward show how much heat is leaving now; the chart is under Learning.",
  "Doel en waarschuwingen": "Target and warnings",
  "Doel ingesteld via de thermostaat (SHC)": "Target set via the thermostat (SHC)",
  "Doel van de thermostaat": "Target of the thermostat",
  "Door": "Through",
  "Doorleren staat aan: VCC leert doorlopend bij, niet eenmalig. Nieuwe metingen tellen het zwaarst; na een week telt een meting nog half.": "Keep learning is on: VCC keeps learning continuously, not once. New measurements count the most; after a week a measurement counts half.",
  "Doorleren staat uit: VCC leert niets bij en gebruikt wat het al weet. Aanzetten kan bij Bediening.": "Keep learning is off: VCC learns nothing new and uses what it already knows. You can turn it on under Control.",
  "Doorsnede van de kamer met kachels, kamertemperatuur en buiten": "Cross-section of the room with heaters, room temperature and outside",
  "Download als JSON voor diagnose": "Download as JSON for diagnosis",
  "Een periode van een week geleden telt nog voor de helft. Heeft VCC voor een buitentemperatuur nog niets, dan neemt het het gemiddelde van de andere.": "A period from a week ago still counts for half. If VCC has nothing yet for an outdoor temperature, it takes the average of the others.",
  "Een sensor zonder waarde valt weg en de andere gewichten schalen mee.": "A sensor without a value drops out and the other weights scale along.",
  "Een stand die je zelf kiest gaat voor op de regeling, tot hij verloopt.": "A stage you choose yourself takes priority over the control, until it expires.",
  "Een weerdienst, bijvoorbeeld Buienradar. Leeg = gebruikt de huisinstelling hieronder.": "A weather service, for example Buienradar. Empty = uses the house setting below.",
  "Eerdere verwachtingen": "Earlier expectations",
  "Effect: VCC kijkt alleen mee en leert; de bandregeling kiest de stand.": "Effect: VCC only observes and learns; the band control chooses the stage.",
  "Effect: VCC trekt niets af en neemt de kachelmeting als kamer.": "Effect: VCC subtracts nothing and takes the heater measurement as the room.",
  "Effect: een stand die je zelf kiest blijft staan tot je hem verandert.": "Effect: a stage you choose yourself stays until you change it.",
  "Effect: geen trage correctie.": "Effect: no slow correction.",
  "Effect: het vangnet staat uit.": "Effect: the safety net is off.",
  "Eigen periode": "Custom period",
  "Elke nieuwe stand wordt meteen gestuurd.": "Every new stage is sent immediately.",
  "Elke wijziging werkt meteen en komt in het Regelpad.": "Every change takes effect immediately and appears in the Control path.",
  "Er is een melding": "There is a notice",
  "Er is geen buitentemperatuur. Kies een weerbron, dan kan VCC leren hoeveel warmte je kamer verliest.": "There is no outdoor temperature. Choose a weather source, so VCC can learn how much heat your room loses.",
  "Er is geen kamersensor, dus VCC kan niet nameten hoeveel de kachel te warm meet en gebruikt de ingestelde waarden. Voeg een kamersensor toe op het tabblad Sensoren voor een betrouwbare kamertemperatuur.": "There is no room sensor, so VCC cannot measure how much the heater reads too warm and uses the set values. Add a room sensor on the Sensors tab for a reliable room temperature.",
  "Er is geen minimum. Zonder iets geleerd gaat VCC ervan uit dat Laag de kamer op 18 °C houdt bij 8 °C buiten (de stippellijn). Eén rustig half uur weegt al twee keer zo zwaar als die aanname, dus na één periode telt het geleerde voor twee derde.": "There is no minimum. Without anything learned, VCC assumes that Low keeps the room at 18 °C at 8 °C outside (the dotted line). One quiet half hour already weighs twice as much as that assumption, so after one period the learned part counts for two thirds.",
  "Er telt geen kamersensor mee. VCC schat de kamer dan uit de meting van de kachel zelf, die warmer is dan de kamer. Een kamersensor maakt de regeling veel beter.": "No room sensor counts. VCC then estimates the room from the heater's own measurement, which is warmer than the room. A room sensor makes the control much better.",
  "Er zijn geen waarschuwingen: SHC en VCC werken goed samen.": "There are no warnings: SHC and VCC work well together.",
  "Export": "Export",
  "Extra vermogen voor het huidige tekort.": "Extra power for the current shortfall.",
  "Eén meting kan toevallig mis zijn, door een open deur of zon op de sensor. Vanaf 3 metingen vertrouwt VCC het gemiddelde; elke nieuwe meting telt daarna voor een vijfde mee.": "One measurement can be wrong by chance, for example because of an open door or sun on the sensor. From 3 measurements VCC trusts the average; every new measurement then counts for a fifth.",
  "Gebruikt": "Used",
  "Gebruikt als de weerbron geen waarde heeft": "Used when the weather source has no value",
  "Gecorrigeerd": "Corrected",
  "Geen andere warmtebron. Wordt de kamer warmer terwijl de kachel uit staat (cv, zon, koken), dan pauzeert VCC een uur.": "No other heat source. If the room gets warmer while the heater is off (central heating, sun, cooking), VCC pauses for an hour.",
  "Geen beslissingen met dit filter in deze periode.": "No decisions with this filter in this period.",
  "Geen blokken: stand direct uit het bandadvies": "No blocks: stage directly from the band advice",
  "Geen buitenbron: één basisvermogen voor alle weer": "No outdoor source: one base power for all weather",
  "Geen handmatige stand": "No manual stage",
  "Geen kamersensor: VCC gebruikt de ingestelde waarden.": "No room sensor: VCC uses the set values.",
  "Geen kamersensoren. VCC schat de kamer uit de kachelmeting min wat de kachel te warm meet.": "No room sensors. VCC estimates the room from the heater measurement minus what the heater reads too warm.",
  "Geen virtuele thermostaat gevonden.": "No virtual thermostat found.",
  "Geen, gebruik de huisinstelling": "None, use the house setting",
  "Gekozen stand": "Chosen stage",
  "Geleerd uit": "Learned off",
  "Geleerd uit uitschakelmomenten": "Learned from switch-off moments",
  "Geleerd vermogen dat het doel vasthoudt bij deze buitentemperatuur.": "Learned power that holds the target at this outdoor temperature.",
  "Geleerd, per 2 °C buiten": "Learned, per 2 °C outside",
  "Geleerde waarden gewist.": "Learned values cleared.",
  "Gewicht": "Weight",
  "Gewicht is relatief, geen percentage: een sensor met gewicht 2 telt twee keer zo zwaar als een met gewicht 1, ongeacht het getal zelf. De kolom Aandeel toont hoeveel procent elke sensor nu echt meetelt. Correctie: een vaste plus of min als een sensor te hoog of te laag meet.": "Weight is relative, not a percentage: a sensor with weight 2 counts twice as heavily as one with weight 1, regardless of the number itself. The Share column shows what percentage each sensor really counts now. Correction: a fixed plus or minus if a sensor measures too high or too low.",
  "Gewogen waarde van deze kamersensor(en). Gewicht en correctie pas je aan onder Sensoren.": "Weighted value of this room sensor(s). You change weight and correction under Sensors.",
  "Herstellen vervangt de huidige instellingen en geleerde data van deze kachel door die uit het bestand, en herlaadt de kachel. VCC controleert het bestand eerst (versie, integratie, elke waarde); klopt er iets niet, dan verandert er niets.": "Restore replaces the current settings and learned data of this heater with those from the file, and reloads the heater. VCC checks the file first (version, integration, every value); if anything is wrong, nothing changes.",
  "Het Regelpad laat zien wat VCC verwachtte en wat er echt gebeurde, en elke keuze die VCC maakte.": "The Control path shows what VCC expected and what actually happened, and every choice VCC made.",
  "Het begin ligt in de toekomst.": "The start is in the future.",
  "Het begin moet voor het eind liggen.": "The start must be before the end.",
  "Het doel is bereikt.": "The target has been reached.",
  "Het geleerde stuurt nog niet mee: VCC kijkt alleen mee. Zet de ingrijpfactor hoger als je het wilt laten meesturen.": "The learned part does not help control yet: VCC only observes. Raise the intervention factor if you want it to help.",
  "Het geleerde stuurt nu mee bij het kiezen van de stand.": "The learned part now helps choose the stage.",
  "Het geleerde telt nog niet mee (ingrijpfactor 0 %), VCC kijkt alleen mee.": "The learned part does not count yet (intervention factor 0 %), VCC only observes.",
  "Het is warm genoeg, daarom staat de kachel uit.": "It is warm enough, so the heater is off.",
  "Het plaatje toont het gemiddelde van de kachels.": "The picture shows the average of the heaters.",
  "Het vangnet is nu actief: de kachelmeting zit al op het doel, dus VCC bouwt de correctie af en gaat uit van de kachelmeting.": "The safety net is now active: the heater measurement is already at the target, so VCC reduces the correction and relies on the heater measurement.",
  "Hoog moet bij meer graden te koud beginnen dan Midden.": "High must start at more degrees too cold than Medium.",
  "Historie laden…": "Loading history…",
  "Hoe kouder buiten, hoe meer warmte de kamer verliest. VCC leert dat per 2 °C buitentemperatuur.": "The colder outside, the more heat the room loses. VCC learns that per 2 °C of outdoor temperature.",
  "Hoeveel de kachel te warm meet, is nog niet geleerd; daarvoor is een kamersensor nodig en moet de kachel een tijd op dezelfde stand draaien.": "How much the heater reads too warm has not been learned yet; that needs a room sensor and the heater must run on the same stage for a while.",
  "Hoeveel de kachelmeting boven de kamer ligt. Bouwt op als de kachel aan staat en zakt in ongeveer 20 tot 30 minuten weg na uitzetten.": "How much the heater measurement is above the room. It builds up while the heater is on and fades in about 20 to 30 minutes after switching off.",
  "Hoeveel graden de kamer onder het doel zit. Negatief is te warm.": "How many degrees the room is below the target. Negative is too warm.",
  "Hoeveel het lerend advies meetelt. 0% is alleen de bandregeling, 100% alleen de lerende regeling.": "How much the learned advice counts. 0% is only the band control, 100% only the learning control.",
  "Huis-buitensensor opgeslagen": "House outdoor sensor saved",
  "Huis-maximum vermogen opgeslagen": "House maximum power saved",
  "Huis-weerbron opgeslagen": "House weather source saved",
  "Huisinstelling: gebruikt door elk apparaat hierboven dat zelf geen weerbron of buitensensor instelt (één buitentemperatuur voor het hele huis).": "House setting: used by every device above that does not set its own weather source or outdoor sensor (one outdoor temperature for the whole house).",
  "In de grafiek is Kamer (echt) wat er gebeurde, Verwachting nu wat VCC voor het komende uur verwacht, en zijn de grijze stippellijnen eerdere verwachtingen.": "In the chart, Room (actual) is what happened, Expectation now what VCC expects for the coming hour, and the grey dotted lines are earlier expectations.",
  "Ingesteld": "Set",
  "Instellen doe je bij Instellingen, onder deze kachel.": "You set this under Settings, below this heater.",
  "Instellingen": "Settings",
  "Instellingen-backup: de instellingen van deze kachel, de kamer- en buitenbron en wat VCC heeft geleerd, als één bestand: handig voor als je de kachel opnieuw instelt, of straks overzet. De geleerde waarden van de kachel zelf (verliesgetal, te warm gemeten) zitten erin; de Regelpad-geschiedenis niet.": "Settings backup: the settings of this heater, the room and outdoor source and what VCC has learned, as one file: handy if you set the heater up again, or move it later. The learned values of the heater itself (loss factor, measured too warm) are included; the Control path history is not.",
  "Je hebt een kamersensor: VCC meet zelf hoeveel de kachel te warm meet als de kachel ruim een uur op dezelfde stand staat, en gebruikt de gemeten waarde vanaf 3 metingen.": "You have a room sensor: VCC measures for itself how much the heater reads too warm when the heater has been on the same stage for well over an hour, and uses the measured value from 3 measurements.",
  "Je kunt de instellingen bekijken. Alleen een beheerder kan ze wijzigen.": "You can view the settings. Only an administrator can change them.",
  "Je kunt de sensoren bekijken. Alleen een beheerder kan ze wijzigen.": "You can view the sensors. Only an administrator can change them.",
  "Kachel onbereikbaar": "Heater unreachable",
  "Kachel:": "Heater:",
  "Kachelapparaat": "Heater device",
  "Kachelmodel": "Heater model",
  "Kachels": "Heaters",
  "Kalibratie (kamersensor)": "Calibration (room sensor)",
  "Kalibratie gewist.": "Calibration cleared.",
  "Kamer volgens deze kachel": "Room according to this heater",
  "Kamer, actueel": "Room, current",
  "Kamer, geschat": "Room, estimated",
  "Kamersensor aanwezig: VCC meet zelf na.": "Room sensor present: VCC measures for itself.",
  "Kies deze thermostaat in een kamer van SHC als SHC hem moet sturen.": "Choose this thermostat in a room of SHC if SHC has to control it.",
  "Kies een temperatuursensor…": "Choose a temperature sensor…",
  "Kies eerst een sensor.": "Choose a sensor first.",
  "Kiest welk geleerd basisvermogen geldt (per band van 2 °C).": "Chooses which learned base power applies (per band of 2 °C).",
  "Klik om vast te zetten": "Click to pin",
  "Koppel tijdelijk een losse sensor (Sensoren, Kamersensoren), laat elke stand ongeveer een uur draaien en haal hem weer weg. Een gekalibreerde stand telt daarna volledig mee, niet alleen het maximum, en blijft bewaard. Beter nog is een vaste tweede sensor.": "Temporarily link a loose sensor (Sensors, Room sensors), let each stage run for about an hour and remove it again. A calibrated stage then counts fully, not just the maximum, and is kept. Better still is a fixed second sensor.",
  "Koppeling": "Link",
  "Laatste keuzes van alle apparaten in deze ruimte, nieuwste eerst": "Latest choices of all devices in this room, newest first",
  "Leerdata wissen": "Clear learning data",
  "Leerstatus": "Learning status",
  "Lerend advies": "Learned advice",
  "Lerende regelaar nog niet actief, gebruikt: bandadvies": "Learning controller not active yet, uses: band advice",
  "Let op: Laag moet lager zijn dan Midden.": "Note: Low must be lower than Medium.",
  "Let op: de drempel voor Hoog moet hoger zijn dan die voor Midden.": "Note: the threshold for High must be higher than that for Medium.",
  "Midden moet meer vermogen hebben dan Laag.": "Medium must have more power than Low.",
  "Meer uitleg": "More information",
  "Meting naast schatting": "Measurement next to estimate",
  "Nog geen kachel ingesteld.": "No heater set up yet.",
  "Nog geen opdrachten vastgelegd.": "No commands recorded yet.",
  "Nog geen stand gekalibreerd": "No stage calibrated yet",
  "Nog geen verwachtingen. Zodra de lerende regelaar een kamertemperatuur en buitentemperatuur heeft, legt VCC per blok vast wat het verwacht. Die verwachtingen blijven 7 dagen staan.": "No expectations yet. As soon as the learning controller has a room and outdoor temperature, VCC records what it expects per block. Those expectations stay for 7 days.",
  "Nog geen wijzigingen vastgelegd. VCC legt ze vast vanaf deze versie, ook over herstarts heen.": "No changes recorded yet. VCC records them from this version on, also across restarts.",
  "Nog niet actief": "Not active yet",
  "Nog niet bekend hoeveel de kachel te warm meet, gebruikt: 0 °C": "Not known yet how much the heater reads too warm, uses: 0 °C",
  "Nog niets geleerd. VCC gebruikt het startgetal (4 %/°C, Laag houdt 18 °C bij 8 °C buiten).": "Nothing learned yet. VCC uses the starting value (4 %/°C, Low keeps 18 °C at 8 °C outside).",
  "Om heen en weer springen te voorkomen geldt ook Opnieuw aan vanaf en de stabiliteitsvertraging.": "To prevent jumping back and forth, Turn on again from and the stability delay also apply.",
  "Ongeveer per blok van 30 min": "Roughly per block of 30 min",
  "Op doel, kachel uit": "On target, heater off",
  "Opdracht": "Command",
  "Opdrachten aan de thermostaat": "Commands to the thermostat",
  "Opgenomen vermogen": "Power drawn",
  "Opgeslagen": "Saved",
  "Opgeslagen voor alle kachels.": "Saved for all heaters.",
  "Opgeslagen.": "Saved.",
  "Opslaan zet dit voor alle kachels. Elke wijziging werkt meteen en komt in het Regelpad.": "Save applies this to all heaters. Every change takes effect immediately and appears in the Control path.",
  "Optionele groep kamersensoren met per sensor een correctie en gewicht. Een sensor die meer dan 2 °C van de rest afwijkt telt tijdelijk niet mee.": "Optional group of room sensors, with a correction and weight per sensor. A sensor that differs more than 2 °C from the rest temporarily does not count.",
  "Per kachel: vermogen, te warm gemeten, ingrijpfactor en grens": "Per heater: power, measured too warm, intervention factor and limit",
  "Per °C binnen min buiten": "Per °C inside minus outside",
  "Regelpad-export: de geschiedenis van metingen, beslissingen en verwachtingen van deze kachel, voor diagnose of om een melding bij toe te voegen.": "Control path export: the history of measurements, decisions and expectations of this heater, for diagnosis or to attach to a report.",
  "Rekenpad nu": "Calculation path now",
  "Rekenpad openen": "Open calculation path",
  "Ruimte opgeslagen.": "Room saved.",
  "Sensorgroep": "Sensor group",
  "Sensorgroep uit, kamer = kachelmeting − te warm gemeten": "Sensor group off, room = heater measurement − measured too warm",
  "Sleep de grepen om in te zoomen": "Drag the handles to zoom in",
  "Smart Heating Control bepaalt het doel en het schema. VCC bepaalt hoe de kachel dat doel haalt en vasthoudt. VCC verandert nooit iets in SHC.": "Smart Heating Control sets the target and the schedule. VCC decides how the heater reaches and holds that target. VCC never changes anything in SHC.",
  "Startaanname": "Starting assumption",
  "Te warm gemeten": "Measured too warm",
  "Te warm gemeten nu": "Measured too warm now",
  "Te warm gemeten, ingesteld": "Measured too warm, set",
  "Te warm gemeten, nagemeten": "Measured too warm, re-measured",
  "Te warm gemeten: de meter zit in de kachel zelf en voelt de warmte van de kachel, dus terwijl hij stookt geeft hij meer aan dan de kamer echt is. Zonder kamersensor trekt VCC dit af van de kachelmeting om de kamer te schatten; klopt het niet, dan zit de geschatte kamer ernaast.": "Measured too warm: the meter sits inside the heater and senses the heater's warmth, so while it is heating it reads more than the room really is. Without a room sensor VCC subtracts this from the heater measurement to estimate the room; if that is not right, the estimated room is off.",
  "Te warm gemeten: de meter zit in de kachel zelf. Als de kachel stookt, voelt die meter de kachel en geeft hij meer aan dan de kamer echt is. VCC trekt dat eraf.": "Measured too warm: the meter sits inside the heater. When the heater is heating, that meter senses the heater and reads more than the room really is. VCC subtracts that.",
  "Te warm, kachel uit": "Too warm, heater off",
  "Temperatuur en stand": "Temperature and stage",
  "Thermostaat staat uit": "Thermostat is off",
  "Thermostaat:": "Thermostat:",
  "Tijd": "Time",
  "Uit: VCC leert niets meer bij, maar blijft gebruiken wat het al geleerd heeft.": "Off: VCC learns nothing more, but keeps using what it has already learned.",
  "Uitleg": "Explanation",
  "VCC heeft nog niets geleerd. Het leert van rustige perioden van een half uur, als de kamer stabiel is en er geen andere warmtebron is.": "VCC has not learned anything yet. It learns from quiet periods of half an hour, when the room is stable and there is no other heat source.",
  "VCC heeft nog niets van je kamer geleerd; dat gaat vanzelf als het een tijdje rustig is.": "VCC has not learned anything about your room yet; that happens by itself once it has been quiet for a while.",
  "VCC kiest zelf de stand: thermostaat aan, stand op Automatisch, geen handbediening op de kachel en Doorleren aan.": "VCC chooses the stage itself: thermostat on, stage on Automatic, no manual control on the heater and Keep learning on.",
  "VCC leert hoeveel vermogen je kamer nodig heeft bij elke buitentemperatuur, uit rustige periodes (zie Leerstatus hieronder voor het aantal).": "VCC learns how much power your room needs at each outdoor temperature, from quiet periods (see Learning status below for the count).",
  "VCC verwacht een doel, Uit of Automatisch en eventueel een handmatige stand. Een verzoek om Verwarmen telt als Automatisch.": "VCC expects a target, Off or Automatic and possibly a manual stage. A request to Heat counts as Automatic.",
  "VCC-apparaat": "VCC device",
  "Vermogen op Hoog per kachel en het ruimte-maximum (groep/zekering) staan hieronder bij elke kachel, in dezelfde Stroom-sectie.": "Power on High per heater and the room maximum (circuit/fuse) are listed below each heater, in the same Power section.",
  "Vermogen: hoe hard deze kachel stookt per stand, als deel van Hoog. Dat leert VCC niet; je stelt het in.": "Power: how hard this heater heats per stage, as a share of High. VCC does not learn that; you set it.",
  "Verschil met binnen": "Difference with inside",
  "Verwacht en gedaan": "Expected and done",
  "Voorspelfout na een uur": "Forecast error after an hour",
  "Vorige": "Previous",
  "Vul een begin en een eind in.": "Enter a start and an end.",
  "Waarden": "Values",
  "Waarom": "Why",
  "Waarom 3?": "Why 3?",
  "Waarschuwingen (24 uur)": "Warnings (24 hours)",
  "Warmte nodig per buitentemperatuur": "Heat needed per outdoor temperature",
  "Warmtevraag en aandeel per ruimte, nu en over een uur": "Heat demand and share per room, now and in an hour",
  "Wat VCC daaruit afleidt": "What VCC derives from that",
  "Wat de huidige bandregeling zou kiezen, omgerekend naar procent van Hoog (Laag 40%, Midden 60%, Hoog 100%).": "What the current band control would choose, converted to a percentage of High (Low 40%, Medium 60%, High 100%).",
  "Wat de kachel zelf terugmeldt. Wijkt die af van de gekozen stand, dan probeert VCC het opnieuw of neemt een handbediening over.": "What the heater reports back itself. If it differs from the chosen stage, VCC tries again or takes over a manual control.",
  "Wat de lerende regelaar zou vragen, zonder afronding.": "What the learning controller would ask, without rounding.",
  "Wat is een meting?": "What is a measurement?",
  "Wat is een rustige periode?": "What is a quiet period?",
  "Wat lerend zou doen bij elke ingrijpfactor": "What learning would do at each intervention factor",
  "Weerbron": "Weather source",
  "Weerbron opgeslagen": "Weather source saved",
  "Werkt kleine blijvende fouten langzaam weg en loopt terug naar het basisvermogen.": "Slowly works away small lasting errors and drifts back to the base power.",
  "Wijs een onderdeel aan of tik erop voor details.": "Point at a part or tap it for details.",
  "Wijziging": "Change",
  "Wijzigingen van doel en modus (7 dagen)": "Changes of target and mode (7 days)",
  "Wist de geleerde warmteverliezen. De kachel regelt daarna weer op de band tot er genoeg geleerd is. De kalibratie van te warm gemeten blijft staan.": "Clears the learned heat losses. The heater then controls on the band again until enough has been learned. The calibration of measured too warm stays.",
  "Zeker weten? Klik nogmaals om de kalibratie te wissen": "Are you sure? Click again to clear the calibration",
  "Zet het gevraagde vermogen om in rustige blokken van twee naburige standen.": "Turns the requested power into quiet blocks of two neighbouring stages.",
  "Zo'n half uur geeft één getal: het vermogen gedeeld door het verschil tussen binnen en buiten. VCC bewaart het bij de buitentemperatuur van dat moment, in stappen van 2 °C.": "Half an hour gives one number: the power divided by the difference between inside and outside. VCC stores it at that moment's outdoor temperature, in steps of 2 °C.",
  "Zonder buitentemperatuur kan VCC dit niet tonen.": "Without an outdoor temperature VCC cannot show this.",
  "Zonder kamersensor zou dit de schatting per kachel zijn:": "Without a room sensor this would be the estimate per heater:",
  "Zonder kamersensor?": "Without a room sensor?",
  "Zonder sensor leert VCC dit niet bij, dus de kalibratie verandert pas als je weer een sensor koppelt. Leerdata wissen laat de kalibratie staan.": "Without a sensor VCC does not learn this, so the calibration only changes when you link a sensor again. Clearing learning data keeps the calibration.",
  "alleen meekijken": "observe only",
  "automatisch": "automatic",
  "buiten grenzen": "outside limits",
  "buitentemperatuur": "outdoor temperature",
  "direct": "direct",
  "geen": "none",
  "geen buitentemperatuur": "no outdoor temperature",
  "geschat": "estimated",
  "gewogen waarde van de kamersensoren": "weighted value of the room sensors",
  "kachelmeting": "heater measurement",
  "kachelmeting (nog geen kamerschatting)": "heater measurement (no room estimate yet)",
  "kachelmeting min te warm gemeten": "heater measurement minus measured too warm",
  "kamer, actueel": "room, current",
  "kamer, geschat": "room, estimated",
  "kamers op doel": "rooms on target",
  "lerend": "learning",
  "lerende regelaar stuurt mee": "learning controller helps control",
  "niet gevonden": "not found",
  "nog de startaanname": "still the starting assumption",
  "nog geen verwachtingen die een uur oud zijn": "no expectations an hour old yet",
  "nog niet actief": "not active yet",
  "nog niet geleerd": "not learned yet",
  "nog niet te bepalen (de eerste verwachting moet een uur oud zijn)": "not yet known (the first expectation must be an hour old)",
  "nog niets: startaanname": "nothing yet: starting assumption",
  "nu": "now",
  "opgenomen vermogen": "power drawn",
  "overgeslagen": "skipped",
  "periodes": "periods",
  "stand automatisch": "stage automatic",
  "startwaarde": "start value",
  "verwarmt nu": "heating now",
  "wordt opgeslagen…": "being saved…",
  "Stappen": "Steps",
  "Er zijn wel waarschuwingen.": "There are warnings, though.",
  "suggestie": "suggestion",
  "suggesties": "suggestions",
  "noodzakelijk": "required",
  "waarschuwing": "warning",
  "Kamertemperatuur van de kraan of kachel": "Room temperature from the valve or heater",
  "Geen werkende kamersensor, kraan- of kachelmeting, dus VCC weet de temperatuur hier niet goed.": "No working room sensor, valve or heater reading, so VCC does not know the temperature here well.",
  "VCC gebruikt nu de meting van de kraan of kachel. Een eigen kamersensor meet nauwkeuriger.": "VCC now uses the reading of the valve or heater. A separate room sensor measures more accurately.",
  "Deze ruimte heeft geen werkende kamersensor. VCC gebruikt de temperatuur die een kraan of kachel zelf meldt. Een eigen kamersensor meet nauwkeuriger.": "This room has no working room sensor. VCC uses the temperature that a valve or heater reports itself. Its own room sensor measures more accurately.",
  "Huismaximum (watt)": "House maximum (watt)",
  "Ruimtemaximum (watt)": "Room maximum (watt)",
  "Vermogen hoog (watt)": "Power high (watt)",
  "Prioriteiten per ruimte en apparaat": "Priorities per room and device",
  "0 gaat voor. Bij een tekort schakelt de onderste kachel eerst terug.": "0 goes first. In a shortage the bottom heater steps down first.",
  "Ruimte of apparaat": "Room or device",
  "Huisprioriteit": "House priority",
  "Maximum ruimte": "Room maximum",
  "Volgorde in ruimte": "Order in room",
  "Waar: Elektrische verwarming → Prioriteiten per ruimte en apparaat.": "Where: Electric heating → Priorities per room and device.",
  "Klaar": "Done",
  "Moet gekoppeld of ingesteld zijn": "Must be linked or set",
  "Waarschuwing": "Warning",
  "Info": "Info",
  "Huis-instellingen": "House settings",
  "Ga naar": "Go to",
  "Geen kamersensor": "No room sensor",
  "Bandregeling": "Band control",
  "De SAT-regeling kies je bij Huis → Instellingen; VCC gebruikt die alleen om te tonen.": "You choose the SAT control under Home → Settings; VCC only uses it to show.",
  "Een radiator die al in VCC staat zonder kraan. Koppel hier de kraan die erbij hoort.": "A radiator already in VCC without a valve. Link the valve that belongs to it here.",
  "Gas voor CV (m³/h)": "Gas for central heating (m³/h)",
  "Gas voor tapwater (m³/h)": "Gas for hot water (m³/h)",
  "Gasmeter voedt ook andere toestellen": "Gas meter also feeds other appliances",
  "Gas per 100 liter warm water": "Gas per 100 liters of hot water",
  "Hiermee splitst VCC de gasmeter in tapwater en verwarmen. Meten: verwarming uit, 100 liter warm water tappen en de meterstand ervoor en erna aftrekken. Leeg: niet splitsen.": "VCC uses this to split the gas meter into hot water and heating. To measure: heating off, draw 100 liters of hot water and subtract the meter stand before from the one after. Empty: no split.",
  "Geen vrij apparaat van dit soort gevonden.": "No free device of this kind found.",
  "Ja": "Yes",
  "Nee": "No",
  "Ja, bijvoorbeeld een gasfornuis": "Yes, for example a gas stove",
  "Ketel-maximum gas": "Boiler maximum gas",
  "Leeg laten = 60%.": "Leave empty = 60%.",
  "Negeren": "Discard",
  "Radiator zonder kraan koppelen": "Link radiator without valve",
  "Ruimteprioriteit": "Room priority",
  "Sensoren": "Sensors",
  "Toepassen": "Apply",
  "Tot": "To",
  "Van": "From",
  "uur": "hour",
  "van": "of",
  "Voor het ketel-infoblok en de kleur van de CV-leidingen in het Huis-netwerk. Niets gekozen? Dan toont het infoblok een streepje en blijven de leidingen grijs.": "For the boiler info block and the colour of the CV pipes in the house network. Nothing chosen? The info block then shows a dash and the pipes stay grey.",
  "Kamersensor niet beschikbaar": "Room sensor not available",
  "Een kamersensor geeft niets. De andere werkt nog, maar de meting is minder goed.": "A room sensor gives nothing. The other still works, but the reading is less good.",
  "Geen apparaten gevonden.": "No devices found.",
  "Geen meldingen in deze stap.": "No notices in this step.",
  "Eerst het rode punt koppelen, dan pas verder.": "Link the red item first, then continue.",
  "Er moet nog iets gekoppeld worden.": "Something still needs linking.",
  "rood": "red",
  "oranje": "orange",
  "waarschuwingen": "warnings",
  "Alles wat nodig is, is gekoppeld.": "Everything needed is linked.",
  "Elektrische kachel": "Electric heater",
  "CV-kraan": "CV valve",
  "P1-meter": "P1 meter",
  "Buitenbron": "Outdoor source",
  // Gezondheidscheck (health_check.py): de teksten van de meldingen en de knop.
  "Gezondheidscheck": "Health check",
  "Alleen lezen: VCC past hier niets aan. Elke melding zegt waar je het instelt.": "Read-only: VCC changes nothing here. Each notice says where to set it.",
  "Opnieuw controleren": "Check again",
  "Alles in orde: er is niets wat de regeling nu nog mist.": "All good: nothing is missing from the setup.",
  "Huismaximum ontbreekt": "House maximum missing",
  "VCC weet niet hoeveel stroom het huis mag gebruiken, dus begrenst het de kachels niet.": "VCC does not know how much power the house may use, so it does not limit the heaters.",
  "Waar: Instellingen → Huis → Huismaximum (watt).": "Where: Settings → House → House maximum (watt).",
  "P1-meter ontbreekt": "P1 meter missing",
  "Zonder P1-meter ziet VCC het huisverbruik niet en kan het de grens niet bewaken.": "Without a P1 meter VCC cannot see the house's use and cannot keep to the limit.",
  "Waar: Instellingen → Huis → P1-meter.": "Where: Settings → House → P1 meter.",
  "Geen buitentemperatuur": "No outdoor temperature",
  "VCC gebruikt dan geen weersverwachting en rekent met de binnenmeting alleen.": "VCC then uses no weather forecast and works from the indoor readings only.",
  "Waar: Instellingen → Huis → Buitentemperatuur.": "Where: Settings → House → Outdoor temperature.",
  "Alle ruimtes even belangrijk": "All rooms equally important",
  "Bij stroomtekort schakelt VCC dan geen voorkeur in. Stel per ruimte een huisprioriteit in als je dat wilt.": "When power runs short VCC then has no preference. Set a house priority per room if you want one.",
  "Waar: Instellingen → Huis → Huisprioriteit per ruimte.": "Where: Settings → House → House priority per room.",
  "Ruimte zonder kamersensor": "Room without a room sensor",
  "Deze ruimte heeft geen kamersensor. VCC schat de temperatuur dan uit de kachelmeting, wat minder nauwkeurig is.": "This room has no room sensor. VCC then estimates the temperature from the heater reading, which is less accurate.",
  "Waar: Sensoren van deze ruimte.": "Where: Sensors of this room.",
  "Ruimtemaximum ontbreekt": "Room maximum missing",
  "Deze ruimte heeft meerdere kachels maar geen maximum. Zonder maximum kan één ruimte alle stroom opeisen.": "This room has several heaters but no maximum. Without one, a single room can claim all the power.",
  "Waar: Instellingen van de ruimte → Ruimtemaximum (watt).": "Where: Settings of the room → Room maximum (watt).",
  "Apparaat niet bereikbaar": "Device unreachable",
  "VCC kan dit apparaat nu niet sturen of uitlezen.": "VCC cannot control or read this device right now.",
  "Waar: controleer het apparaat in Home Assistant.": "Where: check the device in Home Assistant.",
  "Hoog vermogen niet ingesteld": "High power not set",
  "De kachel heeft geen hoog-stand. VCC kan dan niet afschalen tussen de standen.": "The heater has no high setting. VCC then cannot step down between settings.",
  "Waar: Instellingen van het apparaat → Vermogen hoog (watt).": "Where: Settings of the device → Power high (watt).",
  "Nog niet geleerd": "Not learned yet",
  "VCC heeft voor deze kachel nog geen metingen geleerd. Dat komt vanzelf met de tijd.": "VCC has not learned any measurements for this heater yet. That comes with time.",
  "Niet instelbaar: VCC leert dit zelf.": "Not adjustable: VCC learns this itself.",
  "Ruimte mag nu max": "Room may now use up to",
  "Kamersensor onbeschikbaar": "Room sensor unavailable",
  "Waar: Sensoren van deze ruimte. Zet de sensor terug in Home Assistant, of haal hem weg.": "Where: Sensors of this room. Bring the sensor back in Home Assistant, or remove it.",
  "Kamersensor beweegt niet": "Room sensor does not move",
  "De kamersensor \"{}\" staat al uren op {} terwijl hij had moeten veranderen. Hij is waarschijnlijk kapot, of geeft de waarde van VCC zelf door. VCC gebruikt hem niet tot hij weer beweegt.": "The room sensor \"{}\" has stayed at {} for hours while it should have changed. It is probably dead, or it passes on VCC's own value. VCC leaves it out until it moves again.",
  "Waar: Sensoren van deze ruimte. Controleer de sensor in Home Assistant, of kies een andere.": "Where: Sensors of this room. Check the sensor in Home Assistant, or choose another one.",
  "Kamersensor bij twee ruimtes": "Room sensor in two rooms",
  "Waar: Sensoren van de ruimte. Haal hem bij één van de twee ruimtes weg.": "Where: Sensors of the room. Remove it from one of the two rooms.",
  "Kamersensor geeft geen waarde": "Room sensor gives no value",
  "Waar: Sensoren van deze ruimte. Controleer de sensor in Home Assistant.": "Where: Sensors of this room. Check the sensor in Home Assistant.",
  "Kachel meet vaak te warm": "Heater often reads too warm",
  "Niet instelbaar: het vangnet regelt dit zelf.": "Not adjustable: the safety net handles this itself.",
  "Kachel meet geleerd te warm": "Heater has learned to read too warm",
  "Niet instelbaar: VCC leert dit zelf en stelt het bij.": "Not adjustable: VCC learns this itself and adjusts it.",
  "Vangnet actief": "Safety net active",
  "Niet instelbaar: het vangnet stopt vanzelf zodra de kachelmeting onder het doel komt.": "Not adjustable: the safety net stops by itself once the heater reading is below the target.",
  "Melding": "Notice",
  "Demp": "Mute",
  "Herstel": "Restore",
  "Toon": "Show",
  "Verberg": "Hide",
  "{} gedempt": "{} muted",
  "Gedempt in het paneel, maar de melding in Notificaties is niet weggehaald.": "Muted in the panel, but the notice in Notificaties was not removed.",
  "Ruimte-maximum niet ingesteld": "Room maximum not set",
  "VCC bewaakt de groep van deze ruimte nu niet.": "VCC does not monitor this room's group now.",
  "Waar: hieronder, bij Ruimte-maximum vermogen (W).": "Where: below, at Room maximum power (W).",
  "Vermogen op Hoog niet ingesteld": "Power on High not set",
  "Deze kachel telt niet mee voor de ruimte- en huisgrens.": "This heater does not count for the room and house limit.",
  "Waar: hierboven, bij Vermogen op Hoog (W).": "Where: above, at Power on High (W).",
  "Ruimte-maximum wordt overschreden": "Room maximum would be exceeded",
  "Waar: Ruimte-maximum vermogen (W) in de ruimte-instellingen.": "Where: Room maximum power (W) in the room settings.",
  "Paneel en Home Assistant lopen niet gelijk": "Panel and Home Assistant do not match",
  "Dit paneel is VCC {}, Home Assistant draait VCC {}.": "This panel is VCC {}, Home Assistant runs VCC {}.",
  "Gasmeter en ketel lopen uiteen": "Gas meter and boiler differ",
  "Gasmeter en ketel lopen al een tijd uiteen (verschil {}): mogelijk een lek, of een ander toestel op de gasmeter.": "Gas meter and boiler have differed for a while (difference {}): possibly a leak, or another appliance on the gas meter.",
  "Klopt dat laatste, zet dan \"Gasmeter voedt ook andere toestellen aan\" bij Huis.": "If that is the case, set \"Gas meter also feeds other appliances\" under House.",
  "Kachels per verdieping en ruimte": "Heaters per floor and room",
  "{} (geen max)": "{} (no max)",
  "Niet ingesteld": "Not set",
  "Huismaximum: nog niet ingesteld. VCC bewaakt de huisgrens nu niet.": "House maximum: not set yet. VCC does not monitor the house limit now.",
  "Ruimte-maximum voor {}: nog niet ingesteld. VCC bewaakt de groep van deze ruimte nu niet.": "Room maximum for {}: not set yet. VCC does not monitor this room's group now.",
  "Vermogen op Hoog bij {}: nog niet ingesteld. Deze kachel wordt niet begrensd.": "Power on High for {}: not set yet. This heater is not limited.",
  "Stel dit in bij de instellingen van het huis of van de ruimte.": "Set this in the house or room settings.",
  "Huis vol": "House full",
  "Ruimte vol": "Room full",
  "Kachels in volgorde van prioriteit": "Heaters in priority order",
  "Vrij": "Free",
  "Reden": "Reason",
  "Mag nu max": "May now use max",
  "Verdeling van het huismaximum over de kachels": "Split of the house maximum over the heaters",
  "{} in gebruik (geen huismaximum ingesteld)": "{} in use (no house maximum set)",
  "{} van {} in gebruik, {} vrij": "{} of {} in use, {} free",
  "De kachels blijven samen met de rest van het huis onder het maximum. De balk is de hele aansluiting.": "The heaters stay, together with the rest of the house, under the maximum. The bar is the whole connection.",
  "Leeg = de naam uit Home Assistant": "Empty = the name from Home Assistant",
  "Vloerverwarming (icoon met warmtestralen)": "Floor heating (icon with heat rays)",
  "Vloerverwarming": "Floor heating",
  "Vloer staat uit.": "Floor is off.",
  "Vloer staat aan.": "Floor is on.",
  "vakjes = de standen: Laag, Midden, Hoog": "colours = settings: Low, Medium, High",
  "Nog geen sensoren toegevoegd": "No sensors added yet",
  "Sensoren van de ruimte": "Sensors of the room",
  "Geen wisselingen in deze periode.": "No changes in this period.",
  "Tijdvenster": "Time window",
  "12 uur": "12 hours",
  "6 uur": "6 hours",
  "2 uur": "2 hours",
  "Laatste uur": "Last hour",
  "wisselingen": "changes",
  "wisseling": "change",
  "Historie": "History",
  "Trend laden…": "Loading trend…",
  "Laatste 24 uur": "Last 24 hours",
  "Open in Home Assistant:": "Open in Home Assistant:",
  "Open de tab CV": "Open the Heating tab",
  "Open de gasgrafiek": "Open the gas chart",
  "Open de tab Tapwater": "Open the Hot water tab",
  "Gasmeter": "Gas meter",
  "De volgorde van terugschakelen als de aansluiting vol raakt: een lager getal houdt zijn vermogen langer. Werkt met een huismaximum en Vermogen op Hoog. Deze volgorde geldt niet voor de CV-ketel: die verdeelt SAT.": "The order of stepping down when the connection fills up: a lower number keeps its power longer. Needs a house maximum and power on High. This order does not apply to the boiler; SAT divides the boiler's heat.",
  "Huisbrede prioriteit: de volgorde waarin elektrische kachels terugschakelen als de huisaansluiting vol raakt. Een lager nummer houdt zijn vermogen het langst.": "House-wide priority: the order in which electric heaters step down when the house connection runs full. A lower number keeps its power longest.",
  "Elektrische verwarming samen (geschat)": "Electric heating together (estimated)",
  "Elektrische verwarming staat aan": "Electric heating is on",
  "geen elektrische kachels": "no electric heaters",
  "Elektrische verwarming": "Electric heating",
  "Geen elektrische kachels in het huis.": "No electric heaters in the house.",
  "Hele huis (P1)": "Whole house (P1)",
  "Terugschakelen": "Stepping down",
  "Te veel? Dan schakelt de kachel onderaan de lijst eerst terug. Gelijke prioriteit deelt de stroom.": "Too much? The heater at the bottom of the list steps down first. Equal priority shares the power.",
  "Er is geen huismaximum ingesteld, dus er schakelt niets terug. Stel het in bij Instellingen.": "No house maximum is set, so nothing steps down. Set it under Settings.",
  "Kachel": "Heater",
  "Ruimte": "Room",
  "Op Hoog": "On High",
  "Ruimte-max.": "Room max.",
  "Prio": "Prio",
  "onbereikbaar": "unreachable",
  "Vermogen nu is een schatting uit Vermogen op Hoog en de stand, geen meting per kachel.": "Power now is an estimate from Power on High and the stage, not a measurement per heater.",
  "Teruggeschakeld: huisaansluiting vol (wil {}).": "Stepped down: house connection full (wants {}).",
  "Teruggeschakeld: groep van de ruimte vol (wil {}).": "Stepped down: the room's group is full (wants {}).",
  "Rest van het huis (P1 min kachels)": "Rest of the house (P1 minus heaters)",
  "geen verse meting": "no recent reading",
  "Met de P1-meter telt het hele huis mee. Terugschakelen gaat meteen. Na een piek komt het vermogen na 2 minuten geleidelijk vrij, na 5 minuten helemaal. Zonder meting tellen alleen de kachels.": "With the P1 meter the whole house counts. Stepping down is immediate. After a peak the power comes free gradually from 2 minutes on, all of it after 5. Without a reading only the heaters count.",
  "Zonder P1-meter tellen alleen de kachels zelf mee, niet de rest van het huis.": "Without a P1 meter only the heaters themselves count, not the rest of the house.",
  "Geen gasmeter gekoppeld - koppel die bij Instellingen.": "No gas meter coupled - couple one under Settings.",
  "Voor CV / tapwater": "For heating / hot water",
  "Laag": "Low",
  "Midden": "Medium",
  "Hoog": "High",
  "Buiten en warmtevraag": "Outdoor and heat demand",
  "Vraag per ruimte": "Demand per room",
  "Vraag: ketel en ruimtes": "Demand: boiler and rooms", "CV (ketel)": "Boiler", "maakt tapwater": "making hot water",
  "Nog geen ruimtes aan de CV. Voeg met Apparaat toevoegen een radiator zonder kraan, een CV-kraan of een CV-thermostaat toe; de ketel zelf werkt al zonder.": "No rooms on the heating circuit yet. Use Add device for a radiator without valve, a radiator valve or a CV thermostat; the boiler itself works without.",
  "Energie": "Energy",
  "Stroom (P1)": "Power (P1)",
  "Aanvoer, retour en setpoint": "Supply, return and setpoint",
  "Setpoint (SAT)": "Setpoint (SAT)",
  "Tapwater vandaag": "Hot water today",
  "Niets gekoppeld of nog geen metingen - koppel de sensoren bij Instellingen.": "Nothing coupled or no readings yet - couple the sensors under Settings.",
  "De laatste 24 uur van wat bij Instellingen gekoppeld is. Sleep over een grafiek om in te zoomen; klik op een naam in de legenda om die lijn te verbergen.": "The last 24 hours of what is coupled under Settings. Drag across a chart to zoom in; click a name in the legend to hide that line.",
  "Tapwater": "Hot water",
  "Tapt nu": "Tapping now",
  "Debiet": "Flow",
  "Ketel maakt tapwater": "Boiler heating hot water",
  "Vandaag": "Today",
  "Verbruik": "Use",
  "Bron": "Source",
  "watermeter (exact)": "water meter (exact)",
  "geteld uit het debiet": "counted from the flow",
  "Nog geen tapwaterdebiet of watermeter gekoppeld - koppel die bij Instellingen.": "No hot water flow or water meter coupled yet - couple one under Settings.",
  "Onvolledig: de watermeter is vandaag pas later gaan tellen of is teruggesprongen.": "Incomplete: the water meter started counting later today, or went back.",
  "Onvolledig: VCC telde vandaag niet de hele dag mee (bijvoorbeeld omdat Home Assistant uit stond). Met een watermeter is het dagtotaal altijd exact.": "Incomplete: VCC did not count all day today (for example because Home Assistant was off). With a water meter the daily total is always exact.",
  "Deze ruimte": "This room",
  "Geen CV-kraan in deze ruimte: SAT regelt hier niets.": "No CV valve in this room: SAT controls nothing here.",
  "Zo hangt het aan elkaar": "How it fits together",
  "Niet opgeslagen": "Not saved",
  "Niet opgeslagen wijzigingen": "Unsaved changes",
  "Wat wil je met de wijzigingen doen voordat je weggaat?": "What do you want to do with the changes before you leave?",
  "VCC regelt de thermostaat of de kraan. SAT stuurt de ketel aan, en de ketel levert het water.": "VCC controls the thermostat or the valve. SAT drives the boiler, and the boiler supplies the water.",
  "Koppel de thermostaat of VCC-ruimte zelf in SAT, in de instellingen van SAT. Volgt SAT de thermostaat al, dan is er niets meer te doen. Een kraan zonder iets dat de ketel laat branden verwarmt niets.": "Link the thermostat or VCC room yourself in SAT, in SAT's own settings. If SAT already follows the thermostat, there is nothing more to do. A valve without anything that makes the boiler fire heats nothing.",
  "De SAT-regeling kies je bij Huis \u2192 Instellingen; VCC gebruikt die alleen om te tonen.": "Choose the SAT control under House \u2192 Settings; VCC uses it only to display.",
  "Een CV-kraan of thermostaat heeft geen standen of eigen vermogen: alleen de instellingen die zijn regeling gebruikt staan hier.": "A CV valve or thermostat has no stages or power of its own: only the settings its control uses are shown here.",
  "Regeling": "Control",
  "Gevraagd ketel-setpoint": "Requested boiler setpoint",
  "Ketel-setpoint": "Boiler setpoint",
  "Stooklijn": "Heating curve",
  "Buiten (volgens SAT)": "Outside (per SAT)",
  "Bijzonderheden": "Details",
  "Ruimtes die vragen": "Rooms asking",
  "Kranen open": "Valves open",
  "Aan/uit-regeling (PWM)": "On/off control (PWM)",
  "Staat uit: verwarmt niet.": "Off: not heating.",
  "Zet hem aan bij Bediening > Thermostaat (Automatisch).": "Turn it on under Control > Thermostat (Automatic).",
  "Direct aanzetten (verwarmen naar het doel)": "Turn on right away (heat to the target)",
  "Uit laat het apparaat staan tot je het aanzet; VCC toont dat dan als waarschuwing op de apparaatkaart.": "Off leaves the device off until you turn it on; VCC then shows a warning on the device card.",
  "Direct aanzetten": "Turn on right away",
  "Nog niets geleerd: VCC kijkt alleen mee.": "Nothing learned yet: VCC only observes.",
  "Nog niet genoeg schakelingen om te leren ({} tot nu toe).": "Not enough switches to learn yet ({} so far).",
  "Geleerd verbruik {} W ({} schakelingen, betrouwbaar).": "Learned use {} W ({} switches, reliable).",
  "Geleerd {} W, nog niet betrouwbaar ({} schakelingen). Ingesteld: {} W.": "Learned {} W, not reliable yet ({} switches). Set: {} W.",
  "Vorstbeveiliging": "Frost protection",
  "Geblokkeerd door": "Blocked by",
  "niets": "nothing",
  "Verwarmt": "Heating",
  "Uit": "Off",
  "SAT-regeling": "SAT control",
  "SAT voor het huis": "SAT for the house",
  "Temperatuur volgens SAT": "Temperature per SAT",
  "Vraagt warmte": "Asks for heat",
  "ja, {} °C te koud": "yes, {} °C too cold",
  "SAT is nu niet bereikbaar.": "SAT is not reachable right now.",
  "SAT kent deze kraan niet - voeg hem in SAT toe als ruimte.": "SAT does not know this valve - add it as a room in SAT.",
  "Nog geen SAT gekoppeld - kies de SAT-regeling bij Instellingen.": "No SAT coupled yet - choose the SAT control under Settings.",
  "Nog geen SAT gekoppeld - kies de SAT-regeling bij Huis \u2192 Instellingen.": "No SAT coupled yet - choose the SAT control under House \u2192 Settings.",
  "Voor het paneel SAT op Huis en het SAT-deel van elke ruimte. Alleen lezen.": "For the SAT panel on House and the SAT part of every room. Read-only.",
  "Ketel": "Boiler",
  "Status": "Status",
  "Vlam": "Flame",
  "Modulatie": "Modulation",
  "Aanvoer": "Supply",
  "Retour": "Return",
  "Verschil (ΔT)": "Difference (ΔT)",
  "Waterdruk": "Water pressure",
  "Branduren": "Burner hours",
  "Storing": "Fault",
  "Maakt tapwater": "Heating hot water",
  "Verwarmt CV": "Heating",
  "Brander aan": "Burner on",
  "Rust": "Idle",
  "aan": "on",
  "uit": "off",
  "ja": "yes",
  "nee": "no",
  "Ketel (OpenTherm Gateway)": "Boiler (OpenTherm Gateway)",
  "Voor het paneel Ketel op Huis. Alleen lezen: VCC stuurt de ketel niet.": "For the Boiler panel on House. Read-only: VCC does not control the boiler.",
  "Nog geen ketel gekoppeld - koppel de sensoren van de OpenTherm Gateway bij Instellingen.": "No boiler coupled yet - couple the OpenTherm Gateway sensors under Settings.",
  "Huidige keuze": "Current choice",
  "Voorstel": "Suggested",
  "Overige passende": "Other matching",
  "Passend": "Matching",
  "Alle andere": "All others",
  "Toon alle sensoren\u2026": "Show all sensors\u2026",
  "Watermeter": "Water meter",
  "Geen watermeter? Dan telt VCC het tapwater per dag zelf op uit het debiet (iets minder nauwkeurig).": "No water meter? Then VCC adds up the daily hot water use from the flow itself (a little less precise).",
  "Netwerk": "Network",
  "Huismaximum": "House maximum",
  "Belasting": "Load",
  "Aandacht": "Attention",
  "Alles in orde.": "All good.",
  "+ Apparaat toevoegen": "+ Add device",
  "Apparaat toevoegen": "Add device",
  "Voegt een kachel of kraan toe aan een ruimte en stelt hem in één keer goed in.": "Adds a heater or valve to a room and sets it up right in one go.",
  "Apparaat": "Device",
  "Beginpunt": "Starting point",
  "Controle": "Check",
  "Elektrische kachel (standen)": "Electric heater (stages)",
  "Radiatorkraan (één of meer)": "Radiator valve (one or more)",
  "aanbevolen": "recommended",
  "Samenvatting": "Summary",
  "Past niet bij deze soort:": "Does not fit this kind:", "Past niet bij deze soort": "Does not fit this kind", "Een kachel met standen (laag, midden, hoog), zoals een Eurom.": "A heater with settings (low, medium, high), such as a Eurom.", "Een thermostaat met alleen aan/uit en een doeltemperatuur.": "A thermostat with only on/off and a target temperature.", "Een radiatorkraan die VCC via SAT aanstuurt.": "A radiator valve that VCC controls via SAT.", "Een elektrische vloerverwarming met een eigen thermostaat.": "Electric floor heating with its own thermostat.", "Een radiator zonder kraan: VCC stuurt hem niet aan.": "A radiator without a valve: VCC does not control it.", "Verandert alleen het icoon in het paneel; de regeling blijft hetzelfde.": "Only changes the icon in the panel; the control stays the same.", "Deze radiators staan al in VCC, maar zonder kraan. Klik bij de radiator op \"Kraan koppelen\"; de wizard opent dan als Radiatorkraan. Zit er een CV-thermostaat op, kies dan daarna bij Soort CV-thermostaat.": "These radiators are already in VCC but have no valve. Click \"Link valve\" next to a radiator; the wizard then opens as a radiator valve. If it has a CV thermostat instead, choose Heating thermostat under Kind.","Toevoegen als {}": "Add as {}", "niet te regelen door VCC": "VCC cannot control this",
  "Toon ook sensoren zonder ruimte": "Also show sensors without a room",
  "Kies het soort apparaat en welk Home Assistant-apparaat VCC gaat regelen. Alleen wat bij de soort past staat erbij.": "Choose the kind of device and which Home Assistant device VCC will control. Only what fits the kind is listed.",
  "Een kamersensor maakt de regeling nauwkeuriger. Zonder sensor gebruikt VCC de meting van het apparaat. Alleen sensoren in deze ruimte (of zonder ruimte) zijn te kiezen.": "A room sensor makes control more accurate. Without one VCC uses the device's own reading. Only sensors in this room (or without a room) can be chosen.",
  "{} past niet bij deze soort apparaat.": "{} does not fit this kind of device.",
  "De gekozen kranen hangen in verschillende ruimtes; een zone is één ruimte.": "The chosen valves are in different rooms; a zone is one room.",
  "Die ruimte bestaat al; kies hem in de lijst.": "That room already exists; pick it from the list.",
  "{} hangt in Home Assistant in een andere ruimte. Kies die ruimte, of verplaats het apparaat eerst in Home Assistant.": "{} is in another room in Home Assistant. Choose that room, or move the device in Home Assistant first.",
  "Dit sjabloon is van een ander soort apparaat; kies er een van hetzelfde soort.": "This template is from another kind of device; choose one of the same kind.",
  "Vul het vermogen op Hoog in (50 tot 5000 W).": "Fill in the power on High (50 to 5000 W).",
  "Vul het maximum van de ruimte (groep) in (100 tot 10000 W).": "Fill in the room (circuit) maximum (100 to 10000 W).",
  "Het maximum van de ruimte kan niet hoger zijn dan het huismaximum.": "The room maximum cannot be higher than the house maximum.",
  "Het vermogen op Hoog is hoger dan het huismaximum.": "The power on High is higher than the house maximum.",
  "Laag moet tussen 5 en 95% liggen.": "Low must be between 5 and 95%.",
  "Midden moet tussen 10 en 99% liggen.": "Medium must be between 10 and 99%.",
  "Laag moet kleiner zijn dan Midden.": "Low must be lower than Medium.",
  "{} meet niet deze ruimte.": "{} does not measure this room.",
  "De doeltemperatuur moet tussen 5 en 30 °C liggen.": "The target must be between 5 and 30 °C.",
  "De ingrijpfactor moet tussen 0 en 100% liggen.": "The intervention factor must be between 0 and 100%.",
  "Een prioriteit is een heel getal van 0 tot 9.": "A priority is a whole number from 0 to 9.",
  "Overgenomen van de ruimte ({}). Een wijziging geldt voor alle kachels hier.": "Taken from the room ({}). A change applies to every heater here.",
  "Overgenomen van de ruimte ({}). Een wijziging geldt voor de hele ruimte.": "Taken from the room ({}). A change applies to the whole room.",
  "Samen met {} komt deze ruimte op {} W, boven het maximum van {} W. Dat mag: willen ze tegelijk, dan verdeelt de Ruimteprioriteit het vermogen en blijft de groep onder het maximum.":
    "Together with {} this room comes to {} W, above its maximum of {} W. That is allowed: when they all want to heat, the room priority shares the power and the group stays under its maximum.",
  "Geldt voor de hele ruimte.": "Applies to the whole room.",
  "Volgorde waarin kachels terugschakelen als de huisaansluiting vol raakt: een lager nummer houdt zijn vermogen het langst.": "Order in which heaters step down when the house connection is full: a lower number keeps its power longest.",
  "Volgorde tussen de apparaten in deze ruimte (nu: {}): een lager nummer levert eerst.": "Order between the devices in this room (now: {}): a lower number delivers first.",
  "Nog niet ingesteld: VCC bewaakt de groep van deze ruimte nu niet.": "Not set yet: VCC does not guard this room's circuit now.",
  "Nog niet ingesteld: deze kachel telt niet mee voor de ruimte- en huisgrens.": "Not set yet: this heater does not count toward the room and house limit.",
  "Vul het huismaximum in.": "Fill in the house maximum.",
  "Verplicht: hiermee voorkomt VCC dat een groep of de huisaansluiting overbelast raakt. Kijk op het typeplaatje van de kachel en in de meterkast.": "Required: this is how VCC keeps a circuit or the house connection from being overloaded. See the heater's rating plate and the fuse box.",
  "Wat de kachel op de hoogste stand trekt (typeplaatje), maximaal 5000 W.": "What the heater draws on its highest stage (rating plate), at most 5000 W.",
  "Wat de groep of zekering van deze ruimte mag leveren, voor alle kachels samen. Bijvoorbeeld 16 A × 230 V = 3680 W.": "What this room's circuit or fuse may deliver, for all heaters together. For example 16 A × 230 V = 3680 W.",
  "Al ingesteld; wijzigen kan bij Huis > Instellingen.": "Already set; change it under House > Settings.",
  "Wat de hele huisaansluiting mag leveren. Bijvoorbeeld 3 × 25 A × 230 V = 17250 W.": "What the whole house connection may deliver. For example 3 × 25 A × 230 V = 17250 W.",
  "Leeg laten = 40%.": "Empty = 40%.",
  "Lerend kijkt vooruit op basis van wat de ruimte nodig had; de band schakelt op vaste drempels.": "Learning looks ahead based on what the room needed; the band switches at fixed thresholds.",
  "Hoeveel het lerend advies meetelt. Verhoog dit pas als VCC een paar dagen heeft meegekeken.": "How much the learning advice counts. Only raise it after VCC has watched for a few days.",
  "Een nieuwe ruimte wordt ook in Home Assistant aangemaakt.": "A new room is created in Home Assistant too.",
  "zelfde soort apparaat werkt het best": "the same kind of device works best",
  "een backup van één apparaat of van het hele systeem": "a backup of one device or of the whole system", "Geen vrij apparaat van dit soort gevonden.": "No free device of this kind found.",
  "Kies het soort apparaat en welk Home Assistant-apparaat VCC gaat regelen.": "Choose the kind of device and which Home Assistant device VCC will control.",
  "Kranen": "Valves",
  "Kies…": "Choose…",
  "Apparaten in dezelfde ruimte leren samen.": "Devices in the same room learn together.",
  "Nieuwe ruimte…": "New room…",
  "Naam van de ruimte": "Name of the room",
  "Hier staat al: {}.": "Already here: {}.",
  "Neem instellingen over van een apparaat dat al goed loopt, of begin met de standaard.": "Copy the settings of a device that already runs well, or start from the defaults.",
  "Standaard": "Defaults",
  "veilig begin, VCC leert eerst mee": "safe start, VCC learns first",
  "Kopie van een apparaat": "Copy of a device",
  "Uit een backupbestand": "From a backup file",
  "Geleerde waarden meenemen (zelfde apparaat, zelfde ruimte)": "Take the learned values along (same device, same room)",
  "Dit bestand is geen VCC-backup.": "This file is not a VCC backup.",
  "Nodig voor de vermogensgrens van huis en ruimte; leeg laten mag.": "Needed for the house and room power limit; leaving it empty is fine.",
  "Laag, deel van Hoog": "Low, share of High",
  "Midden, deel van Hoog": "Medium, share of High",
  "Maximum van de ruimte": "Room maximum",
  "Een kamersensor maakt de regeling nauwkeuriger. Zonder sensor gebruikt VCC de meting van het apparaat.": "A room sensor makes control more accurate. Without one VCC uses the device's own reading.",
  "Geen temperatuursensor in deze ruimte gevonden.": "No temperature sensor found in this room.",
  "Begin veilig: met de ingrijpfactor op 0% kijkt VCC eerst alleen mee en leert.": "Start safe: with the intervention factor at 0% VCC only watches and learns at first.",
  "Doeltemperatuur": "Target temperature",
  "Werkwijze": "Strategy",
  "Klopt alles? Dan voegt VCC het apparaat toe.": "All correct? Then VCC adds the device.",
  "Kopie van {}": "Copy of {}",
  "Backup: {}": "Backup: {}",
  "Soort": "Kind",
  "Geleerde waarden": "Learned values",
  "meenemen": "take along",
  "niet ingesteld": "not set",
  "Kamersensoren": "Room sensors",
  "Kamersensor": "Room sensor",
  "Geen sensor": "No sensor",
  "CV-verwarming": "Boiler heating",
  "Hier valt niets te regelen; met een sensor zie je wel de temperatuur en de historie van deze ruimte.": "There is nothing to control here; with a sensor you do see this room's temperature and history.",
  "Niet verplicht. Met een sensor zie je de temperatuur en de historie van deze ruimte.": "Optional. With a sensor you see this room's temperature and history.",
  "geen - meting van het apparaat": "none - the device's own reading",
  "Annuleren": "Cancel",
  "Terug": "Back",
  "Volgende": "Next",
  "Toevoegen": "Add",
  "Kies eerst een apparaat.": "Choose a device first.",
  "Kies of maak een ruimte.": "Choose or create a room.",
  "Kies het apparaat om van te kopiëren.": "Choose the device to copy from.",
  "Kies een backupbestand.": "Choose a backup file.",
  "Apparaat aanmaken…": "Creating the device…",
  "In de ruimte zetten…": "Putting it in the room…",
  "Instellingen toepassen…": "Applying the settings…",
  "Dit apparaat wordt al door VCC geregeld.": "This device is already controlled by VCC.",
  "Ongedaan maken…": "Undoing…",
  "{} Het apparaat is niet toegevoegd; wat al was aangemaakt is weer weg, dus opnieuw proberen kan.": "{} The device was not added; what was already created has been removed again, so you can try again.",
  "{} Het half toegevoegde apparaat kon niet worden weggehaald: verwijder het bij Instellingen > Apparaten en diensten > Virtual Climate Controller.": "{} The half-added device could not be removed: remove it under Settings > Devices & services > Virtual Climate Controller.",
  "Aanmaken mislukt.": "Creating failed.",
  "Toegevoegd: {}{}.": "Added: {}{}.",
  "Nog een toevoegen": "Add another",
  "Naar de ruimte": "Go to the room",
  "Backup van het hele systeem": "Backup of the whole system",
  "Huis-instellingen en alle apparaten, met hun geleerde waarden, in één bestand.": "House settings and every device, with what they learned, in one file.",
  "Alles downloaden": "Download everything",
  "Alles terugzetten": "Restore everything",
  "Bezig met terugzetten…": "Restoring…",
  "Teruggezet: {}.": "Restored: {}.",
  "Niet gevonden in deze installatie: {}.": "Not found in this installation: {}.",
  "Nog geen verwarming in VCC - voeg een kachel of kraan toe.": "No heating in VCC yet - add a heater or valve.",
  "{}: temperatuur onbekend": "{}: temperature unknown",
  "{} onbereikbaar": "{} unreachable",
  "Geen P1-meter gekoppeld - koppel die bij Instellingen.": "No P1 meter linked - link one under Settings.",
  // Bedieningsblok: MODE_NAMES/MODE_WHO/MODE_HELP/MANUAL_POWER_LABEL
  "Stroom": "Power",
  "Huis-maximum vermogen": "House power limit",
  "geen grens": "no limit",
  "Huis-maximum vermogen: de hoofdaansluiting van het huis, in Watt. Leeg laat de begrenzing uit - dan verandert er niets totdat hier een echt getal staat.":
    "House power limit: the house’s main connection, in Watt. Leave it blank to switch the limit off - nothing changes until a real number is set here.",
  "Vermogen op Hoog per kachel en het ruimte-maximum (groep/zekering) staan bij elke kachel, bij Instellingen.":
    "Power on High per heater and the room limit (group/fuse) are with each heater, under Settings.",
  "Vermogen op Hoog (W)": "Power on High (W)",
  "Ruimte-maximum vermogen (W)": "Room power limit (W)",
  "Laag {} W · Midden {} W · Hoog {} W": "Low {} W · Medium {} W · High {} W",
  "Het eigen vermogen van deze kachel op Hoog, in Watt. Laag en Midden (bij Vermogen hierboven) worden hier automatisch uit teruggerekend. 0 laat het open: dan geldt geen huis- of ruimtegrens voor deze kachel.":
    "This heater’s own power on High, in Watt. Low and Medium (under Power above) are worked out from this automatically. 0 leaves it unset: no house or room power limit applies to this heater.",
  "Maximaal gecombineerd vermogen, in Watt, dat de groep/zekering van deze ruimte mag trekken. 0 betekent geen grens.":
    "Maximum combined power, in Watt, this room’s own group or fuse may draw. 0 means no limit.",
  "Lerende regeling": "Learning control", "Bandregeling": "Band control", "Eco van de kachel": "Heater eco", "1-op-1 doorgeven": "1:1 passthrough",
  "VCC kiest, en leert van je kamer": "VCC chooses, and learns from your room", "VCC kiest met vaste drempels": "VCC chooses with fixed thresholds",
  "de kachel kiest zelf (Eco)": "the heater chooses itself (Eco)", "de kachel kiest zelf; VCC geeft alleen het doel door": "the heater chooses itself; VCC only passes the target through",
  "VCC mengt de bandregeling met wat het over je kamer geleerd heeft, volgens de ingrijpfactor. Bij 0% werkt het precies als de bandregeling.":
    "VCC mixes band control with what it has learned about your room, according to the intervention factor. At 0% it works exactly like band control.",
  "VCC kiest Laag, Midden of Hoog uit het verschil tussen doel en kamer, en zet de kachel uit op het doel. Er wordt niets geleerd dat meestuurt.":
    "VCC chooses Low, Medium or High from the difference between target and room, and switches the heater off at the target. Nothing learned influences this.",
  "VCC zet de kachel in zijn eigen Eco-stand en laat de stand aan de kachel. VCC zet hem alleen uit als de thermostaat uit staat of het te warm wordt.":
    "VCC sets the heater to its own Eco stage and leaves the stage to the heater. VCC only turns it off if the thermostat is off or it gets too warm.",
  "VCC stuurt Uit/Aan en het doel 1-op-1 door; de kachel regelt zelf (en kan naar zijn eigen Auto gaan).":
    "VCC passes Off/On and the target through 1:1; the heater controls itself (and can go to its own Auto).",
  // Instellingen: NAME_NL/DESC_NL
  "Vermogen Laag": "Power Low", "Vermogen Midden": "Power Medium",
  "Ingrijpfactor": "Intervention factor", "Bijstuurkracht": "Correction strength", "Trage correctie": "Slow correction", "Te warm gemeten op Laag": "Overread on Low",
  "Te warm gemeten op Midden": "Overread on Medium", "Te warm gemeten op Hoog": "Overread on High", "Naijltijd": "Lag time",
  "Maximaal te warm gemeten": "Maximum overread", "Vangnet: te warm gemeten afbouwen na": "Safety net: fade overread after",
  "Drempel Midden": "Threshold Medium", "Drempel Hoog": "Threshold High", "Opnieuw aan vanaf": "Back on from", "Stabiliteitsvertraging": "Stability delay",
  "Maximale overshoot": "Maximum overshoot", "Harde grens kachelmeting": "Hard limit on heater reading", "Handmatige stand en handbediening duren": "Manual stage and hand control last",
  "Wachttijd terugmelding": "Feedback wait time", "Ruimteprioriteit": "Room priority",
  "Maximale boost op het doel": "Maximum boost on the target",
  "Tekort waarbij Midden in aanmerking komt. Hysterese en stabiliteitsvertraging gelden ook.":
    "Shortfall at which Medium comes into play. Hysteresis and stability delay also apply.",
  "Tekort waarbij Hoog in aanmerking komt. Moet groter zijn dan de drempel voor Midden.":
    "Shortfall at which High comes into play. Must be larger than the threshold for Medium.",
  "Dode zone om snel heen en weer schakelen rond een drempel te voorkomen.": "Dead zone to prevent rapid switching back and forth around a threshold.",
  "Zo lang moet een nieuwe vraag gelijk blijven voor een gewone standwissel. Uit gaat meteen.":
    "A new demand must stay the same this long before an ordinary stage change. Off happens immediately.",
  "Extra uitschakelgrens boven het doel, in software. Geen vervanging van de beveiliging van de kachel.":
    "Extra software shut-off margin above the target. Not a replacement for the heater's own protection.",
  "Wachttijd om wijzigingen aan de kachel te bundelen en de terugmelding te controleren. Vertraagt een veiligheids-uit niet.":
    "Wait time to bundle changes to the heater and check its feedback. Does not delay a safety shut-off.",
  "Hoeveel het lerend advies meetelt, 0 tot 100 %. Bij 0 % kijkt VCC alleen mee en leert; de bandregeling schakelt.":
    "How much the learned advice counts, 0 to 100%. At 0% VCC only watches and learns; band control switches.",
  "Harde grens op de eigen meting van de kachel (die loopt voor op de kamer). Op of boven deze waarde gaat de kachel uit, in elke regeling behalve 1-op-1 doorgeven.":
    "Hard limit on the heater's own reading (which runs ahead of the room). At or above this value the heater switches off, in every control mode except 1:1 passthrough.",
  "Lerende regeling: extra procent vermogen per °C dat de kamer onder het doel zit.": "Learning control: extra percent power per °C the room is below target.",
  "Lerende regeling: hoe snel de trage correctie opbouwt, in procent per °C per uur (begrensd op ±20 %).":
    "Learning control: how fast the slow correction builds up, in percent per °C per hour (capped at ±20%).",
  "Hoeveel de eigen meting van de kachel voorloopt op de kamer na een tijdje op Laag. Startwaarde: met een kamersensor leert VCC dit zelf.":
    "How far the heater's own reading runs ahead of the room after a while on Low. Starting value: with a room sensor, VCC learns this itself.",
  "Hoeveel de eigen meting van de kachel voorloopt op de kamer na een tijdje op Midden. Startwaarde: met een kamersensor leert VCC dit zelf.":
    "How far the heater's own reading runs ahead of the room after a while on Medium. Starting value: with a room sensor, VCC learns this itself.",
  "Hoeveel de eigen meting van de kachel voorloopt op de kamer na een tijdje op Hoog. Startwaarde: met een kamersensor leert VCC dit zelf.":
    "How far the heater's own reading runs ahead of the room after a while on High. Starting value: with a room sensor, VCC learns this itself.",
  "Vermogen van Laag als procent van Hoog (Alutherm 2000: 800 van 2000 W = 40 %). Gebruikt door de lerende regeling en de blokplanner. Een andere waarde verandert wat het geleerde verliesgetal betekent: wis de leerdata na een grote wijziging.":
    "Power of Low as a percentage of High (Alutherm 2000: 800 of 2000 W = 40%). Used by learning control and the block planner. A different value changes what the learned loss figure means: clear the learned data after a large change.",
  "Vermogen van Midden als procent van Hoog (Alutherm 2000: 1200 van 2000 W = 60 %). Moet boven Laag liggen.":
    "Power of Medium as a percentage of High (Alutherm 2000: 1200 of 2000 W = 60%). Must be above Low.",
  "Hoe snel het te warm meten opbouwt of wegzakt na een standwissel (tijdconstante).": "How fast the overread builds up or fades after a stage change (time constant).",
  "Zoveel graden trekt VCC hooguit af van de kachelmeting, wat er ook geleerd of ingesteld is. Een kleine correctie is veilig; meet de kachel veel meer te warm, plaats dan een tweede sensor.":
    "VCC subtracts at most this many degrees from the heater reading, whatever is learned or configured. A small correction is safe; if the heater reads much too warm, add a second sensor.",
  "Vangnet: zit de kachelmeting al op het doel maar de schatting niet, en stookt de kachel al zo lang achter elkaar, dan bouwt VCC de correctie in 30 minuten af naar 0. Na 30 minuten uit geldt de gewone correctie weer. 0 zet het vangnet uit.":
    "Safety net: if the heater reading is already at the target but the estimate is not, and the heater has been running this long continuously, VCC fades the correction to 0 over 30 minutes. After 30 minutes off, the ordinary correction applies again. 0 turns the safety net off.",
  "Zo lang duren een handmatige stand en handbediening op de kachel voordat VCC weer regelt (standaard 120 minuten, net als een handmatige wijziging in Smart Heating Control). 0 houdt een handmatige stand vast tot je hem wijzigt; handbediening duurt dan 120 minuten.":
    "A manual stage and hand control on the heater last this long before VCC takes over again (default 120 minutes, same as a manual change in Smart Heating Control). 0 keeps a manual stage until you change it; hand control then still lasts 120 minutes.",
  "Geldt voor de hele ruimte: bij een tekort krijgt het apparaat met de hoogste prioriteit in deze ruimte voorrang.":
    "Applies to the whole room: when there's a shortfall, the device with the highest priority in this room goes first.",
  "Hoeveel het doel hooguit vooruit mag lopen om een koude start eerder te verwarmen.": "How far the target may run ahead at most, to heat a cold start earlier.",
  // Namen van de blokknoppen (_roomDetailBlocks) en backend_kind (_deviceKindLabel)
  "Bediening": "Control", "Regelpad": "Control path", "Sensoren": "Sensors", "Grafieken": "Charts", "Instellingen": "Settings",
  "Kachel (standen)": "Heater (stages)", "CV-thermostaat": "Heating thermostat", "Radiatorkraan": "Radiator valve",
  "Elektrische thermostaat": "Electric thermostat",
  "Leeg = VCC + de naam uit Home Assistant": "Empty = VCC + the name from Home Assistant", "Elektrische thermostaat (vloerverwarming)": "Electric thermostat (floor heating)",
  "Vermogen als hij aan staat": "Power when on", "Huis-prioriteit": "House priority",
  "Vast vermogen als hij aan staat (geen standen)": "Fixed power when on (no steps)",
  "Instellingen die voor alle kachels gelden staan op de Huis-tab.": "Settings that apply to every heater are on the House tab.",
  "Woning": "House",
  "Rustig": "Idle",
  "CV": "Boiler",
  "Kamers op doel": "Rooms on target",
  "Verwarmt nu": "Heating now",
  "vraagt warmte": "requesting heat",
  "geen vraag": "no demand",
  "geen ketel/regelaar gevonden": "no boiler/controller found",
  "{} gemiddeld vermogen": "{} average power",
  "geen bron": "no source",
  "binnen 0,3°": "within 0.3°",
  "nergens": "nowhere",
  "Woning (totaal)": "House (total)",
  "(geen huisinstelling)": "(no house setting)",
  "Aan": "On",
  "Aandeel": "Share",
  "Aandeel is het deel van de totale CV-vraag van het huis dat deze ruimte op dit moment krijgt.":
    "Share is the part of the house's total heating demand that this room currently gets.",
  "Regelpad van {}": "Control path of {}",
  "Laatste keuzes van alle apparaten in deze ruimte, nieuwste eerst.":
    "Latest choices of every device in this room, newest first.",
  "Nog geen beslissingen van de apparaten in deze ruimte.":
    "No decisions yet from the devices in this room.",
  "door {}": "by {}",
  "Algemeen (geldt voor alle kachels)": "General (applies to all heaters)",
  "Alleen een beheerder kan dit wijzigen.": "Only an administrator can change this.",
  "Apparaten": "Devices",
  "Automatisch": "Automatic",
  "Automatisch laat VCC kiezen. Een vaste stand loopt na de ingestelde tijd af.":
    "Automatic lets VCC choose. A fixed stage expires after the configured time.",
  "Backup downloaden": "Download backup",
  "Backup herstellen": "Restore backup",
  "Bediening bepaalt per apparaat of de thermostaat aan staat, wie de stand kiest (VCC, of de kachel zelf), en een eventuele handmatige stand. De werkwijze en Doorleren gelden voor de hele ruimte: die staan bij Instellingen > Ruimte-instellingen.":
    "Control sets per device whether the thermostat is on, who picks the stage (VCC, or the heater itself), and any manual stage. The way of working and Keep learning apply to the whole room: they are under Settings > Room settings.",
  
  "Dit is de enige plek om dit te wijzigen.": "This is the only place to change this.",
  "Anders dan Ruimteprioriteit (bij Instellingen per apparaat): dat bepaalt de volgorde tussen apparaten binnen één ruimte, dit bepaalt de volgorde tussen ruimtes.":
    "Different from Room priority (under Settings per device): that decides the order between devices within one room, this decides the order between rooms.",
  "ingesteld op de Huis-tab": "set on the House tab",
  "Buiten": "Outside",
  "Buitensensor (anders)": "Outdoor sensor (otherwise)",
  "Buitentemperatuur": "Outdoor temperature",
  "Buitentemperatuur huis": "House outdoor temperature",
  "CV Installatie": "Heating installation",
  "CV-KETEL + REGELAAR": "BOILER + CONTROLLER",
  "Correctie": "Correction",
  "De grafiek toont per apparaat de kamertemperatuur, de kachelmeting en het doel van de laatste 24 uur, met de stand als kleurstrip eronder. Sleep over de grafiek of de strook eronder om in te zoomen.":
    "The chart shows, per device, the room temperature, heater reading and target of the last 24 hours, with the stage as a colour strip below it. Drag over the chart or the strip below it to zoom.",
  "De kachel meet vaak veel te warm: het vangnet greep in of de correctie zat aan de grens.":
    "The heater often reads far too warm: the safety net stepped in, or the correction hit its limit.",
  "De lerende regelaar zit nog niet in deze versie.": "The learning controller is not in this version yet.",
  "Doel": "Target",
  "Doel {} · {} vraag": "Target {} · {} demand",
  "Doorleren": "Keep learning",
  "Een kamersensor is onbeschikbaar of weg. VCC rekent nu met de kachelmeting min te warm gemeten, tot de sensor terug is.":
    "A room sensor is unavailable or gone. VCC now uses the heater reading minus the overread, until the sensor is back.",
  "Een kamersensor zit ook bij een andere kachel in een andere ruimte. Een sensor hoort bij één ruimte; haal hem bij een van beide weg.":
    "A room sensor is also assigned to another heater in another room. A sensor belongs to one room; remove it from one of the two.",
  "Een wijziging hier wordt naar elke kachel geschreven.": "A change here is written to every heater.",
  "Eerder": "Earlier",
  "Geen": "None",
  "Geen apparaten in deze ruimte.": "No devices in this room.",
  "Geen boost-marge ingesteld.": "No boost margin configured.",
  "Geen elektrische kachels gevonden.": "No electric heaters found.",
  "Geen instellingen gevonden.": "No settings found.",
  "Geen kamersensoren; VCC schat de kamer uit de meting van de apparaten zelf.": "No room sensors; VCC estimates the room from what the devices measure themselves.",
  "Geen ruimtes gevonden.": "No rooms found.",
  "Geen vraag, staat uit.": "No demand, off.",
  "Geleverde stand": "Delivered stage",
  "Gevraagd vermogen": "Requested power",
  "Handmatige stand": "Manual stage",
  "Hele periode": "Whole period",
  "{} uur": "{} h",
  "Vraag {}": "Demand {}",
  "Vraag {}.": "Demand {}.",
  "Alleen een icoon met warmtestralen op de apparaatkaart. Geen invloed op de regeling.": "Only an icon with heat rays on the device card. No effect on the control.",
  "Verplicht: het vermogen telt mee in de huisgrens, net als een kachel. VCC meet het niet zelf.": "Required: the power counts towards the house limit, just like a heater. VCC does not measure it itself.",
  "Wat de vloerverwarming trekt als hij aan staat (typeplaatje of de meterkast). Hij kent geen standen: aan is altijd dit vermogen. Hiermee telt hij mee in het huismaximum.": "What the floor heating draws when it is on (rating plate or the meter cupboard). It has no levels: on always means this power. This way it counts towards the house maximum.",
  "Volgorde waarin dit apparaat uitgaat als de huisaansluiting vol raakt: een lager nummer houdt zijn vermogen het langst.": "Order in which this device switches off when the house connection becomes full: a lower number keeps its power the longest.",
  "Alle sensoren…": "All sensors…",
  "Gewogen kamertemperatuur": "Weighted room temperature",
  "Kalibratie (te warm gemeten door de kachel)": "Calibration (how much the heater reads too warm)",
  "Kalibratie wissen": "Reset calibration",
  "Zeker weten? Klik nogmaals": "Sure? Click again",
  "Wist het verliesgetal, kp/ki en alle verzamelde periodes voor deze hele ruimte (niet de kalibratie van losse apparaten). Niet ongedaan te maken - overweeg eerst een instellingen-backup (zie Instellingen) te downloaden.":
    "Resets the loss number, kp/ki and all collected periods for this whole room (not the calibration of individual devices). Cannot be undone - consider downloading a settings backup first (see Settings).",
  "Geleerde waarden wissen": "Reset learned values",
  "Zeker weten? Klik nogmaals om te wissen": "Sure? Click again to reset",
  "Eigen periode…": "Custom period…", "Van": "From", "Tot": "To", "Toepassen": "Apply",
  "Herstellen vervangt de huidige instellingen en geleerde data door die uit het bestand.":
    "Restoring replaces the current settings and learned data with those from the file.",
  "Het vangnet is nu actief: de kachelmeting zit al op het doel.": "The safety net is active now: the heater reading is already at the target.",
  "Elektra · volgt nog": "Electricity · coming later",
  "Elektrische kachels in huis": "Electric heaters in the house",
  "Gas · volgt nog": "Gas · coming later",
  "Huisprioriteit per ruimte": "House priority per room",
  "Huis": "House",
  "Huis-overzicht": "House overview",
  "Instellingen die voor het hele huis of alle kachels tegelijk gelden.": "Settings that apply to the whole house or to every heater at once.",
  "Niet gekoppeld": "Not linked",
  "CV-ketel": "Boiler",
  "Aanvoerdoel": "Flow target",
  "Nu": "Now",
  "Sluiten": "Close",
  "Updates niet bekend: VCC is niet via HACS geïnstalleerd": "Updates unknown: VCC was not installed through HACS",
  "Er is een nieuwe versie": "A new version is available",
  "VCC in HACS openen": "Open VCC in HACS",
  "Release-notes op GitHub": "Release notes on GitHub",
  "Dit is de nieuwste versie": "This is the newest version",
  "Nieuw: {} {}": "New: {} {}",
  "Nieuwe versie {}": "New version {}",
  "stand": "stage",
  "Laatste beslissing": "Last decision",
  "Resetten in Optimalisatie…": "Reset in Optimization…",
  "{} periodes geleerd": "{} periods learned",
  "kijkt mee": "watching",
  "CV-brander": "CV burner",
  "Max. modulatie (instelling)": "Max. modulation (setting)",
  "Doel bereikt of virtuele ventilator uit": "Target reached or virtual fan off",
  "Home Assistant gestart; synchronisatie met de kachel aan": "Home Assistant started; synchronisation with the heater on",
  "stuurt mee": "contributes",
  "Niet beschikbaar": "Not available",
  "Beschikbaar": "Available",
  "Nog niets geleerd of leerstatus nog niet geladen.": "Nothing learned yet, or learning status not loaded yet.",
  "Open de thermostaat": "Open the thermostat",
  "CV verwarmt": "Central heating active",
  "Elektrische kachel verwarmt": "Electric heater active",
  "Verwacht komend uur": "Expected next hour",
  "Huis-netwerk": "House network",
  "Laatste 24 uur en de komende 12": "Last 24 hours and the next 12",
  "GAS-AANSLUITING": "GAS CONNECTION",
  "TAPWATER": "HOT WATER",
  "Gas (tapwater)": "Gas (hot water)",
  "Gas (verwarmen)": "Gas (heating)",
  "ELEKTRA-AANSLUITING": "ELECTRICITY CONNECTION",
  "ELEKTRISCHE VERWARMING": "ELECTRIC HEATING",
  "Vermogen onbekend": "Power unknown",
  "Overzicht": "Overview",
  "Overzicht en instellingen": "Overview and settings",
  "Instellingen en geleerde data herstellen uit een backup kan alleen een beheerder.": "Only an administrator can restore settings and learned data from a backup.",
  "Instellingen-backup: de instellingen en geleerde waarden van dit apparaat in één bestand.":
    "Settings backup: this device's settings and learned values in one file.",
  "Inzoomen": "Zoom in",
  "Kachelmeting": "Heater reading",
  "Kamer": "Room",
  "Kamer (echt)": "Room (actual)",
  "Kamer en verwachting": "Room and forecast",
  "Kamertemperatuur": "Room temperature",
  "Laden…": "Loading…",
  "Later": "Later",
  "Levert": "Delivers",
  "Nog niet beschikbaar in dit dev-paneel (staat wel in het bestaande paneel).": "Not yet available in this dev panel (it is in the existing panel).",
  "Nog niets geleerd; VCC gebruikt het startgetal.": "Nothing learned yet; VCC uses the starting figure.",
  "Onbekend": "Unknown",
  "Periodes": "Periods",
  "Prioriteit": "Priority",
  "Regeling: wie kiest de stand?": "Control: who picks the stage?",
  "Regelpad exporteren": "Export control path",
  "Regelpad laat per apparaat zien wat deze ruimte nu vraagt en welke keuze het apparaat daarop maakte.":
    "Control path shows, per device, what this room currently demands and what choice the device made in response.",
  "Regelpad-export: de huidige stand en beslissing van dit apparaat, als bestand voor diagnose.":
    "Control-path export: this device's current stage and decision, as a file for diagnosis.",
  "Ruimtes": "Rooms",
  "Sensor": "Sensor",
  "Sensoren laat zien welke kamer- en buitensensor VCC nu per apparaat gebruikt, en of er een waarschuwing is. Zonder kamersensor schat VCC de kamer uit de meting van het apparaat zelf; bij een kachel min hoeveel die te warm meet.":
    "Sensors shows which room and outdoor sensor VCC currently uses per device, and whether there is a warning. Without a room sensor, VCC estimates the room from what the device measures itself; for a heater, minus how much the heater overreads.",
  "Sleep de grepen om in te zoomen, of het venster om te verschuiven": "Drag the handles to zoom, or the window to pan",
  "Sleep over de grafiek om in te zoomen": "Drag over the chart to zoom",
  "Stand": "Stage",
  "Stand kachel": "Heater stage",
  "Huis-energiesensoren": "House energy sensors",
  "Voor het ketel-infoblok en de kleur van de CV-leidingen in het Huis-netwerk. Niets gekozen? Dan toont het infoblok een streepje en blijven de leidingen grijs.":
    "For the boiler info block and the colour of the CV pipes in the House network. Nothing chosen? The info block then shows a dash and the pipes stay grey.",
  "Vermogen (P1)": "Power (P1)",
  "Gas": "Gas",
  "Tapwaterdebiet": "Hot water flow",
  "Aanvoertemperatuur": "Supply temperature",
  "Retourtemperatuur": "Return temperature",
  "Stippellijn = startaanname, volle lijn = wat VCC eruit afleidt, gele streep = Laag.": "Dotted line = starting assumption, solid line = what VCC derives from it, yellow dash = Low.",
  "Telt mee": "Counts",
  "Temperatuur": "Temperature",
  "Thermostaat": "Thermostat",
  "Uit, bevriezen": "Off, freeze",
  "VCC regelt": "VCC controls",
  "VCC kiest de stand, met de werkwijze van de ruimte: {}. Die stel je in bij Instellingen > Ruimte-instellingen.": "VCC picks the stage, with the room's way of working: {}. Set it under Settings > Room settings.",
  "Hoe VCC de stand kiest, voor elk apparaat hier dat op \"VCC regelt\" staat (Bediening).": "How VCC picks the stage, for every device here set to \"VCC controls\" (Control).",
  "Of de ruimte blijft leren. Uit bevriest wat ze geleerd heeft; VCC regelt gewoon door met wat er al is.": "Whether the room keeps learning. Off freezes what it has learned; VCC keeps controlling with what is there.",
  "Dit paneel is VCC {}, Home Assistant draait VCC {}. Net bijgewerkt? Herstart dan Home Assistant en herlaad daarna deze pagina; tot dan kan het paneel fouten geven.": "This panel is VCC {}, Home Assistant runs VCC {}. Just updated? Then restart Home Assistant and reload this page afterwards; until then the panel can show errors.",
  "Uitzoomen": "Zoom out",
  "VCC leert per apparaat hoeveel vermogen deze ruimte nodig heeft bij elke buitentemperatuur, uit rustige periodes van een half uur waarin de kamer stabiel is en er geen andere warmtebron is. Kp bepaalt hoe sterk een tekort meteen bijstuurt; ki corrigeert trager na verloop van tijd.":
    "VCC learns per device how much power this room needs at every outdoor temperature, from quiet half-hour periods in which the room is steady and there is no other heat source. Kp determines how strongly a shortfall corrects immediately; ki corrects more slowly over time.",
  "Verliesgetal": "Loss figure",
  "Radiator zonder kraan": "Radiator without valve",
  "Geen kraan: VCC stuurt hem niet aan.": "No valve: VCC does not control it.",
  "Radiator zonder kraan (alleen naam)": "Radiator without valve (name only)",
  "Een radiator zonder kraan: VCC stuurt hem niet aan en toont hem alleen in het CV-netwerk. Geef hem een naam; daarna kies je de ruimte.": "A radiator without a valve: VCC does not control it and shows it only in the CV network. Give it a name; then choose the room.",
  "Naam van de radiator": "Name of the radiator",
  "Zo heet de radiator in VCC. Hij krijgt geen kraan.": "This is the radiator's name in VCC. It gets no valve.",
  "Radiator": "Radiator",
  "Geef de naam van de radiator.": "Give the name of the radiator.",
  "Een radiator zonder kraan hoort bij een ruimte die al in VCC staat. Kies zo'n ruimte.": "A radiator without a valve belongs to a room that is already in VCC. Choose such a room.",
  "{} staat al in deze ruimte.": "{} is already in this room.",
  "Kies de ruimte waar deze radiator hangt. Alleen ruimtes die al in VCC staan.": "Choose the room this radiator hangs in. Only rooms already in VCC.",
  "Radiator toevoegen…": "Adding radiator…",
  "Klopt alles? Dan zet VCC de radiator in de ruimte.": "All correct? Then VCC puts the radiator in the room.",
  "Naam": "Name",
  "Bijvoorbeeld: Erker": "For example: Bay window",
  "Zo heet de kraan in VCC. Leeg laten geeft de naam van de HA-entiteit.": "This is the valve's name in VCC. Leave it empty to use the name of the HA entity.",
  "Kraan koppelen: {}": "Link valve: {}",
  "Mag nu max {} W.": "May use up to {} W now.",
  "Invloed op de ruimte": "Influence on the room",
  "nog geen beslissing": "no decision yet",
  "Vraagt {} · krijgt na voorrang {} · stand {}": "Asks {} · gets {} after priority · stand {}",
  "Vraagt {} · krijgt na voorrang {}": "Asks {} · gets {} after priority",
  "Vraagt {} · stand {}": "Asks {} · stand {}",
  "Vraagt {}": "Asks {}",
  "Geleerd per buitentemperatuur": "Learned per outdoor temperature",
  "weinig periodes": "few periods",
  " · weinig periodes": " · few periods",
  "% van Hoog": "% of High",
  "buitentemperatuur (°C)": "outdoor temperature (°C)",
  "stip = een buitentemperatuurband; groter = meer periodes": "dot = one outdoor-temperature band; bigger = more periods",
  "volle lijn = waar VCC mee rekent, een stap per band": "solid line = what VCC calculates with, one step per band",
  "stippellijn = startaanname": "dotted line = starting assumption",
  "gele streep = Laag": "amber line = Low",
  "balk onder de grafiek = periodes per band (donker = meer)": "bar below the chart = periods per band (darker = more)",
  "nu = de buitentemperatuur nu": "now = current outdoor temperature",
  "Vermogen": "Power",
  "Vermogen nodig per buitentemperatuur": "Power needed per outdoor temperature",
  "Verwacht vs. gedaan": "Expected vs. actual",
  "Verwachte vraag": "Expected demand",
  "Verwachting laden…": "Loading forecast…",
  "Verwachting nu": "Forecast now",
  "Vraag": "Demand",
  "Vraag nu": "Demand now",
  "Waarde": "Value",
  "Warmtevraag per ruimte": "Heat demand per room",
  "Weerbron (eerst)": "Weather source (first)",
  "Welke sensor of weerstation VCC voor het hele huis als buitentemperatuur gebruikt.": "Which sensor or weather station VCC uses as the outdoor temperature for the whole house.",
  "Zonder ingreep": "Without intervention",
  "andere warmtebron": "other heat source",
  "buiten": "outside",
  "doorleren staat uit": "learning paused",
  "gebruikt": "used",
  "geen waarde": "no value",
  "geleerd": "learned",
  "kachel onbereikbaar": "heater unavailable",
  "handmatige stand": "manual stage",
  "VCC kiest de stand niet": "VCC does not choose the stage",
  "handbediening op de kachel": "hand control on the heater",
  "kamer ruim boven het doel": "room well above target",
  "Overgeslagen periodes": "Skipped periods",
  "Na Opslaan staan wijzigingen in de integratie-instellingen (dezelfde als via Configureren) en blijven ze bewaard na een herstart. De kachel herlaadt dan kort.":
    "After Save, changes are in the integration settings (the same as under Configure) and stay after a restart. The heater then reloads briefly.",
  "Integratie-instellingen openen": "Open integration settings",
  "kamer niet stabiel": "room not steady",
  "ki (trage correctie)": "ki (slow correction)",
  "kijkt nog alleen mee": "watching only so far",
  "kp (ingrijpfactor per °C tekort)": "kp (correction per °C shortfall)",
  "niet gebruikt": "not used",
  "start": "starting",
  "stuurt mee bij het kiezen van de stand": "contributes to choosing the stage",
  "te warm buiten": "too warm outside",
  "telt niet mee": "not included",
  "thermostaat uit": "thermostat off",
  "een ander apparaat in de ruimte verwarmt": "another device in the room is heating",
  "verschilt per kachel": "differs per heater",
  "verzamelt een rustige periode": "collecting a quiet period",
  "wijkt af, tijdelijk uitgesloten": "outlier, temporarily excluded",
  "zonder buitentemperatuur": "without outdoor temperature",
  // T`` tagged-template keys (brontekst met {} als plaatshouder)
  "In beeld: {}": "In view: {}",
  "Niet beschikbaar: {}": "Not available: {}",
  "Verwachting niet beschikbaar: {}": "Forecast not available: {}",
  "Staat uit, vraag is {}.": "Off, demand is {}.",
  "Stand {}.": "Stage {}.",
  "Stand {} bij {} vraag.": "Stage {} at {} demand.",
  "Nu vraagt deze ruimte {} van het vermogen.": "This room now demands {} of the power.",
  "gevraagd {}": "requested {}",
  "stand {}": "stage {}",
  "Regelpad-export: de stand en de beslissingen van dit apparaat, zonder namen of ids, als bestand om te delen.": "Control path export: the state and decisions of this device, without names or ids, as a file you can share.",
  "De cycli liggen dicht bij elkaar.": "The cycles are close together.",
  "De cycli verschillen een beetje; meer cycli geven een zekerder getal.": "The cycles differ a little; more cycles give a more certain number.",
  "De cycli verschillen veel of het zijn er te weinig: meet opnieuw met meer cycli.": "The cycles differ a lot or there are too few: measure again with more cycles.",
  "VCC leert nu niet bij; wat al geleerd is blijft staan": "VCC is not learning now; what it learned stays",
  "Commando verstuurd: {}; poging {}": "Command sent: {}; attempt {}",
  "Commando verstuurd: {}": "Command sent: {}",
  "Doorleren aan": "Keep learning on",
  "Doorleren uit: geleerde waarden bevroren": "Keep learning off: learned values frozen",
  "Gewijzigd: kamersensoren van de ruimte": "Changed: room sensors of the room",
  "Geleerde waarden gewist": "Learned values cleared",
  "Kalibratie te warm gemeten gewist": "Too-warm reading calibration cleared",
  "Instellingen en geleerde waarden herladen uit backup": "Settings and learned values restored from a backup",
  "Wijzigingen aan de kachel overgenomen: {}": "Physical changes accepted: {}",
  "{}; alleen dit apparaat, de ruimte houdt zijn doel": "{}; this device only, the room keeps its target",
  "Doel bereikt": "Setpoint reached",
  "Wacht op een temperatuur": "Waiting for temperature",
  "Wacht tot Home Assistant is gestart": "Waiting for Home Assistant startup",
  "Wacht op de thermostaat": "Waiting for physical thermostat",
  "Wacht op de kachel; die moet eerst uit": "Waiting for physical heater; OFF required",
  "Synchroniseren": "Synchronizing",
  "In rust": "Idle",
  "Commando mislukt": "Command failed",
  "Uit bevestigd": "Off confirmed",
  "Uit gevraagd; wacht op bevestiging van de kachel": "OFF requested; awaiting physical confirmation",
  "Eco: 1-op-1 doorgeven": "Eco passthrough",
  "Vermogensgrens: uitgezet": "Power limit: switched off",
  "Wijziging aan de kachel verlopen": "Physical change group expired",
  "Wijziging aan de kachel niet overgenomen: niet beschikbaar of uitgezet": "Physical change rejected: unavailable or disabled",
  "Wijzigingen aan de kachel na controle niet overgenomen": "Physical changes rejected after verification",
  "Interventiefactor": "Intervention factor",
  "Vermogensgrens van de ruimte": "Room power limit",
  "Verwarmen gevraagd: {}": "Heating requested: {}",
  "Elektrische verwarming aan, instelpunt {} °C": "Electric heating on, setpoint {} °C",
  "Instelpunt {} °C (doel {} °C plus {} °C vooruit)": "Setpoint {} °C (target {} °C plus {} °C anticipation)",
  "Instelpunt {} °C (niets vooruit)": "Setpoint {} °C (no anticipation)",
  "Wacht op bevestiging: {}": "Waiting for confirmation: {}",
  "Bevestigd: {}": "Confirmed: {}",
  "Niet bevestigd: gevraagd {}, Home Assistant meldt {}": "Not confirmed: requested {}, Home Assistant reports {}",
  "Mogelijk aan de kachel gewijzigd: {}": "Possibly changed on the heater: {}",
  "Aan de kachel gewijzigd: {}": "Changed on the heater: {}",
  "Wijziging aan de kachel overnemen mislukt: {}": "Physical change apply failed: {}",
  "Houdt {} aan": "Holding {}",
  "Wacht op {}": "Waiting for {}",
  "Klein tonen": "Small tiles",
  "Grote kaarten": "Large cards",
  "Thermostaat uit: VCC verwarmt niet": "Virtual HVAC off / heating not permitted",
  "De kachel regelt zelf het vermogen": "Physical heater controls power",
  "Niet doorgegeven: kachel niet beschikbaar": "Passthrough command not sent: physical heater unavailable",
  "Te warm: beveiliging bij 1-op-1 doorgeven": "Overshoot safety in passthrough",
  "Kachelmeting {} °C op de grens van {} °C": "Heater reading {} °C at the limit of {} °C",
  "Te warm: kamer {} °C, doel {} °C plus {} °C": "Too warm: room {} °C, target {} °C plus {} °C",
  "Wacht tot de vraag {} s gelijk blijft": "Waiting until the demand stays the same for {} s",
  "Vraag is stabiel; verschil {} °C": "Demand is stable; difference {} °C",
  "VCC rekent met {} door de wind": "VCC calculates with {} because of the wind",
  "Door de wind koelt het huis sneller af. VCC rekent daarom met {} in plaats van {}.": "The wind cools the house faster. That is why VCC calculates with {} instead of {}.",
  "km/u": "km/h",
  "VCC rekent met {}": "VCC calculates with {}",
  "VCC rekent met": "VCC calculates with",
  "VCC rekent met (wind)": "VCC calculates with (wind)",
  "Wind": "Wind",
  "{} tot {}°C buiten": "{} to {}°C outside",
  "{} periodes": "{} periods",
  "{} bruikbare periodes geleerd": "{} usable periods learned",
  "{} tot {} °C buiten: {} %/°C uit {} periodes": "{} to {} °C outside: {} %/°C from {} periods",
  "Vermogen nodig om {} te houden, als deel van het volle vermogen, per buitentemperatuur (2 °C breed).":
    "Power needed to hold {}, as a share of full power, per outdoor temperature (2 °C wide).",
  "De kamersensor \"{}\" is onbeschikbaar of weg. VCC rekent nu met de kachelmeting min te warm gemeten, tot de sensor terug is.":
    "The room sensor \"{}\" is unavailable or gone. VCC now uses the heater reading minus the overread, until the sensor is back.",
  "De kamersensor \"{}\" zit ook bij een andere kachel in een andere ruimte. Een sensor hoort bij één ruimte; haal hem bij een van beide weg.":
    "The room sensor \"{}\" is also assigned to another heater in another room. A sensor belongs to one room; remove it from one of the two.",
  "Melding: {}": "Notice: {}",
  "De kamersensor \"{}\" geeft nu geen waarde. VCC rekent met de andere sensoren, of met de kachelmeting als er geen andere is.":
    "The room sensor \"{}\" has no value right now. VCC uses the other sensors, or the heater reading if there is none.",
  "VCC heeft geleerd dat de kachel op {} {} te warm meet. Meer dan {} rekent VCC niet, dus de kamer kan kouder blijven dan het doel. Een vaste tweede sensor lost dat op.":
    "VCC learned that on {} the heater reads {} too warm. VCC counts no more than {}, so the room can stay colder than the target. A permanent second sensor fixes that.",
  "{} verwacht": "{} expected",
  "Ophalen is mislukt: {}": "Fetching failed: {}",
  "Laatst bijgewerkt: {}": "Last updated: {}",
  "Kamertemperatuur en doel": "Room temperature and target",
  "Temperaturen": "Temperatures",
  "Verwarming": "Heating",
  "Leren": "Learning",
  "VCC leert per ruimte hoeveel vermogen nodig is bij elke buitentemperatuur, uit rustige halve uren. Bijstuurkracht werkt meteen, Trage correctie langzaam.": "VCC learns per room how much power is needed at each outdoor temperature, from calm half hours. Correction strength acts at once, Slow correction slowly.",
  "Per apparaat": "Per device",
  "Details": "Details",
  "Regelaar": "Controller",
  "CV-ketel + regelaar": "Boiler + controller",
  "Gasaansluiting": "Gas connection",
  "Elektra-aansluiting": "Electricity connection",
  "Gas nu": "Gas now",
  "Debiet nu": "Flow now",
  "Kachels aan": "Heaters on",
  "geen P1-meter": "no P1 meter",
  "Naar de gasgrafiek": "To the gas chart",
  "Naar de buitengrafiek": "To the outdoor chart",
  "Meer": "More",
  "Nog geen gasmeter gekoppeld - kies die bij Huis > Instellingen.": "No gas meter linked yet - choose one under House > Settings.",
  "Nog geen tapwaterdebiet gekoppeld - kies dat bij Huis > Instellingen.": "No hot water flow sensor linked yet - choose one under House > Settings.",
  "Nu → doel per ruimte. Klik op een ruimte om hem te openen.": "Now → target per room. Click a room to open it.",
  "Klik op een ruimte om hem te openen.": "Click a room to open it.",
  "Er wordt nu nergens verwarmd.": "Nothing is heating right now.",
  "Ruimte-instellingen": "Room settings",
  "Bij een CV-kraan of CV-thermostaat bepaalt de factor mee hoeveel voorsprong de ruimte krijgt. De maximale voorsprong stel je per apparaat in.": "With a CV valve or CV thermostat, the factor helps decide how much head start the room gets. You set the maximum head start per device.",
  "Bij een elektrische kachel werkt de factor alleen als VCC de stand kiest: lerende werkwijze, comfort en automatische stand.": "With an electric heater, the factor only works when VCC picks the stage: learning way of working, comfort and automatic stage.",
  "Radiatoren zonder kraan": "Radiators without valve",
  "Radiatoren in deze ruimte zonder regeling: VCC stuurt er niets mee aan. Scheid de namen met een komma.": "Radiators in this room without control: VCC sends them nothing. Separate the names with a comma.",
  "Wijzigen bij Huis > Elektrische verwarming, waar de volgorde van alle ruimtes staat.": "Change it under House > Electric heating, where the order of all rooms is.",
  "Gelden voor de hele ruimte: de ruimte bewaart ze één keer, voor elk apparaat hier.": "These apply to the whole room: the room keeps them once, for every device here.",
  "Eén lijst voor de hele ruimte. Toevoegen en verwijderen bij Sensoren.": "One list for the whole room. Add and remove them under Sensors.",
  "Geen: de meting van het apparaat telt.": "None: the device's own reading counts.",
  "{} van {} sensoren gebruikt": "{} of {} sensors used",
  "Apparaat wijzigen": "Change device",
  "Pas een apparaat aan dat VCC al regelt, of haal het uit VCC.": "Change a device VCC already controls, or remove it from VCC.",
  "Instellingen opslaan…": "Saving settings…",
  "Verwijderen…": "Removing…",
  "Verwijderd uit VCC: {}.": "Removed from VCC: {}.",
  "Opgeslagen: {}{}.": "Saved: {}{}.",
  "Nog een wijzigen": "Change another",
  "{} uit VCC verwijderen?": "Remove {} from VCC?",
  "VCC stopt met regelen en wist de instellingen, het geleerde en het regelpad van dit apparaat. Het apparaat zelf blijft in Home Assistant.": "VCC stops controlling it and deletes this device's settings, learned data and decision log. The device itself stays in Home Assistant.",
  "Wat {} samen heeft geleerd blijft bewaard voor {}.": "What {} learned together is kept for {}.",
  "Dit is niet terug te draaien.": "This cannot be undone.",
  "Terug naar de ruimte": "Back to the room",
  "Met de hand op het apparaat gezet: doel {}, de ruimte {}. De andere apparaten regelen bij; een nieuw ruimtedoel zet dit terug.": "Set by hand on the device: target {}, the room {}. The other devices make up for it; a new room target sets it back.",
  "Download eerst een backup als je het later wilt terugzetten.": "Download a backup first if you may want to restore it later.",
  "Backup gedownload ✓": "Backup downloaded ✓",
  "Niet verwijderen": "Don't remove",
  "Ja, verwijderen": "Yes, remove",
  "Kies het apparaat. Daarna loop je dezelfde stappen door als bij toevoegen, met de huidige waarden al ingevuld.": "Choose the device. Then you go through the same steps as when adding, with the current values filled in.",
  "Verwijderen": "Remove",
  "Haalt het apparaat uit VCC. Het apparaat zelf blijft in Home Assistant.": "Removes the device from VCC. The device itself stays in Home Assistant.",
  "Uit VCC verwijderen…": "Remove from VCC…",
  "Klopt alles? Dan slaat VCC de wijzigingen op.": "All correct? Then VCC saves the changes.",
  "Opslaan": "Save",
  "De huidige instellingen van dit apparaat zijn niet te laden.": "The current settings of this device could not be loaded.",
  "Hoe VCC dit apparaat regelt. Een hogere ingrijpfactor laat het geleerde meer meesturen.": "How VCC controls this device. A higher intervention factor lets what it learned steer more.",
  "Het vermogen op Hoog is hoger dan het maximum van de ruimte.": "The power on High is above the room maximum.",
  "Wat VCC doet": "What VCC does",
  "Alleen de bandregeling. VCC kijkt mee en leert.": "Band control only. VCC watches and learns.",
  "Driekwart band, een kwart geleerd advies. Zegt de band uit, dan gaat de kachel uit.": "Three quarters band, one quarter learned advice. When band control says off, the heater goes off.",
  "Half om half. Zegt de band uit, dan loopt het geleerde deel door tot net boven het doel.": "Half and half. When band control says off, the learned share carries on until just above the target.",
  "Een kwart band, driekwart geleerd advies; verder als bij 50%.": "One quarter band, three quarters learned advice; otherwise as at 50%.",
  "Alleen het geleerde advies.": "Learned advice only.",
  "{} verwijderen": "Remove {}",
  "Kamersensor kiezen": "Choose a room sensor",
  "Kies een sensor…": "Choose a sensor…",
  "In deze ruimte": "In this room",
  "Zonder ruimte": "Without a room",
  "Sensor toevoegen": "Add sensor",
  "Geen andere temperatuursensor in deze ruimte of zonder ruimte gevonden.": "No other temperature sensor found in this room or without a room.",
  "Opslaan…": "Saving…",
  "Alleen temperatuursensoren uit deze ruimte of zonder ruimte. De lijst geldt voor de hele ruimte.": "Only temperature sensors from this room or without a room. The list applies to the whole room.",
  "Deze backup bevat ook de ruimte-instellingen (interventiefactor, werkwijze, Doorleren, prioriteit, ruimte-maximum, kamersensoren). Die gelden voor alle apparaten in {}. Ook die van de ruimte overschrijven? OK: ja. Annuleren: alleen dit apparaat.": "This backup also holds the room settings (intervention factor, strategy, Keep learning, priority, room power limit, room sensors). They apply to every device in {}. Overwrite the room's too? OK: yes. Cancel: only this device.",
  "verwarmt met CV en elektrisch": "heating with central heating and electric",
  "verwarmt niet": "not heating",
  "{}: {}, doel {}, {}": "{}: {}, target {}, {}",
  "op doel": "on target",
  "te koud": "too cold",
  "apparaat onbereikbaar": "device unreachable",
  "geen meting": "no reading",
  "zoveel warmte heeft de ruimte nu nodig": "how much heat the room needs now",
  "zoveel geven de apparaten nu": "what the devices give now",
  "VCC blijft bijleren wat de ruimte nodig heeft": "VCC keeps learning what the room needs",
  "zoveel is er straks nodig, volgens het weer en wat VCC leerde": "what will be needed soon, from the weather and what VCC learned",
  "doel {}": "target {}",
  "Meten": "Measure",
  "Beslissen": "Decide",
  "Mengen": "Mix",
  "Uitvoeren": "Carry out",
  "Effect": "Effect",
  "kamer": "room",
  "doel": "target",
  "tekort": "shortfall",
  "band": "band",
  "ingreep": "intervention",
  "gevraagd": "requested",
  "kamersensoren": "room sensors",
  "kachelmeting, min te warm gemeten": "heater reading minus the reads-too-warm value",
  "kachelmeting, nog zonder correctie": "heater reading, not yet corrected",
  "Bron van de kamertemperatuur": "Source of the room temperature",
  "Tekort": "Shortfall",
  "Bandadvies": "Band advice",
  "Bandadvies, waarom": "Band advice, why",
  "Geleerd advies": "Learned advice",
  "Basis (geleerd vermogen bij dit doel)": "Base (learned power at this target)",
  "Correctie op het tekort": "Correction for the shortfall",
  "Trage correctie": "Slow correction",
  "Gevraagd": "Requested",
  "Toelichting": "Explanation",
  "Toegepast": "Applied",
  "geleerd advies": "learned advice",
  "bandadvies": "band advice",
  "Plan": "Plan",
  "Wachttijd": "Wait time",
  "Toegewezen vraag": "Allocated demand",
  "Verdeling over het huis": "Share of the house",
  "Laatste actie": "Last action",
  "op of boven het doel": "at or above target",
  "tekort {}, onder de herstartgrens van {}": "shortfall {}, below the restart threshold of {}",
  "tekort {}; drempels medium {}, high {}, hysterese {}; was {}": "shortfall {}; thresholds medium {}, high {}, hysteresis {}; was {}",
  "handmatige stand {}": "manual stage {}",
  "gemengd: band en geleerd advies samen": "mixed: band and learned advice together",
  "band zegt uit; het geleerde deel loopt door tot net boven het doel": "band says off; the learned part continues until just above the target",
  "band zegt uit; uit blijft uit": "band says off; off stays off",
  "{} van {}": "{} of {}",
  "Totaal kachelvermogen": "Total heater power",
  "Nu vrij voor kachels": "Free for heaters now",
  "(onvolledig)": "(incomplete)",
  "Vermogen van {} ontbreekt: vul het in via Apparaat wijzigen": "Power of {} is missing: fill it in via Change device",
  "Vermogen nu": "Power now",
  "Huisgrens": "House limit",
};

// Een tab die openstaat tijdens een herstart na een update laadt het nieuwe bestand in een
// pagina die de oude versie al registreerde: dan niet opnieuw registreren (dat geeft een fout
// in de log); de melding over de versie vraagt om de pagina te herladen.

export function setLang(lang) {
  LANG = lang.toLowerCase().startsWith("nl") ? "nl" : "en";
  LOC = lang;
}

// Het paneel hergebruikt elementen bij het bijwerken. Voor een invulveld, keuzelijst of vinkje is dat niet
// genoeg: wat de gebruiker ooit invulde blijft zichtbaar, ook als het element na een nieuwe sortering een
// andere regel toont. Deze twee functies zetten dan de juiste waarde terug.
export function controlState(el) {
  if (el.tagName !== "INPUT" && el.tagName !== "SELECT" && el.tagName !== "TEXTAREA") return null;
  const data = [...el.attributes].filter((a) => a.name.startsWith("data-")).map((a) => `${a.name}=${a.value}`).join("|");
  const chosen = el.tagName === "SELECT" ? el.querySelector("option[selected]")?.getAttribute("value") ?? null : null;
  return { data, value: el.getAttribute("value"), checked: el.hasAttribute("checked"), chosen };
}

// `el` is het bestaande element (attributen al bijgewerkt), `next` het nieuwe, `before` de toestand van vóór het
// bijwerken. Niets veranderd aan de regel of de waarde: dan blijft wat de gebruiker aan het typen is staan.
export function syncFormControl(el, next, before, focused) {
  if (!before || el.type === "file") return;
  const now = controlState(el);
  const other = now.data !== before.data; // het element toont nu een andere regel
  if (el === focused && !other) return;
  if (el.type === "checkbox" || el.type === "radio") {
    if (other || now.checked !== before.checked) el.checked = next.hasAttribute("checked");
  } else if (el.tagName === "SELECT") {
    if (other || now.chosen !== before.chosen) el.value = next.value;
  } else if (other || now.value !== before.value) {
    el.value = next.getAttribute("value") ?? (el.tagName === "TEXTAREA" ? next.value : "");
  }
}
