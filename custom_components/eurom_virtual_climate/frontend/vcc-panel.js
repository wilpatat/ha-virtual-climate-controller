// VCC sidebar panel. Plain web component, no build step.
// Every user can look; changing settings is for admins (later tabs).

const DOMAIN = "eurom_virtual_climate";

// Language: the page follows the Home Assistant user language. Dutch is the
// source text; EN (at the end of this file) holds the English for every text.
let LANG = "en";
let LOC = "en";
const t = (s) => (LANG === "nl" ? s : (EN[s] ?? s));
// Tagged template: T`Kamer ${x}` looks up "Kamer {}" and fills the values in order ({0}, {1} to reorder).
const T = (strings, ...vals) => {
  const key = strings.join("{}");
  const tpl = LANG === "nl" ? key : (EN[key] ?? key);
  let i = 0;
  return tpl.replace(/\{(\d*)\}/g, (_, n) => String(n === "" ? vals[i++] ?? "" : vals[Number(n)] ?? ""));
};

const TABS = [
  { id: "overview", label: "Overzicht" },
  { id: "path", label: "Regelpad" },
  { id: "learning", label: "Leren" },
  { id: "sensors", label: "Sensoren" },
  { id: "settings", label: "Instellingen" },
  { id: "shc", label: "SHC-koppeling" },
];

const STAGE_NAMES = { off: "Uit", low: "Low", medium: "Medium", high: "High", auto: "Automatisch", unknown: "Onbekend" };
// The thermostat offers Off and Auto; an older Heat (or a Heat request) counts as Auto.
const HVAC_NAMES = { off: "uit", heat: "automatisch", auto: "automatisch" };
const MODE_NAMES = { learning: "Lerende regeling", band: "Bandregeling", eco: "Eco van de Eurom", passthrough: "1-op-1 doorgeven" };

const fmt = (v, digits = 1, unit = "") =>
  v === null || v === undefined || Number.isNaN(Number(v))
    ? "–"
    : `${Number(v).toLocaleString(LOC, { minimumFractionDigits: digits, maximumFractionDigits: digits })}${unit}`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MANUAL_POWERS = ["auto", "off", "low", "medium", "high"];
const plain = (html) => String(html ?? "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
const stage = (s) => (STAGE_NAMES[s] ? t(STAGE_NAMES[s]) : s || "–");
// One line per operating mode: what changes for the heater.
const MODE_HELP = {
  learning: "VCC mengt de bandregeling met wat het over je kamer geleerd heeft, volgens de ingrijpfactor. Bij 0% werkt het precies als de bandregeling.",
  band: "VCC kiest Low, Medium of High uit het verschil tussen doel en kamer, en zet de kachel uit op het doel. Er wordt niets geleerd dat meestuurt.",
  eco: "VCC zet de Eurom in zijn eigen Eco-stand en laat de stand aan de Eurom. VCC zet hem alleen uit als de thermostaat uit staat of het te warm wordt.",
  passthrough: "VCC stuurt Uit/Aan en het doel 1-op-1 door; de Eurom regelt zelf (en kan naar zijn eigen Auto gaan).",
};
// Who chooses the heater stage in each mode, shown under the button.
const MODE_WHO = {
  learning: "VCC kiest, en leert van je kamer",
  band: "VCC kiest met vaste drempels",
  eco: "de Eurom kiest zelf (Eco)",
  passthrough: "de Eurom kiest zelf; VCC geeft alleen het doel door",
};
const modeWho = (m) => (MODE_WHO[m] ? t(MODE_WHO[m]) : "");
const modeHelp = (m) => (MODE_HELP[m] ? t(MODE_HELP[m]) : "");
const modeName = (m) => (MODE_NAMES[m] ? t(MODE_NAMES[m]) : m || "–");
const hvacName = (m) => (HVAC_NAMES[m] ? t(HVAC_NAMES[m]) : m || "–");

const STYLE = `
  :host { display: block; height: 100%; background: var(--primary-background-color); color: var(--primary-text-color);
    font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif);
    --vcc-measure: rgba(120, 160, 200, 0.12); --vcc-decide: rgba(150, 130, 190, 0.12);
    --vcc-mix: rgba(200, 170, 110, 0.13); --vcc-execute: rgba(110, 170, 140, 0.13); --vcc-effect: rgba(190, 130, 130, 0.11);
    --vcc-line: var(--divider-color, rgba(127,127,127,0.25)); --vcc-muted: var(--secondary-text-color);
    --vcc-room: var(--vcc-color-room, #d9774f); --vcc-eurom: var(--vcc-color-eurom, #b9a08c);
    --vcc-target: var(--vcc-color-target, #6f93c7); --vcc-forecast: var(--vcc-color-forecast, #5b9bd5);
    --vcc-without: var(--vcc-color-without, #9a86c4); --vcc-requested: var(--vcc-color-requested, #c9a15a);
    --vcc-delivered: var(--vcc-color-delivered, #5fae8a);
    --vcc-low: rgba(230, 160, 90, 0.28); --vcc-medium: rgba(225, 130, 70, 0.45); --vcc-high: rgba(215, 95, 55, 0.65); }
  header { display: flex; align-items: center; gap: 12px; padding: 0 16px; height: 56px;
    background: var(--app-header-background-color, var(--primary-color, #03a9f4)); color: var(--app-header-text-color, #fff); }
  header h1 { font-size: 20px; font-weight: 400; margin: 0; flex: 1; }
  header select { background: transparent; color: inherit; border: 1px solid rgba(255,255,255,0.4); border-radius: 6px; padding: 4px 8px; font: inherit; }
  header select option { color: #000; }
  .menu { background: none; border: none; color: inherit; cursor: pointer; padding: 8px; display: none; }
  :host([narrow]) .menu { display: block; }
  nav { display: flex; gap: 4px; padding: 0 12px; overflow-x: auto; border-bottom: 1px solid var(--vcc-line);
    background: var(--card-background-color, var(--primary-background-color)); }
  nav button { background: none; border: none; border-bottom: 2px solid transparent; padding: 12px 10px; cursor: pointer;
    color: var(--vcc-muted); font: inherit; white-space: nowrap; }
  nav button[aria-selected="true"] { color: var(--primary-text-color); border-bottom-color: var(--primary-color, #03a9f4); }
  main { padding: 16px; max-width: 1100px; margin: 0 auto; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; }
  .card { background: var(--card-background-color); border-radius: 12px; padding: 14px 16px;
    border: 1px solid var(--vcc-line); }
  .scroll { overflow-x: auto; }
  .big, .sub, .why p { overflow-wrap: anywhere; }
  a.ent { color: inherit; text-decoration: none; border-bottom: 1px dotted currentColor; cursor: pointer; }
  a.ent:hover { color: var(--primary-color, #03a9f4); }
  .devbar { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; margin-bottom: 12px; font-size: 13px; }
  .summary { font-size: 16px; margin: 0 0 12px; line-height: 1.4; }
  .heaters { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
  .heater { cursor: pointer; }
  .heater:hover { border-color: var(--primary-color, #03a9f4); }
  .ranges { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin-bottom: 10px; }
  .ranges input[type=datetime-local] { font: inherit; font-size: 12px; padding: 3px 4px; border-radius: 6px; border: 1px solid var(--vcc-line);
    background: var(--card-background-color); color: var(--primary-text-color); }
  .tchart { position: relative; user-select: none; -webkit-user-select: none; }
  .tchart .sel { position: absolute; top: 0; bottom: 0; background: var(--primary-color, #03a9f4); opacity: .15; pointer-events: none;
    border-left: 1px solid var(--primary-color, #03a9f4); border-right: 1px solid var(--primary-color, #03a9f4); }
  .ranges .custom { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .ranges .err { color: var(--error-color, #db4437); font-size: 12px; }
  .zoombar { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin: 0 0 6px; font-size: 12px; }
  .zoombar .chip { padding: 2px 9px; }
  .zoombar .chip:disabled { opacity: .4; cursor: default; }
  .zoombar .view { margin-left: auto; }
  .nav { margin: 4px 0 2px; }
  .nav svg { width: 100%; height: 34px; display: block; cursor: pointer; touch-action: none; }
  .nav .win { cursor: grab; }
  .nav .h0, .nav .h1 { cursor: ew-resize; }
  .navlbl { display: flex; justify-content: space-between; font-size: 11px; color: var(--vcc-muted); margin-top: 2px; }
  .tchart svg { width: 100%; height: auto; display: block; touch-action: pan-y; }
  .tip { position: absolute; top: 4px; pointer-events: none; z-index: 2; min-width: 180px; max-width: 260px;
    background: var(--card-background-color, var(--primary-background-color, #fff)); border: 1px solid var(--vcc-line); border-radius: 10px; padding: 8px 10px;
    font-size: 12px; box-shadow: 0 2px 8px rgba(0,0,0,.15); }
  .tip.pinned { pointer-events: auto; }
  .tip .t { font-weight: 500; margin-bottom: 4px; }
  .tip .r { display: flex; gap: 6px; align-items: center; }
  .tip .r i { width: 10px; height: 3px; border-radius: 2px; display: inline-block; }
  .tip .r span:last-child { margin-left: auto; font-variant-numeric: tabular-nums; }
  .tip .dec { margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--vcc-line); }
  .legend button { all: unset; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
  .legend button[aria-pressed="false"] { opacity: .4; text-decoration: line-through; }
  .card h3 { margin: 0 0 6px; font-size: 13px; font-weight: 500; color: var(--vcc-muted); }
  .big { font-size: 28px; font-weight: 300; }
  .sub { font-size: 13px; color: var(--vcc-muted); margin-top: 4px; }
  .layer-measure { background: var(--vcc-measure); } .layer-decide { background: var(--vcc-decide); }
  .layer-mix { background: var(--vcc-mix); } .layer-execute { background: var(--vcc-execute); } .layer-effect { background: var(--vcc-effect); }
  .why { margin-top: 12px; }
  .why p { margin: 4px 0; }
  .chart { margin-top: 12px; }
  .chart svg { width: 100%; height: auto; display: block; }
  .legend { display: flex; gap: 16px; font-size: 12px; color: var(--vcc-muted); margin-top: 6px; flex-wrap: wrap; }
  .legend i { display: inline-block; width: 14px; height: 3px; vertical-align: middle; margin-right: 4px; border-radius: 2px; }
  .soon { color: var(--vcc-muted); padding: 32px 8px; text-align: center; }
  .badge { display: inline-block; font-size: 12px; padding: 2px 8px; border-radius: 10px; background: var(--vcc-line); margin-left: 6px; }
  .muted { color: var(--vcc-muted); }
  .layers { display: flex; flex-direction: column; gap: 10px; }
  details.fold { margin-bottom: 12px; padding: 0; }
  details.fold > summary, details.layer > summary { list-style: none; display: flex; align-items: center; gap: 10px; cursor: pointer; min-width: 0; }
  details.fold > summary { padding: 10px 14px; }
  details.fold > summary::-webkit-details-marker, details.layer > summary::-webkit-details-marker { display: none; }
  details.fold > summary::before, details.layer > summary::before { content: "▸"; color: var(--vcc-muted); transition: transform .15s; flex: none; }
  details.fold[open] > summary::before, details.layer[open] > summary::before { transform: rotate(90deg); }
  .fold .title { font-weight: 500; white-space: nowrap; flex: none; }
  .sumline { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 13px; color: var(--vcc-muted); }
  details[open] > summary .sumline.hide-open { visibility: hidden; }
  .fold > .fbody { padding: 0 14px 14px; }
  .ctl { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 10px; margin-top: 10px; }
  .ctl .grp { border: 1px solid var(--vcc-line); border-radius: 10px; padding: 8px 10px; }
  .ctl .grp h4 { margin: 0 0 6px; font-size: 12px; font-weight: 500; letter-spacing: .04em; text-transform: uppercase; color: var(--vcc-muted); }
  .opts { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 6px; }
  .opt { font: inherit; text-align: left; padding: 6px 10px; border-radius: 10px; border: 1px solid var(--vcc-line); cursor: pointer;
    background: none; color: var(--primary-text-color); display: flex; flex-direction: column; gap: 2px; }
  .opt span { font-size: 12px; color: var(--vcc-muted); }
  .opt[aria-pressed="true"] { border-color: var(--primary-color, #03a9f4); box-shadow: inset 0 0 0 1px var(--primary-color, #03a9f4); }
  .opt:disabled { cursor: default; }
  .seg { display: flex; flex-wrap: wrap; gap: 4px; }
  .seg .chip[aria-pressed="true"] { background: var(--primary-color, #03a9f4); color: var(--text-primary-color, #fff); border-color: transparent; }
  .seg .chip:disabled { cursor: default; }
  .ctl .grp .desc { font-size: 12px; color: var(--vcc-muted); margin-top: 6px; }
  .tgt { display: flex; align-items: center; gap: 8px; } .tgt b { font-size: 18px; font-weight: 400; min-width: 70px; text-align: center; }
  .layer { border-radius: 12px; padding: 10px 12px; border: 1px solid var(--vcc-line); }
  details.layer > summary > h4, .layer > h4 { margin: 0; flex: none; font-size: 12px; font-weight: 500; letter-spacing: .04em; text-transform: uppercase; color: var(--vcc-muted); }
  .blocks { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
  details.layer[open] > summary { margin-bottom: 8px; }
  .block { background: var(--card-background-color); border-radius: 10px; padding: 8px 10px; border: 1px solid var(--vcc-line); }
  .block.result { border-color: rgba(127,127,127,0.55); }
  .block.bypassed { background: transparent; border-style: dashed; color: var(--vcc-muted); }
  .block .head { display: flex; align-items: baseline; gap: 6px; }
  .block .name { flex: 1; font-size: 13px; }
  .block .val { font-size: 18px; margin: 2px 0; }
  .block .tag { font-size: 11px; color: var(--vcc-muted); }
  .block button.i { background: none; border: 1px solid var(--vcc-line); border-radius: 50%; width: 20px; height: 20px;
    font: italic 12px serif; color: var(--vcc-muted); cursor: pointer; padding: 0; }
  .block details { font-size: 12px; margin-top: 4px; }
  .block details summary { cursor: pointer; color: var(--vcc-muted); }
  .block .formula { font-family: var(--code-font-family, monospace); font-size: 12px; margin: 4px 0; white-space: normal; }
  .block .src { color: var(--vcc-muted); }
  .block .info { font-size: 12px; margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--vcc-line); }
  .sym { color: var(--vcc-muted); font-size: 11px; }
  .toolbar { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; margin: 16px 0 8px; }
  .chip { border: 1px solid var(--vcc-line); background: none; border-radius: 14px; padding: 4px 10px; cursor: pointer; font: inherit; font-size: 13px; color: var(--primary-text-color); }
  .chip[aria-pressed="true"] { background: var(--vcc-line); }
  .spacer { flex: 1; }
  .timeline { display: flex; flex-direction: column; gap: 6px; }
  .row { background: var(--card-background-color); border: 1px solid var(--vcc-line); border-radius: 10px; }
  .row > button { all: unset; display: flex; gap: 10px; padding: 8px 12px; width: calc(100% - 24px); cursor: pointer; font-size: 13px; }
  .row .when { color: var(--vcc-muted); min-width: 64px; }
  .row .what { flex: 1; }
  .row .kind { font-size: 11px; color: var(--vcc-muted); }
  .row .open { padding: 0 12px 12px; }
  table.form { width: 100%; border-collapse: collapse; font-size: 14px; }
  table.form td, table.form th { padding: 8px 6px; border-bottom: 1px solid var(--vcc-line); text-align: left; vertical-align: middle; }
  table.form th { font-weight: 500; color: var(--vcc-muted); font-size: 12px; }
  table.form .desc { font-size: 12px; color: var(--vcc-muted); }
  input[type=number], input[type=text], select.in { font: inherit; padding: 4px 6px; border-radius: 6px; border: 1px solid var(--vcc-line);
    background: var(--card-background-color); color: var(--primary-text-color); }
  input[type=number] { width: 80px; }
  input[type=text] { width: 100%; box-sizing: border-box; }
  .btn { font: inherit; font-size: 13px; padding: 5px 12px; border-radius: 8px; border: 1px solid var(--vcc-line); cursor: pointer;
    background: var(--card-background-color); color: var(--primary-text-color); }
  .btn.primary { background: var(--primary-color, #03a9f4); color: var(--text-primary-color, #fff); border-color: transparent; }
  .btn[disabled] { opacity: .5; cursor: default; }
  .note { font-size: 13px; margin-top: 8px; }
  .note.err { color: var(--error-color, #db4437); }
  .section { margin-bottom: 14px; }
  input[type=range] { width: 100%; }
  .flash { animation: flash 1.2s ease-out; }
  @keyframes flash { from { background: rgba(255, 210, 120, 0.35); } to { background: transparent; } }
  .grouphead { font-size: 14px; font-weight: 500; margin: 18px 4px 8px; color: var(--vcc-muted); }
  .grouphead:first-child { margin-top: 4px; }
  .lvl { display: flex; border: 1px solid rgba(255,255,255,0.5); border-radius: 16px; overflow: hidden; flex: none; }
  .lvl button { background: transparent; color: inherit; border: 0; padding: 5px 12px; font: inherit; font-size: 13px; cursor: pointer; }
  .lvl button[aria-pressed="true"] { background: rgba(255,255,255,0.25); font-weight: 500; }
  .story p { margin: 0 0 8px; font-size: 15px; line-height: 1.5; }
  .story p.more { font-size: 12px; margin: 4px 0 0; }
  .wsteps .chip { font-size: 13px; }
  .wizard .wintro { font-size: 15px; line-height: 1.5; margin: 4px 0 12px; }
  .wfield { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 16px; padding: 12px 0; border-top: 1px solid var(--divider-color, rgba(0,0,0,0.12)); }
  .wfield .winput { white-space: nowrap; align-self: start; }
  .wfield .winput input { width: 90px; }
  .wfield .effect { grid-column: 1 / -1; font-size: 14px; color: var(--primary-color, #03a9f4); }
  .wnav { display: flex; gap: 8px; align-items: center; margin-top: 12px; flex-wrap: wrap; }
  @media (max-width: 600px) { .wfield { grid-template-columns: minmax(0, 1fr); } .lvl button { padding: 5px 8px; } }
`;

class VccPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._tab = (location.hash || "").replace("#", "") || "overview";
    this._heaters = [];
    this._entry = null;
    this._state = null;
    this._unsub = null;
    this._history = null;
    this._historyAt = 0;
    this._isAdmin = false;
    this._records = null;
    this._openInfo = new Set();
    try { this._folds = JSON.parse(localStorage.getItem("vcc-panel-folds") || "{}"); } catch (e) { this._folds = {}; }
    this._openCalc = new Set();
    this._openRows = new Set();
    this._filters = new Set(KINDS.map((k) => k.id));
    this._range = { hours: 24 };
    try { this._detail = localStorage.getItem("vcc-panel-detail") || "simple"; } catch (e) { this._detail = "simple"; }
    this._hidden = new Set();
    this._pin = null;
    this._rowLimit = 200;
    this._all = {};
  }

  set hass(hass) {
    const first = !this._hass;
    const lang = String(hass?.locale?.language || hass?.language || "en");
    LANG = lang.toLowerCase().startsWith("nl") ? "nl" : "en";
    LOC = lang;
    this._hass = hass;
    if (first) this._init();
  }

  set narrow(v) { this.toggleAttribute("narrow", !!v); }
  set panel(p) { this._panel = p; }

  disconnectedCallback() { this._stop(); clearInterval(this._allTimer); this._allTimer = null; }
  connectedCallback() {
    if (this._hass && this._entry && !this._unsub) this._start();
    if (this._hass && this._heaters.length && !this._allTimer) this._pollAll();
  }

  async _init() {
    this._render();
    try {
      const res = await this._hass.callWS({ type: `${DOMAIN}/panel/heaters` });
      this._heaters = res.heaters || [];
      this._isAdmin = !!res.is_admin;
      let saved = null;
      try { saved = localStorage.getItem("vcc-panel-entry"); } catch (e) { /* private mode */ }
      const pick = this._heaters.find((h) => h.entry_id === saved) || (this._heaters.length === 1 ? this._heaters[0] : null);
      this._pollAll();
      if (pick) { this._entry = pick.entry_id; this._start(); }
    } catch (err) {
      this._error = err.message || String(err);
    }
    this._render();
  }

  async _start() {
    this._stop();
    this._state = null;
    this._history = null;
    const entry = this._entry;
    try {
      this._unsub = await this._hass.connection.subscribeMessage(
        (state) => {
          if (entry !== this._entry) return;
          this._prev = this._state; this._state = state;
          if (!this._editing()) this._render();
        },
        { type: `${DOMAIN}/panel/subscribe`, entry_id: entry },
      );
    } catch (err) {
      this._error = err.message || String(err);
      this._render();
    }
    this._records = null;
    this._forecasts = null;
    this._settings = null;
    this._shc = null;
    if (this._tab === "shc") this._loadShc();
    this._loadSettings();
    this._startPath();
    this._startForecasts();
    this._loadHistory();
  }

  _heater() { return this._heaters.find((h) => h.entry_id === this._entry) || {}; }

  // Every heater is a fold on every tab. The open one is live; the others show a summary
  // line from a state read every 30 seconds.
  _pollAll() {
    const load = async () => {
      const others = this._heaters.filter((h) => h.entry_id !== this._entry);
      if (!others.length) return;
      await Promise.all(others.map(async (h) => {
        try { this._all[h.entry_id] = await this._hass.callWS({ type: `${DOMAIN}/panel/state`, entry_id: h.entry_id }); }
        catch (err) { this._all[h.entry_id] = { error: err.message || String(err) }; }
      }));
      if (!this._editing()) this._render();
    };
    clearInterval(this._allTimer);
    this._allTimer = setInterval(load, 30000);
    load();
  }

  _openHeater(entryId) {
    if (this._entry && this._state) this._all[this._entry] = this._state;
    this._entry = entryId;
    try { localStorage.setItem("vcc-panel-entry", entryId); } catch (e) { /* private mode */ }
    this._start();
    this._render();
  }

  _closeHeater() {
    if (this._entry && this._state) this._all[this._entry] = this._state;
    this._stop();
    this._entry = null;
    this._state = null;
    try { localStorage.removeItem("vcc-panel-entry"); } catch (e) { /* private mode */ }
    this._render();
  }

  _name(entityId) {
    const st = entityId && this._hass?.states?.[entityId];
    return st?.attributes?.friendly_name || entityId || "–";
  }

  _link(entityId, label) {
    if (!entityId) return esc(label || "–");
    return `<a class="ent" data-entity="${esc(entityId)}" title="${esc(entityId)}">${esc(label || this._name(entityId))}</a>`;
  }

  _rangeBounds() {
    const now = Date.now();
    if (this._range.start && this._range.end) return [Date.parse(this._range.start), Math.min(now, Date.parse(this._range.end))];
    return [now - this._range.hours * 3600 * 1000, now];
  }

  _rangeBar() {
    const chips = [1, 6, 12, 24, 168].map((h) =>
      `<button class="chip" data-hours="${h}" aria-pressed="${!this._range.start && this._range.hours === h}">${h === 168 ? t("7 dagen") : h === 1 ? t("Laatste uur") : T`${h} uur`}</button>`).join("");
    const local = (ms) => { const d = new Date(ms - new Date().getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
    const [t0, t1] = this._rangeBounds();
    const c = this._customDraft;
    return `<div class="ranges">${chips}
      <button class="chip" data-custom aria-pressed="${!!this._range.start || !!c}">${t("Eigen periode")}</button>
      ${c ? `<span class="custom"><label>${t("van")} <input type="datetime-local" data-from value="${esc(c.from ?? local(t0))}"></label>
        <label>${t("tot")} <input type="datetime-local" data-to value="${esc(c.to ?? local(t1))}"></label>
        <button class="btn primary apply-range">${t("Toepassen")}</button><button class="btn cancel-range">${t("Annuleren")}</button>
        ${c.error ? `<span class="err">${esc(c.error)}</span>` : ""}</span>`
      : this._range.start ? `<span class="muted" style="font-size:12px">${esc(periodLabel(t0, t1))}</span>` : ""}
      </div>`;
  }

  _rangeLabel() {
    const [t0, t1] = this._rangeBounds();
    if (this._range.start) return periodLabel(t0, t1);
    return this._range.hours === 168 ? t("7 dagen") : this._range.hours === 1 ? t("Laatste uur") : T`${this._range.hours} uur`;
  }

  _setRange(range) {
    this._range = range;
    this._customDraft = null;
    this._view = null;
    this._pin = null;
    this._loadHistory();
    this._loadRecords();
    this._render();
  }

  async _loadRecords() {
    const entry = this._entry;
    if (!entry) return;
    const [t0, t1] = this._rangeBounds();
    try {
      const res = await this._hass.callWS({ type: `${DOMAIN}/panel/path`, entry_id: entry,
        since: new Date(t0 - 3600 * 1000).toISOString(), until: new Date(t1).toISOString(), limit: 5000 });
      if (entry === this._entry) { this._records = res.records || []; this._render(); }
    } catch (err) {
      this._pathError = err.message || String(err);
    }
  }

  _stop() {
    if (this._unsub) { this._unsub(); this._unsub = null; }
    if (this._unsubPath) { this._unsubPath(); this._unsubPath = null; }
    if (this._unsubFc) { this._unsubFc(); this._unsubFc = null; }
  }

  async _startForecasts() {
    const entry = this._entry;
    try {
      const res = await this._hass.callWS({ type: `${DOMAIN}/panel/forecasts`, entry_id: entry });
      if (entry !== this._entry) return;
      this._forecasts = res.records || [];
      this._unsubFc = await this._hass.connection.subscribeMessage(
        (rec) => { if (entry === this._entry) { this._forecasts.push(rec); if (this._tab === "path" && !this._editing()) this._render(); } },
        { type: `${DOMAIN}/panel/forecasts/subscribe`, entry_id: entry },
      );
    } catch (err) {
      this._forecasts = [];
    }
    this._render();
  }

  async _startPath() {
    const entry = this._entry;
    try {
      const [t0, t1] = this._rangeBounds();
      const res = await this._hass.callWS({ type: `${DOMAIN}/panel/path`, entry_id: entry,
        since: new Date(t0 - 3600 * 1000).toISOString(), until: new Date(t1).toISOString(), limit: 5000 });
      if (entry !== this._entry) return;
      this._records = res.records || [];
      this._unsubPath = await this._hass.connection.subscribeMessage(
        (rec) => {
          if (entry !== this._entry) return;
          if (this._range.start) return; // a fixed period in the past does not grow
          this._records.push(rec);
          if (this._tab === "path" && !this._editing()) this._render();
        },
        { type: `${DOMAIN}/panel/path/subscribe`, entry_id: entry },
      );
    } catch (err) {
      this._records = [];
      this._pathError = err.message || String(err);
    }
    this._render();
  }

  async _loadHistory() {
    const heater = this._heaters.find((h) => h.entry_id === this._entry);
    if (!heater) return;
    const ids = [heater.source, heater.climate].filter(Boolean);
    const [t0, t1] = this._rangeBounds();
    const start = new Date(t0);
    const entry = this._entry;
    try {
      const res = await this._hass.callWS({
        type: "history/history_during_period", start_time: start.toISOString(), end_time: new Date(t1).toISOString(),
        entity_ids: ids, minimal_response: false, no_attributes: false, significant_changes_only: false,
      });
      if (entry !== this._entry) return;
      this._history = { start, heater, data: res };
      this._historyAt = Date.now();
    } catch (err) {
      this._history = { error: err.message || String(err) };
    }
    this._render();
  }

  _editing() {
    if (this._dragging) return true;
    const a = this.shadowRoot.activeElement;
    if (a && a.type === "datetime-local") return true;
    return !!a && ["INPUT", "SELECT"].includes(a.tagName) && this._tab !== "overview";
  }

  async _loadSettings() {
    const entry = this._entry;
    try {
      const res = await this._hass.callWS({ type: `${DOMAIN}/panel/settings`, entry_id: entry });
      if (entry !== this._entry) return;
      this._settings = res;
      this._drafts = {};
      this._sensorDraft = null;
    } catch (err) {
      this._settings = { error: err.message || String(err) };
    }
    this._render();
  }

  // Wait until the heater is back after an options reload, then subscribe again.
  async _afterReload(entry, attempt) {
    await new Promise((r) => setTimeout(r, attempt ? 1000 : 1500));
    if (entry !== this._entry) return;
    try {
      await this._hass.callWS({ type: `${DOMAIN}/panel/settings`, entry_id: entry });
    } catch (err) {
      if (attempt < 20) return this._afterReload(entry, attempt + 1);
    }
    const notice = this._notice;
    await this._start();
    this._notice = notice;
    this._render();
  }

  async _save(payload, reload = false, what = null) {
    this._notice = null;
    try {
      const res = await this._hass.callWS({ ...payload, entry_id: this._entry });
      if (reload || res?.reloading) {
        this._notice = { text: T`${what || t("Opgeslagen")}. De kachel herlaadt met de nieuwe sensoren; dit blijft bewaard na een herstart.` };
        this._afterReload(this._entry, 0);
      } else if (res && res.specs) {
        this._settings = res; this._drafts = {};
        this._notice = { text: t("Opgeslagen.") };
      } else {
        this._notice = { text: payload.type.endsWith("reset_learning") ? t("Geleerde waarden gewist.") : t("Opgeslagen.") };
      }
    } catch (err) {
      this._notice = { text: T`Niet opgeslagen: ${err.message || String(err)}`, error: true };
      if (reload) this._sensorDraft = null;
    }
    this._render();
  }

  async _loadShc() {
    const entry = this._entry;
    try {
      const res = await this._hass.callWS({ type: `${DOMAIN}/panel/shc`, entry_id: entry });
      if (entry === this._entry) this._shc = res;
    } catch (err) {
      this._shc = { error: err.message || String(err) };
    }
    this._render();
  }

  _selectTab(id) {
    if (id === "shc") this._loadShc();
    if (["settings", "sensors", "overview"].includes(id) && !this._settings) this._loadSettings();
    this._notice = null;
    this._tab = id;
    history.replaceState(null, "", `#${id}`);
    this._render();
  }

  _render() {
    if (this._entry && !this._range.start && this._history && !this._history.error && Date.now() - this._historyAt > 5 * 60 * 1000) {
      this._historyAt = Date.now();
      this._loadHistory();
    }
    const tabs = TABS.map((tb) =>
      `<button role="tab" data-tab="${tb.id}" aria-selected="${tb.id === this._tab}">${t(tb.label)}</button>`).join("");
    this.shadowRoot.innerHTML = `
      <style>${STYLE}</style>
      <header>
        <button class="menu" title="Menu" aria-label="Menu">☰</button>
        <h1>VCC</h1>
        <div class="lvl" role="group" aria-label="${t("Detailniveau")}">
          <button data-detail="simple" aria-pressed="${this._detail !== "all"}">${t("Eenvoudig")}</button>
          <button data-detail="all" aria-pressed="${this._detail === "all"}">${t("Alle details")}</button></div>
      </header>
      <nav role="tablist">${tabs}</nav>
      <main>${this._body()}</main>`;
    const root = this.shadowRoot;
    root.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => this._selectTab(b.dataset.tab)));
    root.querySelectorAll("header [data-detail]").forEach((b) => b.addEventListener("click", () => {
      this._detail = b.dataset.detail;
      try { localStorage.setItem("vcc-panel-detail", this._detail); } catch (e) { /* private mode */ }
      this._render();
    }));
    root.querySelectorAll("[data-wiz]").forEach((b) => b.addEventListener("click", () => {
      const w = b.dataset.wiz;
      if (w === "save") { this._saveStep(); return; }
      const n = WIZARD.filter((x) => x.scope !== "heater").length;
      this._wiz = w === "next" ? Math.min(n - 1, (this._wiz || 0) + 1) : w === "prev" ? Math.max(0, (this._wiz || 0) - 1) : Number(w);
      this._render();
    }));
    root.querySelectorAll("details[data-heater]").forEach((el) => el.addEventListener("toggle", () => {
      const id = el.dataset.heater;
      if (el.open && id !== this._entry) this._openHeater(id);
      else if (!el.open && id === this._entry) this._closeHeater();
    }));
    root.querySelectorAll("a.ent[data-entity]").forEach((a) => a.addEventListener("click", (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId: a.dataset.entity } }));
    }));
    root.querySelectorAll("a[data-device]").forEach((a) => a.addEventListener("click", (ev) => {
      ev.preventDefault();
      history.pushState(null, "", `/config/devices/device/${a.dataset.device}`);
      window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
    }));
    root.querySelectorAll(".chip[data-hours]").forEach((b) => b.addEventListener("click", () => this._setRange({ hours: Number(b.dataset.hours) })));
    const custom = root.querySelector(".chip[data-custom]");
    if (custom) custom.addEventListener("click", () => { this._customDraft = this._customDraft ? null : {}; this._render(); });
    // Custom period: the chosen dates are kept while the page refreshes, and only used after Toepassen.
    root.querySelectorAll("input[data-from], input[data-to]").forEach((el) => el.addEventListener("input", () => {
      if (this._customDraft) this._customDraft[el.dataset.from !== undefined ? "from" : "to"] = el.value;
    }));
    root.querySelectorAll("button.apply-range").forEach((b) => b.addEventListener("click", () => {
      const box = b.closest(".custom");
      const from = box.querySelector("input[data-from]").value, to = box.querySelector("input[data-to]").value;
      const a = Date.parse(from), z = Date.parse(to);
      let error = null;
      if (!from || !to || !Number.isFinite(a) || !Number.isFinite(z)) error = t("Vul een begin en een eind in.");
      else if (a >= z) error = t("Het begin moet voor het eind liggen.");
      else if (a >= Date.now()) error = t("Het begin ligt in de toekomst.");
      if (error) { this._customDraft = { from, to, error }; this._render(); return; }
      this._setRange({ start: new Date(a).toISOString(), end: new Date(z).toISOString() });
    }));
    root.querySelectorAll("button.cancel-range").forEach((b) => b.addEventListener("click", () => { this._customDraft = null; this._render(); }));
    root.querySelectorAll(".zoombar [data-zoom]").forEach((b) => b.addEventListener("click", () => this._zoom(b.dataset.zoom, b.closest(".zoombar").dataset.chart)));
    root.querySelectorAll(".nav[data-chart]").forEach((n) => this._wireNav(n));
    root.querySelectorAll(".legend button[data-series]").forEach((b) => b.addEventListener("click", () => {
      toggle(this._hidden, b.dataset.series); this._render();
    }));
    root.querySelectorAll(".tchart").forEach((c) => this._wireChart(c));
    if (this._scrollTo) {
      const row = root.querySelector(`.row > button[data-time="${CSS.escape(this._scrollTo)}"]`);
      this._scrollTo = null;
      if (row) row.scrollIntoView({ block: "center" });
    }
    const more = root.querySelector("button.more-rows");
    if (more) more.addEventListener("click", () => { this._rowLimit += 200; this._render(); });
    root.querySelectorAll("button.i").forEach((b) => b.addEventListener("click", () => {
      toggle(this._openInfo, b.dataset.key); this._render();
    }));
    root.querySelectorAll("details[data-key]").forEach((d) => d.addEventListener("toggle", () => {
      if (d.open) this._openCalc.add(d.dataset.key); else this._openCalc.delete(d.dataset.key);
    }));
    root.querySelectorAll(".chip[data-kind]").forEach((b) => b.addEventListener("click", () => {
      toggle(this._filters, b.dataset.kind); this._render();
    }));
    root.querySelectorAll(".row > button").forEach((b) => b.addEventListener("click", () => {
      toggle(this._openRows, b.dataset.time); this._render();
    }));
    root.querySelectorAll("[data-spec]").forEach((el) => el.addEventListener("input", () => {
      this._drafts[el.dataset.spec] = el.value;
      const btn = root.querySelector(`button[data-save="${el.dataset.spec}"]`);
      if (btn) btn.disabled = false;
      const out = root.querySelector(`[data-show="${el.dataset.spec}"]`);
      if (out) out.textContent = `${el.value}%`;
      this._updateEffects(root);
      const step = root.querySelector("button[data-hsave]");
      if (step) step.disabled = false;
    }));
    root.querySelectorAll("[data-gspec]").forEach((el) => el.addEventListener("input", () => {
      (this._gdrafts ||= {})[el.dataset.gspec] = el.value;
      const btn = root.querySelector(`button[data-gsave="${el.dataset.gspec}"]`);
      if (btn) btn.disabled = false;
      const step = root.querySelector("button[data-wiz=save]");
      if (step) step.disabled = false;
      this._updateEffects(root);
    }));
    root.querySelectorAll("button[data-gsave]").forEach((b) => b.addEventListener("click", () => this._saveGeneral([b.dataset.gsave])));
    root.querySelectorAll("button[data-hsave]").forEach((b) => b.addEventListener("click", () => this._saveHeater()));
    root.querySelectorAll("button[data-save]").forEach((b) => b.addEventListener("click", () => {
      const key = b.dataset.save;
      if (this._drafts[key] !== undefined) this._save({ type: `${DOMAIN}/panel/set_value`, key, value: Number(this._drafts[key]) });
    }));
    root.querySelectorAll("input[type=range][data-spec]").forEach((el) => el.addEventListener("change", () => {
      this._save({ type: `${DOMAIN}/panel/set_value`, key: el.dataset.spec, value: Number(el.value) });
    }));
    const mode = root.querySelector("select[data-mode]");
    if (mode) mode.addEventListener("change", () => this._save({ type: `${DOMAIN}/panel/set_operating_mode`, operating_mode: mode.value }));
    // Sensors: every change is saved at once, in the same options as Configure.
    root.querySelectorAll("[data-sensor]").forEach((el) => el.addEventListener("change", () => {
      const [i, field] = el.dataset.sensor.split("|");
      const d = this._sensorDraftGet();
      const x = d.room_sensors[i];
      if (!x) return;
      if (el.type === "checkbox") x[field] = el.checked;
      else {
        const v = Number(el.value);
        const [lo, hi] = field === "weight" ? [0, 10] : [-10, 10];
        if (el.value === "" || !Number.isFinite(v) || v < lo || v > hi) {
          this._notice = { text: T`${field === "weight" ? t("Gewicht") : t("Correctie")} moet tussen ${lo} en ${hi} liggen.`, error: true };
          this._render(); return;
        }
        x[field] = v;
      }
      this._saveSensors(T`${this._entityName(x.entity_id)} aangepast`);
    }));
    root.querySelectorAll("button[data-remove]").forEach((b) => b.addEventListener("click", () => {
      const d = this._sensorDraftGet();
      const [gone] = d.room_sensors.splice(Number(b.dataset.remove), 1);
      if (gone) this._saveSensors(T`${this._entityName(gone.entity_id)} verwijderd`);
    }));
    const add = root.querySelector("button.add-sensor");
    if (add) add.addEventListener("click", () => {
      const id = root.querySelector("select.new-sensor").value;
      if (!id) { this._notice = { text: t("Kies eerst een sensor."), error: true }; this._render(); return; }
      const d = this._sensorDraftGet();
      if (d.room_sensors.some((x) => x.entity_id === id)) return;
      d.room_sensors.push({ entity_id: id, include: true, weight: 1, correction: 0 });
      this._saveSensors(T`${this._entityName(id)} toegevoegd`);
    });
    root.querySelectorAll("[data-outdoor]").forEach((el) => el.addEventListener("change", () => {
      const d = this._sensorDraftGet(); d[el.dataset.outdoor] = el.value.trim();
      this._saveSensors(el.dataset.outdoor === "outdoor_weather" ? t("Weerbron opgeslagen") : t("Buitensensor opgeslagen"));
    }));
    const integ = root.querySelector("button.open-integration");
    if (integ) integ.addEventListener("click", () => {
      history.pushState(null, "", `/config/integrations/integration/${DOMAIN}`);
      window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
    });
    root.querySelectorAll("details[data-fold]").forEach((el) => el.addEventListener("toggle", () => {
      (this._folds ||= {})[el.dataset.fold] = el.open;
      try { localStorage.setItem("vcc-panel-folds", JSON.stringify(this._folds)); } catch (e) { /* private mode */ }
    }));
    root.querySelectorAll(".ctl [data-hvac]").forEach((b) => b.addEventListener("click", () => this._climate("set_hvac_mode", { hvac_mode: b.dataset.hvac })));
    root.querySelectorAll(".ctl [data-power]").forEach((b) => b.addEventListener("click", () => this._climate("set_fan_mode", { fan_mode: b.dataset.power })));
    root.querySelectorAll(".ctl [data-target]").forEach((b) => b.addEventListener("click", () => {
      const t = num(this._state?.target);
      if (t !== null) this._climate("set_temperature", { temperature: Math.round((t + Number(b.dataset.target)) * 2) / 2 });
    }));
    root.querySelectorAll(".ctl [data-keep]").forEach((b) => b.addEventListener("click", () =>
      this._save({ type: `${DOMAIN}/panel/set_keep_learning`, on: b.dataset.keep === "1" })));
    root.querySelectorAll(".ctl [data-opmode]").forEach((b) => b.addEventListener("click", () =>
      this._save({ type: `${DOMAIN}/panel/set_operating_mode`, operating_mode: b.dataset.opmode })));
    root.querySelectorAll("button.reset-learning").forEach((wipe) => wipe.addEventListener("click", () => {
      if (this._confirmWipe) { this._confirmWipe = false; this._save({ type: `${DOMAIN}/panel/reset_learning` }, false); }
      else { this._confirmWipe = true; this._render(); }
    }));
    const exp = root.querySelector("button.export");
    if (exp) exp.addEventListener("click", () => this._export());
    root.querySelector(".menu").addEventListener("click", () =>
      this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true })));
  }

  _body() {
    if (this._error) return `<div class="card">${T`Fout: ${esc(this._error)}`}</div>`;
    if (!this._heaters.length && this._hass) return `<div class="soon">${t("Nog geen kachel ingesteld.")}</div>`;
    return (this._tab === "settings" ? this._generalSettings() : "") + this._heaters.map((h) => this._heaterFold(h)).join("");
  }

  get _simple() { return this._detail !== "all"; }

  _updateEffects(root) {
    root.querySelectorAll("[data-effect]").forEach((e) => {
      const [sc, key] = e.dataset.effect.split("|");
      e.textContent = this._effect(key, this._scope(sc));
    });
  }

  // A plain-language block at the top of a tab, for people who are not technical.
  _story(lines) {
    const ps = lines.filter(Boolean);
    return this._sec("story", t("In gewone taal"), `<div class="story">${ps.map((x) => `<p>${x}</p>`).join("")}
      ${this._simple ? `<p class="muted more">${t("Alle getallen en berekeningen zie je met Alle details, rechtsboven.")}</p>` : ""}</div>`,
      ps[0] ? ps[0].replace(/<[^>]*>/g, "") : "", true, "story");
  }

  // A section of a tab: a card that folds to one line with a summary, the same on every tab.
  _sec(id, title, body, sum = "", dflt = true, cls = "") {
    const key = id === "ctl" ? "sec|ctl" : `sec|${this._tab}|${id}`;
    return `<details class="card fold sec ${cls}" data-fold="${esc(key)}" ${this._foldOpen(key, dflt) ? "open" : ""}>
      <summary><span class="title">${title}</span><span class="sumline hide-open">${esc(sum)}</span></summary><div class="fbody">${body}</div></details>`;
  }

  _foldOpen(key, dflt = false) {
    const v = this._folds?.[key];
    return v === undefined ? dflt : v;
  }

  // One fold per heater, on every tab: a one-line summary when closed; when open, its links,
  // the control panel, and everything this tab shows for that heater. One is open at a time.
  _heaterSum(s) {
    if (!s) return t("Laden…");
    if (s.error) return s.error;
    const d = s.decision || {};
    const room = d.room ?? s.measurement?.room_temperature ?? s.eurom_reading;
    return [
      `${fmt(room, 1, " °C")} → ${s.mode === "off" ? t("uit") : fmt(s.target, 1, " °C")}`,
      T`kachel ${stage(s.actual_power)}`,
      modeName(s.operating_mode),
      s.manual_power && s.manual_power !== "auto" ? T`handmatig ${stage(s.manual_power)}` : null,
      statusText(s.status),
      s.available === false ? t("onbereikbaar") : null,
    ].filter(Boolean).join(" · ");
  }

  _heaterFold(h) {
    const open = h.entry_id === this._entry;
    const s = open ? this._state : this._all[h.entry_id];
    let body = "";
    if (open) {
      if (!this._state) body = `<div class="muted">${t("Laden…")}</div>`;
      else {
        const sumCtl = [modeName(s.operating_mode), s.manual_power && s.manual_power !== "auto" ? T`handmatig ${stage(s.manual_power)}` : t("stand automatisch"),
          s.mode === "off" ? t("thermostaat uit") : T`doel ${fmt(s.target, 1, " °C")}`].join(" · ");
        body = this._devLinks(h) + this._sec("ctl", t("Bediening"), this._controlPanel(), sumCtl, false, "ctl-fold") + this._tabBody();
      }
    }
    return `<details class="card fold heater-fold" data-heater="${esc(h.entry_id)}" ${open ? "open" : ""}>
      <summary><span class="title">${esc(h.name || "")}</span><span class="sumline">${esc(this._heaterSum(s))}</span></summary>
      <div class="fbody">${body}</div></details>`;
  }

  _controlPanel() {
    const s = this._state || {};
    const h = this._heater();
    const admin = this._isAdmin;
    const dis = admin ? "" : "disabled";
    const seg = (attr, items, current) => `<div class="seg">${items.map(([v, label]) =>
      `<button class="chip" ${attr}="${esc(v)}" aria-pressed="${v === current}" ${dis}>${esc(label)}</button>`).join("")}</div>`;
    const modes = (this._settings?.operating_modes || Object.keys(MODE_NAMES)).map((m) => [m, modeName(m)]);
    const facade = s.mode === "off" ? "off" : "auto";
    return `<div class="ctl">
      <div class="grp"><h4>${t("Thermostaat")}</h4>${seg("data-hvac", [["off", t("Uit")], ["auto", t("Automatisch")]], facade)}
        <div class="tgt" style="margin-top:8px"><button class="chip" data-target="-0.5" ${dis}>－</button><b>${fmt(s.target, 1, " °C")}</b>
          <button class="chip" data-target="0.5" ${dis}>＋</button><span class="muted" style="font-size:12px">${t("doel")}</span></div></div>
      <div class="grp"><h4>${t("Regeling: wie kiest de stand?")}</h4>
        <div class="opts">${modes.map(([m, label]) => `<button class="opt" data-opmode="${esc(m)}" aria-pressed="${m === s.operating_mode}" ${dis}>
          <b>${esc(label)}</b><span>${esc(modeWho(m))}</span></button>`).join("")}</div>
        <div class="desc">${esc(modeHelp(s.operating_mode))}</div></div>
      <div class="grp"><h4>${t("Doorleren")}</h4>${seg("data-keep", [["1", t("Aan")], ["0", t("Uit, bevriezen")]], s.keep_learning === false ? "0" : "1")}
        <div class="desc">${s.keep_learning === false
          ? t("Uit: VCC leert niets meer bij, maar blijft gebruiken wat het al geleerd heeft.")
          : t("Aan: VCC blijft doorlopend leren van je kamer; oudere metingen tellen na een week nog half mee. Zet uit om het geleerde te bevriezen.")}</div></div>
      <div class="grp"><h4>${t("Handmatige stand")}</h4>${seg("data-power", MANUAL_POWERS.map((p) => [p, stage(p)]), s.manual_power || "auto")}
        <div class="desc">${t("Automatisch laat VCC kiezen. Een vaste stand loopt na de ingestelde tijd af.")}</div></div>
      <div class="grp"><h4>${t("Data")}</h4>
        ${admin ? `<button class="btn ${this._confirmWipe ? "primary" : ""} reset-learning">${this._confirmWipe ? t("Zeker weten? Klik nogmaals om te wissen") : t("Leerdata wissen")}</button>` : `<span class="muted">${t("Alleen een beheerder kan dit.")}</span>`}
        <div class="desc">${t("Wist de geleerde warmteverliezen. De kachel regelt daarna weer op de band tot er genoeg geleerd is.")}</div></div>
    </div>${h.climate ? "" : `<div class="note err">${t("Geen virtuele thermostaat gevonden.")}</div>`}${this._notes()}`;
  }

  _devLinks(h) {
    const dev = h.devices || {};
    return `<div class="devbar">
      <span class="muted">${t("Thermostaat:")}</span> ${this._link(h.climate, h.climate_name)}
      <span class="muted">${t("Kachel:")}</span> ${this._link(h.source, h.source_name)}
      ${dev.eurom ? `<a class="chip" href="#" data-device="${esc(dev.eurom)}">${t("Eurom-apparaat")} ↗</a>` : ""}
      ${dev.vcc ? `<a class="chip" href="#" data-device="${esc(dev.vcc)}">${t("VCC-apparaat")} ↗</a>` : ""}</div>`;
  }

  async _climate(service, data) {
    const h = this._heater();
    if (!h.climate) return;
    this._notice = null;
    try {
      await this._hass.callService("climate", service, { entity_id: h.climate, ...data });
    } catch (err) {
      this._notice = { text: T`Niet gelukt: ${err.message || String(err)}`, error: true };
      this._render();
    }
  }

  _tabBody() {
    if (this._tab === "overview") return this._overview();
    if (this._tab === "path") return this._pathTab();
    if (this._tab === "settings") return this._settingsTab();
    if (this._tab === "sensors") return this._sensorsTab();
    if (this._tab === "learning") return this._learningTab();
    if (this._tab === "shc") return this._shcTab();
    const tab = TABS.find((t) => t.id === this._tab);
    return `<div class="soon">${T`${esc(tab ? t(tab.label) : "")} komt in een volgende versie.`}</div>`;
  }

  _changed(path) {
    const get = (o) => path.split(".").reduce((a, k) => (a == null ? a : a[k]), o);
    return this._prev && JSON.stringify(get(this._prev)) !== JSON.stringify(get(this._state)) ? "flash" : "";
  }

  _overview() {
    const s = this._state;
    const d = s.decision || {};
    const m = s.measurement || {};
    const room = d.room ?? m.room_temperature;
    const roomSource = d.room_source ?? m.room_source;
    const band = s.band || {};
    const bandPct = d.band ?? band.percent;
    const requested = d.requested;
    const learned = d.learned;
    const intervention = d.intervention ?? s.values?.intervention;
    const shown = s.pending || s.commanded;
    const roomCard = room !== undefined && room !== null
      ? `<div class="big ${this._changed("decision.room")}">${fmt(room, 1, " °C")}</div>
         <div class="sub">${esc(SOURCE_NAMES[roomSource] ? t(SOURCE_NAMES[roomSource]) : roomSource || t("geschat"))} · ${this._link(s.source, t("Eurom-meting"))} ${fmt(s.eurom_reading, 0, " °C")}</div>`
      : `<div class="big ${this._changed("eurom_reading")}">${fmt(s.eurom_reading, 0, " °C")}</div>
         <div class="sub">${t("Eurom-meting (nog geen kamerschatting)")}</div>`;
    const off = s.mode === "off";
    const h = this._heater();
    const roomNow = room ?? s.eurom_reading;
    const summary = off
      ? T`De thermostaat staat uit. Kamer ${fmt(roomNow, 1, " °C")}, kachel ${stage(s.actual_power).toLowerCase()}.`
      : T`Kamer <b>${fmt(roomNow, 1, " °C")}</b>, doel <b>${fmt(s.target, 1, " °C")}</b>.` + " "
        + T`Kachel op <b>${stage(s.actual_power)}</b>` + (s.pending ? T`, ${stage(s.pending)} is gevraagd` : "") + ". "
        + (num(s.target) !== null && num(roomNow) !== null
          ? (num(roomNow) < num(s.target) ? T`Nog ${fmt(num(s.target) - num(roomNow), 1, " °C")} te gaan.` : t("Het doel is bereikt."))
          : "");
    const plain = summary.replace(/<[^>]*>/g, "");
    const gap = num(s.target) !== null && num(roomNow) !== null ? num(s.target) - num(roomNow) : null;
    const fc = Array.isArray(d.forecast) && d.forecast.length ? d.forecast[d.forecast.length - 1] : null;
    const L = s.learner || {};
    const story = this._story([
      s.available === false ? `<b>${t("De kachel is nu niet bereikbaar. VCC stuurt niets tot hij terug is.")}</b>` : null,
      off ? t("De thermostaat staat uit. De kachel blijft uit tot de thermostaat weer op Automatisch gaat.")
        : T`De kamer is <b>${fmt(roomNow, 1, " °C")}</b> en moet naar <b>${fmt(s.target, 1, " °C")}</b>.` + " "
          + (gap !== null && gap > 0
            ? T`Het is nog ${fmt(gap, 1, " °C")} te koud, daarom staat de kachel op <b>${stage(s.actual_power)}</b>.`
            : s.actual_power === "off" ? t("Het is warm genoeg, daarom staat de kachel uit.") : T`Het doel is bereikt; de kachel draait nog op ${stage(s.actual_power)} en gaat zo terug.`),
      s.manual_power && s.manual_power !== "auto" ? T`Je hebt de stand zelf op ${stage(s.manual_power)} gezet. Na de ingestelde tijd kiest VCC weer zelf.` : null,
      T`Wie kiest de stand: ${esc(modeWho(s.operating_mode))} (${esc(modeName(s.operating_mode))}).`,
      s.operating_mode === "learning" ? (L.samples ? T`VCC heeft al ${L.samples} rustige periodes van je kamer geleerd.` : t("VCC heeft nog niets van je kamer geleerd; dat gaat vanzelf als het een tijdje rustig is."))
        + " " + (num(intervention) ? T`Het geleerde telt voor ${fmt(intervention, 0, "%")} mee.` : t("Het geleerde telt nog niet mee (ingrijpfactor 0 %), VCC kijkt alleen mee.")) : null,
      !off && Array.isArray(fc) && fc.length > 1 ? T`Over een uur verwacht VCC ongeveer ${fmt(fc[1], 1, " °C")} in de kamer.` : null,
    ]);
    if (this._simple) return story + this._sec("chart", t("Temperatuur en stand"), this._rangeBar() + this._chart(), this._rangeLabel(), true, "chart");
    return story + this._sec("now", t("Nu"), `
      <div class="grid">
        <div class="card layer-measure"><h3>${t("Kamertemperatuur")}</h3>${roomCard}</div>
        <div class="card layer-measure"><h3>${t("Doel")}</h3>
          <div class="big ${this._changed("target")}">${fmt(s.target, 1, " °C")}</div>
          <div class="sub">${off ? t("Thermostaat staat uit") : T`Tekort ${fmt(s.delta, 1, " °C")}`}
          · ${this._link(h.climate, h.climate_name)}</div></div>
        <div class="card layer-decide"><h3>${t("Bandadvies")}</h3>
          <div class="big ${this._changed("band")}">${fmt(bandPct, 0, "%")}</div>
          <div class="sub">${stage(d.band_stage ?? band.stage)}</div></div>
        <div class="card layer-decide"><h3>${t("Lerend advies")}</h3>
          <div class="big">${learned == null ? "–" : fmt(learned, 0, "%")}</div>
          <div class="sub">${learned == null ? t("Nog niet actief") : T`Verschil met band ${fmt(d.learned_minus_band, 0, "%")}`}</div></div>
        <div class="card layer-mix"><h3>${t("Gevraagd vermogen")}</h3>
          <div class="big">${requested == null ? fmt(bandPct, 0, "%") : fmt(requested, 0, "%")}</div>
          <div class="sub">${t("Ingrijpfactor")} <span data-show="intervention">${intervention == null ? "0%" : fmt(intervention, 0, "%")}</span></div>
          ${this._isAdmin && this._spec("intervention") ? `<input type="range" data-spec="intervention" min="0" max="100" step="5"
            value="${esc(intervention ?? 0)}" aria-label="${t("Ingrijpfactor")}">` : ""}</div>
        <div class="card layer-execute"><h3>${t("Stand")}</h3>
          <div class="big ${this._changed("actual_power")}">${stage(s.actual_power)}</div>
          <div class="sub">${T`Gevraagd ${stage(shown)}`}${s.pending ? T`, wacht nog ${s.remaining} s` : ""}
          ${d.plan ? `<br>${T`Blok: ${esc(d.plan)}`}` : ""}</div></div>
      </div>`, plain) + this._sec("why", t("Waarom"), `
        <p><b>${esc(statusText(s.status))}</b><span class="badge">${esc(modeName(s.operating_mode))}</span>
          ${s.manual_power && s.manual_power !== "auto" ? `<span class="badge">${T`Handmatig ${stage(s.manual_power)}`}</span>` : ""}
          ${s.available ? "" : `<span class="badge">${t("Kachel onbereikbaar")}</span>`}</p>
        <p>${esc(s.reason || "")}</p>
        ${band.explanation ? `<p class="muted">${T`Band: ${esc(band.explanation)}`}</p>` : ""}
        ${s.last_action ? `<p class="muted">${T`Laatste actie: ${esc(s.last_action)}`}</p>` : ""}
        ${s.feedback?.status ? `<p class="muted">${T`Terugmelding Eurom: ${esc(s.feedback.status)}`}</p>` : ""}`,
        [statusText(s.status), s.reason].filter(Boolean).join(" · "), true, "why")
      + this._sec("chart", t("Temperatuur en stand"), this._rangeBar() + this._chart(), this._rangeLabel(), true, "chart");
  }

  _pathTab() {
    let timeline;
    if (this._pathError) timeline = `<div class="muted">${T`Regelpad niet beschikbaar: ${esc(this._pathError)}`}</div>`;
    else if (!this._records) timeline = `<div class="muted">${t("Laden…")}</div>`;
    else {
      const rows = this._records.filter((r) => this._filters.has(r.kind)).slice().reverse();
      timeline = rows.length
        ? rows.slice(0, this._rowLimit).map((r) => this._row(r)).join("")
          + (rows.length > this._rowLimit ? `<button class="btn more-rows">${T`Meer tonen (${rows.length - this._rowLimit} oudere)`}</button>` : "")
        : `<div class="muted">${t("Geen beslissingen met dit filter in deze periode.")}</div>`;
    }
    const chips = KINDS.map((k) =>
      `<button class="chip" data-kind="${k.id}" aria-pressed="${this._filters.has(k.id)}">${t(k.label)}</button>`).join("");
    const n = this._records ? this._records.filter((r) => this._filters.has(r.kind)).length : 0;
    const d = this._state.decision || {};
    const calcSum = [d.requested != null ? T`gevraagd ${fmt(d.requested, 0, "%")}` : null, T`stand ${stage(d.stage ?? this._state.commanded)}`].filter(Boolean).join(" · ");
    const last = this._records && this._records.length ? this._records[this._records.length - 1] : null;
    const story = this._story([
      t("Het Regelpad laat zien wat VCC verwachtte en wat er echt gebeurde, en elke keuze die VCC maakte."),
      last ? T`Laatste keuze om ${new Date(last.time).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" })}: ${esc(statusText(last.state?.status || ""))}.` : null,
      d.requested != null ? T`Nu vraagt VCC ${fmt(d.requested, 0, "%")} van het vermogen, dat wordt stand <b>${stage(d.stage ?? this._state.commanded)}</b>.` : null,
      t("In de grafiek is Kamer (echt) wat er gebeurde, Verwachting nu wat VCC voor het komende uur verwacht, en zijn de grijze stippellijnen eerdere verwachtingen."),
    ]);
    return story + (this._simple ? "" : this._sec("calc", t("Rekenpad nu"), this._calcView(this._state, "live"), calcSum))
      + this._sec("expected", t("Verwacht en gedaan"), this._rangeBar() + this._expectedChart(), this._rangeLabel(), true, "chart")
      + this._sec("log", t("Beslissingen"), `
      <div class="toolbar"><span class="spacer"></span>${chips}
        <button class="chip export" title="${t("Download als JSON voor diagnose")}">${t("Exporteren")}</button></div>
      <div class="timeline">${timeline}</div>`, this._records ? T`${n} in deze periode` : "");
  }

  _row(r) {
    const s = r.state || {};
    const open = this._openRows.has(r.time);
    const tm = new Date(r.time);
    const when = tm.toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const day = tm.toLocaleDateString(LOC, { day: "numeric", month: "short" });
    const kindDef = KINDS.find((k) => k.id === r.kind);
    const kind = kindDef ? t(kindDef.label) : r.kind;
    return `<div class="row"><button data-time="${esc(r.time)}" aria-expanded="${open}">
        <span class="when" title="${esc(day)}">${when}</span>
        <span class="what">${r.note
          ? `<b>${esc(noteText(r.note))}</b>${r.user ? ` <span class="muted">${T`door ${esc(r.user)}`}</span>` : ""}`
          : `<b>${stage(s.pending || s.commanded)}</b> · ${esc(statusText(s.status))}<br>
          <span class="muted">${esc(s.reason || s.last_action || "")}</span>`}</span>
        <span class="kind">${esc(kind)}</span></button>
      ${open ? `<div class="open">${this._calcView(s, r.time)}</div>` : ""}</div>`;
  }

  _calcView(state, scope) {
    return `<div class="layers">${calcPath(state).map((layer) => {
      const key = `layer|${scope === "live" ? "live" : "row"}|${layer.id}`;
      const sum = layer.blocks.filter((b) => !b.bypassed).map((b) => `${b.name} ${plain(b.value)}`).join(" · ");
      return `<details class="layer layer-${layer.id}" data-fold="${esc(key)}" ${this._foldOpen(key, scope !== "live") ? "open" : ""}>
        <summary><h4>${t(layer.label)}</h4><span class="sumline hide-open">${esc(sum)}</span></summary><div class="blocks">
        ${layer.blocks.map((b) => this._block(b, `${scope}|${b.key}`, scope === "live")).join("")}
      </div></details>`;
    }).join("")}</div>`;
  }

  _block(b, key, live) {
    const info = this._openInfo.has(key);
    const calcOpen = this._openCalc.has(key);
    const flash = live && b.path ? this._changed(b.path) : "";
    return `<div class="block ${b.bypassed ? "bypassed" : ""} ${b.result ? "result" : ""}">
      <div class="head"><span class="name">${esc(b.name)}</span>
        ${b.bypassed ? `<span class="tag">${t("overgeslagen")}</span>` : ""}
        <button class="i" data-key="${esc(key)}" title="${t("Uitleg")}" aria-expanded="${info}">i</button></div>
      <div class="val ${flash}">${b.value}</div>
      ${b.formula ? `<details data-key="${esc(key)}" ${calcOpen ? "open" : ""}><summary>${t("Berekening")}</summary>
        <div class="formula">${b.formula}</div>
        ${b.source ? `<div class="src">${b.source}</div>` : ""}</details>` : ""}
      ${info ? `<div class="info">${b.info}${b.symbol ? ` <span class="sym">(${esc(b.symbol)})</span>` : ""}</div>` : ""}
    </div>`;
  }

  _spec(key) { return (this._settings?.specs || []).find((x) => x.key === key); }

  // Settings as a guided wizard: one theme per step, in plain words, with the effect of each value.
  // The shared settings have several steps; a heater's own settings are one step in its fold.
  _wizard(ctx, A) {
    const admin = this._isAdmin;
    const g = ctx.sc === "g";
    const steps = WIZARD.filter((w) => (w.scope === "heater") !== g);
    const i = g ? Math.max(0, Math.min(steps.length - 1, this._wiz || 0)) : 0;
    const step = steps[i];
    const specs = step.keys.map((k) => ctx.spec(k)).filter(Boolean);
    const dirty = specs.some((x) => ctx.drafts[x.key] !== undefined);
    const chips = g ? `<div class="ranges wsteps">${steps.map((w, n) => `<button class="chip" data-wiz="${n}" aria-pressed="${n === i}">${n + 1}. ${t(w.short)}</button>`).join("")}</div>` : "";
    const field = (x) => {
      const val = ctx.drafts[x.key] ?? x.value;
      const digits = String(x.step).includes(".") ? 1 : 0;
      const input = admin
        ? `<input type="number" ${A.spec}="${x.key}" min="${x.min}" max="${x.max}" step="${x.step}" value="${esc(val)}"> <span class="muted">${esc(x.unit)}</span>`
        : `<b>${fmt(x.value, digits)}</b> <span class="muted">${esc(x.unit)}</span>`;
      return `<div class="wfield"><div class="wlabel"><b>${esc(SPEC_NAMES[x.key] ? t(SPEC_NAMES[x.key]) : x.name)}</b> ${g ? this._differs(x.key) : ""}
          <div class="desc">${esc(LANG === "nl" && SPEC_DESC_NL[x.key] ? SPEC_DESC_NL[x.key] : x.description || "")}</div></div>
        <div class="winput">${input}</div>
        <div class="effect" data-effect="${ctx.sc}|${x.key}">${esc(this._effect(x.key, ctx))}</div></div>`;
    };
    const save = admin ? `<button class="btn primary" ${g ? `data-wiz="save"` : `data-hsave`} ${dirty ? "" : "disabled"}>${g ? t("Deze stap opslaan") : t("Opslaan")}</button>` : "";
    return `${chips}
      <div class="card section wizard">
        <h3>${g ? T`Stap ${i + 1} van ${steps.length}: ${t(step.title)}` : t(step.title)}</h3>
        <p class="wintro">${t(step.intro)}</p>
        ${specs.map(field).join("")}
        <div class="wnav">
          ${g ? `<button class="btn" data-wiz="prev" ${i === 0 ? "disabled" : ""}>${t("Vorige")}</button>` : ""}
          <span class="spacer"></span>${save}
          ${g ? `<button class="btn" data-wiz="next" ${i === steps.length - 1 ? "disabled" : ""}>${t("Volgende")}</button>` : ""}
        </div>
        <p class="muted" style="font-size:12px;margin:8px 0 0">${g && this._heaters.length > 1 ? t("Opslaan zet dit voor alle kachels. Elke wijziging werkt meteen en komt in het Regelpad.") : t("Elke wijziging werkt meteen en komt in het Regelpad.")}
          ${t("Kies Alle details rechtsboven voor alle instellingen in een lijst.")}</p>
      </div>`;
  }

  // What a value does, in one plain sentence, with the values as they are typed.
  _effect(key, ctx = this._scope("h")) {
    const g = (k) => {
      const x = ctx.spec(k) || this._spec(k) || this._scope("g").spec(k);
      const v = ctx.drafts[k] ?? x?.value;
      return v === undefined || v === null || v === "" ? null : Number(v);
    };
    const v = g(key);
    if (v === null || !Number.isFinite(v)) return "";
    const target = num(this._state?.target);
    const c = (x, d = 1) => fmt(x, d, " °C");
    switch (key) {
      case "medium": case "high": case "hysteresis": {
        const m = g("medium"), h = g("high"), hy = g("hysteresis");
        if (key === "hysteresis") return T`Na uit gaat de kachel pas weer aan als het ${c(hy)} te koud is. Zo schakelt hij niet steeds aan en uit.`;
        return h <= m ? t("Let op: de drempel voor High moet hoger zijn dan die voor Medium.")
          : T`Effect: tot ${c(m)} te koud Low, vanaf ${c(m)} Medium, vanaf ${c(h)} High.`;
      }
      case "delay": return v ? T`Een nieuwe stand moet ${fmt(v, 0)} seconden gelijk blijven voordat VCC hem stuurt. Uit gaat altijd meteen.` : t("Elke nieuwe stand wordt meteen gestuurd.");
      case "intervention": return v ? T`Effect: het gevraagde vermogen is voor ${fmt(v, 0)} % het geleerde advies en voor ${fmt(100 - v, 0)} % de bandregeling.`
        : t("Effect: VCC kijkt alleen mee en leert; de bandregeling kiest de stand.");
      case "kp": return T`Effect: elke graad te koud geeft ${fmt(v, 0)} % extra vermogen.`;
      case "ki": return v ? T`Effect: blijft het 1 °C te koud, dan komt er per uur ${fmt(v, 0)} % bij (hooguit 20 %).` : t("Effect: geen trage correctie.");
      case "power_low": case "power_medium": {
        const watts = Math.round(v * 20);
        return T`Effect: bij een kachel van 2000 W is dit ongeveer ${watts} W.` + (g("power_low") >= g("power_medium") ? " " + t("Let op: Low moet lager zijn dan Medium.") : "");
      }
      case "lead_low": case "lead_medium": case "lead_high": {
        const st = key.slice(5);
        const L = this._state?.measurement?.lead_learned?.[st];
        return T`Op ${stage(st)} gaat VCC ervan uit dat de Eurom ${c(v)} meer meet dan de kamer.`
          + (L && L.samples >= 3 ? " " + T`Geleerd: ${c(L.learned, 2)}, dat wordt nu gebruikt.` : L && L.samples ? " " + T`Al ${L.samples} van de 3 metingen geleerd.` : "");
      }
      case "lag_minutes": return T`Na een standwissel is de voorsprong na ongeveer ${fmt(v, 0)} minuten grotendeels aangepast.`;
      case "max_overshoot": return target !== null ? T`Effect: bij doel ${c(target)} gaat de kachel altijd uit boven ${c(target + v)}.` : T`De kachel gaat altijd uit ${c(v)} boven het doel.`;
      case "heater_limit": return T`Effect: meet de Eurom zelf ${c(v, 0)} of meer, dan gaat de kachel uit.`;
      case "manual_expiry": return v ? T`Effect: een stand die je zelf kiest loopt na ${fmt(v, 0)} minuten af; daarna kiest VCC weer.` : t("Effect: een stand die je zelf kiest blijft staan tot je hem verandert.");
      case "feedback_delay": return T`VCC wacht ${fmt(v, 1)} seconden op de bevestiging van de Eurom voordat het opnieuw stuurt.`;
      default: return "";
    }
  }

  // Save values one by one; a second round for limits that depend on each other (medium < high, low < medium).
  async _saveKeys(entry, keys, drafts) {
    let res = null, error = null;
    for (let round = 0; round < 2 && keys.length; round++) {
      const failed = [];
      for (const key of keys) {
        try { res = await this._hass.callWS({ type: `${DOMAIN}/panel/set_value`, entry_id: entry, key, value: Number(drafts[key]) }); }
        catch (err) { failed.push(key); error = err.message || String(err); }
      }
      keys = failed;
    }
    return { res, failed: keys, error };
  }

  // Shared settings: written to every heater.
  async _saveGeneral(keys) {
    const drafts = this._gdrafts || {};
    keys = keys.filter((k) => drafts[k] !== undefined);
    if (!keys.length) return;
    this._gNotice = null;
    const errors = [];
    for (const h of this._heaters) {
      const r = await this._saveKeys(h.entry_id, keys, drafts);
      if (r.failed.length) errors.push(`${h.name}: ${r.error}`);
    }
    keys.forEach((k) => delete drafts[k]);
    this._gNotice = errors.length ? { text: T`Niet opgeslagen: ${errors.join("; ")}`, error: true }
      : { text: this._heaters.length > 1 ? t("Opgeslagen voor alle kachels.") : t("Opgeslagen.") };
    this._gen = null;
    await this._loadGen();
    if (this._entry) this._loadSettings();
  }

  async _saveStep() {
    const steps = WIZARD.filter((w) => w.scope !== "heater");
    await this._saveGeneral(steps[Math.max(0, Math.min(steps.length - 1, this._wiz || 0))].keys);
  }

  async _saveHeater() {
    const keys = HEATER_KEYS.filter((k) => this._drafts?.[k] !== undefined);
    this._notice = null;
    const r = await this._saveKeys(this._entry, keys, this._drafts);
    keys.filter((k) => !r.failed.includes(k)).forEach((k) => delete this._drafts[k]);
    if (r.res && r.res.specs) this._settings = r.res;
    this._notice = r.failed.length ? { text: T`Niet opgeslagen: ${r.error}`, error: true } : { text: t("Opgeslagen.") };
    if (this._gen) this._loadGen();
    this._render();
  }


  _notes() {
    return this._notice ? `<div class="note ${this._notice.error ? "err" : ""}">${esc(this._notice.text)}</div>` : "";
  }

  // Settings inside a heater's fold: only what belongs to that heater (its power, lead and limit).
  _settingsTab() {
    const st = this._settings;
    if (!st) return `<div class="soon">${t("Laden…")}</div>`;
    if (st.error) return `<div class="card">${T`Fout: ${esc(st.error)}`}</div>`;
    return this._notes() + this._settingsBody(this._scope("h"));
  }

  // Settings that apply to every heater, above the heater folds.
  _generalSettings() {
    if (!this._gen) {
      if (!this._genLoading) this._loadGen();
      return `<div class="card section muted">${t("Laden…")}</div>`;
    }
    const ctx = this._scope("g");
    const many = this._heaters.length > 1;
    return `<h3 class="grouphead">${many ? t("Algemeen: geldt voor alle kachels") : t("Algemeen")}</h3>
      ${this._isAdmin ? "" : `<div class="card section muted">${t("Je kunt de instellingen bekijken. Alleen een beheerder kan ze wijzigen.")}</div>`}
      ${this._gNotice ? `<div class="note ${this._gNotice.error ? "err" : ""}">${esc(this._gNotice.text)}</div>` : ""}
      ${ctx.specs.length ? this._settingsBody(ctx) : `<div class="muted">${t("Geen instellingen gevonden.")}</div>`}
      <h3 class="grouphead">${many ? t("Per kachel: vermogen, voorsprong en grens") : t("Deze kachel: vermogen, voorsprong en grens")}</h3>`;
  }

  async _loadGen() {
    this._genLoading = true;
    const gen = {};
    await Promise.all(this._heaters.map(async (h) => {
      try { gen[h.entry_id] = await this._hass.callWS({ type: `${DOMAIN}/panel/settings`, entry_id: h.entry_id }); }
      catch (err) { gen[h.entry_id] = { error: err.message || String(err) }; }
    }));
    this._gen = gen;
    this._genLoading = false;
    this._render();
  }

  // h: the open heater's own settings; g: settings shared by all heaters (shown from the first).
  _scope(sc) {
    if (sc === "h") {
      this._drafts ||= {};
      return { sc, drafts: this._drafts, specs: (this._settings?.specs || []).filter((x) => HEATER_KEYS.includes(x.key)),
        spec: (k) => (HEATER_KEYS.includes(k) ? this._spec(k) : undefined) };
    }
    this._gdrafts ||= {};
    const first = Object.values(this._gen || {}).find((x) => x && x.specs);
    const specs = (first?.specs || []).filter((x) => !HEATER_KEYS.includes(x.key));
    return { sc, drafts: this._gdrafts, specs, spec: (k) => specs.find((x) => x.key === k) };
  }

  // Where a shared setting differs between heaters, say so (until it is saved for all).
  _differs(key) {
    if (this._heaters.length < 2 || !this._gen) return "";
    const vals = this._heaters.map((h) => [h.name, this._gen[h.entry_id]?.specs?.find((x) => x.key === key)?.value]);
    if (new Set(vals.map((v) => v[1])).size < 2) return "";
    return `<span class="badge">${T`verschilt per kachel: ${esc(vals.map(([n, v]) => `${n} ${fmt(v, 1)}`).join(" · "))}`}</span>`;
  }

  _settingsBody(ctx) {
    const admin = this._isAdmin;
    const g = ctx.sc === "g";
    const A = g ? { spec: "data-gspec", save: "data-gsave" } : { spec: "data-spec", save: "data-save" };
    if (this._simple) return this._wizard(ctx, A);
    const groups = SETTING_GROUPS.map((gr) => ({ ...gr, specs: gr.keys.map((k) => ctx.spec(k)).filter(Boolean) }));
    const row = (x) => {
      const draft = ctx.drafts[x.key];
      const input = admin
        ? `<input type="number" ${A.spec}="${x.key}" min="${x.min}" max="${x.max}" step="${x.step}" value="${esc(draft ?? x.value)}">
           <span class="muted">${esc(x.unit)}</span>
           <button class="btn" ${A.save}="${x.key}" ${draft === undefined ? "disabled" : ""}>${t("Opslaan")}</button>`
        : `<b>${fmt(x.value, String(x.step).includes(".") ? 1 : 0)}</b> <span class="muted">${esc(x.unit)}</span>`;
      return `<tr><td>${esc(SPEC_NAMES[x.key] ? t(SPEC_NAMES[x.key]) : x.name)} ${g ? this._differs(x.key) : ""}<div class="desc">${esc(LANG === "nl" && SPEC_DESC_NL[x.key] ? SPEC_DESC_NL[x.key] : x.description || "")}
        <span class="sym">(${T`${esc(x.min)} tot ${esc(x.max)}`} ${esc(x.unit)})</span></div></td><td style="white-space:nowrap">${input}</td></tr>`;
    };
    return groups.filter((gr) => gr.specs.length).map((gr) => this._sec(`${ctx.sc}|${gr.label}`, t(gr.label),
      `<div class="scroll"><table class="form">${gr.specs.map(row).join("")}</table></div>`,
      gr.specs.map((x) => `${SPEC_NAMES[x.key] ? t(SPEC_NAMES[x.key]) : x.name} ${fmt(x.value, String(x.step).includes(".") ? 1 : 0)} ${x.unit}`).join(" · "))).join("");
  }

  _entityName(id) { return this._hass.states?.[id]?.attributes?.friendly_name || id; }

  _saveSensors(what) {
    const d = this._sensorDraftGet();
    d.saving = true;
    this._render();
    this._save({ type: `${DOMAIN}/panel/set_options`,
      room_sensors: d.room_sensors.map((x) => ({ entity_id: x.entity_id, include: !!x.include,
        weight: Number(x.weight), correction: Number(x.correction) })),
      outdoor_weather: d.outdoor_weather || null, outdoor_sensor: d.outdoor_sensor || null }, true, what);
  }

  _sensorDraftGet() {
    if (!this._sensorDraft) {
      const st = this._settings || {};
      this._sensorDraft = {
        room_sensors: (st.room_sensors || []).map((x) => ({ include: true, weight: 1, correction: 0, ...x })),
        outdoor_weather: st.outdoor_weather || "", outdoor_sensor: st.outdoor_sensor || "", saving: false,
      };
    }
    return this._sensorDraft;
  }

  _sensorsTab() {
    const st = this._settings;
    if (!st) return `<div class="soon">${t("Laden…")}</div>`;
    if (st.error) return `<div class="card">${T`Fout: ${esc(st.error)}`}</div>`;
    const admin = this._isAdmin;
    const d = this._sensorDraftGet();
    const m = this._state?.measurement || {};
    const group = m.group_result || {};
    const used = new Set(group.used || []);
    const skipped = Object.fromEntries((group.skipped || []).map((x) => (Array.isArray(x) ? x : [x, ""])));
    const SKIP = { "not included": t("telt niet mee"), "no value": t("geen waarde"), outlier: t("wijkt af, tijdelijk uitgesloten") };
    const states = this._hass.states || {};
    const rows = d.room_sensors.map((x, i) => {
      const raw = num(states[x.entity_id]?.state);
      const name = states[x.entity_id]?.attributes?.friendly_name || x.entity_id;
      const status = used.has(x.entity_id) ? t("gebruikt")
        : skipped[x.entity_id] !== undefined ? (SKIP[skipped[x.entity_id]] || skipped[x.entity_id] || t("niet gebruikt"))
        : (d.saving ? t("wordt opgeslagen…") : "–");
      const corr = num(x.correction) ?? 0;
      return `<tr><td>${this._link(x.entity_id, name)}${states[x.entity_id] ? "" : `<div class="desc">${t("niet gevonden")}</div>`}</td>
        <td>${fmt(raw, 1, " °C")}</td>
        <td>${admin ? `<input type="number" step="0.1" min="-10" max="10" data-sensor="${i}|correction" value="${esc(x.correction)}">` : fmt(corr, 1, " °C")}</td>
        <td>${fmt(raw === null ? null : raw + corr, 1, " °C")}</td>
        <td>${admin ? `<input type="checkbox" data-sensor="${i}|include" ${x.include ? "checked" : ""}>` : (x.include ? t("ja") : t("nee"))}</td>
        <td>${admin ? `<input type="number" step="0.1" min="0" max="10" data-sensor="${i}|weight" value="${esc(x.weight)}">` : fmt(x.weight, 1)}</td>
        <td>${esc(status)}</td>
        <td>${admin ? `<button class="btn" data-remove="${i}" title="${t("Verwijderen")}">✕</button>` : ""}</td></tr>`;
    }).join("");
    const temps = Object.keys(states).filter((id) => id.startsWith("sensor.")
      && (states[id].attributes?.device_class === "temperature" || ["°C", "°F"].includes(states[id].attributes?.unit_of_measurement)));
    const weathers = Object.keys(states).filter((id) => id.startsWith("weather."));
    const room = m.room_temperature;
    const inc = d.room_sensors.filter((x) => x.include);
    const sstory = this._story([
      inc.length ? T`De kamertemperatuur (${fmt(room, 1, " °C")}) is het gemiddelde van ${inc.map((x) => esc(this._entityName(x.entity_id))).join(", ")}.`
        : t("Er telt geen kamersensor mee. VCC schat de kamer dan uit de meting van de Eurom zelf, die warmer is dan de kamer. Een kamersensor maakt de regeling veel beter."),
      t("Gewicht: een sensor met gewicht 2 telt twee keer zo zwaar. Correctie: een vaste plus of min als een sensor te hoog of te laag meet."),
      m.outdoor_temperature != null ? T`Buiten is het ${fmt(m.outdoor_temperature, 1, " °C")}. VCC gebruikt dat om te leren hoeveel warmte je kamer verliest.`
        : t("Er is geen buitentemperatuur. Kies een weerbron, dan kan VCC leren hoeveel warmte je kamer verliest."),
    ]);
    return `
      ${admin ? "" : `<div class="card section muted">${t("Je kunt de sensoren bekijken. Alleen een beheerder kan ze wijzigen.")}</div>`}
      ${this._notes()}
      ${sstory}
      ${this._sec("room", t("Kamersensoren"), `
        ${d.room_sensors.length ? `<div class="scroll"><table class="form"><tr><th>${t("Sensor")}</th><th>${t("Waarde")}</th><th>${t("Correctie")}</th><th>${t("Gecorrigeerd")}</th>
          <th>${t("Telt mee")}</th><th>${t("Gewicht")}</th><th>${t("Status")}</th><th></th></tr>${rows}</table></div>`
          : `<div class="muted">${t("Geen kamersensoren. VCC schat de kamer uit de Eurom-meting min de kachelvoorsprong.")}</div>`}
        <p class="sub">${T`Kamertemperatuur nu: <b>${fmt(room, 2, " °C")}</b> (${esc(SOURCE_NAMES[m.room_source] ? t(SOURCE_NAMES[m.room_source]) : m.room_source || "–")}).`}
          ${t("Een sensor zonder waarde valt weg en de andere gewichten schalen mee.")}</p>
        ${admin ? `<div style="display:flex;gap:8px;margin-top:8px">
          <select class="in new-sensor" style="flex:1"><option value="">${t("Kies een temperatuursensor…")}</option>
            ${pickList(temps.filter((id) => !d.room_sensors.some((x) => x.entity_id === id)), states)}</select>
          <button class="btn add-sensor">${t("Toevoegen")}</button></div>` : ""}`,
        T`${fmt(room, 2, " °C")} uit ${d.room_sensors.filter((x) => x.include).length} van ${d.room_sensors.length} sensoren`)}
      ${this._sec("outdoor", t("Buitentemperatuur"), `
        <table class="form">
          <tr><td>${t("Weerbron (eerst)")}<div class="desc">${t("Een weerdienst, bijvoorbeeld Buienradar")}</div></td>
            <td>${admin ? `<select class="in" data-outdoor="outdoor_weather"><option value="">${t("Geen")}</option>
              ${pickList(weathers, states, d.outdoor_weather)}</select>` : this._link(d.outdoor_weather || null)}</td></tr>
          <tr><td>${t("Buitensensor (daarna)")}<div class="desc">${t("Gebruikt als de weerbron geen waarde heeft")}</div></td>
            <td>${admin ? `<select class="in" data-outdoor="outdoor_sensor"><option value="">${t("Geen")}</option>
              ${pickList(temps, states, d.outdoor_sensor)}</select>` : this._link(d.outdoor_sensor || null)}</td></tr>
        </table>
        <p class="sub">${T`Nu: ${fmt(m.outdoor_temperature, 1, " °C")}`}${this._state?.outdoor?.source ? " " + T`uit ${esc(this._state.outdoor.source)}` : ""}.</p>`,
        T`Nu: ${fmt(m.outdoor_temperature, 1, " °C")}`)}
      ${admin ? `<div class="card section"><div class="muted" style="font-size:13px">${t("Elke wijziging hier wordt meteen opgeslagen in de integratie-instellingen (dezelfde als via Configureren) en blijft bewaard na een herstart. De kachel herlaadt kort.")}</div>
        <button class="btn open-integration" style="margin-top:8px">${t("Integratie-instellingen openen")}</button></div>` : ""}`;
  }

  _learningTab() {
    const s = this._state;
    const L = s.learner;
    const d = s.decision || {};
    const m = s.measurement || {};
    const v = s.values || {};
    const admin = this._isAdmin;
    if (!L) {
      return `<div class="soon">${t("De lerende regelaar zit nog niet in deze versie. Zodra hij er is, zie je hier wat VCC leert.")}</div>`;
    }
    const sums = L.sums || {};
    const bands = Object.keys(sums).sort((a, b) => (a === "none" ? 1 : b === "none" ? -1 : Number(a) - Number(b)));
    const outdoorBand = m.outdoor_temperature == null ? "none" : String(Math.floor(m.outdoor_temperature / 2) * 2);
    const bandRows = bands.map((k) => {
      const [w, wq] = sums[k];
      const q = w > 0 ? wq / w : null;
      const label = k === "none" ? t("zonder buitentemperatuur") : T`${k} tot ${Number(k) + 2} °C buiten`;
      const pct = Math.min(100, (w / 5) * 100);
      const value = k === "none" ? fmt(q, 0, "%") : `${fmt(q, 2)} %/°C`;
      const inRange = q === null || (k === "none" ? q >= 0 && q <= 100 : q >= 0 && q <= 20);
      return `<tr ${k === outdoorBand ? `style="font-weight:500"` : ""}><td>${esc(label)}${k === outdoorBand ? ` <span class="badge">${t("nu")}</span>` : ""}</td>
        <td>${value}${inRange ? "" : ` <span class="badge">${t("buiten grenzen")}</span>`}</td>
        <td><div style="background:var(--vcc-line);border-radius:4px;height:6px;width:120px"><div style="background:rgb(110,170,140);height:6px;border-radius:4px;width:${pct}%"></div></div>
          <span class="desc">${T`${fmt(w, 1)} periodes (telt af met halfwaardetijd 7 dagen)`}</span></td></tr>`;
    }).join("");
    const REASONS = { learned: "geleerd", collecting: "verzamelt een rustige periode", starting: "start", "other heat source": "andere warmtebron",
      "room not steady": "kamer niet stabiel", "too warm outside": "te warm buiten", "thermostat off": "thermostaat uit",
      "VCC does not choose the stage": "VCC kiest de stand niet", "manual stage": "handmatige stand", "heater unavailable": "kachel onbereikbaar",
      "learning paused": "doorleren staat uit", "hand control on the Eurom": "handbediening op de Eurom" };
    const skipped = Object.entries(L.skipped || {}).sort((a, b) => b[1] - a[1])
      .map(([r, n]) => `<tr><td>${esc(REASONS[r] ? t(REASONS[r]) : r)}</td><td>${n}×</td></tr>`).join("");
    const band = num(d.band ?? s.band?.percent);
    const learned = num(d.learned);
    const what = [0, 25, 50, 75, 100].map((I) => {
      const u = learned === null ? null : (1 - I / 100) * (band ?? 0) + (I / 100) * learned;
      const cur = Math.round(num(d.intervention ?? v.intervention) ?? 0) === I;
      return `<tr ${cur ? `style="font-weight:500"` : ""}><td>${I}%${cur ? ` <span class="badge">${t("nu")}</span>` : ""}</td><td>${fmt(u, 0, "%")}</td>
        <td>${u === null ? "–" : blockStages(u)}</td></tr>`;
    }).join("");
    const errs = this._history && !this._history.error && this._forecasts
      ? forecastErrors(this._forecasts, chartSeries(this._history.data, this._history.heater).room, Date.now()) : [];
    const mae = errs.length ? errs.reduce((a, e) => a + Math.abs(e.error), 0) / errs.length : null;
    const LL = m.lead_learned || {};
    const P = s.powers || {};
    const LEAD_REASONS = { learned: "geleerd", "heater off": "kachel uit", "no room sensor": "geen kamersensor",
      "stage not steady yet": "stand nog niet lang genoeg aan", "implausible sample": "onwaarschijnlijke meting", "other heat source": "andere warmtebron",
      "manual stage": "handmatige stand", "hand control on the Eurom": "handbediening op de Eurom", "thermostat off": "thermostaat uit",
      "VCC does not choose the stage": "VCC kiest de stand niet", "heater unavailable": "kachel onbereikbaar", "learning paused": "doorleren staat uit" };
    const modelRows = ["low", "medium", "high"].map((st) => {
      const x = LL[st] || {};
      const set = x.setting ?? v[`lead_${st}`];
      return `<tr><td>${stage(st)}</td><td>${P[st] === undefined ? "–" : fmt(P[st], 0, "%")}</td><td>${fmt(set, 1, " °C")}</td>
        <td>${x.learned == null ? "–" : fmt(x.learned, 2, " °C")} <span class="muted">(${x.samples ?? 0}×)</span></td>
        <td><b>${fmt(x.used ?? set, 1, " °C")}</b></td></tr>`;
    }).join("");
    const leadUsed = ["low", "medium", "high"].filter((st) => (m.lead_learned?.[st]?.samples ?? 0) >= 3);
    const lstory = this._story([
      L.samples ? T`VCC heeft <b>${L.samples}</b> rustige periodes geleerd. Daaruit weet het hoeveel vermogen je kamer nodig heeft bij elke buitentemperatuur.`
        : t("VCC heeft nog niets geleerd. Het leert van rustige perioden van een half uur, als de kamer stabiel is en er geen andere warmtebron is."),
      s.keep_learning === false ? `<b>${t("Doorleren staat uit: VCC leert niets bij en gebruikt wat het al weet. Aanzetten kan bij Bediening.")}</b>`
        : t("Doorleren staat aan: VCC leert doorlopend bij, niet eenmalig. Nieuwe metingen tellen het zwaarst; na een week telt een meting nog half."),
      s.learning_active ? t("Het geleerde stuurt nu mee bij het kiezen van de stand.")
        : t("Het geleerde stuurt nog niet mee: VCC kijkt alleen mee. Zet de ingrijpfactor hoger als je het wilt laten meesturen."),
      leadUsed.length ? T`De voorsprong van de Eurom-meting is geleerd voor ${leadUsed.map((st) => stage(st)).join(", ")}.`
        : t("De voorsprong van de Eurom-meting is nog niet geleerd; daarvoor is een kamersensor nodig en moet de kachel een tijd op dezelfde stand draaien."),
    ]);
    return `
      ${this._notes()}
      ${lstory}
      ${this._sec("status", t("Leerstatus"), `<div class="grid">
        <div class="card layer-decide"><h3>${t("Leerstatus")}</h3><div class="big" style="font-size:20px">${esc(REASONS[L.last_reason] ? t(REASONS[L.last_reason]) : L.last_reason || "–")}</div>
          <div class="sub">${T`${L.samples ?? 0} bruikbare periodes geleerd`} · ${s.learning_active ? t("lerende regelaar stuurt mee") : t("alleen meekijken")}</div></div>
        <div class="card layer-measure"><h3>${t("Meting naast schatting")}</h3>
          <div class="big">${fmt(s.eurom_reading, 0, " °C")} → ${fmt(m.room_temperature, 1, " °C")}</div>
          <div class="sub">${T`Eurom-meting → kamer (${esc(SOURCE_NAMES[m.room_source] ? t(SOURCE_NAMES[m.room_source]) : m.room_source || "–")}), voorsprong nu ${fmt(m.lead, 2, " °C")}`}</div></div>
        <div class="card layer-effect"><h3>${t("Voorspelfout na een uur")}</h3><div class="big">${mae === null ? "–" : fmt(mae, 2, " °C")}</div>
          <div class="sub">${errs.length ? T`gemiddeld over ${errs.length} verwachtingen` : t("nog geen verwachtingen die een uur oud zijn")}</div></div>
      </div>`, T`${L.samples ?? 0} bruikbare periodes geleerd`)}
      ${this._simple ? "" : `
      ${this._sec("loss", t("Basisvermogen: verliesgetal per buitentemperatuur"), `
        ${bandRows ? `<div class="scroll"><table class="form">${bandRows}</table></div>` : `<div class="muted">${t("Nog niets geleerd. VCC gebruikt het startgetal (4 %/°C, Low houdt 18 °C bij 8 °C buiten).")}</div>`}
        <p class="sub">${t("Basisvermogen = verliesgetal × (doel − buiten). Geleerd uit rustige periodes van 30 minuten. Grenzen: 0 tot 100%.")}</p>`)}
      ${this._sec("whatif", t("Wat lerend zou doen bij elke ingrijpfactor"), `
        <table class="form"><tr><th>${t("Ingrijpfactor")}</th><th>${t("Gevraagd vermogen")}</th><th>${t("Ongeveer per blok van 30 min")}</th></tr>${what}</table>`, "", false)}
      ${this._sec("model", t("Kachelmodel"), `
        <p class="sub" style="margin-top:0">${t("Vermogen: hoe hard deze kachel stookt per stand, als deel van High. Dat leert VCC niet; je stelt het in.")}<br>
          ${t("Voorsprong: hoeveel graden de meter in de Eurom warmer is dan de kamer terwijl hij stookt. Zonder kamersensor trekt VCC dit af van de Eurom-meting om de kamer te schatten; klopt het niet, dan zit de geschatte kamer ernaast.")}</p>
        <div class="scroll"><table class="form"><tr><th>${t("Stand")}</th><th>${t("Vermogen")}</th><th>${t("Voorsprong ingesteld")}</th>
          <th>${t("Voorsprong gemeten")}</th><th>${t("Gebruikt")}</th></tr>${modelRows}</table></div>
        <p class="sub">${m.room_source === "sensor_group"
          ? t("Je hebt een kamersensor: VCC meet de voorsprong zelf als de kachel ruim een uur op dezelfde stand staat, en gebruikt de gemeten waarde vanaf 3 metingen.")
          : `<b>${t("Er is geen kamersensor, dus VCC kan de voorsprong niet meten en gebruikt de ingestelde waarden. Voeg een kamersensor toe op het tabblad Sensoren voor een betrouwbare kamertemperatuur.")}</b>`}
          ${T`Naijltijd ${fmt(v.lag_minutes, 0, " min")}.`} ${t("Instellen doe je bij Instellingen, onder deze kachel.")}
          ${m.lead_reason ? T`Laatste: ${esc(LEAD_REASONS[m.lead_reason] ? t(LEAD_REASONS[m.lead_reason]) : m.lead_reason)}.` : ""}</p>`,
        T`voorsprong ${["low", "medium", "high"].map((st) => fmt(LL[st]?.used ?? v[`lead_${st}`], 1)).join(" / ")} °C`
          + (P.low !== undefined ? " · " + T`vermogen ${fmt(P.low, 0)} / ${fmt(P.medium, 0)} / 100 %` : ""))}
      ${skipped ? this._sec("skipped", t("Overgeslagen periodes"), `<table class="form">${skipped}</table>`, "", false) : ""}`}
      ${admin ? `<button class="btn ${this._confirmWipe ? "primary" : ""} reset-learning">${this._confirmWipe ? t("Zeker weten? Klik nogmaals om te wissen") : t("Geleerde waarden wissen")}</button>` : ""}`;
  }

  _shcTab() {
    const x = this._shc;
    if (!x) return `<div class="soon">${t("Laden…")}</div>`;
    if (x.error) return `<div class="card">${T`Fout: ${esc(x.error)}`}</div>`;
    const BY = { user: "gebruiker", automation: "automatisering", integration: "integratie" };
    const who = (c) => (c.user ? esc(c.user) : esc(BY[c.by] ? t(BY[c.by]) : c.by)) + (c.service ? ` <span class="muted">(${esc(c.service)})</span>` : "");
    const when = (tm) => new Date(tm).toLocaleString(LOC, { weekday: "short", hour: "2-digit", minute: "2-digit" });
    const shc = x.links.find((l) => l.is_shc);
    const managing = x.links.filter((l) => l.manages);
    let status;
    if (managing.length) {
      const l = managing[0];
      status = T`<b>${esc(l.title)}</b> <span class="muted">(${esc(l.domain)})</span> stuurt ${this._link(x.climate, x.climate_name)}`
        + (l.rooms.length ? " " + T`in kamer <b>${esc(l.rooms.map((r) => r.title).join(", "))}</b>` : "") + ".";
    } else if (shc) {
      status = T`Smart Heating Control (<b>${esc(shc.title)}</b>) is geïnstalleerd, maar geen kamer noemt ${this._link(x.climate, x.climate_name)}.`
        + " " + t("Kies deze thermostaat in een kamer van SHC als SHC hem moet sturen.");
    } else {
      status = T`SHC niet gevonden. Er is geen Smart Heating Control geïnstalleerd en geen andere integratie noemt ${this._link(x.climate, x.climate_name)}.`;
    }
    const link = managing[0] || shc;
    const entities = link && link.entities.length ? `<div class="scroll"><table class="form">${link.entities.map((e) =>
      `<tr><td>${this._link(e.entity_id, e.name)}</td><td>${esc(e.state ?? "–")} ${esc(e.unit || "")}</td></tr>`).join("")}</table></div>` : "";
    const changes = x.changes.slice().reverse().slice(0, 50).map((c) => {
      const what = [];
      if (c.target_from !== c.target) what.push(T`doel ${fmt(c.target_from, 1)} → <b>${fmt(c.target, 1, " °C")}</b>`);
      if ((HVAC_NAMES[c.mode_from] || c.mode_from) !== (HVAC_NAMES[c.mode] || c.mode)) what.push(`${c.mode_from ? esc(hvacName(c.mode_from)) + " → " : ""}<b>${esc(hvacName(c.mode))}</b>`);
      return `<tr><td>${when(c.time)}</td><td>${what.join(", ") || "–"}</td><td>${who(c)}</td></tr>`;
    }).join("");
    const calls = x.calls.slice().reverse().slice(0, 30).map((c) => `<tr><td>${when(c.time)}</td>
      <td>${esc(c.service)}</td><td>${esc(Object.entries(c.data).map(([k, v]) => `${k} ${v}`).join(", "))}</td>
      <td>${who({ ...c, service: null })}</td><td>${c.warning ? `<span class="badge">${esc(warnText(c.warning))}</span>` : ""}</td></tr>`).join("");
    const shstory = this._story([
      status,
      t("Smart Heating Control bepaalt het doel en het schema. VCC bepaalt hoe de Eurom dat doel haalt en vasthoudt. VCC verandert nooit iets in SHC."),
      x.warnings.length ? T`Let op: SHC stuurde de afgelopen dag iets wat VCC niet verwacht (${esc(x.warnings.map(warnText).join(", "))}).` : t("Er zijn geen waarschuwingen: SHC en VCC werken goed samen."),
    ]);
    return `
      ${shstory}
      ${this._sec("link", t("Koppeling"), `<p>${status}</p>${entities}`, status.replace(/<[^>]*>/g, ""))}
      ${this._sec("now", t("Doel en waarschuwingen"), `<div class="grid">
        <div class="card layer-measure"><h3>${t("Doel van de thermostaat")}</h3><div class="big">${x.mode === "off" ? t("uit") : fmt(x.target, 1, " °C")}</div>
          <div class="sub">${this._link(x.climate, x.climate_name)}</div></div>
        <div class="card ${x.warnings.length ? "layer-effect" : "layer-execute"}"><h3>${t("Waarschuwingen (24 uur)")}</h3>
          <div class="big" style="font-size:20px">${x.warnings.length ? esc(x.warnings.map(warnText).join(", ")) : t("geen")}</div>
          <div class="sub">${t("VCC verwacht een doel, Uit of Automatisch en eventueel een handmatige stand. Een verzoek om Verwarmen telt als Automatisch.")}</div></div>
      </div>`, (x.mode === "off" ? t("uit") : fmt(x.target, 1, " °C")) + " · " + (x.warnings.length ? x.warnings.map(warnText).join(", ") : T`${0} waarschuwingen`))}
      ${this._sec("changes", t("Wijzigingen van doel en modus (7 dagen)"), `
        ${changes ? `<div class="scroll"><table class="form"><tr><th>${t("Tijd")}</th><th>${t("Wijziging")}</th><th>${t("Door")}</th></tr>${changes}</table></div>`
          : `<div class="muted">${t("Nog geen wijzigingen vastgelegd. VCC legt ze vast vanaf deze versie, ook over herstarts heen.")}</div>`}`, T`${x.changes.length} wijzigingen`)}
      ${this._simple ? "" : this._sec("calls", t("Opdrachten aan de thermostaat"), `
        ${calls ? `<div class="scroll"><table class="form"><tr><th>${t("Tijd")}</th><th>${t("Opdracht")}</th><th>${t("Waarden")}</th><th>${t("Door")}</th><th></th></tr>${calls}</table></div>`
          : `<div class="muted">${t("Nog geen opdrachten vastgelegd.")}</div>`}`, T`${x.calls.length} opdrachten`)}`;
  }

  // Zoom: a part of the chosen period, shared by both charts. null shows the whole period.
  _viewBounds(f0, f1) {
    const v = this._view;
    if (!v) return [f0, f1];
    const span = Math.min(v.t1 - v.t0, f1 - f0);
    let a = Math.max(f0, v.t0);
    if (a + span > f1) a = f1 - span;
    return [a, a + span];
  }

  _setView(t0, t1, f0, f1) {
    const MIN = 10 * 60 * 1000;
    if (t1 - t0 < MIN) { const c = (t0 + t1) / 2; t0 = c - MIN / 2; t1 = c + MIN / 2; }
    if (t1 - t0 >= (f1 - f0) * 0.98) this._view = null;
    else {
      if (t0 < f0) { t1 += f0 - t0; t0 = f0; }
      if (t1 > f1) { t0 -= t1 - f1; t1 = f1; }
      this._view = { t0, t1 };
    }
    this._pin = null;
    this._render();
  }

  _zoom(how, chart) {
    const spec = this._specs?.[chart];
    if (!spec) return;
    const { t0, t1, full0, full1 } = spec;
    const span = t1 - t0, mid = (t0 + t1) / 2;
    if (how === "all") { this._view = null; this._pin = null; this._render(); }
    else if (how === "in") this._setView(mid - span / 4, mid + span / 4, full0, full1);
    else if (how === "out") this._setView(mid - span, mid + span, full0, full1);
    else if (how === "left") this._setView(t0 - span / 2, t1 - span / 2, full0, full1);
    else if (how === "right") this._setView(t0 + span / 2, t1 + span / 2, full0, full1);
  }

  _zoomBar(spec) {
    const zoomed = spec.t0 > spec.full0 + 1000 || spec.t1 < spec.full1 - 1000;
    return `<div class="zoombar" data-chart="${spec.id}">
      <button class="chip" data-zoom="in" title="${t("Inzoomen")}">＋</button>
      <button class="chip" data-zoom="out" title="${t("Uitzoomen")}" ${zoomed ? "" : "disabled"}>－</button>
      <button class="chip" data-zoom="left" title="${t("Eerder")}" ${spec.t0 > spec.full0 + 1000 ? "" : "disabled"}>◀</button>
      <button class="chip" data-zoom="right" title="${t("Later")}" ${spec.t1 < spec.full1 - 1000 ? "" : "disabled"}>▶</button>
      ${zoomed ? `<button class="chip" data-zoom="all">${t("Hele periode")}</button>
        <span class="view muted">${T`In beeld: ${esc(periodLabel(spec.t0, spec.t1))}`}</span>` : `<span class="muted">${t("Sleep over de grafiek om in te zoomen")}</span>`}</div>`;
  }

  // The strip under a chart is a range slider: drag a handle to zoom, the window to move, click to jump.
  _wireNav(el) {
    const spec = this._specs?.[el.dataset.chart];
    const svg = el.querySelector("svg");
    if (!spec || !svg) return;
    const W = spec.cw || 800;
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
      let a = spec.t0, b = spec.t1;
      let mode;
      if (Math.abs(tt - a) <= near * 1.5 || ev.target.classList.contains("h0")) mode = "a";
      else if (Math.abs(tt - b) <= near * 1.5 || ev.target.classList.contains("h1")) mode = "b";
      else if (tt > a && tt < b && b - a < (full1 - full0) * 0.98) mode = "move";
      else { // jump: centre a window of the current size (or a quarter of the period) here
        const span = b - a >= (full1 - full0) * 0.98 ? (full1 - full0) / 4 : b - a;
        a = Math.max(full0, Math.min(full1 - span, tt - span / 2)); b = a + span; mode = "move";
      }
      drag = { mode, a, b, off: tt - a };
      svg.setPointerCapture(ev.pointerId);
      this._dragging = true;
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
      this._dragging = false;
      this._setView(a, b, full0, full1);
    };
    svg.addEventListener("pointerup", end);
    svg.addEventListener("pointercancel", () => { drag = null; this._dragging = false; this._render(); });
  }

  _wireChart(el) {
    const spec = this._specs?.[el.dataset.chart];
    if (!spec) return;
    const CW = spec.cw || 800;
    const tip = el.querySelector(".tip");
    const svgs = [...el.querySelectorAll("svg")];
    const show = (t, pinned) => {
      const span = spec.t1 - spec.t0;
      const frac = (t - spec.t0) / span;
      const px = CL + frac * (CW - CL - CR);
      svgs.forEach((svg) => { const c = svg.querySelector(".cursor"); c.setAttribute("x1", px); c.setAttribute("x2", px); });
      tip.innerHTML = this._tipHtml(spec, t, pinned);
      tip.hidden = false;
      tip.classList.toggle("pinned", !!pinned);
      const w = el.clientWidth;
      const left = (px / CW) * w;
      tip.style.left = `${Math.max(0, Math.min(w - 200, left + (left > w / 2 ? -212 : 12)))}px`;
      const open = tip.querySelector("button[data-open-record]");
      if (open) open.addEventListener("click", () => this._openRecord(open.dataset.openRecord));
      const close = tip.querySelector("button.close-tip");
      if (close) close.addEventListener("click", () => { this._pin = null; tip.hidden = true; });
    };
    const timeAt = (ev) => {
      const r = svgs[0].getBoundingClientRect();
      const vx = ((ev.clientX - r.left) / r.width) * CW;
      const frac = Math.min(1, Math.max(0, (vx - CL) / (CW - CL - CR)));
      return spec.t0 + frac * (spec.t1 - spec.t0);
    };
    // Drag sideways over the chart to zoom into that part.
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
        if (!dragged) { dragged = true; this._dragging = true; svg.setPointerCapture(sel.id); tip.hidden = true; }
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
        this._dragging = false;
        if (!dragged) return;
        box.hidden = true;
        const t = timeAt(ev);
        this._setView(Math.min(start, t), Math.max(start, t), spec.full0, spec.full1);
      });
      svg.addEventListener("pointercancel", () => { sel = null; dragged = false; this._dragging = false; box.hidden = true; });
      svg.addEventListener("mousemove", (ev) => { if (!this._pin && !sel) show(timeAt(ev), false); });
      svg.addEventListener("mouseleave", () => { if (!this._pin) tip.hidden = true; });
      svg.addEventListener("click", (ev) => {
        if (dragged) { dragged = false; return; }
        const t = timeAt(ev);
        this._pin = { chart: spec.id, t };
        show(t, true);
      });
    });
    if (this._pin && this._pin.chart === spec.id) show(this._pin.t, true);
  }

  _recordAt(t) {
    const recs = this._records || [];
    let best = null;
    for (const r of recs) { const rt = Date.parse(r.time); if (rt <= t) best = r; else break; }
    return best;
  }

  _tipHtml(spec, at, pinned) {
    const rows = [];
    spec.panels.forEach((panel) => panel.series.forEach((ser) => {
      if (this._hidden.has(ser.key)) return;
      const v = seriesAt(ser, at);
      if (v === null || v === undefined) return;
      rows.push(`<div class="r"><i style="background:${ser.color}"></i><span>${esc(t(ser.label))}</span><span>${fmt(v, ser.digits ?? 1, ser.unit ?? "")}</span></div>`);
    }));
    const heat = spec.heating ? spec.heating.filter((p) => p.t <= at).slice(-1)[0] : null;
    if (heat) rows.push(`<div class="r"><span>${t("Stand kachel")}</span><span>${stage(heat.on ? heat.fan : "off")}</span></div>`);
    const rec = at <= Date.now() ? this._recordAt(at) : null;
    let dec = "";
    if (rec) {
      const s = rec.state || {};
      const d = s.decision || {};
      dec = `<div class="dec"><div class="muted">${T`Beslissing van ${new Date(rec.time).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" })}`}</div>
        ${rec.note ? `<b>${esc(noteText(rec.note))}</b>` : `<b>${stage(d.stage ?? (s.pending || s.commanded))}</b> · ${esc(statusText(s.status || ""))}
        ${d.requested != null ? `<div>${T`Gevraagd ${fmt(d.requested, 0, "%")} (band ${fmt(d.band, 0, "%")}, lerend ${fmt(d.learned, 0, "%")})`}</div>` : ""}
        <div class="muted">${esc((s.reason || "").slice(0, 140))}</div>`}
        ${pinned ? `<div style="margin-top:6px;display:flex;gap:6px"><button class="btn" data-open-record="${esc(rec.time)}">${t("Rekenpad openen")}</button>
          <button class="btn close-tip">${t("Sluiten")}</button></div>` : `<div class="muted" style="margin-top:4px">${t("Klik om vast te zetten")}</div>`}</div>`;
    } else if (pinned) {
      dec = `<div class="dec"><button class="btn close-tip">${t("Sluiten")}</button></div>`;
    }
    return `<div class="t">${new Date(at).toLocaleString(LOC, { weekday: "short", hour: "2-digit", minute: "2-digit" })}</div>${rows.join("")}${dec}`;
  }

  _openRecord(time) {
    const rec = (this._records || []).find((r) => r.time === time);
    if (rec) this._filters.add(rec.kind);
    const rows = (this._records || []).filter((r) => this._filters.has(r.kind)).reverse();
    this._rowLimit = Math.max(this._rowLimit, rows.findIndex((r) => r.time === time) + 20);
    this._openRows.add(time);
    this._pin = null;
    this._scrollTo = time;
    this._selectTab("path");
  }

  _export() {
    const heater = this._heaters.find((h) => h.entry_id === this._entry) || {};
    const blob = new Blob([JSON.stringify({ heater, exported: new Date().toISOString(), state: this._state,
      records: this._records || [] }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `vcc-regelpad-${(heater.name || "kachel").replace(/\W+/g, "_")}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // Drawing width follows the screen, so text stays readable on a phone.
  _chartWidth() {
    const w = (this.clientWidth || 900) - 66;
    return Math.max(340, Math.min(1000, w));
  }

  _series() {
    const h = this._history;
    if (!h || h.error) return null;
    return chartSeries(h.data, h.heater);
  }

  _chart() {
    const h = this._history;
    if (!h) return `<div class="muted">${t("Historie laden…")}</div>`;
    if (h.error) return `<div class="muted">${T`Historie niet beschikbaar: ${esc(h.error)}`}</div>`;
    const ser = this._series();
    const [full0, full1] = this._rangeBounds();
    const [t0, t1] = this._viewBounds(full0, full1);
    const spec = {
      id: "overview", t0, t1, full0, full1, heating: ser.heating, cw: this._chartWidth(),
      panels: [
        { height: 210, unit: "°C", label: "Temperatuur", series: [
          { key: "room", label: "Kamer", color: "var(--vcc-room)", points: ser.room, width: 2.2, unit: " °C" },
          { key: "eurom", label: "Eurom-meting", color: "var(--vcc-eurom)", points: ser.eurom, step: true, width: 1.4, unit: " °C", digits: 0 },
          { key: "target", label: "Doel", color: "var(--vcc-target)", points: ser.target, step: true, dash: "6 4", width: 1.6, unit: " °C" },
        ] },
        { height: 58, min: 0, max: 1, label: "Stand", series: [], bands: stageBands(ser.heating, t1, 8, 22), bandLegend: STAGE_LEGEND },
      ],
    };
    (this._specs ||= {}).overview = spec;
    return this._zoomBar(spec) + renderTimeChart(spec, this._hidden, renderNav(spec, ser.room));
  }

  _expectedChart() {
    const h = this._history;
    const fc = this._forecasts;
    if (!fc || !h) return `<div class="muted">${t("Laden…")}</div>`;
    if (h.error) return `<div class="muted">${T`Historie niet beschikbaar: ${esc(h.error)}`}</div>`;
    const ser = this._series();
    let [full0, full1] = this._rangeBounds();
    if (!this._range.start) full1 += 3600 * 1000; // room for the forecast from now
    const [t0, t1] = this._viewBounds(full0, full1);
    const line = (r, key) => (r[key] || []).map(([m, v]) => ({ t: Date.parse(r.time) + m * 60000, v }));
    const shown = fc.filter((r) => Date.parse(r.time) + 3600e3 >= t0 && Date.parse(r.time) <= t1);
    const latest = this._range.start ? null : fc[fc.length - 1];
    const requested = (this._records || []).filter((r) => r.state?.decision?.requested != null)
      .map((r) => ({ t: Date.parse(r.time), v: Number(r.state.decision.requested) }));
    const delivered = ser.heating.map((p) => ({ t: p.t, v: p.on ? (STAGE_PCT[p.fan] ?? 0) : 0 }));
    const spec = {
      id: "expected", t0, t1, full0, full1, heating: ser.heating, cw: this._chartWidth(),
      panels: [
        { height: 210, unit: "°C", label: "Kamer en verwachting", ghosts: shown.filter((r) => r !== latest).map((r) => ({ points: line(r, "forecast") })),
          series: [
            { key: "room", label: "Kamer (echt)", color: "var(--vcc-room)", points: ser.room, width: 2.2, unit: " °C" },
            { key: "forecast", label: "Verwachting nu", color: "var(--vcc-forecast)", points: latest ? line(latest, "forecast") : [], width: 2, unit: " °C", future: true },
            { key: "without", label: "Zonder ingreep", color: "var(--vcc-without)", points: latest ? line(latest, "forecast_without") : [], dash: "2 4", width: 1.8, unit: " °C", future: true },
          ] },
        { height: 110, min: 0, max: 100, unit: "%", label: "Vermogen", series: [
          { key: "requested", label: "Gevraagd vermogen", color: "var(--vcc-requested)", points: requested, step: true, dash: "5 3", width: 1.6, unit: "%", digits: 0 },
          { key: "delivered", label: "Geleverde stand", color: "var(--vcc-delivered)", points: delivered, step: true, width: 2, unit: "%", digits: 0 },
        ] },
      ],
    };
    (this._specs ||= {}).expected = spec;
    const errs = forecastErrors(fc, ser.room, Date.now());
    const mae = errs.length ? errs.reduce((a, e) => a + Math.abs(e.error), 0) / errs.length : null;
    const bias = errs.length ? errs.reduce((a, e) => a + e.error, 0) / errs.length : null;
    const note = !fc.length
      ? `<p class="sub">${t("Nog geen verwachtingen. Zodra de lerende regelaar een kamertemperatuur en buitentemperatuur heeft, legt VCC per blok vast wat het verwacht. Die verwachtingen blijven 7 dagen staan.")}</p>`
      : `<p class="sub">${T`Voorspelfout na een uur: ${mae === null ? t("nog niet te bepalen (de eerste verwachting moet een uur oud zijn)") :
        (bias >= 0 ? T`gemiddeld ${fmt(mae, 2, " °C")} over ${errs.length} verwachtingen; de kamer was gemiddeld ${fmt(Math.abs(bias), 2, " °C")} warmer dan verwacht`
          : T`gemiddeld ${fmt(mae, 2, " °C")} over ${errs.length} verwachtingen; de kamer was gemiddeld ${fmt(Math.abs(bias), 2, " °C")} kouder dan verwacht`)}`}.</p>`;
    return this._zoomBar(spec) + renderTimeChart(spec, this._hidden, renderNav(spec, ser.room)) + note;
  }
}

const KINDS = [
  { id: "stage", label: "Stand" },
  { id: "safety", label: "Veiligheid" },
  { id: "shc", label: "SHC" },
  { id: "manual", label: "Handbediening" },
  { id: "learning", label: "Leren" },
  { id: "settings", label: "Instellingen" },
];

const WIZARD = [
  { short: "Stand kiezen", title: "Wanneer gaat de kachel harder?", keys: ["medium", "high", "hysteresis", "delay"],
    intro: "De bandregeling kiest de stand uit hoeveel graden het te koud is: een klein verschil geeft Low, groter Medium, veel te koud High." },
  { short: "Leren", title: "Hoeveel mag het geleerde meesturen?", keys: ["intervention", "kp", "ki"],
    intro: "VCC leert hoeveel warmte je kamer nodig heeft. Hier bepaal je hoeveel dat meetelt en hoe fel VCC bijstuurt als het te koud is." },
  { short: "Jouw kachel", title: "Hoe werkt deze kachel?", scope: "heater", keys: ["power_low", "power_medium", "lead_low", "lead_medium", "lead_high", "lag_minutes", "heater_limit"],
    intro: "Dit hoort bij deze kachel alleen. Vermogen: hoe hard hij stookt op Low en Medium, als deel van High. Voorsprong: hoeveel graden de meter in de Eurom warmer is dan de kamer. Met een kamersensor meet VCC de voorsprong zelf; dan zijn dit startwaarden." },
  { short: "Veiligheid", title: "Wanneer moet de kachel altijd uit?", keys: ["max_overshoot"],
    intro: "Een grens boven het doel waarboven de kachel altijd uit gaat. Dit komt bovenop de beveiliging van de kachel zelf, het vervangt die niet." },
  { short: "Zelf bedienen", title: "Als je zelf de stand kiest", keys: ["manual_expiry", "feedback_delay"],
    intro: "Wat er gebeurt als je de stand zelf kiest, op het scherm of op de Eurom, en hoe lang VCC wacht op de Eurom." },
];

// Settings that describe the heater itself; everything else is shared by all heaters.
const HEATER_KEYS = ["power_low", "power_medium", "lead_low", "lead_medium", "lead_high", "lag_minutes", "heater_limit"];

const SETTING_GROUPS = [
  { label: "Lerende regeling", keys: ["intervention", "kp", "ki"] },
  { label: "Kachelmodel", keys: ["power_low", "power_medium", "lead_low", "lead_medium", "lead_high", "lag_minutes", "heater_limit"] },
  { label: "Bandregeling", keys: ["medium", "high", "hysteresis", "delay"] },
  { label: "Veiligheid", keys: ["max_overshoot"] },
  { label: "Bediening en terugmelding", keys: ["manual_expiry", "feedback_delay"] },
];
const SPEC_NAMES = {
  power_low: "Vermogen Low", power_medium: "Vermogen Medium",
  intervention: "Ingrijpfactor", kp: "Bijstuurkracht", ki: "Trage correctie", lead_low: "Kachelvoorsprong Low",
  lead_medium: "Kachelvoorsprong Medium", lead_high: "Kachelvoorsprong High", lag_minutes: "Naijltijd",
  medium: "Drempel Medium", high: "Drempel High", hysteresis: "Opnieuw aan vanaf", delay: "Stabiliteitsvertraging",
  max_overshoot: "Maximale overshoot", heater_limit: "Harde grens Eurom-meting", manual_expiry: "Handmatige stand en handbediening duren",
  feedback_delay: "Wachttijd terugmelding",
};

// Dutch explanations of the settings (the integration sends English ones).
const SPEC_DESC_NL = {
  medium: "Tekort waarbij Medium in aanmerking komt. Hysterese en stabiliteitsvertraging gelden ook.",
  high: "Tekort waarbij High in aanmerking komt. Moet groter zijn dan de drempel voor Medium.",
  hysteresis: "Dode zone om snel heen en weer schakelen rond een drempel te voorkomen.",
  delay: "Zo lang moet een nieuwe vraag gelijk blijven voor een gewone standwissel. Uit gaat meteen.",
  max_overshoot: "Extra uitschakelgrens boven het doel, in software. Geen vervanging van de beveiliging van de kachel.",
  feedback_delay: "Wachttijd om wijzigingen aan de Eurom te bundelen en de terugmelding te controleren. Vertraagt een veiligheids-uit niet.",
  intervention: "Hoeveel het lerend advies meetelt, 0 tot 100 %. Bij 0 % kijkt VCC alleen mee en leert; de bandregeling schakelt.",
  heater_limit: "Harde grens op de eigen meting van de Eurom (die loopt voor op de kamer). Op of boven deze waarde gaat de kachel uit, in elke regeling behalve 1-op-1 doorgeven.",
  kp: "Lerende regeling: extra procent vermogen per °C dat de kamer onder het doel zit.",
  ki: "Lerende regeling: hoe snel de trage correctie opbouwt, in procent per °C per uur (begrensd op ±20 %).",
  lead_low: "Hoeveel de eigen meting van de Eurom voorloopt op de kamer na een tijdje op Low. Startwaarde: met een kamersensor leert VCC dit zelf.",
  lead_medium: "Hoeveel de eigen meting van de Eurom voorloopt op de kamer na een tijdje op Medium. Startwaarde: met een kamersensor leert VCC dit zelf.",
  lead_high: "Hoeveel de eigen meting van de Eurom voorloopt op de kamer na een tijdje op High. Startwaarde: met een kamersensor leert VCC dit zelf.",
  power_low: "Vermogen van Low als procent van High (Alutherm 2000: 800 van 2000 W = 40 %). Gebruikt door de lerende regeling en de blokplanner. Een andere waarde verandert wat het geleerde verliesgetal betekent: wis de leerdata na een grote wijziging.",
  power_medium: "Vermogen van Medium als procent van High (Alutherm 2000: 1200 van 2000 W = 60 %). Moet boven Low liggen.",
  lag_minutes: "Hoe snel de voorsprong opbouwt of wegzakt na een standwissel (tijdconstante).",
  manual_expiry: "Zo lang duren een handmatige stand en handbediening op de Eurom voordat VCC weer regelt (standaard 120 minuten, net als een handmatige wijziging in Smart Heating Control). 0 houdt een handmatige stand vast tot je hem wijzigt; handbediening duurt dan 120 minuten.",
};

// Rough split of a requested percent over two adjacent stages in 30 minutes.
function blockStages(u) {
  const steps = [["off", 0], ["low", 40], ["medium", 60], ["high", 100]];
  if (u <= 0) return t("uit");
  for (let i = 1; i < steps.length; i++) {
    const [lo, plo] = steps[i - 1], [hi, phi] = steps[i];
    if (u <= phi) {
      const share = (u - plo) / (phi - plo);
      const minHi = Math.round(share * 30);
      if (minHi <= 0) return `${STAGE_NAMES[lo]} 30 min`;
      if (minHi >= 30) return `${STAGE_NAMES[hi]} 30 min`;
      return `${STAGE_NAMES[hi]} ${minHi} min, ${STAGE_NAMES[lo]} ${30 - minHi} min`;
    }
  }
  return "High 30 min";
}

// Options for a native select: friendly names, sorted, current value kept even if it no longer exists.
function pickList(ids, states, current) {
  const list = [...new Set([...(current && !ids.includes(current) ? [current] : []), ...ids])];
  const name = (id) => states[id]?.attributes?.friendly_name || id;
  return list.sort((a, b) => name(a).localeCompare(name(b), LOC))
    .map((id) => `<option value="${esc(id)}" ${id === current ? "selected" : ""}>${esc(name(id))}${states[id] ? "" : ` (${t("niet gevonden")})`}</option>`).join("");
}

function toggle(set, key) { if (set.has(key)) set.delete(key); else set.add(key); }

const SOURCE_NAMES = { group: "sensorgroep", sensor_group: "sensorgroep", estimate: "schatting", heater_minus_lead: "Eurom-meting min voorsprong", eurom: "Eurom-meting", heater_reading: "Eurom-meting", none: "geen" };
// Texts that come from the integration itself (Regelpad notes, SHC warnings) are Dutch.
function noteText(n) {
  if (LANG === "nl" || !n) return n;
  if (EN[n]) return EN[n];
  return String(n).replace(/^Werkwijze: /, "Operating mode: ").replace(/^Gewijzigd: /, "Changed: ")
    .replace(/ \(kachel herlaadt\)$/, " (heater reloads)").replace(/kamersensoren/g, "room sensors")
    .replace(/buitensensor/g, "outdoor sensor").replace(/weerbron/g, "weather source").replace(/buitentemperatuur/g, "outdoor temperature");
}
// Status texts from the integration are English; show them in Dutch on a Dutch page.
const STATUS_NL = [
  [/^Starting$/, "Starten"], [/^Synchronizing$/, "Synchroniseren"],
  [/^Waiting for physical heater; OFF required$/, "Wacht op de kachel; moet uit"],
  [/^Waiting for physical heater$/, "Wacht op de kachel"], [/^Waiting for Home Assistant startup$/, "Wacht tot Home Assistant gestart is"],
  [/^Waiting for temperature$/, "Wacht op een temperatuur"], [/^1:1 passthrough$/, "1-op-1 doorgeven"],
  [/^Hand control on the Eurom until (.+)$/, "Handbediening op de Eurom tot $1"],
  [/^Holding (\w+)$/, (m, x) => `Houdt ${stage(x)} vast`], [/^Waiting for (\w+)$/, (m, x) => `Wacht op ${stage(x)}`],
  [/^Command failed$/, "Opdracht mislukt"], [/^Off confirmed$/, "Uit bevestigd"],
  [/^OFF requested; awaiting physical confirmation$/, "Uit gevraagd; wacht op bevestiging"], [/^Eco passthrough$/, "Eco van de Eurom"],
  [/^Heating requested: (\w+)$/, (m, x) => `Verwarmen gevraagd: ${stage(x)}`],
  [/^Learning control: (\w+)$/, (m, x) => `Lerende regeling: ${stage(x)}`], [/^Heating$/, "Verwarmt"], [/^Idle$/, "Rust"],
];
function statusText(st) {
  if (LANG !== "nl" || !st) return st;
  for (const [re, nl] of STATUS_NL) if (re.test(st)) return st.replace(re, nl);
  return st;
}
function warnText(w) {
  return LANG === "nl" ? w : String(w).replace(/^stuurt /, "sends ");
}
const num = (v) => (v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
const val = (v, d, u) => `<b>${fmt(v, d, u)}</b>`;

// The calculation path of one moment, from the raw reading to the stage.
// Works with the band control alone; learning blocks are shown as skipped
// until the controller publishes its decision data.
function calcPath(s) {
  const d = s.decision || {};
  const m = s.measurement || {};
  const v = s.values || {};
  const band = s.band || {};
  const reading = num(d.eurom_reading ?? s.eurom_reading);
  const lead = num(d.lead ?? m.lead);
  const room = num(d.room ?? m.room_temperature);
  const roomSource = d.room_source ?? m.room_source;
  const group = m.group_result && m.group_result.value != null ? m.group_result : null;
  const usedRoom = room ?? reading;
  const target = num(d.target ?? s.target);
  const shortfall = num(d.shortfall) ?? (target !== null && usedRoom !== null ? target - usedRoom : null);
  const bandPct = num(d.band ?? band.percent);
  const learned = num(d.learned);
  const hasLearning = learned !== null;
  const I = num(d.intervention ?? v.intervention) ?? 0;
  const requested = num(d.requested) ?? (hasLearning ? (1 - I / 100) * (bandPct ?? 0) + (I / 100) * learned : bandPct);
  const outdoor = num(d.outdoor ?? m.outdoor_temperature);
  const manual = s.manual_power && s.manual_power !== "auto";
  const off = s.mode === "off";

  const measure = [
    { key: "reading", name: t("Eurom-meting"), path: "eurom_reading", value: fmt(reading, 0, " °C"),
      formula: T`Eurom-meting = ${val(reading, 0, " °C")}`, source: T`Gemeten door ${esc(s.source)} (hele graden)`,
      info: t("De temperatuur die de Eurom zelf meldt. Die sensor zit bij de kachel en leest hoger dan de kamer zolang de kachel aan staat.") },
    { key: "group", name: t("Sensorgroep"), bypassed: !group, value: group ? fmt(room, 1, " °C") : t("uit"),
      formula: group ? T`Gewogen gemiddelde van ${esc((group.used || []).length)} sensoren` : t("Sensorgroep uit, kamer = Eurom-meting − kachelvoorsprong"),
      source: group && (group.skipped || []).length ? T`Niet meegeteld: ${esc(group.skipped.map((x) => (Array.isArray(x) ? T`${x[0]} (${x[1]})` : x)).join(", "))}` : "",
      info: t("Optionele groep kamersensoren met per sensor een correctie en gewicht. Een sensor die meer dan 2 °C van de rest afwijkt telt tijdelijk niet mee.") },
    { key: "lead", name: t("Kachelvoorsprong"), symbol: "b, v", bypassed: lead === null, path: "decision.lead",
      value: lead === null ? t("nog niet geleerd") : fmt(lead, 2, " °C"),
      formula: lead === null ? t("Nog geen geleerde voorsprong, gebruikt: 0 °C") : T`Kachelvoorsprong = ${val(lead, 2, " °C")}`,
      source: lead === null ? "" : t("Geleerd uit uitschakelmomenten"),
      info: t("Hoeveel de Eurom-meting boven de kamer ligt. Bouwt op als de kachel aan staat en zakt in ongeveer 20 tot 30 minuten weg na uitzetten.") },
    { key: "room", name: t("Kamertemperatuur"), symbol: "T_kamer", result: true, path: "decision.room",
      value: fmt(usedRoom, 1, " °C"),
      formula: room === null
        ? T`Kamertemperatuur = Eurom-meting ${val(reading, 0, " °C")} (nog geen schatting)`
        : group ? T`Kamertemperatuur = sensorgroep ${val(room, 2, " °C")}`
        : T`Kamertemperatuur = Eurom-meting ${val(reading, 0, " °C")} − voorsprong ${val(lead, 2, " °C")} = ${val(room, 2, " °C")}`,
      source: T`Bron: ${esc(SOURCE_NAMES[roomSource] ? t(SOURCE_NAMES[roomSource]) : roomSource || t("Eurom-meting"))}`,
      info: t("De temperatuur waarop VCC regelt.") },
    { key: "outdoor", name: t("Buitentemperatuur"), bypassed: outdoor === null, value: outdoor === null ? t("geen bron") : fmt(outdoor, 1, " °C"),
      formula: outdoor === null ? t("Geen buitenbron: één basisvermogen voor alle weer") : T`Buiten = ${val(outdoor, 1, " °C")}`,
      info: t("Kiest welk geleerd basisvermogen geldt (per band van 2 °C).") },
    { key: "shortfall", name: t("Tekort"), symbol: "doel − kamer", result: true, path: "delta",
      value: off ? t("thermostaat uit") : fmt(shortfall, 2, " °C"),
      formula: T`Tekort = doel ${val(target, 1, " °C")} − kamer ${val(usedRoom, 2, " °C")} = ${val(shortfall, 2, " °C")}`,
      source: t("Doel ingesteld via de thermostaat (SHC)"),
      info: t("Hoeveel graden de kamer onder het doel zit. Negatief is te warm.") },
  ];

  const decide = [
    { key: "band", name: t("Bandadvies"), symbol: "u_band", result: true, path: "band",
      value: T`${fmt(bandPct, 0, "%")} · ${stage(d.band_stage ?? band.stage)}`,
      formula: T`Tekort ${val(shortfall, 2, " °C")} tegen drempels: Medium vanaf ${val(num(v.medium) + num(v.hysteresis), 2, " °C")}, `
        + T`High vanaf ${val(num(v.high) + num(v.hysteresis), 2, " °C")}, opnieuw aan vanaf ${val(v.hysteresis, 2, " °C")}`
        + T` → ${stage(d.band_stage ?? band.stage)} = ${val(bandPct, 0, "%")}`,
      source: esc(d.band_reason || band.explanation || ""),
      info: t("Wat de huidige bandregeling zou kiezen, omgerekend naar procent van High (Low 40%, Medium 60%, High 100%).") },
    { key: "base", name: t("Basisvermogen"), symbol: "u_vast", bypassed: !hasLearning, path: "decision.base",
      value: hasLearning ? fmt(d.base, 0, "%") : t("nog niet actief"),
      formula: hasLearning ? T`Basisvermogen = ${val(d.base, 1, "%")}` : "",
      source: esc(d.base_source || ""),
      info: t("Geleerd vermogen dat het doel vasthoudt bij deze buitentemperatuur.") },
    { key: "correction", name: t("Bijsturing"), symbol: "Kp × tekort", bypassed: !hasLearning, path: "decision.correction",
      value: hasLearning ? fmt(d.correction, 1, "%") : t("nog niet actief"),
      formula: hasLearning ? T`Bijsturing = ${val(d.correction, 1, "%")} voor tekort ${val(shortfall, 2, " °C")}` : "",
      info: t("Extra vermogen voor het huidige tekort.") },
    { key: "slow", name: t("Trage correctie"), symbol: "integrator", bypassed: !hasLearning, path: "decision.slow",
      value: hasLearning ? fmt(d.slow, 1, "%") : t("nog niet actief"),
      formula: hasLearning ? T`Trage correctie = ${val(d.slow, 1, "%")}` : "",
      info: t("Werkt kleine blijvende fouten langzaam weg en loopt terug naar het basisvermogen.") },
    { key: "learned", name: t("Lerend advies"), symbol: "u_lerend", result: true, bypassed: !hasLearning, path: "decision.learned",
      value: hasLearning ? fmt(learned, 0, "%") : t("nog niet actief"),
      formula: hasLearning
        ? T`Lerend advies = basisvermogen ${val(d.base, 1, "%")} + bijsturing ${val(d.correction, 1, "%")} + trage correctie ${val(d.slow, 1, "%")} = ${val(learned, 1, "%")}`
        : t("Lerende regelaar nog niet actief, gebruikt: bandadvies"),
      source: hasLearning ? T`Verschil met band: ${fmt(d.learned_minus_band, 1, "%")}` : "",
      info: t("Wat de lerende regelaar zou vragen, zonder afronding.") },
  ];

  const mix = [
    { key: "intervention", name: t("Ingrijpfactor"), symbol: "I", bypassed: !hasLearning, value: fmt(I, 0, "%"),
      formula: T`Ingrijpfactor = ${val(I, 0, "%")}`, source: t("Ingesteld"),
      info: t("Hoeveel het lerend advies meetelt. 0% is alleen de bandregeling, 100% alleen de lerende regeling.") },
    { key: "requested", name: t("Gevraagd vermogen"), symbol: "u", result: true, path: "decision.requested",
      value: fmt(requested, 0, "%"),
      formula: hasLearning
        ? T`Gevraagd = (1 − ${fmt(I, 0, "%")}) × bandadvies ${val(bandPct, 0, "%")} + ${fmt(I, 0, "%")} × lerend advies ${val(learned, 1, "%")} = ${val(requested, 1, "%")}`
        : T`Gevraagd = bandadvies ${val(bandPct, 0, "%")}`,
      source: esc(d.mix_reason || ""),
      info: t("De mix van bandadvies en lerend advies. Kiezen de banden uit, dan blijft de kachel uit.") },
  ];

  const execute = [
    { key: "manual", name: t("Handmatige stand"), bypassed: !manual, value: manual ? stage(s.manual_power) : t("automatisch"),
      formula: manual ? T`Handmatige stand ${stage(s.manual_power)} gaat voor` : t("Geen handmatige stand"),
      info: t("Een stand die je zelf kiest gaat voor op de regeling, tot hij verloopt.") },
    { key: "plan", name: t("Blokplan"), bypassed: !d.plan, value: d.plan ? esc(d.plan) : t("direct"),
      formula: d.plan ? T`Plan: ${esc(d.plan)}; rest naar volgend blok ${fmt(d.rest_seconds, 0, " s")}` : t("Geen blokken: stand direct uit het bandadvies"),
      info: t("Zet het gevraagde vermogen om in rustige blokken van twee naburige standen.") },
    { key: "stage", name: t("Gekozen stand"), result: true, path: "commanded",
      value: stage(d.stage ?? (s.pending || s.commanded)),
      formula: T`Verstuurd: ${stage(s.pending || s.commanded)}${s.pending ? T`, wacht ${s.remaining} s op bevestiging` : ""}`,
      source: T`Regeling: ${esc(d.applied === "learning" ? t("lerend") : t("band"))} · ${esc(modeName(s.operating_mode))}`,
      info: t("De stand die naar de Eurom gaat.") },
  ];

  const effect = [
    { key: "actual", name: t("Bevestiging Eurom"), result: true, path: "actual_power", value: stage(s.actual_power),
      formula: T`Eurom meldt ${stage(s.actual_power)}`, source: esc(s.feedback?.status ? T`Terugmelding: ${s.feedback.status}` : ""),
      info: t("Wat de Eurom zelf terugmeldt. Wijkt die af van de gekozen stand, dan probeert VCC het opnieuw of neemt een handbediening over.") },
  ];

  return [
    { id: "measure", label: "Meten", blocks: measure },
    { id: "decide", label: "Beslissen", blocks: decide },
    { id: "mix", label: "Mengen", blocks: mix },
    { id: "execute", label: "Uitvoeren", blocks: execute },
    { id: "effect", label: "Effect", blocks: effect },
  ];
}

// History rows -> line series. Exported shape is kept simple for testing.
function chartSeries(data, heater) {
  const pts = (id, pick) => (data[id] || [])
    .map((r) => ({ t: (r.lu ?? r.lc) * 1000 || Date.parse(r.last_updated || r.last_changed), v: pick(r) }))
    .filter((p) => p.v !== null && p.v !== undefined && !Number.isNaN(Number(p.v)))
    .map((p) => ({ t: p.t, v: Number(p.v) }));
  const attr = (r) => r.a || r.attributes || {};
  const eurom = pts(heater.source, (r) => attr(r).current_temperature);
  const target = heater.climate
    ? pts(heater.climate, (r) => ((r.s ?? r.state) === "off" ? null : attr(r).temperature))
    : [];
  const heating = (data[heater.source] || []).map((r) => ({
    t: (r.lu ?? r.lc) * 1000 || Date.parse(r.last_updated || r.last_changed),
    on: (r.s ?? r.state) !== "off" && attr(r).fan_mode && attr(r).fan_mode !== "off",
    fan: attr(r).fan_mode,
  }));
  const room = heater.climate ? pts(heater.climate, (r) => attr(r).current_temperature) : [];
  return { eurom, target, heating, room };
}

const STAGE_PCT = { off: 0, low: 40, medium: 60, high: 100 };
const STAGE_FILL = { low: "var(--vcc-low)", medium: "var(--vcc-medium)", high: "var(--vcc-high)" };
const CL = 44, CR = 10;

function timeLabel(t, span) {
  const d = new Date(t);
  if (span > 36 * 3600 * 1000) return d.toLocaleDateString(LOC, { weekday: "short", day: "numeric" }) + " " + d.toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" });
}

function niceStep(span) {
  const steps = [15, 30, 60, 120, 180, 360, 720, 1440].map((m) => m * 60000);
  return steps.find((st) => span / st <= 7) || steps[steps.length - 1];
}

// Value at time t: last point at or before t (step) or interpolated (line).
function seriesAt(ser, t) {
  const pts = ser.points;
  if (!pts.length || t < pts[0].t) return null;
  let i = 0;
  while (i + 1 < pts.length && pts[i + 1].t <= t) i++;
  if (ser.step || i + 1 >= pts.length) return ser.future && i + 1 >= pts.length && t > pts[i].t + 6e5 ? null : pts[i].v;
  const a = pts[i], b = pts[i + 1];
  return a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t);
}

// A chart with one or more panels sharing a time axis.
// spec: { id, t0, t1, panels: [{ height, unit, min, max, series: [...], bands: [...], ghosts: [...] }] }
function renderTimeChart(spec, hidden, below = "") {
  const { t0, t1 } = spec;
  const CW = spec.cw || 800;
  const span = t1 - t0;
  const x = (t) => CL + ((Math.min(t1, Math.max(t0, t)) - t0) / span) * (CW - CL - CR);
  const now = Date.now();
  let svgs = "";
  spec.panels.forEach((panel, pi) => {
    const H = panel.height, T = 8, B = pi === spec.panels.length - 1 ? 24 : 6;
    const visible = panel.series.filter((ser) => !hidden.has(ser.key));
    let lo = panel.min, hi = panel.max;
    if (lo === undefined || hi === undefined) {
      const vals = [...visible, ...(hidden.has("ghosts") ? [] : (panel.ghosts || []))]
        .flatMap((ser) => ser.points.filter((p) => p.t >= t0 - 3600e3 && p.t <= t1).map((p) => p.v));
      if (!vals.length) vals.push(15, 20);
      lo = Math.floor(Math.min(...vals) - 0.5); hi = Math.ceil(Math.max(...vals) + 0.5);
      if (hi - lo < 3) hi = lo + 3;
    }
    const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    const path = (ser) => {
      const pts = ser.points.filter((p, i, a) => p.t <= t1 && (p.t >= t0 || (a[i + 1] && a[i + 1].t >= t0)));
      if (!pts.length) return "";
      let d = `M${x(pts[0].t).toFixed(1)},${y(pts[0].v).toFixed(1)}`;
      for (let i = 1; i < pts.length; i++) {
        d += ser.step ? `H${x(pts[i].t).toFixed(1)}V${y(pts[i].v).toFixed(1)}` : `L${x(pts[i].t).toFixed(1)},${y(pts[i].v).toFixed(1)}`;
      }
      if (ser.step && !ser.future) d += `H${x(Math.min(t1, now)).toFixed(1)}`;
      return d;
    };
    let g = "";
    const ystep = Math.max(panel.unit === "%" ? 50 : 1, Math.round((hi - lo) / 4));
    for (let v = lo; panel.series.length && v <= hi; v += ystep) {
      g += `<line x1="${CL}" x2="${CW - CR}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" stroke-opacity="0.08"/>
        <text x="${CL - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity="0.55">${v}${panel.unit === "%" ? "%" : ""}</text>`;
    }
    if (panel.unit && panel.unit !== "%") g += `<text x="4" y="${T + 10}" font-size="11" fill="currentColor" fill-opacity="0.55">${panel.unit}</text>`;
    if (B > 10) {
      const st = niceStep(span);
      for (let t = Math.ceil(t0 / st) * st; t <= t1; t += st) {
        g += `<line x1="${x(t)}" x2="${x(t)}" y1="${T}" y2="${H - B}" stroke="currentColor" stroke-opacity="0.05"/>
          <text x="${x(t)}" y="${H - 7}" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity="0.55">${esc(timeLabel(t, span))}</text>`;
      }
    }
    const bands = (panel.bands || []).filter((b) => b.t1 > t0 && b.t0 < t1).map((b) => {
      const w = Math.max(0.5, x(b.t1) - x(b.t0));
      return `<rect x="${x(b.t0).toFixed(1)}" y="${b.y ?? T}" width="${w.toFixed(1)}" height="${b.h ?? H - T - B}" fill="${b.color}" rx="${b.rx ?? 0}"/>
        ${b.label && w > 34 ? `<text x="${(x(b.t0) + w / 2).toFixed(1)}" y="${(b.y ?? T) + (b.h ?? 0) / 2 + 4}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity="0.75">${esc(b.label)}</text>` : ""}`;
    }).join("");
    const ghosts = hidden.has("ghosts") ? "" : (panel.ghosts || []).map((ser) =>
      `<path d="${path(ser)}" fill="none" stroke="currentColor" stroke-opacity="0.28" stroke-width="1" stroke-dasharray="3 3"/>`).join("");
    const lines = visible.map((ser) => `<path d="${path(ser)}" fill="none" stroke="${ser.color}" stroke-width="${ser.width || 2}"
      ${ser.dash ? `stroke-dasharray="${ser.dash}"` : ""} stroke-linejoin="round" stroke-linecap="round"/>`).join("");
    const nowLine = now > t0 && now < t1 ? `<line x1="${x(now)}" x2="${x(now)}" y1="${T}" y2="${H - B}" stroke="currentColor" stroke-opacity="0.35" stroke-dasharray="2 2"/>` : "";
    svgs += `<svg viewBox="0 0 ${CW} ${H}" data-panel="${pi}" aria-label="${esc(t(panel.label || ""))}">${bands}${g}${ghosts}${lines}${nowLine}
      <line class="cursor" x1="-10" x2="-10" y1="${T}" y2="${H - B}" stroke="currentColor" stroke-opacity="0.5"/></svg>`;
  });
  const legend = [];
  spec.panels.forEach((panel) => {
    panel.series.forEach((ser) => legend.push(`<button data-series="${ser.key}" aria-pressed="${!hidden.has(ser.key)}">
      <i style="background:${ser.color}"></i>${esc(t(ser.label))}</button>`));
    if (panel.ghosts && panel.ghosts.length) legend.push(`<button data-series="ghosts" aria-pressed="${!hidden.has("ghosts")}">
      <i style="background:currentColor;opacity:.35"></i>${t("Eerdere verwachtingen")}</button>`);
    (panel.bandLegend || []).forEach((b) => legend.push(`<span><i style="background:${b.color};height:10px"></i>${esc(t(b.label))}</span>`));
  });
  return `<div class="tchart" data-chart="${spec.id}">${svgs}<div class="sel" hidden></div><div class="tip" hidden></div></div>${below}
    <div class="legend">${legend.join("")}</div>`;
}

// Overview strip under a zoomed chart: the whole period, the room line, and the part in view.
function renderNav(spec, room) {
  const { full0, full1, t0, t1 } = spec;
  const W = spec.cw || 800, H = 34;
  const x = (t) => ((Math.min(full1, Math.max(full0, t)) - full0) / (full1 - full0)) * W;
  const pts = room.filter((p) => p.t >= full0 && p.t <= full1);
  let line = "";
  if (pts.length) {
    const lo = Math.min(...pts.map((p) => p.v)), hi = Math.max(...pts.map((p) => p.v)) + 0.01;
    const y = (v) => 4 + (1 - (v - lo) / (hi - lo)) * (H - 8);
    line = `<path d="${pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("")}" fill="none" stroke="var(--vcc-room)" stroke-width="1" stroke-opacity=".7"/>`;
  }
  const a = x(t0), b = x(t1);
  return `<div class="nav" data-chart="${spec.id}" title="${t("Sleep de grepen om in te zoomen, of het venster om te verschuiven")}"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <rect x="0" y="0" width="${W}" height="${H}" fill="currentColor" fill-opacity=".04" rx="4"/>${line}
    <rect class="shade0" x="0" y="0" width="${a.toFixed(1)}" height="${H}" fill="currentColor" fill-opacity=".14"/>
    <rect class="shade1" x="${b.toFixed(1)}" y="0" width="${(W - b).toFixed(1)}" height="${H}" fill="currentColor" fill-opacity=".14"/>
    <rect class="win" x="${a.toFixed(1)}" y="1" width="${Math.max(3, b - a).toFixed(1)}" height="${H - 2}" fill="var(--primary-color, #03a9f4)" fill-opacity=".10"
      stroke="var(--primary-color, #03a9f4)" stroke-width="1.5" rx="3"/>
    <rect class="h0" x="${Math.max(0, Math.min(W - 10, a - 5)).toFixed(1)}" y="6" width="10" height="${H - 12}" rx="3" fill="var(--primary-color, #03a9f4)"/>
    <rect class="h1" x="${Math.max(0, Math.min(W - 10, b - 5)).toFixed(1)}" y="6" width="10" height="${H - 12}" rx="3" fill="var(--primary-color, #03a9f4)"/></svg>
    <div class="navlbl"><span>${esc(timeLabel(full0, full1 - full0))}</span><span>${t("Sleep de grepen om in te zoomen")}</span><span>${esc(timeLabel(full1, full1 - full0))}</span></div></div>`;
}

function periodLabel(t0, t1) {
  const d = (t) => new Date(t).toLocaleString(LOC, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return `${d(t0)} – ${d(t1)}`;
}

function stageBands(heating, t1, y, h) {
  // Merge consecutive history rows with the same stage into one block.
  const blocks = [];
  heating.forEach((p, i) => {
    const st = p.on && STAGE_FILL[p.fan] ? p.fan : null;
    const end = i + 1 < heating.length ? heating[i + 1].t : t1;
    const last = blocks[blocks.length - 1];
    if (last && last.stage === st) last.t1 = end;
    else blocks.push({ stage: st, t0: p.t, t1: end });
  });
  return blocks.filter((b) => b.stage)
    .map((b) => ({ t0: b.t0, t1: b.t1, color: STAGE_FILL[b.stage], label: STAGE_NAMES[b.stage], y, h, rx: 3 }));
}

const STAGE_LEGEND = ["low", "medium", "high"].map((k) => ({ color: STAGE_FILL[k], label: STAGE_NAMES[k] }));

// Value of a step series at time t (last point at or before t).
function valueAt(pts, t) {
  let v = null;
  for (const p of pts) { if (p.t <= t) v = p.v; else break; }
  return v;
}

// Forecast error after an hour: actual room minus what was expected.
function forecastErrors(records, room, now) {
  const out = [];
  for (const r of records) {
    const t0 = Date.parse(r.time);
    const last = (r.forecast || []).slice(-1)[0];
    if (!last) continue;
    const t = t0 + last[0] * 60000;
    if (t > now) continue;
    const actual = valueAt(room, t);
    if (actual !== null) out.push({ t: t0, error: actual - last[1] });
  }
  return out;
}

customElements.define("vcc-panel", VccPanel);

// English for every Dutch text on the page. Keys are the Dutch source text; {} marks a value.
const EN = {
  // tabs, names, constant tables
  "Overzicht": "Overview", "Regelpad": "Control path", "Leren": "Learning", "Sensoren": "Sensors", "Instellingen": "Settings",
  "SHC-koppeling": "SHC link", "Uit": "Off", "Automatisch": "Automatic", "Onbekend": "Unknown", "uit": "off", "automatisch": "automatic",
  "Lerende regeling": "Learning control", "Bandregeling": "Band control", "Eco van de Eurom": "Eurom Eco", "1-op-1 doorgeven": "1:1 passthrough",
  "Stand": "Stage", "Veiligheid": "Safety", "SHC": "SHC", "Handbediening": "Hand control", "Kachelmodel": "Heater model",
  "Bediening en terugmelding": "Operation and feedback", "Overig": "Other",
  "Meten": "Measure", "Beslissen": "Decide", "Mengen": "Mix", "Uitvoeren": "Execute", "Effect": "Effect",
  "Temperatuur": "Temperature", "Kamer": "Room", "Doel": "Target", "Kamer en verwachting": "Room and forecast",
  "Kamer (echt)": "Room (actual)", "Verwachting nu": "Forecast now", "Zonder ingreep": "Without intervention", "Vermogen": "Power",
  "Gevraagd vermogen": "Requested power", "Geleverde stand": "Delivered stage", "Eurom-meting": "Eurom reading",
  "Ingrijpfactor": "Intervention factor", "Bijstuurkracht": "Correction strength", "Trage correctie": "Slow correction",
  "Kachelvoorsprong Low": "Heater lead Low", "Kachelvoorsprong Medium": "Heater lead Medium", "Kachelvoorsprong High": "Heater lead High",
  "Naijltijd": "Lead lag", "Drempel Medium": "Medium threshold", "Drempel High": "High threshold", "Opnieuw aan vanaf": "Switch on again from",
  "Stabiliteitsvertraging": "Stability delay", "Maximale overshoot": "Maximum overshoot", "Harde grens Eurom-meting": "Hard limit on Eurom reading",
  "Handmatige stand en handbediening duren": "Manual power and hand control duration", "Wachttijd terugmelding": "Feedback delay",
  "sensorgroep": "sensor group", "schatting": "estimate", "Eurom-meting min voorsprong": "Eurom reading minus lead", "geen": "none",
  "geleerd": "learned", "verzamelt een rustige periode": "collecting a calm period", "start": "starting", "andere warmtebron": "other heat source",
  "kamer niet stabiel": "room not steady", "te warm buiten": "too warm outside", "thermostaat uit": "thermostat off",
  "VCC kiest de stand niet": "VCC does not choose the stage", "handmatige stand": "manual stage", "kachel onbereikbaar": "heater unavailable",
  "gebruiker": "user", "automatisering": "automation", "integratie": "integration",
  // general
  "7 dagen": "7 days", "{} uur": "{} h", "Eigen periode": "Custom period", "van": "from", "tot": "to", "Toepassen": "Apply", "Annuleren": "Cancel",
  "Opgeslagen": "Saved", "Opgeslagen.": "Saved.", "Geleerde waarden gewist.": "Learned values reset.", "Alle kachels": "All heaters", "Kachel": "Heater",
  "Vul een begin en een eind in.": "Fill in a start and an end.", "Het begin moet voor het eind liggen.": "The start must be before the end.",
  "Het begin ligt in de toekomst.": "The start is in the future.", "Gewicht": "Weight", "Correctie": "Correction",
  "Kies eerst een sensor.": "Choose a sensor first.", "Weerbron opgeslagen": "Weather source saved", "Buitensensor opgeslagen": "Outdoor sensor saved",
  "Nog geen kachel ingesteld.": "No heater set up yet.", "Laden…": "Loading…",
  "{}. De kachel herlaadt met de nieuwe sensoren; dit blijft bewaard na een herstart.": "{}. The heater reloads with the new sensors; this is kept after a restart.",
  "Niet opgeslagen: {}": "Not saved: {}", "{} moet tussen {} en {} liggen.": "{} must be between {} and {}.",
  "{} aangepast": "{} changed", "{} verwijderd": "{} removed", "{} toegevoegd": "{} added", "Fout: {}": "Error: {}", "Niet gelukt: {}": "Failed: {}",
  // heater fold and control panel
  "kachel {}": "heater {}", "handmatig {}": "manual {}", "Thermostaat": "Thermostat", "doel": "target", "Regeling": "Control",
  "Hoe VCC het vermogen kiest. Wordt bewaard en komt in het Regelpad.": "How VCC chooses the power. Kept, and logged in the Control path.",
  "Handmatige stand": "Manual power",
  "Automatisch laat VCC kiezen. Een vaste stand loopt na de ingestelde tijd af.": "Automatic lets VCC choose. A fixed stage ends after the set duration.",
  "Data": "Data", "Zeker weten? Klik nogmaals om te wissen": "Sure? Click again to reset", "Leerdata wissen": "Reset learned data",
  "Alleen een beheerder kan dit.": "Only an administrator can do this.",
  "Wist de geleerde warmteverliezen. De kachel regelt daarna weer op de band tot er genoeg geleerd is.": "Discards the learned heat losses. The heater then uses band control until enough is learned again.",
  "Geen virtuele thermostaat gevonden.": "No virtual thermostat found.", "Thermostaat:": "Thermostat:", "Kachel:": "Heater:",
  "Eurom-apparaat": "Eurom device", "VCC-apparaat": "VCC device", "onbereikbaar": "unavailable",
  "Kachel op <b>{}</b>": "Heater on <b>{}</b>", "{} kachels. Klik op een kachel voor de details.": "{} heaters. Click a heater for its details.",
  "{} komt in een volgende versie.": "{} comes in a later version.",
  // overview
  "geschat": "estimated", "Eurom-meting (nog geen kamerschatting)": "Eurom reading (no room estimate yet)",
  "De thermostaat staat uit. Kamer {}, kachel {}.": "The thermostat is off. Room {}, heater {}.",
  "Kamer <b>{}</b>, doel <b>{}</b>.": "Room <b>{}</b>, target <b>{}</b>.", ", {} is gevraagd": ", {} requested",
  "Nog {} te gaan.": "{} to go.", "Het doel is bereikt.": "The target is reached.", "Kamertemperatuur": "Room temperature",
  "Thermostaat staat uit": "Thermostat is off", "Tekort {}": "Shortfall {}", "Bandadvies": "Band advice", "Lerend advies": "Learned advice",
  "Nog niet actief": "Not active yet", "Verschil met band {}": "Difference from band {}", "Gevraagd {}": "Requested {}",
  ", wacht nog {} s": ", waiting {} s", "Blok: {}": "Block: {}", "Waarom": "Why", "Handmatig {}": "Manual {}", "Kachel onbereikbaar": "Heater unavailable",
  "Band: {}": "Band: {}", "Laatste actie: {}": "Last action: {}", "Terugmelding Eurom: {}": "Eurom feedback: {}", "Temperatuur en stand": "Temperature and stage",
  // control path tab
  "Regelpad niet beschikbaar: {}": "Control path not available: {}", "Meer tonen ({} oudere)": "Show more ({} older)",
  "Geen beslissingen met dit filter in deze periode.": "No decisions with this filter in this period.", "Rekenpad nu": "Calculation path now",
  "Verwacht en gedaan": "Expected and done", "Beslissingen": "Decisions", "Download als JSON voor diagnose": "Download as JSON for diagnosis",
  "Exporteren": "Export", "door {}": "by {}", "overgeslagen": "skipped", "Uitleg": "Explanation", "Berekening": "Calculation",
  // settings
  "Opslaan": "Save", "{} tot {}": "{} to {}", "Je kunt de instellingen bekijken. Alleen een beheerder kan ze wijzigen.": "You can view the settings. Only an administrator can change them.",
  "Werkwijze": "Operating mode", "Elke wijziging komt in het Regelpad.": "Every change is logged in the Control path.",
  // sensors
  "telt niet mee": "not included", "geen waarde": "no value", "wijkt af, tijdelijk uitgesloten": "deviates, temporarily excluded",
  "gebruikt": "used", "niet gebruikt": "not used", "wordt opgeslagen…": "saving…", "niet gevonden": "not found", "ja": "yes", "nee": "no",
  "Verwijderen": "Remove", "Je kunt de sensoren bekijken. Alleen een beheerder kan ze wijzigen.": "You can view the sensors. Only an administrator can change them.",
  "Kamersensoren": "Room sensors", "Sensor": "Sensor", "Waarde": "Value", "Gecorrigeerd": "Corrected", "Telt mee": "Included", "Status": "Status",
  "Geen kamersensoren. VCC schat de kamer uit de Eurom-meting min de kachelvoorsprong.": "No room sensors. VCC estimates the room from the Eurom reading minus the heater lead.",
  "Kamertemperatuur nu: <b>{}</b> ({}).": "Room temperature now: <b>{}</b> ({}).",
  "Een sensor zonder waarde valt weg en de andere gewichten schalen mee.": "A sensor without a value drops out and the other weights scale along.",
  "Kies een temperatuursensor…": "Choose a temperature sensor…", "Toevoegen": "Add", "Buitentemperatuur": "Outdoor temperature",
  "Weerbron (eerst)": "Weather source (first)", "Een weerdienst, bijvoorbeeld Buienradar": "A weather service", "Geen": "None",
  "Buitensensor (daarna)": "Outdoor sensor (then)", "Gebruikt als de weerbron geen waarde heeft": "Used when the weather source has no value",
  "Nu: {}": "Now: {}", "uit {}": "from {}",
  "Elke wijziging hier wordt meteen opgeslagen in de integratie-instellingen (dezelfde als via Configureren) en blijft bewaard na een herstart. De kachel herlaadt kort.": "Every change here is saved at once in the integration settings (the same as Configure) and is kept after a restart. The heater reloads briefly.",
  "Integratie-instellingen openen": "Open integration settings",
  // learning
  "De lerende regelaar zit nog niet in deze versie. Zodra hij er is, zie je hier wat VCC leert.": "This version has no learning controller yet. Once it has, this tab shows what VCC learns.",
  "zonder buitentemperatuur": "without outdoor temperature", "{} tot {} °C buiten": "{} to {} °C outdoor", "nu": "now", "buiten grenzen": "out of bounds",
  "{} periodes (telt af met halfwaardetijd 7 dagen)": "{} periods (fading with a 7-day half-life)", "Leerstatus": "Learning status",
  "{} bruikbare periodes geleerd": "{} usable periods learned", "lerende regelaar stuurt mee": "learning controller is steering", "alleen meekijken": "watching only",
  "Meting naast schatting": "Reading next to estimate", "Eurom-meting → kamer ({}), voorsprong nu {}": "Eurom reading → room ({}), lead now {}",
  "Voorspelfout na een uur": "Forecast error after an hour", "gemiddeld over {} verwachtingen": "average over {} forecasts",
  "nog geen verwachtingen die een uur oud zijn": "no forecasts an hour old yet", "Basisvermogen: verliesgetal per buitentemperatuur": "Base power: loss factor per outdoor temperature",
  "Nog niets geleerd. VCC gebruikt het startgetal (4 %/°C, Low houdt 18 °C bij 8 °C buiten).": "Nothing learned yet. VCC uses the starting value (4 %/°C, Low holds 18 °C at 8 °C outdoor).",
  "Basisvermogen = verliesgetal × (doel − buiten). Geleerd uit rustige periodes van 30 minuten. Grenzen: 0 tot 100%.": "Base power = loss factor × (target − outdoor). Learned from calm 30-minute periods. Bounds: 0 to 100%.",
  "Wat lerend zou doen bij elke ingrijpfactor": "What learning would do at each intervention factor", "Ongeveer per blok van 30 min": "Roughly per 30-minute block",
  "Kachelmodel (instellingen)": "Heater model (settings)", "Aanpassen kan in Instellingen.": "Change these in Settings.", "Overgeslagen periodes": "Skipped periods",
  "Geleerde waarden wissen": "Reset learned values",
  // SHC
  "<b>{}</b> <span class=\"muted\">({})</span> stuurt {}": "<b>{}</b> <span class=\"muted\">({})</span> controls {}", "in kamer <b>{}</b>": "in room <b>{}</b>",
  "Smart Heating Control (<b>{}</b>) is geïnstalleerd, maar geen kamer noemt {}.": "Smart Heating Control (<b>{}</b>) is installed, but no room uses {}.",
  "Kies deze thermostaat in een kamer van SHC als SHC hem moet sturen.": "Choose this thermostat in an SHC room if SHC should control it.",
  "SHC niet gevonden. Er is geen Smart Heating Control geïnstalleerd en geen andere integratie noemt {}.": "SHC not found. Smart Heating Control is not installed and no other integration uses {}.",
  "doel {} → <b>{}</b>": "target {} → <b>{}</b>",
  "Alleen lezen. VCC stuurt SHC nooit: SHC bepaalt doel en schema, VCC hoe de Eurom dat doel vasthoudt.": "Read only. VCC never controls SHC: SHC sets the target and schedule, VCC how the Eurom holds that target.",
  "Koppeling": "Link", "Doel van de thermostaat": "Thermostat target", "Waarschuwingen (24 uur)": "Warnings (24 hours)",
  "VCC verwacht een doel, Uit of Automatisch en eventueel een handmatige stand. Een verzoek om Verwarmen telt als Automatisch.": "VCC expects a target, Off or Auto and optionally a manual stage. A Heat request counts as Auto.",
  "Wijzigingen van doel en modus (7 dagen)": "Changes of target and mode (7 days)", "Tijd": "Time", "Wijziging": "Change", "Door": "By",
  "Nog geen wijzigingen vastgelegd. VCC legt ze vast vanaf deze versie, ook over herstarts heen.": "No changes recorded yet. VCC records them from this version on, across restarts.",
  "Opdrachten aan de thermostaat": "Commands to the thermostat", "Opdracht": "Command", "Waarden": "Values", "Nog geen opdrachten vastgelegd.": "No commands recorded yet.",
  // charts
  "Inzoomen": "Zoom in", "Uitzoomen": "Zoom out", "Eerder": "Earlier", "Later": "Later", "Hele periode": "Whole period", "In beeld: {}": "In view: {}",
  "Sleep over de grafiek om in te zoomen": "Drag across the chart to zoom in", "Sleep het venster om te verschuiven": "Drag the window to move it",
  "Stand kachel": "Heater stage", "Beslissing van {}": "Decision of {}", "Gevraagd {} (band {}, lerend {})": "Requested {} (band {}, learned {})",
  "Rekenpad openen": "Open calculation path", "Sluiten": "Close", "Klik om vast te zetten": "Click to pin", "Historie laden…": "Loading history…",
  "Historie niet beschikbaar: {}": "History not available: {}", "Eerdere verwachtingen": "Earlier forecasts",
  "Nog geen verwachtingen. Zodra de lerende regelaar een kamertemperatuur en buitentemperatuur heeft, legt VCC per blok vast wat het verwacht. Die verwachtingen blijven 7 dagen staan.": "No forecasts yet. Once the learning controller has a room and an outdoor temperature, VCC records what it expects per block. Forecasts are kept for 7 days.",
  "Voorspelfout na een uur: {}": "Forecast error after an hour: {}", "nog niet te bepalen (de eerste verwachting moet een uur oud zijn)": "not known yet (the first forecast must be an hour old)",
  "gemiddeld {} over {} verwachtingen; de kamer was gemiddeld {} warmer dan verwacht": "average {} over {} forecasts; the room was on average {} warmer than expected",
  "gemiddeld {} over {} verwachtingen; de kamer was gemiddeld {} kouder dan verwacht": "average {} over {} forecasts; the room was on average {} colder than expected",
  // calculation path
  "Eurom-meting = {}": "Eurom reading = {}", "Gemeten door {} (hele graden)": "Measured by {} (whole degrees)",
  "De temperatuur die de Eurom zelf meldt. Die sensor zit bij de kachel en leest hoger dan de kamer zolang de kachel aan staat.": "The temperature the Eurom reports itself. Its sensor sits at the heater and reads higher than the room while the heater is on.",
  "Sensorgroep": "Sensor group", "Gewogen gemiddelde van {} sensoren": "Weighted average of {} sensors",
  "Sensorgroep uit, kamer = Eurom-meting − kachelvoorsprong": "Sensor group off, room = Eurom reading − heater lead", "Niet meegeteld: {}": "Not counted: {}",
  "Optionele groep kamersensoren met per sensor een correctie en gewicht. Een sensor die meer dan 2 °C van de rest afwijkt telt tijdelijk niet mee.": "Optional group of room sensors, each with a correction and weight. A sensor more than 2 °C away from the rest is left out for a while.",
  "Kachelvoorsprong": "Heater lead", "nog niet geleerd": "not learned yet", "Nog geen geleerde voorsprong, gebruikt: 0 °C": "No learned lead yet, using 0 °C",
  "Kachelvoorsprong = {}": "Heater lead = {}", "Geleerd uit uitschakelmomenten": "Learned from switch-off moments",
  "Hoeveel de Eurom-meting boven de kamer ligt. Bouwt op als de kachel aan staat en zakt in ongeveer 20 tot 30 minuten weg na uitzetten.": "How far the Eurom reading is above the room. It builds up while the heater runs and fades in about 20 to 30 minutes after switching off.",
  "Kamertemperatuur = Eurom-meting {} (nog geen schatting)": "Room temperature = Eurom reading {} (no estimate yet)",
  "Kamertemperatuur = sensorgroep {}": "Room temperature = sensor group {}",
  "Kamertemperatuur = Eurom-meting {} − voorsprong {} = {}": "Room temperature = Eurom reading {} − lead {} = {}", "Bron: {}": "Source: {}",
  "De temperatuur waarop VCC regelt.": "The temperature VCC regulates on.", "geen bron": "no source",
  "Geen buitenbron: één basisvermogen voor alle weer": "No outdoor source: one base power for all weather", "Buiten = {}": "Outdoor = {}",
  "Kiest welk geleerd basisvermogen geldt (per band van 2 °C).": "Chooses which learned base power applies (per 2 °C band).",
  "Tekort": "Shortfall", "Tekort = doel {} − kamer {} = {}": "Shortfall = target {} − room {} = {}", "Doel ingesteld via de thermostaat (SHC)": "Target set on the thermostat (SHC)",
  "Hoeveel graden de kamer onder het doel zit. Negatief is te warm.": "How many degrees the room is below the target. Negative is too warm.",
  "Tekort {} tegen drempels: Medium vanaf {}, ": "Shortfall {} against thresholds: Medium from {}, ",
  "High vanaf {}, opnieuw aan vanaf {}": "High from {}, on again from {}",
  "Wat de huidige bandregeling zou kiezen, omgerekend naar procent van High (Low 40%, Medium 60%, High 100%).": "What band control would choose, as a percentage of High (Low 40%, Medium 60%, High 100%).",
  "Basisvermogen": "Base power", "nog niet actief": "not active yet", "Basisvermogen = {}": "Base power = {}",
  "Geleerd vermogen dat het doel vasthoudt bij deze buitentemperatuur.": "Learned power that holds the target at this outdoor temperature.",
  "Bijsturing": "Correction", "Bijsturing = {} voor tekort {}": "Correction = {} for shortfall {}", "Extra vermogen voor het huidige tekort.": "Extra power for the current shortfall.",
  "Trage correctie = {}": "Slow correction = {}",
  "Werkt kleine blijvende fouten langzaam weg en loopt terug naar het basisvermogen.": "Slowly removes small lasting errors and returns to the base power.",
  "Lerend advies = basisvermogen {} + bijsturing {} + trage correctie {} = {}": "Learned advice = base power {} + correction {} + slow correction {} = {}",
  "Lerende regelaar nog niet actief, gebruikt: bandadvies": "Learning controller not active yet, using band advice", "Verschil met band: {}": "Difference from band: {}",
  "Wat de lerende regelaar zou vragen, zonder afronding.": "What the learning controller would request, unrounded.",
  "Ingrijpfactor = {}": "Intervention factor = {}", "Ingesteld": "Set",
  "Hoeveel het lerend advies meetelt. 0% is alleen de bandregeling, 100% alleen de lerende regeling.": "How much the learned advice counts. 0% is band control only, 100% learning control only.",
  "Gevraagd = (1 − {}) × bandadvies {} + {} × lerend advies {} = {}": "Requested = (1 − {}) × band advice {} + {} × learned advice {} = {}",
  "Gevraagd = bandadvies {}": "Requested = band advice {}",
  "De mix van bandadvies en lerend advies. Kiezen de banden uit, dan blijft de kachel uit.": "The mix of band advice and learned advice. If the bands choose off, the heater stays off.",
  "Handmatige stand {} gaat voor": "Manual power {} takes precedence", "Geen handmatige stand": "No manual power",
  "Een stand die je zelf kiest gaat voor op de regeling, tot hij verloopt.": "A stage you choose yourself takes precedence over the control until it expires.",
  "Blokplan": "Block plan", "direct": "direct", "Plan: {}; rest naar volgend blok {}": "Plan: {}; remainder to next block {}",
  "Geen blokken: stand direct uit het bandadvies": "No blocks: stage straight from the band advice",
  "Zet het gevraagde vermogen om in rustige blokken van twee naburige standen.": "Turns the requested power into calm blocks of two adjacent stages.",
  "Gekozen stand": "Chosen stage", "Verstuurd: {}{}": "Sent: {}{}", ", wacht {} s op bevestiging": ", waiting {} s for confirmation",
  "Regeling: {} · {}": "Control: {} · {}", "lerend": "learning", "band": "band", "De stand die naar de Eurom gaat.": "The stage sent to the Eurom.",
  "Bevestiging Eurom": "Eurom confirmation", "Eurom meldt {}": "Eurom reports {}", "Terugmelding: {}": "Feedback: {}",
  "Wat de Eurom zelf terugmeldt. Wijkt die af van de gekozen stand, dan probeert VCC het opnieuw of neemt een handbediening over.": "What the Eurom reports back. If it differs from the chosen stage, VCC tries again or takes over a hand control.",
  "Regeling: hoe VCC de kachel stuurt": "Control: how VCC drives the heater",
  "Werkt meteen. De oude en nieuwe regeling, en wie het wijzigde, komen in het Regelpad.": "Takes effect at once. The old and new control, and who changed it, are logged in the Control path.",
  "VCC mengt de bandregeling met wat het over je kamer geleerd heeft, volgens de ingrijpfactor. Bij 0% werkt het precies als de bandregeling.": "VCC mixes band control with what it has learned about your room, by the intervention factor. At 0% it works exactly like band control.",
  "VCC kiest Low, Medium of High uit het verschil tussen doel en kamer, en zet de kachel uit op het doel. Er wordt niets geleerd dat meestuurt.": "VCC picks Low, Medium or High from the difference between target and room, and switches off at the target. Nothing learned is used.",
  "VCC zet de Eurom in zijn eigen Eco-stand en laat de stand aan de Eurom. VCC zet hem alleen uit als de thermostaat uit staat of het te warm wordt.": "VCC puts the Eurom in its own Eco preset and leaves the stage to the Eurom. VCC only switches it off when the thermostat is off or it gets too warm.",
  "VCC stuurt Uit/Aan en het doel 1-op-1 door; de Eurom regelt zelf (en kan naar zijn eigen Auto gaan).": "VCC forwards Off/On and the target as they are; the Eurom regulates itself (and may go to its own Auto).",
  "{} · {}": "{} · {}", " → {} = {}": " → {} = {}", "Low": "Low", "Medium": "Medium", "High": "High",
  "Regeling: wie kiest de stand?": "Control: who chooses the stage?",
  "VCC kiest, en leert van je kamer": "VCC chooses, and learns your room",
  "VCC kiest met vaste drempels": "VCC chooses with fixed thresholds",
  "de Eurom kiest zelf (Eco)": "the Eurom chooses itself (Eco)",
  "de Eurom kiest zelf; VCC geeft alleen het doel door": "the Eurom chooses itself; VCC only passes on the target",
  "Sleep de grepen om in te zoomen, of het venster om te verschuiven": "Drag the handles to zoom, or the window to move",
  "Sleep de grepen om in te zoomen": "Drag the handles to zoom",
  "Bediening": "Controls", "Nu": "Now", "stand automatisch": "stage automatic", "thermostaat uit": "thermostat off", "doel {}": "target {}",
  "gevraagd {}": "requested {}", "stand {}": "stage {}", "{} in deze periode": "{} in this period",
  "{} uit {} van {} sensoren": "{} from {} of {} sensors", "Doel en waarschuwingen": "Target and warnings",
  "{} waarschuwingen": "{} warnings", "{} wijzigingen": "{} changes", "{} opdrachten": "{} commands",
  "Vermogen": "Power", "Voorsprong instelling": "Lead setting", "Geleerd": "Learned", "Gebruikt": "Used",
  "Voorsprong ingesteld": "Lead (set)", "Voorsprong gemeten": "Lead (measured)",
  "Vermogen: hoe hard deze kachel stookt per stand, als deel van High. Dat leert VCC niet; je stelt het in.": "Power: how hard this heater heats per stage, as part of High. VCC does not learn this; you set it.",
  "Voorsprong: hoeveel graden de meter in de Eurom warmer is dan de kamer terwijl hij stookt. Zonder kamersensor trekt VCC dit af van de Eurom-meting om de kamer te schatten; klopt het niet, dan zit de geschatte kamer ernaast.": "Lead: how many degrees the Eurom's own sensor reads above the room while heating. Without a room sensor VCC subtracts this from the Eurom reading to estimate the room; if it is wrong, the estimated room is off.",
  "Je hebt een kamersensor: VCC meet de voorsprong zelf als de kachel ruim een uur op dezelfde stand staat, en gebruikt de gemeten waarde vanaf 3 metingen.": "You have a room sensor: VCC measures the lead itself when the heater runs over an hour on one stage, and uses the measured value from 3 samples.",
  "Er is geen kamersensor, dus VCC kan de voorsprong niet meten en gebruikt de ingestelde waarden. Voeg een kamersensor toe op het tabblad Sensoren voor een betrouwbare kamertemperatuur.": "There is no room sensor, so VCC cannot measure the lead and uses the set values. Add a room sensor on the Sensors tab for a reliable room temperature.",
  "Instellen doe je bij Instellingen, onder deze kachel.": "Change these in Settings, under this heater.",
  "Algemeen: geldt voor alle kachels": "General: applies to all heaters", "Algemeen": "General", "Geen instellingen gevonden.": "No settings found.",
  "Per kachel: vermogen, voorsprong en grens": "Per heater: power, lead and limit", "Deze kachel: vermogen, voorsprong en grens": "This heater: power, lead and limit",
  "verschilt per kachel: {}": "differs per heater: {}", "Opgeslagen voor alle kachels.": "Saved for all heaters.",
  "Hoe werkt deze kachel?": "How does this heater work?",
  "Dit hoort bij deze kachel alleen. Vermogen: hoe hard hij stookt op Low en Medium, als deel van High. Voorsprong: hoeveel graden de meter in de Eurom warmer is dan de kamer. Met een kamersensor meet VCC de voorsprong zelf; dan zijn dit startwaarden.": "This belongs to this heater only. Power: how hard it heats on Low and Medium, as part of High. Lead: how many degrees the Eurom's own sensor reads above the room. With a room sensor VCC measures the lead itself; these are then start values.",
  "Een grens boven het doel waarboven de kachel altijd uit gaat. Dit komt bovenop de beveiliging van de kachel zelf, het vervangt die niet.": "A limit above the target where the heater always goes off. This comes on top of the heater's own protection; it does not replace it.",
  "Opslaan zet dit voor alle kachels. Elke wijziging werkt meteen en komt in het Regelpad.": "Saving sets this for all heaters. Every change works at once and appears in the Control path.",
  "Elke wijziging werkt meteen en komt in het Regelpad.": "Every change works at once and appears in the Control path.",
  "Kies Alle details rechtsboven voor alle instellingen in een lijst.": "Choose All details, top right, for all settings in one list.", "Naijltijd {}.": "Lag {}.",
  "De voorsprong wordt per stand geleerd met een kamersensor, als de stand drie naijltijden aan staat; vanaf 3 metingen gebruikt VCC de geleerde waarde. Vermogen en startwaarden pas je aan in Instellingen.":
    "The lead is learned per stage with a room sensor, once the stage has run for three lag times; from 3 samples VCC uses the learned value. Power and start values are set in Settings.",
  "Laatste: {}.": "Last: {}.", "voorsprong {} °C": "lead {} °C", "vermogen {} / {} / 100 %": "power {} / {} / 100 %",
  "kachel uit": "heater off", "geen kamersensor": "no room sensor", "stand nog niet lang genoeg aan": "stage not on long enough yet",
  "onwaarschijnlijke meting": "implausible sample", "handbediening op de Eurom": "hand control on the Eurom", "Vermogen Low": "Power on Low", "Vermogen Medium": "Power on Medium",
  "Laatste uur": "Last hour",
  "Detailniveau": "Level of detail",
  "Eenvoudig": "Simple",
  "Alle details": "All details",
  "In gewone taal": "In plain words",
  "Alle getallen en berekeningen zie je met Alle details, rechtsboven.": "Choose All details, top right, for every number and calculation.",
  "De kachel is nu niet bereikbaar. VCC stuurt niets tot hij terug is.": "The heater cannot be reached right now. VCC sends nothing until it is back.",
  "De thermostaat staat uit. De kachel blijft uit tot de thermostaat weer op Automatisch gaat.": "The thermostat is off. The heater stays off until the thermostat is set to Automatic again.",
  "Het is warm genoeg, daarom staat de kachel uit.": "It is warm enough, so the heater is off.",
  "VCC heeft nog niets van je kamer geleerd; dat gaat vanzelf als het een tijdje rustig is.": "VCC has not learned anything about your room yet; that happens by itself once things are calm for a while.",
  "Het geleerde telt nog niet mee (ingrijpfactor 0 %), VCC kijkt alleen mee.": "What it learned does not count yet (intervention factor 0 %); VCC only watches.",
  "Het Regelpad laat zien wat VCC verwachtte en wat er echt gebeurde, en elke keuze die VCC maakte.": "The Control path shows what VCC expected, what really happened, and every choice VCC made.",
  "In de grafiek is Kamer (echt) wat er gebeurde, Verwachting nu wat VCC voor het komende uur verwacht, en zijn de grijze stippellijnen eerdere verwachtingen.": "In the chart, Room (actual) is what happened, Expected now is what VCC expects for the next hour, and the grey dotted lines are earlier expectations.",
  "Vorige": "Previous",
  "Deze stap opslaan": "Save this step",
  "Volgende": "Next",
  "Elke wijziging werkt meteen en komt in het Regelpad. Kies Alle details rechtsboven voor alle instellingen in één lijst.": "Every change works at once and appears in the Control path. Choose All details, top right, for all settings in one list.",
  "Let op: de drempel voor High moet hoger zijn dan die voor Medium.": "Note: the threshold for High must be above the one for Medium.",
  "Elke nieuwe stand wordt meteen gestuurd.": "Every new stage is sent at once.",
  "Effect: VCC kijkt alleen mee en leert; de bandregeling kiest de stand.": "Effect: VCC only watches and learns; band control chooses the stage.",
  "Effect: geen trage correctie.": "Effect: no slow correction.",
  "Let op: Low moet lager zijn dan Medium.": "Note: Low must be below Medium.",
  "Effect: een stand die je zelf kiest blijft staan tot je hem verandert.": "Effect: a stage you choose yourself stays until you change it.",
  "Er telt geen kamersensor mee. VCC schat de kamer dan uit de meting van de Eurom zelf, die warmer is dan de kamer. Een kamersensor maakt de regeling veel beter.": "No room sensor counts. VCC then estimates the room from the Eurom's own reading, which is warmer than the room. A room sensor makes control much better.",
  "Gewicht: een sensor met gewicht 2 telt twee keer zo zwaar. Correctie: een vaste plus of min als een sensor te hoog of te laag meet.": "Weight: a sensor with weight 2 counts twice as much. Correction: a fixed plus or minus when a sensor reads too high or too low.",
  "Er is geen buitentemperatuur. Kies een weerbron, dan kan VCC leren hoeveel warmte je kamer verliest.": "There is no outdoor temperature. Choose a weather source, so VCC can learn how much heat your room loses.",
  "VCC heeft nog niets geleerd. Het leert van rustige perioden van een half uur, als de kamer stabiel is en er geen andere warmtebron is.": "VCC has not learned anything yet. It learns from calm half hours, when the room is steady and there is no other heat source.",
  "Het geleerde stuurt nu mee bij het kiezen van de stand.": "What it learned now helps choose the stage.",
  "Het geleerde stuurt nog niet mee: VCC kijkt alleen mee. Zet de ingrijpfactor hoger als je het wilt laten meesturen.": "What it learned does not steer yet: VCC only watches. Raise the intervention factor to let it steer.",
  "De voorsprong van de Eurom-meting is nog niet geleerd; daarvoor is een kamersensor nodig en moet de kachel een tijd op dezelfde stand draaien.": "The lead of the Eurom reading is not learned yet; that needs a room sensor and the heater running on one stage for a while.",
  "Smart Heating Control bepaalt het doel en het schema. VCC bepaalt hoe de Eurom dat doel haalt en vasthoudt. VCC verandert nooit iets in SHC.": "Smart Heating Control sets the target and the schedule. VCC decides how the Eurom reaches and holds that target. VCC never changes anything in SHC.",
  "Er zijn geen waarschuwingen: SHC en VCC werken goed samen.": "No warnings: SHC and VCC work well together.",
  "Kamer {}": "Room {}",
  "De kamer is <b>{}</b> en moet naar <b>{}</b>.": "The room is <b>{}</b> and should go to <b>{}</b>.",
  "Het is nog {} te koud, daarom staat de kachel op <b>{}</b>.": "It is still {} too cold, so the heater is on <b>{}</b>.",
  "Het doel is bereikt; de kachel draait nog op {} en gaat zo terug.": "The target is reached; the heater still runs on {} and will step down soon.",
  "Je hebt de stand zelf op {} gezet. Na de ingestelde tijd kiest VCC weer zelf.": "You set the stage to {} yourself. After the set time VCC chooses again.",
  "Wie kiest de stand: {} ({}).": "Who chooses the stage: {} ({}).",
  "VCC heeft al {} rustige periodes van je kamer geleerd.": "VCC has learned {} calm periods of your room.",
  "Het geleerde telt voor {} mee.": "What it learned counts for {}.",
  "Over een uur verwacht VCC ongeveer {} in de kamer.": "In an hour VCC expects about {} in the room.",
  "Laatste keuze om {}: {}.": "Last choice at {}: {}.",
  "Nu vraagt VCC {} van het vermogen, dat wordt stand <b>{}</b>.": "VCC now asks {} of the power, which becomes stage <b>{}</b>.",
  "Stap {} van {}: {}": "Step {} of {}: {}",
  "Na uit gaat de kachel pas weer aan als het {} te koud is. Zo schakelt hij niet steeds aan en uit.": "After Off the heater only starts again when it is {} too cold, so it does not keep switching on and off.",
  "Effect: tot {} te koud Low, vanaf {} Medium, vanaf {} High.": "Effect: up to {} too cold Low, from {} Medium, from {} High.",
  "Een nieuwe stand moet {} seconden gelijk blijven voordat VCC hem stuurt. Uit gaat altijd meteen.": "A new stage must stay the same for {} seconds before VCC sends it. Off is always immediate.",
  "Effect: het gevraagde vermogen is voor {} % het geleerde advies en voor {} % de bandregeling.": "Effect: the requested power is {} % learned advice and {} % band control.",
  "Effect: elke graad te koud geeft {} % extra vermogen.": "Effect: every degree too cold adds {} % power.",
  "Effect: blijft het 1 °C te koud, dan komt er per uur {} % bij (hooguit 20 %).": "Effect: if it stays 1 °C too cold, {} % is added per hour (at most 20 %).",
  "Effect: bij een kachel van 2000 W is dit ongeveer {} W.": "Effect: for a 2000 W heater this is about {} W.",
  "Op {} gaat VCC ervan uit dat de Eurom {} meer meet dan de kamer.": "On {} VCC assumes the Eurom reads {} more than the room.",
  "Geleerd: {}, dat wordt nu gebruikt.": "Learned: {}, which is used now.",
  "Al {} van de 3 metingen geleerd.": "{} of the 3 samples learned so far.",
  "Na een standwissel is de voorsprong na ongeveer {} minuten grotendeels aangepast.": "After a stage change the lead has mostly adjusted after about {} minutes.",
  "Effect: bij doel {} gaat de kachel altijd uit boven {}.": "Effect: at target {} the heater always goes off above {}.",
  "De kachel gaat altijd uit {} boven het doel.": "The heater always goes off {} above the target.",
  "Effect: meet de Eurom zelf {} of meer, dan gaat de kachel uit.": "Effect: when the Eurom itself reads {} or more, the heater goes off.",
  "Effect: een stand die je zelf kiest loopt na {} minuten af; daarna kiest VCC weer.": "Effect: a stage you choose yourself ends after {} minutes; then VCC chooses again.",
  "VCC wacht {} seconden op de bevestiging van de Eurom voordat het opnieuw stuurt.": "VCC waits {} seconds for the Eurom to confirm before sending again.",
  "De kamertemperatuur ({}) is het gemiddelde van {}.": "The room temperature ({}) is the average of {}.",
  "Buiten is het {}. VCC gebruikt dat om te leren hoeveel warmte je kamer verliest.": "Outside it is {}. VCC uses that to learn how much heat your room loses.",
  "VCC heeft <b>{}</b> rustige periodes geleerd. Daaruit weet het hoeveel vermogen je kamer nodig heeft bij elke buitentemperatuur.": "VCC has learned <b>{}</b> calm periods. From those it knows how much power your room needs at each outdoor temperature.",
  "De voorsprong van de Eurom-meting is geleerd voor {}.": "The lead of the Eurom reading is learned for {}.",
  "Let op: SHC stuurde de afgelopen dag iets wat VCC niet verwacht ({}).": "Note: in the last day SHC sent something VCC does not expect ({}).",
  "Stand kiezen": "Choosing the stage",
  "Wanneer gaat de kachel harder?": "When does the heater go up?",
  "De bandregeling kiest de stand uit hoeveel graden het te koud is: een klein verschil geeft Low, groter Medium, veel te koud High.": "Band control picks the stage from how many degrees it is too cold: a small difference gives Low, a larger one Medium, much too cold High.",
  "Hoeveel mag het geleerde meesturen?": "How much may learning steer?",
  "VCC leert hoeveel warmte je kamer nodig heeft. Hier bepaal je hoeveel dat meetelt en hoe fel VCC bijstuurt als het te koud is.": "VCC learns how much heat your room needs. Here you set how much that counts and how strongly VCC corrects when it is too cold.",
  "Jouw kachel": "Your heater",
  "Hoe werkt jouw kachel?": "How does your heater work?",
  "Vertel VCC hoe sterk je kachel per stand is, en hoeveel warmer de eigen meter van de Eurom is dan de kamer. Met een kamersensor leert VCC dat laatste zelf; dan zijn dit startwaarden.": "Tell VCC how strong your heater is per stage, and how much warmer the Eurom's own sensor is than the room. With a room sensor VCC learns the latter itself; these are then start values.",
  "Wanneer moet de kachel altijd uit?": "When must the heater always go off?",
  "Grenzen waarboven de kachel altijd uit gaat. Dit komt bovenop de beveiliging van de kachel zelf, het vervangt die niet.": "Limits above which the heater always goes off. This comes on top of the heater's own protection; it does not replace it.",
  "Zelf bedienen": "Your own control",
  "Als je zelf de stand kiest": "When you choose the stage yourself",
  "Wat er gebeurt als je de stand zelf kiest, op het scherm of op de Eurom, en hoe lang VCC wacht op de Eurom.": "What happens when you choose the stage yourself, on screen or on the Eurom, and how long VCC waits for the Eurom.",
  "Doorleren": "Keep learning", "Aan": "On", "Uit, bevriezen": "Off, freeze",
  "Uit: VCC leert niets meer bij, maar blijft gebruiken wat het al geleerd heeft.": "Off: VCC learns nothing new, but keeps using what it already learned.",
  "Aan: VCC blijft doorlopend leren van je kamer; oudere metingen tellen na een week nog half mee. Zet uit om het geleerde te bevriezen.": "On: VCC keeps learning about your room all the time; after a week older samples count half. Turn off to freeze what it learned.",
  "Doorleren staat uit: VCC leert niets bij en gebruikt wat het al weet. Aanzetten kan bij Bediening.": "Keep learning is off: VCC learns nothing new and uses what it already knows. Turn it on in Controls.",
  "Doorleren staat aan: VCC leert doorlopend bij, niet eenmalig. Nieuwe metingen tellen het zwaarst; na een week telt een meting nog half.": "Keep learning is on: VCC keeps learning, not just once. New samples count most; after a week a sample counts half.",
  "doorleren staat uit": "keep learning is off",
  // notes written by the integration
  "Geleerde waarden gewist": "Learned values reset",
};
