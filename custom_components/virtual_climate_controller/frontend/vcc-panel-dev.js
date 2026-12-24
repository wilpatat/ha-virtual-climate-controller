// Tijdelijk dev-paneel voor het UI-herontwerp (fase 4e). Groeit fase voor fase naar de
// echte schermindeling; bewijst elke fase dat de sidebar-entry werkt met dezelfde data als
// het bestaande paneel (vcc-panel.js). Geen framework, geen bundler - verdwijnt weer zodra
// de cutover naar het nieuwe ontwerp klaar is.
import { buildRiserSegments } from "./vcc-pipes.js";
import { rankEntities, fitsField, SENSOR_FIELDS } from "./vcc-sensors.js";
import { KINDS, wizardSteps, editSteps, keptSensors, candidateEntities, roomSensorChoices, templatesFromFile, canKeepLearned, buildBackup, roomOf, wizardProblem, templateClass, fittingKinds, roomPowerNotice } from "./vcc-wizard.js";
import { colorVars, colorVar, roomStatus, ringSvg, heatColor } from "./vcc-colors.js";
import { roomLayers, deviceLayers, firstDecision, interventionRelevant, noValveRadiators, deviceInfluence, lossDotRadius, fewPeriods } from "./vcc-regelpad.js";
import { encodeAddress, decodeAddress } from "./vcc-address.js";
import { electricSummary, meterFraction } from "./vcc-electric.js";
import { houseChartSources, sourceIds, houseChartSeries, gasIsMeter, numericPoints, houseHeatKinds, cvRooms, boilerSummary } from "./vcc-house-charts.js";

const DOMAIN = "virtual_climate_controller";
// The version this panel file belongs to; equal to manifest.json's (tests/test_panel_version.py
// checks that). After an update the files are new straight away but the backend only after a
// restart, and a page left open keeps the old panel until it is reloaded: when the two differ
// the panel says so instead of failing on calls the other side does not know.
const VCC_VERSION = "0.10.0b9";

// Taal: volgt de taal van de Home Assistant-gebruiker, net als vcc-panel.js. Nederlands is
// de brontekst in dit bestand zelf; EN (onderaan) houdt de Engelse vertaling per Nederlandse
// zin. Letterlijke port van vcc-panel.js's LANG/t/T.
let LANG = "nl";
let LOC = "nl";
const t = (s) => (LANG === "nl" ? s : (EN[s] ?? s));
// Tagged template: T`Kamer ${x}` zoekt "Kamer {}" op en vult de waarden op volgorde in ({0}, {1} om te verwisselen).
const T = (strings, ...vals) => {
  const key = strings.join("{}");
  const tpl = LANG === "nl" ? key : (EN[key] ?? key);
  let i = 0;
  return tpl.replace(/\{(\d*)\}/g, (_, n) => String(n === "" ? vals[i++] ?? "" : vals[Number(n)] ?? ""));
};

// Bedieningsblok: letterlijke tekst-port van vcc-panel.js's eigen MODE_NAMES/MODE_WHO/MODE_HELP
// en MANUAL_POWERS - dezelfde namen en uitleg, niet een eigen, afwijkende formulering.
const MODE_NAMES = { learning: "Lerende regeling", band: "Bandregeling", eco: "Eco van de kachel", passthrough: "1-op-1 doorgeven" };
// V26: op de apparaatkaart alleen wie regelt; Lerend/Band is de werkwijze van de ruimte.
const DEVICE_MODE_NAMES = { vcc: "VCC regelt", eco: "Eco van de kachel", passthrough: "1-op-1 doorgeven" };
const MODE_WHO = {
  learning: "VCC kiest, en leert van je kamer", band: "VCC kiest met vaste drempels",
  eco: "de kachel kiest zelf (Eco)", passthrough: "de kachel kiest zelf; VCC geeft alleen het doel door",
};
const MODE_HELP = {
  learning: "VCC mengt de bandregeling met wat het over je kamer geleerd heeft, volgens de ingrijpfactor. Bij 0% werkt het precies als de bandregeling.",
  band: "VCC kiest Low, Medium of High uit het verschil tussen doel en kamer, en zet de kachel uit op het doel. Er wordt niets geleerd dat meestuurt.",
  eco: "VCC zet de kachel in zijn eigen Eco-stand en laat de stand aan de kachel. VCC zet hem alleen uit als de thermostaat uit staat of het te warm wordt.",
  passthrough: "VCC stuurt Uit/Aan en het doel 1-op-1 door; de kachel regelt zelf (en kan naar zijn eigen Auto gaan).",
};
const MANUAL_POWERS = ["auto", "off", "low", "medium", "high"];
const MANUAL_POWER_LABEL = { auto: "Automatisch", off: "Uit", low: "Low", medium: "Medium", high: "High" };

// V31, variant A (24-12): de legenda onder de Optimalisatie-grafiek, in de plaats van de
// losse uitleg eronder. Elk symbool is een klein SVG dat dezelfde stijl herhaalt als de grafiek.
function lossSwatch(kind) {
  const shapes = {
    dot: '<circle cx="9" cy="6" r="4" fill="var(--vcc-delivered)" fill-opacity=".85"/>',
    line: '<line x1="0" x2="18" y1="6" y2="6" stroke="var(--primary-text-color, #fff)" stroke-width="1.6"/>',
    dash: '<line x1="0" x2="18" y1="6" y2="6" stroke="var(--secondary-text-color, #999)" stroke-width="1.2" stroke-dasharray="2 4"/>',
    amber: '<line x1="0" x2="18" y1="6" y2="6" stroke="rgba(230,160,90,.9)" stroke-dasharray="4 4"/>',
    bar: '<rect x="0" y="2" width="18" height="8" rx="2" fill="var(--vcc-delivered)" fill-opacity=".6"/>',
    now: '<circle cx="9" cy="6" r="4" fill="var(--vcc-room)"/>',
  };
  return `<svg width="18" height="12" viewBox="0 0 18 12" aria-hidden="true" style="flex:none">${shapes[kind]}</svg>`;
}
function lossLegend() {
  const items = [
    ["dot", t("stip = een buitentemperatuurband; groter = meer periodes")],
    ["line", t("volle lijn = wat VCC eruit afleidt")],
    ["dash", t("stippellijn = startaanname")],
    ["amber", t("gele streep = Low")],
    ["bar", t("balk onder de grafiek = periodes per band (donker = meer)")],
    ["now", t("nu = de buitentemperatuur nu")],
  ];
  return `<ul class="loss-legend" style="list-style:none;margin:6px 0 0;padding:0;display:grid;gap:4px 14px;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));font-size:12px;color:var(--secondary-text-color, #999)">${items.map(([k, label]) => `<li style="display:flex;align-items:center;gap:6px">${lossSwatch(k)}<span>${esc(label)}</span></li>`).join("")}</ul>`;
}

// Instellingen: letterlijke port van vcc-panel.js's SPEC_NAMES/SPEC_DESC_NL (de Nederlandse
// namen/uitleg voor number.SPECS, die zelf alleen Engels teruggeeft), aangevuld met de drie
// velden waar het oude paneel zelf nog geen Nederlandse tekst voor heeft (room_priority/
// house_priority/anticipation_max) - dezelfde bewoording als Stap D al gebruikte.
const NAME_NL = {
  power_low: "Vermogen Low", power_medium: "Vermogen Medium",
  intervention: "Ingrijpfactor", kp: "Bijstuurkracht", ki: "Trage correctie", lead_low: "Te warm gemeten op Low",
  lead_medium: "Te warm gemeten op Medium", lead_high: "Te warm gemeten op High", lag_minutes: "Naijltijd",
  lead_cap: "Maximaal te warm gemeten", lead_fade_after: "Vangnet: te warm gemeten afbouwen na",
  medium: "Drempel Medium", high: "Drempel High", hysteresis: "Opnieuw aan vanaf", delay: "Stabiliteitsvertraging",
  max_overshoot: "Maximale overshoot", heater_limit: "Harde grens kachelmeting", manual_expiry: "Handmatige stand en handbediening duren",
  feedback_delay: "Wachttijd terugmelding", room_priority: "Room-prioriteit", house_priority: "House-prioriteit",
  anticipation_max: "Maximale boost op het doel",
  power_high_watts: "Vermogen op Hoog (W)", room_max_power_watts: "Ruimte-maximum vermogen (W)",
};
const DESC_NL = {
  medium: "Tekort waarbij Medium in aanmerking komt. Hysterese en stabiliteitsvertraging gelden ook.",
  high: "Tekort waarbij High in aanmerking komt. Moet groter zijn dan de drempel voor Medium.",
  hysteresis: "Dode zone om snel heen en weer schakelen rond een drempel te voorkomen.",
  delay: "Zo lang moet een nieuwe vraag gelijk blijven voor een gewone standwissel. Uit gaat meteen.",
  max_overshoot: "Extra uitschakelgrens boven het doel, in software. Geen vervanging van de beveiliging van de kachel.",
  feedback_delay: "Wachttijd om wijzigingen aan de kachel te bundelen en de terugmelding te controleren. Vertraagt een veiligheids-uit niet.",
  intervention: "Hoeveel het lerend advies meetelt, 0 tot 100 %. Bij 0 % kijkt VCC alleen mee en leert; de bandregeling schakelt.",
  heater_limit: "Harde grens op de eigen meting van de kachel (die loopt voor op de kamer). Op of boven deze waarde gaat de kachel uit, in elke regeling behalve 1-op-1 doorgeven.",
  kp: "Lerende regeling: extra procent vermogen per °C dat de kamer onder het doel zit.",
  ki: "Lerende regeling: hoe snel de trage correctie opbouwt, in procent per °C per uur (begrensd op ±20 %).",
  lead_low: "Hoeveel de eigen meting van de kachel voorloopt op de kamer na een tijdje op Low. Startwaarde: met een kamersensor leert VCC dit zelf.",
  lead_medium: "Hoeveel de eigen meting van de kachel voorloopt op de kamer na een tijdje op Medium. Startwaarde: met een kamersensor leert VCC dit zelf.",
  lead_high: "Hoeveel de eigen meting van de kachel voorloopt op de kamer na een tijdje op High. Startwaarde: met een kamersensor leert VCC dit zelf.",
  power_low: "Vermogen van Low als procent van High (Alutherm 2000: 800 van 2000 W = 40 %). Gebruikt door de lerende regeling en de blokplanner. Een andere waarde verandert wat het geleerde verliesgetal betekent: wis de leerdata na een grote wijziging.",
  power_medium: "Vermogen van Medium als procent van High (Alutherm 2000: 1200 van 2000 W = 60 %). Moet boven Low liggen.",
  lag_minutes: "Hoe snel het te warm meten opbouwt of wegzakt na een standwissel (tijdconstante).",
  lead_cap: "Zoveel graden trekt VCC hooguit af van de kachelmeting, wat er ook geleerd of ingesteld is. Een kleine correctie is veilig; meet de kachel veel meer te warm, plaats dan een tweede sensor.",
  lead_fade_after: "Vangnet: zit de kachelmeting al op het doel maar de schatting niet, en stookt de kachel al zo lang achter elkaar, dan bouwt VCC de correctie in 30 minuten af naar 0. Na 30 minuten uit geldt de gewone correctie weer. 0 zet het vangnet uit.",
  manual_expiry: "Zo lang duren een handmatige stand en handbediening op de kachel voordat VCC weer regelt (standaard 120 minuten, net als een handmatige wijziging in Smart Heating Control). 0 houdt een handmatige stand vast tot je hem wijzigt; handbediening duurt dan 120 minuten.",
  room_priority: "Geldt voor de hele ruimte: bij een tekort krijgt het apparaat met de hoogste prioriteit in deze ruimte voorrang.",
  house_priority: "Huisbrede prioriteit: de volgorde waarin elektrische kachels terugschakelen als de huisaansluiting vol raakt. Een lager nummer houdt zijn vermogen het langst.",
  anticipation_max: "Hoeveel het doel hooguit vooruit mag lopen om een koude start eerder te verwarmen.",
  power_high_watts: "Het eigen vermogen van deze kachel op High, in Watt. Low en Medium (bij Vermogen hierboven) worden hier automatisch uit teruggerekend. 0 laat het open: dan geldt geen huis- of ruimtegrens voor deze kachel.",
  room_max_power_watts: "Maximaal gecombineerd vermogen, in Watt, dat de groep/zekering van deze ruimte mag trekken. 0 betekent geen grens.",
};

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// Laatste keuze onthouden (2026-12-22, besluit van de eigenaar: per browser, via
// localStorage): welke ruimte of Huis open stond, en welke panelen in de knoppenrij -
// één keuze voor alle ruimtes en een aparte voor Huis. Ontbreekt/faalt de opslag
// (privévenster, geblokkeerd), dan gewoon de standaard: Huis, niets open.
const PREFS_KEY = "vcc-panel.prefs.v1";
const loadPrefs = () => {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch (e) { return {}; }
};
const num = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
const fmt = (v, digits = 0, unit = "") =>
  v === null || v === undefined || Number.isNaN(Number(v)) ? "–" : `${Number(v).toLocaleString(LOC, { minimumFractionDigits: digits, maximumFractionDigits: digits })}${unit}`;

// Stap 6c: wat de ingrijpfactor doet, als korte tabel (core/learn.py's mix): het gevraagde
// vermogen is (1 - f) x band + f x geleerd; onder 50% wint "de band zegt uit" altijd, vanaf
// 50% loopt het geleerde deel door tot net boven het doel. De rij die bij de huidige waarde
// hoort staat gemarkeerd.
const INTERVENTION_ROWS = [
  [0, "Alleen de bandregeling. VCC kijkt mee en leert."],
  [25, "Driekwart band, een kwart geleerd advies. Zegt de band uit, dan gaat de kachel uit."],
  [50, "Half om half. Zegt de band uit, dan loopt het geleerde deel door tot net boven het doel."],
  [75, "Een kwart band, driekwart geleerd advies; verder als bij 50%."],
  [100, "Alleen het geleerde advies."],
];
function interventionTable(value) {
  const v = Number(value);
  const near = Number.isFinite(v) ? INTERVENTION_ROWS.reduce((a, b) => (Math.abs(b[0] - v) < Math.abs(a[0] - v) ? b : a))[0] : null;
  return `<table class="sensor-table intervention-table"><tr><th>${t("Ingrijpfactor")}</th><th>${t("Wat VCC doet")}</th></tr>
    ${INTERVENTION_ROWS.map(([pct, text]) => `<tr${pct === near ? ' class="current"' : ""}><td>${pct}%</td><td>${esc(t(text))}</td></tr>`).join("")}</table>`;
}

// Stap 6d: knoppen met icoon en label. Kleine lijn-iconen in currentColor, zodat ze de
// tekstkleur van de knop volgen.
const BTN_ICONS = {
  add: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M14 6l4 4"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5"/><path d="M5 4h14"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v6H4V6h6"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
};
function btnIcon(name) {
  return `<svg class="btn-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${BTN_ICONS[name]}</svg>`;
}

// Vergelijkingssleutel van een apparaat-stand: alles behalve het tijdstempel "updated".
function stateSig(st) {
  if (!st) return "null";
  const { updated, ...rest } = st; // eslint-disable-line no-unused-vars
  return JSON.stringify(rest);
}

class VccPanelDev extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._rooms = null;
    this._house = null;
    this._floors = null;
    this._areas = null;
    this._error = null;
    this._selected = null;
    this._view = "rooms";
    // Huis is geen aparte tab meer naast Ruimtes (2026-12-16, derde ronde): het staat als
    // kaartje in het linkermenu en toont rechts een eigen pagina met deze subnavigatie.
    this._fetchedAt = null;
    // Welke verdiepingen zijn ingeklapt in het Huis-overzicht (op naam) -- los van <details>
    // bijgehouden, zodat de verticale hoofdleiding (zie _houseNetwork) nooit van een
    // meekrimpend element afhangt en dus overeind blijft, in- of uitgeklapt.
    this._collapsedFloors = new Set();
    // V32: welke stappen van het Regelpad open staan (sleutel "<ruimte of apparaat>/<stap>").
    this._openLayers = new Set();
    // Fase 3 (bouwplan): de vaste blokken van een ruimte-detail (Regelpad/Optimalisatie/
    // Sensoren/Instellingen) staan als knoppenrij bovenaan, niet als losse klapkoppen door
    // de pagina -- welke blokken open staan, per ruimte-detail, zelfde idee als de
    // in/uitklapbare verdiepingen hierboven. "Regelpad" staat standaard open.
    // Sinds 2026-12-22 standaard niets open (was: Bediening + Regelpad), tenzij er een
    // eerdere keuze onthouden is - zie loadPrefs(). Huis heeft een eigen set, want het
    // heeft andere panelen (Netwerk, Instellingen).
    const prefs = loadPrefs();
    this._openBlocks = new Set(Array.isArray(prefs.roomBlocks) ? prefs.roomBlocks : []);
    // Ketel en SAT zijn sinds 2026-12-22 samen de tab CV: een onthouden "ketel"/"sat" opent CV.
    this._openHouseBlocks = new Set((Array.isArray(prefs.houseBlocks) ? prefs.houseBlocks : [])
      .map((k) => (k === "ketel" || k === "sat" ? "cv" : k)));
    // Gas vandaag: de meterstand van middernacht, één keer per dag opgehaald (zie _ensureGasToday).
    this._gasDayBase = null;
    this._prefRoom = typeof prefs.room === "string" ? prefs.room : null;
    // Zonder onthouden keuze opent het paneel op Huis (was: altijd de eerste ruimte).
    this._view = prefs.view === "rooms" ? "rooms" : "house";
    // V29 (bouwplan 2026-12-23): wijzigingen in de instellingen wachten op Opslaan. Sleutel per
    // veld (attribuut=waarde), met de functie die hem opslaat. _leaveAsk = de vraag "opslaan,
    // negeren of annuleren?" als je wegnavigeert met niet-opgeslagen wijzigingen.
    this._pending = new Map();
    this._leaveAsk = null;
    this._lastHash = location.hash || "";
    // V30: het adres in de hash wint van de onthouden keuze (F5, herstart en terugknop).
    const addr = decodeAddress(location.hash);
    if (addr) {
      if (addr.view) this._view = addr.view;
      if (addr.room) this._prefRoom = addr.room;
      if (addr.roomBlocks) this._openBlocks = new Set(addr.roomBlocks);
      if (addr.houseBlocks) this._openHouseBlocks = new Set(addr.houseBlocks.map((k) => (k === "ketel" || k === "sat" ? "cv" : k)));
    }
    window.addEventListener("popstate", () => {
      const target = decodeAddress(location.hash) || {};
      if (this._pending.size) {
        // Terug met niet-opgeslagen wijzigingen: eerst de vraag, en de hash weer op de huidige plek.
        history.pushState(null, "", this._lastHash);
        this._askLeave(() => { this._applyAddress(target); this._syncAddress(); });
        return;
      }
      this._applyAddress(target);
      this._render();
    });
    // F5 of sluiten met niet-opgeslagen wijzigingen: de browser vraagt zelf (het paneel kan die tekst niet kiezen).
    window.addEventListener("beforeunload", (e) => {
      if (this._pending.size) { e.preventDefault(); e.returnValue = ""; }
    });
    // V4: velden waarvoor "toon alle sensoren" gekozen is (alleen deze sessie).
    this._showAllSensors = new Set();
    // Welke ruimte nu de kleine thermostaat-keuzelijst onder de wijzerplaat toont (bij
    // meerdere apparaten met een climate-entiteit), of null (2026-12-16, achtste ronde).
    this._thermostatPickerFor = null;
    // Stap B/C (Regelpad-samenvatting, Sensoren): panel/state per apparaat, lazy opgehaald
    // zodra een van deze blokken openstaat -- niet vooraf voor elk apparaat in elke ruimte,
    // dat zijn onnodige websocket-calls. "Regelpad" staat standaard open, zie _openBlocks.
    this._deviceStates = {};
    this._STATE_BLOCKS = new Set(["regelpad", "sensoren", "optimalisatie", "bediening"]);
    // Regelpad-rollup voor een ruimte met >1 apparaat (poort van vcc-panel.js's
    // _loadRoomPath/_roomPathRow): laatste 20 beslissingen van alle apparaten in de
    // ruimte samen, nieuwste eerst. Alleen opgehaald als "regelpad" openstaat, zelfde
    // lazy-aanpak als _deviceStates. Per room.key gecached (null = aan het laden).
    this._roomPath = {};
    // Stap G: history/history_during_period per apparaat, zelfde lazy-aanpak als
    // _deviceStates hierboven - alleen opgehaald zodra "grafieken" openstaat.
    this._deviceHistory = {};
    this._HISTORY_BLOCKS = new Set(["grafieken"]);
    // Instellingen: panel/settings per apparaat (number.SPECS met min/max/eenheid/omschrijving),
    // zelfde lazy-aanpak als _deviceStates/_deviceHistory hierboven.
    this._deviceSettings = {};
    this._SETTINGS_BLOCKS = new Set(["instellingen"]);
    // Interactieve zoom/pan-grafiek: per apparaat (device.key) een ingezoomd venster of null
    // (hele periode); _hiddenSeries is bewust gedeeld over apparaten (dezelfde serie-namen
    // overal), zelfde keuze als vcc-panel.js's this._hidden.
    this._chartView = {};
    this._hiddenSeries = new Set();
    this._chartSpecs = {};
    // Huis-grafieken (bouwplan stap 4): één gedeelde geschiedenis voor alle Huis-reeksen,
    // pas opgehaald als het paneel Grafieken op Huis voor het eerst open gaat.
    this._houseHistory = null;
    // Wizard "Apparaat toevoegen" (bouwplan stap 6a): null = dicht, anders de keuzes tot nu toe.
    this._wizard = null;
    // Grafieken op hun echte breedte tekenen (2026-12-23, de eigenaar: "x,y as grafiek niet
    // leesbaar"): met een vaste viewBox van 320 werden de as-labels in een smalle kaart
    // verkleind tot ~6 px, en in een brede kaart bleef de grafiek klein. Per grafiek de gemeten
    // breedte van zijn kader, en opnieuw meten als het paneel van grootte verandert.
    this._chartWidths = {};
    this._chartRO = typeof ResizeObserver === "function" ? new ResizeObserver(() => this._measureCharts()) : null;
    this._chartRO?.observe(this);
    // Verwacht-en-gedaan-grafiek (deel 2): forecasts/path per entry_id (controller), niet per
    // device.key - meerdere kleppen van één cv_zone-controller delen dezelfde voorspellingen/
    // beslissingen, dus die hoeven niet dubbel opgehaald te worden.
    this._deviceForecasts = {};
    this._devicePath = {};
    this.shadowRoot.addEventListener("click", (e) => {
      // V29: de vraag bij het wegnavigeren (Opslaan / Negeren / Annuleren).
      const leave = e.target.closest("[data-leave]");
      if (leave) { this._handleLeave(leave.dataset.leave); return; }
      // V29: Opslaan of Negeren van één wijziging (de knop onder het veld).
      const saveOne = e.target.closest("[data-save-one]");
      if (saveOne) { this._saveOne(saveOne.dataset.saveOne); return; }
      const discardOne = e.target.closest("[data-discard-one]");
      if (discardOne) { this._pending.delete(discardOne.dataset.discardOne); this._render(); return; }
      // V36c: het beste voorstel met één klik, en "toon alle sensoren" zet het filter uit.
      const pickBest = e.target.closest("[data-pick-best]");
      if (pickBest) {
        const [field, id] = pickBest.dataset.pickBest.split("|");
        const el = this.shadowRoot.querySelector(`ha-entity-picker[data-house-outdoor="${field}"]`);
        if (el) this._stageHouseField(el, field, id);
        return;
      }
      const pickAll = e.target.closest("[data-pick-all]");
      if (pickAll) { this._showAllSensors.add(pickAll.dataset.pickAll); this._render(); return; }
      // V29: wegnavigeren (ruimte, Huis, blok) met niet-opgeslagen wijzigingen vraagt eerst.
      const nav = e.target.closest("[data-view], [data-room], [data-block-toggle], [data-house-block]");
      if (nav && this._pending.size) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const attr = ["data-view", "data-room", "data-block-toggle", "data-house-block"].find((a) => nav.hasAttribute(a));
        const value = nav.getAttribute(attr);
        this._askLeave(() => {
          const again = [...this.shadowRoot.querySelectorAll(`[${attr}]`)].find((x) => x.getAttribute(attr) === value);
          again?.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
        });
        return;
      }
      // Stap 6c: kamersensor toevoegen/verwijderen (Sensoren, beheerders).
      const sensorAdd = e.target.closest("[data-sensor-add]");
      if (sensorAdd) {
        const id = sensorAdd.dataset.sensorAdd;
        const pick = [...this.shadowRoot.querySelectorAll("[data-sensor-pick]")].find((s) => s.dataset.sensorPick === id);
        if (pick?.value) this._changeRoomSensors(id, (list) => [...list, { entity_id: pick.value, include: true, weight: 1, correction: 0 }]);
        return;
      }
      const sensorRemove = e.target.closest("[data-sensor-remove]");
      if (sensorRemove) {
        const gone = sensorRemove.dataset.sensorId;
        this._changeRoomSensors(sensorRemove.dataset.sensorRemove, (list) => list.filter((s) => s.entity_id !== gone));
        return;
      }
      const linkBtn = e.target.closest("[data-radiator-link]");
      if (linkBtn) { this._linkRadiator(linkBtn.dataset.radiatorLink, linkBtn.dataset.roomKey); return; }
      const wiz = e.target.closest("[data-wiz]");
      if (wiz) { this._wizardAction(wiz.dataset.wiz, wiz); return; }
      const tab = e.target.closest("[data-view]");
      if (tab) {
        this._view = tab.dataset.view;
        this._savePrefs();
        this._render();
        return;
      }
      // Huis-knoppenrij (2026-12-22): zelfde aan/uit-panelen als bij een ruimte, eigen set.
      const houseBlock = e.target.closest("[data-house-block]");
      if (houseBlock) {
        const key = houseBlock.dataset.houseBlock;
        if (this._openHouseBlocks.has(key)) this._openHouseBlocks.delete(key);
        else this._openHouseBlocks.add(key);
        if (this._openHouseBlocks.has(key)) this._houseBlockOpened(key);
        this._savePrefs();
        this._render();
        return;
      }
      const floorToggle = e.target.closest("[data-floor-toggle]");
      if (floorToggle) {
        const key = floorToggle.dataset.floorToggle;
        if (this._collapsedFloors.has(key)) this._collapsedFloors.delete(key);
        else this._collapsedFloors.add(key);
        this._render();
        return;
      }
      // Eigen, voorvoegsel-sleutel (niet dezelfde als data-floor-toggle hierboven) zodat
      // het in-/uitklappen van een verdieping in het Euroms-schema los staat van hetzelfde
      // in het CV-schema - allebei tonen dezelfde verdiepingnamen, maar zijn onafhankelijke
      // schema's met hun eigen in-/uitgeklapt-status.
      const euromFloorToggle = e.target.closest("[data-eurom-floor-toggle]");
      if (euromFloorToggle) {
        const key = `eurom-${euromFloorToggle.dataset.euromFloorToggle}`;
        if (this._collapsedFloors.has(key)) this._collapsedFloors.delete(key);
        else this._collapsedFloors.add(key);
        this._render();
        return;
      }
      // Panelen, geen popups (2026-12-16, achtste ronde - teruggedraaid op uitdrukkelijke
      // instructie: "de popups moeten geen popups zijn maar vensters die eronder worden
      // weergegeven of niet, in vaste volgorde"): een knop zet zijn paneel aan/uit in
      // _openBlocks, meerdere tegelijk open mag, de volgorde ligt vast in _roomDetailBlocks'
      // BLOCKS-array (niet de klikvolgorde). _openBlocks is dus weer zowel zichtbaarheid als
      // het lazy-load-spoor, zoals vóór het (losgelaten) dialoogsysteem.
      const layerToggle = e.target.closest("[data-layer-toggle]");
      if (layerToggle) {
        const key = layerToggle.dataset.layerToggle;
        if (this._openLayers.has(key)) this._openLayers.delete(key);
        else this._openLayers.add(key);
        this._render();
        return;
      }
      const blockToggle = e.target.closest("[data-block-toggle]");
      if (blockToggle) {
        const key = blockToggle.dataset.blockToggle;
        if (this._openBlocks.has(key)) this._openBlocks.delete(key);
        else this._openBlocks.add(key);
        if (this._STATE_BLOCKS.has(key) && this._openBlocks.has(key)) this._ensureDeviceStates();
        if (key === "regelpad" && this._openBlocks.has(key)) this._ensureRoomPath();
        if (this._HISTORY_BLOCKS.has(key) && this._openBlocks.has(key)) { this._ensureDeviceHistories(); this._ensureDeviceForecasts(); }
        if (this._SETTINGS_BLOCKS.has(key) && this._openBlocks.has(key)) this._ensureDeviceSettings();
        this._savePrefs();
        this._render();
        return;
      }
      const backToRoom = e.target.closest("[data-back-to-room]");
      if (backToRoom) {
        this._backToRoom(backToRoom.dataset.backToRoom);
        return;
      }
      const stepper = e.target.closest("[data-room-target]");
      if (stepper) {
        this._stepRoomTarget(Number(stepper.dataset.roomTarget));
        return;
      }
      // Temperatuurwijzerplaat opent de thermostaat van het echte apparaat (2026-12-16,
      // achtste ronde): bij precies één apparaat met een climate-entiteit meteen HA's eigen
      // more-info-venster erop, bij meerdere eerst een kleine keuzelijst (toggle, zelfde rij).
      if (e.target.classList?.contains("vcc-dialog-backdrop") || e.target.closest("[data-detail-close]")) {
        this._closeDetail();
        return;
      }
      const detailMore = e.target.closest("[data-detail-more]");
      if (detailMore) {
        this._detail = null;
        this._openHouseTarget(detailMore.dataset.detailMore);
        return;
      }
      // Een ruimte in het venster openen sluit het venster (de klik gaat verder naar data-room).
      if (this._detail && e.target.closest(".vcc-dialog [data-room]")) this._detail = null;
      const houseOpen = e.target.closest("[data-house-open]");
      if (houseOpen) {
        this._openDetail(houseOpen.dataset.houseOpen, houseOpen);
        return;
      }
      const moreInfo = e.target.closest("[data-more-info]");
      if (moreInfo) {
        this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: moreInfo.dataset.moreInfo }, bubbles: true, composed: true }));
        return;
      }
      const dialPick = e.target.closest("[data-thermostat-pick]");
      if (dialPick) {
        this.dispatchEvent(new CustomEvent("hass-more-info", {
          detail: { entityId: dialPick.dataset.thermostatPick }, bubbles: true, composed: true,
        }));
        this._thermostatPickerFor = null;
        this._render();
        return;
      }
      const dial = e.target.closest("[data-dial-thermostat]");
      if (dial) {
        const roomKey = dial.dataset.dialThermostat;
        const r = (this._rooms || []).find((x) => x.key === roomKey);
        const ids = [...new Set((r?.devices || []).map((d) => d.climate_entity_id).filter(Boolean))];
        if (ids.length === 1) {
          this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: ids[0] }, bubbles: true, composed: true }));
        } else if (ids.length > 1) {
          this._thermostatPickerFor = this._thermostatPickerFor === roomKey ? null : roomKey;
          this._render();
        }
        return;
      }
      const hvac = e.target.closest("[data-hvac]");
      if (hvac) { const [entryId, mode] = hvac.dataset.hvac.split("|"); this._setHvac(entryId, mode); return; }
      const opmode = e.target.closest("[data-opmode]");
      if (opmode) { const [entryId, mode] = opmode.dataset.opmode.split("|"); this._setOperatingMode(entryId, mode); return; }
      const manual = e.target.closest("[data-manual-power]");
      if (manual) { const [entryId, power] = manual.dataset.manualPower.split("|"); this._setManualPower(entryId, power); return; }
      const roomChoice = e.target.closest("[data-room-choice]");
      if (roomChoice) {
        const [roomKey, key, value] = roomChoice.dataset.roomChoice.split("|");
        this._setRoomSetting(roomKey, key, key === "keep_learning" ? value === "1" : value);
        return;
      }
      const resetLearn = e.target.closest("[data-reset-learning]");
      if (resetLearn) {
        const roomKey = resetLearn.dataset.resetLearning;
        if (this._confirmResetLearning === roomKey) { this._resetLearning(this._rooms.find((r) => r.key === roomKey)); }
        else { this._confirmResetLearning = roomKey; this._render(); }
        return;
      }
      const resetCal = e.target.closest("[data-reset-calibration]");
      if (resetCal) {
        const entryId = resetCal.dataset.resetCalibration;
        if (this._confirmResetCalibration === entryId) { this._resetCalibration(entryId); }
        else { this._confirmResetCalibration = entryId; this._render(); }
        return;
      }
      const expRegelpad = e.target.closest("[data-export-regelpad]");
      if (expRegelpad) { this._exportRegelpad(expRegelpad.dataset.exportRegelpad); return; }
      const openIntegration = e.target.closest("[data-open-integration]");
      if (openIntegration) {
        history.pushState(null, "", `/config/integrations/integration/${DOMAIN}`);
        window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
        return;
      }
      if (e.target.closest("[data-export-system]")) { this._exportSystem(); return; }
      if (e.target.closest("[data-import-system]")) { this.shadowRoot.querySelector("[data-system-file]")?.click(); return; }
      const expBackup = e.target.closest("[data-export-backup]");
      if (expBackup) { this._exportBackup(expBackup.dataset.exportBackup); return; }
      const impBackup = e.target.closest("[data-import-backup]");
      if (impBackup) {
        const entryId = impBackup.dataset.importBackup;
        this.shadowRoot.querySelector(`[data-backup-file="${entryId}"]`)?.click();
        return;
      }
      const zoomBtn = e.target.closest("[data-zoom]");
      if (zoomBtn) { this._zoomChart(zoomBtn.dataset.zoom, zoomBtn.closest("[data-chart]")?.dataset.chart); return; }
      const rangeBtn = e.target.closest("[data-range]");
      if (rangeBtn) { const [id, hours] = rangeBtn.dataset.range.split("|"); this._setChartRange(id, Number(hours)); return; }
      const customToggle = e.target.closest("[data-custom-range-toggle]");
      if (customToggle) {
        const id = customToggle.dataset.customRangeToggle;
        this._customRangeOpen = this._customRangeOpen === id ? null : id;
        this._render();
        return;
      }
      const customApply = e.target.closest("[data-custom-apply]");
      if (customApply) {
        const id = customApply.dataset.customApply;
        const fromEl = this.shadowRoot.querySelector(`[data-custom-from="${CSS.escape(id)}"]`);
        const toEl = this.shadowRoot.querySelector(`[data-custom-to="${CSS.escape(id)}"]`);
        const fromMs = fromEl?.value ? new Date(fromEl.value).getTime() : NaN;
        const toMs = toEl?.value ? new Date(toEl.value).getTime() : NaN;
        if (Number.isFinite(fromMs) && Number.isFinite(toMs)) this._setCustomRange(id, fromMs, toMs);
        return;
      }
      const seriesBtn = e.target.closest("[data-series]");
      if (seriesBtn) {
        const key = seriesBtn.dataset.series;
        if (this._hiddenSeries.has(key)) this._hiddenSeries.delete(key); else this._hiddenSeries.add(key);
        this._render();
        return;
      }
      const row = e.target.closest("[data-room]");
      if (!row) return;
      this._selected = row.dataset.room;
      // Een ruimte-kaart aanklikken, ook vanuit Huis-overzicht of de huisbalk, springt naar
      // de ruimte in Ruimtes - zelfde patroon als de oude ruimtebalk al had (navigatie naar
      // componenten werkte hier nog niet, op instructie van de eigenaar 2026-12-16 hersteld).
      this._view = "rooms";
      // De detailkaart (Verwarming/Leren/Sensoren) staat altijd zichtbaar en leest
      // panel/state - dus altijd ophalen, niet alleen als een paneel open staat (dat ging
      // toevallig goed zolang Bediening/Regelpad standaard open stonden, tot 2026-12-22).
      this._ensureDeviceStates();
      if (this._openBlocks.has("regelpad")) this._ensureRoomPath();
      // Grafieken staat sinds de tiende ronde weer achter een knop (zie _roomDetailBlocks) -
      // de historie wordt dus weer pas opgehaald zodra dat paneel voor het eerst open gaat
      // (data-block-toggle-handler hierboven), niet meer onvoorwaardelijk bij elke ruimtewissel.
      if ([...this._openBlocks].some((k) => this._HISTORY_BLOCKS.has(k))) { this._ensureDeviceHistories(); this._ensureDeviceForecasts(); }
      if ([...this._openBlocks].some((k) => this._SETTINGS_BLOCKS.has(k))) this._ensureDeviceSettings();
      this._savePrefs();
      this._render();
    });
    // V36c: een keuze in de kiezer van HA (value-changed) is gewoon een wijziging van dat veld.
    this.shadowRoot.addEventListener("value-changed", (e) => {
      const el = e.target.closest?.("ha-entity-picker[data-house-outdoor]");
      if (!el) return;
      this._stageHouseField(el, el.dataset.houseOutdoor, e.detail?.value ?? "");
    });
    // De kiezer van HA komt pas als hij geladen is; dan opnieuw tekenen zodat hij er staat.
    customElements.whenDefined?.("ha-entity-picker").then(() => { if (this._hass) this._render(); });
    this.shadowRoot.addEventListener("keydown", (e) => {
      const seg = e.target.closest?.("[data-house-open][role=button]");
      if (e.key === "Escape" && this._detail) { e.preventDefault(); this._closeDetail(); return; }
      if (seg && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); this._openDetail(seg.dataset.houseOpen, seg); return; }
      // Ruimtekaarten (lijst en schema) en de Huis-kaart: Enter/spatie doet hetzelfde als klikken.
      const card = e.target.closest?.("[data-room][role=button], [data-view][role=button]");
      if (card && card === e.target && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        const key = card.dataset.room ?? card.dataset.view;
        // Ruimte in de lijst houdt de focus (een kaart in het schema verdwijnt met de wissel).
        if (card.dataset.room !== undefined) this._focusAfter = `.room-card[data-room="${CSS.escape(key)}"]`;
        card.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
      }
    });
    // Tijdens het typen in de wizard: alleen de waarde bijwerken en de knop Volgende aan/uit
    // zetten, zonder opnieuw te tekenen (dat zou de cursor uit het veld halen).
    this.shadowRoot.addEventListener("input", (e) => {
      const el = e.target.closest?.("[data-wiz-field]");
      if (!el || !this._wizard || !(el.type === "number" || el.type === "text")) return;
      const w = this._wizard;
      const name = el.dataset.wizField;
      w[name] = el.type === "number" ? (el.value === "" ? "" : Number(el.value)) : el.value;
      const steps = this._wizardSteps(w);
      const last = w.step === steps.length - 1;
      const blocked = last ? steps.map((x) => this._wizardBlocked(w, x)).find(Boolean) : this._wizardBlocked(w, steps[w.step]);
      const btn = this.shadowRoot.querySelector("[data-wiz=next], [data-wiz=finish]");
      if (btn) btn.disabled = !!blocked;
      let why = this.shadowRoot.querySelector(".wiz-why");
      if (!why && blocked) {
        why = document.createElement("p");
        why.className = "sub wiz-why";
        this.shadowRoot.querySelector(".wiz-buttons")?.before(why);
      }
      if (why) why.textContent = blocked || "";
      this.shadowRoot.querySelector(".wiz-error")?.remove();
      w.error = null;
    });
    this.shadowRoot.addEventListener("change", (e) => {
      const wizField = e.target.closest("[data-wiz-field]");
      if (wizField) { this._wizardField(wizField); return; }
      const input = e.target.closest("[data-setting]");
      if (input) {
        const [entryId, key] = input.dataset.setting.split("|");
        const raw = input.value;
        this._stage(input, "data-setting", input.dataset.setting, () => this._setValue(entryId, key, Number(raw)));
        return;
      }
      const outdoor = e.target.closest("[data-house-outdoor]");
      if (outdoor && outdoor.value === "__all__") {
        const field = outdoor.dataset.houseOutdoor;
        this._showAllSensors.add(field);
        this._render();
        // 2026-12-22, op verzoek van de eigenaar: na "toon alle sensoren" klapt de (nieuw
        // getekende) lijst meteen weer open, i.p.v. dat je hem nog eens moet aanklikken.
        // showPicker() mag alleen kort na een klik; lukt dat niet, dan staat de focus erop.
        const again = this.shadowRoot.querySelector(`select[data-house-outdoor="${field}"]`);
        if (again) {
          again.focus();
          try { again.showPicker?.(); } catch (err) { /* geen klik-activatie meer: alleen focus */ }
        }
      } else if (outdoor && outdoor.dataset.houseOutdoor.startsWith("boiler_")) {
        // Paneel Ketel (stap 4): de ketelvelden staan samen onder house.boiler.
        const raw = outdoor.value;
        const field = outdoor.dataset.houseOutdoor;
        this._stage(outdoor, "data-house-outdoor", field, () => this._setHouse("boiler", { [field.slice(7)]: raw || null }));
      } else if (outdoor) {
        const raw = outdoor.value;
        const field = outdoor.dataset.houseOutdoor;
        this._stage(outdoor, "data-house-outdoor", field, () => this._setHouse(field, raw));
      }
      const houseGasOther = e.target.closest("[data-house-gas-other]");
      if (houseGasOther) { this._setHouse("gas_other_appliances", houseGasOther.checked); return; }
      const houseGas = e.target.closest("[data-house-gas-max]");
      if (houseGas) {
        const raw = houseGas.value;
        this._stage(houseGas, "data-house-gas-max", "", () => this._setHouse("gas_max_m3h", raw.trim() === "" ? null : Number(raw)));
        return;
      }
      const housePower = e.target.closest("[data-house-power]");
      if (housePower) {
        const raw = housePower.value;
        this._stage(housePower, "data-house-power", "", () => this._setHouse("max_power_watts", raw.trim() === "" ? null : Number(raw)));
      }
      const general = e.target.closest("[data-general-setting]");
      if (general) {
        const key = general.dataset.generalSetting;
        const raw = general.value;
        this._stage(general, "data-general-setting", key, () => this._setGeneralValue(key, Number(raw)));
      }
      const housePrio = e.target.closest("[data-house-priority]");
      if (housePrio) {
        const key = housePrio.dataset.housePriority;
        const raw = housePrio.value;
        this._stage(housePrio, "data-house-priority", key, () => this._setHousePriority(key, Number(raw)));
      }
      const roomSetting = e.target.closest("[data-room-setting]");
      if (roomSetting) {
        const [roomKey, key] = roomSetting.dataset.roomSetting.split("|");
        const raw = roomSetting.value;
        this._stage(roomSetting, "data-room-setting", roomSetting.dataset.roomSetting, () => this._setRoomSetting(roomKey, key, Number(raw)));
      }
      const roomRadiators = e.target.closest("[data-room-radiators]");
      if (roomRadiators) {
        const roomKey = roomRadiators.dataset.roomRadiators;
        const names = roomRadiators.value.split(",").map((s) => s.trim()).filter(Boolean);
        this._stage(roomRadiators, "data-room-radiators", roomKey, () => this._setRoomSetting(roomKey, "radiators_no_valve", names));
      }
      const roomMaxPower = e.target.closest("[data-room-max-power]");
      if (roomMaxPower) {
        const key = roomMaxPower.dataset.roomMaxPower;
        const raw = roomMaxPower.value;
        this._stage(roomMaxPower, "data-room-max-power", key, () => this._setRoomMaxPower(key, Number(raw)));
      }
      const systemFile = e.target.closest("[data-system-file]");
      if (systemFile && systemFile.files?.[0]) { this._importSystem(systemFile.files[0]); systemFile.value = ""; }
      const backupFile = e.target.closest("[data-backup-file]");
      if (backupFile && backupFile.files?.[0]) this._importBackup(backupFile.dataset.backupFile, backupFile.files[0]);
    });
  }

  // Stap F: huis-brede buitenbron, dezelfde admin-only schrijfweg als vcc-panel.js's
  // _houseOutdoorBlock (panel/set_house) - herlaadt alle entries, dus bewust niet live
  // bevestigd in de test (dat duurt te lang voor een screenshot-check); wel de websocket-
  // call zelf gecontroleerd via de netwerktab.
  async _setHouse(key, value) {
    try {
      this._house = await this._hass.callWS({ type: `${DOMAIN}/panel/set_house`, [key]: value || null });
      this._render();
    } catch (err) {
      this._error = err?.message || String(err);
      this._render();
    }
  }

  // Stap D: dezelfde schrijfweg als vcc-panel.js's _settingsTab (panel/set_value,
  // admin-only, met de grenzen uit number.SPECS - hier als SETTING_SPECS gekopieerd
  // voor de paar velden die deze stap nodig heeft, niet de volledige lijst).
  async _setValue(entryId, key, value) {
    try {
      await this._hass.callWS({ type: `${DOMAIN}/panel/set_value`, entry_id: entryId, key, value });
      delete this._deviceStates[entryId];
      delete this._deviceSettings[entryId];
      await Promise.all([this._refetchRooms(), this._ensureDeviceStates(), this._ensureDeviceSettings()]);
    } catch (err) {
      this._error = err?.message || String(err);
      this._render();
    }
  }

  // Huis-pagina: alle entry_ids over alle ruimtes heen (niet alleen de geselecteerde
  // ruimte), voor de gedeelde "algemeen"-instellingen hieronder.
  _allEntryIds() {
    return [...new Set((this._rooms || []).flatMap((r) => (r.devices || []).map((d) => d.entry_id)).filter(Boolean))];
  }

  async _ensureAllSettings() {
    const missing = this._allEntryIds().filter((id) => !this._deviceSettings[id]);
    if (!missing.length) return;
    await Promise.all(missing.map(async (entryId) => {
      try {
        this._deviceSettings[entryId] = await this._hass.callWS({ type: `${DOMAIN}/panel/settings`, entry_id: entryId });
      } catch (err) {
        this._deviceSettings[entryId] = { error: err?.message || String(err) };
      }
    }));
    this._render();
  }

  // House-prioriteit en ruimte-maximum: ruimte-instellingen (room_settings.py), dus één
  // schrijfactie naar de ruimte zelf, niet naar elk apparaat.
  async _setHousePriority(roomKey, value) {
    await this._setRoomSetting(roomKey, "house_priority", value);
  }

  async _setRoomMaxPower(roomKey, value) {
    await this._setRoomSetting(roomKey, "room_max_power_watts", value);
  }

  // Na een wijziging van een ruimte-instelling: de bewaarde gegevens van ELK apparaat van die
  // ruimte zijn verouderd, niet alleen die van het apparaat waar je het wijzigde.
  _forgetRoom(entryId) {
    const room = (this._rooms || []).find((r) => (r.devices || []).some((d) => d.entry_id === entryId));
    const ids = new Set([entryId, ...(room?.devices || []).map((d) => d.entry_id).filter(Boolean)]);
    ids.forEach((id) => { delete this._deviceStates[id]; delete this._deviceSettings[id]; });
  }

  // Een "algemene" instelling (niet HEATER_KEYS) geldt voor alle kachels tegelijk - zelfde
  // keuze als vcc-panel.js's _saveGeneral: schrijf hem naar elke entry_id, één voor één.
  // De entry_ids waar een algemene instelling voor geldt (zie GENERAL_STAGE_KEYS/_CV_KEYS).
  _generalEntryIds(key) {
    const kinds = new Map();
    for (const d of (this._rooms || []).flatMap((r) => r.devices || [])) if (d.entry_id) kinds.set(d.entry_id, d.backend_kind);
    return this._allEntryIds().filter((id) => (GENERAL_STAGE_KEYS.includes(key) ? kinds.get(id) === "stage"
      : GENERAL_CV_KEYS.includes(key) ? kinds.get(id) !== "stage" : true));
  }

  async _setGeneralValue(key, value) {
    const entryIds = this._generalEntryIds(key);
    try {
      await Promise.all(entryIds.map((id) => this._hass.callWS({ type: `${DOMAIN}/panel/set_value`, entry_id: id, key, value })));
      entryIds.forEach((id) => { delete this._deviceStates[id]; delete this._deviceSettings[id]; });
      await Promise.all([this._refetchRooms(), this._ensureAllSettings()]);
    } catch (err) {
      this._error = err?.message || String(err);
      this._render();
    }
  }

  // Instellingen: panel/settings geeft de volledige number.SPECS-lijst terug (met min/max/
  // eenheid/omschrijving), zelfde lazy-per-entry_id-aanpak als _ensureDeviceStates hierboven.
  async _ensureDeviceSettings() {
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const entryIds = [...new Set((room?.devices || []).map((d) => d.entry_id).filter(Boolean))];
    const missing = entryIds.filter((id) => !this._deviceSettings[id]);
    if (!missing.length) return;
    await Promise.all(missing.map(async (entryId) => {
      try {
        this._deviceSettings[entryId] = await this._hass.callWS({ type: `${DOMAIN}/panel/settings`, entry_id: entryId });
      } catch (err) {
        this._deviceSettings[entryId] = { error: err?.message || String(err) };
      }
    }));
    this._render();
  }

  // Bedieningsblok: de HA-zijde (hvac/handmatige stand) gaat via climate.set_hvac_mode/
  // set_fan_mode op het apparaat's eigen virtuele climate-entiteit, exact zoals vcc-panel.js's
  // eigen _climate() helper; werkwijze/doorleren gaan via de bestaande panel/set_operating_mode
  // en panel/set_keep_learning (admin-only), ook dezelfde route als het oude paneel.
  _deviceForEntry(entryId) {
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    return (room?.devices || []).find((d) => d.entry_id === entryId);
  }

  async _setHvac(entryId, mode) {
    const device = this._deviceForEntry(entryId);
    if (!device?.climate_entity_id) return;
    try {
      await this._hass.callService("climate", "set_hvac_mode", { entity_id: device.climate_entity_id, hvac_mode: mode });
      delete this._deviceStates[entryId];
      await this._ensureDeviceStates();
    } catch (err) { this._error = err?.message || String(err); this._render(); }
  }

  async _setManualPower(entryId, power) {
    const device = this._deviceForEntry(entryId);
    if (!device?.climate_entity_id) return;
    try {
      await this._hass.callService("climate", "set_fan_mode", { entity_id: device.climate_entity_id, fan_mode: power });
      delete this._deviceStates[entryId];
      await this._ensureDeviceStates();
    } catch (err) { this._error = err?.message || String(err); this._render(); }
  }

  // Wie dit apparaat regelt (VCC / Eco / 1-op-1). "VCC regelt" zet het apparaat terug op de
  // werkwijze van de ruimte (V26); elk apparaat van de ruimte opnieuw ophalen.
  async _setOperatingMode(entryId, mode) {
    if (mode === "vcc") {
      const room = (this._rooms || []).find((r) => (r.devices || []).some((d) => d.entry_id === entryId));
      mode = room?.settings?.strategy === "band" ? "band" : "learning";
    }
    try {
      await this._hass.callWS({ type: `${DOMAIN}/panel/set_operating_mode`, entry_id: entryId, operating_mode: mode });
      this._forgetRoom(entryId);
      await Promise.all([this._ensureDeviceStates(), this._ensureDeviceSettings()]);
    } catch (err) { this._error = err?.message || String(err); this._render(); }
  }

  // Data resetten (twaalfde ronde: "Resetten in Optimalisatie..." leidde nergens heen).
  // panel/reset_learning en panel/reset_calibration bestaan al als admin-only websocket-
  // commando's (panel_settings.py, letterlijke port van vcc-panel.js's eigen "Leerdata
  // wissen"/"Kalibratie wissen") - alleen nog nooit vanuit dit dev-paneel aangeroepen.
  // reset_learning wist self.learner.reset() - en room.py geeft elk apparaat in een
  // ruimte letterlijk hetzelfde Learner-object, dus dat IS al de ruimte-reset: één
  // entry_id in de ruimte aanroepen is genoeg, maar alle apparaatstates van die ruimte
  // moeten na afloop vernieuwd worden (ze tonen anders de oude periodes/kp/ki).
  // reset_calibration wist measurement.lead_learner, dat is wél per apparaat.
  async _resetLearning(room) {
    const entryIds = [...new Set((room.devices || []).map((d) => d.entry_id).filter(Boolean))];
    if (!entryIds.length) return;
    try {
      await this._hass.callWS({ type: `${DOMAIN}/panel/reset_learning`, entry_id: entryIds[0] });
      for (const id of entryIds) delete this._deviceStates[id];
      await this._ensureDeviceStates();
    } catch (err) { this._error = err?.message || String(err); }
    this._confirmResetLearning = null;
    this._render();
  }

  async _resetCalibration(entryId) {
    try {
      await this._hass.callWS({ type: `${DOMAIN}/panel/reset_calibration`, entry_id: entryId });
      delete this._deviceStates[entryId];
      await this._ensureDeviceStates();
    } catch (err) { this._error = err?.message || String(err); }
    this._confirmResetCalibration = null;
    this._render();
  }

  // Export/backup: zelfde bestanden en dezelfde websocket-commando's als vcc-panel.js's eigen
  // _export()/_exportBackup()/_importBackup() (panel/export_settings, panel/import_settings) -
  // de Regelpad-export laat de beslissingen-tijdlijn weg (die is bewust vervallen, zie
  // dashboard-pariteit.md), maar de huidige stand/beslissing en de instellingen-backup
  // (incl. geleerde waarden) blijven volledig, zoals de eigenaar heeft gevraagd.
  _downloadJson(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  _exportRegelpad(entryId) {
    const device = this._deviceForEntry(entryId);
    const state = this._deviceStates[entryId];
    this._downloadJson(`vcc-regelpad-${(device?.name || "apparaat").replace(/\W+/g, "_")}.json`,
      { device: { name: device?.name, entry_id: entryId }, exported: new Date().toISOString(), state });
  }

  async _exportBackup(entryId) {
    const device = this._deviceForEntry(entryId);
    try {
      const res = await this._hass.callWS({ type: `${DOMAIN}/panel/export_settings`, entry_id: entryId });
      this._downloadJson(`vcc-backup-${(device?.name || "apparaat").replace(/\W+/g, "_")}.json`, res.backup);
    } catch (err) { this._error = err?.message || String(err); this._render(); }
  }

  // Het hele systeem in één bestand (2026-12-22, op verzoek van de eigenaar): de huis-
  // instellingen plus de backup van elk apparaat, zie backup.py's export_system. Terugzetten
  // doet elk apparaat dat hier bestaat (zelfde kachel/kraan) en noemt de rest; die kan de
  // wizard straks uit hetzelfde bestand aanmaken.
  async _exportSystem() {
    try {
      const res = await this._hass.callWS({ type: `${DOMAIN}/panel/export_system` });
      this._downloadJson(`vcc-systeem-${new Date().toISOString().slice(0, 10)}.json`, res.backup);
    } catch (err) { this._error = err?.message || String(err); this._render(); }
  }

  async _importSystem(file) {
    try {
      const backup = JSON.parse(await file.text());
      this._systemImport = { busy: true };
      this._render();
      this._systemImport = await this._hass.callWS({ type: `${DOMAIN}/panel/import_system`, backup });
      this._deviceStates = {};
      this._deviceSettings = {};
      const [house] = await Promise.all([this._hass.callWS({ type: `${DOMAIN}/panel/house` }),
        this._refetchRooms(), this._ensureDeviceStates(), this._ensureDeviceSettings()]);
      this._house = house;
    } catch (err) { this._systemImport = null; this._error = err?.message || String(err); }
    this._render();
  }

  _systemBackupCard() {
    if (!this._hass?.user?.is_admin) return "";
    const r = this._systemImport;
    const result = !r ? ""
      : r.busy ? `<p class="sub">${t("Bezig met terugzetten…")}</p>`
      : `<p class="sub">${T`Teruggezet: ${esc(r.restored.length ? r.restored.join(", ") : t("niets"))}.`}</p>
         ${r.missing.length ? `<p class="sub">${T`Niet gevonden in deze installatie: ${esc(r.missing.map((m) => m.area_name ? `${m.name} (${m.area_name})` : m.name).join(", "))}.`}</p>` : ""}`;
    return `
      <div class="card">
        <h3>${t("Backup van het hele systeem")}</h3>
        <p class="sub">${t("Huis-instellingen en alle apparaten, met hun geleerde waarden, in één bestand.")}</p>
        <button type="button" class="btn-pill" data-export-system>${btnIcon("download")}${t("Alles downloaden")}</button>
        <button type="button" class="btn-pill" data-import-system>${btnIcon("upload")}${t("Alles terugzetten")}</button>
        <input type="file" accept="application/json" hidden data-system-file>
        ${result}
      </div>`;
  }

  // ---- Wizard "Apparaat toevoegen" (bouwplan stap 6a, akkoord 2026-12-22) ------------------
  // Korte uitleg, geen lange teksten (afspraak met de eigenaar): bovenaan één zin, per stap
  // hooguit één regel. De pure logica staat in vcc-wizard.js. Aanmaken gaat via de gewone
  // config flow van VCC (HA's eigen REST-route, net als Instellingen > Integraties), daarna
  // ruimte (panel/set_area) en het sjabloon (panel/import_settings).
  _wizardSteps(w) {
    return w.mode === "edit" ? editSteps(w.kind) : wizardSteps(w.kind);
  }

  // Apparaat wijzigen: dezelfde wizard, met de huidige waarden van het gekozen apparaat.
  _wizardOpenEdit() {
    this._wizardOpen();
    Object.assign(this._wizard, { mode: "edit", entryId: "", origAreaId: "", name: "", confirmDelete: false });
    this._render();
  }

  // De huidige waarden van een apparaat in de wizard zetten (uit zijn eigen export, dezelfde
  // bron als een backup, zodat wat je ziet ook is wat er bewaard wordt).
  async _wizardLoadDevice(w, entryId) {
    Object.assign(w, { entryId, template: null, confirmDelete: false, error: null });
    if (!entryId) return;
    const rows = (this._rooms || []).flatMap((r) => (r.devices || []).map((d) => ({ ...d, roomKey: r.key })));
    const mine = rows.filter((d) => d.entry_id === entryId);
    const device = mine[0];
    if (!device) return;
    w.kind = device.backend_kind;
    w.sources = w.kind === "cv_zone" ? mine.map((d) => String(d.key || "").split(":")[1]).filter(Boolean) : [device.source];
    w.areaId = w.origAreaId = device.roomKey || "";
    w.name = device.name;
    try {
      w.template = (await this._hass.callWS({ type: `${DOMAIN}/panel/export_settings`, entry_id: entryId })).backup;
    } catch (err) { w.error = err?.message || String(err); return; }
    const s = { ...(w.template?.settings || {}), ...roomOf(w.template) };
    const pick = (key, fallback) => (s[key] !== undefined && s[key] !== null ? s[key] : fallback);
    w.target = pick("target", 20);
    w.strategy = pick("strategy", "learning");
    w.intervention = pick("intervention", 0);
    // 0 betekent "niet ingesteld": in de wizard is dat een leeg, verplicht veld.
    w.power_high_watts = Number(s.power_high_watts) > 0 ? s.power_high_watts : "";
    w.room_max_power_watts = Number(s.room_max_power_watts) > 0 ? s.room_max_power_watts : "";
    w.power_low = pick("power_low", "");
    w.power_medium = pick("power_medium", "");
    w.house_priority = pick("house_priority", 0);
    w.room_priority = pick("room_priority", 0);
    w.sensors = (roomOf(w.template).room_sensors || []).map((x) => x.entity_id);
  }

  _wizardOpen() {
    this._wizard = { step: 0, kind: "stage", sources: [], areaId: "", newArea: "", start: "default", copyEntry: "",
      fileTemplates: null, fileIndex: 0, keepLearned: false, sensors: [], showAll: false,
      power_high_watts: "", power_low: "", power_medium: "", room_max_power_watts: "", house_max: "", house_priority: 0, room_priority: 0,
      target: 20, strategy: "learning", intervention: 0, zoneName: "", linkRoom: null, linkRadiator: null, busy: null, error: null, done: null };
    this._ensureAllSettings().then(() => this._render());
    this._render();
  }

  _wizardAreaName(w) {
    if (w.areaId === "__new__") return w.newArea.trim() || null;
    return (this._areas || []).find((a) => a.area_id === w.areaId)?.name || null;
  }

  _wizardTemplateFromFile(w) {
    return w.start === "file" && w.fileTemplates?.length ? w.fileTemplates[w.fileIndex]?.backup : null;
  }

  // Kraan koppelen (V37, 24-12, eigenaar: naamveld in de wizard): opent de wizard als CV-kraan,
  // met de naam van de radiator al ingevuld en de ruimte gekozen.
  _linkRadiator(name, roomKey) {
    this._wizardOpen();
    Object.assign(this._wizard, { kind: "cv_zone", zoneName: name, areaId: roomKey, linkRoom: roomKey, linkRadiator: name });
    // De wizard staat in de Huis-weergave (zie _housePage/_wizardView): daar opent hij.
    this._view = "house";
    this._render();
  }

  async _wizardField(el) {
    const w = this._wizard;
    if (!w) return;
    const name = el.dataset.wizField;
    const num = (v) => (v === "" ? "" : Number(v));
    // Getypte velden houdt de input-handler al bij (waarde, knop, reden). Hier niet opnieuw
    // tekenen: dat zou bij het verlaten van het veld de volgende klik (een ander veld, of
    // Volgende) laten verdwijnen.
    if (el.type === "number" || el.type === "text") { w[name] = el.type === "number" ? num(el.value) : el.value; return; }
    if (name === "entryId") { w.busy = t("Laden…"); this._render(); await this._wizardLoadDevice(w, el.value); w.busy = null; this._render(); return; }
    if (name === "kind") { w.kind = el.value; w.sources = []; }
    else if (name === "source") w.sources = el.value ? [el.value] : [];
    else if (name === "zone") w.sources = el.checked ? [...new Set([...w.sources, el.value])] : w.sources.filter((x) => x !== el.value);
    else if (name === "sensor") w.sensors = el.checked ? [...new Set([...w.sensors, el.value])] : w.sensors.filter((x) => x !== el.value);
    else if (name === "showAll" || name === "keepLearned") w[name] = el.checked;
    else if (name === "fileIndex") w.fileIndex = Number(el.value) || 0;
    else if (name === "file") {
      try {
        w.fileTemplates = el.files?.[0] ? templatesFromFile(JSON.parse(await el.files[0].text())) : null;
        w.fileIndex = 0;
        w.error = w.fileTemplates && !w.fileTemplates.length ? t("Dit bestand is geen VCC-backup.") : null;
      } catch (err) { w.fileTemplates = []; w.error = t("Dit bestand is geen VCC-backup."); }
    } else if (["power_high_watts", "power_low", "power_medium", "room_max_power_watts", "house_max", "house_priority", "room_priority", "target", "intervention"].includes(name)) w[name] = num(el.value);
    else w[name] = el.value;
    if (name !== "file") w.error = null;
    this._render();
  }

  // Mag de volgende stap? Zo niet: de reden, kort. De regels zelf staan (getest) in
  // vcc-wizard.js's wizardProblem: wat niet kan, laat de wizard niet toe (de eigenaar,
  // 2026-12-23), geen waarschuwing achteraf.
  _wizardBlocked(w, step) {
    const copyDevice = (this._rooms || []).flatMap((r) => r.devices || []).find((d) => d.entry_id === w.copyEntry);
    const template = w.start === "copy" ? (w.copyEntry ? { heater_entity: copyDevice?.source } : null) : this._wizardTemplateFromFile(w);
    const problem = wizardProblem(step, w, {
      states: this._hass?.states, entities: this._hass?.entities, devices: this._hass?.devices,
      areaNames: (this._areas || []).map((a) => a.name),
      houseMax: Number(this._house?.max_power_watts) || 0,
      roomKeys: (this._rooms || []).map((r) => r.key),
      noValveByRoom: Object.fromEntries((this._rooms || []).map((r) => [r.key, r.settings?.radiators_no_valve || []])),
      templateClass: template ? templateClass(template, this._hass?.states, w.start === "copy" ? copyDevice?.backend_kind : null) : null,
    });
    if (!problem) return null;
    const [text, ...vals] = problem;
    let k = 0;
    return t(text).replace(/\{\}/g, () => String(vals[k++] ?? ""));
  }

  async _wizardAction(action, el = null) {
    if (action === "open") { this._wizardOpen(); return; }
    if (action === "edit") { this._wizardOpenEdit(); return; }
    const w = this._wizard;
    if (!w) return;
    const steps = this._wizardSteps(w);
    if (action === "cancel") { this._wizard = null; this._render(); return; }
    if (action === "back") { w.step = Math.max(0, w.step - 1); w.error = null; this._render(); return; }
    if (action === "again") { if (w.mode === "edit") this._wizardOpenEdit(); else this._wizardOpen(); return; }
    if (action === "askdelete") { w.confirmDelete = true; this._render(); return; }
    if (action === "nodelete") { w.confirmDelete = false; this._render(); return; }
    if (action === "backup") { await this._exportBackup(w.entryId); w.backupDone = true; this._render(); return; }
    if (action === "delete") { await this._wizardDelete(); return; }
    if (action === "askind") { w.kind = el?.dataset.kind || w.kind; w.sources = el?.dataset.source ? [el.dataset.source] : []; w.error = null; this._render(); return; }
    if (action === "goto") {
      await this._refetchRooms();
      const room = (this._rooms || []).find((r) => (r.devices || []).some((d) => d.entry_id === w.done?.entryId));
      this._wizard = null;
      if (room) { this._view = "rooms"; this._selected = room.key; this._savePrefs(); }
      this._render();
      return;
    }
    if (action === "next") {
      const blocked = this._wizardBlocked(w, steps[w.step]);
      if (blocked) { w.error = blocked; this._render(); return; }
      if (steps[w.step] === "beginpunt") await this._wizardLoadTemplate(w);
      w.step = Math.min(steps.length - 1, w.step + 1);
      w.error = null;
      this._render();
      return;
    }
    if (action === "finish") {
      const blocked = steps.map((x) => this._wizardBlocked(w, x)).find(Boolean);
      if (blocked) { w.error = blocked; this._render(); return; }
      if (w.mode === "edit") await this._wizardSave();
      else await this._wizardFinish();
    }
  }

  // Apparaat wijzigen, opslaan: ruimte (als die anders is), dan de instellingen via dezelfde
  // weg als een backup terugzetten, met het eigen geleerde erin (het is hetzelfde apparaat).
  async _wizardSave() {
    const w = this._wizard;
    const say = (text) => { w.busy = text; this._render(); };
    try {
      const entryId = w.entryId;
      let areaId = w.areaId;
      if (areaId !== w.origAreaId) {
        say(t("In de ruimte zetten…"));
        if (areaId === "__new__") areaId = (await this._hass.callWS({ type: "config/area_registry/create", name: w.newArea.trim() })).area_id;
        await this._hass.callWS({ type: `${DOMAIN}/panel/set_area`, entry_id: entryId, area_id: areaId });
      }
      say(t("Instellingen opslaan…"));
      // De ruimte-instellingen die de wizard niet toont (Doorleren) houden de waarde van de
      // ruimte waar het apparaat nu in komt.
      const roomNow = areaId !== w.origAreaId ? this._wizardRoomSettings(w) : null;
      const backup = buildBackup(w.template, { ...w, source: w.template?.heater_entity, name: null,
        power_high_watts: w.kind === "stage" ? (w.power_high_watts === "" ? 0 : w.power_high_watts) : undefined,
        room_max_power_watts: w.kind === "stage" ? (w.room_max_power_watts === "" ? 0 : w.room_max_power_watts) : undefined,
        house_priority: w.kind === "stage" ? Number(w.house_priority) || 0 : undefined,
        room_priority: Number(w.room_priority) || 0,
        sensorList: keptSensors(w.sensors, roomOf(roomNow ? { room: roomNow } : w.template).room_sensors),
        keepLearned: true }, roomNow);
      await this._hass.callWS({ type: `${DOMAIN}/panel/import_settings`, entry_id: entryId, backup });
      await this._wizardApplyHouseMax(w);
      delete this._deviceSettings[entryId];
      delete this._deviceStates[entryId];
      await this._wizardWaitForRooms((rooms) => rooms.some((r) => r.key === areaId && (r.devices || []).some((d) => d.entry_id === entryId)));
      w.busy = null;
      w.done = { entryId, name: w.name, area: this._wizardAreaName(w), edited: true };
    } catch (err) {
      w.busy = null;
      w.error = err?.body?.message || err?.message || String(err);
    }
    this._render();
  }

  // Uit VCC verwijderen: het integratie-item weg, zoals onder Instellingen > Integraties. Het
  // apparaat zelf blijft in Home Assistant; VCC ruimt zijn eigen opslag op (__init__.py).
  async _wizardDelete() {
    const w = this._wizard;
    w.busy = t("Verwijderen…");
    this._render();
    try {
      await this._hass.callApi("DELETE", `config/config_entries/entry/${w.entryId}`);
      delete this._deviceSettings[w.entryId];
      delete this._deviceStates[w.entryId];
      await this._wizardWaitForRooms((rooms) => !rooms.some((r) => (r.devices || []).some((d) => d.entry_id === w.entryId)));
      w.busy = null;
      w.done = { name: w.name, removed: true };
    } catch (err) {
      w.busy = null;
      w.error = err?.body?.message || err?.message || String(err);
    }
    this._render();
  }

  async _wizardWaitForRooms(ok) {
    for (let i = 0; i < 20; i += 1) {
      await this._refetchRooms();
      if (ok(this._rooms || [])) return;
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  // House-prioriteit en het ruimte-maximum gaan met de backup naar de ruimte zelf (één
  // opslagplek, room_settings.py). Hier alleen nog het huismaximum, als dat nog niet was ingesteld.
  async _wizardApplyHouseMax(w) {
    if (w.kind !== "stage") return;
    if (!(Number(this._house?.max_power_watts) > 0) && Number(w.house_max) > 0) await this._setHouse("max_power_watts", Number(w.house_max));
  }

  // De instellingen die de gekozen ruimte nu al heeft (room_settings.py), als daar al andere
  // apparaten staan; anders null (een nieuwe ruimte begint met wat de wizard kiest).
  _wizardRoomSettings(w) {
    if (!this._wizardRoomOthers(w).length) return null;
    return this._wizardRoom(w)?.settings || null;
  }

  // Na de stap Beginpunt: de waarden van het sjabloon worden de startwaarden van de
  // volgende stappen, zodat je ziet wat er wordt overgenomen en het nog kunt aanpassen.
  async _wizardLoadTemplate(w) {
    w.template = null;
    try {
      if (w.start === "copy") w.template = (await this._hass.callWS({ type: `${DOMAIN}/panel/export_settings`, entry_id: w.copyEntry })).backup;
      else if (w.start === "file") w.template = this._wizardTemplateFromFile(w);
    } catch (err) { w.error = err?.message || String(err); }
    const s = { ...(w.template?.settings || {}), ...roomOf(w.template) };
    const pick = (key, fallback) => (s[key] !== undefined && s[key] !== null ? s[key] : fallback);
    w.target = pick("target", 20);
    w.strategy = pick("strategy", "learning");
    w.intervention = w.template ? pick("intervention", 0) : 0;
    for (const key of ["power_high_watts", "power_low", "power_medium"]) w[key] = pick(key, "");
    // Het ruimte-maximum hoort bij een ruimte, niet bij een apparaat: alleen overnemen als het
    // sjabloon uit dezelfde ruimte komt.
    const templateRoom = w.start === "copy"
      ? (this._rooms || []).find((r) => (r.devices || []).some((d) => d.entry_id === w.copyEntry))?.name
      : w.template?.area_name;
    w.room_max_power_watts = templateRoom && templateRoom === this._wizardAreaName(w) ? pick("room_max_power_watts", "") : "";
    const roomLimit = this._wizardRoomLimit(w);
    if (roomLimit) w.room_max_power_watts = roomLimit;
    w.house_priority = pick("house_priority", 0);
    w.room_priority = pick("room_priority", 0);
    // Wat voor de hele ruimte geldt, komt van de ruimte zelf als daar al apparaten staan: het
    // doel (de ruimte deelt één doel) en de House-prioriteit (de ruimte schakelt als geheel terug).
    const room = this._wizardRoom(w);
    if (this._wizardRoomOthers(w).length && room?.target_temperature != null) w.target = room.target_temperature;
    if (this._wizardRoomStageIds(w).length && room?.house_priority != null) w.house_priority = room.house_priority;
    // De werkwijze, de interventiefactor en de kamersensoren zijn ook van de ruimte: staan
    // daar al apparaten, dan begint de wizard met wat de ruimte nu heeft.
    const roomNow = this._wizardRoomSettings(w);
    if (roomNow) {
      if (roomNow.strategy) w.strategy = roomNow.strategy;
      if (roomNow.intervention != null) w.intervention = roomNow.intervention;
    }
    w.sensors = (roomNow?.room_sensors || []).map((x) => x.entity_id);
    if (!canKeepLearned(w.template, w.sources[0], this._wizardAreaName(w))) w.keepLearned = false;
  }

  _wizardRoom(w) {
    return (this._rooms || []).find((r) => r.key === w.areaId) || null;
  }

  // De ANDERE apparaten in de gekozen ruimte (bij wijzigen telt het apparaat zelf niet mee).
  _wizardRoomOthers(w) {
    return (this._wizardRoom(w)?.devices || []).filter((d) => !w.entryId || d.entry_id !== w.entryId);
  }

  // De elektrische kachels die al in de gekozen ruimte staan (entry_ids).
  _wizardRoomStageIds(w) {
    return [...new Set(this._wizardRoomOthers(w).filter((d) => d.backend_kind === "stage" && d.entry_id).map((d) => d.entry_id))];
  }

  // De namen van wat er al in de gekozen ruimte staat, voor "overgenomen van ..." in de uitleg.
  _wizardRoomNames(w, stageOnly = false) {
    return [...new Set(this._wizardRoomOthers(w).filter((d) => !stageOnly || d.backend_kind === "stage").map((d) => d.name))].join(", ");
  }

  // Het ruimte-maximum dat de gekozen ruimte al heeft (van zijn elektrische kachels), of null.
  _wizardRoomLimit(w) {
    const ids = this._wizardRoomStageIds(w);
    return ids.map((id) => Number(this._deviceSettings[id]?.specs?.find((x) => x.key === "room_max_power_watts")?.value) || 0).find((v) => v > 0) || null;
  }

  async _wizardFinish() {
    const w = this._wizard;
    const say = (text) => { w.busy = text; this._render(); };
    // Wat deze poging al aanmaakte: gaat er daarna iets mis, dan gaat dat weer weg, zodat
    // er geen half ingesteld apparaat blijft staan en opnieuw proberen gewoon werkt (anders
    // zegt de volgende poging "Dit apparaat wordt al door VCC geregeld").
    let entryId = null;
    let newAreaId = null;
    w.error = null;  // de melding van een vorige, mislukte poging
    try {
      if (w.kind === "radiator") {
        // Een radiator zonder kraan: geen apparaat in HA of VCC, alleen de naam in de ruimte.
        say(t("Radiator toevoegen…"));
        const name = String(w.zoneName || "").trim();
        const room = (this._rooms || []).find((r) => r.key === w.areaId);
        await this._setRoomSetting(w.areaId, "radiators_no_valve", [...(room?.settings?.radiators_no_valve || []), name]);
        w.busy = null;
        w.done = { name, area: this._wizardAreaName(w) };
        this._render();
        return;
      }
      say(t("Apparaat aanmaken…"));
      const flowUrl = "config/config_entries/flow";
      const flow = await this._hass.callApi("POST", flowUrl, { handler: DOMAIN, show_advanced_options: false });
      await this._hass.callApi("POST", `${flowUrl}/${flow.flow_id}`, { backend_type: w.kind });
      const done = await this._hass.callApi("POST", `${flowUrl}/${flow.flow_id}`,
        w.kind === "cv_zone" ? { zone_entities: w.sources, ...(w.zoneName?.trim() ? { name: w.zoneName.trim() } : {}) } : { heater_entity: w.sources[0] });
      if (done.type !== "create_entry") {
        throw new Error(done.reason === "already_configured" ? t("Dit apparaat wordt al door VCC geregeld.") : (done.reason || t("Aanmaken mislukt.")));
      }
      entryId = done.result?.entry_id || null;
      // Wachten tot VCC het nieuwe apparaat heeft opgestart.
      for (let i = 0; i < 40; i += 1) {
        try { await this._hass.callWS({ type: `${DOMAIN}/panel/settings`, entry_id: entryId }); break; }
        catch (err) { await new Promise((r) => setTimeout(r, 500)); }
      }
      say(t("In de ruimte zetten…"));
      let areaId = w.areaId;
      if (areaId === "__new__") {
        areaId = (await this._hass.callWS({ type: "config/area_registry/create", name: w.newArea.trim() })).area_id;
        newAreaId = areaId;
      }
      await this._hass.callWS({ type: `${DOMAIN}/panel/set_area`, entry_id: entryId, area_id: areaId });
      say(t("Instellingen toepassen…"));
      const template = w.template || (await this._hass.callWS({ type: `${DOMAIN}/panel/export_settings`, entry_id: entryId })).backup;
      // Leeg bij Vermogen op Hoog of het ruimte-maximum betekent "niet ingesteld" (0), niet
      // "neem het sjabloon over".
      // De ruimte-instellingen (prioriteit, ruimte-maximum, werkwijze, kamersensoren) gaan in het
      // ruimteblok van de backup naar de ruimte zelf; wat de wizard niet toont (Doorleren) houdt
      // de waarde die de ruimte al had.
      const roomNow = this._wizardRoomSettings(w);
      const backup = buildBackup(template, { ...w, source: w.sources[0], name: null,
        power_high_watts: w.kind === "stage" ? (w.power_high_watts === "" ? 0 : w.power_high_watts) : undefined,
        room_max_power_watts: w.kind === "stage" ? (w.room_max_power_watts === "" ? 0 : w.room_max_power_watts) : undefined,
        house_priority: w.kind === "stage" ? Number(w.house_priority) || 0 : undefined,
        room_priority: Number(w.room_priority) || 0,
        sensorList: keptSensors(w.sensors, roomNow?.room_sensors),
        keepLearned: w.keepLearned && canKeepLearned(template, w.sources[0], this._wizardAreaName(w)) }, roomNow);
      await this._hass.callWS({ type: `${DOMAIN}/panel/import_settings`, entry_id: entryId, backup });
      await this._wizardApplyHouseMax(w);
      this._areas = (await this._hass.callWS({ type: "config/area_registry/list" })) || this._areas;
      // Het terugzetten herstart het apparaat: wachten tot het weer in de ruimtelijst staat,
      // anders opent "Naar de ruimte" een lijst van vóór de herstart.
      for (let i = 0; i < 20; i += 1) {
        await this._refetchRooms();
        if ((this._rooms || []).some((r) => (r.devices || []).some((d) => d.entry_id === entryId))) break;
        await new Promise((r) => setTimeout(r, 500));
      }
      w.busy = null;
      // Kraan koppelen (V37): de radiator zonder kraan verdwijnt uit de lijst van de ruimte.
      if (w.linkRadiator && w.linkRoom) {
        const linked = (this._rooms || []).find((r) => r.key === w.linkRoom);
        const names = (linked?.settings?.radiators_no_valve || []).filter((n) => n !== w.linkRadiator);
        await this._setRoomSetting(w.linkRoom, "radiators_no_valve", names);
      }
      w.done = { entryId, name: done.title || done.result?.title || w.sources[0], area: this._wizardAreaName(w) };
    } catch (err) {
      w.error = err?.body?.message || err?.message || String(err);
      if (entryId) {
        say(t("Ongedaan maken…"));
        try {
          await this._hass.callApi("DELETE", `config/config_entries/entry/${entryId}`);
          if (newAreaId) await this._hass.callWS({ type: "config/area_registry/delete", area_id: newAreaId }).catch(() => {});
          w.error = T`${w.error} Het apparaat is niet toegevoegd; wat al was aangemaakt is weer weg, dus opnieuw proberen kan.`;
        } catch (undoErr) {
          w.error = T`${w.error} Het half toegevoegde apparaat kon niet worden weggehaald: verwijder het bij Instellingen > Apparaten en diensten > Virtual Climate Controller.`;
        }
        await this._refetchRooms().catch(() => {});
      }
      w.busy = null;
    }
    this._render();
  }

  _wizardView() {
    const w = this._wizard;
    const states = this._hass?.states || {};
    const name = (id) => esc(states[id]?.attributes?.friendly_name || id);
    const steps = this._wizardSteps(w);
    const step = steps[w.step];
    const edit = w.mode === "edit";
    const STEP_NAMES = { kiezen: "Apparaat", apparaat: "Apparaat", ruimte: "Ruimte", beginpunt: "Beginpunt", vermogen: "Vermogen",
      temperatuur: "Temperatuur", regeling: "Regeling", controle: "Controle" };
    // Dezelfde namen als elders in het paneel (_deviceKindLabel), niet een eigen variant.
    const KIND_NAMES = { stage: "Elektrische kachel (standen)", setpoint: "CV-thermostaat", cv_zone: "Radiatorkraan (één of meer)", radiator: "Radiator zonder kraan (alleen naam)" };
    const head = edit
      ? `<h3>${t("Apparaat wijzigen")}</h3>
      <p class="sub">${t("Pas een apparaat aan dat VCC al regelt, of haal het uit VCC.")}</p>`
      : `<h3>${t("Apparaat toevoegen")}</h3>
      <p class="sub">${t("Voegt een kachel of kraan toe aan een ruimte en stelt hem in één keer goed in.")}</p>`;
    if (w.busy) return `<div class="card detail-frame"><div class="card">${head}<p>${esc(w.busy)}</p></div></div>`;
    if (w.done) {
      const area = w.done.area ? ` - ${esc(w.done.area)}` : "";
      const message = w.done.removed ? T`Verwijderd uit VCC: ${esc(w.done.name)}.`
        : w.done.edited ? T`Opgeslagen: ${esc(w.done.name)}${area}.` : T`Toegevoegd: ${esc(w.done.name)}${area}.`;
      return `<div class="card detail-frame"><div class="card">${head}
        <p>${message}</p>
        <div class="wiz-buttons">
          ${w.done.removed ? "" : `<button type="button" class="btn-pill" data-wiz="cancel">${t("Sluiten")}</button>`}
          <button type="button" class="btn-pill" data-wiz="${w.done.removed ? "cancel" : "again"}">${w.done.removed ? t("Sluiten") : edit ? t("Nog een wijzigen") : t("Nog een toevoegen")}</button>
          ${w.done.removed ? "" : `<button type="button" class="btn-pill primary" data-wiz="goto">${t("Naar de ruimte")}</button>`}
        </div></div></div>`;
    }
    const radio = (field, value, label, note = "") => `<label class="wiz-choice"><input type="radio" name="wiz-${field}" data-wiz-field="${field}" value="${esc(value)}" ${w[field] === value ? "checked" : ""}> <span>${label}</span>${note ? ` <span class="muted">${note}</span>` : ""}</label>`;
    const check = (field, value, label, checked) => `<label class="wiz-choice"><input type="checkbox" data-wiz-field="${field}" value="${esc(value)}" ${checked ? "checked" : ""}> <span>${label}</span></label>`;
    const numberField = (key, label, unit, min, max, stepSize, placeholder = "", hint = "") => `<div class="card wfield"><div class="wlabel"><b>${label}</b></div>
        ${hint ? `<p class="sub">${hint}</p>` : ""}
        <input type="number" data-wiz-field="${key}" min="${min}" max="${max}" step="${stepSize}" value="${esc(w[key])}" placeholder="${esc(placeholder)}"> <span class="muted">${unit}</span></div>`;
    // Wat VCC al regelt: de bron van elk apparaat, en bij een CV-zone elke kraan (die staat
    // achter de ":" in de sleutel van zijn rij, zie panel_data.py's _device_rows).
    const usedSources = (this._rooms || []).flatMap((r) => (r.devices || []).flatMap((d) => [d.source, String(d.key || "").split(":")[1]])).filter(Boolean);
    let line = "";
    let body = "";
    if (step === "kiezen" && w.confirmDelete) {
      const room = this._wizardRoom(w);
      const others = this._wizardRoomOthers(w);
      return `<div class="card detail-frame"><div class="card wiz-body">${head}
        <div class="card wfield wiz-danger"><div class="wlabel"><b>${T`${esc(w.name)} uit VCC verwijderen?`}</b></div>
          <p>${t("VCC stopt met regelen en wist de instellingen, het geleerde en het regelpad van dit apparaat. Het apparaat zelf blijft in Home Assistant.")}</p>
          ${others.length ? `<p class="sub">${T`Wat ${esc(room?.name || "")} samen heeft geleerd blijft bewaard voor ${esc(this._wizardRoomNames(w))}.`}</p>` : ""}
          <p><b>${t("Dit is niet terug te draaien.")}</b> ${t("Download eerst een backup als je het later wilt terugzetten.")}</p>
          <div class="wiz-buttons">
            <button type="button" class="btn-pill" data-wiz="backup">${btnIcon("download")}${w.backupDone ? t("Backup gedownload ✓") : t("Backup downloaden")}</button>
          </div></div>
        ${w.error ? `<p class="wiz-error">${esc(w.error)}</p>` : ""}
        <div class="wiz-buttons">
          <button type="button" class="btn-pill" data-wiz="nodelete">${t("Niet verwijderen")}</button>
          <button type="button" class="btn-pill danger" data-wiz="delete">${btnIcon("trash")}${t("Ja, verwijderen")}</button>
        </div></div></div>`;
    }
    if (step === "kiezen") {
      line = t("Kies het apparaat. Daarna loop je dezelfde stappen door als bij toevoegen, met de huidige waarden al ingevuld.");
      const byEntry = new Map();
      for (const r of this._rooms || []) {
        for (const d of r.devices || []) {
          if (!d.entry_id) continue;
          const seen = byEntry.get(d.entry_id);
          if (seen) seen.name = `${seen.name}, ${d.name}`;  // een zone met meer kranen
          else byEntry.set(d.entry_id, { ...d, room: r.name });
        }
      }
      const devices = [...byEntry.values()].sort((a, b) => `${a.room} ${a.name}`.localeCompare(`${b.room} ${b.name}`));
      body = `<div class="grid wfields">
        <div class="card wfield"><div class="wlabel"><b>${t("Apparaat")}</b></div>
          <select data-wiz-field="entryId"><option value="">${t("Kies…")}</option>${devices.map((d) => `<option value="${esc(d.entry_id)}" ${w.entryId === d.entry_id ? "selected" : ""}>${esc(d.name)} (${esc(d.room)})</option>`).join("")}</select>
          ${w.entryId ? `<p class="sub">${esc(t(KIND_NAMES[w.kind]))} · ${w.sources.map(name).join(", ")}</p>` : ""}</div>
        ${w.entryId ? `<div class="card wfield"><div class="wlabel"><b>${t("Verwijderen")}</b></div>
          <p class="sub">${t("Haalt het apparaat uit VCC. Het apparaat zelf blijft in Home Assistant.")}</p>
          <button type="button" class="btn-pill danger" data-wiz="askdelete">${btnIcon("trash")}${t("Uit VCC verwijderen…")}</button></div>` : ""}</div>`;
    } else if (step === "apparaat") {
      line = w.kind === "radiator"
        ? t("Een radiator zonder kraan: VCC stuurt hem niet aan en toont hem alleen in het CV-netwerk. Geef hem een naam; daarna kies je de ruimte.")
        : t("Kies het soort apparaat en welk Home Assistant-apparaat VCC gaat regelen. Alleen wat bij de soort past staat erbij.");
      const { suggested, others } = w.kind === "radiator" ? { suggested: [], others: [] } : candidateEntities(w.kind, states, this._hass?.entities, usedSources);
      const list = suggested;
      const picker = w.kind === "radiator" ? "" : w.kind === "cv_zone"
        ? `<div class="wiz-list">${list.map((id) => check("zone", id, name(id), w.sources.includes(id))).join("") || `<p class="sub">${t("Geen vrij apparaat van dit soort gevonden.")}</p>`}</div>`
        : `<select data-wiz-field="source"><option value="">${t("Kies…")}</option>${list.map((id) => `<option value="${esc(id)}" ${w.sources[0] === id ? "selected" : ""}>${name(id)}</option>`).join("")}</select>
           ${list.length ? "" : `<p class="sub">${t("Geen vrij apparaat van dit soort gevonden.")}</p>`}`;
      body = `<div class="grid wfields">
        <div class="card wfield"><div class="wlabel"><b>${t("Soort")}</b></div>${[...KINDS, "radiator"].map((k) => radio("kind", k, t(KIND_NAMES[k]))).join("")}</div>
        <div class="card wfield"><div class="wlabel"><b>${w.kind === "cv_zone" ? t("Kranen") : w.kind === "radiator" ? t("Radiator") : t("Apparaat")}</b></div>${picker}${w.kind === "radiator" ? `<div class="wlabel"><b>${t("Naam van de radiator")}</b></div><input type="text" data-wiz-field="zoneName" value="${esc(w.zoneName || "")}" placeholder="${t("Bijvoorbeeld: Erker")}"><p class="sub">${t("Zo heet de radiator in VCC. Hij krijgt geen kraan.")}</p>` : w.kind === "cv_zone" ? `<div class="wlabel" style="margin-top:10px"><b>${t("Naam")}</b></div><input type="text" data-wiz-field="zoneName" value="${esc(w.zoneName || "")}" placeholder="${t("Bijvoorbeeld: Erker")}"><p class="sub">${t("Zo heet de kraan in VCC. Leeg laten geeft de naam van de HA-entiteit.")}</p>` : ""}
        ${others.length ? `<div class="wiz-other"><p class="sub">${t("Past niet bij deze soort:")}</p>${others.slice(0, 6).map((id) => `<div class="wiz-other-row"><span>${name(id)}</span>
          ${fittingKinds(states[id]).map((k) => `<button type="button" class="btn-pill" data-wiz="askind" data-kind="${k}" data-source="${esc(id)}">${T`Toevoegen als ${esc(t(KIND_NAMES[k]))}`}</button>`).join("")
            || `<span class="muted">${t("niet te regelen door VCC")}</span>`}</div>`).join("")}</div>` : ""}</div>${
          w.kind === "cv_zone" || w.kind === "setpoint" ? `<div class="card wfield wiz-chain"><div class="wlabel"><b>${t("Zo hangt het aan elkaar")}</b></div>
            <p class="sub">${t("VCC regelt de thermostaat of de kraan. SAT stuurt de ketel aan, en de ketel levert het water.")}</p>
            <p class="sub">${t("Koppel de thermostaat of VCC-ruimte zelf in SAT, in de instellingen van SAT. Volgt SAT de thermostaat al, dan is er niets meer te doen. Een kraan zonder iets dat de ketel laat branden verwarmt niets.")}</p>
            <p class="sub">${t("De SAT-regeling kies je bij Huis → Instellingen; VCC gebruikt die alleen om te tonen.")}</p></div>` : ""}</div>`;
    } else if (step === "ruimte") {
      line = w.kind === "radiator" ? t("Kies de ruimte waar deze radiator hangt. Alleen ruimtes die al in VCC staan.") : t("Apparaten in dezelfde ruimte leren samen.");
      const roomKeys = new Set((this._rooms || []).map((r) => r.key));
      const areas = [...(this._areas || [])].filter((a) => w.kind !== "radiator" || roomKeys.has(a.area_id)).sort((a, b) => a.name.localeCompare(b.name));
      const others = this._wizardRoomOthers(w);
      body = `<div class="card wfield"><div class="wlabel"><b>${t("Ruimte")}</b></div>
        <select data-wiz-field="areaId"><option value="">${t("Kies…")}</option>${areas.map((a) => `<option value="${esc(a.area_id)}" ${w.areaId === a.area_id ? "selected" : ""}>${esc(a.name)}</option>`).join("")}
          ${w.kind === "radiator" ? "" : `<option value="__new__" ${w.areaId === "__new__" ? "selected" : ""}>${t("Nieuwe ruimte…")}</option>`}</select>
        ${w.areaId === "__new__" ? `<input type="text" data-wiz-field="newArea" value="${esc(w.newArea)}" placeholder="${t("Naam van de ruimte")}">` : ""}
        ${others.length ? `<p class="sub">${T`Hier staat al: ${esc([...new Set(others.map((d) => d.name))].join(", "))}.`}</p>` : ""}
        ${w.areaId === "__new__" ? `<p class="sub">${t("Een nieuwe ruimte wordt ook in Home Assistant aangemaakt.")}</p>` : ""}</div>`;
    } else if (step === "beginpunt") {
      line = t("Neem instellingen over van een apparaat dat al goed loopt, of begin met de standaard.");
      const devices = (this._rooms || []).flatMap((r) => (r.devices || []).map((d) => ({ ...d, room: r.name })));
      // Alleen apparaten van hetzelfde soort: een kachel met standen en een CV-apparaat hebben
      // andere instellingen.
      const sameClass = (d) => (d.backend_kind === "stage") === (w.kind === "stage");
      const unique = [...new Map(devices.filter(sameClass).map((d) => [d.entry_id, d])).values()];
      const fileTemplate = this._wizardTemplateFromFile(w);
      const keep = canKeepLearned(fileTemplate, w.sources[0], this._wizardAreaName(w));
      body = `<div class="card wfield"><div class="wlabel"><b>${t("Beginpunt")}</b></div>
        ${radio("start", "default", t("Standaard"), t("veilig begin, VCC leert eerst mee"))}
        ${radio("start", "copy", t("Kopie van een apparaat"), t("zelfde soort apparaat werkt het best"))}
        ${w.start === "copy" ? `<select data-wiz-field="copyEntry"><option value="">${t("Kies…")}</option>${unique.map((d) => `<option value="${esc(d.entry_id)}" ${w.copyEntry === d.entry_id ? "selected" : ""}>${esc(d.name)} (${esc(d.room)})</option>`).join("")}</select>` : ""}
        ${radio("start", "file", t("Uit een backupbestand"), t("een backup van één apparaat of van het hele systeem"))}
        ${w.start === "file" ? `<input type="file" accept="application/json" data-wiz-field="file">
          ${w.fileTemplates?.length > 1 ? `<select data-wiz-field="fileIndex">${w.fileTemplates.map((x, i) => `<option value="${i}" ${w.fileIndex === i ? "selected" : ""}>${esc(x.label)}</option>`).join("")}</select>` : ""}
          ${w.fileTemplates?.length === 1 ? `<p class="sub">${esc(w.fileTemplates[0].label)}</p>` : ""}
          ${keep ? check("keepLearned", "1", t("Geleerde waarden meenemen (zelfde apparaat, zelfde ruimte)"), w.keepLearned) : ""}` : ""}</div>`;
    } else if (step === "vermogen") {
      line = t("Verplicht: hiermee voorkomt VCC dat een groep of de huisaansluiting overbelast raakt. Kijk op het typeplaatje van de kachel en in de meterkast.");
      const houseMax = Number(this._house?.max_power_watts) || 0;
      const roomLimit = this._wizardRoomLimit(w);
      body = `<div class="grid wfields">
        ${numberField("power_high_watts", `${t("Vermogen op Hoog")} *`, "W", 0, 5000, 50, "", t("Wat de kachel op de hoogste stand trekt (typeplaatje)."))}
        ${numberField("room_max_power_watts", `${t("Maximum van de ruimte")} *`, "W", 0, 10000, 100, "",
          roomLimit ? T`Overgenomen van de ruimte (${esc(this._wizardRoomNames(w, true))}). Een wijziging geldt voor alle kachels hier.` : t("Wat de groep of zekering van deze ruimte mag leveren, voor alle kachels samen. Bijvoorbeeld 16 A × 230 V = 3680 W."))}
        ${houseMax > 0
          ? `<div class="card wfield"><div class="wlabel"><b>${t("Huismaximum")}</b></div><p class="sub">${t("Al ingesteld; wijzigen kan bij Huis > Instellingen.")}</p><b>${esc(houseMax)} W</b></div>`
          : numberField("house_max", `${t("Huismaximum")} *`, "W", 0, 50000, 100, "", t("Wat de hele huisaansluiting mag leveren. Bijvoorbeeld 3 × 25 A × 230 V = 17250 W."))}
        ${numberField("power_low", t("Laag, deel van Hoog"), "%", 5, 95, 1, "40", t("Leeg laten = 40%."))}
        ${numberField("power_medium", t("Midden, deel van Hoog"), "%", 5, 95, 1, "60", t("Leeg laten = 60%."))}</div>`;
      const sum = roomPowerNotice(w, this._wizardRoomStageIds(w).map((id) => ({
        name: this._wizardRoomOthers(w).find((d) => d.entry_id === id)?.name || id,
        watts: Number(this._deviceSettings[id]?.specs?.find((x) => x.key === "power_high_watts")?.value) || 0,
      })));
      if (sum) {
        body += `<p class="warn-line">${T`Samen met ${esc(sum.others.map((o) => `${o.name} (${o.watts} W)`).join(", "))} komt deze ruimte op ${esc(sum.total)} W, boven het maximum van ${esc(sum.room)} W. Dat mag: willen ze tegelijk, dan verdeelt de Room-prioriteit het vermogen en blijft de groep onder het maximum.`}</p>`;
      }
    } else if (step === "temperatuur") {
      line = t("Een kamersensor maakt de regeling nauwkeuriger. Zonder sensor gebruikt VCC de meting van het apparaat. Alleen sensoren in deze ruimte (of zonder ruimte) zijn te kiezen.");
      // Een sensor van een apparaat in dezelfde ruimte mag ook (de ruimte heeft één lijst, V13/V23).
      const sameRoom = new Set(this._wizardRoomOthers(w).map((d) => d.entry_id));
      const used = this._allEntryIds().filter((id) => id !== w.entryId && !sameRoom.has(id)).flatMap((id) => (this._deviceSettings[id]?.room_sensors || []).map((x) => x.entity_id));
      const { inRoom, others } = roomSensorChoices(w.areaId === "__new__" ? null : w.areaId, states, this._hass?.entities, this._hass?.devices, used);
      const list = [...new Set([...(w.showAll ? [...inRoom, ...others] : inRoom), ...w.sensors.filter((id) => states[id])])];
      body = `<div class="card wfield"><div class="wlabel"><b>${t("Kamersensoren")}</b></div><div class="wiz-list">${list.map((id) => check("sensor", id, `${name(id)} <span class="muted">${esc(states[id]?.state ?? "")}${esc(states[id]?.attributes?.unit_of_measurement ?? "")}</span>`, w.sensors.includes(id))).join("")
          || `<p class="sub">${t("Geen temperatuursensor in deze ruimte gevonden.")}</p>`}</div>
        ${others.length ? check("showAll", "1", t("Toon ook sensoren zonder ruimte"), w.showAll) : ""}</div>`;
    } else if (step === "regeling") {
      line = edit ? t("Hoe VCC dit apparaat regelt. Een hogere ingrijpfactor laat het geleerde meer meesturen.")
        : t("Begin veilig: met de ingrijpfactor op 0% kijkt VCC eerst alleen mee en leert.");
      body = `<div class="grid wfields">
        ${numberField("target", t("Doeltemperatuur"), "°C", 5, 30, 0.5, "", this._wizardRoomOthers(w).length
          ? T`Overgenomen van de ruimte (${esc(this._wizardRoomNames(w))}). Een wijziging geldt voor de hele ruimte.`
          : t("Geldt voor de hele ruimte."))}
        <div class="card wfield"><div class="wlabel"><b>${t("Werkwijze")}</b></div>
          <p class="sub">${t("Lerend kijkt vooruit op basis van wat de ruimte nodig had; de band schakelt op vaste drempels.")}</p>
          <select data-wiz-field="strategy">
            <option value="learning" ${w.strategy === "learning" ? "selected" : ""}>${t("Lerende regeling")} (${t("aanbevolen")})</option>
            <option value="band" ${w.strategy === "band" ? "selected" : ""}>${t("Bandregeling")}</option></select></div>
        ${numberField("intervention", t("Ingrijpfactor"), "%", 0, 100, 5, "", t("Hoeveel het lerend advies meetelt. Verhoog dit pas als VCC een paar dagen heeft meegekeken.") + interventionTable(w.intervention))}
        ${w.kind === "stage" ? numberField("house_priority", t("House-prioriteit"), "", 0, 9, 1, "", this._wizardRoomStageIds(w).length
          ? T`Overgenomen van de ruimte (${esc(this._wizardRoomNames(w, true))}). Een wijziging geldt voor alle kachels hier.`
          : t("Volgorde waarin kachels terugschakelen als de huisaansluiting vol raakt: een lager nummer houdt zijn vermogen het langst.")) : ""}
        ${this._wizardRoomOthers(w).length ? numberField("room_priority", t("Room-prioriteit"), "", 0, 9, 1, "",
          T`Volgorde tussen de apparaten in deze ruimte (nu: ${esc(this._wizardRoomNames(w))}): een lager nummer levert eerst.`) : ""}</div>`;
    } else if (step === "controle" && w.kind === "radiator") {
      line = t("Klopt alles? Dan zet VCC de radiator in de ruimte.");
      const row = (label, value) => `<div class="detail-row"><span>${label}</span><b>${value}</b></div>`;
      body = `<div class="card wfield"><div class="wlabel"><b>${t("Samenvatting")}</b></div>
        ${row(t("Soort"), esc(t(KIND_NAMES.radiator)))}
        ${row(t("Naam"), esc(String(w.zoneName || "").trim()))}
        ${row(t("Ruimte"), esc(this._wizardAreaName(w) || ""))}</div>`;
    } else if (step === "controle") {
      line = edit ? t("Klopt alles? Dan slaat VCC de wijzigingen op.") : t("Klopt alles? Dan voegt VCC het apparaat toe.");
      const startLabel = w.start === "copy"
        ? T`Kopie van ${esc(((this._rooms || []).flatMap((r) => r.devices || []).find((d) => d.entry_id === w.copyEntry))?.name || "")}`
        : w.start === "file" ? T`Backup: ${esc(this._wizardTemplateFromFile(w) ? w.fileTemplates[w.fileIndex].label : "")}` : t("Standaard");
      const row = (label, value) => `<div class="detail-row"><span>${label}</span><b>${value}</b></div>`;
      body = `<div class="card wfield"><div class="wlabel"><b>${t("Samenvatting")}</b></div>
        ${row(t("Soort"), esc(t(KIND_NAMES[w.kind])))}
        ${row(w.kind === "cv_zone" ? t("Kranen") : t("Apparaat"), w.sources.map(name).join(", "))}
        ${row(t("Ruimte"), esc(this._wizardAreaName(w) || ""))}
        ${edit ? "" : row(t("Beginpunt"), startLabel)}
        ${w.keepLearned ? row(t("Geleerde waarden"), t("meenemen")) : ""}
        ${w.kind === "stage" ? row(t("Vermogen op Hoog"), `${esc(w.power_high_watts)} W`) : ""}
        ${w.kind === "stage" ? row(t("Maximum van de ruimte"), `${esc(w.room_max_power_watts)} W`) : ""}
        ${w.kind === "stage" ? row(t("Huismaximum"), `${esc(Number(this._house?.max_power_watts) || w.house_max)} W`) : ""}
        ${row(t("Kamersensoren"), w.sensors.length ? w.sensors.map(name).join(", ") : t("geen - meting van het apparaat"))}
        ${row(t("Doeltemperatuur"), `${esc(w.target)} °C`)}
        ${row(t("Werkwijze"), esc(t(w.strategy === "band" ? "Bandregeling" : "Lerende regeling")))}
        ${row(t("Ingrijpfactor"), `${esc(w.intervention)}%`)}
        ${w.kind === "stage" ? row(t("House-prioriteit"), esc(w.house_priority)) : ""}
        ${this._wizardRoomOthers(w).length ? row(t("Room-prioriteit"), esc(w.room_priority)) : ""}</div>`;
    }
    const pills = steps.map((x, i) => `<span class="wiz-step${i === w.step ? " active" : i < w.step ? " done" : ""}">${i + 1}. ${t(STEP_NAMES[x])}</span>`).join("");
    const last = w.step === steps.length - 1;
    const blocked = last ? steps.map((x) => this._wizardBlocked(w, x)).find(Boolean) : this._wizardBlocked(w, step);
    return `<div class="card detail-frame"><div class="card wiz-body">${head}
        <div class="wiz-steps">${pills}</div>
        <p class="sub wiz-line">${line}</p>
        ${body}
        ${w.error ? `<p class="wiz-error">${esc(w.error)}</p>` : ""}
        ${blocked && blocked !== w.error ? `<p class="sub wiz-why">${esc(blocked)}</p>` : ""}
        <div class="wiz-buttons">
          <button type="button" class="btn-pill" data-wiz="cancel">${t("Annuleren")}</button>
          ${w.step > 0 ? `<button type="button" class="btn-pill" data-wiz="back">${t("Terug")}</button>` : ""}
          <button type="button" class="btn-pill primary" data-wiz="${last ? "finish" : "next"}" ${blocked ? "disabled" : ""}>${last ? (edit ? t("Opslaan") : t("Toevoegen")) : t("Volgende")}</button>
        </div></div></div>`;
  }

  // Een apparaatbackup draagt ook de ruimte-instellingen (room_settings.py). Deelt het apparaat
  // zijn ruimte met andere apparaten, dan vragen we of die van de ruimte mee overschreven worden.
  async _importBackup(entryId, file) {
    try {
      const backup = JSON.parse(await file.text());
      const room = (this._rooms || []).find((r) => (r.devices || []).some((d) => d.entry_id === entryId));
      const shared = new Set((room?.devices || []).map((d) => d.entry_id).filter(Boolean)).size > 1;
      const overwrite = !shared || window.confirm(T`Deze backup bevat ook de ruimte-instellingen (interventiefactor, werkwijze, Doorleren, prioriteit, ruimte-maximum, kamersensoren). Die gelden voor alle apparaten in ${room?.name || ""}. Ook die van de ruimte overschrijven? OK: ja. Annuleren: alleen dit apparaat.`);
      await this._hass.callWS({ type: `${DOMAIN}/panel/import_settings`, entry_id: entryId, backup, room: overwrite });
      this._forgetRoom(entryId);
      await Promise.all([this._refetchRooms(), this._ensureDeviceStates(), this._ensureDeviceSettings()]);
    } catch (err) { this._error = err?.message || String(err); this._render(); }
  }

  async _stepRoomTarget(delta) {
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const entity = room?.climate_entity_id;
    const t = Number(room?.target_temperature);
    if (!entity || !Number.isFinite(t)) return;
    try {
      await this._hass.callService("climate", "set_temperature", { entity_id: entity, temperature: Math.round((t + delta) * 2) / 2 });
      await this._refetchRooms();
    } catch (err) {
      this._error = err?.message || String(err);
      this._render();
    }
  }

  async _backToRoom(entity) {
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const t0 = Number(room?.target_temperature);
    if (!entity || !Number.isFinite(t0)) return;
    try {
      await this._hass.callService("climate", "set_temperature", { entity_id: entity, temperature: t0 });
      await this._refetchRooms();
    } catch (err) {
      this._error = err?.message || String(err);
      this._render();
    }
  }

  async _refetchRooms() {
    const rooms = await this._hass.callWS({ type: `${DOMAIN}/panel/rooms` });
    this._rooms = rooms.rooms || [];
    this._backendVersion = rooms.version || null;
    this._render();
  }

  // Stap C: de sensorstatus komt van panel/state (hetzelfde als vcc-panel.js's this._state),
  // niet van panel/rooms - dat geeft alleen de samenvatting. Eén keer per apparaat per sessie
  // ophalen (meerdere apparaatkaarten van één cv_zone-controller delen hun entry_id, dus dat
  // haalt niet dubbel op); geen live-subscriptie hier, dat is voor de volledige Regelpad-stap.
  async _ensureDeviceStates() {
    this._syncStateSubs();
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const entryIds = [...new Set((room?.devices || []).map((d) => d.entry_id).filter(Boolean))];
    const missing = entryIds.filter((id) => !this._deviceStates[id]);
    if (!missing.length) return;
    await Promise.all(missing.map(async (entryId) => {
      try {
        this._deviceStates[entryId] = await this._hass.callWS({ type: `${DOMAIN}/panel/state`, entry_id: entryId });
      } catch (err) {
        this._deviceStates[entryId] = { error: err?.message || String(err) };
      }
    }));
    this._render();
  }

  // Regelpad-rollup van een ruimte met >1 apparaat (poort van vcc-panel.js's
  // _loadRoomPath): per apparaat de laatste 20 panel/path-records ophalen, samenvoegen
  // en op tijd sorteren, nieuwste eerst, afgekapt op 20. Geen gevolg voor de per-
  // apparaat Regelpad-staat (_deviceStates) hierboven, dit is een los, alleen-lezen
  // extraatje erboven.
  async _ensureRoomPath() {
    this._syncHeavySubs();
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    if (!room) return;
    const devices = room.devices || [];
    const entryIds = [...new Set(devices.map((d) => d.entry_id).filter(Boolean))];
    if (entryIds.length < 2 || this._roomPath[room.key] !== undefined) return;
    this._roomPath[room.key] = null;
    try {
      const lists = await Promise.all(entryIds.map((entryId) => {
        const name = devices.find((d) => d.entry_id === entryId)?.name || entryId;
        return this._hass.callWS({ type: `${DOMAIN}/panel/path`, entry_id: entryId, limit: 20 })
          .then((res) => (res.records || []).map((rec) => ({ ...rec, _heater: name })))
          .catch(() => []);
      }));
      this._roomPath[room.key] = lists.flat().sort((a, b) => new Date(b.time) - new Date(a.time)).slice(0, 20);
    } catch {
      this._roomPath[room.key] = [];
    }
    this._render();
  }

  // Eén regel van de rollup hierboven: tijd, welk apparaat, en zijn notitie of stand ·
  // status - geen uitklap naar het rekenpad (dat blijft bij het apparaat zelf eronder).
  _roomPathRow(r) {
    const st = r.state || {};
    const STAGE_LABEL = { off: t("Uit"), low: "Low", medium: "Medium", high: "High" };
    const when = new Date(r.time).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const stand = STAGE_LABEL[st.pending ?? st.commanded] ?? (st.pending ?? st.commanded) ?? "–";
    const what = r.note
      ? `<b>${esc(r.note)}</b>${r.user ? ` <span class="muted">${esc(T`door ${r.user}`)}</span>` : ""}`
      : `<b>${esc(stand)}</b>${st.status ? ` · ${esc(st.status)}` : ""}`;
    return `<p class="sub">${esc(when)} - <b>${esc(r._heater)}</b>: ${what}</p>`;
  }

  // Stap G: history/history_during_period op heater.source + heater.climate, exact de
  // twee entiteiten vcc-panel.js's _loadHistory ook ophaalt - één gedeelde databron voor
  // deze kleine statische grafiek en de latere volledige zoom/pan-versie, geen tweede weg.
  // Per device.key (niet per entry_id): een cv_zone-kraan heeft zijn eigen climate_entity_id
  // per klep, dus elke klep krijgt zijn eigen historie i.p.v. die van de controller te delen.
  async _ensureDeviceHistories() {
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const devices = (room?.devices || []).filter((d) => d.source || d.climate_entity_id);
    const missing = devices.filter((d) => !this._deviceHistory[d.key]);
    if (!missing.length) return;
    const t1 = Date.now();
    const t0 = t1 - 24 * 3600 * 1000;
    await Promise.all(missing.map(async (d) => {
      const ids = [d.source, d.climate_entity_id].filter(Boolean);
      try {
        const data = await this._hass.callWS({
          type: "history/history_during_period", start_time: new Date(t0).toISOString(),
          end_time: new Date(t1).toISOString(), entity_ids: ids,
          minimal_response: false, no_attributes: false, significant_changes_only: false,
        });
        this._deviceHistory[d.key] = { data, source: d.source, climate: d.climate_entity_id, t0, t1 };
      } catch (err) {
        this._deviceHistory[d.key] = { error: err?.message || String(err) };
      }
    }));
    this._render();
  }

  // Verwacht-en-gedaan (deel 2): panel/forecasts (7-dagen-voorspellingengeschiedenis) en
  // panel/path (alleen voor de gevraagd-vermogen-cijferreeks, niet om de bewust vervallen
  // Regelpad-historie zelf opnieuw te tonen) - per entry_id, één keer per sessie.
  async _ensureDeviceForecasts() {
    this._syncHeavySubs();
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const entryIds = [...new Set((room?.devices || []).map((d) => d.entry_id).filter(Boolean))];
    const missing = entryIds.filter((id) => !this._deviceForecasts[id]);
    if (!missing.length) return;
    await Promise.all(missing.map(async (entryId) => {
      try {
        const [fc, path] = await Promise.all([
          this._hass.callWS({ type: `${DOMAIN}/panel/forecasts`, entry_id: entryId }),
          this._hass.callWS({ type: `${DOMAIN}/panel/path`, entry_id: entryId, limit: 1000 }),
        ]);
        this._deviceForecasts[entryId] = fc.records || [];
        this._devicePath[entryId] = path.records || [];
      } catch (err) {
        this._deviceForecasts[entryId] = { error: err?.message || String(err) };
        this._devicePath[entryId] = [];
      }
    }));
    this._render();
  }

  // Zoom/pan: letterlijke port van vcc-panel.js's _setView/_zoom/_zoomBar/_wireNav/_wireChart,
  // op _chartView[deviceKey] i.p.v. één gedeeld this._view (elk apparaat zoomt onafhankelijk).
  _setChartView(deviceKey, t0, t1, f0, f1) {
    const MIN = 10 * 60 * 1000;
    if (t1 - t0 < MIN) { const c = (t0 + t1) / 2; t0 = c - MIN / 2; t1 = c + MIN / 2; }
    if (t1 - t0 >= (f1 - f0) * 0.98) delete this._chartView[deviceKey];
    else {
      if (t0 < f0) { t1 += f0 - t0; t0 = f0; }
      if (t1 > f1) { t0 -= t1 - f1; t1 = f1; }
      this._chartView[deviceKey] = { t0, t1 };
    }
    this._render();
  }

  _zoomChart(how, deviceKey) {
    const spec = this._chartSpecs[deviceKey];
    if (!spec) return;
    const { t0, t1, full0, full1 } = spec;
    const span = t1 - t0, mid = (t0 + t1) / 2;
    if (how === "all") { delete this._chartView[deviceKey]; this._render(); }
    else if (how === "in") this._setChartView(deviceKey, mid - span / 4, mid + span / 4, full0, full1);
    else if (how === "out") this._setChartView(deviceKey, mid - span, mid + span, full0, full1);
    else if (how === "left") this._setChartView(deviceKey, t0 - span / 2, t1 - span / 2, full0, full1);
    else if (how === "right") this._setChartView(deviceKey, t0 + span / 2, t1 + span / 2, full0, full1);
  }

  // Periode-knoppen (2026-12-16, elfde ronde: "periode kiezen is er nu niet" - het oude
  // paneel heeft dit zelf ook niet, maar de eigenaar mist het nu wel, dus toegevoegd als
  // eigen stuk). Korte, vaste keuzes binnen de al opgehaalde 24u-historie (geen grotere
  // backend-fetch, geen nieuwe route) - bij elk apparaat en de ruimtegrafiek hetzelfde.
  _rangePresets(spec) {
    const totalH = Math.max(1, Math.round((spec.full1 - spec.full0) / 3600000));
    const options = [6, 12, totalH].filter((h, i, a) => h > 0 && h <= totalH && a.indexOf(h) === i);
    const curH = Math.round((spec.t1 - spec.t0) / 3600000);
    const isAll = spec.t0 <= spec.full0 + 1000 && spec.t1 >= spec.full1 - 1000;
    const customOpen = this._customRangeOpen === spec.id;
    const custom = `<button type="button" class="chip" data-custom-range-toggle="${esc(spec.id)}" aria-pressed="${customOpen}">${t("Eigen periode…")}</button>`;
    const form = customOpen ? `<div class="custom-range-form">
        <label>${t("Van")} <input type="datetime-local" data-custom-from="${esc(spec.id)}" value="${isoLocal(spec.t0)}"></label>
        <label>${t("Tot")} <input type="datetime-local" data-custom-to="${esc(spec.id)}" value="${isoLocal(spec.t1)}"></label>
        <button type="button" class="chip" data-custom-apply="${esc(spec.id)}">${t("Toepassen")}</button>
      </div>` : "";
    return `<div class="seg range-presets">${options.map((h) => {
      const active = h === totalH ? isAll : !isAll && h === curH;
      return `<button type="button" class="chip" data-range="${esc(spec.id)}|${h}" aria-pressed="${active}">${h === totalH ? t("Hele periode") : T`${h} uur`}</button>`;
    }).join("")}${custom}</div>${form}`;
  }

  _setChartRange(deviceKey, hours) {
    const spec = this._chartSpecs[deviceKey];
    if (!spec) return;
    const totalH = Math.round((spec.full1 - spec.full0) / 3600000);
    if (hours >= totalH) { delete this._chartView[deviceKey]; this._render(); return; }
    this._chartView[deviceKey] = { t0: spec.full1 - hours * 3600000, t1: spec.full1 };
    this._render();
  }

  // Eigen periode (twaalfde ronde): binnen de al opgehaalde geschiedenis gewoon een
  // view instellen zoals de vaste knoppen hierboven; ligt "van" vóór wat al is opgehaald,
  // dan eerst een bredere history/history_during_period-fetch (zelfde call als
  // _ensureDeviceHistories, nu met een expliciet start_time) voordat de view wordt gezet -
  // geen aparte route, dezelfde databron, alleen een groter venster als dat echt nodig is.
  async _setCustomRange(id, fromMs, toMs) {
    const spec = this._chartSpecs[id];
    if (!spec || !(fromMs < toMs)) return;
    const key = spec.historyKey;
    const existing = key === HOUSE_HISTORY ? this._houseHistory : this._deviceHistory[key];
    if (existing && !existing.error && fromMs < existing.t0 - 1000) {
      const t0 = fromMs, t1 = Math.max(toMs, existing.t1);
      try {
        const data = await this._hass.callWS({
          type: "history/history_during_period", start_time: new Date(t0).toISOString(),
          end_time: new Date(t1).toISOString(), entity_ids: existing.ids || [existing.source, existing.climate].filter(Boolean),
          minimal_response: false, no_attributes: false, significant_changes_only: false,
        });
        const widened = { ...existing, data, t0, t1 };
        if (key === HOUSE_HISTORY) this._houseHistory = widened; else this._deviceHistory[key] = widened;
      } catch (err) { this._error = err?.message || String(err); this._render(); return; }
    }
    this._chartView[id] = { t0: fromMs, t1: toMs };
    this._customRangeOpen = null;
    this._render();
  }

  _zoomBar(spec) {
    const zoomed = spec.t0 > spec.full0 + 1000 || spec.t1 < spec.full1 - 1000;
    return `<div class="zoombar" data-chart="${esc(spec.id)}">
      ${this._rangePresets(spec)}
      <button type="button" class="chip" data-zoom="in" title="${t("Inzoomen")}">+</button>
      <button type="button" class="chip" data-zoom="out" title="${t("Uitzoomen")}" ${zoomed ? "" : "disabled"}>-</button>
      <button type="button" class="chip" data-zoom="left" title="${t("Eerder")}" ${spec.t0 > spec.full0 + 1000 ? "" : "disabled"}>&lt;</button>
      <button type="button" class="chip" data-zoom="right" title="${t("Later")}" ${spec.t1 < spec.full1 - 1000 ? "" : "disabled"}>&gt;</button>
      ${zoomed ? `<span class="sub">${T`In beeld: ${esc(periodLabel(spec.t0, spec.t1))}`}</span>` : `<span class="sub">${t("Sleep over de grafiek om in te zoomen")}</span>`}</div>`;
  }

  // De strook onder een grafiek is een bereik-schuifbalk: sleep een greep om te zoomen, het
  // venster om te verschuiven, klik om te springen - letterlijke port van vcc-panel.js's
  // _wireNav().
  _wireNavEl(el) {
    const spec = this._chartSpecs[el.dataset.chart];
    const svg = el.querySelector("svg");
    if (!spec || !svg) return;
    const W = spec.cw || 320;
    const { full0, full1 } = spec;
    const MIN = 10 * 60 * 1000;
    const tAt = (ev) => { const r = svg.getBoundingClientRect(); return full0 + ((ev.clientX - r.left) / r.width) * (full1 - full0); };
    const px = (t) => ((t - full0) / (full1 - full0)) * W;
    const q = (c) => svg.querySelector(c);
    const draw = (a, b) => {
      q(".win").setAttribute("x", px(a)); q(".win").setAttribute("width", Math.max(3, px(b) - px(a)));
      q(".shade0").setAttribute("width", px(a)); q(".shade1").setAttribute("x", px(b)); q(".shade1").setAttribute("width", W - px(b));
      const hx = (v) => Math.max(0, Math.min(W - 10, v - 5));
      q(".h0").setAttribute("x", hx(px(a))); q(".h1").setAttribute("x", hx(px(b)));
    };
    let drag = null;
    svg.addEventListener("pointerdown", (ev) => {
      const tt = tAt(ev);
      const near = (full1 - full0) * 0.015;
      let a = spec.t0, b = spec.t1, mode;
      if (Math.abs(tt - a) <= near * 1.5 || ev.target.classList.contains("h0")) mode = "a";
      else if (Math.abs(tt - b) <= near * 1.5 || ev.target.classList.contains("h1")) mode = "b";
      else if (tt > a && tt < b && b - a < (full1 - full0) * 0.98) mode = "move";
      else {
        const span = b - a >= (full1 - full0) * 0.98 ? (full1 - full0) / 4 : b - a;
        a = Math.max(full0, Math.min(full1 - span, tt - span / 2)); b = a + span; mode = "move";
      }
      drag = { mode, a, b, off: tt - a };
      svg.setPointerCapture(ev.pointerId);
      draw(a, b);
    });
    svg.addEventListener("pointermove", (ev) => {
      if (!drag) return;
      const tt = Math.max(full0, Math.min(full1, tAt(ev)));
      if (drag.mode === "a") drag.a = Math.min(tt, drag.b - MIN);
      else if (drag.mode === "b") drag.b = Math.max(tt, drag.a + MIN);
      else { const span = drag.b - drag.a; drag.a = Math.max(full0, Math.min(full1 - span, tt - drag.off)); drag.b = drag.a + span; }
      draw(drag.a, drag.b);
    });
    const end = () => {
      if (!drag) return;
      const { a, b } = drag;
      drag = null;
      this._setChartView(el.dataset.chart, a, b, full0, full1);
    };
    svg.addEventListener("pointerup", end);
    svg.addEventListener("pointercancel", () => { drag = null; });
  }

  // Sleep zijwaarts over de grafiek om in dat stuk in te zoomen; beweeg de muis voor een
  // kruisdraad-tooltip met de waarden op dat moment - letterlijke port van vcc-panel.js's
  // _wireChart(), zonder de "Rekenpad openen"-knop (die hoort bij de bewust vervallen
  // Regelpad-historie, niet bij de grafiek/geleerde data die juist behouden moeten blijven).
  _wireChartEl(el) {
    const spec = this._chartSpecs[el.dataset.chart];
    if (!spec) return;
    const CW = spec.cw || 320;
    const tip = el.querySelector(".tip");
    const svgs = [...el.querySelectorAll("svg")];
    const show = (t) => {
      const span = spec.t1 - spec.t0;
      const frac = (t - spec.t0) / span;
      const px = CL + frac * (CW - CL - CR);
      svgs.forEach((svg) => { const c = svg.querySelector(".cursor"); if (c) { c.setAttribute("x1", px); c.setAttribute("x2", px); } });
      tip.innerHTML = this._tipHtml(spec, t);
      tip.hidden = false;
      const w = el.clientWidth || CW;
      const left = (px / CW) * w;
      tip.style.left = `${Math.max(0, Math.min(w - 160, left + (left > w / 2 ? -172 : 12)))}px`;
    };
    const timeAt = (ev) => {
      const r = svgs[0].getBoundingClientRect();
      const vx = ((ev.clientX - r.left) / r.width) * CW;
      const frac = Math.min(1, Math.max(0, (vx - CL) / (CW - CL - CR)));
      return spec.t0 + frac * (spec.t1 - spec.t0);
    };
    let sel = null, dragged = false;
    const box = el.querySelector(".sel");
    svgs.forEach((svg) => {
      svg.addEventListener("pointerdown", (ev) => {
        if (ev.button !== 0) return;
        sel = { x: ev.clientX, t: timeAt(ev), id: ev.pointerId };
        dragged = false;
      });
      svg.addEventListener("pointermove", (ev) => {
        if (!sel) return;
        if (!dragged && Math.abs(ev.clientX - sel.x) < 8) return;
        if (!dragged) { dragged = true; svg.setPointerCapture(sel.id); tip.hidden = true; }
        const r = el.getBoundingClientRect();
        const a = Math.min(sel.x, ev.clientX) - r.left, b = Math.max(sel.x, ev.clientX) - r.left;
        box.hidden = false;
        box.style.left = `${Math.max(0, a)}px`;
        box.style.width = `${Math.max(0, Math.min(r.width, b) - Math.max(0, a))}px`;
      });
      svg.addEventListener("pointerup", (ev) => {
        if (!sel) return;
        const start = sel.t;
        sel = null;
        if (!dragged) return;
        box.hidden = true;
        const t = timeAt(ev);
        this._setChartView(el.dataset.chart, Math.min(start, t), Math.max(start, t), spec.full0, spec.full1);
      });
      svg.addEventListener("pointercancel", () => { sel = null; dragged = false; box.hidden = true; });
      svg.addEventListener("mousemove", (ev) => { if (!sel) show(timeAt(ev)); });
      svg.addEventListener("mouseleave", () => { tip.hidden = true; });
    });
  }

  _tipHtml(spec, at) {
    const rows = [];
    spec.panels.forEach((panel) => panel.series.forEach((ser) => {
      if (this._hiddenSeries.has(ser.key)) return;
      const v = seriesAt(ser, at);
      if (v === null || v === undefined) return;
      rows.push(`<div class="r"><i style="background:${ser.color}"></i><span>${esc(ser.label)}</span><span>${fmt(v, ser.digits ?? 1, ser.unit ?? "")}</span></div>`);
    }));
    const heat = spec.heating ? spec.heating.filter((p) => p.t <= at).slice(-1)[0] : null;
    if (heat) rows.push(`<div class="r"><span>${t("Stand kachel")}</span><span>${esc(t(MANUAL_POWER_LABEL[heat.on ? heat.fan : "off"]) ?? heat.fan ?? "–")}</span></div>`);
    return `<div class="t">${esc(new Date(at).toLocaleString(LOC, { weekday: "short", hour: "2-digit", minute: "2-digit" }))}</div>${rows.join("")}`;
  }

  // Grafieken (bijgesteld 2026-12-16, tiende ronde): weer achter een knop i.p.v. altijd
  // zichtbaar, en de apparaatgrafieken NAAST elkaar in .device-cols op brede schermen,
  // gestapeld op smalle - zelfde indeling als Optimalisatie al kreeg. Eerst, als eigen
  // kaart, een ruimte-brede grafiek (kamertemperatuur + doel): er bestaat geen eigen
  // opgeslagen tijdreeks voor "ruimte" los van een apparaat, dus deze hergebruikt de
  // kamer-/doelreeks van het eerste apparaat met historie (zelfde kamersensor/doel als de
  // andere apparaten in deze ruimte delen) - geen nieuwe berekening of databron.
  _chartsBlock(room) {
    const devices = room.devices || [];
    if (!devices.length) return `<p class="block-body sub">${t("Geen apparaten in deze ruimte.")}</p>`;
    return `<div class="block-body">
        <p class="sub">${t("De grafiek toont per apparaat de kamertemperatuur, de kachelmeting en het doel van de laatste 24 uur, met de stand als kleurstrip eronder. Sleep over de grafiek of de strook eronder om in te zoomen.")}</p>
        ${this._roomLevelChart(room, devices)}
        <div class="device-cols">${devices.map((d) => this._chartForDevice(d)).join("")}</div>
      </div>`;
  }

  _roomLevelChart(room, devices) {
    const withHistory = devices.find((d) => this._deviceHistory[d.key] && !this._deviceHistory[d.key].error);
    if (!withHistory) return "";
    const h = this._deviceHistory[withHistory.key];
    const ser = chartSeries(h.data, h);
    const id = `${room.key}-ruimte`;
    const view = this._chartView[id];
    const [t0, t1] = view ? viewBounds(view, h.t0, h.t1) : [h.t0, h.t1];
    const spec = {
      id, t0, t1, full0: h.t0, full1: h.t1, heating: ser.heating, cw: this._cw(id), historyKey: withHistory.key,
      panels: [
        { height: 170, unit: "°C", label: t("Kamertemperatuur en doel"), series: [
          { key: "room", label: t("Kamer"), color: "var(--vcc-room)", points: ser.room, width: 2, unit: " °C" },
          { key: "target", label: t("Doel"), color: "var(--vcc-target)", points: ser.target, step: true, dash: "6 4", width: 1.4, unit: " °C" },
        ] },
      ],
    };
    this._chartSpecs[id] = spec;
    return `<div class="card room-chart">
        <h3>${esc(room.name ?? room.key ?? "–")}</h3>
        ${this._zoomBar(spec)}${renderTimeChart(spec, this._hiddenSeries, renderNav(spec, ser.room))}
      </div>`;
  }

  // Interactieve zoom/pan-grafiek (afgesproken volgorde na de pariteitsinventaris, deel 1):
  // letterlijke port van vcc-panel.js's renderTimeChart/renderNav/_zoomBar/_viewBounds, met
  // dezelfde databron als de eerdere (statische) Stap G-grafiek - alleen het tekenwerk is nu
  // het volledige zoom/pan-systeem in plaats van staticChart(). De tooltip laat de "beslissing"
  // (open-record-knop) weg: die hoort bij de bewust vervallen Regelpad-historie.
  _chartForDevice(device) {
    const h = this._deviceHistory[device.key];
    if (!h) return `<div class="sensor-device"><h5>${esc(device.name ?? "–")}</h5><p class="sub">${t("Laden…")}</p></div>`;
    if (h.error) return `<div class="sensor-device"><h5>${esc(device.name ?? "–")}</h5><p class="sub">${T`Niet beschikbaar: ${esc(h.error)}`}</p></div>`;
    const ser = chartSeries(h.data, h);
    const full0 = h.t0, full1 = h.t1;
    const view = this._chartView[device.key];
    const [t0, t1] = view ? viewBounds(view, full0, full1) : [full0, full1];
    const spec = {
      id: device.key, t0, t1, full0, full1, heating: ser.heating, cw: this._cw(device.key), historyKey: device.key,
      panels: [
        { height: 170, unit: "°C", label: t("Temperatuur"), series: [
          { key: "room", label: t("Kamer"), color: "var(--vcc-room)", points: ser.room, width: 2, unit: " °C" },
          { key: "eurom", label: t("Kachelmeting"), color: "var(--vcc-eurom)", points: ser.eurom, step: true, width: 1.3, unit: " °C" },
          { key: "target", label: t("Doel"), color: "var(--vcc-target)", points: ser.target, step: true, dash: "6 4", width: 1.4, unit: " °C" },
        ] },
        { height: 32, min: 0, max: 1, label: t("Stand"), series: [], bands: stageBands(ser.heating, t1, 6, 20), bandLegend: STAGE_LEGEND },
      ],
    };
    this._chartSpecs[device.key] = spec;
    return `<div class="sensor-device"><h5>${esc(device.name ?? "–")}</h5>${this._zoomBar(spec)}${renderTimeChart(spec, this._hiddenSeries, renderNav(spec, ser.room))}
        ${this._expectedChartForDevice(device, ser, full0, full1)}</div>`;
  }

  // Verwacht-en-gedaan-grafiek (deel 2): kamer (echt) vs. de laatste voorspelling vs. "zonder
  // ingreep", plus gevraagd vermogen (uit panel/path, alleen de cijferreeks - niet de bewust
  // vervallen Regelpad-historie-weergave zelf) vs. geleverde stand (uit dezelfde heating-
  // reeks als de eerste grafiek). Letterlijke port van vcc-panel.js's _expectedChart, met een
  // eigen zoom/view (device.key + "-verwacht") zodat de twee grafieken onafhankelijk zoomen.
  _expectedChartForDevice(device, ser, full0, full1) {
    const fc = this._deviceForecasts[device.entry_id];
    const path = this._devicePath[device.entry_id];
    if (!fc) return `<p class="sub">${t("Verwachting laden…")}</p>`;
    if (fc.error) return `<p class="sub">${T`Verwachting niet beschikbaar: ${esc(fc.error)}`}</p>`;
    const id = `${device.key}-verwacht`;
    const view = this._chartView[id];
    let [t0, t1] = view ? viewBounds(view, full0, full1) : [full0, full1];
    const line = (r, key) => (r[key] || []).map(([m, v]) => [Date.parse(r.time) + m * 60000, v]).map(([t, v]) => ({ t, v }));
    const latest = fc[fc.length - 1];
    const requested = (path || []).filter((r) => r.state?.decision?.requested != null)
      .map((r) => ({ t: Date.parse(r.time), v: Number(r.state.decision.requested) }));
    const delivered = ser.heating.map((p) => ({ t: p.t, v: p.on ? (STAGE_PCT[p.fan] ?? 0) : 0 }));
    const spec = {
      id, t0, t1, full0, full1, heating: ser.heating, cw: this._cw(id),
      panels: [
        { height: 140, unit: "°C", label: t("Kamer en verwachting"), series: [
          { key: "room2", label: t("Kamer (echt)"), color: "var(--vcc-room)", points: ser.room, width: 2, unit: " °C" },
          { key: "forecast", label: t("Verwachting nu"), color: "var(--vcc-forecast)", points: latest ? line(latest, "forecast") : [], width: 1.6, unit: " °C", future: true },
          { key: "without", label: t("Zonder ingreep"), color: "var(--vcc-without)", points: latest ? line(latest, "forecast_without") : [], dash: "2 4", width: 1.4, unit: " °C", future: true },
        ] },
        { height: 70, min: 0, max: 100, unit: "%", label: t("Vermogen"), series: [
          { key: "requested", label: t("Gevraagd vermogen"), color: "var(--vcc-requested)", points: requested, step: true, dash: "5 3", width: 1.4, unit: "%", digits: 0 },
          { key: "delivered", label: t("Geleverde stand"), color: "var(--vcc-delivered)", points: delivered, step: true, width: 1.8, unit: "%", digits: 0 },
        ] },
      ],
    };
    this._chartSpecs[id] = spec;
    return `<p class="sub" style="margin-top:10px">${t("Verwacht vs. gedaan")}</p>${this._zoomBar(spec)}${renderTimeChart(spec, this._hiddenSeries, renderNav(spec, ser.room))}`;
  }

  set hass(hass) {
    const first = !this._hass;
    const lang = String(hass?.locale?.language || hass?.language || "en");
    LANG = lang.toLowerCase().startsWith("nl") ? "nl" : "en";
    LOC = lang;
    this._hass = hass;
    if (first) { this._init(); this._startLive(); }
  }

  set narrow(v) { this.toggleAttribute("narrow", !!v); }
  set panel(p) { this._panel = p; }

  _savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({
        view: this._view === "house" ? "house" : "rooms",
        room: this._selected,
        roomBlocks: [...this._openBlocks],
        houseBlocks: [...this._openHouseBlocks],
      }));
    } catch (e) { /* geen opslag beschikbaar: dan gewoon niet onthouden */ }
    this._syncAddress();
  }

  // V30: het adres van de pagina in de hash. Elke wissel van pagina of blok krijgt een stap in de
  // geschiedenis (de terugknop werkt), en F5 of een herstart zet je op dezelfde plek terug.
  _syncAddress() {
    const hash = encodeAddress({
      view: this._view === "house" ? "house" : "rooms",
      room: this._selected,
      roomBlocks: [...this._openBlocks],
      houseBlocks: [...this._openHouseBlocks],
    });
    if (location.hash === hash || (!hash && !location.hash)) { this._lastHash = location.hash || ""; return; }
    try {
      if (location.hash) history.pushState(null, "", hash || location.pathname + location.search);
      else history.replaceState(null, "", hash || location.pathname + location.search);
    } catch (e) { /* geen geschiedenis beschikbaar: dan alleen de weergave */ }
    this._lastHash = hash;
  }

  // Een adres uit de hash toepassen (terugknop, of de vraag bij wegnavigeren met opslaan).
  _applyAddress(a) {
    if (a.view) this._view = a.view;
    if (a.room) this._selected = a.room;
    if (a.roomBlocks) this._openBlocks = new Set(a.roomBlocks);
    if (a.houseBlocks) this._openHouseBlocks = new Set(a.houseBlocks.map((k) => (k === "ketel" || k === "sat" ? "cv" : k)));
  }

  // V29: een instelling is gewijzigd maar nog niet opgeslagen. De weergave toont de nieuwe waarde;
  // na elke render komt die terug (_markDirty), zodat een andere render de wijziging niet wegveegt.
  _stage(el, attr, value, apply) {
    this._pending.set(`${attr}=${value}`, { attr, value, raw: el.value, apply });
    this._markDirty();
  }

  _markDirty() {
    for (const [sig, p] of this._pending) {
      const el = [...this.shadowRoot.querySelectorAll(`[${p.attr}]`)].find((x) => x.getAttribute(p.attr) === p.value);
      if (!el) continue;
      if ("value" in el) el.value = p.raw;
      const card = el.closest(".card") || el.parentElement;
      if (!card) continue;
      card.classList.add("unsaved");
      if (![...card.querySelectorAll(".save-bar")].some((b) => b.dataset.saveSig === sig)) {
        card.insertAdjacentHTML("beforeend", `<div class="save-bar" data-save-sig="${esc(sig)}"><span>${t("Niet opgeslagen")}</span>
          <button type="button" class="btn-pill primary" data-save-one="${esc(sig)}">${t("Opslaan")}</button>
          <button type="button" class="btn-pill" data-discard-one="${esc(sig)}">${t("Negeren")}</button></div>`);
      }
    }
  }

  async _saveOne(sig) {
    const p = this._pending.get(sig);
    if (!p) return;
    this._pending.delete(sig);
    await p.apply();
    this._render();
  }

  async _saveAllPending() {
    const all = [...this._pending.values()];
    this._pending.clear();
    for (const p of all) await p.apply();
  }

  // V29: de vraag bij het wegnavigeren. resume() gaat verder met wat de gebruiker wilde.
  _askLeave(resume) {
    this._leaveAsk = { resume };
    this._render();
  }

  async _handleLeave(choice) {
    const ask = this._leaveAsk;
    if (!ask) return;
    if (choice === "cancel") { this._leaveAsk = null; this._render(); return; }
    if (choice === "save") await this._saveAllPending();
    else this._pending.clear();
    this._leaveAsk = null;
    this._render();
    ask.resume();
  }

  _leaveHtml() {
    return `<div class="leave-ask" role="dialog" aria-modal="true"><div class="leave-box">
      <b>${t("Niet opgeslagen wijzigingen")}</b>
      <p class="sub">${t("Wat wil je met de wijzigingen doen voordat je weggaat?")}</p>
      <div class="wiz-buttons">
        <button type="button" class="btn-pill primary" data-leave="save">${t("Opslaan")}</button>
        <button type="button" class="btn-pill" data-leave="discard">${t("Negeren")}</button>
        <button type="button" class="btn-pill" data-leave="cancel">${t("Annuleren")}</button>
      </div></div></div>`;
  }

  // De ruimtes via een abonnement (panel/rooms/subscribe): de backend meldt elke wijziging van een
  // apparaat, de ruimte-indeling of een ruimtenaam. Geen periodieke opvraging meer.
  _subscribeRooms() {
    if (this._roomsSub !== undefined) return;
    this._roomsSub = null; // aanvraag loopt
    this._hass.connection.subscribeMessage(
      (res) => this._onPushedRooms(res),
      { type: `${DOMAIN}/panel/rooms/subscribe` },
    ).then((unsub) => {
      if (this._roomsSub === undefined) { unsub(); return; } // ondertussen niet meer nodig
      this._roomsSub = unsub;
    }).catch(() => { this._roomsSub = undefined; });
  }

  _onPushedRooms(res) {
    if (!res) return;
    const sig = JSON.stringify(res);
    if (sig === this._roomsSig) return;
    this._roomsSig = sig;
    this._rooms = res.rooms || [];
    this._backendVersion = res.version || null;
    const active = this.shadowRoot?.activeElement;
    if (this._wizard || (active && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName))) { this._stalePush = true; return; }
    this._render();
  }

  // Stap 5: de zware data van de gekozen ruimte via de abonnementen (panel/path/subscribe en
  // panel/forecasts/subscribe). Het abonnement stuurt alleen nieuwe records; de eerste lijst haalt het
  // paneel één keer op. Alleen zolang het regelpad of de grafieken openstaan.
  _syncHeavySubs() {
    this._pathSubs = this._pathSubs || {};
    this._fcSubs = this._fcSubs || {};
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const ids = [...new Set((room?.devices || []).map((d) => d.entry_id).filter(Boolean))];
    const hist = [...this._openBlocks].some((k) => this._HISTORY_BLOCKS.has(k));
    const reg = this._openBlocks.has("regelpad") && ids.length >= 2;
    this._subscribeSet(this._pathSubs, new Set(hist || reg ? ids : []),
      `${DOMAIN}/panel/path/subscribe`, (id, rec) => this._onPushedPath(id, rec));
    this._subscribeSet(this._fcSubs, new Set(hist ? ids : []),
      `${DOMAIN}/panel/forecasts/subscribe`, (id, rec) => this._onPushedForecast(id, rec));
  }

  _subscribeSet(store, wanted, type, onRecord) {
    for (const id of Object.keys(store)) {
      if (wanted.has(id)) continue;
      const unsub = store[id];
      delete store[id];
      if (typeof unsub === "function") unsub();
    }
    for (const id of wanted) {
      if (store[id] !== undefined) continue;
      store[id] = null; // aanvraag loopt
      this._hass.connection.subscribeMessage((rec) => onRecord(id, rec), { type, entry_id: id })
        .then((unsub) => { if (store[id] === undefined) { unsub(); return; } store[id] = unsub; })
        .catch(() => { delete store[id]; });
    }
  }

  // Een nieuw regelpad-record van een apparaat: in de apparaatlijst (grafiek) en in de rollup van elke
  // ruimte die het apparaat bevat. Dubbelen (al in de eerste lijst) worden overgeslagen op het tijdstip.
  _onPushedPath(entryId, rec) {
    if (!rec) return;
    let changed = false;
    const list = this._devicePath[entryId];
    if (Array.isArray(list) && !list.some((x) => x.time === rec.time)) {
      this._devicePath[entryId] = [...list, rec].slice(-1000);
      changed = true;
    }
    for (const room of this._rooms || []) {
      const dev = (room.devices || []).find((d) => d.entry_id === entryId);
      const roll = this._roomPath[room.key];
      if (!dev || !Array.isArray(roll) || roll.some((x) => x.time === rec.time && x._heater === (dev.name || entryId))) continue;
      this._roomPath[room.key] = [{ ...rec, _heater: dev.name || entryId }, ...roll]
        .sort((a, b) => new Date(b.time) - new Date(a.time)).slice(0, 20);
      changed = true;
    }
    if (changed) this._renderPushed();
  }

  _onPushedForecast(entryId, rec) {
    const list = this._deviceForecasts[entryId];
    if (!rec || !Array.isArray(list) || list.some((x) => x.time === rec.time)) return;
    this._deviceForecasts[entryId] = [...list, rec];
    this._renderPushed();
  }

  // Tekenen na een push, met dezelfde bescherming als de live-ronde: niet tijdens de wizard of een
  // actief invoerveld; dan wordt het bij de volgende ronde getekend.
  _renderPushed() {
    const active = this.shadowRoot?.activeElement;
    if (this._wizard || (active && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName))) { this._stalePush = true; return; }
    this._render();
  }

  // Het huisoverzicht via een abonnement (panel/house/subscribe): de backend stuurt het meteen, en daarna
  // bij elke wijziging van de huis-sensoren of de instellingen. Geen periodieke opvraging meer.
  _subscribeHouse() {
    if (this._houseSub !== undefined) return;
    this._houseSub = null; // aanvraag loopt
    this._hass.connection.subscribeMessage(
      (house) => this._onPushedHouse(house),
      { type: `${DOMAIN}/panel/house/subscribe` },
    ).then((unsub) => {
      if (this._houseSub === undefined) { unsub(); return; } // ondertussen niet meer nodig
      this._houseSub = unsub;
    }).catch(() => { this._houseSub = undefined; });
  }

  _onPushedHouse(house) {
    const before = JSON.stringify(this._house ?? null);
    this._house = house;
    if (JSON.stringify(house) === before) return;
    const active = this.shadowRoot?.activeElement;
    if (this._wizard || (active && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName))) { this._stalePush = true; return; }
    this._render();
  }

  // Stand van de apparaten van de gekozen ruimte via een abonnement (panel/subscribe, zoals
  // vcc-panel.js). De backend stuurt de stand meteen en daarna bij elke wijziging, dus geen polling.
  _syncStateSubs() {
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const wanted = new Set((room?.devices || []).map((d) => d.entry_id).filter(Boolean));
    this._stateSubs = this._stateSubs || {};
    for (const id of Object.keys(this._stateSubs)) if (!wanted.has(id)) this._dropStateSub(id);
    for (const id of wanted) {
      if (this._stateSubs[id] !== undefined) continue;
      this._stateSubs[id] = null; // aanvraag loopt
      this._hass.connection.subscribeMessage(
        (state) => this._onPushedState(id, state),
        { type: `${DOMAIN}/panel/subscribe`, entry_id: id },
      ).then((unsub) => {
        if (this._stateSubs[id] === undefined) { unsub(); return; } // ondertussen niet meer nodig
        this._stateSubs[id] = unsub;
      }).catch(() => { delete this._stateSubs[id]; });
    }
  }

  _dropStateSub(id) {
    const unsub = this._stateSubs[id];
    delete this._stateSubs[id];
    if (typeof unsub === "function") unsub();
  }

  // Een gepushte stand: alleen tekenen als hij echt veranderd is. Tijdens de wizard of een actief
  // invoerveld wordt de tekening uitgesteld tot de volgende live-ronde.
  _onPushedState(entryId, state) {
    if (!this._stateSubs || this._stateSubs[entryId] === undefined) return;
    const before = stateSig(this._deviceStates[entryId]);
    this._deviceStates[entryId] = state;
    if (stateSig(state) === before) return;
    const active = this.shadowRoot?.activeElement;
    if (this._wizard || (active && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName))) { this._stalePush = true; return; }
    this._render();
  }

  // Alle data die de open panelen nodig hebben, voor het eerst of opnieuw. Bij openen (init) en bij de
  // live-verversing, zodat beide dezelfde regels volgen.
  _loadOpenData() {
    this._syncHeavySubs();
    this._ensureDeviceStates(); // detailkaart, altijd zichtbaar - zie de ruimte-klik
    if (this._openBlocks.has("regelpad")) this._ensureRoomPath();
    if ([...this._openBlocks].some((k) => this._HISTORY_BLOCKS.has(k))) { this._ensureDeviceHistories(); this._ensureDeviceForecasts(); }
    if ([...this._openBlocks].some((k) => this._SETTINGS_BLOCKS.has(k))) this._ensureDeviceSettings();
    for (const key of this._openHouseBlocks) this._houseBlockOpened(key);
    this._ensureGasToday();
  }

  // Live verversen (2026-12-24, de eigenaar: de stand moet zichtbaar zijn zonder herladen): elke
  // 15 s de ruimtes en het huis opnieuw ophalen en tekenen. Overgeslagen als er een invoerveld actief
  // is of de wizard openstaat, zodat ingetypte waarden niet verdwijnen.
  _startLive() {
    this._subscribeHouse();
    this._subscribeRooms();
    if (this._liveTimer) return;
    this._liveTimer = setInterval(() => this._liveTick(), 15000);
  }

  async _liveTick() {
    if (!this.isConnected || document.hidden || !this._hass || !this._rooms || this._wizard || this._liveBusy) return;
    const active = this.shadowRoot?.activeElement;
    if (active && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName)) return;
    this._liveBusy = true;
    try {
      const now = Date.now();
      let heavy = false;
      if (!this._slowAt || now - this._slowAt > 5 * 60 * 1000) {
        this._slowAt = now;
        heavy = true;
        this._deviceHistory = {}; this._houseHistory = null; // regelpad en voorspellingen komen via push
        this._deviceSettings = {};
        // Zekerheid: één opvraging van de ruimtes, voor een wijziging die geen melding gaf.
        this._onPushedRooms(await this._hass.callWS({ type: `${DOMAIN}/panel/rooms` }));
      }
      this._loadOpenData();
      if (heavy || this._stalePush) { this._stalePush = false; this._render(); }
    } catch (_err) {
      // Bij een fout probeert de volgende ronde het opnieuw; het scherm blijft zoals het was.
    } finally {
      this._liveBusy = false;
    }
  }

  disconnectedCallback() {
    if (this._liveTimer) { clearInterval(this._liveTimer); this._liveTimer = null; }
    for (const id of Object.keys(this._stateSubs || {})) this._dropStateSub(id);
    if (typeof this._houseSub === "function") this._houseSub();
    this._houseSub = undefined;
    if (typeof this._roomsSub === "function") this._roomsSub();
    this._roomsSub = undefined;
    for (const store of [this._pathSubs, this._fcSubs]) {
      for (const id of Object.keys(store || {})) if (typeof store[id] === "function") store[id]();
      if (store) for (const id of Object.keys(store)) delete store[id];
    }
  }

  async _init() {
    this._render();
    try {
      const [rooms, house, floors, areas] = await Promise.all([
        this._hass.callWS({ type: `${DOMAIN}/panel/rooms` }),
        this._hass.callWS({ type: `${DOMAIN}/panel/house` }),
        this._hass.callWS({ type: "config/floor_registry/list" }),
        this._hass.callWS({ type: "config/area_registry/list" }),
      ]);
      this._rooms = rooms.rooms || [];
      this._backendVersion = rooms.version || null;
      this._house = house;
      this._floors = floors || [];
      this._areas = areas || [];
      const remembered = this._rooms.find((r) => r.key === this._prefRoom);
      this._selected = remembered?.key ?? this._rooms[0]?.key ?? null;
      // Bestaat de onthouden ruimte niet meer, dan Huis i.p.v. een willekeurige ruimte.
      if (this._view === "rooms" && !remembered) this._view = "house";
      this._fetchedAt = new Date();
      this._loadOpenData();
    } catch (err) {
      this._error = err?.message || String(err);
    }
    this._render();
  }

  // Alleen de temperatuurwaarde, voor in de kop van het huis-overzicht (geen entiteitsnaam
  // erbij, dat past niet in een korte kopregel). Dezelfde bron als _outdoorLine().
  _outdoorShort() {
    const entity = this._house?.outdoor_weather || this._house?.outdoor_sensor || null;
    if (!entity) return "–";
    const st = this._hass?.states?.[entity];
    if (!st) return "–";
    const temp = this._house?.outdoor_weather ? st.attributes?.temperature : st.state;
    return temp === undefined || temp === null || temp === "" || Number.isNaN(Number(temp)) ? "–" : fmt(temp, 1, "°");
  }

  // De huis-buitentemperatuur: een weather-entiteit geeft z'n huidige temperatuur via
  // hass.states, een sensor geeft direct zijn waarde. Alleen tonen wat er echt is.
  _outdoorLine() {
    const entity = this._house?.outdoor_weather || this._house?.outdoor_sensor || null;
    if (!entity) return t("(geen huisinstelling)");
    const st = this._hass?.states?.[entity];
    if (!st) return esc(entity);
    const temp = this._house?.outdoor_weather ? st.attributes?.temperature : st.state;
    return temp === undefined || temp === null || temp === "" || Number.isNaN(Number(temp))
      ? esc(entity)
      : `${fmt(temp, 1, "°")} (${esc(entity)})`;
  }

  // Groepeert panel/rooms per verdieping via de area- en floor-registry. Een rij zonder
  // bijpassende Area (geen match, geen floor_id, of een standalone apparaat op entry_id)
  // valt onder "Geen verdieping".
  _grouped() {
    const areaById = new Map((this._areas || []).map((a) => [a.area_id, a]));
    const floorById = new Map((this._floors || []).map((f) => [f.floor_id, f]));
    const groups = new Map();
    const noFloor = Symbol("no-floor");
    for (const r of this._rooms || []) {
      const area = areaById.get(r.key);
      const floor = area?.floor_id ? floorById.get(area.floor_id) : null;
      const groupKey = floor ? floor.floor_id : noFloor;
      if (!groups.has(groupKey)) {
        groups.set(groupKey, { name: floor ? floor.name : "Geen verdieping", level: floor?.level ?? null, rooms: [] });
      }
      groups.get(groupKey).rooms.push(r);
    }
    const withFloor = [...groups.entries()].filter(([k]) => k !== noFloor).map(([, g]) => g);
    const without = groups.get(noFloor);
    withFloor.sort((a, b) => (a.level ?? 0) - (b.level ?? 0) || a.name.localeCompare(b.name));
    return without ? [...withFloor, without] : withFloor;
  }

  _houseIcon(x, y, color) {
    return `<path transform="translate(${x},${y})" d="M2 9.5 10 3l8 6.5M4 8.5v8h12v-8" fill="none"
              stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  // Blijft altijd binnen rood (vaste hue) -- alleen verzadiging/helderheid verschuiven: feller
  // en lichter rood vlak bij de ketel (veel vraag nog te verdelen), donkerder en gedoofder
  // verderop (vraag al onderweg afgenomen). Nooit oranje, geel, groen of blauw.
  // TIJDELIJKE AANNAME, zie _houseNetwork: vervangen door een echte OpenTherm-aanvoer-
  // meting op precies deze plek zodra die bestaat (fase 6).
  _flowColor(fraction) {
    const f = Math.max(0, Math.min(1, fraction));
    const lightness = 52 - f * 20;
    const saturation = 85 - f * 30;
    return `hsl(4, ${saturation}%, ${lightness}%)`;
  }

  // V39 (bouwplan, besloten 23-12 door de eigenaar): de radiator met een kraan erover, en de
  // radiator toont met een warmtebeeld hoeveel warmte hij vraagt: grijs bij geen vraag, rood bij
  // 100 %. Dezelfde tekening voor de CV-ruimtekaarten en de boost-kaart. Een radiator zonder
  // kraan (later, bouwplan V37) hergebruikt dit icoon met valve = false: dan geen kop en geen steel.
  // Kleuren komen uit vcc-colors.js (heatColor voor het warmtebeeld). De temperatuur op de kop
  // is het doel; on maakt de kop iets warmer van toon als er warmte gevraagd wordt.
  _radiatorIcon(x, topY, w, h, demand, target, on, valve = true) {
    // Geometrie: de kop (kr) en de steel bovenaan nemen samen 2kr + 8 px; de radiator krijgt de
    // rest. Met een grotere kop bleef de radiator maar een streepje van 2 px (bevinding V39).
    const kr = Math.min(11, w * 0.2);
    const kcy = topY + kr + 2;
    const top = topY + 2 * kr + 8;
    const rx = x + 4, rw = w - 8, fullH = Math.max(0, topY + h - 4 - top);
    const kcx = rx + rw / 2;
    const frac = Math.max(0, Math.min(100, Number(demand) || 0));
    const heat = heatColor(frac);
    // Het lijf iets doorschijnend, de vinnen vol: zo blijven de vinnen zichtbaar in elke kleur.
    const fins = [0, 1, 2, 3, 4].map((j) =>
      `<rect x="${rx + 4 + (j * (rw - 8)) / 5}" y="${top}" width="${(rw - 8) / 5 - 3}" height="${fullH}" rx="2"
         fill="${heat}"/>`).join("");
    const kop = valve ? `
      <rect x="${kcx - 3}" y="${kcy + kr - 2}" width="6" height="${Math.max(0, top - (kcy + kr) + 2)}" fill="${colorVar("valveRim")}"/>
      <circle cx="${kcx}" cy="${kcy}" r="${kr}" fill="${colorVar("valve")}" stroke="${colorVar("valveRim")}" stroke-width="2"/>
      <circle cx="${kcx}" cy="${kcy}" r="${kr - 4}" fill="${on ? colorVar("valveOn") : colorVar("valveOff")}"/>
      <text x="${kcx}" y="${kcy + kr * 0.35}" text-anchor="middle" font-size="${Math.min(11, kr * 0.75)}" font-weight="600"
            fill="${colorVar("valveText")}">${target == null ? "–" : Math.round(target)}°</text>` : "";
    return `
      <rect x="${rx}" y="${top}" width="${rw}" height="${fullH}" rx="4" fill="${heat}" fill-opacity=".55"/>${fins}${kop}`;
  }

  // Een selector die hetzelfde bedieningselement na opnieuw tekenen terugvindt: de tag plus
  // het eerste data-attribuut (data-room, data-view, data-block-toggle, data-setting …).
  // Invoervelden waarin getypt wordt laten we met rust: daar is de cursorpositie belangrijker.
  _focusSelector(el) {
    if (!el || el === this.shadowRoot || el.matches?.("input[type=text], input[type=number], textarea")) return null;
    const attr = [...(el.attributes || [])].find((a) => a.name.startsWith("data-"));
    if (!attr) return null;
    return `${el.tagName.toLowerCase()}[${attr.name}="${CSS.escape(attr.value)}"]`;
  }

  // Stap 6d: ringen rond de temperatuur. Welke bronnen een ruimte heeft (CV: kraan of
  // CV-thermostaat; elektrisch: kachel met standen) bepaalt de ringen, buitenste eerst; of
  // die bron nu verwarmt, bepaalt of de ring vol of getint staat.
  _roomRings(r) {
    const devs = r.devices || [];
    const rings = [];
    // V27: each ring's dot shows its own devices' target - a device set by hand on the
    // device itself first - so the CV and electric dots stand apart when they differ.
    const own = (kinds) => {
      const mine = devs.filter((d) => kinds.includes(d.backend_kind) && d.target != null);
      return (mine.find((d) => d.deviating) ?? mine[0])?.target;
    };
    if (devs.some((d) => d.backend_kind === "setpoint" || d.backend_kind === "cv_zone")) rings.push({ color: "supply", on: this._roomCvOn(r), target: own(["setpoint", "cv_zone"]) });
    if (devs.some((d) => d.backend_kind === "stage")) rings.push({ color: "power", on: this._roomElecOn(r), target: own(["stage"]) });
    return rings;
  }

  _roomStatusDot(r) {
    const status = roomStatus(r.current_temperature, r.target_temperature, (r.devices || []).some((d) => d.available === false));
    const label = t({ onTarget: "op doel", tooCold: "te koud", fault: "apparaat onbereikbaar", noReading: "geen meting" }[status]);
    return `<span class="status-dot" style="background:${colorVar(status)}" title="${esc(label)}"></span>`;
  }

  // Stap 6c, toegankelijkheid: wat een schermlezer bij een ruimtekaart voorleest - naam,
  // temperatuur, doel en wat er gebeurt - in plaats van alleen losse getallen.
  _roomSpoken(r) {
    const doing = this._roomCvOn(r) && this._roomElecOn(r) ? t("verwarmt met CV en elektrisch")
      : this._roomCvOn(r) ? t("CV verwarmt") : this._roomElecOn(r) ? t("Elektrische kachel verwarmt") : t("verwarmt niet");
    return T`${r.name ?? r.key ?? "–"}: ${fmt(r.current_temperature, 1, " °C")}, doel ${fmt(r.target_temperature, 1, " °C")}, ${doing}`;
  }

  // Namen van backend_kind, voor het basisinfo-blok en de apparaatkaarten.
  _deviceKindLabel(kind) {
    return t({ stage: "Kachel (standen)", setpoint: "CV-thermostaat", cv_zone: "Radiatorkraan" }[kind] ?? kind ?? "–");
  }

  // House-prioriteit heeft maar één bewerkplek (de Huis-tab, zie _houseSettingsPage) - op
  // uitdrukkelijke instructie van de eigenaar (2026-12-16): één instelling bewerk je op één
  // plek, nooit op twee (dat overschreef elkaar stilletjes). Hier dus alleen de waarde + een
  // verwijzing, geen tweede invoerveld.
  _housePriorityField(room) {
    if (room.house_priority_entry_id == null) return "–";
    return `${fmt(room.house_priority, 0)} <span class="sub" style="display:inline">(${t("ingesteld op de Huis-tab")})</span>`;
  }

  // De ruimte-brede regelaar (het gedeelde doel, fase 2 - niet een losse regelaar per
  // apparaat): dezelfde ±0.5-stepper als vcc-panel.js's ".ctl .tgt" (_controlPanel daar),
  // hier op room.climate_entity_id i.p.v. een los apparaat. Zet het doel via
  // climate.set_temperature, dat Room.broadcast_target binnen de ruimte verder verspreidt.
  _roomTargetStepper(room) {
    if (room.climate_entity_id == null) return fmt(room.target_temperature, 0, "°");
    const admin = this._hass?.user?.is_admin;
    const dis = admin ? "" : "disabled";
    return `<span class="tgt-stepper">
        <button type="button" class="chip" data-room-target="-0.5" ${dis}>－</button>
        <b>${fmt(room.target_temperature, 1, "°")}</b>
        <button type="button" class="chip" data-room-target="0.5" ${dis}>＋</button>
      </span>`;
  }

  // Fase 4: één kaart per apparaat, met tekenlogica die bewust hetzelfde beeld gebruikt
  // als vcc-panel.js (golfjes + stand-stippen voor stage, ronde wijzerplaat voor setpoint/
  // cv_zone -- zie _heaterIcon/_stageDots/_valveIcon daar) i.p.v. een nieuwe visuele taal
  // te verzinnen voor iets dat al bestaat. Gedeelde velden (doel, kamersensor, buitentemp)
  // staan al in _baseInfoBlock en worden hier niet herhaald.
  _deviceCards(room) {
    const devices = room.devices || [];
    if (!devices.length) return "";
    // Eigen kader "Apparaten" binnen het totaalkader (2026-12-16, elfde ronde) - elk
    // apparaat behoudt zijn eigen kaartje daarbinnen (kader-in-kader).
    return `<div class="card device-cards-frame">
        <h3>${t("Apparaten")}</h3>
        <div class="device-cards">${devices.map((d) => this._deviceCard(d, room)).join("")}${noValveRadiators(room).map((n) => this._noValveRadiatorCard(n, room)).join("")}</div>
      </div>`;
  }

  // Een radiator zonder kraan (V37, 24-12, eigenaar: "in de ruimte moet ook de radiator zonder
  // kraan komen"): dezelfde kaart en hetzelfde radiator-icoon als een kraan-kaart, maar zonder
  // kop en zonder de regelinfo (vraag-balk, boost, Levert): er valt niets te regelen.
  _noValveRadiatorCard(name, room) {
    return `<div class="device-card device-card-noval" data-no-valve-card="${esc(name)}">
        <div class="device-name" title="${esc(name)}">${esc(name)}</div>
        <div class="device-kind">${esc(t("Radiator zonder kraan"))}</div>
        <div class="device-visual"><div class="device-visual-top">${this._radiatorCardIcon(room, false, false, this._noValveFraction(room))}</div>
          <p class="sub device-note">${esc(t("Geen kraan: VCC stuurt hem niet aan."))}</p></div>
      </div>`;
  }

  // Compacte, vierkante kaart (±4 per rij -- bijgesteld 2026-12-15 op verzoek van de
  // eigenaar: de eerdere kaarten waren vollebreedte en te groot). Prioriteit en Levert%
  // staan altijd zichtbaar onderaan, niet weggestopt achter nog een knop.
  // Meer dan één regelaar (entry) in de ruimte? Dan pas betekent Room-prioriteit iets. Twee
  // kranen van één CV-zone zijn samen één regelaar.
  _roomHasSiblings(room) {
    return new Set((room?.devices || []).map((d) => d.entry_id).filter(Boolean)).size > 1;
  }

  _deviceCard(d, room) {
    const priority = d.room_priority == null ? "–" : fmt(d.room_priority, 0);
    const output = d.output_percent == null ? "–" : fmt(d.output_percent, 0, "%");
    const visual = d.backend_kind === "setpoint" || d.backend_kind === "cv_zone" ? this._boostCardVisual(d, room) : this._stageCardVisual(d, room);
    // Een apparaatkaart opent nu ook zijn eigen thermostaat (2026-12-16, tiende ronde: "de
    // thermostaten om de ruimte zelf" misten dit nog, alleen de grote dial deed het al) -
    // zelfde hass-more-info-event, rechtstreeks op deze ene climate-entiteit.
    const clickable = d.climate_entity_id ? ` data-thermostat-pick="${esc(d.climate_entity_id)}" title="${esc(t("Open de thermostaat"))}"` : "";
    return `<div class="device-card"${clickable}>
        <div class="device-name" title="${esc(d.name ?? "–")}">${esc(d.name ?? "–")}</div>
        <div class="device-kind">${esc(this._deviceKindLabel(d.backend_kind))}</div>
        ${visual}
        ${this._deviationNote(d, room)}
        <dl class="device-meta">
          <dt>${t("Levert")}</dt><dd>${output}</dd>
          ${this._roomHasSiblings(room) ? `<dt>${t("Prioriteit")}</dt><dd>${priority}</dd>` : ""}
        </dl>
      </div>`;
  }

  // V27: met de hand op het apparaat zelf gezet geldt alleen voor dit apparaat. De kaart zegt
  // het, met een knop terug naar het ruimtedoel (zelfde VCC-entiteit als SHC gebruikt: een
  // doel daarop is weer het ruimtedoel, Controller.set_climate_request).
  _deviationNote(d, room) {
    if (!d.deviating || d.target == null) return "";
    const back = this._hass?.user?.is_admin && d.climate_entity_id && room?.target_temperature != null
      ? `<button type="button" class="chip" data-back-to-room="${esc(d.climate_entity_id)}">${t("Terug naar de ruimte")}</button>` : "";
    return `<p class="sub device-note deviation-note">${T`Met de hand op het apparaat gezet: doel ${fmt(d.target, 1, "°")}, de ruimte ${fmt(room?.target_temperature, 1, "°")}. De andere apparaten regelen bij; een nieuw ruimtedoel zet dit terug.`}</p>${back}`;
  }

  // Stage-apparaat (Eurom-achtig): golfjes-icoon + stand-stippen, zelfde beeldtaal als
  // vcc-panel.js's _heaterIcon/_stageDots. Bijgesteld 2026-12-15: de eerdere drie
  // vermogensbalken (Low/Medium/High) zeiden de eigenaar niets ("doe een check op
  // zinvolle info") -- vervangen door wat het bestaande paneel wél als zinvolle info
  // toont voor een kachel: de stand in tekst, en één zin die 'm koppelt aan de
  // werkelijke vraag van de ruimte (room.demand_percent, al beschikbaar, niets nieuws
  // berekend) -- zelfde soort uitleg als vcc-panel.js's _heaterSum/calcSum.
  _stageCardVisual(d, room) {
    const STAGE_LABEL = { off: t("Uit"), low: "Low", medium: "Medium", high: "High" };
    const st = d.actual_power || "off";
    const waveN = { off: 0, low: 1, medium: 2, high: 3 };
    // Amber (--vcc-eurom), niet rood: rood is voor CV (kranen/vlam), elektrisch
    // (Eurom/stage) krijgt overal dezelfde amberkleur (2026-12-16, kleurcorrectie).
    const waves = Array.from({ length: (waveN[st] ?? 0) * 2 }, (_, j) => `
      <path d="M${10 + (j % 2) * 16} 18 q 4 -6 0 -12 q -4 -6 0 -12" fill="none" stroke="var(--vcc-eurom)" stroke-width="2" stroke-linecap="round"/>`).join("");
    const dots = ["low", "medium", "high"].map((s, k) => `<circle cx="${14 + k * 10}" cy="40" r="3" fill="${(waveN[st] ?? 0) > k ? "var(--vcc-eurom)" : "var(--divider-color, #999)"}"/>`).join("");
    const icon = `<svg width="48" height="48" viewBox="0 0 48 48">
        <rect x="2" y="2" width="44" height="44" rx="7" fill="#3b4048"/>${waves}${dots}
      </svg>`;
    const demand = room?.demand_percent;
    const note = st === "off"
      ? (demand != null && demand > 0 ? T`Staat uit, vraag is ${fmt(demand, 0, "%")}.` : t("Geen vraag, staat uit."))
      : (demand == null ? T`Stand ${esc(STAGE_LABEL[st] ?? st)}.` : T`Stand ${esc(STAGE_LABEL[st] ?? st)} bij ${fmt(demand, 0, "%")} vraag.`);
    // Stap 6b: waarom de vermogensgrens deze kachel lager houdt dan hij wil.
    const limit = d.power_limit ? `<p class="sub device-note limit-note">${esc(powerLimitText(d.power_limit, STAGE_LABEL))}</p>` : "";
    return `<div class="device-visual"><div class="device-visual-top">${icon}<div class="stage-label">${esc(STAGE_LABEL[st] ?? st)}</div></div><p class="sub device-note">${note}</p>${limit}</div>`;
  }

  // Kaart van een ruimte in het CV-overzicht (V37, 24-12, eigenaar: "per ruimte kraan 1, kraan 2,
  // geen kraan"): één radiator per kraan en per radiator zonder kraan, twee naast elkaar op het
  // gewone formaat; de derde gaat op een tweede rij binnen dezelfde kaart. De radiatoren zonder kraan krijgen de vraagkleur
  // van de ruimte, en hun formaat is dat van de kraan-radiatoren.
  _roomRadiators(room, x, cardY, demand, on, cardW) {
    const valves = Math.max(1, (room?.devices || []).filter((d) => d.backend_kind === "cv_zone" || d.backend_kind === "setpoint").length);
    const names = noValveRadiators(room);
    const n = valves + names.length;
    const w = 56, h = 58, perRow = 2, gap = 6, rowH = 64;
    const slots = Array.from({ length: n }, (_, i) => {
      const row = Math.floor(i / perRow);
      const inRow = Math.min(perRow, n - row * perRow);
      const col = i - row * perRow;
      const step = inRow === 1 ? 0 : Math.min(w + gap, (cardW - 12 - w) / (inRow - 1));
      const left = x + (cardW - (w + step * (inRow - 1))) / 2;
      return { x: left + col * step, y: cardY + 38 + row * rowH, w, h };
    });
    let out = "";
    for (let i = 0; i < valves; i += 1) {
      const s = slots[i];
      out += this._radiatorIcon(s.x, s.y, s.w, s.h, demand, room.target_temperature, on);
    }
    if (names.length) {
      const grey = names.map((_, j) => {
        const s = slots[valves + j];
        return this._radiatorIcon(s.x, s.y, s.w, s.h, this._noValveFraction(room), null, false, false);
      }).join("");
      out += `<g data-no-valve-radiators="${names.length}"><title>${esc(names.join(", "))}</title>${grey}</g>`;
    }
    return out;
  }

  // Setpoint/cv_zone-apparaat (CV-thermostaat/kraan): radiator-icoon zoals de kraankaarten
  // in het Huis-netwerk al hadden (_radiatorIcon, zelfde tekenfunctie hergebruikt i.p.v. een
  // tweede visuele taal te verzinnen), plus een boost-schaal: hoeveel van de toegestane marge
  // boven het doel (anticipation_max) nu wordt gebruikt (zie Controller.output_percent).
  // Vraagbalk toegevoegd (2026-12-16, elfde ronde: de kraankaart miste het "warmtevraag"-
  // concept dat de Eurom-kaart al had) - zelfde opzet, vraag% + balk, CV-rood i.p.v. amber,
  // uit room.demand_percent (al bestaand veld, niets nieuws). Het icoon zelf vulde toen nog
  // niet mee met de vraag (bleef een vlak aan/uit-rondje) - bijgesteld (2026-12-16, twaalfde
  // ronde, op verzoek van de eigenaar: "eurom geeft aan hoeveel heat vraag, dat mis ik bij de
  // kraan"): hetzelfde vul-naar-vraagpercentage-concept dat _euromIcon al had, hier via
  // _radiatorIcon (dezelfde functie die de Huis-netwerk-kraankaarten al gebruiken). Blijft
  // naast de bestaande boost-marge-regel staan (ander cijfer, geen dubbeling).
  // Verwarming aan (V37, 24-12, eigenaar: "puur ter indicatie verwarming aan"): de CV-ketel aan als
  // die er is (ook met OpenTherm, boilerSummary); anders vraagt een ruimte warmte.
  _heatingOn() {
    const b = boilerSummary(this._house, this._hass?.states, this._rooms);
    if (b?.present && b.on != null) return !!b.on;
    return (this._rooms || []).some((r) => Number(r.demand_percent) > 0);
  }

  // De kleur van een radiator zonder kraan: vol warm als de verwarming aan staat, grijs als uit.
  _noValveFraction() {
    return this._heatingOn() ? 100 : 0;
  }

  // Het radiator-icoon van een kaart: de vraag van de ruimte als vulling, en met een kraan een kop
  // met het doel. valve=false (V37, radiator zonder kraan) tekent dezelfde radiator zonder kop.
  _radiatorCardIcon(room, on, valve = true, fraction = null) {
    const demand = room?.demand_percent;
    const demandPct = fraction != null ? fraction : demand == null ? 0 : Math.max(0, Math.min(100, Number(demand)));
    return `<svg width="44" height="48" viewBox="0 0 44 48">
        ${this._radiatorIcon(0, 0, 44, 48, demandPct, room?.target_temperature, on, valve)}
      </svg>`;
  }

  _boostCardVisual(d, room) {
    const on = (d.output_percent ?? 0) > 0;
    const demand = room?.demand_percent;
    const demandPct = demand == null ? 0 : Math.max(0, Math.min(100, Number(demand)));
    const icon = this._radiatorCardIcon(room, on);
    const demandBar = demand == null ? "" : `
        <div class="boost-scale demand-scale"><div class="t"><span style="width:${demandPct}%"></span></div></div>
        <p class="sub device-note">${T`Vraag ${fmt(demand, 0, "%")}`}</p>`;
    const cap = d.anticipation_max == null ? null : Number(d.anticipation_max);
    const used = d.output_percent == null ? 0 : Math.max(0, Math.min(100, Number(d.output_percent)));
    const scale = cap == null
      ? (demand == null ? `<p class="sub device-note">${t("Geen boost-marge ingesteld.")}</p>` : "")
      : `<div class="boost-scale"><div class="t"><span style="width:${used}%"></span></div></div>
        <p class="sub device-note">+${fmt((cap * used) / 100, 1, "°")} van +${fmt(cap, 1, "°")}</p>`;
    return `<div class="device-visual"><div class="device-visual-top">${icon}</div>${demandBar}${scale}</div>`;
  }

  // Hoofdkaart van de ruimte-overzichtspagina (2026-12-16, zesde ronde - SHC-concept):
  // naam + werkwijze-badge (uit de eerste apparaat-state, alleen als die al geladen is -
  // geen placeholder-tekst verzinnen) + vlam, een grote wijzerplaat met kamertemperatuur en
  // de bestaande ±0,5°-stepper op het gedeelde doel, en twee kleine statusblokjes: "Nu"
  // (vraag%, gemiddeld Levert% over de apparaten, Doorleren aan/uit) en "Verwacht komend
  // uur" (room.expected_demand_percent - al bestaand veld, zelfde als in Regelpad). Een
  // "standaard min/°C"-cijfer stond in de vraag maar heeft geen duidelijk bestaand veld;
  // bewust weggelaten i.p.v. verzonnen, zie het rapport terug naar de eigenaar.
  // Tweede statusicoon naast de vlam (2026-12-16, tiende ronde): vlam = CV verwarmt (een
  // cv_zone/setpoint-apparaat met output > 0, bestaande demand_percent-logica), dit icoon =
  // een elektrische kachel (stage-apparaat, bv. Eurom) verwarmt - zelfde "verwarmt nu"-regel,
  // nu per backend_kind gesplitst i.p.v. generiek. Beide kunnen tegelijk aan staan.
  _roomElecOn(room) {
    return (room.devices || []).some((d) => d.backend_kind === "stage" && (Number(d.output_percent) || 0) > 0);
  }

  // CV-specifiek (2026-12-16, twaalfde ronde correctie): room.demand_percent is de
  // ruimte's warmtevraag in het algemeen, ongeacht welk apparaattype die invult. De rode
  // vlam/ring betekende tot nu toe "er is vraag", dus een ruimte met ALLEEN een Eurom
  // (geen kraan/cv_zone) kreeg ook de rode CV-vlam met tekst "CV verwarmt" - niet waar.
  // d.output_percent is voor setpoint/cv_zone de boost-marge-benutting, niet "verwarmt
  // nu" (zie Controller.output_percent) - dat zou bij gewone vraag zonder boost ten
  // onrechte 0 geven. d.heating_on (panel_data.py's _heating_on, al in elk apparaat
  // dat geen stage is) is wel precies "ctrl.physical.state == heat" - de juiste bron.
  _roomCvOn(room) {
    return (room.devices || []).some((d) => (d.backend_kind === "setpoint" || d.backend_kind === "cv_zone") && d.heating_on === true);
  }

  // Kleine keuzelijst onder de wijzerplaat als een ruimte meer dan één apparaat met een
  // climate-entiteit heeft (2026-12-16, achtste ronde) - bij precies één apparaat opent de
  // dial direct, dit wordt dan niet getoond (zie de click-listener in de constructor).
  _thermostatPicker(room) {
    const devices = (room.devices || []).filter((d) => d.climate_entity_id);
    if (!devices.length) return "";
    return `<div class="thermostat-picker">
        ${devices.map((d) => `<button type="button" class="chip" data-thermostat-pick="${esc(d.climate_entity_id)}">${esc(d.name ?? d.climate_entity_id)}</button>`).join("")}
      </div>`;
  }

  _roomHoofdkaart(room) {
    const demand = Number(room.demand_percent) || 0;
    const cvOn = this._roomCvOn(room);
    const elecOn = this._roomElecOn(room);
    const devices = room.devices || [];
    const firstEntry = devices.find((d) => d.entry_id)?.entry_id;
    const firstState = firstEntry ? this._deviceStates[firstEntry] : null;
    const modeBadge = firstState?.operating_mode
      ? `<span class="room-mode-badge">${esc(t(MODE_NAMES[firstState.operating_mode] ?? firstState.operating_mode))}</span>`
      : "";
    const outputs = devices.map((d) => Number(d.output_percent)).filter((n) => !Number.isNaN(n));
    const avgOutput = outputs.length ? outputs.reduce((a, b) => a + b, 0) / outputs.length : null;
    const learningOn = devices.some((d) => d.entry_id && this._deviceStates[d.entry_id]?.learning_active);
    // Ringen (stap 6d, zie _roomRings): CV rood buiten, elektrisch paars binnen; vol als die
    // bron nu verwarmt, getint als niet.
    return `<div class="card room-hoofdkaart">
        <div class="room-hoofd-head">
          <h2>${esc(room.name ?? room.key ?? "–")}</h2>
          ${modeBadge}
          ${cvOn ? `<span class="room-card-flame room-hoofd-flame" title="${esc(t("CV verwarmt"))}">${ICONS_SM.flame}</span>` : ""}
          ${elecOn ? `<span class="room-card-elec room-hoofd-flame" title="${esc(t("Elektrische kachel verwarmt"))}">${ICONS_SM.elecHeat}</span>` : ""}
        </div>
        ${(room.devices || []).some((d) => d.backend_kind === "stage") ? `<p class="sub room-hoofd-sub">${t("House-prioriteit")}: ${this._housePriorityField(room)}</p>` : ""}
        <div class="room-hoofd-body">
          <div class="room-dial-wrap">
            <div class="room-dial-big ring-dial" data-dial-thermostat="${esc(room.key)}" title="${esc(t("Open de thermostaat"))}">
              ${ringSvg({ size: 120, current: room.current_temperature, target: room.target_temperature, rings: this._roomRings(room) })}
              <div class="room-dial-big-temp">${room.current_temperature == null ? "–" : fmt(room.current_temperature, 1, "°")}</div>
              <div class="room-dial-big-sub">${T`doel ${fmt(room.target_temperature, 1, "°")}`}</div>
            </div>
            <div class="room-dial-big-target">${this._roomTargetStepper(room)}</div>
            ${this._thermostatPickerFor === room.key ? this._thermostatPicker(room) : ""}
          </div>
          <div class="room-hoofd-stats">
            <div class="room-stat-block">
              <div class="room-stat-label">${t("Nu")}</div>
              <div class="room-stat-row"><span>${t("Vraag")}</span><b>${fmt(demand, 0, "%")}</b></div>
              <div class="room-stat-hint">${t("zoveel warmte heeft de ruimte nu nodig")}</div>
              <div class="room-stat-row"><span>${t("Levert")}</span><b>${avgOutput == null ? "–" : fmt(avgOutput, 0, "%")}</b></div>
              <div class="room-stat-hint">${t("zoveel geven de apparaten nu")}</div>
              <div class="room-stat-row"><span>${t("Doorleren")}</span><b>${devices.length ? (learningOn ? t("Aan") : t("Uit")) : "–"}</b></div>
              <div class="room-stat-hint">${t("VCC blijft bijleren wat de ruimte nodig heeft")}</div>
            </div>
            <div class="room-stat-block">
              <div class="room-stat-label">${t("Verwacht komend uur")}</div>
              <div class="room-stat-row"><span>${t("Vraag")}</span><b>${fmt(room.expected_demand_percent, 0, "%")}</b></div>
              <div class="room-stat-hint">${t("zoveel is er straks nodig, volgens het weer en wat VCC leerde")}</div>
            </div>
          </div>
        </div>
      </div>`;
  }

  // Fase 3: de vier vaste blokken van een ruimte-detail, als knoppenrij i.p.v. losse
  // klapkoppen (zie de constructor). Regelpad en Sensoren tonen de echte velden die
  // panel/rooms al meegeeft; Optimalisatie en Instellingen bestaan in de productiepaneel
  // (vcc-panel.js) maar zijn in dit dev-paneel nog niet geport -- dat wordt eerlijk gezegd
  // i.p.v. verzonnen cijfers te tonen (zie CLAUDE.md: nooit cijfers fabriceren).
  _roomDetailBlocks(room) {
    // "Grafieken" staat sinds de zesde ronde altijd zichtbaar in een eigen Grafiekkaart
    // (zie _roomGrafiekkaart) i.p.v. achter een knop - daarom niet meer in deze lijst.
    // Vaste volgorde (2026-12-16, achtste ronde): de panelen hieronder staan altijd in
    // DEZE volgorde, ongeacht de volgorde waarin de knoppen zijn aangezet - geen dialoog
    // meer (dat was de zevende ronde, expliciet teruggedraaid: "de popups moeten geen
    // popups zijn maar vensters die eronder worden weergegeven of niet, vaste volgorde").
    const BLOCKS = [
      { key: "bediening", label: "Bediening" },
      { key: "regelpad", label: "Regelpad" },
      // SAT-deel (bouwplan stap 4, V1/V3): in elke ruimte, voor uniformiteit (de eigenaar,
      // 2026-12-22) - ook zonder CV-kraan, dan zegt het paneel dat SAT hier niets regelt.
      { key: "sat", label: "SAT" },
      { key: "grafieken", label: "Grafieken" },
      { key: "optimalisatie", label: "Optimalisatie" },
      { key: "sensoren", label: "Sensoren" },
      { key: "instellingen", label: "Instellingen" },
    ];
    // V28 (2026-12-23, de eigenaar: verbergen): de SAT-knop alleen in een ruimte met een
    // CV-kraan of CV-thermostaat. Een elektrische ruimte krijgt hem niet.
    const hasCv = (room.devices || []).some((d) => d.backend_kind === "cv_zone" || d.backend_kind === "setpoint");
    const shown = BLOCKS.filter((b) => b.key !== "sat" || hasCv);
    const buttons = shown.map((b) => `
      <button type="button" class="block-btn${this._openBlocks.has(b.key) ? " active" : ""}" data-block-toggle="${b.key}">${esc(t(b.label))}</button>`).join("");
    const panels = shown.filter((b) => this._openBlocks.has(b.key)).map((b) => `
      <div class="card block-panel">
        <h3>${esc(t(b.label))}</h3>
        ${this._roomBlockBody(room, b.key)}
      </div>`).join("");
    // Eigen totaalkader om de knoppenrij + open panelen (2026-12-16, elfde ronde) - de
    // knoppen zelf blijven ongekaderd, de panelen behouden hun eigen kader daarbinnen.
    return `<div class="card blocks-frame"><div class="block-buttons">${buttons}</div>${panels}</div>`;
  }

  // Inhoud van de vijf panelen - ongewijzigd gebleven tijdens de dialoog-ronde en nu weer
  // inline getoond i.p.v. in een overlay (zie _roomDetailBlocks hierboven).
  _roomBlockBody(room, key) {
    if (key === "bediening") return this._controlBlock(room);
    if (key === "sat") return this._roomSatPanel(room);
    if (key === "regelpad") {
      const entryIds = [...new Set((room.devices || []).map((d) => d.entry_id).filter(Boolean))];
      const path = entryIds.length > 1 ? this._roomPath[room.key] : undefined;
      const roomPathSec = entryIds.length > 1 ? `<div class="card roompath">
          <h4>${esc(T`Regelpad van ${room.name}`)}</h4>
          <p class="sub">${t("Laatste keuzes van alle apparaten in deze ruimte, nieuwste eerst.")}</p>
          ${path === undefined || path === null ? `<p class="sub">${t("Laden…")}</p>`
            : path.length ? path.map((r) => this._roomPathRow(r)).join("")
            : `<p class="sub">${t("Nog geen beslissingen van de apparaten in deze ruimte.")}</p>`}
        </div>` : "";
      return `<p class="sub">${t("Regelpad laat per apparaat zien wat deze ruimte nu vraagt en welke keuze het apparaat daarop maakte.")}
        ${room.demand_percent != null ? ` ${T`Nu vraagt deze ruimte ${fmt(room.demand_percent, 0, "%")} van het vermogen.`}` : ""}
        ${t("Aandeel is het deel van de totale CV-vraag van het huis dat deze ruimte op dit moment krijgt.")}</p>
      <dl class="block-body two-col">
        <dt>${t("Vraag nu")}</dt><dd>${fmt(room.demand_percent, 0, "%")}</dd>
        <dt>${t("Verwachte vraag")}</dt><dd>${fmt(room.expected_demand_percent, 0, "%")}</dd>
        <dt>${t("Aandeel")}</dt><dd>${fmt(room.share_percent, 0, "%")}</dd>
      </dl>${roomPathSec}${this._pathBlock(room)}`;
    }
    if (key === "grafieken") return this._chartsBlock(room);
    if (key === "optimalisatie") return this._learningBlock(room);
    if (key === "sensoren") return this._sensorsBlock(room);
    if (key === "instellingen") return this._settingsBlock(room);
    return `<p class="block-body sub">${t("Nog niet beschikbaar in dit dev-paneel (staat wel in het bestaande paneel).")}</p>`;
  }

  // Altijd-zichtbare detailkaart (2026-12-16, zevende ronde, SHC-concept): alleen-lezen
  // samenvatting met vaste kopjes, uit dezelfde state/accessor-functies als de bestaande
  // onderdelen hierboven - geen nieuwe databron, geen tweede websocket-koppeling.
  // "Verwarmingstijd vandaag" en "vraagt warmte sinds" bestaan niet als veld in panel/rooms
  // of panel/state; bewust weggelaten i.p.v. verzonnen (zie CLAUDE.md).
  _roomDetailkaart(room) {
    const devices = room.devices || [];
    const firstEntry = devices.find((d) => d.entry_id)?.entry_id;
    const firstState = firstEntry ? this._deviceStates[firstEntry] : null;
    const byEntry = new Map();
    for (const d of devices) {
      if (!d.entry_id) continue;
      if (!byEntry.has(d.entry_id)) byEntry.set(d.entry_id, []);
      byEntry.get(d.entry_id).push(d.name);
    }
    const STAGE_LABEL = { off: t("Uit"), low: "Low", medium: "Medium", high: "High" };
    const verwarmingRows = [...byEntry.entries()].map(([entryId, names]) => {
      const state = this._deviceStates[entryId];
      const heading = names.join(", ");
      if (!state) return `<div class="detail-row"><span>${esc(heading)}</span><b>${t("Laden…")}</b></div>`;
      if (state.error) return `<div class="detail-row"><span>${esc(heading)}</span><b>${T`Niet beschikbaar: ${esc(state.error)}`}</b></div>`;
      const d = state.decision || {};
      // Alleen een apparaat met standen (stage) heeft een stand; bij een kraan of CV-thermostaat
      // stond hier "stand unknown" (2026-12-22).
      const staged = devices.some((x) => x.entry_id === entryId && x.backend_kind === "stage");
      const stand = STAGE_LABEL[state.actual_power] ?? state.commanded ?? "–";
      const last = state.reason || state.last_action || state.status || "–";
      const parts = [d.requested != null ? T`gevraagd ${fmt(d.requested, 0, "%")}` : null, staged ? `${t("stand")} ${esc(stand)}` : null].filter(Boolean);
      return `<div class="detail-row"><span>${esc(heading)}</span><b>${parts.join(", ") || "–"}</b></div>
        <div class="detail-row"><span>${t("Laatste beslissing")}</span><b>${esc(last)}</b></div>`;
    }).join("");
    const learnRows = [...byEntry.entries()].map(([entryId, names]) => {
      const state = this._deviceStates[entryId];
      const heading = names.join(", ");
      if (!state || state.error || !state.learner) return "";
      const L = state.learner;
      const total = L.samples ?? 0;
      const pct = Math.max(0, Math.min(100, total));
      return `<div class="detail-row"><span>${esc(heading)}</span><b>${T`${total} periodes geleerd`}${state.learning_active ? ` · ${t("stuurt mee")}` : ` · ${t("kijkt nog alleen mee")}`}</b></div>
        <div class="detail-progress"><span style="width:${pct}%"></span></div>`;
    }).join("");
    const sensorWarnings = devices.flatMap((d) => {
      const state = d.entry_id ? this._deviceStates[d.entry_id] : null;
      if (!state || state.error) return [];
      const m = state.measurement || {};
      return (Array.isArray(m.warnings) ? m.warnings : []).map((w) => (typeof w === "string" ? { code: w } : w || {})).filter((w) => w.code);
    });
    return `<div class="card room-detailkaart">
        <div class="detail-cols">
          <div class="detail-col">
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${ICONS_SM.target}</span><h4>${t("Temperaturen")}</h4></div>
              <div class="detail-row"><span>${t("Kamer")}</span><b>${room.current_temperature == null ? "–" : fmt(room.current_temperature, 1, "°")}</b></div>
              <div class="detail-row"><span>${t("Doel")}</span><b>${fmt(room.target_temperature, 1, "°")}</b></div>
              <div class="detail-row"><span>${t("Buiten")}</span><b>${this._outdoorShort()}</b></div>
            </div>
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${ICONS_SM.flame}</span><h4>${t("Verwarming")}</h4></div>
              <div class="detail-row"><span>${t("Vraag nu")}</span><b>${fmt(room.demand_percent, 0, "%")}</b></div>
              ${verwarmingRows || `<p class="sub">${t("Geen apparaten in deze ruimte.")}</p>`}
            </div>
          </div>
          <div class="detail-col">
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${ICONS_SM.network}</span><h4>${t("Leren")}</h4></div>
              ${learnRows || `<p class="sub">${t("Nog niets geleerd of leerstatus nog niet geladen.")}</p>`}
              <button type="button" class="chip" data-block-toggle="optimalisatie">${t("Resetten in Optimalisatie…")}</button>
            </div>
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${ICONS_SM.outdoor}</span><h4>${t("Sensoren")}</h4></div>
              ${this._detailSensorSummary(room, devices)}
              ${sensorWarnings.length ? `<div class="warnbox">${sensorWarnings.map((w) => `<p>⚠ ${esc(this._warnText(w))}</p>`).join("")}</div>` : ""}
            </div>
          </div>
        </div>
      </div>`;
  }

  // Sensoren in de Detailkaart: echte per-sensor meetwaarden i.p.v. alleen "Beschikbaar/
  // Niet beschikbaar" (2026-12-16, elfde ronde correctie - dat zei niets). Letterlijke
  // uitlezing van state.room_sensors/measurement.group_result, dezelfde bron als
  // _sensorsForDevice/vcc-panel.js's sensortabel - geen nieuwe databron, geen verzonnen
  // cijfers. Bij precies één device-groep tonen we die rechtstreeks (compact, past in de
  // Detailkaart); bij meerdere groepen (zelden verschillende sensor-sets per apparaat in
  // dezelfde ruimte) alleen een korte samenvatting, de volledige tabel staat al in het
  // Sensoren-paneel.
  _detailSensorSummary(room, devices) {
    const byEntry = new Map();
    for (const d of devices) {
      if (!d.entry_id) continue;
      if (!byEntry.has(d.entry_id)) byEntry.set(d.entry_id, []);
      byEntry.get(d.entry_id).push(d.name);
    }
    const entries = [...byEntry.keys()];
    if (!entries.length) return `<p class="sub">${t("Geen apparaten in deze ruimte.")}</p>`;
    if (entries.length > 1) {
      const rows = entries.map((entryId) => {
        const state = this._deviceStates[entryId];
        const heading = byEntry.get(entryId).join(", ");
        if (!state) return `<div class="detail-row"><span>${esc(heading)}</span><b>${t("Laden…")}</b></div>`;
        if (state.error) return `<div class="detail-row"><span>${esc(heading)}</span><b>${T`Niet beschikbaar: ${esc(state.error)}`}</b></div>`;
        const sensors = state.room_sensors || [];
        const used = new Set(state.measurement?.group_result?.used || []);
        return `<div class="detail-row"><span>${esc(heading)}</span><b>${T`${sensors.filter((s) => used.has(s.entity_id)).length} van ${sensors.length} sensoren gebruikt`}</b></div>`;
      }).join("");
      return rows + `<button type="button" class="chip" data-block-toggle="sensoren">${t("Alle sensoren…")}</button>`;
    }
    const state = this._deviceStates[entries[0]];
    if (!state) return `<p class="sub">${t("Laden…")}</p>`;
    if (state.error) return `<p class="sub">${T`Niet beschikbaar: ${esc(state.error)}`}</p>`;
    return this._sensorRows(state);
  }

  // V32 (bouwplan, besloten 23-12 door de eigenaar, "compact"): het rekenpad in twee lagen. De
  // ruimte één keer (Meten en Beslissen: de ruimte leert ook), daaronder per apparaat (Mengen,
  // Uitvoeren, Effect). Elke stap is ingeklapt één regel met de kerngetallen; uitklappen op
  // verzoek (_openLayers). De getallen komen uit learning.py's update_decision via
  // vcc-regelpad.js. Ontbreekt er één, dan staat er "–": nooit iets verzinnen.
  _pathBlock(room) {
    const devices = room.devices || [];
    if (!devices.length) return "";
    const byEntry = new Map();
    for (const d of devices) {
      if (!d.entry_id) continue;
      if (!byEntry.has(d.entry_id)) byEntry.set(d.entry_id, []);
      byEntry.get(d.entry_id).push(d.name);
    }
    const entries = [...byEntry.keys()];
    const M = roomLayers(firstDecision(entries.map((id) => this._deviceStates[id])));
    const SOURCE = {
      sensor_group: t("kamersensoren"),
      heater_minus_lead: t("kachelmeting, min te warm gemeten"),
      heater_reading: t("kachelmeting, nog zonder correctie"),
      none: t("geen meting"),
    };
    const STAGE_LABEL = { off: t("Uit"), low: "Low", medium: "Medium", high: "High" };
    const APPLIED = { learning: t("geleerd advies"), band: t("bandadvies") };
    const meten = M.meten;
    const beslissen = M.beslissen;
    const roomSteps = `
        ${this._layerStep(`${room.key}/meten`, "meten", t("Meten"),
          `${t("kamer")} ${fmt(meten.room, 1, "°")} · ${t("doel")} ${fmt(meten.target, 1, "°")} · ${t("tekort")} ${fmt(meten.shortfall, 1, "°")}`,
          [
            [t("Kamer"), fmt(meten.room, 1, "°")],
            [t("Bron van de kamertemperatuur"), meten.roomSource ? esc(SOURCE[meten.roomSource] ?? meten.roomSource) : "–"],
            [t("Buiten"), fmt(meten.outdoor, 1, "°")],
            [t("Doel"), fmt(meten.target, 1, "°")],
            [t("Tekort"), fmt(meten.shortfall, 1, "°")],
          ])}
        ${this._layerStep(`${room.key}/beslissen`, "beslissen", t("Beslissen"),
          `${t("band")} ${fmt(beslissen.band, 0, "%")} · ${t("geleerd")} ${fmt(beslissen.learned, 0, "%")}`,
          [
            [t("Bandadvies"), `${esc(STAGE_LABEL[beslissen.bandStage] ?? beslissen.bandStage ?? "–")} · ${fmt(beslissen.band, 0, "%")}`],
            [t("Bandadvies, waarom"), beslissen.bandReason ? bandReasonText(beslissen.bandReason, STAGE_LABEL) : "–"],
            [t("Geleerd advies"), fmt(beslissen.learned, 1, "%")],
            [t("Basis (geleerd vermogen bij dit doel)"), `${fmt(beslissen.base, 1, "%")}${beslissen.baseSource ? ` · ${esc(beslissen.baseSource)}` : ""}`],
            [t("Correctie op het tekort"), fmt(beslissen.correction, 1, "%")],
            [t("Trage correctie"), fmt(beslissen.slow, 1, "%")],
          ])}`;
    const deviceBlocks = entries.map((entryId) => {
      const heading = esc(byEntry.get(entryId).join(", "));
      const state = this._deviceStates[entryId];
      if (!state) return `<div class="sensor-device"><h5>${heading}</h5><p class="sub">${t("Laden…")}</p></div>`;
      if (state.error) return `<div class="sensor-device"><h5>${heading}</h5><p class="sub">${T`Niet beschikbaar: ${esc(state.error)}`}</p></div>`;
      const L = deviceLayers(state.decision, state);
      const staged = devices.some((x) => x.entry_id === entryId && x.backend_kind === "stage");
      const stand = staged ? (STAGE_LABEL[L.uitvoeren.stage] ?? L.uitvoeren.stage ?? "–") : "–";
      const applied = L.uitvoeren.applied ? (APPLIED[L.uitvoeren.applied] ?? L.uitvoeren.applied) : "–";
      const limit = L.uitvoeren.powerLimit ? `<p class="sub limit-note">${esc(powerLimitText(L.uitvoeren.powerLimit, STAGE_LABEL))}</p>` : "";
      const last = L.effect.lastAction ?? "–";
      return `<div class="sensor-device layer-device">
          <h5>${heading}</h5>
          ${this._layerStep(`${entryId}/mengen`, "mengen", t("Mengen"),
            `${t("ingreep")} ${fmt(L.mengen.intervention, 0, "%")} · ${t("gevraagd")} ${fmt(L.mengen.requested, 0, "%")}`,
            [
              [t("Bandadvies"), fmt(L.mengen.band, 0, "%")],
              [t("Geleerd advies"), fmt(L.mengen.learned, 0, "%")],
              [t("Ingrijpfactor"), fmt(L.mengen.intervention, 0, "%")],
              [t("Gevraagd"), fmt(L.mengen.requested, 0, "%")],
              [t("Toelichting"), L.mengen.mixReason ? mixReasonText(L.mengen.mixReason) : "–"],
            ])}
          ${this._layerStep(`${entryId}/uitvoeren`, "uitvoeren", t("Uitvoeren"),
            `${staged ? `${t("stand")} ${esc(stand)} · ` : ""}${esc(applied)}`,
            [
              ...(staged ? [[t("Stand"), esc(stand)]] : []),
              [t("Toegepast"), esc(applied)],
              [t("Plan"), L.uitvoeren.plan ? esc(L.uitvoeren.plan) : "–"],
              [t("Wachttijd"), L.uitvoeren.restSeconds == null ? "–" : fmt(L.uitvoeren.restSeconds, 0, " s")],
            ])}${limit}
          ${this._layerStep(`${entryId}/effect`, "effect", t("Effect"),
            esc(last),
            [
              [t("Toegewezen vraag"), fmt(L.effect.allocated, 0, "%")],
              [t("Verdeling over het huis"), fmt(L.effect.houseAllocated, 0, "%")],
              [t("Laatste actie"), esc(last)],
            ])}
        </div>`;
    }).join("");
    return `<div class="device-stack layers">
        <div class="sensor-device layer-room"><h5>${esc(t("Ruimte"))}</h5>${roomSteps}</div>
        ${deviceBlocks}
      </div>`;
  }

  // Eén stap van het rekenpad (V32): een kopregel met de naam en één regel met de kerngetallen,
  // en uitgeklapt de losse waarden. rows: [label, waarde-als-HTML]; de aanroeper zet dynamische
  // tekst door esc(). Standaard ingeklapt; _openLayers onthoudt wat open staat.
  _layerStep(key, layer, title, summaryHtml, rows) {
    const open = this._openLayers.has(key);
    const body = open
      ? `<dl class="layer-body">${rows.map(([label, value]) => `<dt>${esc(label)}</dt><dd>${value}</dd>`).join("")}</dl>`
      : "";
    return `<div class="layer-step layer-${layer}${open ? " open" : ""}">
        <button type="button" class="layer-head" data-layer-toggle="${esc(key)}" aria-expanded="${open ? "true" : "false"}">
          <span class="layer-title">${esc(title)}</span>
          <span class="layer-sum">${summaryHtml}</span>
          <span class="layer-chev" aria-hidden="true">${open ? "▾" : "▸"}</span>
        </button>${body}
      </div>`;
  }

  // Stap D: per apparaat (weer gegroepeerd op entry_id, dezelfde reden als bij Sensoren/
  // Regelpad - de twee kranen van één cv_zone delen één Controller, dus één instellingenset)
  // een gedeeld veld (room_priority, geldt voor elk type) en een type-eigen blok: vermogen
  // per stand voor stage, de boost-marge voor setpoint/cv_zone - alleen de velden die voor
  // dat type gelden, zoals de ontwerptabel "Apparaat-niveau per type" vastlegt. house_priority
  // hoort bij Stap F (huisniveau, CV-overzicht), niet hier. Waarden komen al uit panel/rooms
  // (room.devices, fase 4), dus geen extra panel/state nodig; schrijven gaat via
  // panel/set_value (admin-only, dezelfde weg als vcc-panel.js's _settingsTab).
  // Volledige instellingenlijst (afgesproken volgorde na de pariteitsinventaris): niet langer
  // een handgekozen subset (de oude Stap D), maar elk veld dat de backend zelf teruggeeft via
  // panel/settings (number.SPECS, met min/max/eenheid/omschrijving) - dus automatisch compleet
  // en nooit meer uit de pas met wat number.py aanbiedt. NAME_NL/DESC_NL zijn een letterlijke
  // port van vcc-panel.js's SPEC_NAMES/SPEC_DESC_NL (plus de drie velden die daar zelf nog geen
  // Nederlandse tekst voor hebben: room_priority/house_priority/anticipation_max, met dezelfde
  // bewoording als Stap D al gebruikte).
  _settingsBlock(room) {
    const devices = room.devices || [];
    if (!devices.length) return `<p class="block-body sub">${t("Geen apparaten in deze ruimte.")}</p>`;
    const admin = this._hass?.user?.is_admin;
    const byEntry = new Map();
    for (const d of devices) {
      if (!d.entry_id) continue;
      if (!byEntry.has(d.entry_id)) byEntry.set(d.entry_id, { names: [], kind: d.backend_kind });
      byEntry.get(d.entry_id).names.push(d.name);
    }
    return `<div class="block-body">
        ${admin ? "" : `<p class="sub">${t("Alleen een beheerder kan dit wijzigen.")}</p>`}
        ${this._roomSettingsCard(room, admin)}
        <div class="device-cols">${[...byEntry.entries()].map(([entryId, e]) => this._settingsForDevice(entryId, e.names.join(", "), e.kind)).join("")}</div>
      </div>`;
  }

  // Ruimte-maximum vermogen (groep/zekering): hoort bij de ruimte, niet bij één kachel
  // (de eigenaar, 2026-12-21: "je het een onderscheid tussen vermogen eurom kachel en
  // ruimte... de ruimte setting bij ruimte hoort"). Eén bewerkplek, geschreven naar elk
  // elektrisch apparaat (backend_kind "stage") in de ruimte tegelijk - zelfde patroon als
  // _setHousePriority hierboven, zodat Room.max_power_watts (dat nog altijd het eerste lid
  // leest) nooit een stil tweede, ongelijke waarde tegenkomt. Alleen zichtbaar met een
  // elektrische kachel in de ruimte: een thermostaatkraan/CV-zone heeft geen vermogen.
  // Ruimte-instellingen (bouwplan V23, 2026-12-23; V26): wat bij de ruimte hoort en niet bij
  // één apparaat - werkwijze, Doorleren, de ingrijpfactor, de House-prioriteit, het maximum
  // van de ruimte en de kamersensoren. Eén bewerkplek; de backend houdt elk apparaat in de ruimte gelijk
  // (room_settings.py), dus schrijven naar één apparaat is genoeg.
  _roomSettingsCard(room, admin) {
    const entryIds = [...new Set((room.devices || []).map((d) => d.entry_id).filter(Boolean))];
    const stageEntryIds = [...new Set((room.devices || []).filter((d) => d.backend_kind === "stage" && d.entry_id).map((d) => d.entry_id))];
    const specOf = (ids, key) => ids.map((id) => this._deviceSettings[id]?.specs?.find((x) => x.key === key)).find(Boolean);
    const input = (spec, attr) => admin
      ? `<input type="number" min="${spec.min}" max="${spec.max}" step="${spec.step}" value="${esc(spec.value ?? "")}" ${attr}>`
      : `<b>${esc(spec.value == null ? "–" : `${spec.value}${spec.unit}`)}</b>`;
    const fields = [];
    const rs = room.settings || {};
    const choice = (key, value, label, cls, pressed) => admin
      ? `<button type="button" class="chip${cls}" data-room-choice="${esc(room.key)}|${key}|${value}" aria-pressed="${pressed}">${esc(label)}</button>`
      : (pressed ? `<b>${esc(label)}</b>` : "");
    // V26: de werkwijze geldt voor de apparaten die op "VCC regelt" staan (Bediening).
    const strategy = rs.strategy === "band" ? "band" : "learning";
    fields.push(`<div class="card wfield"><div class="wlabel"><b>${t("Werkwijze")}</b></div>
        <p class="sub">${t("Hoe VCC de stand kiest, voor elk apparaat hier dat op \"VCC regelt\" staat (Bediening).")}</p>
        <div class="seg">${choice("strategy", "learning", t(MODE_NAMES.learning), "", strategy === "learning")}${choice("strategy", "band", t(MODE_NAMES.band), "", strategy === "band")}</div>
        <p class="sub">${esc(t(MODE_HELP[strategy]))}</p></div>`);
    const keep = rs.keep_learning !== false;
    fields.push(`<div class="card wfield"><div class="wlabel"><b>${t("Doorleren")}</b></div>
        <p class="sub">${t("Of de ruimte blijft leren. Uit bevriest wat ze geleerd heeft; VCC regelt gewoon door met wat er al is.")}</p>
        <div class="seg">${choice("keep_learning", "1", t("Aan"), " chip-good", keep)}${choice("keep_learning", "0", t("Uit, bevriezen"), " chip-amber", !keep)}</div></div>`);
    const intervention = specOf(entryIds, "intervention");
    // V33 (eigenaar, 24-12): alleen tonen waar de factor echt iets doet (vcc-regelpad.js
    // interventionRelevant); bij een CV-kraan of thermostaat met een uitleg over de voorsprong,
    // bij een kachel met een uitleg over wanneer VCC de stand kiest.
    if (intervention && interventionRelevant(room)) {
      const hasCv = (room.devices || []).some((d) => d.backend_kind === "cv_zone" || d.backend_kind === "setpoint");
      const hasStage = (room.devices || []).some((d) => d.backend_kind === "stage");
      fields.push(`<div class="card wfield"><div class="wlabel"><b>${esc(t(NAME_NL.intervention))}</b></div>
          <p class="sub">${esc(t(DESC_NL.intervention ?? intervention.description ?? ""))} (${esc(intervention.min)}-${esc(intervention.max)} ${esc(intervention.unit)})</p>
          ${hasCv ? `<p class="sub">${t("Bij een CV-kraan of CV-thermostaat bepaalt de factor mee hoeveel voorsprong de ruimte krijgt. De maximale voorsprong stel je per apparaat in.")}</p>` : ""}
          ${hasStage ? `<p class="sub">${t("Bij een elektrische kachel werkt de factor alleen als VCC de stand kiest: lerende werkwijze, comfort en automatische stand.")}</p>` : ""}
          ${interventionTable(intervention.value)}
          ${input(intervention, `data-room-setting="${esc(room.key)}|intervention"`)}</div>`);
    }
    const prio = specOf(stageEntryIds, "house_priority");
    if (prio) {
      fields.push(`<div class="card wfield"><div class="wlabel"><b>${esc(t(NAME_NL.house_priority))}</b></div>
          <p class="sub">${t("Wijzigen bij Huis > Elektrische verwarming, waar de volgorde van alle ruimtes staat.")}</p>
          <b>${esc(prio.value ?? 0)}</b></div>`);
    }
    const max = specOf(stageEntryIds, "room_max_power_watts");
    if (max) {
      fields.push(`<div class="card wfield"><div class="wlabel"><b>${esc(t(NAME_NL.room_max_power_watts))}</b></div>
          <p class="sub">${esc(t(DESC_NL.room_max_power_watts))} (${esc(max.min)}-${esc(max.max)} ${esc(max.unit)})</p>
          ${Number(max.value) > 0 ? "" : `<p class="warn-line">${t("Nog niet ingesteld: VCC bewaakt de groep van deze ruimte nu niet.")}</p>`}
          ${input(max, `data-room-max-power="${esc(room.key)}"`)}</div>`);
    }
    const states = this._hass?.states || {};
    const sensors = entryIds.map((id) => this._deviceSettings[id]?.room_sensors || []).find((l) => l.length) || [];
    fields.push(`<div class="card wfield"><div class="wlabel"><b>${t("Kamersensoren")}</b></div>
        <p class="sub">${t("Eén lijst voor de hele ruimte. Toevoegen en verwijderen bij Sensoren.")}</p>
        <b>${sensors.length ? sensors.map((x) => esc(states[x.entity_id]?.attributes?.friendly_name || x.entity_id)).join(", ") : t("Geen: de meting van het apparaat telt.")}</b></div>`);
    // V37 (bouwplan): radiatoren zonder kraan - alleen namen, geen aansturing.
    const radiators = Array.isArray(rs.radiators_no_valve) ? rs.radiators_no_valve : [];
    fields.push(`<div class="card wfield"><div class="wlabel"><b>${t("Radiatoren zonder kraan")}</b></div>
        <p class="sub">${t("Radiatoren in deze ruimte zonder regeling: VCC stuurt er niets mee aan. Scheid de namen met een komma.")}</p>
        ${admin
          ? `<input type="text" value="${esc(radiators.join(", "))}" data-room-radiators="${esc(room.key)}">`
            + radiators.map((n) => `<div><button type="button" class="chip chip-action" data-radiator-link="${esc(n)}" data-room-key="${esc(room.key)}">${T`Kraan koppelen: ${esc(n)}`}</button></div>`).join("")
          : `<b>${radiators.length ? esc(radiators.join(", ")) : t("Geen")}</b>`}</div>`);
    return `<div class="card settings-cat">
        <h4>${t("Ruimte-instellingen")}</h4>
        <p class="sub">${t("Gelden voor de hele ruimte: de ruimte bewaart ze één keer, voor elk apparaat hier.")}</p>
        <div class="wfields">${fields.join("")}</div>
      </div>`;
  }

  // Eén ruimte-instelling (room_settings.py) via panel/set_room_setting: de backend bewaart
  // hem één keer bij de ruimte. Elk apparaat van de ruimte bereikt dezelfde ruimte, ook een
  // apparaat zonder ruimte (dat is een ruimte op zich).
  async _setRoomSetting(roomKey, key, value) {
    const room = (this._rooms || []).find((r) => r.key === roomKey);
    const entryIds = [...new Set((room?.devices || []).map((d) => d.entry_id).filter(Boolean))];
    if (!entryIds.length) return;
    try {
      await this._hass.callWS({ type: `${DOMAIN}/panel/set_room_setting`, entry_id: entryIds[0], key, value });
      entryIds.forEach((id) => { delete this._deviceStates[id]; delete this._deviceSettings[id]; });
      await Promise.all([this._refetchRooms(), this._ensureDeviceSettings(), this._ensureDeviceStates()]);
    } catch (err) {
      this._error = err?.message || String(err);
      this._render();
    }
  }

  _settingsForDevice(entryId, heading, kind = "stage") {
    const st = this._deviceSettings[entryId];
    if (!st) return `<div class="sensor-device"><h5>${esc(heading)}</h5><p class="sub">${t("Laden…")}</p></div>`;
    if (st.error) return `<div class="sensor-device"><h5>${esc(heading)}</h5><p class="sub">${T`Niet beschikbaar: ${esc(st.error)}`}</p></div>`;
    const admin = this._hass?.user?.is_admin;
    // Stroom: next to Power on High, show the Watt its own Low/Medium percentages
    // work out to - informational only, Low/Medium stay percentages (Vermogen above).
    const wattPerStage = (x) => {
      if (x.key !== "power_high_watts") return "";
      const high = Number(x.value);
      if (!high) return "";
      const lowSpec = (st.specs || []).find((y) => y.key === "power_low");
      const medSpec = (st.specs || []).find((y) => y.key === "power_medium");
      if (!lowSpec || !medSpec) return "";
      const low = Math.round((Number(lowSpec.value) / 100) * high);
      const med = Math.round((Number(medSpec.value) / 100) * high);
      return `<p class="sub">${T`Low ${esc(low)} W · Medium ${esc(med)} W · High ${esc(Math.round(high))} W`}</p>`;
    };
    const field = (x) => `<div class="card wfield"><div class="wlabel"><b>${esc(t(NAME_NL[x.key] ?? x.name))}</b></div>
        <p class="sub">${esc(t(DESC_NL[x.key] ?? x.description ?? ""))} (${esc(x.min)}-${esc(x.max)} ${esc(x.unit)})</p>
        ${wattPerStage(x)}
        ${x.key === "intervention" ? interventionTable(x.value) : ""}
        ${x.key === "power_high_watts" && !(Number(x.value) > 0) ? `<p class="warn-line">${t("Nog niet ingesteld: deze kachel telt niet mee voor de ruimte- en huisgrens.")}</p>` : ""}
        ${admin
          ? `<input type="number" min="${x.min}" max="${x.max}" step="${x.step}" value="${esc(x.value ?? "")}" data-setting="${esc(entryId)}|${x.key}">`
          : `<b>${esc(x.value == null ? "–" : `${x.value}${x.unit}`)}</b>`}</div>`;
    // Op instructie van de eigenaar (2026-12-16): hier alleen tonen wat per apparaat
    // verschilt (HEATER_KEYS) en room_priority (geldt binnen deze ruimte tussen de
    // apparaten hier) - alles wat voor alle kachels tegelijk geldt staat alleen nog
    // op de Huis-tab (_houseSettingsPage), niet meer dubbel hier.
    // 2026-12-22, op verzoek van de eigenaar ("daar staan dingen tussen die er niet horen,
    // zoals 40% en 60%"): een CV-kraan of CV-thermostaat krijgt alleen wat zijn regeling ook
    // echt leest. Vermogen Low/Medium, vermogen op Hoog, de overmeting per stand, de
    // tijdsvertraging daarvan en het maximum op de kachelmeting horen alleen bij een
    // elektrische kachel met standen (controller.py: alleen in de stage-tak, en measuring.py
    // leert de overmeting per stand - een kraan heeft geen stand).
    // De ingrijpfactor hoort bij de ruimte (Ruimte-instellingen hierboven, bouwplan V23).
    const keys = (kind === "stage" ? HEATER_KEYS : HEATER_KEYS.filter((k) => !STAGE_ONLY_KEYS.includes(k))).filter((k) => !ROOM_KEYS.includes(k));
    // Room-prioriteit alleen als er in de ruimte meer dan één apparaat (regelaar) is: het is de
    // volgorde tussen apparaten in één ruimte (room.py's allocate), alleen staat hij zinloos
    // (de eigenaar, 2026-12-23).
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const specs = (st.specs || []).filter((x) => keys.includes(x.key) || (x.key === "room_priority" && this._roomHasSiblings(room)));
    // Per categorie gegroepeerd, elke categorie een eigen kader binnen de apparaatkaart - "kaders
    // in het kader" (2026-12-16, tiende ronde), i.p.v. één platte tabel met lege ruimte ernaast.
    const CATS = [
      { label: "Regeling", keys: ["intervention", "heater_limit", "room_priority"] },
      { label: "Vermogen", keys: ["power_low", "power_medium"] },
      { label: "Overmeting", keys: ["lead_low", "lead_medium", "lead_high", "lead_cap", "lead_fade_after"] },
      { label: "Timing", keys: ["lag_minutes"] },
      // Huis-energie stap 3 (zie docs/design/cv-ketelsturing-opentherm.md): eigen
      // kader, los van “Vermogen” (Low/Medium als percentage) - dit zijn Watt-grenzen,
      // 0 = niet ingesteld/geen grens, niet actief totdat de eigenaar een getal zet.
      { label: "Elektrische verwarming", keys: ["power_high_watts"] },
    ];
    const grouped = CATS.map((c) => ({ label: c.label, specs: specs.filter((x) => c.keys.includes(x.key)) }))
      .filter((c) => c.specs.length);
    const knownKeys = new Set(CATS.flatMap((c) => c.keys));
    const rest = specs.filter((x) => !knownKeys.has(x.key));
    if (rest.length) grouped.push({ label: "Overig", specs: rest });
    const catCards = grouped.map((c) => `<div class="card settings-cat">
        <h4>${esc(t(c.label))}</h4>
        <div class="wfields">${c.specs.map(field).join("")}</div>
      </div>`).join("");
    return `<div class="sensor-device">
        <h5>${esc(heading)}</h5>
        <p class="sub">${t("Instellingen die voor alle kachels gelden staan op de Huis-tab.")}</p>
        ${kind === "stage" ? "" : `<p class="sub">${t("Een CV-kraan of thermostaat heeft geen standen of eigen vermogen: alleen de instellingen die zijn regeling gebruikt staan hier.")}</p>`}
        ${catCards}
        <p class="sub">${t("Regelpad-export: de huidige stand en beslissing van dit apparaat, als bestand voor diagnose.")}</p>
        <button type="button" class="btn-pill" data-export-regelpad="${esc(entryId)}">${btnIcon("download")}${t("Regelpad exporteren")}</button>
        ${admin ? `
          <p class="sub">${t("Instellingen-backup: de instellingen en geleerde waarden van dit apparaat in één bestand.")}
            ${t("Herstellen vervangt de huidige instellingen en geleerde data door die uit het bestand.")}</p>
          <button type="button" class="btn-pill" data-export-backup="${esc(entryId)}">${btnIcon("download")}${t("Backup downloaden")}</button>
          <button type="button" class="btn-pill" data-import-backup="${esc(entryId)}">${btnIcon("upload")}${t("Backup herstellen")}</button>
          <input type="file" accept="application/json" hidden data-backup-file="${esc(entryId)}">`
          : `<p class="sub">${t("Instellingen en geleerde data herstellen uit een backup kan alleen een beheerder.")}</p>`}
      </div>`;
  }

  // Bedieningsblok (afgesproken volgorde na de pariteitsinventaris): thermostaat uit/automatisch,
  // werkwijze (wie kiest de stand), Doorleren aan/uit en de handmatige stand - per apparaat
  // (gegroepeerd op entry_id, zelfde patroon als Instellingen/Sensoren), met echte state uit
  // panel/state. Geen "Ruimte"-veld hier: dat zit al in HA's eigen Apparaten-pagina, en dit
  // dev-paneel groepeert toch al op ruimte.
  _controlBlock(room) {
    const devices = room.devices || [];
    if (!devices.length) return `<p class="block-body sub">${t("Geen apparaten in deze ruimte.")}</p>`;
    const byEntry = new Map();
    for (const d of devices) {
      if (!d.entry_id) continue;
      if (!byEntry.has(d.entry_id)) byEntry.set(d.entry_id, []);
      byEntry.get(d.entry_id).push(d.name);
    }
    const backendByEntry = new Map(devices.filter((d) => d.entry_id).map((d) => [d.entry_id, d.backend_kind]));
    return `<div class="block-body">
        <p class="sub">${t("Bediening bepaalt per apparaat of de thermostaat aan staat, wie de stand kiest (VCC, of de kachel zelf), en een eventuele handmatige stand. De werkwijze en Doorleren gelden voor de hele ruimte: die staan bij Instellingen > Ruimte-instellingen.")}</p>
        <div class="device-stack">${[...byEntry.entries()].map(([entryId, names]) => this._controlForDevice(entryId, names.join(", "), backendByEntry.get(entryId))).join("")}</div>
      </div>`;
  }

  // Volle breedte per apparaat, 2 kolommen intern (2026-12-16, elfde ronde: "elk apparaat
  // gebruikt 2 kolommen over de hele breedte, maakt het compacter" i.p.v. apparaten naast
  // elkaar) - links Thermostaat+Regeling, rechts Doorleren+Handmatige stand.
  // backendKind, 2026-12-21: de eigenaar merkte terecht op dat een thermostaatkraan (CV,
  // backend_kind "cv_zone") geen Laag/Midden/Hoog-vermogen heeft (dat bestaat alleen voor
  // backend_kind "stage", zie controller.py's output_percent/_power_capped_stage) - alleen
  // Uit/Automatisch blijven zinvol voor niet-stage apparaten (Uit werkt overal echt, zie
  // Controller._apply_off via self.fan == "off").
  _controlForDevice(entryId, heading, backendKind) {
    const state = this._deviceStates[entryId];
    if (!state) return `<div class="sensor-device"><h5>${esc(heading)}</h5><p class="sub">${t("Laden…")}</p></div>`;
    if (state.error) return `<div class="sensor-device"><h5>${esc(heading)}</h5><p class="sub">${T`Niet beschikbaar: ${esc(state.error)}`}</p></div>`;
    const admin = this._hass?.user?.is_admin;
    const dis = admin ? "" : "disabled";
    const facade = state.mode === "off" ? "off" : "auto";
    // V26: Lerend/Band is de werkwijze van de ruimte (Ruimte-instellingen); hier alleen wie
    // dit apparaat regelt - VCC (met die werkwijze), de kachel zelf (Eco) of 1-op-1.
    const modes = (state.operating_modes || Object.keys(MODE_NAMES));
    // Eco is de eigen Eco-stand van een kachel met standen; een kraan of CV-thermostaat heeft die niet.
    const deviceModes = ["vcc", "eco", "passthrough"].filter((m) => (m === "vcc" ? modes.includes("learning") || modes.includes("band")
      : m === "eco" ? backendKind === "stage" && modes.includes(m) : modes.includes(m)));
    const deviceMode = ["learning", "band"].includes(state.operating_mode) ? "vcc" : state.operating_mode;
    return `<div class="sensor-device">
        <h5>${esc(heading)}</h5>
        <div class="detail-cols">
          <div class="detail-col">
            <p class="sub">${t("Thermostaat")}</p>
            <div class="seg">
              <button type="button" class="chip chip-amber" data-hvac="${esc(entryId)}|off" aria-pressed="${facade === "off"}" ${dis}>${t("Uit")}</button>
              <button type="button" class="chip" data-hvac="${esc(entryId)}|auto" aria-pressed="${facade === "auto"}" ${dis}>${t("Automatisch")}</button>
            </div>
            <p class="sub">${t("Regeling: wie kiest de stand?")}</p>
            <div class="seg">${deviceModes.map((m) => `<button type="button" class="chip" data-opmode="${esc(entryId)}|${esc(m)}"
              aria-pressed="${m === deviceMode}" ${dis}>${esc(t(DEVICE_MODE_NAMES[m]))}</button>`).join("")}</div>
            <p class="sub">${deviceMode === "vcc"
              ? T`VCC kiest de stand, met de werkwijze van de ruimte: ${esc(t(MODE_NAMES[state.operating_mode] ?? state.operating_mode))}. Die stel je in bij Instellingen > Ruimte-instellingen.`
              : `${esc(t(MODE_WHO[state.operating_mode] ?? ""))} - ${esc(t(MODE_HELP[state.operating_mode] ?? ""))}`}</p>
          </div>
          <div class="detail-col">
            <p class="sub">${t("Handmatige stand")}</p>
            <div class="seg">${(backendKind === "stage" ? MANUAL_POWERS : ["auto", "off"]).map((p) => `<button type="button" class="chip${p === "off" ? " chip-amber" : ""}" data-manual-power="${esc(entryId)}|${p}"
              aria-pressed="${(state.manual_power || "auto") === p}" ${dis}>${esc(t(MANUAL_POWER_LABEL[p]))}</button>`).join("")}</div>
            <p class="sub">${t("Automatisch laat VCC kiezen. Een vaste stand loopt na de ingestelde tijd af.")}</p>
          </div>
        </div>
      </div>`;
  }

  // Stap E (bewust beperkt, zelfde soort afweging als Stap B): de geleerde cijfers
  // (warmteverlies per buitentemperatuur, kp/ki) en hun uitleg uit vcc-panel.js's
  // _learningTab, met echte learner-data uit panel/state. De bijbehorende SVG-grafiek
  // (_lossChart) en de "wat zou ingrijpfactor X doen"-tabel laat ik nu weg: de tabel
  // hieronder draagt dezelfde cijfers al tekstueel, en de grafiek is een eigen,
  // kleinere vervolgstap zodra deze indeling is goedgekeurd - net als bij Stap B meld
  // ik deze keuze apart in plaats van hem onopgemerkt te laten.
  _learningBlock(room) {
    const devices = room.devices || [];
    if (!devices.length) return `<p class="block-body sub">${t("Geen apparaten in deze ruimte.")}</p>`;
    const byEntry = new Map();
    for (const d of devices) {
      if (!d.entry_id) continue;
      if (!byEntry.has(d.entry_id)) byEntry.set(d.entry_id, []);
      byEntry.get(d.entry_id).push(d.name);
    }
    const REASONS = { learned: t("geleerd"), collecting: t("verzamelt een rustige periode"), starting: t("start"),
      "other heat source": t("andere warmtebron"), "room not steady": t("kamer niet stabiel"), "too warm outside": t("te warm buiten"),
      "thermostat off": t("thermostaat uit"), "manual stage": t("handmatige stand"), "heater unavailable": t("kachel onbereikbaar"),
      "learning paused": t("doorleren staat uit"), "VCC does not choose the stage": t("VCC kiest de stand niet"),
      "hand control on the heater": t("handbediening op de kachel"), "room above target": t("kamer ruim boven het doel") };
    // Eén gedeelde Learner per ruimte (2026-12-16, tiende ronde correctie): room.py geeft
    // elk apparaat in dezelfde ruimte letterlijk hetzelfde Learner-object (zie Room.learner),
    // dus state.learner (periodes/verliesgetal/kp/ki) was tot nu toe per apparaat verdubbeld
    // in de UI terwijl het inhoudelijk altijd hetzelfde cijfer is. Nu één ruimteblok bovenaan
    // met die gedeelde cijfers (uit het eerste apparaat met geldige state - ze zijn identiek),
    // en per apparaat alleen wat wél kan verschillen: of doorleren voor dát ene apparaat aan
    // staat (state.learning_active/keep_learning is een eigenschap van de controller, niet
    // van de gedeelde Learner).
    const entries = [...byEntry.entries()];
    const roomState = entries.map(([id]) => this._deviceStates[id]).find((s) => s && !s.error && s.learner);
    const roomBlock = roomState ? this._learningRoomBlock(room, roomState, REASONS) : "";
    const admin = this._hass?.user?.is_admin;
    const perDevice = entries.map(([entryId, names]) => {
      const state = this._deviceStates[entryId];
      const heading = names.join(", ");
      if (!state) return `<div class="detail-row"><span>${esc(heading)}</span><b>${t("Laden…")}</b></div>`;
      if (state.error) return `<div class="detail-row"><span>${esc(heading)}</span><b>${T`Niet beschikbaar: ${esc(state.error)}`}</b></div>`;
      const calConfirming = this._confirmResetCalibration === entryId;
      const inf = deviceInfluence(state.decision, state);
      const stageLabel = inf.stage ? (MANUAL_POWER_LABEL[inf.stage] ?? inf.stage) : null;
      const influence = inf.requested === null ? t("nog geen beslissing")
        : inf.reduced && stageLabel ? T`Vraagt ${fmt(inf.requested, 0, "%")} · krijgt na voorrang ${fmt(inf.allocated, 0, "%")} · stand ${stageLabel}`
        : inf.reduced ? T`Vraagt ${fmt(inf.requested, 0, "%")} · krijgt na voorrang ${fmt(inf.allocated, 0, "%")}`
        : stageLabel ? T`Vraagt ${fmt(inf.requested, 0, "%")} · stand ${stageLabel}`
        : T`Vraagt ${fmt(inf.requested, 0, "%")}`;
      return `<div class="detail-row"><span>${esc(heading)}</span><b>${state.learning_active ? t("stuurt mee bij het kiezen van de stand") : t("kijkt nog alleen mee")}</b></div>
        <div class="detail-row"><span>${t("Invloed op de ruimte")}</span><b>${esc(influence)}</b></div>
        ${admin ? `<div class="detail-row"><span>${t("Kalibratie (te warm gemeten door de kachel)")}</span>
          <button type="button" class="chip chip-action danger" data-reset-calibration="${esc(entryId)}">${calConfirming ? t("Zeker weten? Klik nogmaals") : t("Kalibratie wissen")}</button></div>` : ""}`;
    }).join("");
    return `<div class="block-body">
        <p class="sub">${t("VCC leert per ruimte hoeveel vermogen de ruimte nodig heeft bij elke buitentemperatuur, uit rustige periodes van een half uur waarin de kamer stabiel is en er geen andere warmtebron is - alle apparaten in deze ruimte delen dezelfde geleerde cijfers. Kp bepaalt hoe sterk een tekort meteen bijstuurt; ki corrigeert trager na verloop van tijd.")}</p>
        ${roomBlock}
        ${entries.length > 1 || admin ? `<div class="card settings-cat"><h4>${t("Per apparaat")}</h4>${perDevice}</div>` : ""}
      </div>`;
  }

  _learningRoomBlock(room, state, REASONS) {
    const L = state.learner;
    if (!L) return `<p class="sub">${t("De lerende regelaar zit nog niet in deze versie.")}</p>`;
    const v = state.values || {};
    const sums = L.sums || {};
    const bands = Object.keys(sums).sort((a, b) => (a === "none" ? 1 : b === "none" ? -1 : Number(a) - Number(b)));
    const bandRows = bands.map((k) => {
      const [w, wq] = sums[k];
      const q = w > 0 ? wq / w : null;
      const label = k === "none" ? t("zonder buitentemperatuur") : T`${k} tot ${Number(k) + 2}°C buiten`;
      const value = k === "none" ? fmt(q, 0, "%") : `${fmt(q, 2)} %/°C`;
      return `<tr><td>${esc(label)}</td><td>${value}</td><td>${T`${fmt(w, 1)} periodes`}${fewPeriods(w) ? ` · <span class="sub">${t("weinig periodes")}</span>` : ""}</td></tr>`;
    }).join("");
    const admin = this._hass?.user?.is_admin;
    const confirming = this._confirmResetLearning === room.key;
    // Echte reset (twaalfde ronde, was een dode verwijzing): panel/reset_learning wist
    // het gedeelde Learner-object van de hele ruimte in één keer (room.py: alle apparaten
    // in een ruimte delen hetzelfde Learner-object) - geen browser-dialoog, bevestiging
    // hier in het paneel zelf, met wat precies verdwijnt en dat het niet terug te draaien
    // is. De kalibratie (per apparaat) blijft hierbuiten, zie _resetCalibration hieronder.
    const resetBlock = admin ? `<div class="reset-row">
        <p class="sub">${t("Wist het verliesgetal, kp/ki en alle verzamelde periodes voor deze hele ruimte (niet de kalibratie van losse apparaten). Niet ongedaan te maken - overweeg eerst een instellingen-backup (zie Instellingen) te downloaden.")}</p>
        <button type="button" class="chip chip-action danger" data-reset-learning="${esc(room.key)}">${confirming ? t("Zeker weten? Klik nogmaals om te wissen") : t("Geleerde waarden wissen")}</button>
      </div>` : "";
    return `<div class="room-chart">
        <div class="card">
          <h4>${t("Geleerd per buitentemperatuur")}</h4>
          <p class="sub">${T`${L.samples ?? 0} bruikbare periodes geleerd`} · ${esc(REASONS[L.last_reason] ?? L.last_reason ?? "–")}</p>
          <p class="sub">${t("kp (ingrijpfactor per °C tekort)")}: ${fmt(v.kp, 1, "%/°C")} · ${t("ki (trage correctie)")}: ${fmt(v.ki, 1, "%/°C/h")}</p>
          ${bandRows ? `<table class="sensor-table"><tr><th>${t("Buitentemperatuur")}</th><th>${t("Verliesgetal")}</th><th>${t("Periodes")}</th></tr>${bandRows}</table>`
            : `<p class="sub">${t("Nog niets geleerd; VCC gebruikt het startgetal.")}</p>`}
          ${this._skippedTable(L, REASONS)}
        </div>
        <div class="card">
          <h4>${t("Vermogen nodig per buitentemperatuur")}</h4>
          <div data-chart-box="loss-${esc(room.key)}">${this._lossChart(state, this._cw(`loss-${room.key}`))}</div>
        </div>
        ${resetBlock}
      </div>`;
  }

  // Overgeslagen periodes: poort van vcc-panel.js's eigen tabel - waarom een periode niet
  // meetelde voor het leren, aflopend op aantal. Alleen getoond als er iets te tonen is.
  _skippedTable(L, REASONS) {
    const rows = Object.entries(L.skipped || {}).sort((a, b) => b[1] - a[1])
      .map(([r, n]) => `<tr><td>${esc(REASONS[r] ?? r)}</td><td>${n}×</td></tr>`).join("");
    if (!rows) return "";
    return `<table class="sensor-table"><tr><th colspan="2">${t("Overgeslagen periodes")}</th></tr>${rows}</table>`;
  }

  // De verliesgetal-grafiek: letterlijke port van vcc-panel.js's eigen _lossChart - zelfde
  // assen, zelfde stippen-per-band, zelfde "nu"-lijn, maar met een vaste breedte in plaats van
  // this._chartWidth() (de dev-panel-cards zijn smaller dan vcc-panel.js's volle-breedte tabs).
  _lossChart(s, width = 320) {
    const L = s.learner || {}, sums = L.sums || {}, P = s.powers || {};
    const target = num(s.target) ?? 19, outNow = num(s.measurement?.outdoor_temperature);
    const bands = Object.entries(sums).filter(([k, v]) => k !== "none" && v && v[0] > 0).map(([k, [w, wq]]) => ({ b: Number(k), w, q: wq / w }));
    const tw = bands.reduce((a, x) => a + x.w, 0), tq = bands.reduce((a, x) => a + x.w * x.q, 0);
    const qAll = (tq + 0.5 * 4) / (tw + 0.5);
    // V31, variant A (24-12): as-titels in de grafiek zelf, en de uitleg eronder is een legenda.
    // De stip groeit met het aantal periodes (lossDotRadius); weinig periodes = stippellijn-ring.
    const W = Math.max(260, Math.min(560, width)), H = 214, Lm = 56, R = 12, Tm = 10, B = 54;
    const plotBottom = H - B;
    const x0 = -6, x1 = 18, x = (v) => Lm + (v - x0) / (x1 - x0) * (W - Lm - R), y = (v) => Tm + (100 - Math.max(0, Math.min(100, v))) / 100 * (plotBottom - Tm);
    let g = "";
    for (let v = 0; v <= 100; v += 25) g += `<line x1="${Lm}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--vcc-line, #444)"/><text x="${Lm - 6}" y="${y(v) + 4}" text-anchor="end" style="font-size:11px" fill="currentColor" fill-opacity="0.7">${v}%</text>`;
    for (let v = -6; v <= 18; v += 6) g += `<text x="${x(v)}" y="${plotBottom + 14}" text-anchor="middle" style="font-size:11px" fill="currentColor" fill-opacity="0.7">${v}°</text>`;
    g += `<text x="${(Lm + W - R) / 2}" y="${plotBottom + 28}" text-anchor="middle" style="font-size:11px" fill="currentColor" fill-opacity="0.8">${esc(t("buitentemperatuur (°C)"))}</text>`;
    g += `<text transform="translate(14 ${(Tm + plotBottom) / 2}) rotate(-90)" text-anchor="middle" style="font-size:11px" fill="currentColor" fill-opacity="0.8">${esc(t("% van High"))}</text>`;
    const stripY = plotBottom + 36;
    let cells = "";
    for (let b = -6; b < 18; b += 2) {
      const n = sums[String(b)]?.[0] || 0;
      cells += `<rect x="${x(b) + 1}" y="${stripY}" width="${x(b + 2) - x(b) - 2}" height="10" rx="2" fill="${n > 0.05 ? `color-mix(in srgb, var(--vcc-delivered) ${Math.round(Math.min(100, 25 + n * 12))}%, transparent)` : "var(--vcc-line, #444)"}"/>`;
    }
    const need = (q, v) => q * (target - v);
    const low = num(P.low) ?? 40;
    const dots = bands.map((d) => {
      const few = fewPeriods(d.w), r = lossDotRadius(d.w);
      const ring = few ? `<circle cx="${x(d.b + 1)}" cy="${y(need(d.q, d.b + 1))}" r="${r + 3}" fill="none" stroke="var(--vcc-delivered)" stroke-dasharray="2 2"/>` : "";
      return `${ring}<circle cx="${x(d.b + 1)}" cy="${y(need(d.q, d.b + 1))}" r="${r}" fill="var(--vcc-delivered)" fill-opacity="${few ? 0.4 : 0.85}" stroke="var(--card-background-color, #1b1b1b)" stroke-width="1.5"><title>${esc(T`${d.b} tot ${d.b + 2} °C buiten: ${fmt(d.q, 2)} %/°C uit ${fmt(d.w, 1)} periodes`)}${few ? esc(t(" · weinig periodes")) : ""}</title></circle>`;
    }).join("");
    const nowDot = outNow === null ? "" : `<line x1="${x(outNow)}" x2="${x(outNow)}" y1="${y(need(qAll, outNow))}" y2="${y(0)}" stroke="var(--vcc-room)" stroke-dasharray="3 3"/>
      <circle cx="${x(outNow)}" cy="${y(need(qAll, outNow))}" r="5" fill="var(--vcc-room)" stroke="var(--card-background-color, #1b1b1b)" stroke-width="1.5"/>`;
    return `<p class="sub">${T`Vermogen nodig om ${fmt(target, 1, " °C")} te houden, als deel van High, per buitentemperatuur (2 °C breed).`}</p>
      <svg width="100%" viewBox="0 0 ${W} ${H}" style="max-width:${W}px;display:block" role="img" aria-label="${esc(t("Vermogen nodig per buitentemperatuur"))}">${g}${cells}
        <line x1="${Lm}" x2="${W - R}" y1="${y(low)}" y2="${y(low)}" stroke="rgba(230,160,90,.9)" stroke-dasharray="4 4"/>
        <path d="M${x(x0)} ${y(need(4, x0))}L${x(x1)} ${y(need(4, x1))}" stroke="var(--secondary-text-color, #999)" stroke-width="1.2" stroke-dasharray="2 4"/>
        <path d="M${x(x0)} ${y(need(qAll, x0))}L${x(x1)} ${y(need(qAll, x1))}" stroke="var(--primary-text-color, #fff)" stroke-width="1.6"/>
        ${dots}${nowDot}</svg>
      ${lossLegend()}`;
  }

  // Stap C: per apparaat (gegroepeerd op entry_id, zodat de twee kranen van één cv_zone
  // samen één keer getoond worden) de sensorstatus, een eventuele kamersensor-override en
  // bestaande warnings - van panel/state, hetzelfde dat vcc-panel.js's this._state al gebruikt
  // (_sensorsTab daar). Alleen-lezen: bewerken van sensoren zit in Stap D (Instellingen).
  _sensorsBlock(room) {
    const devices = room.devices || [];
    if (!devices.length) return `<p class="block-body sub">${t("Geen apparaten in deze ruimte.")}</p>`;
    const byEntry = new Map();
    for (const d of devices) {
      if (!d.entry_id) continue;
      if (!byEntry.has(d.entry_id)) byEntry.set(d.entry_id, []);
      byEntry.get(d.entry_id).push(d.name);
    }
    const admin = this._hass?.user?.is_admin;
    return `<div class="block-body sensors-block">
        <p class="sub">${t("Sensoren laat zien welke kamer- en buitensensor VCC nu per apparaat gebruikt, en of er een waarschuwing is. Zonder kamersensor schat VCC de kamer uit de kachelmeting, min hoeveel de kachel zelf te warm meet.")}</p>
        <div class="device-stack">${[...byEntry.entries()].map(([entryId, names]) => this._sensorsForDevice(entryId, names.join(", "))).join("")}</div>
        ${admin ? `<div class="card settings-cat">
          <p class="sub">${t("Elke wijziging hier wordt meteen opgeslagen in de integratie-instellingen (dezelfde als via Configureren) en blijft bewaard na een herstart. De kachel herlaadt kort.")}</p>
          <button type="button" class="btn-pill" data-open-integration>${btnIcon("external")}${t("Integratie-instellingen openen")}</button>
        </div>` : ""}
      </div>`;
  }

  _sensorsForDevice(entryId, heading) {
    const state = this._deviceStates[entryId];
    if (!state) return `<div class="sensor-device"><h5>${esc(heading)}</h5><p class="sub">${t("Laden…")}</p></div>`;
    if (state.error) return `<div class="sensor-device"><h5>${esc(heading)}</h5><p class="sub">${T`Niet beschikbaar: ${esc(state.error)}`}</p></div>`;
    return `<div class="sensor-device"><h5>${esc(heading)}</h5>${this._sensorRows(state)}${this._hass?.user?.is_admin ? this._sensorEditor(entryId) : ""}</div>`;
  }

  // Stap 6c: kamersensoren toevoegen en verwijderen in het paneel, met dezelfde regels als de
  // wizard (roomSensorChoices: alleen temperatuursensoren uit deze ruimte of zonder ruimte,
  // geen buiten-/aanvoer-/retourtemperatuur, niet een die al bij een ander apparaat hoort).
  // Opslaan gaat via panel/set_room_setting (de lijst is van de ruimte, room_settings.py), dat
  // dubbele en gedeelde sensoren ook zelf weigert; meten gaat meteen verder met de nieuwe lijst.
  _sensorEditor(entryId) {
    const set = this._deviceSettings[entryId];
    const missing = this._allEntryIds().some((id) => !this._deviceSettings[id]);
    if (missing && !this._loadingAllSettings) {
      this._loadingAllSettings = true;
      this._ensureAllSettings().finally(() => { this._loadingAllSettings = false; });
    }
    if (!set || set.error) return "";
    const room = (this._rooms || []).find((r) => (r.devices || []).some((d) => d.entry_id === entryId));
    const states = this._hass?.states || {};
    const mine = (set.room_sensors || []).map((s) => s.entity_id);
    const sameRoom = new Set((room?.devices || []).map((d) => d.entry_id));
    const used = this._allEntryIds().filter((id) => id !== entryId && !sameRoom.has(id)).flatMap((id) => (this._deviceSettings[id]?.room_sensors || []).map((x) => x.entity_id));
    const { inRoom, others } = roomSensorChoices(room?.key ?? null, states, this._hass?.entities, this._hass?.devices, [...used, ...mine]);
    const name = (id) => esc(states[id]?.attributes?.friendly_name || id);
    const dis = this._sensorBusy ? "disabled" : "";
    const options = (ids) => ids.map((id) => `<option value="${esc(id)}">${name(id)}</option>`).join("");
    return `<div class="sensor-edit">
        ${mine.length ? `<div class="chip-row">${mine.map((id) => `<span class="chip sensor-chip">${name(id)}<button type="button" class="chip-x" ${dis}
            data-sensor-remove="${esc(entryId)}" data-sensor-id="${esc(id)}" aria-label="${esc(T`${states[id]?.attributes?.friendly_name || id} verwijderen`)}" title="${esc(t("Verwijderen"))}">×</button></span>`).join("")}</div>` : ""}
        ${inRoom.length || others.length ? `<div class="sensor-add">
          <select data-sensor-pick="${esc(entryId)}" aria-label="${esc(t("Kamersensor kiezen"))}" ${dis}>
            <option value="">${t("Kies een sensor…")}</option>
            ${inRoom.length ? `<optgroup label="${esc(t("In deze ruimte"))}">${options(inRoom)}</optgroup>` : ""}
            ${others.length ? `<optgroup label="${esc(t("Zonder ruimte"))}">${options(others)}</optgroup>` : ""}
          </select>
          <button type="button" class="btn-pill" data-sensor-add="${esc(entryId)}" ${dis}>${btnIcon("add")}${t("Sensor toevoegen")}</button></div>`
          : `<p class="sub">${t("Geen andere temperatuursensor in deze ruimte of zonder ruimte gevonden.")}</p>`}
        <p class="sub">${this._sensorBusy === entryId ? t("Opslaan…")
          : t("Alleen temperatuursensoren uit deze ruimte of zonder ruimte. De lijst geldt voor de hele ruimte.")}</p>
      </div>`;
  }

  async _changeRoomSensors(entryId, change) {
    const current = (this._deviceSettings[entryId]?.room_sensors || []).map((s) => ({ ...s }));
    this._sensorBusy = entryId;
    this._error = null;
    this._render();
    try {
      await this._hass.callWS({ type: `${DOMAIN}/panel/set_room_setting`, entry_id: entryId, key: "room_sensors", value: change(current) });
    } catch (err) {
      this._error = err?.message || String(err);
    }
    this._sensorBusy = null;
    this._forgetRoom(entryId);
    await Promise.all([this._refetchRooms(), this._ensureDeviceStates(), this._ensureDeviceSettings()]);
    this._render();
  }

  // Per-sensor meetwaarden + het gewogen/gebruikte resultaat, gedeeld door het Sensoren-
  // paneel en de Detailkaart-samenvatting (elfde ronde: "Beschikbaar/Niet beschikbaar"
  // zei niets, dit toont wat vcc-panel.js ook toont - naam, meetwaarde, correctie, telt
  // mee, status - plus de kamertemperatuur die VCC er zelf uit afleidt). Er bestaat geen
  // apart gewicht-per-sensor of afwijking-t.o.v.-gemiddelde-veld in panel/state (alleen
  // group_result.used/skipped) - dus niet verzonnen, alleen "telt mee: ja/nee" + status.
  _sensorRows(state) {
    const m = state.measurement || {};
    const sensors = state.room_sensors || [];
    const used = new Set(m.group_result?.used || []);
    const skipped = Object.fromEntries((m.group_result?.skipped || []).map((x) => (Array.isArray(x) ? x : [x, ""])));
    const SKIP = { "not included": t("telt niet mee"), "no value": t("geen waarde"), outlier: t("wijkt af, tijdelijk uitgesloten") };
    const rows = sensors.length ? sensors.map((s) => {
      const name = this._hass?.states?.[s.entity_id]?.attributes?.friendly_name || s.entity_id;
      const raw = Number(this._hass?.states?.[s.entity_id]?.state);
      const status = used.has(s.entity_id) ? t("gebruikt")
        : skipped[s.entity_id] !== undefined ? (SKIP[skipped[s.entity_id]] || skipped[s.entity_id] || t("niet gebruikt")) : "–";
      const corr = Number(s.correction) || 0;
      return `<tr><td>${esc(name)}</td><td>${Number.isFinite(raw) ? fmt(raw, 1, "°") : "–"}</td>
        <td>${corr ? fmt(corr, 1, "°") : "–"}</td><td>${s.include ? t("ja") : t("nee")}</td><td>${esc(status)}</td></tr>`;
    }).join("") : "";
    const warnings = (Array.isArray(m.warnings) ? m.warnings : []).map((w) => (typeof w === "string" ? { code: w } : w || {})).filter((w) => w.code);
    return `${sensors.length ? `<table class="sensor-table"><tr><th>${t("Sensor")}</th><th>${t("Waarde")}</th><th>${t("Correctie")}</th><th>${t("Telt mee")}</th><th>${t("Status")}</th></tr>${rows}</table>`
        : `<p class="sub">${t("Geen kamersensoren; VCC schat de kamer uit de kachelmeting.")}</p>`}
      <p class="sub">${sensors.length > 1 ? t("Gewogen kamertemperatuur") : t("Kamertemperatuur")}: ${fmt(m.room_temperature, 1, "°")} · ${t("buiten")}: ${fmt(m.outdoor_temperature, 1, "°")}${state.outdoor_entity ? ` (${esc(this._hass?.states?.[state.outdoor_entity]?.attributes?.friendly_name || state.outdoor_entity)})` : ""}</p>
      ${warnings.length ? `<div class="warnbox">${warnings.map((w) => `<p>⚠ ${esc(this._warnText(w))}</p>`).join("")}</div>` : ""}`;
  }

  // Alle 6 codes uit vcc-panel.js's _warnText zijn hier geport (fase 4e, pariteitsronde).
  _warnText(w) {
    const ent = w.entity_id ? (this._hass?.states?.[w.entity_id]?.attributes?.friendly_name || w.entity_id) : null;
    switch (w.code) {
      case "room_sensor_unavailable": return ent
        ? T`De kamersensor "${ent}" is onbeschikbaar of weg. VCC rekent nu met de kachelmeting min te warm gemeten, tot de sensor terug is.`
        : t("Een kamersensor is onbeschikbaar of weg. VCC rekent nu met de kachelmeting min te warm gemeten, tot de sensor terug is.");
      case "sensor_shared": return ent
        ? T`De kamersensor "${ent}" zit ook bij een andere kachel in een andere ruimte. Een sensor hoort bij één ruimte; haal hem bij een van beide weg.`
        : t("Een kamersensor zit ook bij een andere kachel in een andere ruimte. Een sensor hoort bij één ruimte; haal hem bij een van beide weg.");
      case "room_sensor_missing": return T`De kamersensor "${ent}" geeft nu geen waarde. VCC rekent met de andere sensoren, of met de kachelmeting als er geen andere is.`;
      case "reads_too_warm_often": return t("De kachel meet vaak veel te warm: het vangnet greep in of de correctie zat aan de grens.");
      case "learned_reads_too_warm": return T`VCC heeft geleerd dat de kachel op ${w.stage} ${fmt(w.learned, 1, " °C")} te warm meet, meer dan het maximum van ${fmt(w.maximum, 1, " °C")}. VCC trekt hooguit het maximum af, dus de kamer kan kouder blijven dan het doel. Een vaste tweede sensor lost dat op.`;
      case "safety_net_active": return t("Het vangnet is nu actief: de kachelmeting zit al op het doel.");
      default: return T`Melding: ${w.code}`;
    }
  }

  // Dezelfde verdieping-groepering als _grouped(), maar met de bovenste verdieping eerst
  // (aflopend op floor level) -- "Geen verdieping" (geen floor, dus geen level) blijft
  // achteraan, dat is geen echte verdieping maar de restgroep.
  _houseGroups() {
    const groups = this._grouped();
    const last = groups[groups.length - 1];
    const noFloor = last && last.level == null && last.name === "Geen verdieping" ? last : null;
    const floors = noFloor ? groups.slice(0, -1) : groups.slice();
    floors.reverse();
    return noFloor ? [...floors, noFloor] : floors;
  }

  // De CV-ketel/-regelaar (backend_kind "setpoint") ziet er bewust anders uit dan een
  // gewone ruimte-kaart: een ketel-silhouet met vlam (zelfde vlampad als vcc-panel.js's
  // ICONS.flame) naast een ronde thermostaat-wijzerplaat met de doeltemperatuur.
  _ketelIcon(x, topY, w, h, target, on) {
    const boilerW = w * 0.46;
    const dialCx = x + boilerW + 10 + (w - boilerW - 10) / 2;
    const dialCy = topY + h / 2;
    const dialR = Math.min(w - boilerW - 10, h) / 2 - 2;
    const flameColor = on ? colorVar("supply") : "var(--disabled-text-color, #888)";
    return `
      <rect x="${x}" y="${topY}" width="${boilerW}" height="${h}" rx="6" fill="${on ? "#5b5f66" : "#6b6e73"}" stroke="#3d4147"/>
      <g transform="translate(${x + boilerW / 2 - 9}, ${topY + h / 2 - 11}) scale(0.75)">
        <path d="M12 2c1.2 2.6-1.6 4-1.9 6.6-.2 1.7 1 2.9 2.4 2.5 1-.3 1.4-1.3 1.1-2.3 1.7 1 2.9 3 2.9 5.2a5 5 0 0 1-10 0c0-4.8 3.6-7.3 5.5-12Z" fill="${flameColor}"/>
      </g>
      <circle cx="${dialCx}" cy="${dialCy}" r="${dialR}" fill="#f4f0e8" stroke="#8a8378" stroke-width="1.6"/>
      <circle cx="${dialCx}" cy="${dialCy}" r="${dialR - 3.5}" fill="${on ? "#fde3cf" : "#ece7dc"}"/>
      <text x="${dialCx}" y="${dialCy + dialR * 0.3}" text-anchor="middle" font-size="${Math.max(9, dialR * 0.55)}" font-weight="600"
            fill="${on ? "#c0552a" : "#55504a"}">${target === null || target === undefined ? "–" : Math.round(target)}°</text>`;
  }

  // Meter-icoon voor de gas-/elektra-aansluiting-ankerkaarten (2026-12-16, vijfde ronde):
  // een lege wijzerplaat zonder aflezing - er zit nog geen functie achter, dus geen getal,
  // alleen het silhouet van een meter als visuele belofte dat hier straks een echte komt.
  // Met een fractie (0 tot 1, zie meterFraction) draait de naald mee: van linksonder (leeg) via boven
  // naar rechtsonder (vol). Zonder fractie blijft de lege wijzerplaat zoals hij was.
  _meterIcon(x, topY, size, color, fraction = null) {
    const cx = x + size / 2, cy = topY + size / 2, r = size / 2 - 2;
    let needle = `<line x1="${cx}" y1="${cy}" x2="${cx + r * 0.55}" y2="${cy - r * 0.35}" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`;
    if (fraction != null) {
      const a = (-135 + 270 * fraction) * Math.PI / 180;
      const nx = cx + Math.sin(a) * r * 0.6, ny = cy - Math.cos(a) * r * 0.6;
      needle = `<line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`;
    }
    return `
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="2"/>
      ${needle}
      <circle cx="${cx}" cy="${cy}" r="2" fill="${color}"/>`;
  }

  // Een echte kraan aan het eind van de tapwater-aftakking (2026-12-21, op verzoek van
  // de eigenaar: "teken een echte kraan"). Opnieuw getekend 2026-12-22: de eerste versie (een
  // bolletje met een L-buisje) las als een poppetje. Nu een klassieke kraan: een kraanhuis
  // vanaf de muur links, een handgreep bovenop, een uitloop die naar beneden buigt, en een
  // losse druppel eronder - zelfde tekenstijl (lijnen/vormen, geen afbeelding) als _meterIcon.
  _tapIcon(x, topY, size, color) {
    const X = (f) => (x + size * f).toFixed(1);
    const Y = (f) => (topY + size * f).toFixed(1);
    const u = (f) => (size * f).toFixed(1);
    return `
      <rect x="${X(0.28)}" y="${Y(0.04)}" width="${u(0.36)}" height="${u(0.09)}" rx="${u(0.045)}" fill="${color}"/>
      <rect x="${X(0.42)}" y="${Y(0.11)}" width="${u(0.08)}" height="${u(0.17)}" fill="${color}"/>
      <rect x="${X(0.02)}" y="${Y(0.27)}" width="${u(0.08)}" height="${u(0.24)}" rx="${u(0.02)}" fill="${color}"/>
      <rect x="${X(0.08)}" y="${Y(0.29)}" width="${u(0.62)}" height="${u(0.18)}" rx="${u(0.06)}" fill="${color}"/>
      <path d="M ${X(0.62)} ${Y(0.38)} H ${X(0.74)} Q ${X(0.84)} ${Y(0.38)} ${X(0.84)} ${Y(0.48)} V ${Y(0.6)}"
            fill="none" stroke="${color}" stroke-width="${u(0.16)}"/>
      <path d="M ${X(0.84)} ${Y(0.7)} Q ${X(0.93)} ${Y(0.84)} ${X(0.84)} ${Y(0.94)} Q ${X(0.75)} ${Y(0.84)} ${X(0.84)} ${Y(0.7)} Z"
            fill="${color}"/>`;
  }

  // Eurom-kaart in het Euroms-schema (_euromNetwork): geen radiator (dat is de CV), een
  // apparaat-silhouet met een stroom-symbool en een amberkleurige vulling naar vermogen% -
  // zelfde idee als _radiatorIcon's vulniveau, maar in de eigen Eurom-kleur.
  _euromIcon(x, topY, w, h, pct, on) {
    const bw = w * 0.6, bx = x + (w - bw) / 2, by = topY + 4, bh = h - 16;
    const frac = Math.max(0, Math.min(100, pct)) / 100;
    const fillH = bh * frac;
    // Radiatortje met warmtegolfjes i.p.v. een bliksem (2026-12-16, elfde ronde: een
    // bliksem op het apparaat zelf las als "stroom", niet als "dit verwarmt" - bliksem
    // blijft gereserveerd voor de echte elektra-aansluiting/-leiding). Zelfde tekening
    // als ICONS_SM.elecHeat, hier als losse paden omdat dit stuk al in een eigen
    // viewBox/transform tekent i.p.v. een los <svg>-element.
    // V38 (2026-12-23, eigenaar: wit icoon): aan staat het icoon wit op het paarse vlak;
    // het paarse icoon op dezelfde paarse vulling viel weg.
    const heatColor = on ? "#fff" : "#aaa";
    const scale = (Math.min(bw, bh) / 24) * 0.5;
    const iconX = bx + bw / 2 - 12 * scale, iconY = by + bh / 2 - 12 * scale;
    return `
      <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="6" fill="${on ? "#5b5f66" : "#6b6e73"}" stroke="#3d4147"/>
      ${frac > 0 ? `<rect x="${bx}" y="${by + bh - fillH}" width="${bw}" height="${fillH}" rx="6" fill="${colorVar("power")}" fill-opacity=".45"/>` : ""}
      <g transform="translate(${iconX},${iconY}) scale(${scale})">
        <path fill="none" stroke="${heatColor}" stroke-width="2" stroke-linecap="round" d="M6 20v-8a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v8M5 20h14M8 11V8M12 11V8M16 11V8"/>
        <path fill="none" stroke="${heatColor}" stroke-width="1.8" stroke-linecap="round" d="M7 5.5c.7-.8.7-1.7 0-2.5M12 5.5c.7-.8.7-1.7 0-2.5M17 5.5c.7-.8.7-1.7 0-2.5"/>
      </g>`;
  }

  // Huis-overzicht. Twee aanpassingen op de eerdere opzet:
  //
  // 1. De CV-ketel/-regelaar (backend_kind "setpoint") staat niet meer tussen de gewone
  // ruimte-kaarten. Dat was de Area-regel (zie room_area/panel_data.py); deze ene kaart is
  // daar nu bewust van losgemaakt: hij staat altijd vast linksboven, los van elke ruimte of
  // verdieping, en de aanvoer/retour-hoofdleiding begint daar en loopt naar beneden de
  // verdiepingen in. Hij is dus géén onderdeel meer van _houseGroups()'s rijen.
  //
  // 2. De verticale hoofdleiding mag niet verdwijnen als een verdieping wordt ingeklapt.
  // Daarom tekent elke "rij" (het ketelblok, elke los verbindingsstuk tussen twee
  // verdiepingen, elke verdiepingkop en -- alleen als die verdieping open staat -- de
  // bijbehorende ruimte-kaarten) zijn EIGEN volledige-breedte SVG met zijn eigen stukje
  // leiding erin, in plaats van dat de leiding binnen een <details> zit die kan inklappen.
  // Het losse verbindingsstuk tussen twee verdiepingen (en van de ketel naar de eerste
  // verdieping) staat hier helemaal buiten het in/uitklappen om, en blijft dus altijd staan.
  //
  // TIJDELIJKE AANNAME: de aanvoerleiding kleurt op basis van de cumulatieve demand_percent
  // die ruimtes onderweg al "afnemen" (heet/rood vlak bij de ketel, kouder na elke aftakking)
  // -- dit is geen gemeten aanvoertemperatuur, want die hardware (OpenTherm) bestaat nog niet.
  // Zodra fase 6 een echte aanvoer/retour-meting toevoegt, vervangt die 1-op-1 deze aanname op
  // precies dezelfde plek (dezelfde segmenten, nu met een gemeten in plaats van afgeleide kleur).
  // De retourleiding blijft bewust kalm/egaal (komt sowieso al afgekoeld terug).
  // minWidth (2026-12-16, zesde ronde correctie): CV en Euroms staan nu in één kaart en
  // moeten exact dezelfde schaal gebruiken (zelfde kaartgrootte/leidingdikte/lettergrootte),
  // ook al heeft de CV meer ruimtes dan Euroms-apparaten. Zonder dit kreeg elke SVG zijn eigen
  // viewBox-breedte en stretchte width:100% die onafhankelijk naar dezelfde kolombreedte - dan
  // schaalt het schema met de meeste kaarten juist kleiner (meer inhoud in dezelfde breedte)
  // en het schema met de minste kaarten juist groter. _houseOverviewBody geeft nu aan beide
  // dezelfde minWidth (de grootste van de twee natuurlijke breedtes) zodat de viewBox-breedte
  // - en dus de pixel-schaal na width:100% - identiek is.
  _houseNetwork(minWidth) {
    const cardW = 150;
    const cardH = 134;
    const colGap = 22;
    const colWidth = cardW + colGap;
    const maxCols = 4;
    const riserGap = 16; // tussen aanvoer- en retourlijn van de hoofdleiding
    // Afstand tussen aanvoer en retour in elke aftakking (horizontaal naar een rij
    // ruimtes, verticaal naar een ruimtekaart) en sinds 2026-12-22 ook in de elleboog
    // bij de ketel - op verzoek van de eigenaar overal dezelfde tussenafstand.
    const branchGap = riserGap / 2;
    const riserX = 14;
    const cardsX = riserX + riserGap + 36;
    const branchY = 20;
    const subRowH = 160;
    const headerH = 40;
    const connectorH = 22;
    // 2026-12-21, op verzoek van de eigenaar: de CV-leidingen kleuren op de echte
    // aanvoer-/retourtemperatuur (huis-energiesensoren), in plaats van een vaste
    // rood/blauwe kleur - en grijs zolang er geen sensor is ingesteld/gemeten, niet
    // verzinnen. De geometrie (buildRiserSegments, vcc-pipes.js) verandert hierdoor niet,
    // alleen de stroke-kleur van dezelfde lijnen.
    const greyPipe = "var(--secondary-text-color, #888)";
    const snapshot = this._house?.energy_snapshot;
    const pipeTempColor = (tempC, warmHue) => {
      if (tempC == null) return greyPipe;
      const f = Math.max(0, Math.min(1, (tempC - 20) / 50)); // 20-70°C, zelfde bereik als CV-aanvoer
      return `hsl(${warmHue}, 75%, ${50 - f * 15}%)`;
    };
    const supplyBase = pipeTempColor(snapshot?.supply_temp, 4); // rood-hue, zoals _flowColor
    const returnColor = pipeTempColor(snapshot?.return_temp, 210); // blauw-hue
    // Geel/amber voor gas (vrijgekomen nu de stroomleiding paars is, zie
    // _euromNetwork) - bevestigd kleurenschema van de eigenaar, 2026-12-21.
    const gasColor = colorVar("gas");
    // Lichtblauw voor de tapwater-aftakking (bevestigd kleurenschema, "Waterverbruik:
    // Blauw" uit de tabel van de eigenaar, 2026-12-21).
    const tapColor = "#3B82F6";
    const barH = 6;

    // De ketel/regelaar eruit halen -- zie punt 1 hierboven. Een verdieping die daardoor
    // leeg blijft (zoals hier "Geen verdieping", dat alleen de ketel-entiteit bevatte) wordt
    // niet meer als eigen blok getoond.
    // 2026-12-23 (de eigenaar, OpenTherm op huisniveau): alleen ruimtes met een CV-kraan of
    // CV-thermostaat (cvRooms), en de ketelrij komt van het huis (boilerSummary), niet van
    // een CV-thermostaat in VCC - die is nu een gewone ruimte in het netwerk.
    const boiler = boilerSummary(this._house, this._hass?.states, this._rooms);
    const groups = this._houseGroups()
      .map((g) => ({ ...g, rooms: cvRooms(g.rooms) }))
      .filter((g) => g.rooms.length > 0);

    const flatRooms = groups.flatMap((g) => g.rooms);
    const totalDemand = flatRooms.reduce((s, r) => s + (Number(r.demand_percent) || 0), 0);
    let cumulative = 0;
    const fractionBefore = new Map();
    for (const r of flatRooms) {
      fractionBefore.set(r.key, totalDemand > 0 ? cumulative / totalDemand : 0);
      cumulative += Number(r.demand_percent) || 0;
    }
    // De ketel is zelf het beginpunt (fractie 0, het felste/heetste rood); elke verdieping
    // komt binnen op de fractie van zijn eerste ruimte (of 0 voor de allereerste).
    const floorFraction = (group) => fractionBefore.get(group.rooms[0]?.key) ?? 0;

    let width = Math.max(350, minWidth || 0);
    for (const group of groups) {
      const cols = Math.min(group.rooms.length, maxCols);
      width = Math.max(width, cardsX + cols * colWidth - colGap + 16);
    }
    // De ketelrij zelf (gaskaart links, ketelkaart, kraan rechts) heeft op smalle
    // schermen ook ruimte nodig - anders zou de kraan rechts buiten de viewBox vallen.
    if (boiler.present) width = Math.max(width, riserX + 144 + 190 + 16 + 120 + 16);
    // De viewBox zelf (width) blijft de vaste coördinatenruimte voor de kaarten; het
    // rechterpaneel is nu breder dan vroeger (2026-12-16, derde ronde: "piepklein met veel
    // lege ruimte ernaast"), dus displayWidth geeft de SVG's ruimte om evenredig mee te
    // schalen met width:100% i.p.v. vast te blijven staan op hun eigen inhoudsbreedte.
    const displayWidth = width + 220;

    const pipeRow = (height, color) => `
      <svg viewBox="0 0 ${width} ${height}" width="100%" style="max-width:${displayWidth}px;display:block">
        <line x1="${riserX}" y1="0" x2="${riserX}" y2="${height}" stroke="${color}" stroke-width="4" stroke-linecap="round"/>
        <line x1="${riserX + riserGap}" y1="0" x2="${riserX + riserGap}" y2="${height}" stroke="${returnColor}" stroke-width="3" opacity="0.8" stroke-linecap="round"/>
      </svg>`;

    // Eén sectie per verdieping, met precies de informatie die buildRiserSegments nodig
    // heeft (zie vcc-pipes.js) om te bepalen waar de leiding doorloopt en waar hij stopt --
    // dat is geen gok meer per sectie tijdens het tekenen, maar het resultaat van die ene,
    // los geteste functie.
    // Radiatoren per kaart (V37, 24-12): twee naast elkaar op het gewone formaat; de derde en
    // volgende komen op een tweede rij binnen dezelfde ruimtekaart, die dan hoger wordt.
    const RAD_PER_ROW = 2;
    const RAD_ROW_H = 64;
    const roomItems = (room) => Math.max(1, (room.devices || []).filter((d) => d.backend_kind === "cv_zone" || d.backend_kind === "setpoint").length)
      + noValveRadiators(room).length;
    const roomExtra = (room) => (Math.ceil(roomItems(room) / RAD_PER_ROW) - 1) * RAD_ROW_H;
    const sections = groups.map((group) => {
      const subRows = Math.ceil(group.rooms.length / maxCols);
      // Een rij ruimtes is zo hoog als de hoogste kaart in die rij.
      const rowHeights = Array.from({ length: subRows }, (_, s) =>
        subRowH + Math.max(0, ...group.rooms.slice(s * maxCols, (s + 1) * maxCols).map(roomExtra)));
      const subOffsets = rowHeights.map((_, s) => rowHeights.slice(0, s).reduce((a, b) => a + b, 0));
      const total = rowHeights.reduce((a, b) => a + b, 0);
      return {
        group,
        open: !this._collapsedFloors.has(group.name),
        subRows,
        subOffsets,
        bodyHeight: branchY + total + 10,
        lastBranchY: branchY + subOffsets[subRows - 1],
      };
    });
    const segments = buildRiserSegments(
      sections.map((s) => ({ open: s.open, bodyHeight: s.bodyHeight, lastBranchY: s.lastBranchY })),
      { headerHeight: headerH, connectorHeight: connectorH },
    );

    const rows = [];

    if (boiler.present) {
      const on = boiler.on === true;
      // Infoblok (2026-12-21, naar het voorbeeld van de eigenaar: een OpenTherm Gateway-
      // dashboard, maar in VCC's eigen kaartstijl, geen letterlijke kopie). Sinds 2026-12-23
      // komt alles uit het huis (boilerSummary): naam en aanvoerdoel van de SAT-regeling,
      // status van vlam/CV actief/SAT; "–" waar niets gekoppeld is, nooit verzonnen.
      const stat = (x, y, label, value) => `
          <text x="${x}" y="${y}" fill="var(--secondary-text-color)" font-size="8" letter-spacing="0.02em">${esc(label)}</text>
          <text x="${x}" y="${y + 13}" fill="var(--primary-text-color)" font-size="12" font-weight="600">${esc(value)}</text>`;
      const cardH = 142; // hoogte van de ketel-/gaskaarten zelf, ongewijzigd
      // 2026-12-22, op verzoek van de eigenaar ("de schuine cv leiding staat te dicht op
      // elkaar"): meer verticale ruimte voor het schuine stuk (was 16px, nu 30px) en de
      // retourlijn krijgt daar een ruimere horizontale afstand (36 i.p.v. riserGap) die
      // precies op riserX + riserGap uitkomt tegen de tijd dat hij de rij verlaat - een
      // rechte lijn zou hier het mooist zijn, maar riserX moet exact gelijk blijven aan
      // elke andere rij (buildRiserSegments, floor-rijen, ruimtekaarten - niets daarvan is
      // aangeraakt), dus dit korte schuine stuk blijft nodig zolang de ketelkaart opschuift
      // voor de gaskaart links ervan.
      // 2026-12-22, op verzoek van de eigenaar (geschetst in groen: haakse lijnen i.p.v.
      // schuin, elk in zijn eigen kleur, en de kraan als een echt vakje): de CV-aanvoer/
      // retour lopen nu met een rechte hoek (omlaag, naar links, omlaag) i.p.v. een schuin
      // stuk - daardoor blijven ze overal exact riserGap (16) uit elkaar, zelfs in de hoek,
      // in plaats van de eerdere benadering met een extra ruime afstand. De rest van het
      // Huis-netwerk (elke floor-rij, elke ruimtekaart, buildRiserSegments) gebruikt
      // riserX/width zoals voorheen, geen van die code is aangeraakt.
      const ketelH = cardH + 40;
      const elbowY = cardH + 10; // hoogte van aanvoer's horizontale stuk
      const retourElbowY = elbowY + branchGap; // retour ligt hier ECHT lager (niet x-verschoven), anders vallen beide lijnen in het horizontale stuk samen; zelfde afstand als de aftakkingen naar de ruimtes
      const kx = riserX + 144; // ketelkaart schuift hiermee op, maakt ruimte voor de gaskaart
      const tapCardX = kx + 190 + 16; // vakje voor de kraan rechts van de ketelkaart
      const tapCardW = 120;
      rows.push(`
        <svg viewBox="0 0 ${width} ${ketelH}" width="100%" style="max-width:${displayWidth}px;display:block" class="ketel-row">
          <path d="M ${kx} ${cardH} L ${kx} ${elbowY} L ${riserX} ${elbowY} L ${riserX} ${ketelH}"
                fill="none" stroke="${this._flowColor(0)}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
          <path d="M ${kx + branchGap} ${cardH} L ${kx + branchGap} ${retourElbowY} L ${riserX + riserGap} ${retourElbowY} L ${riserX + riserGap} ${ketelH}"
                fill="none" stroke="${returnColor}" stroke-width="3" opacity="0.8" stroke-linejoin="round" stroke-linecap="round"/>
          <rect x="${kx - 6}" y="0" width="190" height="${cardH}" rx="10" style="cursor:pointer"
                data-house-open="cv" fill="var(--card-background-color, #fff)" stroke="${supplyBase}" stroke-width="2"><title>${esc(t("Details"))}</title></rect>
          <text x="${kx + 6}" y="15" fill="${supplyBase}" font-size="9" font-weight="700" letter-spacing="0.03em">${esc(t("CV-KETEL + REGELAAR"))}</text>
          <text x="${kx + 6}" y="29" fill="var(--primary-text-color)" font-size="12" font-weight="600">${esc(boiler.name ?? t("CV-ketel"))}</text>
          ${this._ketelIcon(kx + 6, 36, 170, 38, boiler.target, on)}
          ${stat(kx + 6, 92, t("Status"), boiler.on == null ? "–" : on ? t("Aan") : t("Uit"))}
          ${stat(kx + 56, 92, t("Aanvoerdoel"), boiler.target == null ? "–" : `${Math.round(boiler.target)}°`)}
          ${stat(kx + 106, 92, t("Modulatie"), (() => {
            const ms = this._house?.boiler?.modulation ? this._hass?.states?.[this._house.boiler.modulation] : null;
            const v = ms ? Number(ms.state) : NaN;
            return Number.isFinite(v) ? `${Math.round(v)}%` : "–";
          })())}
          ${stat(kx + 6, 118, t("Aanvoer"), snapshot?.supply_temp == null ? "–" : `${snapshot.supply_temp.toFixed(1)}°`)}
          ${stat(kx + 56, 118, t("Retour"), snapshot?.return_temp == null ? "–" : `${snapshot.return_temp.toFixed(1)}°`)}
          ${stat(kx + 106, 118, t("Gas (verwarmen)"), snapshot?.gas_split?.gas_for_heating == null ? "–" : `${snapshot.gas_split.gas_for_heating.toFixed(2)} m³/h`)}
          <rect x="8" y="0" width="128" height="${cardH}" rx="10" style="cursor:pointer"
                data-house-open="gas" fill="var(--card-background-color, #fff)" stroke="${gasColor}" stroke-width="2"><title>${esc(t("Details"))}</title></rect>
          <text x="18" y="15" fill="${gasColor}" font-size="9" font-weight="700" letter-spacing="0.03em">${esc(t("GAS-AANSLUITING"))}</text>
          <text x="18" y="29" fill="var(--secondary-text-color)" font-size="10">${snapshot?.gas_rate == null ? esc(this._house?.gas_sensor ? "–" : t("Niet gekoppeld")) : `${esc(snapshot.gas_rate.toFixed(2))} ${esc(this._hass?.states?.[this._house?.gas_sensor]?.attributes?.unit_of_measurement || "")}`}</text>
          ${this._meterIcon(18, 38, 36, gasColor, meterFraction(snapshot?.gas_rate, this._house?.gas_max_m3h))}
          <path d="M 136 60 L ${kx - 6} 60"
                fill="none" stroke="${gasColor}" stroke-width="4" stroke-linecap="round"/>
          <path d="M ${kx + 184} 60 L ${tapCardX} 60"
                fill="none" stroke="${tapColor}" stroke-width="3" stroke-linecap="round"/>
          <rect x="${tapCardX}" y="0" width="${tapCardW}" height="${cardH}" rx="10" style="cursor:pointer"
                data-house-open="tapwater" fill="var(--card-background-color, #fff)" stroke="${tapColor}" stroke-width="2"><title>${esc(t("Details"))}</title></rect>
          <text x="${tapCardX + 10}" y="15" fill="${tapColor}" font-size="9" font-weight="700" letter-spacing="0.03em">${esc(t("TAPWATER"))}</text>
          <text x="${tapCardX + 10}" y="29" fill="var(--secondary-text-color)" font-size="10">${snapshot?.hot_water_flow == null ? esc(this._house?.hot_water_flow_sensor ? "–" : t("Niet gekoppeld")) : `${esc(snapshot.hot_water_flow.toFixed(1))} ${esc(this._hass?.states?.[this._house?.hot_water_flow_sensor]?.attributes?.unit_of_measurement || "l/min")}`}</text>
          ${this._tapIcon(tapCardX + 10, 38, 36, tapColor)}
          ${stat(tapCardX + 10, 92, t("Gas (tapwater)"), snapshot?.gas_split?.gas_for_hot_water == null ? "–" : `${snapshot.gas_split.gas_for_hot_water.toFixed(2)} m³/h`)}
        </svg>`);
      if (sections.length) rows.push(pipeRow(connectorH, this._flowColor(floorFraction(groups[0]))));
    }
    if (!groups.length) {
      // Alleen de ketel gekoppeld (OpenTherm/SAT op huisniveau), nog geen CV-ruimte in VCC.
      rows.push(`<p class="sub">${t("Nog geen CV-ruimtes: voeg een CV-kraan of CV-thermostaat toe met Apparaat toevoegen.")}</p>`);
    }

    for (const seg of segments) {
      const section = sections[seg.section];
      const group = section.group;
      const floorColor = this._flowColor(floorFraction(group));

      if (seg.part === "header") {
        const collapsed = !section.open;
        rows.push(`<div data-floor-toggle="${esc(group.name)}" class="floor-head">
            <svg viewBox="0 0 ${width} ${seg.height}" width="100%" style="max-width:${displayWidth}px;display:block">
              <line x1="${riserX}" y1="0" x2="${riserX}" y2="${seg.height}" stroke="${floorColor}" stroke-width="4" stroke-linecap="round"/>
              <line x1="${riserX + riserGap}" y1="0" x2="${riserX + riserGap}" y2="${seg.height}" stroke="${returnColor}" stroke-width="3" opacity="0.8" stroke-linecap="round"/>
              <g transform="translate(${cardsX - 20}, ${seg.height / 2 - 8})">${this._houseIcon(0, 0, "var(--secondary-text-color)")}</g>
              <text x="${cardsX + 2}" y="${seg.height / 2 + 5}" fill="var(--primary-text-color)" font-size="13" font-weight="600">${esc(t(group.name))}</text>
              <text x="${width - 18}" y="${seg.height / 2 + 5}" text-anchor="middle" fill="var(--secondary-text-color)" font-size="12">${collapsed ? "▸" : "▾"}</text>
            </svg>
          </div>`);
      } else if (seg.part === "body") {
        const n = group.rooms.length;
        let cardsSvg = "";
        let aanvoerPath = `M ${riserX} 0 L ${riserX} ${branchY}`;
        let retourPath = `M ${riserX + riserGap} 0 L ${riserX + riserGap} ${branchY + branchGap}`;

        group.rooms.forEach((r, i) => {
          const subRow = Math.floor(i / maxCols);
          const col = i % maxCols;
          const rowBranchY = branchY + section.subOffsets[subRow];
          const x = cardsX + col * colWidth;
          const cardY = rowBranchY + 14;
          const colsInRow = Math.min(n - subRow * maxCols, maxCols);

          const demand = Math.max(0, Math.min(100, Number(r.demand_percent) || 0));
          const expected = Number(r.expected_demand_percent) || 0;
          const waiting = demand === 0 && expected > 0;
          const on = demand > 0;
          const incoming = this._flowColor(fractionBefore.get(r.key) ?? floorColor);
          const dash = waiting ? `stroke-dasharray="4 4"` : "";

          if (col === 0) {
            const rowRightX = cardsX + colsInRow * colWidth - colGap;
            if (subRow > 0) {
              // Eén doorlopend path, inclusief de knik naar de volgende sub-rij kaarten --
              // geen los lijnstuk dat toevallig op dezelfde plek eindigt.
              aanvoerPath += ` L ${riserX} ${rowBranchY}`;
              retourPath += ` L ${riserX + riserGap} ${rowBranchY + branchGap}`;
            }
            aanvoerPath += ` L ${rowRightX} ${rowBranchY}`;
            retourPath += ` L ${rowRightX} ${rowBranchY + branchGap}`;
          }

          const statusText = waiting
            ? T`${fmt(expected, 0, "%")} verwacht`
            : (r.current_temperature === null || r.current_temperature === undefined
                ? t("Onbekend")
                : `${fmt(r.current_temperature, 1, "°")} → ${r.target_temperature == null ? "–" : Math.round(r.target_temperature) + "°"}`);
          const barX = x + 11;
          const barW = cardW - 22;
          const roomH = cardH + roomExtra(r);
          const barY = cardY + roomH - 16;

          cardsSvg += `
            <g data-room="${esc(r.key)}" class="svg-room" style="cursor:pointer" role="button" tabindex="0" aria-label="${esc(this._roomSpoken(r))}">
              <g opacity="${waiting ? 0.65 : 1}">
              <line x1="${x + 8}" y1="${rowBranchY}" x2="${x + 8}" y2="${cardY}" stroke="${incoming}" stroke-width="2.5" ${dash}/>
              <line x1="${x + 8 + branchGap}" y1="${rowBranchY + branchGap}" x2="${x + 8 + branchGap}" y2="${cardY}" stroke="${returnColor}" stroke-width="2" opacity="0.7"/>
              </g>
              <rect x="${x}" y="${cardY}" width="${cardW}" height="${roomH}" rx="10"
                    fill="var(--card-background-color, #fff)" stroke="var(--divider-color, #ccc)"/>
              <text x="${x + cardW / 2}" y="${cardY + 18}" text-anchor="middle" fill="var(--primary-text-color)" font-size="12" font-weight="600">${esc(r.name ?? r.key ?? "–")}</text>
              <text x="${x + cardW / 2}" y="${cardY + 33}" text-anchor="middle" fill="var(--secondary-text-color)" font-size="11">${esc(statusText)}</text>
              ${this._roomRadiators(r, x, cardY, demand, on, cardW)}
              <text x="${x + 8}" y="${cardY + roomH - 22}" fill="${waiting ? "var(--secondary-text-color)" : supplyBase}" font-size="11" font-weight="600">${fmt(demand, 0, "%")}</text>
              <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="3" fill="var(--divider-color, #ddd)"/>
              <rect x="${barX}" y="${barY}" width="${barW * demand / 100}" height="${barH}" rx="3" fill="${supplyBase}"/>
            </g>`;
        });

        // De leiding binnen dit blok loopt precies zo ver als buildRiserSegments besliste:
        // tot de onderkant van het blok voor elke niet-laatste sectie (zodat hij zonder gat
        // overgaat in het verbindingsstukje hierna), of tot de laatste aftakking zelf voor
        // de allerlaatste sectie (geen leiding voorbij het laatste apparaat).
        aanvoerPath += ` M ${riserX} ${section.lastBranchY} L ${riserX} ${seg.height}`;
        retourPath += ` M ${riserX + riserGap} ${section.lastBranchY + branchGap} L ${riserX + riserGap} ${seg.height}`;

        rows.push(`<svg viewBox="0 0 ${width} ${section.bodyHeight}" width="100%" style="max-width:${displayWidth}px;display:block">
            <path d="${aanvoerPath}" fill="none" stroke="${floorColor}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
            <path d="${retourPath}" fill="none" stroke="${returnColor}" stroke-width="3" opacity="0.8" stroke-linejoin="round" stroke-linecap="round"/>
            ${cardsSvg}
          </svg>`);
      } else if (seg.part === "connector") {
        const nextColor = this._flowColor(floorFraction(sections[seg.section + 1].group));
        rows.push(pipeRow(seg.height, nextColor));
      }
    }

    return `<div class="network">${rows.join("")}</div>`;
  }

  // Euroms-schema (2026-12-16, vijfde ronde): dezelfde opzet en verhoudingen als het
  // CV-schema hierboven (_houseNetwork), inclusief dezelfde geteste geometrie-functie
  // (buildRiserSegments) - maar dan voor de elektrische kachels, met één amberkleurige
  // elektra-leiding i.p.v. de rood/blauwe CV-aanvoer/retour (elektriciteit heeft geen apart
  // "retour"-stuk zoals een radiatorkraan). Eén kaart per Eurom-apparaat (niet per ruimte -
  // een ruimte kan er meerdere hebben), met naam, ruimte, stand en vermogen uit echte data.
  // Linksboven staat, net als de ketel bij de CV, het ankerpunt: de elektra-aansluiting.
  // minWidth: zie de toelichting bij _houseNetwork hierboven - zelfde reden, zelfde mechanisme.
  _euromNetwork(minWidth) {
    const cardW = 150;
    const cardH = 134;
    const colGap = 22;
    const colWidth = cardW + colGap;
    const maxCols = 4;
    const riserX = 14;
    const cardsX = riserX + 36;
    const branchY = 20;
    const subRowH = 160;
    const headerH = 40;
    const connectorH = 22;
    // Paars i.p.v. geel (bevestigd door de eigenaar 2026-12-21): onderscheidt zich van
    // zowel de rode CV-aanvoer als de toekomstige gele gasleiding (zie
    // docs/design/cv-ketelsturing-opentherm.md, "Huis-overzicht-tekening").
    const elecColor = colorVar("power");
    const barH = 6;

    const groups = this._houseGroups()
      .map((g) => ({ ...g, items: g.rooms.flatMap((r) => (r.devices || [])
        .filter((d) => d.backend_kind === "stage")
        .map((d) => ({ ...d, roomName: r.name, roomKey: r.key }))) }))
      .filter((g) => g.items.length > 0);

    let width = Math.max(260, minWidth || 0);
    for (const group of groups) {
      const cols = Math.min(group.items.length, maxCols);
      width = Math.max(width, cardsX + cols * colWidth - colGap + 16);
    }
    const displayWidth = width + 220;

    const pipeRow = (height) => `
      <svg viewBox="0 0 ${width} ${height}" width="100%" style="max-width:${displayWidth}px;display:block">
        <line x1="${riserX}" y1="0" x2="${riserX}" y2="${height}" stroke="${elecColor}" stroke-width="4" stroke-linecap="round"/>
      </svg>`;

    const sections = groups.map((group) => {
      const subRows = Math.ceil(group.items.length / maxCols);
      return {
        group,
        open: !this._collapsedFloors.has(`eurom-${group.name}`),
        subRows,
        bodyHeight: branchY + subRows * subRowH + 10,
        lastBranchY: branchY + (subRows - 1) * subRowH,
      };
    });
    const segments = buildRiserSegments(
      sections.map((s) => ({ open: s.open, bodyHeight: s.bodyHeight, lastBranchY: s.lastBranchY })),
      { headerHeight: headerH, connectorHeight: connectorH },
    );

    const rows = [];
    const anchorH = 96;
    rows.push(`
      <svg class="click-card" viewBox="0 0 ${width} ${anchorH}" width="100%" style="max-width:${displayWidth}px;display:block">
        <line x1="${riserX}" y1="${anchorH - 18}" x2="${riserX}" y2="${anchorH}" stroke="${elecColor}" stroke-width="4" stroke-linecap="round"/>
        <rect x="${riserX - 6}" y="0" width="190" height="${anchorH - 18}" rx="10" style="cursor:pointer" data-house-open="p1"
              fill="var(--card-background-color, #fff)" stroke="${elecColor}" stroke-width="2"><title>${esc(t("Details"))}</title></rect>
        <text x="${riserX + 6}" y="15" fill="${elecColor}" font-size="9" font-weight="700" letter-spacing="0.03em">${esc(t("ELEKTRA-AANSLUITING"))}</text>
        <text x="${riserX + 6}" y="29" fill="var(--primary-text-color)" font-size="10">${this._house?.energy_snapshot?.p1_power == null ? esc(this._house?.p1_power_sensor ? "–" : t("Niet gekoppeld")) : `${esc(Math.round(this._house.energy_snapshot.p1_power))} ${esc(this._hass?.states?.[this._house?.p1_power_sensor]?.attributes?.unit_of_measurement || "W")}`}</text>
        ${this._meterIcon(riserX + 6, 36, 36, elecColor, meterFraction(this._house?.energy_snapshot?.p1_power, this._house?.max_power_watts))}
      </svg>`);
    if (sections.length) {
      rows.push(this._electricCard(displayWidth, width, elecColor, riserX, cardsX));
      rows.push(pipeRow(connectorH));
    }

    if (!groups.length) {
      rows.push(`<p class="sub">${t("Geen elektrische kachels gevonden.")}</p>`);
      return `<div class="network">${rows.join("")}</div>`;
    }

    for (const seg of segments) {
      const section = sections[seg.section];
      const group = section.group;

      if (seg.part === "header") {
        const collapsed = !section.open;
        rows.push(`<div data-eurom-floor-toggle="${esc(group.name)}" class="floor-head">
            <svg viewBox="0 0 ${width} ${seg.height}" width="100%" style="max-width:${displayWidth}px;display:block">
              <line x1="${riserX}" y1="0" x2="${riserX}" y2="${seg.height}" stroke="${elecColor}" stroke-width="4" stroke-linecap="round"/>
              <g transform="translate(${cardsX - 20}, ${seg.height / 2 - 8})">${this._houseIcon(0, 0, "var(--secondary-text-color)")}</g>
              <text x="${cardsX + 2}" y="${seg.height / 2 + 5}" fill="var(--primary-text-color)" font-size="13" font-weight="600">${esc(t(group.name))}</text>
              <text x="${width - 18}" y="${seg.height / 2 + 5}" text-anchor="middle" fill="var(--secondary-text-color)" font-size="12">${collapsed ? "▸" : "▾"}</text>
            </svg>
          </div>`);
      } else if (seg.part === "body") {
        const n = group.items.length;
        let cardsSvg = "";
        let linePath = `M ${riserX} 0 L ${riserX} ${branchY}`;

        group.items.forEach((d, i) => {
          const subRow = Math.floor(i / maxCols);
          const col = i % maxCols;
          const rowBranchY = subRow === 0 ? branchY : branchY + subRow * subRowH;
          const x = cardsX + col * colWidth;
          const cardY = rowBranchY + 14;
          const colsInRow = Math.min(n - subRow * maxCols, maxCols);

          const stand = d.actual_power || "off";
          const on = stand !== "off";
          const pct = stand === "high" ? 100
            : stand === "medium" ? (Number(d.power_medium) || STAGE_PCT.medium)
            : stand === "low" ? (Number(d.power_low) || STAGE_PCT.low) : 0;

          if (col === 0) {
            const rowRightX = cardsX + colsInRow * colWidth - colGap;
            if (subRow > 0) linePath += ` L ${riserX} ${rowBranchY}`;
            linePath += ` L ${rowRightX} ${rowBranchY}`;
          }

          const barX = x + 11;
          const barW = cardW - 22;
          const barY = cardY + cardH - 16;

          cardsSvg += `
            <g data-room="${esc(d.roomKey ?? "")}" class="svg-room" style="cursor:pointer" role="button" tabindex="0"
               aria-label="${esc(`${d.name ?? "–"}, ${d.roomName ?? ""}: ${t(MANUAL_POWER_LABEL[stand] ?? stand)}`)}">
              <line x1="${x + 8}" y1="${rowBranchY}" x2="${x + 8}" y2="${cardY}" stroke="${elecColor}" stroke-width="2.5"/>
              <rect x="${x}" y="${cardY}" width="${cardW}" height="${cardH}" rx="10"
                    fill="var(--card-background-color, #fff)" stroke="var(--divider-color, #ccc)"/>
              <text x="${x + cardW / 2}" y="${cardY + 18}" text-anchor="middle" fill="var(--primary-text-color)" font-size="12" font-weight="600">${esc(d.name ?? "–")}</text>
              <text x="${x + cardW / 2}" y="${cardY + 33}" text-anchor="middle" fill="var(--secondary-text-color)" font-size="11">${esc(d.roomName ?? "")} · ${esc(t(MANUAL_POWER_LABEL[stand] ?? stand))}</text>
              ${this._euromIcon(x + (cardW - 56) / 2, cardY + 38, 56, 58, pct, on)}
              <text x="${x + 8}" y="${cardY + cardH - 22}" fill="${on ? elecColor : "var(--secondary-text-color)"}" font-size="11" font-weight="600">${fmt(pct, 0, "%")}</text>
              <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="3" fill="var(--divider-color, #ddd)"/>
              <rect x="${barX}" y="${barY}" width="${barW * pct / 100}" height="${barH}" rx="3" fill="${elecColor}"/>
            </g>`;
        });

        linePath += ` M ${riserX} ${section.lastBranchY} L ${riserX} ${seg.height}`;

        rows.push(`<svg viewBox="0 0 ${width} ${section.bodyHeight}" width="100%" style="max-width:${displayWidth}px;display:block">
            <path d="${linePath}" fill="none" stroke="${elecColor}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
            ${cardsSvg}
          </svg>`);
      } else if (seg.part === "connector") {
        rows.push(pipeRow(seg.height));
      }
    }

    return `<div class="network">${rows.join("")}</div>`;
  }

  // Eén segment van de huisstatus-kaart: klein label (met icoon) + grote waarde + korte
  // uitleg, zelfde opzet als SHC's huiskaart-infobalk (de eigenaar stuurde een screenshot
  // 2026-12-16). Los stukje zodat een toekomstig energie-segment (gas/CV, elektrisch/Euroms)
  // er zo naast kan zonder de kaart zelf te hoeven herbouwen - nu nog niet gevuld, VCC meet
  // geen verbruik.
  _houseSegment(icon, label, big, sub, extraClass, open) {
    return `<div class="hb-seg${extraClass ? ` ${extraClass}` : ""}${open ? " hb-click" : ""}"${open ? ` data-house-open="${open}" role="button" tabindex="0"` : ""}>
      <div class="hb-label">${icon ? `<span class="hb-icon">${icon}</span>` : ""}${esc(label)}</div>
      <div class="hb-big">${big}</div>
      <div class="hb-sub">${sub}</div>
    </div>`;
  }

  // Huisstatus-kaart (SHC-achtige hiërarchie, bijgesteld 2026-12-16 op basis van een SHC-
  // screenshot van de eigenaar): één kaart met een kop (huis + naam) en daaronder een rij
  // segmenten, gescheiden door een fijn lijntje, elk klein label/groot getal/uitleg - in
  // plaats van vier losse kaarten naast elkaar. Op huisniveau vooral basisaflezing, weinig
  // bediening (eigen opmerking van de eigenaar): CV (de ketel/regelaar-rij) en Euroms totaal
  // (alle stage-apparaten samen) zijn de twee nieuwe segmenten, naast buiten/kamers op
  // doel/verwarmt nu die er al stonden. Alleen echte VCC-data - geen stookseizoen, geen modi,
  // geen energiegetallen (gas/elektrisch verbruik komt pas als VCC dat ooit meet).
  _houseBar() {
    const rooms = this._rooms || [];
    if (!rooms.length) return "";
    // Elke ruimte telt, ook die met een CV-thermostaat (2026-12-23: de ketel hoort bij het
    // huis, de thermostaat is een gewone ruimte).
    const normal = rooms;
    const boiler = boilerSummary(this._house, this._hass?.states, rooms);
    const onTarget = normal.filter((r) => r.current_temperature != null && r.target_temperature != null
      && Math.abs(r.current_temperature - r.target_temperature) <= 0.3);
    const heatingNow = normal.filter((r) => this._roomCvOn(r));
    const outdoorEntity = this._house?.outdoor_weather || this._house?.outdoor_sensor || null;
    const outdoorSource = outdoorEntity ? (this._hass?.states?.[outdoorEntity]?.attributes?.friendly_name || outdoorEntity) : null;

    // Alle Eurom-achtige (stage) apparaten, uit alle ruimtes - dezelfde percentages-per-stand
    // als de ruimte-scene (_roomView): Low/Medium uit de eigen instelling, High = vol vermogen.
    const stageDevices = rooms.flatMap((r) => r.devices || []).filter((d) => d.backend_kind === "stage");
    const stagePct = (d) => d.actual_power === "high" ? 100
      : d.actual_power === "medium" ? (Number(d.power_medium) || STAGE_PCT.medium)
      : d.actual_power === "low" ? (Number(d.power_low) || STAGE_PCT.low) : 0;
    const stageOn = stageDevices.filter((d) => d.actual_power && d.actual_power !== "off");
    const stageAvgPct = stageDevices.length ? stageDevices.reduce((s, d) => s + stagePct(d), 0) / stageDevices.length : null;

    const kinds = houseHeatKinds(this._house, rooms);
    const segments = [
      kinds.cv && this._houseSegment(ICONS_SM.ketel, t("CV"),
        boiler.demand != null ? fmt(boiler.demand, 0, "%") : boiler.on == null ? "–" : boiler.on ? t("Aan") : t("Uit"),
        !boiler.present ? t("geen ketel/regelaar gevonden")
          : (boiler.demand != null ? boiler.demand > 0 : boiler.on) ? t("vraagt warmte") : t("geen vraag"), "", "cv"),
      kinds.electric && this._houseSegment(ICONS_SM.eurom, t("Elektrische verwarming"),
        stageDevices.length ? `${stageOn.length}/${stageDevices.length}` : "–",
        stageDevices.length ? T`${fmt(stageAvgPct, 0, "%")} gemiddeld vermogen` : t("geen elektrische kachels"), "", stageDevices.length ? "elektrisch" : ""),
      this._houseSegment(ICONS_SM.outdoor, t("Buiten"),
        this._outdoorShort(), outdoorSource ? esc(outdoorSource) : t("geen bron"), "", "buiten"),
      this._houseSegment(ICONS_SM.target, t("Kamers op doel"),
        `${onTarget.length}/${normal.length}`, t("binnen 0,3°"), "", normal.length ? "doel" : ""),
      this._houseSegment(ICONS_SM.flame, t("Verwarmt nu"),
        heatingNow.length || t("Geen"), heatingNow.length ? esc(heatingNow.map((r) => r.name).join(", ")) : t("nergens"),
        heatingNow.length ? "hot" : "", "verwarmt"),
    ].filter(Boolean).join("");
    const heating = heatingNow.length > 0;
    // Op verzoek van de eigenaar (2026-12-16, derde ronde) is het tekstbadge (Rustig/
    // Verwarmt) weg -- het ronde vlam-icoon zegt dat al. Erbij: een los elektrisch-icoon
    // dat verschijnt zodra minstens één Eurom aan staat, naast het vlam-icoon (niet erin
    // samengevoegd, want CV en Euroms zijn twee aparte systemen die allebei aan kunnen staan).
    return `<div class="card house-bar">
      <div class="hb-head">
        <span class="hb-head-icon">${ICONS_SM.house}</span>
        <h2>${t("Woning")}</h2>
        <span class="hb-status-group">
          ${stageOn.length ? `<span class="hb-status-dot hb-status-dot-elec" title="${t("Elektrische verwarming staat aan")}">${ICONS_SM.elecHeat}</span>` : ""}
          <span class="hb-status-dot${heating ? " hot" : ""}" title="${heating ? t("Verwarmt") : t("Rustig")}">${ICONS_SM.flame}</span>
        </span>
      </div>
      <div class="hb-segs">${segments}</div>
    </div>`;
  }

  // Het scherm bijwerken zonder het te vervangen: de nieuwe HTML wordt in een template gezet en
  // daarna met het bestaande scherm vergeleken. Alleen wat verschilt (tekst, attributen, of een
  // element dat echt anders is) wordt aangepast. Daardoor knippert het paneel niet bij een
  // live-ronde, en blijven focus, scrollpositie en de listeners op de shadow root staan.
  _morph(html) {
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const morphChildren = (oldParent, newParent) => {
      const oldNodes = [...oldParent.childNodes];
      const newNodes = [...newParent.childNodes];
      const n = Math.max(oldNodes.length, newNodes.length);
      for (let i = 0; i < n; i++) {
        const o = oldNodes[i];
        const w = newNodes[i];
        if (!w) { oldParent.removeChild(o); continue; }
        if (!o) { oldParent.appendChild(document.importNode(w, true)); continue; }
        morphNode(oldParent, o, w);
      }
    };
    const morphNode = (parent, o, w) => {
      if (o.nodeType !== w.nodeType || (o.nodeType === 1 && o.tagName !== w.tagName)) {
        parent.replaceChild(document.importNode(w, true), o);
        return;
      }
      if (o.nodeType !== 1) {
        if (o.nodeValue !== w.nodeValue) o.nodeValue = w.nodeValue;
        return;
      }
      for (const a of [...o.attributes]) if (!w.hasAttribute(a.name)) o.removeAttribute(a.name);
      for (const a of [...w.attributes]) if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
      morphChildren(o, w);
    };
    morphChildren(this.shadowRoot, tpl.content);
  }

  _render() {
    const rooms = this._rooms || [];
    const selected = rooms.find((r) => r.key === this._selected) || null;
    const groups = this._rooms ? this._grouped() : [];
    const normalRooms = rooms.filter((r) => r.backend_kind !== "setpoint");
    const houseTemps = normalRooms.map((r) => r.current_temperature).filter((v) => v != null);
    const houseAvg = houseTemps.length ? houseTemps.reduce((a, b) => a + b, 0) / houseTemps.length : null;

    // Linkermenu in SHC-stijl (2026-12-16, derde ronde): ruimtes als kaartjes (ronde
    // wijzerplaat met kamertemperatuur, naam, statusregel, vlam-badge als er verwarmd
    // wordt, chevron) in plaats van platte rijen. "Huis" staat als eerste kaartje, met
    // dezelfde navigatie als een ruimte (data-view="house", rechts verschijnt dan de
    // Huis-pagina in dezelfde tweedelige indeling - zie _housePage() verderop).
    const heatingAnywhere = normalRooms.some((r) => this._roomCvOn(r));
    const elecAnywhere = normalRooms.some((r) => this._roomElecOn(r));
    const houseCard = `<div class="floor">
        <div class="room-card house-card${this._view === "house" ? " selected" : ""}" data-view="house" role="button" tabindex="0"
          aria-label="${esc(`${t("Huis")}: ${t("Overzicht en instellingen")}`)}"${this._view === "house" ? ' aria-current="page"' : ""}>
          <span class="room-dial house-dial">${ICONS_SM.house}</span>
          <div class="room-card-info">
            <div class="room-card-name">${t("Huis")}</div>
            <div class="room-card-sub">${t("Overzicht en instellingen")}</div>
          </div>
          ${heatingAnywhere ? `<span class="room-card-flame" title="${esc(t("CV verwarmt"))}">${ICONS_SM.flame}</span>` : ""}
          ${elecAnywhere ? `<span class="room-card-elec" title="${esc(t("Elektrische kachel verwarmt"))}">${ICONS_SM.elecHeat}</span>` : ""}
          <span class="room-card-chevron">${ICONS_SM.chevron}</span>
        </div>
      </div>`;

    const roomCard = (r) => {
      const on = this._roomCvOn(r);
      const elecOn = this._roomElecOn(r);
      const sel = this._view !== "house" && r.key === this._selected;
      return `<div class="room-card${sel ? " selected" : ""}" data-room="${esc(r.key)}" role="button" tabindex="0"
          aria-label="${esc(this._roomSpoken(r))}"${sel ? ' aria-current="page"' : ""}>
          <span class="room-dial ring-dial">${ringSvg({ size: 40, current: r.current_temperature, target: r.target_temperature, rings: this._roomRings(r) })}<span>${fmt(r.current_temperature, 0, "°")}</span></span>
          <div class="room-card-info">
            <div class="room-card-name">${esc(r.name ?? r.key ?? "–")}</div>
            <div class="room-card-sub">${this._roomStatusDot(r)}${T`Doel ${fmt(r.target_temperature, 0, "°")} · ${fmt(r.demand_percent, 0, "%")} vraag`}</div>
          </div>
          ${on ? `<span class="room-card-flame" title="${esc(t("CV verwarmt"))}">${ICONS_SM.flame}</span>` : ""}
          ${elecOn ? `<span class="room-card-elec" title="${esc(t("Elektrische kachel verwarmt"))}">${ICONS_SM.elecHeat}</span>` : ""}
          <span class="room-card-chevron">${ICONS_SM.chevron}</span>
        </div>`;
    };

    // Navigatiekader (2026-12-16, zesde ronde correctie): "plaats de knoppen die in kaarten
    // staan in een navigatiekader" - dit vervangt het losse kader per ruimte-kaartje van de
    // vorige ronde. Nu staat de hele navigatielijst (Huis, elke ruimte per verdieping, Woning
    // totaal) in ÉÉN kader (.nav-frame, zelfde `.card`-stijl als de rest); de items zelf zijn
    // platte rijen zonder eigen rand, met een duidelijke hover/geselecteerd-achtergrond.
    const roomList = `<div class="card nav-frame">${houseCard + groups.map((g) => `
      <div class="floor">
        <div class="floor-name">${esc(t(g.name))}</div>
        ${g.rooms.map(roomCard).join("")}
      </div>`).join("")
      + (normalRooms.length ? `<div class="room-row room-total">
          <span class="room-name">${t("Woning (totaal)")}</span>
          <span class="room-temp">${fmt(houseAvg, 1, "°")}</span>
        </div>` : "")}</div>`;

    // Ruimte-overzichtspagina (bijgesteld 2026-12-16, elfde ronde): hoofdkaart, detailkaart,
    // apparaten en de knoppenrij+panelen staan nu samen in ÉÉN totaalkader (`.detail-frame`),
    // net als het linkermenu één `.nav-frame` heeft met de ruimte-kaartjes erin - elk
    // onderdeel blijft zelf ook een eigen kader (kader-in-kader), de knoppen zelf niet.
    const detail = this._view === "house"
      ? (this._wizard ? this._wizardView() : this._housePage())
      : selected
        ? `<div class="card detail-frame">
             ${this._roomHoofdkaart(selected)}
             ${this._roomDetailkaart(selected)}
             ${this._deviceCards(selected)}${this._roomDetailBlocks(selected)}
           </div>`
        : `<p class="sub">${this._rooms ? "Geen ruimte geselecteerd." : "Laden…"}</p>`;

    // Toegankelijkheid (stap 6c): het paneel tekent zichzelf helemaal opnieuw, ook als er alleen
    // data binnenkomt. Wie met het toetsenbord werkt, zou dan steeds de focus kwijtraken: bewaar
    // welk bedieningselement focus had (aan zijn data-attribuut) en zet hem daarna terug.
    const focusSel = this._focusAfter || this._focusSelector(this.shadowRoot.activeElement);
    this._focusAfter = null;
    const __html = `
      <style>
        /* Tot de elfde ronde (2026-12-16) waren dit dezelfde kleuren als vcc-panel.js's eigen
           STYLE (richtlijn 6). Op uitdrukkelijk verzoek nu een levendiger eigen palet voor dit
           nieuwe ontwerp (zie de toelichting direct hieronder) - vcc-panel.js blijft ongemoeid
           als werkende back-up, dus geen parity-eis meer hiervoor. */
        /* Levendiger SHC-palet (2026-12-16, elfde ronde): warmer/voller i.p.v. de gedempte
           tinten hiervoor - CV/warmte blijft oranje-rood, elektrisch wordt dezelfde heldere
           amber als de rest van het paneel (--e0a800, huisheader/Euroms-netwerk), doel blijft
           blauw, accent cyaan (--primary-color, elders al gezet). Vastgelegd in
           docs/dashboard-richtlijnen.md. */
        :host { ${colorVars()}
          --vcc-eurom: var(--vcc-color-eurom, var(--vcc-power));
          --vcc-low: color-mix(in srgb, var(--vcc-power) 28%, transparent);
          --vcc-medium: color-mix(in srgb, var(--vcc-power) 50%, transparent);
          --vcc-high: color-mix(in srgb, var(--vcc-power) 75%, transparent); }
        :host { display: block; padding: 16px 24px; font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif); color: var(--primary-text-color); }
        /* Defensief (2026-12-16, vierde ronde): box-sizing:border-box overal, zodat padding
           nooit een element breder dan zijn eigen kolom kan maken - de gemelde afkapping aan
           de linkerrand van het linkermenu kon ik zelf niet reproduceren, maar dit sluit één
           mogelijke oorzaak sowieso uit. */
        *, *::before, *::after { box-sizing: border-box; }
        h1 { font-size: 1.3em; margin: 0 0 4px; }
        .sub { color: var(--secondary-text-color); margin: 0 0 16px; }
        .house { margin: 0 0 16px; }
        .error { color: var(--error-color, #c62828); }
        .layout { display: flex; gap: 24px; align-items: flex-start; flex-wrap: wrap; }
        .list { min-width: 240px; }
        /* Navigatiekader (2026-12-16, zesde ronde correctie): één kader om de hele
           navigatielijst (Huis + ruimtes per verdieping + Woning totaal), niet meer een
           los kader per knop - de knoppen zijn nu platte rijen binnen dat ene kader. */
        .nav-frame { padding: 10px 12px; }
        .floor { margin: 0 0 14px; }
        .floor:last-of-type { margin-bottom: 0; }
        .floor-name { color: var(--secondary-text-color); font-size: 0.85em; text-transform: uppercase; letter-spacing: .02em; margin: 8px 0 4px; }
        .floor:first-child .floor-name { margin-top: 0; }
        .room-row { display: flex; justify-content: space-between; gap: 12px; padding: 10px 8px; border-radius: 8px;
          margin-top: 6px; border: 1px solid var(--divider-color, #444); }
        .room-name { display: flex; align-items: center; gap: 6px; }
        /* SHC-geïnspireerde ruimteknoppen in het linkermenu (2026-12-16) - ronde wijzerplaat
           met kamertemperatuur, naam, statusregel, vlam-badge, chevron; platte rij binnen het
           gezamenlijke navigatiekader, met een duidelijke hover-/geselecteerd-achtergrond. */
        /* Eigen kader per kaartje bínnen het navigatiekader (2026-12-16, achtste ronde:
           "om de ruimtes moet je ook kaders gebruiken" - naast het ene buitenste
           navigatiekader krijgt nu ook elk kaartje zelf weer een rand, zoals vóór de
           zesde ronde, maar dan genest in plaats van los naast elkaar). */
        .room-card { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 8px;
          border: 1px solid var(--divider-color, #444); cursor: pointer; margin: 0 0 6px; }
        .room-card:hover { background: var(--secondary-background-color, #f0f0f0); }
        .room-card.selected { background: color-mix(in srgb, var(--primary-color, #03a9f4) 16%, transparent);
          border-color: var(--primary-color, #03a9f4); }
        .room-card.selected .room-card-name { color: var(--primary-color, #03a9f4); }
        .room-dial { width: 36px; height: 36px; border-radius: 50%; flex: none; display: flex; align-items: center;
          justify-content: center; font-size: 0.72em; font-weight: 600; border: 2px solid var(--divider-color, #555);
          color: var(--primary-text-color); }
        /* Amber ring als alleen een Eurom (geen CV) de ruimte verwarmt (twaalfde ronde) -
           CV-rood blijft voorrang houden wanneer beide spelen. */
        .room-dial.house-dial { opacity: .85; }
        .room-card-info { flex: 1; min-width: 0; }
        .room-card-name { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .room-card-sub { font-size: 0.75em; color: var(--secondary-text-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .room-card-flame { color: var(--vcc-supply); display: flex; flex: none; }
        .room-card-elec { color: var(--vcc-power); display: flex; flex: none; }
        .room-card-chevron { color: var(--secondary-text-color); display: flex; flex: none; opacity: .7; }
        .detail { min-width: 240px; flex: 1 1 480px; }
        dl { margin: 0; }
        dt { color: var(--secondary-text-color); font-size: 0.85em; margin-top: 10px; }
        dt:first-child { margin-top: 0; }
        dd { margin: 0; font-size: 1.1em; }
        /* .room-top-grid/.room-grafiekkaart (zesde ronde, "naast elkaar op brede schermen")
           werden al in de tiende ronde niet meer gebruikt toen Grafieken achter een knop
           kwam; nu pas opgeruimd (twaalfde ronde, bij het ontdekken van de lege-ruimte-bug
           hieronder) - geen template verwijst er nog naar. */
        .room-hoofd-head { display: flex; align-items: center; gap: 10px; }
        .room-hoofd-head h2 { margin: 0; font-size: 1.2em; font-weight: 600; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .room-mode-badge { font-size: 0.72em; padding: 3px 9px; border-radius: 10px; background: var(--secondary-background-color, #2a2a2a);
          color: var(--secondary-text-color); white-space: nowrap; flex: none; }
        .room-hoofd-flame { flex: none; }
        /* Koplijn (elfde ronde, op verzoek: "onder elke kop een nette scheidingslijn" - geen
           kleur-markering, puur structuur) onder de hele hoofdkaart-kop. */
        .room-hoofd-sub { margin: 4px 0 10px; padding-bottom: 10px; border-bottom: 1px solid var(--divider-color, #444); }
        .room-hoofd-body { display: flex; gap: 20px; align-items: center; flex-wrap: wrap; margin-top: 14px; }
        .room-dial-wrap { position: relative; flex: none; }
        .thermostat-picker { position: absolute; top: calc(100% + 6px); left: 0; z-index: 5; display: flex;
          flex-direction: column; gap: 4px; background: var(--card-background-color); border: 1px solid var(--divider-color, #444);
          border-radius: 8px; padding: 6px; min-width: 150px; }
        .room-dial-big { cursor: pointer; width: 110px; height: 110px; border-radius: 50%; flex: none; display: flex; flex-direction: column;
          align-items: center; justify-content: center; gap: 4px; border: 3px solid var(--divider-color, #555); }
        .room-dial-big-temp { font-size: 1.6em; font-weight: 300; }
        .room-dial-big-target { font-size: 0.78em; }
        .room-hoofd-stats { display: flex; gap: 24px; flex-wrap: wrap; flex: 1; min-width: 200px;
          justify-content: center; text-align: center; }
        .room-stat-block { min-width: 140px; }
        .room-stat-label { font-size: 0.72em; text-transform: uppercase; letter-spacing: .02em; color: var(--secondary-text-color); margin: 0 0 4px; text-align: center; }
        .room-stat-row { display: flex; justify-content: center; gap: 6px; font-size: 0.9em; padding: 2px 0; }
        .block-buttons { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin: 0 0 12px; max-width: 420px; }
        .block-btn { font: inherit; font-size: 0.85em; font-weight: 500; padding: 6px 14px; border-radius: 16px;
          border: 1.5px solid var(--divider-color, #555);
          background: var(--card-background-color, transparent); color: var(--primary-text-color, #fff); cursor: pointer; }
        .block-btn:hover { border-color: var(--primary-color, #03a9f4); }
        .card.unsaved { box-shadow: inset 4px 0 0 var(--warning-color, #e0a800); }
        .save-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 10px; font-size: 0.9em; }
        .save-bar span { color: var(--warning-color, #e0a800); font-weight: 600; }
        .leave-ask { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.5); display: flex; align-items: center; justify-content: center; z-index: 50; }
        .entity-pick { display: flex; flex-direction: column; gap: 6px; }
        ha-entity-picker { display: block; width: 100%; }
        .leave-box { background: var(--card-background-color, #fff); color: var(--primary-text-color, #000); padding: 18px; border-radius: 12px; max-width: 380px; }
        .block-btn.active { color: var(--primary-text-color, #fff); border-color: var(--primary-color, #03a9f4);
          background: color-mix(in srgb, var(--primary-color, #03a9f4) 20%, transparent); }
        /* Knopkleuren naar functie (twaalfde ronde, tweede keer bijgesteld): tekst altijd wit,
           rand blijft zoals hij was, en het actieve/geselecteerde segment krijgt nu ook een
           transparante kleurtint als achtergrond (eerder bleef die vlak donker) - geel/amber
           voor stoppen/pauzeren/uitschakelen, groen voor aanzetten/inschakelen, blauw voor
           een gewone bediening/navigatie-keuze, rood voor iets onomkeerbaars (reset), en
           neutraal blijft donker met een neutrale rand. .chip is de algemene pil-knop
           (bediening, bereik/zoom, legenda, export/backup/reset), aria-pressed="true" is de
           actieve stand - standaard blauw (normale bediening/selectie). .chip-amber/.chip-good
           herkleuren dat alleen in actieve toestand naar amber/groen voor een segment waarvan
           de ene kant "uit/stop" en de andere "aan" betekent (Thermostaat Uit, Doorleren
           Uit-bevriezen = amber; Doorleren Aan = groen). .chip-action is voor losstaande
           acties (export/backup/reset) die altijd hun kleur tonen, niet pas bij een
           toggle-status. */
        .chip, .btn-pill { font: inherit; font-size: 0.85em; font-weight: 500; padding: 6px 14px; border-radius: 16px;
          border: 1.5px solid var(--divider-color, #555);
          background: var(--card-background-color, transparent); color: var(--primary-text-color, #fff); cursor: pointer; margin: 2px 4px 2px 0; }
        .chip:hover, .btn-pill:hover { border-color: var(--primary-color, #03a9f4); }
        .chip[aria-pressed="true"] { color: var(--primary-text-color, #fff); border-color: var(--primary-color, #03a9f4);
          background: color-mix(in srgb, var(--primary-color, #03a9f4) 20%, transparent); }
        .chip:disabled, .btn-pill:disabled { opacity: 0.4; cursor: default; border-color: var(--divider-color, #666); background: transparent; box-shadow: none; }
        .chip-amber[aria-pressed="true"] { border-color: var(--vcc-attention);
          background: color-mix(in srgb, var(--vcc-attention) 20%, transparent); }
        .chip-good[aria-pressed="true"] { border-color: var(--vcc-delivered);
          background: color-mix(in srgb, var(--vcc-delivered) 20%, transparent); }
        /* Losstaande actieknoppen: altijd hun eigen kleur, niet pas na een toggle. */
        .chip-action { border-width: 1.5px; color: var(--primary-text-color, #fff); }
        .chip-action.amber { border-color: var(--vcc-attention); background: color-mix(in srgb, var(--vcc-attention) 18%, transparent); }
        .chip-action.amber:hover { background: color-mix(in srgb, var(--vcc-attention) 28%, transparent); }
        .chip-action.danger { border-color: var(--error-color, #c62828); background: color-mix(in srgb, var(--error-color, #c62828) 18%, transparent); }
        .chip-action.danger:hover { background: color-mix(in srgb, var(--error-color, #c62828) 28%, transparent); }
        .chip-action.good { border-color: var(--vcc-delivered); background: color-mix(in srgb, var(--vcc-delivered) 18%, transparent); }
        .chip-action.good:hover { background: color-mix(in srgb, var(--vcc-delivered) 28%, transparent); }
        .reset-row { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--divider-color, #444); }
        .custom-range-form { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 4px 0 8px; font-size: 0.85em; }
        .custom-range-form label { display: flex; align-items: center; gap: 6px; color: var(--secondary-text-color); }
        .custom-range-form input { max-width: 100%; }
        .block-body { margin: 0 0 14px; }
        .block-body.two-col { display: grid; grid-template-columns: repeat(2, auto); column-gap: 24px; row-gap: 0; }
        /* Panelen in vaste volgorde (2026-12-16, achtste ronde - vervangt het modale
           dialoogsysteem van de vorige ronde): gewoon kaarten onder de knoppenrij, net als
           de rest van de pagina, elk los aan/uit te zetten. */
        .block-panel { margin: 0 0 14px; }
        .block-panel h3 { margin: 0 0 10px; font-size: 1em; font-weight: 600; color: var(--primary-text-color); }
        /* Detailkaart (SHC-stijl, altijd zichtbaar): twee kolommen op brede schermen voor
           compactheid, één kolom op smalle (2026-12-16, achtste ronde). */
        .room-detailkaart { margin: 0 0 16px; }
        .room-chart { margin: 0 0 14px; }
        .detail-cols { display: grid; grid-template-columns: 1fr 1fr; column-gap: 28px; }
        @media (max-width: 720px) { .detail-cols { grid-template-columns: 1fr; } }
        .detail-cols.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        @media (max-width: 900px) { .detail-cols.three { grid-template-columns: 1fr; } }
        .hb-click { cursor: pointer; border-radius: 6px; }
        .hb-click:hover, .hb-click:focus-visible { background: color-mix(in srgb, var(--primary-color, #03a9f4) 10%, transparent); outline: none; }
        .house-trend { margin-top: 14px; }
        .vcc-dialog-backdrop { position: fixed; inset: 0; z-index: 10; background: rgba(0,0,0,.45);
          display: flex; align-items: center; justify-content: center; padding: 16px; }
        .vcc-dialog { width: min(440px, 100%); max-height: calc(100vh - 32px); overflow: auto; padding: 16px; box-sizing: border-box; }
        .dlg-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
        .dlg-head h3 { margin: 0; font-size: 1.1em; }
        .dlg-room { cursor: pointer; }
        .detail-heading .dlg-open { margin-left: auto; }
        .dlg-room:hover, .dlg-room:focus-visible { background: var(--secondary-background-color, rgba(127,127,127,.12)); }
        .dlg-foot { display: flex; justify-content: flex-end; margin-top: 12px; }
        .moreinfo-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 10px; }
        .ketel-row * { pointer-events: none; }
        .ketel-row [data-house-open] { pointer-events: all; }
        .click-card * { pointer-events: none; }
        .click-card [data-house-open] { pointer-events: all; }
        .cv-sub { margin: 14px 0 6px; font-size: 13px; text-transform: uppercase; letter-spacing: .04em; opacity: .7; }
        .cv-sub:first-child { margin-top: 0; }
        .table-scroll { overflow-x: auto; margin-top: 12px; }
        .elec-table { width: 100%; border-collapse: collapse; font-size: 13px; }
        .elec-table th, .elec-table td { text-align: left; padding: 5px 8px; border-bottom: 1px solid var(--divider-color, rgba(127,127,127,.25)); white-space: nowrap; }
        .elec-table th { font-weight: 600; opacity: .7; }
        .elec-table .num { text-align: right; }
        .detail-section { margin: 0 0 16px; }
        .detail-section:last-child { margin-bottom: 0; }
        .detail-heading { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; padding-bottom: 6px;
          border-bottom: 1px solid var(--divider-color, #444); }
        .detail-heading h4 { margin: 0; font-size: 0.95em; font-weight: 600; color: var(--primary-text-color); }
        .detail-icon { display: flex; opacity: .8; }
        .detail-row { display: flex; justify-content: space-between; gap: 12px; font-size: 0.88em; padding: 3px 0; }
        .detail-row span { color: var(--secondary-text-color); }
        .detail-progress { height: 5px; border-radius: 3px; background: var(--divider-color, #444); margin: 4px 0 8px; overflow: hidden; }
        .detail-progress span { display: block; height: 100%; background: var(--primary-color, #03a9f4); }
        /* Twee kolommen bij meerdere apparaten (2026-12-16, achtste ronde - "het idee van 2
           kolommen overal doorvoeren"): elk apparaat krijgt een eigen cel, op smalle
           schermen terug naar één kolom. Bij één apparaat (of een oneven aantal) liet een
           vaste "1fr 1fr" een lege tweede kolom staan (elfde ronde-fix) - auto-fit laat een
           losse cel de volle breedte innemen i.p.v. half leeg te blijven. */
        .device-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); column-gap: 20px; }
        @media (max-width: 720px) { .device-cols { grid-template-columns: 1fr; } }
        /* Volle breedte per apparaat, gestapeld (elfde ronde: Bediening/Regelpad/Sensoren -
           "elk apparaat een eigen kader dat de hele breedte beslaat", i.p.v. naast elkaar). */
        .device-stack > .sensor-device { margin-bottom: 14px; }
        .device-stack > .sensor-device:last-child { margin-bottom: 0; }
        /* Instellingen-pagina (Huis-tab), "Algemeen"-velden - zelfde 2-koloms idee, ook hier
           auto-fit tegen een lege tweede kolom bij een oneven aantal velden. */
        .wfields { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px 20px; margin: 0 0 14px; }
        @media (max-width: 720px) { .wfields { grid-template-columns: 1fr; } }
        .wfield { margin: 0; padding: 10px 12px; min-width: 0; }
        .wlabel { display: flex; align-items: center; gap: 8px; margin: 0 0 2px; }
        .wfield input[type="number"] { width: 90px; }
        /* Overloop-bug (2026-12-16, twaalfde ronde): een <select> zonder breedte sizet naar
           zijn langste optietekst en steekt buiten zijn kader. Elk veld krijgt nu zijn volle
           kolombreedte als maximum i.p.v. zijn eigen content-breedte. */
        select, input, .wfield, .prio-row { min-width: 0; max-width: 100%; }
        .wfield select, .wfield input:not([type="number"]) { width: 100%; }

        /* Statuswaarden netjes uitgelijnd (2026-12-16, twaalfde ronde: gecentreerd op
           tekstlengte was niet wat gevraagd werd - een vast tweekoloms-grid i.p.v.
           flex/space-between, zodat elke waarde op dezelfde x-positie begint). */
        .detail-row { display: grid; grid-template-columns: minmax(90px, 1fr) auto; align-items: baseline; gap: 4px 12px; font-size: 0.88em; padding: 3px 0; }
        .detail-row > b, .detail-row > span + * { text-align: right; justify-self: end; }

        /* House-prioriteit per ruimte: compact label+veld bij elkaar i.p.v. over de hele
           kolombreedte uit elkaar getrokken (was .device-cols + .detail-row's space-between,
           dus het veld landde aan de verre rechterrand). */
        .prio-grid { display: grid; grid-template-columns: repeat(2, minmax(180px, 1fr)); column-gap: 24px; row-gap: 2px; }
        @media (max-width: 560px) { .prio-grid { grid-template-columns: 1fr; } }
        .prio-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 3px 0; font-size: 0.88em; }
        .prio-row input { width: 48px; flex: none; text-align: center; }
        .badge { font-size: 0.72em; padding: 1px 6px; border-radius: 10px; background: var(--secondary-background-color, #333); color: var(--secondary-text-color); }
        /* Elk apparaat-blok krijgt zelf ook een kader (2026-12-16, tiende ronde: "kaders in
           het kader" overal, niet alleen in het linkermenu) - zelfde stijl als .card. */
        .sensor-device { margin: 0 0 14px; background: var(--card-background-color); border-radius: 12px;
          padding: 12px 14px; border: 1px solid var(--divider-color, #444); }
        .settings-cat { margin: 0 0 12px; }
        .settings-cat:last-of-type { margin-bottom: 0; }
        .settings-cat h4 { margin: 0 0 8px; font-size: 0.92em; font-weight: 600; color: var(--primary-color, #03a9f4); }
        .sensor-device h5 { margin: 0 0 8px; padding-bottom: 6px; font-size: 0.9em; border-bottom: 1px solid var(--divider-color, #444); }
        .sensor-table { border-collapse: collapse; font-size: 0.85em; margin-bottom: 6px; }
        .sensor-table th, .sensor-table td { padding: 2px 10px 2px 0; text-align: left; }
        .warnbox p { color: var(--error-color, #c62828); font-size: 0.85em; margin: 2px 0; }
        .block-body.sub { color: var(--secondary-text-color); font-size: 0.9em; }
        .tgt-stepper { display: inline-flex; align-items: center; gap: 8px; }
        .tgt-stepper b { font-size: 1.1em; }
        .tgt-stepper .chip { border: 1px solid var(--divider-color, #999); border-radius: 50%; width: 26px; height: 26px; line-height: 24px; text-align: center; padding: 0; background: var(--card-background-color, #222); color: inherit; cursor: pointer; font-size: 1em; }
        .tgt-stepper .chip:disabled { opacity: 0.4; cursor: default; }
        /* Compacte, vierkante kaarten naast elkaar, ±4 per rij (bijgesteld 2026-12-15 op
           verzoek van de eigenaar -- was vollebreedte, één onder de ander). */
        .device-cards { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 14px; }
        .device-card { width: 128px; background: var(--card-background-color); border: 1px solid var(--divider-color, #444); border-radius: 8px; padding: 8px; display: flex; flex-direction: column; align-items: center; text-align: center; }
        .device-card[data-thermostat-pick] { cursor: pointer; }
        .deviation-note { color: var(--warning-color, #ffa600); }
        .device-card[data-thermostat-pick]:hover { border-color: var(--primary-color, #03a9f4); }
        .device-name { font-weight: 600; font-size: 0.82em; width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .device-kind { color: var(--secondary-text-color); font-size: 0.72em; margin: 0 0 4px; }
        .device-visual { width: 100%; }
        .device-visual-top { display: flex; flex-direction: column; align-items: center; gap: 2px; }
        .device-visual svg { flex: none; }
        .stage-label { font-size: 0.78em; font-weight: 600; }
        .limit-note{color:var(--warning-color,#e8b23c);margin-top:2px}
        /* V32: de twee lagen van het Regelpad. Elke laag een eigen kleur uit vcc-colors.js
           (paars is stroom en blijft dat: die komt hier niet voor). */
        .layer-step { border-bottom: 1px solid var(--divider-color, #333); border-left: 3px solid transparent; padding-left: 8px; }
        .layer-step:last-child { border-bottom: 0; }
        .layer-meten { border-left-color: var(--vcc-target); }
        .layer-beslissen { border-left-color: var(--vcc-forecast); }
        .layer-mengen { border-left-color: var(--vcc-requested); }
        .layer-uitvoeren { border-left-color: var(--vcc-delivered); }
        .layer-effect { border-left-color: var(--vcc-supply); }
        .layer-head { display: grid; grid-template-columns: minmax(70px, auto) minmax(0, 1fr) auto; gap: 8px; align-items: baseline;
          width: 100%; background: none; border: 0; padding: 6px 0; color: var(--primary-text-color); font: inherit; text-align: left; cursor: pointer; }
        .layer-title { font-weight: 600; font-size: 0.9em; }
        .layer-sum { color: var(--secondary-text-color); font-size: 0.85em; overflow-wrap: anywhere; }
        .layer-chev { color: var(--secondary-text-color); }
        .layer-body { display: grid; grid-template-columns: minmax(120px, 1fr) minmax(0, auto); gap: 4px 12px; align-items: baseline; margin: 2px 0 8px; font-size: 0.88em; }
        .layer-body dt { margin: 0; padding: 0; color: var(--secondary-text-color); line-height: 1.4; }
        .layer-body dd { margin: 0; padding: 0; text-align: right; line-height: 1.4; overflow-wrap: anywhere; }
        .elec-table .limit-note{white-space:normal;min-width:180px;max-width:260px}
      .device-note { color: var(--secondary-text-color); font-size: 0.68em; margin: 3px 0 0; line-height: 1.25; }
        .boost-scale .t { margin-top: 4px; height: 6px; background: var(--divider-color, #ddd); border-radius: 3px; overflow: hidden; }
        .boost-scale .t span { display: block; height: 100%; background: var(--error-color, #c62828); }
        .device-meta { display: flex; justify-content: center; gap: 10px; margin: 6px 0 0; width: 100%; }
        .device-meta dt { margin: 0; font-size: 0.65em; }
        .device-meta dd { font-size: 0.8em; }
        .tabs { display: flex; gap: 8px; margin: 0 0 16px; }
        .tab { padding: 6px 12px; border-radius: 16px; cursor: pointer; color: var(--secondary-text-color); font-size: 0.9em; }
        .tab:hover { background: var(--secondary-background-color, #f0f0f0); }
        .tab.active { background: var(--primary-color, #03a9f4); color: var(--text-primary-color, #fff); }
        .cv-header { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; margin: 0 0 4px; flex-wrap: wrap; }
        .cv-title { display: flex; align-items: center; gap: 8px; }
        .cv-title h1 { margin: 0; }
        .cv-outdoor { color: var(--secondary-text-color); font-size: 1em; white-space: nowrap; }
        .cv-footer { color: var(--secondary-text-color); font-size: 0.8em; margin-top: 14px; }
        .network { display: flex; flex-direction: column; }
        .floor-head { cursor: pointer; }
        .card { background: var(--card-background-color); border-radius: 12px; padding: 14px 16px;
          border: 1px solid var(--divider-color, #444); }
        /* Totaalkader rond de ruimtepagina (elfde ronde): een eigen, iets donkerdere
           achtergrond i.p.v. dezelfde kaart-kleur als de onderdelen erin - anders vallen
           kader-in-kader-lagen van dezelfde kleur tegen elkaar weg, zoals bij .nav-frame
           (waar de binnenste .room-card's juist GEEN eigen vulling hebben). */
        .detail-frame { background: var(--secondary-background-color, #1a1a1a); display: flex;
          flex-direction: column; gap: 14px; }
        .detail-frame > .card { margin: 0; }
        .card h3 { margin: 0 0 10px; padding-bottom: 8px; font-size: 0.95em; font-weight: 600;
          color: var(--primary-text-color); border-bottom: 1px solid var(--divider-color, #444); }
        .house-bar { margin: 0 0 16px; padding: 12px 16px 14px; }
        .hb-head { display: flex; align-items: center; gap: 10px; margin: 0 0 12px; padding-bottom: 12px;
          border-bottom: 1px solid var(--divider-color, #444); color: var(--secondary-text-color); }
        .hb-head h2 { margin: 0; font-size: 1.05em; font-weight: 600; color: var(--primary-text-color); }
        .hb-head-icon { display: flex; opacity: .8; }
        .hb-status-group { margin-left: auto; display: flex; align-items: center; gap: 6px; flex: none; }
        .hb-status-dot { display: flex; align-items: center; justify-content: center;
          width: 30px; height: 30px; border-radius: 50%; background: color-mix(in srgb, var(--secondary-text-color) 15%, transparent);
          color: var(--disabled-text-color, #888); flex: none; }
        .hb-status-dot.hot { background: color-mix(in srgb, var(--vcc-supply) 18%, transparent); color: var(--vcc-supply); }
        .hb-status-dot-elec { background: color-mix(in srgb, var(--vcc-power) 22%, transparent); color: var(--vcc-power); }
        .hb-segs { display: flex; flex-wrap: wrap; gap: 0; }
        .hb-seg { flex: 0 1 auto; max-width: 220px; padding: 2px 14px; border-left: 1px solid var(--divider-color, #444); }
        .hb-seg:first-child { border-left: none; padding-left: 0; }
        .hb-label { display: flex; align-items: center; gap: 5px; font-size: 0.72em; text-transform: uppercase;
          letter-spacing: .02em; color: var(--secondary-text-color); white-space: nowrap; }
        .hb-icon { display: flex; opacity: .8; }
        .hb-big { font-size: 1.4em; font-weight: 300; line-height: 1.3; overflow-wrap: anywhere; }
        .hb-seg.hot .hb-big { color: var(--vcc-supply); }
        .hb-sub { font-size: 0.75em; color: var(--secondary-text-color); overflow-wrap: anywhere; }
        /* Telefoon: een echt raster van twee kolommen, scheidingslijn alleen tussen de kolommen
           (de oude regel zette de lijn links van de linkerkolom, en een breed segment kreeg
           een hele regel voor zich alleen). */
        @media (max-width: 480px) {
          .hb-segs { display: grid; grid-template-columns: 1fr 1fr; }
          .hb-seg { max-width: none; border-left: none; padding: 8px 8px 8px 0; border-top: 1px solid var(--divider-color, #444); }
          .hb-seg:nth-child(even) { border-left: 1px solid var(--divider-color, #444); padding-left: 10px; }
          .hb-seg:first-child, .hb-seg:nth-child(2) { border-top: none; }
        }
        .room-row { display: grid; grid-template-columns: 1fr auto; }
        .room-temp { color: var(--secondary-text-color); }
        .room-total { font-weight: 600; cursor: default; margin-top: 10px; }
        .house-ov-card { margin: 0 0 16px; }
        .house-ov-title { font-size: 1.05em !important; font-weight: 600; color: var(--primary-text-color) !important; }
        .house-ov-grid { display: flex; gap: 28px; flex-wrap: wrap; align-items: flex-start; }
        .house-ov-col.single { max-width: 640px; }
        .wiz-open-row { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
        .btn-pill.danger { border-color: var(--error-color, #db4437); color: var(--error-color, #db4437); }
        .btn-pill.danger:hover { background: color-mix(in srgb, var(--error-color, #db4437) 12%, transparent); }
        .wiz-danger { border-color: color-mix(in srgb, var(--error-color, #db4437) 50%, var(--divider-color)); }
        .wiz-steps { display: flex; gap: 6px; flex-wrap: wrap; margin: 10px 0 10px; }
        .wiz-line { margin: 0 0 8px; }
        .wiz-body { max-width: 880px; }
        .wiz-step { font-size: 0.8em; padding: 3px 10px; border-radius: 12px; border: 1px solid var(--divider-color, #444); color: var(--secondary-text-color); }
        .wiz-step.active { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
        .wiz-step.done { color: var(--primary-text-color); }
        .wiz-choice { display: flex; align-items: center; gap: 8px; padding: 5px 0; }
        .wiz-choice input[type] { width: auto; flex: none; margin: 0; }
        .wiz-choice .muted { font-size: 0.85em; }
        .wiz-list { max-height: 240px; overflow: auto; padding-right: 6px; }
        .wiz-body select, .wiz-body input[type=text] { max-width: 360px; width: 100%; }
        .wiz-body input[type=number] { width: 120px; }
        .wiz-buttons { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; margin-top: 14px; }
        .wiz-buttons .primary { background: var(--primary-color); color: var(--text-primary-color, #fff); border-color: var(--primary-color); }
        .wiz-error { color: var(--error-color, #db4437); }
        .wiz-why { text-align: right; margin: 10px 0 0; }
        .wiz-other { margin-top: 10px; }
        .wiz-body > .card.wfield { margin-bottom: 4px; }
        .wiz-other-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 3px 0; }
        .wiz-buttons button[disabled] { opacity: 0.4; cursor: not-allowed; }
        .intervention-table{margin-top:6px;font-size:12px}
        .intervention-table tr.current td{background:color-mix(in srgb, var(--primary-color, #03a9f4) 18%, transparent);font-weight:600}
        .sensor-edit{margin-top:8px}
        .sensor-edit .chip-row{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px}
        .sensor-chip{display:inline-flex;align-items:center;gap:4px}
        .chip-x{border:0;background:none;color:inherit;cursor:pointer;font-size:14px;line-height:1;padding:0 2px}
        .chip-x:focus-visible{outline:2px solid var(--primary-color,#03a9f4);border-radius:4px}
        .sensor-add{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
        .sensor-add select{max-width:100%}
        .room-card:focus-visible{outline:2px solid var(--primary-color,#03a9f4);outline-offset:1px}
        g.svg-room{outline:none}
        g.svg-room:focus-visible > rect{stroke:var(--primary-color,#03a9f4);stroke-width:2.5}
        .btn-pill { display: inline-flex; align-items: center; gap: 6px;
          border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 55%, var(--divider-color, #555)); }
        .btn-pill.primary { background: var(--primary-color, #03a9f4); border-color: var(--primary-color, #03a9f4);
          color: var(--text-primary-color, #fff); }
        .btn-pill.primary:hover { background: color-mix(in srgb, var(--primary-color, #03a9f4) 85%, #000); }
        .btn-icon { flex: none; }
        .ring-dial { position: relative; border: 0 !important; }
        .ring-dial > svg.ring { position: absolute; inset: 0; margin: auto; pointer-events: none; }
        .ring-dial > :not(svg) { position: relative; }
        .room-dial.ring-dial { width: 40px; height: 40px; }
        .room-dial-big.ring-dial { width: 120px; height: 120px; }
        .status-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 5px; vertical-align: 1px; }
        .room-stat-hint { font-size: 0.72em; color: var(--secondary-text-color); margin: -2px 0 4px; }
        .room-dial-big-sub { font-size: 0.75em; color: var(--secondary-text-color); }
        .room-dial-wrap > .room-dial-big-target { display: flex; justify-content: center; margin-top: 4px; }
        .detail-progress.elec span { background: var(--vcc-power); }
        @media (max-width: 720px) { .list { flex: 1 1 100%; } }
        .warn-line { color: var(--warning-color, #ffa600); margin: 4px 0; font-size: 0.9em; }
        .house-ov-col { flex: 1 1 340px; min-width: 300px; }
        .house-ov-head { display: flex; align-items: center; gap: 8px; margin: 0 0 2px; }
        .house-ov-head h3 { margin: 0; font-size: 1.05em; font-weight: 600; color: var(--primary-text-color); }
        .house-ov-icon { display: flex; opacity: .8; }
      </style>
      ${this._houseBar()}
      ${this._backendVersion && this._backendVersion !== VCC_VERSION
        ? `<p class="warn-line restart-needed" role="alert">${T`Dit paneel is VCC ${esc(VCC_VERSION)}, Home Assistant draait VCC ${esc(this._backendVersion)}. Net bijgewerkt? Herstart dan Home Assistant en herlaad daarna deze pagina; tot dan kan het paneel fouten geven.`}</p>`
        : ""}
      ${this._error
        ? `<p class="error">${T`Ophalen is mislukt: ${esc(this._error)}`}</p>`
        : `<div class="layout">
             <div class="list">${roomList || `<p class="sub">${this._rooms ? t("Geen ruimtes gevonden.") : t("Laden…")}</p>`}</div>
             <div class="detail">${detail}</div>
           </div>`}
      ${this._detail ? this._detailPopup() : ""}
      ${this._leaveAsk ? this._leaveHtml() : ""}
    `;
    this._morph(__html);
    if (focusSel) {
      const again = this.shadowRoot.querySelector(focusSel);
      if (again && again !== this.shadowRoot.activeElement) again.focus({ preventScroll: true });
    }
    this._wirePickers();
    this._markDirty();
    this._wireCharts();
    this._measureCharts();
  }

  // V36c: de kiezer van HA krijgt na het tekenen zijn gegevens: de zoekbare lijst (alleen wat bij
  // het veld past, tenzij "toon alle sensoren") en de huidige keuze.
  _wirePickers() {
    const entities = this._hass?.entities;
    for (const el of this.shadowRoot.querySelectorAll("ha-entity-picker[data-house-outdoor]")) {
      const field = el.dataset.houseOutdoor;
      el.hass = this._hass;
      el.value = el.dataset.current || "";
      const rule = SENSOR_FIELDS[field];
      if (rule) el.includeDomains = [rule.domain];
      el.entityFilter = this._showAllSensors.has(field) ? undefined : (st) => fitsField(field, st, entities);
    }
  }

  // Een huisveld kiezen (de eigen lijst of de kiezer van HA): eerst "niet opgeslagen".
  _stageHouseField(el, field, raw) {
    el.value = raw; // de waarde uit de keuze zelf, ook als het veld hem nog niet had
    if (field.startsWith("boiler_")) this._stage(el, "data-house-outdoor", field, () => this._setHouse("boiler", { [field.slice(7)]: raw || null }));
    else this._stage(el, "data-house-outdoor", field, () => this._setHouse(field, raw));
  }

  _cw(id) {
    return this._chartWidths[id] || 320;
  }

  // Meet elk grafiekkader; is een breedte duidelijk anders dan waarmee getekend is, dan één
  // keer opnieuw tekenen op de echte breedte.
  _measureCharts() {
    if (!this.shadowRoot) return;
    let changed = false;
    this.shadowRoot.querySelectorAll("[data-chart-box]").forEach((el) => {
      const w = Math.round(el.clientWidth);
      const key = el.dataset.chartBox;
      if (w > 120 && Math.abs((this._chartWidths[key] || 320) - w) > 12) { this._chartWidths[key] = w; changed = true; }
    });
    // Synchroon opnieuw tekenen: de browser schildert pas als deze stap klaar is, dus er is maar één
    // zichtbare tekening (met de echte breedte). De vlag voorkomt een herhaling.
    if (changed && !this._chartRedraw) {
      this._chartRedraw = true;
      try { this._render(); } finally { this._chartRedraw = false; }
    }
  }

  // Interactieve zoom/pan-grafiek (Regelpad-overzicht): na elke render de nav-stroken en de
  // grafieken zelf van pointer-events voorzien, zelfde aanpak als vcc-panel.js's eigen
  // _wireNav()/_wireChart() (die ook na render, niet via de centrale click-listener hierboven,
  // werken omdat drag/move gebeurtenissen buiten een enkel klikmoment lopen).
  _wireCharts() {
    this.shadowRoot.querySelectorAll(".nav[data-chart]").forEach((el) => this._wireNavEl(el));
    this.shadowRoot.querySelectorAll(".tchart[data-chart]").forEach((el) => this._wireChartEl(el));
  }

  // Huis-pagina (2026-12-16, derde ronde): geen aparte tab meer naast Ruimtes, maar de
  // rechterkant die verschijnt als je het "Huis"-kaartje in het linkermenu kiest. Eigen
  // subnavigatie (SHC-achtige knoppenrij, hergebruikt .block-buttons/.block-btn) naar
  // "Overzicht" (CV-schema + Euroms, zie _houseOverviewBody) en "Instellingen" (wat
  // hiervoor _houseSettingsPage als enige inhoud was).
  // Zelfde totaalkader als de ruimtepagina (twaalfde ronde: "de hele Huis-tab mist dit,
  // niet alleen Instellingen"). De Overzicht/Instellingen-knoppenrij is een
  // weergave-keuze (segmentknoppen), geen paneel-schakelaar - die krijgt daarom wel een
  // eigen kader, zoals Bediening's Thermostaat Uit/Automatisch-segment er ook een heeft
  // via .card.blocks-frame (dezelfde klasse als de panelen-knoppenrij onder de ruimtekaart
  // gebruikt - zie _render()'s regel 1297). De panelen-schakelrij zelf (Bediening/Regelpad/
  // ...) blijft z'n eigen kader houden en dit onderscheid is bewust: een
  // weergave/stand-keuze krijgt een kader, een paneel-tab-strook ook (beide via
  // .blocks-frame) - alleen losse acties/export-chips blijven ongekaderd.
  _housePage() {
    // 2026-12-22, op verzoek van de eigenaar: Huis werkt nu net als een ruimte - eerst een
    // eigen basisoverzicht van het hele huis, onderaan een knoppenrij die panelen aan/uit
    // zet (vaste volgorde, meerdere tegelijk open mag, laatste keuze onthouden). Het
    // basisoverzicht herhaalt niets uit de huisstatus-header of het CV-schema. Was: een
    // keuze tussen Overzicht en Instellingen. Ketel/SAT, Tapwater en Grafieken komen er
    // in stap 4 van het bouwplan bij, zodra die data er is.
    // Alleen de knoppen voor wat dit huis heeft (houseHeatKinds); Instellingen blijft altijd.
    const kinds = houseHeatKinds(this._house, this._rooms);
    const BLOCKS = [
      { key: "netwerk", label: "Netwerk" },
      { key: "grafieken", label: "Grafieken" },
      { key: "cv", label: "CV", show: kinds.cv },
      { key: "tapwater", label: "Tapwater", show: kinds.hotWater },
      { key: "elektrisch", label: "Elektrische verwarming", show: kinds.electric },
      { key: "instellingen", label: "Instellingen" },
    ].filter((b) => b.show !== false);
    const buttons = BLOCKS.map((b) => `
      <button type="button" class="block-btn${this._openHouseBlocks.has(b.key) ? " active" : ""}" data-house-block="${b.key}">${esc(t(b.label))}</button>`).join("");
    const tapExtra = () => `${this._houseTrend("huis-tapwater")}${this._moreInfoChips([
      [t("Debiet"), this._house?.hot_water_flow_sensor], [t("Watermeter"), this._house?.water_meter_sensor],
      [t("Tapwater vandaag"), houseChartSources(this._house, this._rooms, this._hass?.entities, this._hass?.devices).today]])}`;
    const body = (key) => (key === "grafieken" ? this._houseChartsPanel()
      : key === "cv" ? this._houseCvPanel()
      : key === "elektrisch" ? this._houseElectricPanel()
      : key === "tapwater" ? `${this._houseTapPanel()}${tapExtra()}` : this._houseSettingsPage());
    const panels = BLOCKS.filter((b) => this._openHouseBlocks.has(b.key)).map((b) => b.key === "netwerk"
      // Het netwerk heeft al een eigen kaart met kop ("Huis-netwerk"), geen tweede kader.
      ? this._houseOverviewBody()
      : `<div class="card block-panel" data-house-panel="${b.key}"><h3>${esc(t(b.label))}</h3>${body(b.key)}</div>`).join("");
    return `
      <div class="card detail-frame">
        ${this._hass?.user?.is_admin ? `<div class="wiz-open-row">
          ${this._allEntryIds().length ? `<button type="button" class="btn-pill" data-wiz="edit">${btnIcon("edit")}${t("Apparaat wijzigen")}</button>` : ""}
          <button type="button" class="btn-pill primary" data-wiz="open">${btnIcon("add")}${t("Apparaat toevoegen")}</button></div>` : ""}
        ${this._houseBasis()}
        <div class="card blocks-frame"><div class="block-buttons">${buttons}</div>${panels}</div>
      </div>`;
  }

  // Wat een Huis-tab nodig heeft zodra hij open gaat (knop, onthouden keuze of een klik op
  // een kaart): instellingen voor Instellingen/Elektrische verwarming, de geschiedenis voor
  // Grafieken en de trends in CV en Tapwater.
  _houseBlockOpened(key) {
    if (key === "instellingen" || key === "elektrisch") this._ensureAllSettings();
    if (key === "grafieken" || key === "cv" || key === "tapwater") this._ensureHouseHistory();
  }

  // Klikgedrag (bouwplan stap 5, 2026-12-22): een kaart in het schema of een segment in de
  // huisbalk opent het bijbehorende paneel op Huis, en de pagina scrolt erheen. Vroeger
  // opende een klik op gas of tapwater meteen HA's eigen venster (nu een knop in het paneel),
  // en opende de ketelkaart per ongeluk de gasmeter.
  _openHouseTarget(target) {
    const MAP = {
      cv: { block: "cv", sel: '[data-house-panel="cv"]' },
      tapwater: { block: "tapwater", sel: '[data-house-panel="tapwater"]' },
      elektrisch: { block: "elektrisch", sel: '[data-house-panel="elektrisch"]' },
      gas: { block: "grafieken", sel: '.tchart[data-chart="huis-energie"]' },
      buiten: { block: "grafieken", sel: '.tchart[data-chart="huis-buiten"]' },
    };
    const m = MAP[target];
    if (!m) return;
    this._view = "house";
    this._openHouseBlocks.add(m.block);
    this._houseBlockOpened(m.block);
    this._savePrefs();
    this._render();
    const scroll = (tries) => {
      const el = this.shadowRoot.querySelector(m.sel) || this.shadowRoot.querySelector(`[data-house-panel="${m.block}"]`);
      if (el) (el.closest(".sensor-device") || el).scrollIntoView({ behavior: "smooth", block: "start" });
      // De grafiek verschijnt pas als de geschiedenis binnen is: kort opnieuw proberen.
      else if (tries > 0) setTimeout(() => scroll(tries - 1), 300);
    };
    requestAnimationFrame(() => scroll(10));
  }

  // Detailvenster (bouwplan V22, optie 3, 2026-12-23): een klik op een kaart in het CV-schema
  // of een segment in de huisbalk opent eerst dit venster - de belangrijkste cijfers, knoppen
  // naar Home Assistants eigen venster voor de gekoppelde entiteiten (SAT, thermostaat,
  // meters), en "Meer" naar het paneel op Huis. Vroeger sprong een klik meteen naar dat
  // paneel, en de gaskaart meteen naar de grafiek.
  _detailContent(target) {
    const h = this._house || {};
    const snap = h.energy_snapshot || {};
    const states = this._hass?.states || {};
    const rooms = this._rooms || [];
    const unit = (id, d) => states[id]?.attributes?.unit_of_measurement || d;
    const num = (v, dec, u = "") => (v == null || v === "" || !Number.isFinite(Number(v)) ? "–" : esc(fmt(Number(v), dec, u)));
    const row = (label, value) => `<div class="detail-row"><span>${esc(label)}</span><b>${value}</b></div>`;
    const stateNum = (id) => (id && states[id] ? Number(states[id].state) : null);
    const roomRow = (r, value) => `<div class="detail-row dlg-room" data-room="${esc(r.key)}" role="button" tabindex="0"><span>${esc(r.name)}</span><b>${value}</b></div>`;
    const normal = rooms;
    const temps = (r) => `${num(r.current_temperature, 1, "°")} → ${num(r.target_temperature, 1, "°")}`;
    const stage = rooms.flatMap((r) => (r.devices || []).map((d) => ({ ...d, roomName: r.name }))).filter((d) => d.backend_kind === "stage");
    const STAND = { off: "Uit", low: "Low", medium: "Medium", high: "High" };
    if (target === "cv") {
      const boiler = boilerSummary(h, states, rooms);
      const climates = boiler.thermostats;
      return {
        title: t("CV-ketel + regelaar"), more: "cv",
        rows: [
          row(t("Regelaar"), boiler.present ? esc(boiler.name ?? t("CV-ketel")) : t("geen ketel/regelaar gevonden")),
          row(t("Status"), boiler.on == null ? "–" : boiler.on ? t("Aan") : t("Uit")),
          row(t("Vraag"), boiler.demand == null ? "–" : `${Math.round(boiler.demand)}%`),
          row(t("Aanvoerdoel"), num(boiler.target, 0, "°")),
          row(t("Modulatie"), num(stateNum(h.boiler?.modulation), 0, "%")),
          row(t("Aanvoer"), num(snap.supply_temp, 1, "°")),
          row(t("Retour"), num(snap.return_temp, 1, "°")),
          row(t("Gas (verwarmen)"), num(snap.gas_split?.gas_for_heating, 2, " m³/h")),
        ].join(""),
        info: [["SAT", h.sat_climate], ...climates.map((id) => [t("Thermostaat"), id]),
          [t("Modulatie"), h.boiler?.modulation], [t("Aanvoer"), h.supply_temp_sensor], [t("Retour"), h.return_temp_sensor]],
      };
    }
    if (target === "gas") {
      return {
        title: t("Gasaansluiting"), more: "gas", moreLabel: t("Naar de gasgrafiek"),
        rows: h.gas_sensor ? [
          row(t("Gas nu"), num(snap.gas_rate, 2, ` ${unit(h.gas_sensor, "")}`)),
          row(t("Gas (verwarmen)"), num(snap.gas_split?.gas_for_heating, 2, " m³/h")),
          row(t("Gas (tapwater)"), num(snap.gas_split?.gas_for_hot_water, 2, " m³/h")),
          snap.gas_leak_warning ? `<p class="sub" style="color:var(--warning-color, #e0a800)">${t("Gasmeter en ketel lopen al een tijd uiteen (verschil")} ${num(snap.gas_leak_warning.diff, 2, " m³/h")}): ${t("mogelijk een lek, of een ander toestel op de gasmeter. Klopt dat laatste, zet dan Gasmeter voedt ook andere toestellen aan bij Huis.")}</p>` : "",
        ].join("") : `<p class="sub">${t("Nog geen gasmeter gekoppeld - kies die bij Huis > Instellingen.")}</p>`,
        info: [],
      };
    }
    if (target === "tapwater") {
      return {
        title: t("Tapwater"), more: "tapwater",
        rows: h.hot_water_flow_sensor ? [
          row(t("Debiet nu"), num(snap.hot_water_flow, 1, ` ${unit(h.hot_water_flow_sensor, "l/min")}`)),
          row(t("Gas (tapwater)"), num(snap.gas_split?.gas_for_hot_water, 2, " m³/h")),
        ].join("") : `<p class="sub">${t("Nog geen tapwaterdebiet gekoppeld - kies dat bij Huis > Instellingen.")}</p>`,
        info: [[t("Tapwaterdebiet"), h.hot_water_flow_sensor], [t("Watermeter"), h.water_meter_sensor]],
      };
    }
    if (target === "elektrisch" || target === "p1") {
      const max = Number(h.max_power_watts) || 0;
      const on = stage.filter((d) => d.actual_power && d.actual_power !== "off");
      return {
        title: target === "p1" ? t("Elektra-aansluiting") : t("Elektrische verwarming"), more: "elektrisch",
        rows: [
          row(t("Hele huis (P1)"), h.p1_power_sensor ? num(snap.p1_power, 0, ` ${unit(h.p1_power_sensor, "W")}`) : t("geen P1-meter")),
          row(t("Huismaximum"), max > 0 ? `${esc(Math.round(max))} W` : t("geen grens")),
          row(t("Kachels aan"), stage.length ? `${on.length}/${stage.length}` : "–"),
          ...stage.map((d) => row(`${d.name ?? "–"} · ${d.roomName ?? ""}`, esc(t(STAND[d.actual_power] ?? d.actual_power ?? "–")))),
        ].join(""),
        info: [[t("Vermogen (P1)"), h.p1_power_sensor]],
      };
    }
    if (target === "buiten") {
      const entity = h.outdoor_weather || h.outdoor_sensor || null;
      return {
        title: t("Buiten"), more: "buiten", moreLabel: t("Naar de buitengrafiek"),
        rows: [
          row(t("Buitentemperatuur"), this._outdoorShort()),
          row(t("Bron"), entity ? esc(states[entity]?.attributes?.friendly_name || entity) : t("geen bron")),
        ].join(""),
        info: [[t("Bron"), entity]],
      };
    }
    if (target === "doel") {
      return {
        title: t("Kamers op doel"),
        rows: `<p class="sub">${t("Nu → doel per ruimte. Klik op een ruimte om hem te openen.")}</p>${normal.map((r) => {
          const ok = r.current_temperature != null && r.target_temperature != null && Math.abs(r.current_temperature - r.target_temperature) <= 0.3;
          return roomRow(r, `${temps(r)} ${ok ? "✓" : ""}`);
        }).join("")}`,
        info: [],
      };
    }
    if (target === "verwarmt") {
      const heating = normal.filter((r) => this._roomCvOn(r) || this._roomElecOn(r));
      return {
        title: t("Verwarmt nu"),
        rows: heating.length
          ? `<p class="sub">${t("Klik op een ruimte om hem te openen.")}</p>${heating.map((r) => roomRow(r, `${temps(r)} · ${fmt(r.demand_percent, 0, "%")}`)).join("")}`
          : `<p class="sub">${t("Er wordt nu nergens verwarmd.")}</p>`,
        info: [],
      };
    }
    return null;
  }

  _detailPopup() {
    const c = this._detailContent(this._detail);
    if (!c) return "";
    const info = c.info.filter(([, id]) => id);
    return `<div class="vcc-dialog-backdrop">
        <div class="card vcc-dialog" role="dialog" aria-modal="true" aria-label="${esc(c.title)}">
          <div class="dlg-head"><h3>${esc(c.title)}</h3>
            <button type="button" class="chip" data-detail-close aria-label="${esc(t("Sluiten"))}">✕</button></div>
          <div class="dlg-body">${c.rows}</div>
          ${info.length ? this._moreInfoChips(info) : ""}
          ${c.more ? `<div class="dlg-foot"><button type="button" class="btn-pill" data-detail-more="${esc(c.more)}">${esc(c.moreLabel || t("Meer"))}</button></div>` : ""}
        </div>
      </div>`;
  }

  _openDetail(target, from) {
    this._detail = target;
    // Na sluiten gaat de focus terug naar wat het venster opende (huisbalk of knop).
    this._detailReturn = from ? (from.classList?.contains("hb-seg") ? `.hb-seg[data-house-open="${CSS.escape(target)}"]` : this._focusSelector(from)) : null;
    this._focusAfter = ".vcc-dialog [data-detail-close]";
    this._render();
  }

  _closeDetail() {
    const target = this._detail;
    this._detail = null;
    if (target && this._detailReturn) this._focusAfter = this._detailReturn;
    this._detailReturn = null;
    this._render();
  }

  // Tab CV (2026-12-22, op verzoek van de eigenaar): Ketel en SAT samen, want het is één
  // CV-systeem - eerst de ketel (OpenTherm Gateway), dan de regeling die hem aanstuurt (SAT).
  _houseCvPanel() {
    const h = this._house || {};
    const b = h.boiler || {};
    return `<h4 class="cv-sub">${t("Ketel")}</h4>${this._houseBoilerPanel()}
      <h4 class="cv-sub">${t("SAT-regeling")}</h4>${this._houseSatPanel()}
      ${this._houseTrend("huis-ketel")}
      ${this._moreInfoChips([[t("Aanvoer"), h.supply_temp_sensor], [t("Retour"), h.return_temp_sensor],
        [t("Modulatie"), b.modulation], [t("Vlam"), b.flame], [t("Waterdruk"), b.pressure], [t("SAT-regeling"), h.sat_climate]])}`;
  }

  // Tab Elektrische verwarming (2026-12-22, op verzoek van de eigenaar): elke Eurom (stage-
  // apparaat) met zijn stand en geschatte vermogen nu, in de terugschakelvolgorde van
  // House-prioriteit, plus de grenzen (huis en ruimte). Alleen lezen; de instellingen zelf
  // houden hun ene bewerkplek (Instellingen). Het vermogen is een schatting: Vermogen op Hoog
  // maal het percentage van de stand (power_low/power_medium), geen meting per kachel.
  _houseElectricPanel() {
    const rooms = this._rooms || [];
    const states = this._hass?.states || {};
    const setting = (entryId, key) => this._deviceSettings[entryId]?.specs?.find((x) => x.key === key)?.value;
    const STAND = MANUAL_POWER_LABEL; // zelfde standnamen als overal in het paneel
    const euroms = rooms.flatMap((r) => (r.devices || []).filter((d) => d.backend_kind === "stage").map((d) => {
      // V34: het vermogen op Hoog komt nu uit de paneeldata per apparaat (panel_data.py).
      const high = Number(d.power_high_watts) || null;
      const pct = d.actual_power === "high" ? 100 : d.actual_power === "medium" ? Number(d.power_medium) : d.actual_power === "low" ? Number(d.power_low) : 0;
      return {
        name: d.name ?? "–", room: r.name ?? r.key, stand: d.actual_power,
        watts: high && Number.isFinite(pct) ? Math.round((high * pct) / 100) : null,
        high, prio: Number(setting(d.entry_id, "house_priority") ?? 0),
        roomMax: Number(setting(d.entry_id, "room_max_power_watts")) || null,
        reachable: !!states[d.source] && states[d.source].state !== "unavailable",
        limit: d.power_limit,
      };
    }));
    if (!euroms.length) return `<p class="sub">${t("Geen elektrische kachels in het huis.")}</p>`;
    const loading = euroms.some((e) => e.high === null) && this._allEntryIds().some((id) => !this._deviceSettings[id]);
    // Terugschakelvolgorde: het hoogste nummer schakelt het eerst terug, dus bovenaan houdt
    // zijn vermogen het langst.
    euroms.sort((a, b) => a.prio - b.prio || a.room.localeCompare(b.room));
    const total = euroms.every((e) => e.watts !== null || e.stand === "off") ? euroms.reduce((s, e) => s + (e.watts || 0), 0) : null;
    const p1 = this._house?.energy_snapshot?.p1_power;
    const other = this._house?.energy_snapshot?.other_load;
    const max = Number(this._house?.max_power_watts) || 0;
    const w = (v) => (v == null ? "–" : `${esc(Math.round(v))} W`);
    const rows = euroms.map((e) => `<tr>
        <td>${esc(e.name)}${e.reachable ? "" : ` <span class="muted">(${t("onbereikbaar")})</span>`}</td>
        <td>${esc(e.room)}</td>
        <td>${esc(t(STAND[e.stand] ?? e.stand ?? "–"))}${e.limit ? `<div class="sub limit-note">${esc(powerLimitText(e.limit, STAND))}</div>` : ""}</td>
        <td class="num">${w(e.watts)}</td>
        <td class="num">${w(e.high)}</td>
        <td class="num">${w(e.roomMax)}</td>
        <td class="num">${esc(e.prio)}</td></tr>`).join("");
    return `<div class="card room-detailkaart">
        <div class="detail-cols">
          <div class="detail-col"><div class="detail-section">
            <div class="detail-heading"><span class="detail-icon">${ICONS_SM.elecHeat}</span><h4>${t("Nu")}</h4></div>
            <div class="detail-row"><span>${t("Elektrische verwarming samen (geschat)")}</span><b>${loading ? t("Laden…") : w(total)}</b></div>
            <div class="detail-row"><span>${t("Hele huis (P1)")}</span><b>${p1 == null ? "–" : w(p1)}</b></div>
            <div class="detail-row"><span>${t("Huismaximum")}</span><b>${max > 0 ? w(max) : t("geen grens")}</b></div>
            ${max > 0 && this._house?.p1_power_sensor ? `<div class="detail-row"><span>${t("Rest van het huis (P1 min kachels)")}</span><b>${other == null ? t("geen verse meting") : w(other)}</b></div>` : ""}
          </div></div>
          <div class="detail-col"><div class="detail-section">
            <div class="detail-heading"><span class="detail-icon">${ICONS_SM.target}</span><h4>${t("Terugschakelen")}</h4></div>
            <p class="sub">${max > 0
              ? t("Komt het huis boven het maximum, dan schakelt eerst de kachel onderaan de lijst terug (hoogste House-prioriteit). Bovenaan houdt zijn vermogen het langst.")
              : t("Er is geen huismaximum ingesteld, dus er schakelt niets terug. Stel het in bij Instellingen.")}</p>
            ${max > 0 ? `<p class="sub">${this._house?.p1_power_sensor
              ? t("Met de P1-meter telt ook de rest van het huis mee (oven, wasmachine, laadpaal). Terugschakelen gaat meteen; weer opschakelen pas na 5 minuten ruimte. Valt de meting weg, dan tellen alleen de kachels.")
              : t("Zonder P1-meter tellen alleen de kachels zelf mee, niet de rest van het huis.")}</p>` : ""}
          </div></div>
        </div>
        <div class="table-scroll"><table class="elec-table">
          <thead><tr><th>${t("Kachel")}</th><th>${t("Ruimte")}</th><th>${t("Stand")}</th><th class="num">${t("Nu")}</th><th class="num">${t("Op Hoog")}</th><th class="num">${t("Ruimte-max.")}</th><th class="num">${t("Prio")}</th></tr></thead>
          <tbody>${rows}</tbody></table></div>
        <p class="sub">${t("Vermogen nu is een schatting uit Vermogen op Hoog en de stand, geen meting per kachel.")}</p>
      </div>`;
  }

  // Gas vandaag (bouwplan stap 2: "het verschil van de meterstand sinds middernacht"): de
  // eerste meterstand van vandaag, één keer per dag uit HA's geschiedenis; de stand nu komt
  // live uit hass.states. Alleen voor een cumulatieve meter - een debietsensor heeft geen stand.
  async _ensureGasToday() {
    const id = this._house?.gas_sensor;
    const st = id ? this._hass?.states?.[id] : null;
    if (!st || !gasIsMeter(st.attributes)) { this._gasDayBase = null; return; }
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    const day = midnight.toDateString();
    if (this._gasDayBase && this._gasDayBase.id === id && this._gasDayBase.day === day) return;
    this._gasDayBase = { id, day, value: null };
    try {
      const data = await this._hass.callWS({
        type: "history/history_during_period", start_time: midnight.toISOString(),
        end_time: new Date().toISOString(), entity_ids: [id],
        minimal_response: true, no_attributes: true, significant_changes_only: false,
      });
      const first = numericPoints(data[id] || [])[0];
      this._gasDayBase = { id, day, value: first ? first.v : null };
    } catch (_err) {
      this._gasDayBase = { id, day, value: null };
    }
    this._render();
  }

  // Huis-grafieken (bouwplan stap 4, 2026-12-22): de geschiedenis van de laatste 24 uur van
  // alles wat bij Huis → Instellingen gekoppeld is, plus VCC's eigen vraag per ruimte en
  // "Tapwater vandaag". Eén history-call voor alle reeksen samen (zelfde call als de
  // ruimte-grafieken), welke reeksen dat zijn staat in vcc-house-charts.js.
  async _ensureHouseHistory(force = false) {
    if (this._houseHistory && !force) return;
    const src = houseChartSources(this._house, this._rooms, this._hass?.entities, this._hass?.devices);
    const ids = sourceIds(src);
    const t1 = Date.now();
    const t0 = t1 - 24 * 3600 * 1000;
    if (!ids.length) { this._houseHistory = { src, ids, data: {}, t0, t1 }; this._render(); return; }
    this._houseHistory = { loading: true };
    try {
      const data = await this._hass.callWS({
        type: "history/history_during_period", start_time: new Date(t0).toISOString(),
        end_time: new Date(t1).toISOString(), entity_ids: ids,
        minimal_response: false, no_attributes: false, significant_changes_only: false,
      });
      this._houseHistory = { src, ids, data, t0, t1 };
    } catch (err) {
      this._houseHistory = { error: err?.message || String(err) };
    }
    this._render();
  }

  // De vier Huis-grafieken als definitie (reeksen per paneel), gedeeld door het paneel
  // Grafieken en de kleine trends in de tabs CV en Tapwater (stap 5) - één definitie, zodat
  // de trend in CV precies dezelfde lijnen toont als de ketelgrafiek bij Grafieken.
  _houseChartDefs(ser) {
    const DEMAND_COLORS = ["#e57373", "#64b5f6", "#81c784", "#ffb74d", "#ba68c8", "#4db6ac", "#f06292", "#a1887f", "#90a4ae", "#dce775"];
    return [
      { id: "huis-buiten", title: t("Buiten en warmtevraag"), panels: [
        { height: 120, unit: "°C", label: t("Buitentemperatuur"), series: [
          { key: "h-outdoor", label: t("Buiten"), color: "var(--vcc-outdoor)", points: ser.outdoor, width: 2, unit: " °C" },
        ] },
        { height: 120, min: 0, max: 100, unit: "%", label: t("Vraag per ruimte"), series: ser.demand.map((d, i) => (
          { key: `h-demand-${d.room}`, label: d.name, color: DEMAND_COLORS[i % DEMAND_COLORS.length], points: d.points, step: true, width: 1.5, unit: "%", digits: 0 })) },
      ] },
      { id: "huis-energie", title: t("Energie"), panels: [
        { height: 110, min: 0, unit: "W", label: t("Stroom (P1)"), ystep: 0, series: [
          { key: "h-p1", label: t("Stroom (P1)"), color: "var(--vcc-power)", points: ser.p1, step: true, width: 1.6, unit: " W", digits: 0 },
        ] },
        { height: 110, min: 0, unit: "m³/h", label: t("Gas"), pad: 0.05, minSpan: 0.5, series: [
          { key: "h-gas", label: t("Gas"), color: "var(--vcc-gas)", points: ser.gas, step: true, width: 1.6, unit: " m³/h", digits: 2 },
        ] },
      ] },
      { id: "huis-ketel", title: t("Ketel"), panels: [
        { height: 130, unit: "°C", label: t("Aanvoer, retour en setpoint"), series: [
          { key: "h-supply", label: t("Aanvoer"), color: "var(--vcc-supply)", points: ser.supply, width: 2, unit: " °C" },
          { key: "h-return", label: t("Retour"), color: "var(--vcc-return)", points: ser.ret, width: 2, unit: " °C" },
          { key: "h-satsp", label: t("Setpoint (SAT)"), color: "var(--vcc-target)", points: ser.satSetpoint, step: true, dash: "6 4", width: 1.4, unit: " °C" },
        ] },
        { height: 80, min: 0, max: 100, unit: "%", label: t("Modulatie"), series: [
          { key: "h-mod", label: t("Modulatie"), color: "var(--vcc-mod)", points: ser.modulation, step: true, width: 1.5, unit: "%", digits: 0 },
        ] },
      ] },
      { id: "huis-tapwater", title: t("Tapwater"), panels: [
        { height: 100, min: 0, unit: "L/min", label: t("Debiet"), pad: 0.5, series: [
          { key: "h-flow", label: t("Debiet"), color: "var(--vcc-tap)", points: ser.flow, step: true, width: 1.6, unit: " L/min" },
        ] },
        { height: 100, min: 0, unit: "L", label: t("Tapwater vandaag"), pad: 1, series: [
          { key: "h-today", label: t("Tapwater vandaag"), color: "var(--vcc-tap-today)", points: ser.today, step: true, width: 1.6, unit: " L" },
        ] },
      ] },
    ];
  }

  // Eén grafiekkaart; id is de zoom-sleutel, zodat een trend apart zoomt van dezelfde grafiek
  // bij Grafieken.
  _houseChartCard(c, h, id = c.id) {
      const panels = c.panels.filter((p) => p.series.some((x) => x.points.length));
      if (!panels.length) return `<div class="sensor-device"><h5>${esc(c.title)}</h5><p class="sub">${t("Niets gekoppeld of nog geen metingen - koppel de sensoren bij Instellingen.")}</p></div>`;
      const view = this._chartView[id];
      const [t0, t1] = view ? viewBounds(view, h.t0, h.t1) : [h.t0, h.t1];
      const spec = { id, t0, t1, full0: h.t0, full1: h.t1, cw: this._cw(id), historyKey: HOUSE_HISTORY,
        panels: panels.map((p) => ({ ...p, series: p.series.filter((x) => x.points.length) })) };
      this._chartSpecs[id] = spec;
      const navLine = spec.panels[0].series[0].points;
      return `<div class="sensor-device"><h5>${esc(c.title)}</h5>${this._zoomBar(spec)}${renderTimeChart(spec, this._hiddenSeries, renderNav(spec, navLine))}</div>`;
  }

  // Kleine trend (stap 5, bouwplan "klikgedrag"): de laatste 24 uur van de reeksen die bij dit
  // paneel horen, uit dezelfde Huis-geschiedenis als het paneel Grafieken.
  _houseTrend(chartId) {
    const h = this._houseHistory;
    if (!h || h.loading) return `<p class="sub">${t("Trend laden…")}</p>`;
    if (h.error) return `<p class="sub">${T`Niet beschikbaar: ${esc(h.error)}`}</p>`;
    const c = this._houseChartDefs(houseChartSeries(h.data, h.src)).find((x) => x.id === chartId);
    return c ? `<div class="house-trend">${this._houseChartCard({ ...c, title: t("Laatste 24 uur") }, h, `trend-${chartId}`)}</div>` : "";
  }

  // "Open in Home Assistant" voor de ruwe sensoren (stap 5): één knop per gekoppelde
  // entiteit, die HA's eigen venster opent - wat een klik op de kaart vroeger direct deed.
  _moreInfoChips(items) {
    const list = items.filter(([, id]) => id);
    if (!list.length) return "";
    return `<div class="moreinfo-row"><span class="sub">${t("Open in Home Assistant:")}</span>
      ${list.map(([label, id]) => `<button type="button" class="chip" data-more-info="${esc(id)}">${esc(label)}</button>`).join("")}</div>`;
  }

  // Paneel Grafieken op Huis: vier grafieken naast elkaar (gestapeld op smal), elk met eigen
  // zoom, in de kleuren van het schema (aanvoer rood, retour blauw, elektra paars, gas amber,
  // tapwater lichtblauw). Een grafiek zonder gekoppelde sensor zegt dat, in plaats van leeg
  // te blijven of iets te verzinnen.
  _houseChartsPanel() {
    const h = this._houseHistory;
    if (!h || h.loading) return `<p class="block-body sub">${t("Laden…")}</p>`;
    if (h.error) return `<p class="block-body sub">${T`Niet beschikbaar: ${esc(h.error)}`}</p>`;
    const ser = houseChartSeries(h.data, h.src);
    // Ketel- en tapwatergrafieken alleen als het huis die heeft (houseHeatKinds).
    const kinds = houseHeatKinds(this._house, this._rooms);
    const charts = this._houseChartDefs(ser).filter((c) => (c.id !== "huis-ketel" || kinds.cv) && (c.id !== "huis-tapwater" || kinds.hotWater));
    const cards = charts.map((c) => this._houseChartCard(c, h)).join("");
    return `<div class="block-body">
        <p class="sub">${t("De laatste 24 uur van wat bij Instellingen gekoppeld is. Sleep over een grafiek om in te zoomen; klik op een naam in de legenda om die lijn te verbergen.")}</p>
        <div class="device-cols">${cards}</div>
      </div>`;
  }

  // Paneel Tapwater (bouwplan stap 4 en V2, 2026-12-22): nu (tapt er iemand, debiet, maakt
  // de ketel tapwater) en vandaag (liters, uit de watermeter of door VCC geteld uit het
  // debiet - dan met de melding als de dag een gat heeft). Debiet nu en dagtotaal staan los
  // van elkaar, zoals afgesproken. Geen tapwatertemperatuur: de ketel geeft die niet door.
  _houseTapPanel() {
    const snap = this._house?.energy_snapshot || {};
    const states = this._hass?.states || {};
    const flowId = this._house?.hot_water_flow_sensor;
    if (!flowId && !this._house?.water_meter_sensor) {
      return `<p class="sub">${t("Nog geen tapwaterdebiet of watermeter gekoppeld - koppel die bij Instellingen.")}</p>`;
    }
    const flow = snap.hot_water_flow;
    const dhwId = this._house?.boiler?.dhw_active;
    const dhw = dhwId && states[dhwId] && !["unknown", "unavailable"].includes(states[dhwId].state) ? states[dhwId].state === "on" : null;
    const today = snap.hot_water_today;
    const row = (label, value) => `<div class="detail-row"><span>${label}</span><b>${value}</b></div>`;
    const flowUnit = states[flowId]?.attributes?.unit_of_measurement || "L/min";
    const todayText = !today ? "–" : `${esc(Number(today.liters).toFixed(0))} L`;
    const source = !today ? "–" : today.source === "meter" ? t("watermeter (exact)") : t("geteld uit het debiet");
    return `<div class="card room-detailkaart">
        <div class="detail-cols">
          <div class="detail-col">
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${ICONS_SM.flame}</span><h4>${t("Nu")}</h4></div>
              ${row(t("Tapt nu"), flow == null ? "–" : flow > 0 ? t("ja") : t("nee"))}
              ${row(t("Debiet"), flow == null ? "–" : `${esc(Number(flow).toFixed(1))} ${esc(flowUnit)}`)}
              ${row(t("Ketel maakt tapwater"), dhw == null ? "–" : dhw ? t("ja") : t("nee"))}
            </div>
          </div>
          <div class="detail-col">
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${ICONS_SM.house}</span><h4>${t("Vandaag")}</h4></div>
              ${row(t("Verbruik"), todayText)}
              ${row(t("Bron"), source)}
              ${today && !today.complete ? `<p class="sub">${today.source === "meter"
                ? t("Onvolledig: de watermeter is vandaag pas later gaan tellen of is teruggesprongen.")
                : t("Onvolledig: VCC telde vandaag niet de hele dag mee (bijvoorbeeld omdat Home Assistant uit stond). Met een watermeter is het dagtotaal altijd exact.")}</p>` : ""}
            </div>
          </div>
        </div>
      </div>`;
  }

  // Paneel SAT (bouwplan stap 4, 2026-12-22): de huisbrede regeling van SAT, alleen lezen,
  // in dezelfde opzet als het Huis-basisoverzicht (twee blokken naast elkaar). Leest de
  // attributen van de gekoppelde SAT-climate; een attribuut dat (na een SAT-update) ontbreekt
  // geeft "–", nooit een fout. Ketel en SAT zijn bewust twee panelen (bouwplan stap 2).
  _satState() {
    const id = this._house?.sat_climate;
    const st = id ? this._hass?.states?.[id] : null;
    return st && !["unknown", "unavailable"].includes(st.state) ? st : null;
  }

  _satRows(pairs) {
    return pairs.map(([label, value]) => `<div class="detail-row"><span>${label}</span><b>${value}</b></div>`).join("");
  }

  _houseSatPanel() {
    if (!this._house?.sat_climate) return `<p class="sub">${t("Nog geen SAT gekoppeld - kies de SAT-regeling bij Instellingen.")}</p>`;
    const st = this._satState();
    if (!st) return `<p class="sub">${t("SAT is nu niet bereikbaar.")}</p>`;
    const a = st.attributes || {};
    const deg = (v) => (v == null || Number.isNaN(Number(v)) ? "–" : `${esc(Number(v).toFixed(1))} °C`);
    const num = (v, unit = "") => (v == null || Number.isNaN(Number(v)) ? "–" : `${esc(Math.round(Number(v)))}${unit}`);
    const yesNo = (v) => (v == null ? "–" : v ? t("ja") : t("nee"));
    const action = { heating: t("Verwarmt"), idle: t("Rust"), off: t("Uit") }[a.hvac_action] || (a.hvac_action ? esc(a.hvac_action) : "–");
    const errors = a.room_errors && typeof a.room_errors === "object" ? Object.values(a.room_errors).map(Number) : null;
    const asking = errors ? errors.filter((e) => e > 0).length : null;
    const pwm = a.pulse_width_modulation_enabled == null ? "–"
      : a.pulse_width_modulation_enabled
        ? `${t("aan")}${a.pulse_width_modulation_duty_cycle != null ? ` (${esc(a.pulse_width_modulation_duty_cycle)})` : ""}`
        : t("uit");
    return `<div class="card room-detailkaart">
        <div class="detail-cols">
          <div class="detail-col">
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${ICONS_SM.target}</span><h4>${t("Regeling")}</h4></div>
              ${this._satRows([
                [t("Status"), action],
                [t("Gevraagd ketel-setpoint"), deg(a.requested_setpoint)],
                [t("Ketel-setpoint"), deg(a.setpoint)],
                [t("Stooklijn"), a.heating_curve == null ? "–" : esc(Number(a.heating_curve).toFixed(1))],
                [t("Buiten (volgens SAT)"), deg(a.outside_temperature)],
                [t("Modulatie"), num(a.relative_modulation_value, " %")],
              ])}
            </div>
          </div>
          <div class="detail-col">
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${ICONS_SM.house}</span><h4>${t("Bijzonderheden")}</h4></div>
              ${this._satRows([
                [t("Ruimtes die vragen"), asking == null ? "–" : `${esc(asking)} / ${esc(errors.length)}`],
                [t("Kranen open"), yesNo(a.valves_open)],
                [t("Aan/uit-regeling (PWM)"), pwm],
                [t("Vorstbeveiliging"), yesNo(a.frost_protection_active)],
                [t("Geblokkeerd door"), a.heating_blocked_by ? esc(a.heating_blocked_by) : t("niets")],
              ])}
            </div>
          </div>
        </div>
      </div>`;
  }

  // SAT-deel van een ruimte (bouwplan stap 4, V1 en V3): hoe SAT deze ruimte ziet, in
  // dezelfde opzet als het paneel SAT op Huis; alleen lezen in v1.0. SAT sleutelt zijn
  // room_errors/room_temperatures op de climate-entiteit van VCC's eigen CV-kraan, dus per
  // kraan van deze ruimte een eigen regel.
  _roomSatPanel(room) {
    if (!this._house?.sat_climate) return `<p class="sub">${t("Nog geen SAT gekoppeld - kies de SAT-regeling bij Huis \u2192 Instellingen.")}</p>`;
    const st = this._satState();
    if (!st) return `<p class="sub">${t("SAT is nu niet bereikbaar.")}</p>`;
    const a = st.attributes || {};
    const errors = a.room_errors || {};
    const temps = a.room_temperatures || {};
    // Meerdere kranen kunnen samen één zone (één climate) zijn: één regel, met alle namen.
    const byZone = new Map();
    for (const d of room.devices || []) {
      if (d.backend_kind !== "cv_zone" || !d.climate_entity_id) continue;
      const z = byZone.get(d.climate_entity_id) || { climate_entity_id: d.climate_entity_id, names: [] };
      if (!z.names.includes(d.name)) z.names.push(d.name);
      byZone.set(d.climate_entity_id, z);
    }
    const zones = [...byZone.values()].map((z) => ({ ...z, name: z.names.join(" + ") }));
    const deg = (v) => (v == null || Number.isNaN(Number(v)) ? "–" : `${esc(Number(v).toFixed(1))} °C`);
    const zoneRows = !zones.length
      ? `<div class="detail-section"><div class="detail-heading"><span class="detail-icon">${ICONS_SM.flame}</span><h4>${t("Deze ruimte")}</h4></div>
          <p class="sub">${t("Geen CV-kraan in deze ruimte: SAT regelt hier niets.")}</p></div>`
      : zones.map((d) => {
      const err = errors[d.climate_entity_id];
      const known = err !== undefined;
      const ask = !known ? "–" : Number(err) > 0 ? T`ja, ${esc(Number(err).toFixed(1))} °C te koud` : t("nee");
      return `<div class="detail-section">
          <div class="detail-heading"><span class="detail-icon">${ICONS_SM.flame}</span><h4>${esc(d.name)}</h4></div>
          ${known ? this._satRows([
            [t("Temperatuur volgens SAT"), deg(temps[d.climate_entity_id])],
            [t("Vraagt warmte"), ask],
          ]) : `<p class="sub">${t("SAT kent deze kraan niet - voeg hem in SAT toe als ruimte.")}</p>`}
        </div>`;
    }).join("");
    return `<div class="card room-detailkaart">
        <div class="detail-cols">
          <div class="detail-col">${zoneRows}</div>
          <div class="detail-col">
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${ICONS_SM.house}</span><h4>${t("SAT voor het huis")}</h4></div>
              ${this._satRows([
                [t("Ketel-setpoint"), deg(a.setpoint)],
                [t("Kranen open"), a.valves_open == null ? "–" : a.valves_open ? t("ja") : t("nee")],
                [t("Geblokkeerd door"), a.heating_blocked_by ? esc(a.heating_blocked_by) : t("niets")],
              ])}
            </div>
          </div>
        </div>
      </div>`;
  }

  // Paneel Ketel (bouwplan stap 4, 2026-12-22): alles van de ketel zelf (OpenTherm Gateway),
  // alleen lezen. Leest de gekoppelde entiteiten (house.boiler + aanvoer/retour) direct uit
  // hass.states; niets gekoppeld of niet beschikbaar = "–", nooit een verzonnen waarde.
  // SAT (de huisbrede regeling) is bewust een eigen paneel, zie het bouwplan.
  _houseBoilerPanel() {
    const states = this._hass?.states || {};
    const boiler = this._house?.boiler || {};
    const st = (key) => {
      const s = boiler[key] ? states[boiler[key]] : null;
      return s && !["unknown", "unavailable"].includes(s.state) ? s : null;
    };
    const on = (key) => (st(key) ? st(key).state === "on" : null);
    const val = (key, digits = 0) => {
      const s = st(key);
      const n = s ? Number(s.state) : NaN;
      if (Number.isNaN(n)) return "–";
      const unit = s.attributes?.unit_of_measurement;
      return `${esc(n.toFixed(digits))}${unit ? ` ${esc(unit)}` : ""}`;
    };
    const yesNo = (v, yes, no) => (v == null ? "–" : v ? t(yes) : t(no));
    const snap = this._house?.energy_snapshot || {};
    const deg = (v) => (v == null ? "–" : `${esc(Number(v).toFixed(1))} °C`);
    const delta = snap.supply_temp != null && snap.return_temp != null ? `${esc((snap.supply_temp - snap.return_temp).toFixed(1))} °C` : "–";
    const anyCoupled = Object.keys(boiler).length || this._house?.supply_temp_sensor || this._house?.return_temp_sensor;
    if (!anyCoupled) return `<p class="sub">${t("Nog geen ketel gekoppeld - koppel de sensoren van de OpenTherm Gateway bij Instellingen.")}</p>`;
    // Status in één woord, in deze volgorde: storing gaat voor, dan tapwater, dan CV.
    const status = on("fault") ? t("Storing")
      : on("dhw_active") ? t("Maakt tapwater")
      : on("ch_active") ? t("Verwarmt CV")
      : on("flame") ? t("Brander aan")
      : [on("fault"), on("dhw_active"), on("ch_active"), on("flame")].some((v) => v === false) ? t("Rust") : "–";
    const row = (label, value) => `<div class="detail-row"><span>${label}</span><b>${value}</b></div>`;
    return `<div class="card room-detailkaart">
        <div class="detail-cols">
          <div class="detail-col">
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${ICONS_SM.flame}</span><h4>${t("Nu")}</h4></div>
              ${row(t("Status"), status)}
              ${row(t("Vlam"), yesNo(on("flame"), "aan", "uit"))}
              ${row(t("Modulatie"), val("modulation"))}
              ${row(t("Aanvoer"), deg(snap.supply_temp))}
              ${row(t("Retour"), deg(snap.return_temp))}
              ${row(t("Verschil (ΔT)"), delta)}
            </div>
          </div>
          <div class="detail-col">
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${ICONS_SM.ketel}</span><h4>${t("Ketel")}</h4></div>
              ${row(t("Waterdruk"), val("pressure", 1))}
              ${row(t("Branduren"), val("burner_hours"))}
              ${row(t("Storing"), yesNo(on("fault"), "ja", "nee"))}
            </div>
          </div>
        </div>
      </div>`;
  }

  // Basisoverzicht van het hele huis (2026-12-22): alleen wat nergens anders al staat.
  // Buiten, CV-vraag, Euroms totaal, kamers op doel en verwarmt nu staan in de header;
  // de ruimtes per stuk in het linkermenu; ketel/gas/tapwater in het netwerk.
  // V34 (bouwplan, besloten 23-12): de kachels van het huis in één plek. Alle getallen komen uit
  // vcc-electric.js (pure, getest): kachels aan, vermogen nu, totaal kachelvermogen, de huisgrens
  // en met P1 de ruimte die er nog over is. Een kachel zonder Vermogen op Hoog telt als onbekend:
  // er wordt niets geschat, en de kaart noemt welke kachel het is.
  _electricSummary() {
    const heaters = (this._rooms || []).flatMap((r) => (r.devices || [])
      .filter((d) => d.backend_kind === "stage")
      .map((d) => ({
        name: d.name, stage: d.actual_power, power_low: d.power_low,
        power_medium: d.power_medium, power_high_watts: d.power_high_watts,
      })));
    // P1 telt alleen mee als de meter in W meet; in kW zou de ruimte op de grens verkeerd zijn.
    const p1Unit = this._hass?.states?.[this._house?.p1_power_sensor]?.attributes?.unit_of_measurement || "W";
    const p1 = this._house?.energy_snapshot?.p1_power;
    return electricSummary(heaters, {
      max_power_watts: this._house?.max_power_watts,
      p1_power: p1Unit === "W" ? p1 : null,
    });
  }

  // De getallen van de kachels, als rijen in een kaart. Leeg als er geen elektrische kachel is.
  _electricRows() {
    const s = this._electricSummary();
    if (!s.total) return "";
    const W = (v) => (v == null ? "–" : `${esc(Math.round(v))} W`);
    const partial = s.nowWatts != null && !s.nowComplete ? ` <span class="muted">${t("(onvolledig)")}</span>` : "";
    const rows = `
      <div class="detail-row"><span>${t("Kachels aan")}</span><b>${T`${s.onCount} van ${s.total}`}</b></div>
      <div class="detail-row"><span>${t("Vermogen nu")}</span><b>${W(s.nowWatts)}${partial}</b></div>
      <div class="detail-row"><span>${t("Totaal kachelvermogen")}</span><b>${W(s.highTotalWatts)}</b></div>
      <div class="detail-row"><span>${t("Huisgrens")}</span><b>${s.maxWatts ? W(s.maxWatts) : t("geen grens")}</b></div>
      ${s.freeWatts == null ? "" : `<div class="detail-row"><span>${t("Ruimte over op P1")}</span><b>${W(s.freeWatts)}</b></div>`}`;
    const warn = s.unknown.map((name) => `<p class="warnbox">⚠ ${T`Vermogen van ${esc(name)} ontbreekt: vul het in via Apparaat wijzigen`}</p>`).join("");
    return rows + warn;
  }

  // De kaart "Elektrische verwarming" in het Euroms-schema, tussen de elektra-aansluiting en de
  // leiding, net als de ketelkaart bij de CV. Nu één SVG met de aansluiting en de leiding (zelfde
  // lijndikte, zelfde schaal als de rest van het netwerk), en een compact kader met een paar
  // getallen in plaats van de hele rijenkaart (eigenaar, 24-12: "het kader met info is niet
  // hellemaal wat we willen; de CV-weergave is nice"). De volledige lijst blijft in het detail.
  _electricCard(displayWidth, width, color, riserX) {
    const s = this._electricSummary();
    const h = 92;
    const W = (v) => (v == null ? "–" : `${esc(Math.round(v))} W`);
    const rows = [
      [t("Kachels aan"), T`${s.onCount} van ${s.total}`],
      [t("Vermogen nu"), `${W(s.nowWatts)}${s.nowWatts != null && !s.nowComplete ? ` <tspan font-weight="400" fill="var(--secondary-text-color)">${esc(t("(onvolledig)"))}</tspan>` : ""}`],
      [t("Huisgrens"), s.maxWatts ? W(s.maxWatts) : t("geen grens")],
    ];
    if (s.unknown?.length) rows.push([t("Vermogen onbekend"), `${esc(s.unknown.length)}`]);
    const rowsSvg = rows.map(([label, value], i) => `
        <text x="${riserX + 6}" y="${31 + i * 13}" fill="var(--secondary-text-color)" font-size="10">${esc(label)}</text>
        <text x="${riserX + 180}" y="${31 + i * 13}" text-anchor="end" fill="var(--primary-text-color)" font-size="10" font-weight="600">${value}</text>`).join("");
    return `<svg viewBox="0 0 ${width} ${h}" width="100%" style="max-width:${displayWidth}px;display:block" role="img" aria-label="${esc(t("Elektrische verwarming"))}">
        <line x1="${riserX}" y1="0" x2="${riserX}" y2="${h}" stroke="${color}" stroke-width="4" stroke-linecap="round"/>
        <rect x="${riserX - 6}" y="0" width="190" height="${h - 18}" rx="10" fill="var(--card-background-color, #fff)" stroke="${color}" stroke-width="2"/>
        <text x="${riserX + 6}" y="15" fill="${color}" font-size="9" font-weight="700" letter-spacing="0.03em">${esc(t("ELEKTRISCHE VERWARMING"))}</text>${rowsSvg}
      </svg>`;
  }

  _houseBasis() {
    const rooms = this._rooms || [];
    const states = this._hass?.states || {};
    // Stroom: P1-vermogen nu tegenover het ingestelde huismaximum.
    const p1 = this._house?.energy_snapshot?.p1_power;
    const p1Unit = states[this._house?.p1_power_sensor]?.attributes?.unit_of_measurement || "W";
    const max = Number(this._house?.max_power_watts) || 0;
    const load = p1 != null && max > 0 && p1Unit === "W" ? Math.round((p1 / max) * 100) : null;
    const stroomRows = this._electricRows() + (!this._house?.p1_power_sensor
      ? `<p class="sub">${t("Geen P1-meter gekoppeld - koppel die bij Instellingen.")}</p>`
      : `<div class="detail-row"><span>${t("Nu")}</span><b>${p1 == null ? "–" : `${esc(Math.round(p1))} ${esc(p1Unit)}`}</b></div>
         <div class="detail-row"><span>${t("Huismaximum")}</span><b>${max > 0 ? `${esc(max)} W` : t("geen grens")}</b></div>
         ${load == null ? "" : `<div class="detail-row"><span>${t("Belasting")}</span><b>${esc(load)}%</b></div>
         <div class="detail-progress elec"><span style="width:${Math.max(0, Math.min(100, load))}%"></span></div>`}`);
    // Gas (2026-12-22, op verzoek van de eigenaar): alleen de basis - debiet nu, verbruik
    // vandaag (meterstand nu min die van middernacht), en waarvoor nu (CV of tapwater) als de
    // opsplitsing te berekenen is. De rest staat in het netwerk en de tab CV.
    const snap = this._house?.energy_snapshot || {};
    const gasSt = this._house?.gas_sensor ? states[this._house.gas_sensor] : null;
    const gasNow = Number(gasSt?.state);
    const base = this._gasDayBase;
    const gasToday = base && base.id === this._house?.gas_sensor && base.value != null && Number.isFinite(gasNow) && gasNow >= base.value
      ? gasNow - base.value : null;
    const m3h = (v) => (v == null || Number.isNaN(Number(v)) ? "–" : `${esc(Number(v).toFixed(2))} m³/h`);
    const split = snap.gas_split;
    const gasRows = !this._house?.gas_sensor
      ? `<p class="sub">${t("Geen gasmeter gekoppeld - koppel die bij Instellingen.")}</p>`
      : `<div class="detail-row"><span>${t("Nu")}</span><b>${m3h(snap.gas_rate)}</b></div>
         <div class="detail-row"><span>${t("Vandaag")}</span><b>${gasToday == null ? "–" : `${esc(gasToday.toFixed(2))} m³`}</b></div>
         ${split ? `<div class="detail-row"><span>${t("Voor CV / tapwater")}</span><b>${m3h(split.gas_for_heating)} / ${m3h(split.gas_for_hot_water)}</b></div>` : ""}`;
    // Aandacht: ruimtes zonder temperatuur en apparaten die Home Assistant niet bereikt.
    const items = new Set();
    for (const r of rooms) {
      if (r.backend_kind !== "setpoint" && r.current_temperature == null) items.add(T`${esc(r.name)}: temperatuur onbekend`);
      for (const d of r.devices || []) {
        if (!d.source) continue;
        const st = states[d.source];
        if (!st || st.state === "unavailable") items.add(T`${esc(d.name)} onbereikbaar`);
      }
    }
    const attention = !this._rooms
      ? `<p class="sub">${t("Laden…")}</p>`
      : items.size
        ? [...items].map((i) => `<div class="detail-row"><span>${i}</span></div>`).join("")
        : `<p class="sub">${t("Alles in orde.")}</p>`;
    // Alleen de kolommen voor wat dit huis heeft (houseHeatKinds): geen gas zonder CV of
    // gasmeter, geen elektrische verwarming zonder elektrische kachels.
    const kinds = houseHeatKinds(this._house, rooms);
    // Detailvenster (V22): Gas en Elektrische verwarming krijgen een knop Details.
    const col = (icon, title, body, open) => `
          <div class="detail-col">
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${icon}</span><h4>${title}</h4>
                ${open ? `<button type="button" class="chip dlg-open" data-house-open="${open}">${t("Details")}</button>` : ""}</div>
              ${body}
            </div>
          </div>`;
    const cols = [
      kinds.gas && col(ICONS_SM.flame, t("Gas"), gasRows, "gas"),
      kinds.electric && col(ICONS_SM.elecHeat, t("Elektrische verwarming"), stroomRows, "p1"),
      col(ICONS_SM.target, t("Aandacht"), attention),
    ].filter(Boolean);
    return `<div class="card room-detailkaart">
        <div class="detail-cols${cols.length === 3 ? " three" : ""}">${cols.join("")}
        </div>
      </div>`;
  }

  // Huis-overzicht (2026-12-16, zesde ronde correctie - "verhouding klopt niet en het zit
  // niet in dezelfde kaart"): CV en Euroms staan nu samen in ÉÉN kaart (was: twee losse
  // kolommen zonder gezamenlijk kader), en allebei hun schema gebruikt exact dezelfde
  // schaal. Beide netwerk-methoden kregen een `minWidth`-parameter (zie de toelichting bij
  // _houseNetwork) - hier wordt vooraf, zonder iets te renderen, de breedte berekend die
  // elk schema zelf nodig zou hebben (dezelfde kaartgrootte/kolomformule als in die
  // methoden), en het grootste van de twee gaat als gezamenlijke ondergrens naar allebei.
  // Zo stretcht width:100% beide SVG's met precies dezelfde zoomfactor, en zijn de kaarten,
  // de leidingdikte en de tekst in CV en Euroms altijd even groot.
  _houseOverviewBody() {
    const kinds = houseHeatKinds(this._house, this._rooms);
    // Eén soort verwarming: die kolom niet over de hele breedte opblazen.
    const single = this._rooms && kinds.cv !== kinds.electric ? " single" : "";
    const cardsX = 66, colWidth = 172, maxCols = 4;
    // Het CV-netwerk heeft altijd de breedte van de ketelrij (zie _houseNetwork): die ondergrens
    // geldt dan ook voor het elektra-netwerk, anders schaalt de elektra-kaart groter.
    let sharedWidth = kinds.cv ? 500 : 350;
    if (this._rooms) {
      const counts = this._houseGroups().flatMap((g) => [
        g.rooms.filter((r) => r.backend_kind !== "setpoint").length,
        g.rooms.flatMap((r) => (r.devices || []).filter((d) => d.backend_kind === "stage")).length,
      ]);
      for (const n of counts) {
        if (!n) continue;
        const cols = Math.min(n, maxCols);
        sharedWidth = Math.max(sharedWidth, cardsX + cols * colWidth - 22 + 16);
      }
    }
    return `
      <div class="card house-ov-card">
        <div class="cv-header">
          <h3 class="house-ov-title">${t("Huis-netwerk")}</h3>
          <div class="cv-outdoor">${t("Buiten")}: <strong>${this._outdoorShort()}</strong></div>
        </div>
        <div class="house-ov-grid">
          ${!this._rooms || kinds.cv ? `<div class="house-ov-col${single}">
            <div class="house-ov-head">
              <span class="house-ov-icon">${ICONS_SM.ketel}</span><h3>${t("CV Installatie")}</h3>
            </div>
            <p class="sub">${t("Warmtevraag per ruimte")}</p>
            ${this._rooms ? this._houseNetwork(sharedWidth) : `<p class="sub">${t("Laden…")}</p>`}
          </div>` : ""}
          ${!this._rooms || kinds.electric ? `<div class="house-ov-col${single}">
            <div class="house-ov-head">
              <span class="house-ov-icon">${ICONS_SM.eurom}</span><h3>${t("Elektrische verwarming")}</h3>
            </div>
            <p class="sub">${t("Elektrische kachels in huis")}</p>
            ${this._rooms ? this._euromNetwork(sharedWidth) : `<p class="sub">${t("Laden…")}</p>`}
          </div>` : ""}
          ${this._rooms && !kinds.cv && !kinds.electric ? `<p class="sub">${t("Nog geen verwarming in VCC - voeg een kachel of kraan toe.")}</p>` : ""}
        </div>
        ${this._fetchedAt ? `<p class="cv-footer">${T`Laatst bijgewerkt: ${esc(this._fetchedAt.toLocaleTimeString(LOC))}`}</p>` : ""}
      </div>`;
  }

  // Stap F: de buitentemperatuur-bron hoort op huisniveau ingesteld te worden (panel/house
  // / panel/set_house), niet per apparaat - dit dev-paneel toont die bron sowieso al alleen
  // hier (Sensoren, Stap C, toont hem per apparaat alleen ter info, read-only), dus van
  // dubbel instellen was al geen sprake; dit voegt het ontbrekende stuk toe: ze ook kunnen
  // kiezen. Admin-only, dezelfde weg als vcc-panel.js's _houseOutdoorBlock.
  // Huis-pagina: wat eerder vaag bovenin "Ruimtes" stond (de buitenbron-keuze) en wat per
  // ruimte verspreid stond (house_priority) samen op één plek, plus de instellingen die
  // vcc-panel.js's wizard "Algemeen" noemt (alles buiten HEATER_KEYS) - geschreven naar
  // elke kachel tegelijk via _setGeneralValue, zelfde weg als die wizard's _saveGeneral.
  _houseSettingsPage() {
    const admin = this._hass?.user?.is_admin;
    // Alleen ruimtes met een elektrische kachel: house_priority is de terugschakelvolgorde van
    // elektrische kachels, voor een ruimte met alleen CV betekent het niets (de eigenaar,
    // 2026-12-23).
    const rooms = (this._rooms || []).filter((r) => r.house_priority_entry_id != null
      && (r.devices || []).some((d) => d.backend_kind === "stage"));
    // Twee kolommen (2026-12-16, achtste ronde): rijen i.p.v. een tabel, zodat ze net als
    // de rest van de Instellingen-pagina in .device-cols passen op brede schermen.
    const priorityRows = rooms.length
      ? `<div class="prio-grid">${rooms.map((r) => `<div class="prio-row"><span>${esc(r.name)}</span>
          ${admin
            ? `<input type="number" min="0" max="9" step="1" value="${esc(r.house_priority ?? 0)}" data-house-priority="${esc(r.key)}">`
            : `<b>${fmt(r.house_priority, 0)}</b>`}</div>`).join("")}</div>`
      : `<p class="sub">${this._rooms ? t("Geen ruimtes gevonden.") : t("Laden…")}</p>`;

    const entryIds = this._allEntryIds();
    const first = entryIds.map((id) => this._deviceSettings[id]).find((s) => s && s.specs);
    // room_priority en house_priority horen hier niet: die hebben al hun eigen, enige
    // bewerkplek (room_priority per apparaat in Instellingen, house_priority in de tabel
    // hierboven) - stonden ze hier ook, dan overschrijft deze "naar elke kachel"-knop ze
    // allemaal tegelijk, precies de dubbele-bewerkplek-fout die de eigenaar meldde
    // (2026-12-16). Eén instelling, één bewerkplek.
    const general = (first?.specs || []).filter((x) => !HEATER_KEYS.includes(x.key) && !NOT_GENERAL_KEYS.includes(x.key)
      && this._generalEntryIds(x.key).length)
      // De getoonde waarde komt van een apparaat waar de instelling voor geldt.
      .map((x) => ({ ...x, value: this._deviceSettings[this._generalEntryIds(x.key)[0]]?.specs?.find((y) => y.key === x.key)?.value ?? x.value }));
    const differs = (key) => {
      const ids = this._generalEntryIds(key);
      if (ids.length < 2) return "";
      const vals = ids.map((id) => this._deviceSettings[id]?.specs?.find((x) => x.key === key)?.value);
      if (new Set(vals).size < 2) return "";
      return `<span class="badge">${t("verschilt per kachel")}</span>`;
    };
    const field = (x) => `<div class="card wfield"><div class="wlabel"><b>${esc(t(NAME_NL[x.key] ?? x.name))}</b> ${differs(x.key)}</div>
        <p class="sub">${esc(t(DESC_NL[x.key] ?? x.description ?? ""))}</p>
        ${admin
          ? `<input type="number" data-general-setting="${esc(x.key)}" min="${x.min}" max="${x.max}" step="${x.step}" value="${esc(num(x.value) ?? x.value)}"> <span class="muted">${esc(x.unit)}</span>`
          : `<b>${fmt(x.value, String(x.step).includes(".") ? 1 : 0)}</b> <span class="muted">${esc(x.unit)}</span>`}</div>`;
    const generalBlock = !entryIds.length
      ? ""
      : !first
        ? `<p class="sub">${t("Laden…")}</p>`
        : general.length
          ? `<div class="grid wfields">${general.map(field).join("")}</div>`
          : `<p class="sub">${t("Geen instellingen gevonden.")}</p>`;

    // Eigen kader per onderdeel (twaalfde ronde: "het bovenste deel staat nog los zonder
    // vakken"), zelfde opmaak als de ruimtepagina (.card h3 heeft al de kopstijl-lijn).
    return `${this._systemBackupCard()}
      <div class="card">
        <h3>${t("Buitentemperatuur")}</h3>
        <p class="sub">${t("Welke sensor of weerstation VCC voor het hele huis als buitentemperatuur gebruikt.")}</p>
        ${this._houseOutdoorPicker()}
      </div>
      <div class="card">
        <h3>${t("Huis-energiesensoren")}</h3>
        <p class="sub">${t("Voor het ketel-infoblok en de kleur van de CV-leidingen in het Huis-netwerk. Leeg = \u2013 in het infoblok en grijze leidingen.")}</p>
        ${this._houseEnergyPicker()}
      </div>
      <div class="card">
        <h3>${t("Ketel (OpenTherm Gateway)")}</h3>
        <p class="sub">${t("Voor het paneel Ketel op Huis. Alleen lezen: VCC stuurt de ketel niet.")}</p>
        ${this._houseBoilerPicker()}
      </div>
      <div class="card">
        <h3>${t("SAT-regeling")}</h3>
        <p class="sub">${t("Voor het paneel SAT op Huis en het SAT-deel van elke ruimte. Alleen lezen.")}</p>
        ${this._hass?.user?.is_admin
          ? `<div class="wfields"><div class="card wfield"><div class="wlabel"><b>${t("SAT-regeling")}</b></div>${this._entityPicker("sat_climate", this._house?.sat_climate)}</div></div>`
          : `<div class="detail-row"><span>${t("SAT-regeling")}</span><b>${esc(this._house?.sat_climate ? (this._hass?.states?.[this._house.sat_climate]?.attributes?.friendly_name || this._house.sat_climate) : "–")}</b></div>`}
      </div>
${!this._rooms || rooms.length ? `      <div class="card">
        <h3>${t("House-prioriteit per ruimte")}</h3>
        <p class="sub">${t("De volgorde waarin de elektrische kachels terugschakelen als de huisaansluiting vol raakt: een lager nummer houdt zijn vermogen het langst. Werkt pas met een huismaximum (hierboven) en Vermogen op Hoog per kachel. Het verdelen van de CV-ketel over de ruimtes doet SAT.")} ${t("Dit is de enige plek om dit te wijzigen.")}</p>
        <p class="sub">${t("Anders dan Room-prioriteit (bij Instellingen per apparaat): dat bepaalt de volgorde tussen apparaten binnen één ruimte, dit bepaalt de volgorde tussen ruimtes.")}</p>
        ${priorityRows}
      </div>` : ""}
      <div class="card">
        <h3>${entryIds.length > 1 ? t("Algemeen (geldt voor alle kachels)") : t("Algemeen (geldt voor deze kachel)")}</h3>
        <p class="sub">${entryIds.length > 1 ? t("Een wijziging hier wordt naar elke kachel geschreven.") : ""}</p>
        ${generalBlock}
      </div>
      <div class="card">
        <h3>${t("Elektrische verwarming")}</h3>
        <p class="sub">${t("Huis-maximum vermogen: de hoofdaansluiting van het huis, in Watt. Leeg laat de begrenzing uit - dan verandert er niets totdat hier een echt getal staat.")}</p>
        <div class="wfields">
          <div class="card wfield"><div class="wlabel"><b>${t("Huis-maximum vermogen")}</b></div>
            ${admin
              ? `<input type="number" min="0" step="50" data-house-power value="${esc(this._house?.max_power_watts ?? "")}" placeholder="${t("geen grens")}"> <span class="muted">W</span>`
              : (this._house?.max_power_watts ? `<b>${esc(this._house.max_power_watts)}</b> <span class="muted">W</span>` : `<span class="muted">${t("geen grens")}</span>`)}</div>
          <div class="card wfield"><div class="wlabel"><b>${t("Ketel-maximum gas")}</b></div>
            ${admin
              ? `<input type="number" min="0" step="0.1" data-house-gas-max value="${esc(this._house?.gas_max_m3h ?? "")}" placeholder="${t("niet ingesteld")}"> <span class="muted">m³/${t("uur")}</span>`
              : (this._house?.gas_max_m3h ? `<b>${esc(this._house.gas_max_m3h)}</b> <span class="muted">m³/${t("uur")}</span>` : `<span class="muted">${t("niet ingesteld")}</span>`)}</div>
          <div class="card wfield"><div class="wlabel"><b>${t("Gasmeter voedt ook andere toestellen")}</b></div>
            ${admin
              ? `<label><input type="checkbox" data-house-gas-other ${this._house?.gas_other_appliances ? "checked" : ""}> ${t("Ja, bijvoorbeeld een gasfornuis")}</label>`
              : `<span class="muted">${this._house?.gas_other_appliances ? t("Ja") : t("Nee")}</span>`}</div>
        </div>
        <p class="sub">${t("Vermogen op Hoog per kachel en het ruimte-maximum (groep/zekering) staan bij elke kachel, bij Instellingen.")}</p>
      </div>`;
  }

  // Bouwplan V4 (2026-12-22): elke sensorkeuze gebruikt dezelfde regels (vcc-sensors.js) -
  // alleen wat bij het veld past, het beste voorstel bovenaan, nooit een vaste entity-id, en
  // altijd "toon alle sensoren" voor een sensor zonder apparaatklasse. De huidige keuze staat
  // er altijd in, ook als die niet (meer) aan de regels voldoet.
  _entityPicker(field, current) {
    const states = this._hass?.states || {};
    const { suggested, fitting, others } = rankEntities(field, states, this._hass?.entities);
    const showAll = this._showAllSensors.has(field);
    const name = (e) => esc(states[e]?.attributes?.friendly_name || e);
    if (customElements.get("ha-entity-picker")) {
      // V36c (bouwplan, 2026-12-23, de eigenaar): de kiezer van HA zoekt en toont het bekende
      // uiterlijk, gefilterd op wat bij het veld past. Het beste voorstel staat erboven als knop,
      // en "toon alle sensoren" zet het filter uit. Is de kiezer er niet, dan de eigen lijst hieronder.
      const best = suggested[0] && suggested[0] !== current ? suggested[0] : null;
      return `<div class="entity-pick">
        ${best ? `<button type="button" class="btn-pill" data-pick-best="${esc(field)}|${esc(best)}">${t("Voorstel")}: ${name(best)}</button>` : ""}
        <ha-entity-picker data-house-outdoor="${esc(field)}" data-current="${esc(current || "")}"></ha-entity-picker>
        ${showAll ? "" : `<button type="button" class="btn-pill" data-pick-all="${esc(field)}">${t("Toon alle sensoren\u2026")}</button>`}
      </div>`;
    }
    const opts = (list) => list.map((e) => `<option value="${esc(e)}" ${e === current ? "selected" : ""}>${name(e)}</option>`).join("");
    const group = (label, list) => (list.length ? `<optgroup label="${esc(label)}">${opts(list)}</optgroup>` : "");
    const listed = new Set([...suggested, ...fitting, ...(showAll ? others : [])]);
    const extra = current && !listed.has(current) ? [current] : [];
    return `<select data-house-outdoor="${field}"><option value="">${t("Geen")}</option>`
      + group(t("Huidige keuze"), extra)
      + group(t("Voorstel"), suggested)
      + group(suggested.length ? t("Overige passende") : t("Passend"), fitting)
      + (showAll ? group(t("Alle andere"), others) : (others.length ? `<option value="__all__">${t("Toon alle sensoren\u2026")}</option>` : ""))
      + `</select>`;
  }

  _houseOutdoorPicker() {
    const admin = this._hass?.user?.is_admin;
    if (!admin) return "";
    return `<div class="wfields">
        <div class="card wfield"><div class="wlabel"><b>${t("Weerbron (eerst)")}</b></div>${this._entityPicker("outdoor_weather", this._house?.outdoor_weather)}</div>
        <div class="card wfield"><div class="wlabel"><b>${t("Buitensensor (anders)")}</b></div>${this._entityPicker("outdoor_sensor", this._house?.outdoor_sensor)}</div>
      </div>`;
  }

  // 2026-12-21, op verzoek van de eigenaar: de sensoren die "Huis-energie stap 1-2"
  // (house.py, energy_snapshot()) al kent, nu ook echt instelbaar in de UI - eerder was
  // er alleen het backend-model, geen scherm om ze te koppelen.
  _houseBoilerPicker() {
    const admin = this._hass?.user?.is_admin;
    const states = this._hass?.states || {};
    const boiler = this._house?.boiler || {};
    const fields = [
      ["flame", t("Vlam")], ["ch_active", t("Verwarmt CV")], ["dhw_active", t("Maakt tapwater")],
      ["fault", t("Storing")], ["modulation", t("Modulatie")], ["pressure", t("Waterdruk")],
      ["burner_hours", t("Branduren")],
      ["gas_ch", t("Gas voor CV (m³/h)")], ["gas_dhw", t("Gas voor tapwater (m³/h)")],
    ];
    if (!admin) {
      return fields.map(([key, label]) => `<div class="detail-row"><span>${label}</span><b>${esc(boiler[key] ? (states[boiler[key]]?.attributes?.friendly_name || boiler[key]) : "\u2013")}</b></div>`).join("");
    }
    return `<div class="wfields">${fields.map(([key, label]) =>
      `<div class="card wfield"><div class="wlabel"><b>${label}</b></div>${this._entityPicker(`boiler_${key}`, boiler[key])}</div>`).join("")}</div>`;
  }

  _houseEnergyPicker() {
    const admin = this._hass?.user?.is_admin;
    const states = this._hass?.states || {};
    const fields = [
      ["p1_power_sensor", t("Vermogen (P1)")],
      ["gas_sensor", t("Gas")],
      ["hot_water_flow_sensor", t("Tapwaterdebiet")],
      ["water_meter_sensor", t("Watermeter")],
      ["supply_temp_sensor", t("Aanvoertemperatuur")],
      ["return_temp_sensor", t("Retourtemperatuur")],
    ];
    if (!admin) {
      return fields.map(([key, label]) => {
        const id = this._house?.[key];
        return `<div class="detail-row"><span>${label}</span><b>${esc(id ? (states[id]?.attributes?.friendly_name || id) : "\u2013")}</b></div>`;
      }).join("");
    }
    return `<div class="wfields">${fields.map(([key, label]) =>
      `<div class="card wfield"><div class="wlabel"><b>${label}</b></div>${this._entityPicker(key, this._house?.[key])}</div>`).join("")}
      </div>
      <p class="sub">${t("Geen watermeter? Dan telt VCC het tapwater per dag zelf op uit het debiet (iets minder nauwkeurig).")}</p>`;
  }
}

// Stap G: letterlijke port van vcc-panel.js's chartSeries(data, heater) - zelfde vorm
// (een object met heater.source/heater.climate) zodat deze functie straks ongewijzigd
// meekan naar de volledige zoom/pan-grafiek; alleen de aanroeper hier geeft een device
// (met climate_entity_id i.p.v. climate) in plaats van vcc-panel.js's heater-object door.
function chartSeries(data, heater) {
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

const STAGE_FILL = { low: "var(--vcc-low)", medium: "var(--vcc-medium)", high: "var(--vcc-high)" };

const STAGE_LEGEND = ["low", "medium", "high"].map((k) => ({ color: STAGE_FILL[k], label: MANUAL_POWER_LABEL[k] }));
const STAGE_PCT = { off: 0, low: 40, medium: 60, high: 100 };

// Kleine 16px-lijniconen voor de huisstatus-kaart's segment-labels - puur decoratief, geen
// aparte kleurenset nodig (erft currentColor), dus geen nieuwe stijlafspraak.
const ICONS_SM = {
  house: `<svg viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M12 3 2 12h3v8h5v-6h4v6h5v-8h3z"/></svg>`,
  ketel: `<svg viewBox="0 0 24 24" width="14" height="14"><path fill="currentColor" d="M12 2c1.2 2.6-1.6 4-1.9 6.6-.2 1.7 1 2.9 2.4 2.5 1-.3 1.4-1.3 1.1-2.3 1.7 1 2.9 3 2.9 5.2a5 5 0 0 1-10 0c0-4.8 3.6-7.3 5.5-12Z"/></svg>`,
  eurom: `<svg viewBox="0 0 24 24" width="14" height="14"><rect x="7" y="3" width="10" height="18" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9 8h6M9 12h6M9 16h6" stroke="currentColor" stroke-width="1.4"/></svg>`,
  outdoor: `<svg viewBox="0 0 24 24" width="14" height="14"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" stroke-width="1.6"/></svg>`,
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
const GENERAL_STAGE_KEYS = ["medium", "high"];
const GENERAL_CV_KEYS = ["anticipation_max"];
const NOT_GENERAL_KEYS = ["room_priority", "house_priority", "room_max_power_watts"];
// Ruimte-instellingen: één waarde per ruimte (room_settings.py), getoond in _roomSettingsCard.
const ROOM_KEYS = ["intervention", "house_priority", "room_max_power_watts"];
const STAGE_ONLY_KEYS = ["power_low", "power_medium", "power_high_watts", "heater_limit", "lead_low", "lead_medium", "lead_high", "lead_cap", "lead_fade_after", "lag_minutes"];
// Stap 6b: één zin waarom de vermogensgrens een kachel lager houdt (kachelkaart, tab
// Elektrische verwarming, regelpad) - zelfde tekst op elke plek.
// De redenen van de bandadvies en de ingrijpfactor (vcc-regelpad.js) in NL en EN. Een reden die
// niet herkend wordt, staat als ruwe tekst (ontbreekt de vertaling, dan blijft het Engels).
function bandReasonText(r, labels) {
  const stage = (s) => labels?.[s] ?? s;
  switch (r.code) {
    case "atTarget": return t("op of boven het doel");
    case "restart": return T`tekort ${fmt(r.delta, 2, " °C")}, onder de herstartgrens van ${fmt(r.hysteresis, 2, " °C")}`;
    case "thresholds": return T`tekort ${fmt(r.delta, 2, " °C")}; drempels medium ${fmt(r.medium, 2, " °C")}, high ${fmt(r.high, 2, " °C")}, hysterese ${fmt(r.hysteresis, 2, " °C")}; was ${stage(r.was)}`;
    case "manual": return T`handmatige stand ${stage(r.stage)}`;
    default: return esc(r.text);
  }
}

function mixReasonText(r) {
  switch (r.code) {
    case "mixed": return t("gemengd: band en geleerd advies samen");
    case "bandOffLearned": return t("band zegt uit; het geleerde deel loopt door tot net boven het doel");
    case "bandOffStays": return t("band zegt uit; uit blijft uit");
    default: return esc(r.text);
  }
}

function powerLimitText(limit, labels) {
  const want = labels?.[limit.desired] ?? limit.desired;
  return limit.by === "house" ? T`Teruggeschakeld: huisaansluiting vol (wil ${want}).`
    : T`Teruggeschakeld: groep van de ruimte vol (wil ${want}).`;
}

const HEATER_KEYS = ["intervention", "power_low", "power_medium", "lead_low", "lead_medium", "lead_high", "lead_cap", "lead_fade_after", "lag_minutes", "heater_limit", "power_high_watts"];
const CL = 42, CR = 8;
const HOUSE_HISTORY = "__house";

function viewBounds(view, f0, f1) {
  const span = Math.min(view.t1 - view.t0, f1 - f0);
  let a = Math.max(f0, view.t0);
  if (a + span > f1) a = f1 - span;
  return [a, a + span];
}

function timeLabel(t, span) {
  const d = new Date(t);
  if (span > 36 * 3600 * 1000) return d.toLocaleDateString(LOC, { weekday: "short", day: "numeric" }) + " " + d.toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" });
}

// Voor <input type="datetime-local">: lokale tijd zonder tijdzone-suffix, precisie op de minuut.
function isoLocal(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function periodLabel(t0, t1) {
  const d = (t) => new Date(t).toLocaleString(LOC, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return `${d(t0)} - ${d(t1)}`;
}

// Zoveel tijdlabels als er naast elkaar passen (een label ~55 px breed), hooguit 7.
function niceStep(span, cw = 320) {
  const steps = [15, 30, 60, 120, 180, 360, 720, 1440].map((m) => m * 60000);
  const max = Math.max(3, Math.min(7, Math.floor((cw - CL - CR) / 55)));
  return steps.find((st) => span / st <= max) || steps[steps.length - 1];
}

// Value at time t: last point at or before t (step) or interpolated (line) - letterlijke port.
function seriesAt(ser, t) {
  const pts = ser.points;
  if (!pts.length || t < pts[0].t) return null;
  let i = 0;
  while (i + 1 < pts.length && pts[i + 1].t <= t) i++;
  if (ser.step || i + 1 >= pts.length) return ser.future && i + 1 >= pts.length && t > pts[i].t + 6e5 ? null : pts[i].v;
  const a = pts[i], b = pts[i + 1];
  return a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t);
}

// Merge consecutive history rows with the same stage into one block - letterlijke port.
function stageBands(heating, t1, y, h) {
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
function renderTimeChart(spec, hidden, below = "") {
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
    const ystep = (hi - lo) < 3 ? (hi - lo) / 2 : Math.max(panel.unit === "%" ? 50 : 1, Math.round((hi - lo) / 3));
    const ylabel = (v) => (Math.abs(v) >= 10000 ? `${Math.round(v / 1000)}k` : String(Math.round(v * 100) / 100));
    for (let v = lo; panel.series.length && v <= hi + 1e-9; v += ystep) {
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
      return `<rect x="${x(b.t0).toFixed(1)}" y="${b.y ?? T}" width="${w.toFixed(1)}" height="${b.h ?? H - T - B}" fill="${b.color}" rx="${b.rx ?? 0}"/>`;
    }).join("");
    const lines = visible.map((ser) => `<path d="${path(ser)}" fill="none" stroke="${ser.color}" stroke-width="${ser.width || 2}"
      ${ser.dash ? `stroke-dasharray="${ser.dash}"` : ""} stroke-linejoin="round" stroke-linecap="round"/>`).join("");
    const nowLine = now > t0 && now < t1 ? `<line x1="${x(now)}" x2="${x(now)}" y1="${T}" y2="${H - B}" stroke="currentColor" stroke-opacity="0.35" stroke-dasharray="2 2"/>` : "";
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
function renderNav(spec, room) {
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
const EN = {
  "Trend laden…": "Loading trend…",
  "Laatste 24 uur": "Last 24 hours",
  "Open in Home Assistant:": "Open in Home Assistant:",
  "Open de tab CV": "Open the Heating tab",
  "Open de gasgrafiek": "Open the gas chart",
  "Open de tab Tapwater": "Open the Hot water tab",
  "Gasmeter": "Gas meter",
  "De volgorde waarin de elektrische kachels terugschakelen als de huisaansluiting vol raakt: een lager nummer houdt zijn vermogen het langst. Werkt pas met een huismaximum (hierboven) en Vermogen op Hoog per kachel. Het verdelen van de CV-ketel over de ruimtes doet SAT.": "The order in which the electric heaters step down when the house connection runs full: a lower number keeps its power longest. Only works once a house maximum (above) and Power on High per heater are set. Dividing the boiler over the rooms is SAT's job.",
  "Huisbrede prioriteit: de volgorde waarin elektrische kachels terugschakelen als de huisaansluiting vol raakt. Een lager nummer houdt zijn vermogen het langst.": "House-wide priority: the order in which electric heaters step down when the house connection runs full. A lower number keeps its power longest.",
  "Elektrische verwarming samen (geschat)": "Electric heating together (estimated)",
  "Elektrische verwarming staat aan": "Electric heating is on",
  "geen elektrische kachels": "no electric heaters",
  "Elektrische verwarming": "Electric heating",
  "Geen elektrische kachels in het huis.": "No electric heaters in the house.",
  "Hele huis (P1)": "Whole house (P1)",
  "Terugschakelen": "Stepping down",
  "Komt het huis boven het maximum, dan schakelt eerst de kachel onderaan de lijst terug (hoogste House-prioriteit). Bovenaan houdt zijn vermogen het langst.": "When the house goes over its maximum, the heater at the bottom of the list steps down first (highest House priority). The top one keeps its power longest.",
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
  "Met de P1-meter telt ook de rest van het huis mee (oven, wasmachine, laadpaal). Terugschakelen gaat meteen; weer opschakelen pas na 5 minuten ruimte. Valt de meting weg, dan tellen alleen de kachels.": "With the P1 meter the rest of the house counts too (oven, washing machine, charging point). Stepping down happens at once; stepping up again only after 5 minutes of room. If the reading drops out, only the heaters count.",
  "Zonder P1-meter tellen alleen de kachels zelf mee, niet de rest van het huis.": "Without a P1 meter only the heaters themselves count, not the rest of the house.",
  "Geen gasmeter gekoppeld - koppel die bij Instellingen.": "No gas meter coupled - couple one under Settings.",
  "Voor CV / tapwater": "For heating / hot water",
  "Laag": "Low",
  "Midden": "Medium",
  "Hoog": "High",
  "Buiten en warmtevraag": "Outdoor and heat demand",
  "Vraag per ruimte": "Demand per room",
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
  "Past niet bij deze soort:": "Does not fit this kind:", "Toevoegen als {}": "Add as {}", "niet te regelen door VCC": "VCC cannot control this",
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
  "Samen met {} komt deze ruimte op {} W, boven het maximum van {} W. Dat mag: willen ze tegelijk, dan verdeelt de Room-prioriteit het vermogen en blijft de groep onder het maximum.":
    "Together with {} this room comes to {} W, above its maximum of {} W. That is allowed: when they all want to heat, the room priority shares the power and the group stays under its maximum.",
  "Geldt voor de hele ruimte.": "Applies to the whole room.",
  "Volgorde waarin kachels terugschakelen als de huisaansluiting vol raakt: een lager nummer houdt zijn vermogen het langst.": "Order in which heaters step down when the house connection is full: a lower number keeps its power longest.",
  "Volgorde tussen de apparaten in deze ruimte (nu: {}): een lager nummer levert eerst.": "Order between the devices in this room (now: {}): a lower number delivers first.",
  "Nog niet ingesteld: VCC bewaakt de groep van deze ruimte nu niet.": "Not set yet: VCC does not guard this room's circuit now.",
  "Nog niet ingesteld: deze kachel telt niet mee voor de ruimte- en huisgrens.": "Not set yet: this heater does not count toward the room and house limit.",
  "Vul het huismaximum in.": "Fill in the house maximum.",
  "Verplicht: hiermee voorkomt VCC dat een groep of de huisaansluiting overbelast raakt. Kijk op het typeplaatje van de kachel en in de meterkast.": "Required: this is how VCC keeps a circuit or the house connection from being overloaded. See the heater's rating plate and the fuse box.",
  "Wat de kachel op de hoogste stand trekt (typeplaatje).": "What the heater draws on its highest stage (rating plate).",
  "Wat de groep of zekering van deze ruimte mag leveren, voor alle kachels samen. Bijvoorbeeld 16 A × 230 V = 3680 W.": "What this room's circuit or fuse may deliver, for all heaters together. For example 16 A × 230 V = 3680 W.",
  "Al ingesteld; wijzigen kan bij Huis > Instellingen.": "Already set; change it under House > Settings.",
  "Wat de hele huisaansluiting mag leveren. Bijvoorbeeld 3 × 25 A × 230 V = 17250 W.": "What the whole house connection may deliver. For example 3 × 25 A × 230 V = 17250 W.",
  "Leeg laten = 40%.": "Empty = 40%.", "Leeg laten = 60%.": "Empty = 60%.",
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
  "Vermogen op Hoog": "Power on High",
  "Laag, deel van Hoog": "Low, share of High",
  "Midden, deel van Hoog": "Medium, share of High",
  "Maximum van de ruimte": "Room maximum",
  "Een kamersensor maakt de regeling nauwkeuriger. Zonder sensor gebruikt VCC de meting van het apparaat.": "A room sensor makes control more accurate. Without one VCC uses the device's own reading.",
  "Geen temperatuursensor in deze ruimte gevonden.": "No temperature sensor found in this room.",
  "Begin veilig: met de ingrijpfactor op 0% kijkt VCC eerst alleen mee en leert.": "Start safe: with the intervention factor at 0% VCC only watches and learns at first.",
  "Doeltemperatuur": "Target temperature",
  "Werkwijze": "Method",
  "Klopt alles? Dan voegt VCC het apparaat toe.": "All correct? Then VCC adds the device.",
  "Kopie van {}": "Copy of {}",
  "Backup: {}": "Backup: {}",
  "Soort": "Kind",
  "Geleerde waarden": "Learned values",
  "meenemen": "take along",
  "niet ingesteld": "not set",
  "Kamersensoren": "Room sensors",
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
  "niets": "nothing",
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
  "Low {} W · Medium {} W · High {} W": "Low {} W · Medium {} W · High {} W",
  "Het eigen vermogen van deze kachel op High, in Watt. Low en Medium (bij Vermogen hierboven) worden hier automatisch uit teruggerekend. 0 laat het open: dan geldt geen huis- of ruimtegrens voor deze kachel.":
    "This heater’s own power on High, in Watt. Low and Medium (under Power above) are worked out from this automatically. 0 leaves it unset: no house or room power limit applies to this heater.",
  "Maximaal gecombineerd vermogen, in Watt, dat de groep/zekering van deze ruimte mag trekken. 0 betekent geen grens.":
    "Maximum combined power, in Watt, this room’s own group or fuse may draw. 0 means no limit.",
  "Lerende regeling": "Learning control", "Bandregeling": "Band control", "Eco van de kachel": "Heater eco", "1-op-1 doorgeven": "1:1 passthrough",
  "VCC kiest, en leert van je kamer": "VCC chooses, and learns from your room", "VCC kiest met vaste drempels": "VCC chooses with fixed thresholds",
  "de kachel kiest zelf (Eco)": "the heater chooses itself (Eco)", "de kachel kiest zelf; VCC geeft alleen het doel door": "the heater chooses itself; VCC only passes the target through",
  "VCC mengt de bandregeling met wat het over je kamer geleerd heeft, volgens de ingrijpfactor. Bij 0% werkt het precies als de bandregeling.":
    "VCC mixes band control with what it has learned about your room, according to the intervention factor. At 0% it works exactly like band control.",
  "VCC kiest Low, Medium of High uit het verschil tussen doel en kamer, en zet de kachel uit op het doel. Er wordt niets geleerd dat meestuurt.":
    "VCC chooses Low, Medium or High from the difference between target and room, and switches the heater off at the target. Nothing learned influences this.",
  "VCC zet de kachel in zijn eigen Eco-stand en laat de stand aan de kachel. VCC zet hem alleen uit als de thermostaat uit staat of het te warm wordt.":
    "VCC sets the heater to its own Eco stage and leaves the stage to the heater. VCC only turns it off if the thermostat is off or it gets too warm.",
  "VCC stuurt Uit/Aan en het doel 1-op-1 door; de kachel regelt zelf (en kan naar zijn eigen Auto gaan).":
    "VCC passes Off/On and the target through 1:1; the heater controls itself (and can go to its own Auto).",
  // Instellingen: NAME_NL/DESC_NL
  "Vermogen Low": "Power Low", "Vermogen Medium": "Power Medium",
  "Ingrijpfactor": "Intervention factor", "Bijstuurkracht": "Correction strength", "Trage correctie": "Slow correction", "Te warm gemeten op Low": "Overread on Low",
  "Te warm gemeten op Medium": "Overread on Medium", "Te warm gemeten op High": "Overread on High", "Naijltijd": "Lag time",
  "Maximaal te warm gemeten": "Maximum overread", "Vangnet: te warm gemeten afbouwen na": "Safety net: fade overread after",
  "Drempel Medium": "Threshold Medium", "Drempel High": "Threshold High", "Opnieuw aan vanaf": "Back on from", "Stabiliteitsvertraging": "Stability delay",
  "Maximale overshoot": "Maximum overshoot", "Harde grens kachelmeting": "Hard limit on heater reading", "Handmatige stand en handbediening duren": "Manual stage and hand control last",
  "Wachttijd terugmelding": "Feedback wait time", "Room-prioriteit": "Room priority", "House-prioriteit": "House priority",
  "Maximale boost op het doel": "Maximum boost on the target",
  "Tekort waarbij Medium in aanmerking komt. Hysterese en stabiliteitsvertraging gelden ook.":
    "Shortfall at which Medium comes into play. Hysteresis and stability delay also apply.",
  "Tekort waarbij High in aanmerking komt. Moet groter zijn dan de drempel voor Medium.":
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
  "Hoeveel de eigen meting van de kachel voorloopt op de kamer na een tijdje op Low. Startwaarde: met een kamersensor leert VCC dit zelf.":
    "How far the heater's own reading runs ahead of the room after a while on Low. Starting value: with a room sensor, VCC learns this itself.",
  "Hoeveel de eigen meting van de kachel voorloopt op de kamer na een tijdje op Medium. Startwaarde: met een kamersensor leert VCC dit zelf.":
    "How far the heater's own reading runs ahead of the room after a while on Medium. Starting value: with a room sensor, VCC learns this itself.",
  "Hoeveel de eigen meting van de kachel voorloopt op de kamer na een tijdje op High. Startwaarde: met een kamersensor leert VCC dit zelf.":
    "How far the heater's own reading runs ahead of the room after a while on High. Starting value: with a room sensor, VCC learns this itself.",
  "Vermogen van Low als procent van High (Alutherm 2000: 800 van 2000 W = 40 %). Gebruikt door de lerende regeling en de blokplanner. Een andere waarde verandert wat het geleerde verliesgetal betekent: wis de leerdata na een grote wijziging.":
    "Power of Low as a percentage of High (Alutherm 2000: 800 of 2000 W = 40%). Used by learning control and the block planner. A different value changes what the learned loss figure means: clear the learned data after a large change.",
  "Vermogen van Medium als procent van High (Alutherm 2000: 1200 van 2000 W = 60 %). Moet boven Low liggen.":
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
  "Bediening": "Control", "Regelpad": "Control path", "Optimalisatie": "Optimization", "Sensoren": "Sensors", "Grafieken": "Charts", "Instellingen": "Settings",
  "Kachel (standen)": "Heater (stages)", "CV-thermostaat": "Heating thermostat", "Radiatorkraan": "Radiator valve",
  "Instellingen die voor alle kachels gelden staan op de Huis-tab.": "Settings that apply to every heater are on the House tab.",
  "Woning": "House",
  "Verwarmt": "Heating",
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
  "Algemeen (geldt voor deze kachel)": "General (applies to this heater)",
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
  "Anders dan Room-prioriteit (bij Instellingen per apparaat): dat bepaalt de volgorde tussen apparaten binnen één ruimte, dit bepaalt de volgorde tussen ruimtes.":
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
  "Geen kamersensoren; VCC schat de kamer uit de kachelmeting.": "No room sensors; VCC estimates the room from the heater reading.",
  "Geen ruimtes gevonden.": "No rooms found.",
  "Geen vraag, staat uit.": "No demand, off.",
  "Geleverde stand": "Delivered stage",
  "Gevraagd vermogen": "Requested power",
  "Handmatige stand": "Manual stage",
  "Hele periode": "Whole period",
  "{} uur": "{} h",
  "Vraag {}": "Demand {}",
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
  "House-prioriteit": "House priority",
  "House-prioriteit per ruimte": "House priority per room",
  "Huis": "House",
  "Huis-overzicht": "House overview",
  "Instellingen die voor het hele huis of alle kachels tegelijk gelden.": "Settings that apply to the whole house or to every heater at once.",
  "Niet gekoppeld": "Not linked",
  "CV-ketel": "Boiler",
  "Nog geen CV-ruimtes: voeg een CV-kraan of CV-thermostaat toe met Apparaat toevoegen.": "No CV rooms yet: add a CV valve or CV thermostat with Add device.",
  "Aanvoerdoel": "Flow target",
  "Nu": "Now",
  "Sluiten": "Close",
  "stand": "stage",
  "Laatste beslissing": "Last decision",
  "Resetten in Optimalisatie…": "Reset in Optimization…",
  "{} periodes geleerd": "{} periods learned",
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
  "Sensoren laat zien welke kamer- en buitensensor VCC nu per apparaat gebruikt, en of er een waarschuwing is. Zonder kamersensor schat VCC de kamer uit de kachelmeting, min hoeveel de kachel zelf te warm meet.":
    "Sensors shows which room and outdoor sensor VCC currently uses per device, and whether there is a warning. Without a room sensor, VCC estimates the room from the heater reading, minus how much the heater itself overreads.",
  "Sleep de grepen om in te zoomen, of het venster om te verschuiven": "Drag the handles to zoom, or the window to pan",
  "Sleep over de grafiek om in te zoomen": "Drag over the chart to zoom",
  "Stand": "Stage",
  "Stand kachel": "Heater stage",
  "Status": "Status",
  "Modulatie": "Modulation",
  "Huis-energiesensoren": "House energy sensors",
  "Voor het ketel-infoblok en de kleur van de CV-leidingen in het Huis-netwerk. Leeg = – in het infoblok en grijze leidingen.":
    "For the boiler info block and the colour of the CV pipes in the House network. Empty = – in the info block and grey pipes.",
  "Vermogen (P1)": "Power (P1)",
  "Gas": "Gas",
  "Tapwaterdebiet": "Hot water flow",
  "Aanvoertemperatuur": "Supply temperature",
  "Retourtemperatuur": "Return temperature",
  "Aanvoer": "Flow",
  "Retour": "Return",
  "Tapwater": "Hot water",
  "Stippellijn = startaanname, volle lijn = wat VCC eruit afleidt, gele streep = Low.": "Dotted line = starting assumption, solid line = what VCC derives from it, yellow dash = Low.",
  "Telt mee": "Counts",
  "Temperatuur": "Temperature",
  "Thermostaat": "Thermostat",
  "Uit": "Off",
  "Uit, bevriezen": "Off, freeze",
  "VCC regelt": "VCC controls",
  "Werkwijze": "Way of working",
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
  "Invloed op de ruimte": "Influence on the room",
  "nog geen beslissing": "no decision yet",
  "Vraagt {} · krijgt na voorrang {} · stand {}": "Asks {} · gets {} after priority · stand {}",
  "Vraagt {} · krijgt na voorrang {}": "Asks {} · gets {} after priority",
  "Vraagt {} · stand {}": "Asks {} · stand {}",
  "Vraagt {}": "Asks {}",
  "Geleerd per buitentemperatuur": "Learned per outdoor temperature",
  "weinig periodes": "few periods",
  " · weinig periodes": " · few periods",
  "% van High": "% of High",
  "buitentemperatuur (°C)": "outdoor temperature (°C)",
  "stip = een buitentemperatuurband; groter = meer periodes": "dot = one outdoor-temperature band; bigger = more periods",
  "volle lijn = wat VCC eruit afleidt": "solid line = what VCC derives from it",
  "stippellijn = startaanname": "dotted line = starting assumption",
  "gele streep = Low": "amber line = Low",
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
  "ja": "yes",
  "kachel onbereikbaar": "heater unavailable",
  "handmatige stand": "manual stage",
  "VCC kiest de stand niet": "VCC does not choose the stage",
  "handbediening op de kachel": "hand control on the heater",
  "kamer ruim boven het doel": "room well above target",
  "Overgeslagen periodes": "Skipped periods",
  "Elke wijziging hier wordt meteen opgeslagen in de integratie-instellingen (dezelfde als via Configureren) en blijft bewaard na een herstart. De kachel herlaadt kort.":
    "Any change here is saved straight to the integration settings (the same as via Configure) and kept after a restart. The heater reloads briefly.",
  "Integratie-instellingen openen": "Open integration settings",
  "kamer niet stabiel": "room not steady",
  "ki (trage correctie)": "ki (slow correction)",
  "kijkt nog alleen mee": "watching only so far",
  "kp (ingrijpfactor per °C tekort)": "kp (correction per °C shortfall)",
  "nee": "no",
  "niet gebruikt": "not used",
  "start": "starting",
  "stuurt mee bij het kiezen van de stand": "contributes to choosing the stage",
  "te warm buiten": "too warm outside",
  "telt niet mee": "not included",
  "thermostaat uit": "thermostat off",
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
  "{} tot {}°C buiten": "{} to {}°C outside",
  "{} periodes": "{} periods",
  "{} bruikbare periodes geleerd": "{} usable periods learned",
  "{} tot {} °C buiten: {} %/°C uit {} periodes": "{} to {} °C outside: {} %/°C from {} periods",
  "Vermogen nodig om {} te houden, als deel van High, per buitentemperatuur (2 °C breed).":
    "Power needed to hold {}, as a share of High, per outdoor temperature (2 °C wide).",
  "De kamersensor \"{}\" is onbeschikbaar of weg. VCC rekent nu met de kachelmeting min te warm gemeten, tot de sensor terug is.":
    "The room sensor \"{}\" is unavailable or gone. VCC now uses the heater reading minus the overread, until the sensor is back.",
  "De kamersensor \"{}\" zit ook bij een andere kachel in een andere ruimte. Een sensor hoort bij één ruimte; haal hem bij een van beide weg.":
    "The room sensor \"{}\" is also assigned to another heater in another room. A sensor belongs to one room; remove it from one of the two.",
  "Melding: {}": "Notice: {}",
  "De kamersensor \"{}\" geeft nu geen waarde. VCC rekent met de andere sensoren, of met de kachelmeting als er geen andere is.":
    "The room sensor \"{}\" has no value right now. VCC uses the other sensors, or the heater reading if there is none.",
  "VCC heeft geleerd dat de kachel op {} {} te warm meet, meer dan het maximum van {}. VCC trekt hooguit het maximum af, dus de kamer kan kouder blijven dan het doel. Een vaste tweede sensor lost dat op.":
    "VCC has learned the heater overreads by {1} on {0}, more than the maximum of {2}. VCC subtracts at most the maximum, so the room may stay colder than the target. A fixed second sensor fixes this.",
  "{} verwacht": "{} expected",
  "Ophalen is mislukt: {}": "Fetching failed: {}",
  "Laatst bijgewerkt: {}": "Last updated: {}",
  "Kamertemperatuur en doel": "Room temperature and target",
  "Temperaturen": "Temperatures",
  "Verwarming": "Heating",
  "Leren": "Learning",
  "VCC leert per ruimte hoeveel vermogen de ruimte nodig heeft bij elke buitentemperatuur, uit rustige periodes van een half uur waarin de kamer stabiel is en er geen andere warmtebron is - alle apparaten in deze ruimte delen dezelfde geleerde cijfers. Kp bepaalt hoe sterk een tekort meteen bijstuurt; ki corrigeert trager na verloop van tijd.": "VCC learns per room how much power the room needs at each outdoor temperature, from quiet half-hour periods in which the room is stable and there is no other heat source - all devices in this room share the same learned figures. Kp sets how strongly a shortfall is corrected at once; ki corrects more slowly over time.",
  "Per apparaat": "Per device",
  "Details": "Details",
  "Regelaar": "Controller",
  "CV-ketel + regelaar": "Boiler + controller",
  "Gasaansluiting": "Gas connection",
  "Elektra-aansluiting": "Electricity connection",
  "Thermostaat": "Thermostat",
  "Gas nu": "Gas now",
  "Debiet nu": "Flow now",
  "Kachels aan": "Heaters on",
  "geen P1-meter": "no P1 meter",
  "Buitentemperatuur": "Outdoor temperature",
  "Bron": "Source",
  "Naar de gasgrafiek": "To the gas chart",
  "Naar de buitengrafiek": "To the outdoor chart",
  "Meer": "More",
  "Sluiten": "Close",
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
  "Ruimte over op P1": "Room left on P1",
  "(onvolledig)": "(incomplete)",
  "Vermogen van {} ontbreekt: vul het in via Apparaat wijzigen": "Power of {} is missing: fill it in via Change device",
  "Vermogen nu": "Power now",
  "Huisgrens": "House limit",
};

// Een tab die openstaat tijdens een herstart na een update laadt het nieuwe bestand in een
// pagina die de oude versie al registreerde: dan niet opnieuw registreren (dat geeft een fout
// in de log); de melding over de versie vraagt om de pagina te herladen.
if (!customElements.get("vcc-panel-dev")) customElements.define("vcc-panel-dev", VccPanelDev);
