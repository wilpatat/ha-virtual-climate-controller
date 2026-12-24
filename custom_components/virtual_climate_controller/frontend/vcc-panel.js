// VCC sidebar panel. Plain web component, no build step.
// Every user can look; changing settings is for admins (later tabs).

const DOMAIN = "virtual_climate_controller";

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
  { id: "learning", label: "Optimalisatie" },
  { id: "sensors", label: "Sensoren" },
  { id: "settings", label: "Instellingen" },
  { id: "shc", label: "SHC-koppeling" },
];
// The main onderbalk shows these four; Instellingen zit achter het tandwiel in de kop, SHC-koppeling
// is voor de meeste mensen bijzaak en staat (net als Sensoren) nog als tab beschikbaar, niet weggehaald.
const BOTTOM_TABS = ["overview", "path", "learning"];

// Clean stroke-based line icons for the nav (no emoji), matching docs/dashboard-richtlijnen.md's
// request for a simple, calm look.
const ICONS = {
  home: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.5 12 4l8 7.5"/><path d="M6 10v9h12v-9"/></svg>`,
  route: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="M5 8c0 6 14 2 14 8"/></svg>`,
  spark: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v6M12 15v6M3 12h6M15 12h6M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3"/></svg>`,
  more: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg>`,
  gear: `<svg class="ic flamefill" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.3 2.3h5.4l.6 2.6a7.8 7.8 0 0 1 1.9 1.1l2.6-.8 2.7 4.6-2 1.8a7.8 7.8 0 0 1 0 2.2l2 1.8-2.7 4.6-2.6-.8a7.8 7.8 0 0 1-1.9 1.1l-.6 2.6H9.3l-.6-2.6a7.8 7.8 0 0 1-1.9-1.1l-2.6.8-2.7-4.6 2-1.8a7.8 7.8 0 0 1 0-2.2l-2-1.8 2.7-4.6 2.6.8a7.8 7.8 0 0 1 1.9-1.1Z M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z" fill-rule="evenodd"/></svg>`,
  chevron: `<svg class="ic chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>`,
  flame: `<svg class="ic flamefill" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1.2 2.6-1.6 4-1.9 6.6-.2 1.7 1 2.9 2.4 2.5 1-.3 1.4-1.3 1.1-2.3 1.7 1 2.9 3 2.9 5.2a5 5 0 0 1-10 0c0-4.8 3.6-7.3 5.5-12Z"/></svg>`,
  shield: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z"/></svg>`,
  hand: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 13V5a1.5 1.5 0 0 1 3 0v6M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V6a1.5 1.5 0 0 1 3 0v7M8 13l-1.5-1.5a1.5 1.5 0 0 0-2.3 1.9L7 18a6 6 0 0 0 5 3h2a6 6 0 0 0 6-6v-2"/></svg>`,
  grad: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9l9-4 9 4-9 4-9-4Z"/><path d="M7 11v4c0 1.5 2.5 3 5 3s5-1.5 5-3v-4"/></svg>`,
  moon: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/></svg>`,
  snow: `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M4.5 6l15 12M19.5 6l-15 12M5 9l-3-1M5 9l1-3M19 9l3-1M19 9l-1-3M5 15l-3 1M5 15l1 3M19 15l3 1M19 15l-1 3"/></svg>`,
};
const KIND_ICON = { stage: "flame", safety: "shield", shc: "route", manual: "hand", learning: "grad", settings: "gear" };

const STAGE_NAMES = { off: "Uit", low: "Low", medium: "Medium", high: "High", auto: "Automatisch", unknown: "Onbekend" };
// The thermostat offers Off and Auto; an older Heat (or a Heat request) counts as Auto.
const HVAC_NAMES = { off: "uit", heat: "automatisch", auto: "automatisch" };
const MODE_NAMES = { learning: "Lerende regeling", band: "Bandregeling", eco: "Eco van de kachel", passthrough: "1-op-1 doorgeven" };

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
  eco: "VCC zet de kachel in zijn eigen Eco-stand en laat de stand aan de kachel. VCC zet hem alleen uit als de thermostaat uit staat of het te warm wordt.",
  passthrough: "VCC stuurt Uit/Aan en het doel 1-op-1 door; de kachel regelt zelf (en kan naar zijn eigen Auto gaan).",
};
// Who chooses the heater stage in each mode, shown under the button.
const MODE_WHO = {
  learning: "VCC kiest, en leert van je kamer",
  band: "VCC kiest met vaste drempels",
  eco: "de kachel kiest zelf (Eco)",
  passthrough: "de kachel kiest zelf; VCC geeft alleen het doel door",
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
  .ic { width: 20px; height: 20px; stroke: currentColor; stroke-width: 1.8; fill: none; stroke-linecap: round; stroke-linejoin: round; }
  .ic.flamefill { stroke: none; fill: currentColor; }
  .gear { background: none; border: none; color: inherit; cursor: pointer; padding: 8px; border-radius: 50%; flex: none; }
  .gear .ic { width: 20px; height: 20px; }
  .gear[aria-selected="true"] { background: rgba(255,255,255,0.18); }
  main { padding: 16px 16px 84px; max-width: 1100px; margin: 0 auto; }
  nav.bottomnav { position: sticky; bottom: 0; left: 0; right: 0; display: flex; gap: 2px; padding: 6px 8px;
    border-top: 1px solid var(--vcc-line); background: var(--card-background-color, var(--primary-background-color)); z-index: 3; }
  nav.bottomnav button { flex: 1; background: none; border: none; cursor: pointer; display: flex; flex-direction: column;
    align-items: center; gap: 2px; padding: 6px 4px; border-radius: 10px; color: var(--vcc-muted); font: inherit; font-size: 11px; }
  nav.bottomnav button .ic { width: 22px; height: 22px; }
  nav.bottomnav button[aria-selected="true"], nav.bottomnav button[aria-expanded="true"] { color: var(--vcc-room); background: var(--vcc-low); }
  .moremenu { position: sticky; bottom: 68px; left: 0; right: 0; z-index: 3; display: flex; flex-direction: column;
    background: var(--card-background-color, var(--primary-background-color)); border: 1px solid var(--vcc-line); border-radius: 12px;
    margin: 0 8px 4px; box-shadow: 0 -2px 10px rgba(0,0,0,.12); overflow: hidden; }
  .moremenu button { background: none; border: none; text-align: left; padding: 12px 14px; cursor: pointer; font: inherit;
    color: var(--primary-text-color); border-bottom: 1px solid var(--vcc-line); }
  .moremenu button:last-child { border-bottom: none; }
  .moremenu button[aria-selected="true"] { color: var(--vcc-room); font-weight: 500; }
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
  .stagedots { display: inline-flex; gap: 3px; margin: 0 8px; flex: none; }
  .stagedots span { width: 6px; height: 6px; border-radius: 50%; background: var(--vcc-line); display: inline-block; }
  .stagedots span.on { background: var(--vcc-room); }
  .chain { display: flex; align-items: flex-end; gap: 2px; margin-bottom: 12px; padding: 4px 0; }
  .chainstep { display: flex; flex-direction: column; align-items: center; gap: 4px; flex: 1; min-width: 0; }
  .chainbar { width: 100%; max-width: 40px; height: 44px; border-radius: 8px; background: var(--vcc-line);
    display: flex; align-items: flex-end; justify-content: center; overflow: hidden; }
  .chainbar span { display: block; width: 100%; background: var(--vcc-room); border-radius: 0; min-height: 3px; }
  .chainbar.stage { align-items: center; background: none; border: 1px solid var(--vcc-line); }
  .chainval { font-size: 13px; font-weight: 500; }
  .chainlabel { font-size: 10px; color: var(--vcc-muted); text-align: center; line-height: 1.2; }
  .chainarrow { flex: none; align-self: center; margin-bottom: 20px; color: var(--vcc-muted); }
  .chainarrow .ic { width: 14px; height: 14px; }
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
  .block button.i, .wfield button.i { background: none; border: 1px solid var(--vcc-line); border-radius: 50%; width: 20px; height: 20px;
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
  .row .kind { font-size: 11px; color: var(--vcc-muted); display: flex; align-items: center; gap: 3px; }
  .row .kind .ic { width: 13px; height: 13px; flex: none; }
  .row.plain { display: flex; gap: 10px; padding: 8px 12px; font-size: 13px; margin-bottom: 4px; }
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
  .lgroup { font-size: 13px; font-weight: 500; margin: 12px 0 4px; color: var(--vcc-muted); }
  .story p { margin: 0 0 8px; font-size: 15px; line-height: 1.5; }
  .story p.more { font-size: 12px; margin: 4px 0 0; }
  .storyline { font-size: 15px; line-height: 1.5; margin: 8px 0; }
  .storyline button.i { margin-left: 4px; }
  .wsteps .chip { font-size: 13px; }
  .wizard .wintro { font-size: 15px; line-height: 1.5; margin: 4px 0 12px; }
  .wfields { grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); margin: 12px 0; }
  .wfield { display: flex; flex-direction: column; gap: 4px; }
  .wfield .wlabel { display: flex; align-items: center; gap: 6px; }
  .wfield .sym { font-size: 12px; color: var(--vcc-muted); }
  .wfield .winput { white-space: nowrap; }
  .wfield .winput input { width: 90px; }
  .wfield .desc { font-size: 12px; color: var(--vcc-muted); margin-top: 2px; }
  .wfield .effect { font-size: 13px; color: var(--primary-color, #03a9f4); }
  .wnav { display: flex; gap: 8px; align-items: center; margin-top: 12px; flex-wrap: wrap; }
  /* rooms and pictures */
  .scenewrap { position: relative; }
  .scenewrap .hit { cursor: pointer; outline: none; }
  .scenewrap .hit:hover, .scenewrap .hit:focus-visible, .scenewrap .hit.on { filter: drop-shadow(0 0 3px var(--primary-color, #03a9f4)); }
  .stip { position: absolute; z-index: 4; min-width: 190px; max-width: 280px; background: var(--card-background-color, #fff); color: var(--primary-text-color);
    border: 1px solid var(--vcc-line); border-radius: 10px; padding: 8px 10px; font-size: 12px; box-shadow: 0 2px 10px rgba(0,0,0,.18); pointer-events: none; }
  .stip.pinned { pointer-events: auto; }
  .stip .t { font-weight: 500; margin-bottom: 4px; font-size: 13px; }
  .stip .r { display: flex; gap: 10px; } .stip .r span:last-child { margin-left: auto; text-align: right; font-variant-numeric: tabular-nums; }
  .stip .dec { margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--vcc-line); color: var(--vcc-muted); }
  .scenehint { font-size: 12px; margin: 4px 0 0; }
  .warnbox { border: 1px solid color-mix(in srgb, var(--warning-color, #ffa600) 60%, transparent); border-left-width: 4px; border-radius: 10px;
    background: color-mix(in srgb, var(--warning-color, #ffa600) 12%, var(--card-background-color, #fff)); padding: 8px 12px; margin: 0 0 12px; font-size: 14px; }
  .warnbox p { margin: 4px 0; line-height: 1.45; }
  .warnbox p::before { content: "⚠ "; color: var(--warning-color, #ffa600); }
  .roombar .wmark { color: var(--warning-color, #ffa600); }
  :host { --vcc-wall: color-mix(in srgb, #c8b6a0 70%, var(--card-background-color, #fff));
    --vcc-inside: color-mix(in srgb, #f6eadb 55%, var(--card-background-color, #fff));
    --vcc-ground: color-mix(in srgb, #7aa364 70%, var(--card-background-color, #fff)); }
  .housebar { display: flex; gap: 10px; padding: 10px 12px; background: var(--primary-background-color);
    border-bottom: 1px solid var(--vcc-line); }
  .housebar .item { flex: 1; text-align: center; min-width: 0; }
  .housebar .item .v { font-size: 13px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .housebar .item .v.hot { color: var(--vcc-room); }
  .housebar .item .l { font-size: 11px; color: var(--vcc-muted); margin-top: 1px; }
  .housebar .sep { width: 1px; background: var(--vcc-line); }
  .shell { display: block; }
  .roombar { position: sticky; top: 0; z-index: 3; display: flex; flex-direction: column; gap: 8px; padding: 10px 12px;
    background: var(--primary-background-color); border-bottom: 1px solid var(--vcc-line); }
  @media (min-width: 860px) {
    .shell { display: flex; align-items: flex-start; gap: 16px; max-width: 1200px; margin: 0 auto; padding: 0 16px; }
    .shell .roombar { flex: 0 0 300px; position: sticky; top: 66px; border-bottom: none; border-radius: 14px; padding: 10px; }
    .shell main { flex: 1; min-width: 0; margin: 0; padding: 16px 0 84px; }
  }
  .roombar button { font: inherit; display: flex; align-items: center; gap: 12px; text-align: left;
    padding: 12px 14px; border-radius: 14px; border: 1px solid var(--vcc-line); background: var(--card-background-color);
    color: var(--primary-text-color); cursor: pointer; width: 100%; }
  .roombar .roomicon { flex: none; width: 38px; height: 38px; border-radius: 50%; display: flex; align-items: center;
    justify-content: center; background: var(--vcc-line); color: var(--vcc-muted); }
  .roombar .roomicon.hot { background: var(--vcc-low); color: var(--vcc-room); }
  .roombar .roomicon .ic { width: 20px; height: 20px; }
  .roombar .roominfo { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .roombar .roominfo b { font-weight: 500; font-size: 14px; }
  .roombar .roomsub { font-size: 12px; color: var(--vcc-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .roombar .roomtemp { flex: none; font-size: 16px; font-weight: 500; text-align: right; }
  .roombar .roomtemp .roomarrow { display: block; font-size: 11px; font-weight: 400; color: var(--vcc-muted); }
  .roombar button:hover { border-color: var(--primary-color, #03a9f4); }
  .roombar button[aria-selected="true"] { border-color: var(--primary-color, #03a9f4); box-shadow: inset 0 0 0 1px var(--primary-color, #03a9f4);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 10%, var(--card-background-color, #fff)); }
  svg.scene { display: block; width: 100%; height: auto; border-radius: 10px; }
  svg.scene .wave { animation: vcc-rise 2.4s ease-in-out infinite; opacity: 0; }
  @keyframes vcc-rise { 0% { opacity: 0; transform: translateY(6px); } 40% { opacity: .9; } 100% { opacity: 0; transform: translateY(-10px); } }
  @media (prefers-reduced-motion: reduce) { svg.scene .wave { animation: none; opacity: .7; } }
  svg .lab { fill: var(--primary-text-color); paint-order: stroke; stroke: var(--card-background-color, #fff); stroke-width: 3px; stroke-linejoin: round; }
  svg .link { stroke: #000; }
  .rcards { margin-top: 12px; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); }
  .rcards .big.many { font-size: 20px; }
  .legend.static span { display: inline-flex; align-items: center; gap: 4px; }
  svg.losschart { display: block; width: 100%; height: auto; margin-top: 6px; }
  svg.losschart text { font-size: 11px; fill: var(--vcc-muted); }
  svg.losschart .ll { font-size: 12px; font-weight: 500; paint-order: stroke; stroke: var(--card-background-color, #fff); stroke-width: 3px; }
  ul.checks { margin: 0 0 10px; padding: 0; list-style: none; }
  ul.checks li { position: relative; padding: 4px 0 4px 24px; line-height: 1.45; }
  ul.checks li::before { content: "✓"; position: absolute; left: 4px; color: var(--vcc-delivered); font-weight: 600; }
  .leadcards { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px; margin-bottom: 8px; }
  .leadcard { display: grid; grid-template-columns: auto 1fr; column-gap: 10px; align-items: center; }
  .leadcard svg { grid-row: span 4; }
  .leadcard h3, .leadcard .big, .leadcard .sub, .leadcard .pips { grid-column: 2; }
  .leadcard .big { font-size: 24px; white-space: nowrap; }
  .pips { display: flex; gap: 4px; margin-top: 6px; }
  .pips i { width: 14px; height: 6px; border-radius: 3px; background: var(--vcc-line); }
  .pips i.on { background: var(--vcc-delivered); }
  .pbar { display: inline-block; width: 70px; height: 8px; border-radius: 4px; background: var(--vcc-line); vertical-align: middle; margin-right: 6px; overflow: hidden; }
  .pbar div { height: 100%; border-radius: 4px; background: var(--vcc-delivered); }
  .stscale { position: relative; height: 34px; margin: 26px 0 22px; border-radius: 8px; overflow: visible; }
  .stscale .z { position: absolute; top: 0; bottom: 0; display: flex; align-items: center; justify-content: center; overflow: hidden;
    font-size: 12px; color: var(--primary-text-color); border-right: 1px solid var(--card-background-color, #fff); }
  .stscale .z:first-child { border-radius: 8px 0 0 8px; } .stscale .z:last-of-type { border-radius: 0 8px 8px 0; }
  .stscale .z span { white-space: nowrap; padding: 0 2px; }
  .stscale .tick { position: absolute; top: 38px; transform: translateX(-50%); font-size: 11px; color: var(--vcc-muted); }
  .stscale .mark { position: absolute; top: -6px; bottom: -6px; width: 0; border-left: 2px solid var(--vcc-room); display: block; }
  .stscale .mark span { position: absolute; top: -18px; transform: translateX(-50%); font-size: 11px; white-space: nowrap; color: var(--vcc-room); font-weight: 500; }
  .stscale .mark.tgt { border-left-color: var(--vcc-target); }
  .stscale .mark.tgt span { color: var(--vcc-target); top: auto; bottom: -20px; }
  .pwbars { margin: 6px 0 10px; }
  .pw { display: grid; grid-template-columns: 64px 1fr 44px; gap: 8px; align-items: center; font-size: 12px; margin: 3px 0; }
  .pw .t { height: 12px; border-radius: 6px; background: var(--vcc-line); overflow: hidden; }
  .pw .t span { display: block; height: 100%; border-radius: 6px; transition: width .2s; }
  .pw em { font-style: normal; text-align: right; font-variant-numeric: tabular-nums; }
  .pwbars .err { color: var(--error-color, #db4437); font-size: 12px; }
  .mix { display: flex; height: 18px; border-radius: 6px; overflow: hidden; margin-top: 8px; font-size: 11px; }
  .mix span { display: flex; align-items: center; justify-content: center; white-space: nowrap; overflow: hidden; transition: flex-basis .2s; }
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
    this._hidden = new Set();
    this._pin = null;
    this._rowLimit = 200;
    this._all = {};
    this._areas = [];
    this._cvRooms = null;
    this._house = null;
    this._houseDraft = null;
    try { this._room = localStorage.getItem("vcc-panel-room"); } catch (e) { this._room = null; }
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
      await this._loadHeaters();
      let saved = null;
      try { saved = localStorage.getItem("vcc-panel-entry"); } catch (e) { /* private mode */ }
      const inRoom = this._rooms().find((r) => r.key === this._room)?.heaters || [];
      const pick = this._heaters.find((h) => h.entry_id === saved && (!inRoom.length || inRoom.includes(h)))
        || inRoom[0] || (this._heaters.length === 1 ? this._heaters[0] : null);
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
    if (this._tab === "path") this._loadRoomPath();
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
      if (others.length) {
        await Promise.all(others.map(async (h) => {
          try { this._all[h.entry_id] = await this._hass.callWS({ type: `${DOMAIN}/panel/state`, entry_id: h.entry_id }); }
          catch (err) { this._all[h.entry_id] = { error: err.message || String(err) }; }
        }));
      }
      await this._loadCvOverview();
      if (!this._editing()) this._render();
    };
    clearInterval(this._allTimer);
    this._allTimer = setInterval(load, 30000);
    load();
  }

  // Phase 5's CV-overzicht: per-room demand now, expected over the coming
  // hour, and share of the house's current total (panel_data.rooms_overview).
  async _loadCvOverview() {
    try { this._cvRooms = (await this._hass.callWS({ type: `${DOMAIN}/panel/rooms` })).rooms; }
    catch (err) { this._cvRooms = { error: err.message || String(err) }; }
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
    const chips = [1, 4, 6, 12, 24].map((h) =>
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
    this._loadHouse();
  }

  async _loadHouse() {
    try {
      this._house = await this._hass.callWS({ type: `${DOMAIN}/panel/house` });
      this._houseDraft = null;
    } catch (err) {
      this._house = { error: err.message || String(err) };
    }
    this._render();
  }

  _houseDraftGet() {
    if (!this._houseDraft) {
      const h = this._house || {};
      this._houseDraft = { outdoor_weather: h.outdoor_weather || "", outdoor_sensor: h.outdoor_sensor || "",
        max_power_watts: h.max_power_watts != null ? String(h.max_power_watts) : "", saving: false };
    }
    return this._houseDraft;
  }

  async _saveHouse(what) {
    const d = this._houseDraftGet();
    d.saving = true;
    this._render();
    this._notice = null;
    try {
      this._house = await this._hass.callWS({ type: `${DOMAIN}/panel/set_house`,
        outdoor_weather: d.outdoor_weather || null, outdoor_sensor: d.outdoor_sensor || null,
        max_power_watts: d.max_power_watts === "" ? null : Number(d.max_power_watts) });
      this._houseDraft = null;
      this._notice = { text: T`${what}.` };
    } catch (err) {
      this._notice = { text: T`Niet opgeslagen: ${err.message || String(err)}`, error: true };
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
        this._notice = { text: payload.type.endsWith("reset_learning") ? t("Geleerde waarden gewist.") : payload.type.endsWith("reset_calibration") ? t("Kalibratie gewist.") : t("Opgeslagen.") };
      }
    } catch (err) {
      const m = err?.code === "sensor_shared" && /^(\S+) is already used by (.+)$/.exec(err.message || "");
      this._notice = m ? { text: T`Niet opgeslagen: ${this._entityName(m[1])} hoort al bij ${m[2]}. Een sensor hoort bij één ruimte; kies een andere sensor of haal hem daar eerst weg.`, error: true }
        : { text: T`Niet opgeslagen: ${err.message || String(err)}`, error: true };
      if (reload && !m) this._sensorDraft = null;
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
    if (id === "path") this._loadRoomPath();
    this._render();
  }

  // The Regelpad tab's own timeline is per heater, by design (each has its own
  // calculation to drill into). For a room with more than one device, this
  // adds a short read-only rollup above it - which devices did what, and
  // when - so a room's control path doesn't look like "pick one device and
  // guess the rest". Loaded on the side; it never touches this._records, the
  // per-device fold/subscribe state that the rest of the path tab relies on.
  async _loadRoomPath() {
    const r = this._curRoom();
    const key = r?.key || "";
    if (!r || r.heaters.length < 2) { this._roomPathKey = ""; this._roomPath = null; return; }
    if (this._roomPathKey === key) return;
    this._roomPathKey = key;
    this._roomPath = null;
    try {
      const lists = await Promise.all(r.heaters.map((h) =>
        this._hass.callWS({ type: `${DOMAIN}/panel/path`, entry_id: h.entry_id, limit: 20 })
          .then((res) => (res.records || []).map((rec) => ({ ...rec, _heater: h.name })))
          .catch(() => [])));
      if (this._roomPathKey !== key) return; // the room changed while this was loading
      this._roomPath = lists.flat().sort((a, b) => new Date(b.time) - new Date(a.time)).slice(0, 20);
    } catch {
      this._roomPath = [];
    }
    this._render();
  }

  // One line of the room rollup: time, which device, and its note or status -
  // no expand-to-calculation (that stays in the device's own Regelpad below).
  _roomPathRow(r) {
    const s = r.state || {};
    const when = new Date(r.time).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const what = r.note
      ? `<b>${esc(noteText(r.note))}</b>${r.user ? ` <span class="muted">${T`door ${esc(r.user)}`}</span>` : ""}`
      : `<b>${stage(s.pending || s.commanded)}</b> · ${esc(statusText(s.status))}`;
    return `<div class="row plain"><span class="when">${when}</span><span class="what">${esc(r._heater)}: ${what}</span></div>`;
  }

  _render() {
    if (this._entry && !this._range.start && this._history && !this._history.error && Date.now() - this._historyAt > 5 * 60 * 1000) {
      this._historyAt = Date.now();
      this._loadHistory();
    }
    const moreTabs = TABS.filter((tb) => !BOTTOM_TABS.includes(tb.id) && tb.id !== "settings");
    const moreOpen = !!this._moreOpen;
    this.shadowRoot.innerHTML = `
      <style>${STYLE}</style>
      <header>
        <button class="menu" title="Menu" aria-label="Menu">☰</button>
        <h1>VCC</h1>
        <button class="gear" data-tab="settings" aria-selected="${this._tab === "settings"}" title="${t("Instellingen")}" aria-label="${t("Instellingen")}">${ICONS.gear}</button>
      </header>
      ${this._houseBar()}
      ${this._tab === "overview" ? this._cvOverviewSection() : ""}
      <div class="shell">${this._roomBar()}<main>${this._body()}</main></div>
      <nav role="tablist" class="bottomnav">
        ${BOTTOM_TABS.map((id) => {
          const tb = TABS.find((x) => x.id === id);
          return `<button role="tab" data-tab="${id}" aria-selected="${id === this._tab}">${ICONS[{ overview: "home", path: "route", learning: "spark" }[id]]}<span>${t(tb.label)}</span></button>`;
        }).join("")}
        <button class="more" data-more aria-expanded="${moreOpen}" aria-haspopup="true">${ICONS.more}<span>${t("Meer")}</span></button>
      </nav>
      ${moreOpen ? `<div class="moremenu">${moreTabs.map((tb) =>
        `<button role="tab" data-tab="${tb.id}" aria-selected="${tb.id === this._tab}">${t(tb.label)}</button>`).join("")}</div>` : ""}`;
    const root = this.shadowRoot;
    root.querySelectorAll("nav button[data-tab], .gear, .moremenu button").forEach((b) => b.addEventListener("click", () => { this._moreOpen = false; this._selectTab(b.dataset.tab); }));
    const moreBtn = root.querySelector("[data-more]");
    if (moreBtn) moreBtn.addEventListener("click", () => { this._moreOpen = !this._moreOpen; this._render(); });
    root.querySelectorAll(".roombar [data-room]").forEach((b) => b.addEventListener("click", () => this._setRoom(b.dataset.room)));
    root.querySelectorAll(".scenewrap").forEach((wrap) => this._wireScene(wrap));
    root.querySelectorAll(".ctl select[data-area]").forEach((sel) => sel.addEventListener("change", () => this._moveRoom(sel.value)));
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
      this._updateVisuals(root);
      root.querySelectorAll(`[data-spec="${el.dataset.spec}"]`).forEach((o) => { if (o !== el) o.value = el.value; });
      root.querySelectorAll(`button[data-save="${el.dataset.spec}"]`).forEach((btn) => { btn.disabled = false; });
      const out = root.querySelector(`[data-show="${el.dataset.spec}"]`);
      if (out) out.textContent = `${el.value}%`;
      this._updateEffects(root);
      const step = root.querySelector("button[data-hsave]");
      if (step) step.disabled = false;
    }));
    root.querySelectorAll("[data-gspec]").forEach((el) => el.addEventListener("input", () => {
      (this._gdrafts ||= {})[el.dataset.gspec] = el.value;
      this._updateVisuals(root);
      root.querySelectorAll(`[data-gspec="${el.dataset.gspec}"]`).forEach((o) => { if (o !== el) o.value = el.value; });
      root.querySelectorAll(`button[data-gsave="${el.dataset.gspec}"]`).forEach((btn) => { btn.disabled = false; });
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
    root.querySelectorAll("[data-house]").forEach((el) => el.addEventListener("change", () => {
      const d = this._houseDraftGet(); d[el.dataset.house] = el.value.trim();
      const label = el.dataset.house === "outdoor_weather" ? t("Huis-weerbron opgeslagen")
        : el.dataset.house === "outdoor_sensor" ? t("Huis-buitensensor opgeslagen")
        : t("Huis-maximum vermogen opgeslagen");
      this._saveHouse(label);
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
    root.querySelectorAll("button.reset-cal").forEach((b) => b.addEventListener("click", () => {
      if (this._confirmCal) { this._confirmCal = false; this._save({ type: `${DOMAIN}/panel/reset_calibration` }, false); }
      else { this._confirmCal = true; this._render(); }
    }));
    const exp = root.querySelector("button.export");
    if (exp) exp.addEventListener("click", () => this._export());
    const expBackup = root.querySelector("button.export-backup");
    if (expBackup) expBackup.addEventListener("click", () => this._exportBackup());
    const impBackup = root.querySelector("button.import-backup");
    const backupFile = root.querySelector("input.backup-file");
    if (impBackup && backupFile) impBackup.addEventListener("click", () => backupFile.click());
    if (backupFile) backupFile.addEventListener("change", () => {
      const file = backupFile.files[0];
      backupFile.value = "";
      if (file) this._importBackup(file);
    });
    root.querySelector(".menu").addEventListener("click", () =>
      this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true })));
  }

  // ---- Rooms: the Home Assistant area of each heater (its VCC device, else its Eurom). ----
  _roomKey(h) { return h.area_id || ""; }

  _rooms() {
    const names = Object.fromEntries((this._areas || []).map((a) => [a.area_id, a.name]));
    const keys = [...new Set(this._heaters.map((h) => this._roomKey(h)))];
    return keys.map((k) => ({ key: k, name: k ? names[k] || k : t("Zonder ruimte"), heaters: this._heaters.filter((h) => this._roomKey(h) === k) }))
      .sort((a, b) => (a.key === "" ? 1 : b.key === "" ? -1 : a.name.localeCompare(b.name)));
  }

  _curRoom() {
    const rooms = this._rooms();
    return rooms.find((r) => r.key === this._room) || rooms.find((r) => r.heaters.some((h) => h.entry_id === this._entry)) || rooms[0];
  }

  _hstate(id) { return id === this._entry ? this._state : this._all[id]; }

  _setRoom(key) {
    this._room = key;
    try { localStorage.setItem("vcc-panel-room", key); } catch (e) { /* private mode */ }
    const r = this._curRoom();
    if (r && r.heaters.length && !r.heaters.some((h) => h.entry_id === this._entry)) this._openHeater(r.heaters[0].entry_id);
    else this._render();
  }

  async _loadHeaters() {
    const res = await this._hass.callWS({ type: `${DOMAIN}/panel/heaters` });
    this._heaters = res.heaters || [];
    this._areas = res.areas || [];
    this._isAdmin = !!res.is_admin;
  }

  // The estimated room temperature from one heater's state.
  _roomOf(s) {
    if (!s || s.error) return null;
    return num(s.decision?.room ?? s.measurement?.room_temperature ?? s.eurom_reading);
  }

  // The learned loss of one heater in % of its High per °C inside-outside, with the start assumption weighed in.
  _qOf(s) {
    const sums = s?.learner?.sums || {};
    let w = 0, wq = 0;
    for (const [k, v] of Object.entries(sums)) if (k !== "none" && v && v[0] > 0) { w += v[0]; wq += v[1]; }
    return { q: (wq + 0.5 * 4) / (w + 0.5), learned: w > 0.05 };
  }

  // The room's heat loss now: per heater its learned share, added up (in % of one heater's full power).
  _roomLoss(hs, room, out) {
    if (room === null || out === null || room <= out) return null;
    const qs = hs.map((x) => this._qOf(x.s));
    // Each heater learned the share it covers; together, as a part of all their full power.
    const q = qs.reduce((a, x) => a + x.q, 0) / qs.length;
    return { q, pct: q * (room - out), learned: qs.some((x) => x.learned) };
  }

  // Warnings from the integration (measurement.warnings): codes, or objects with a code.
  _warnList(s) {
    const w = s && !s.error ? s.measurement?.warnings : null;
    return Array.isArray(w) ? w.map((x) => (typeof x === "string" ? { code: x } : x || {})).filter((x) => x.code) : [];
  }

  _warnText(x) {
    const ent = x.entity_id ? (this._hass?.states?.[x.entity_id]?.attributes?.friendly_name || x.entity_id) : null;
    switch (x.code) {
      case "room_sensor_unavailable": return ent ? T`De kamersensor "${ent}" is onbeschikbaar of weg. VCC rekent nu met de kachelmeting min te warm gemeten, tot de sensor terug is.`
        : t("Een kamersensor is onbeschikbaar of weg. VCC rekent nu met de kachelmeting min te warm gemeten, tot de sensor terug is.");
      case "sensor_shared": return ent ? T`De kamersensor "${ent}" zit ook bij een andere kachel in een andere ruimte. Een sensor hoort bij één ruimte; haal hem bij een van beide weg.`
        : t("Een kamersensor zit ook bij een andere kachel in een andere ruimte. Een sensor hoort bij één ruimte; haal hem bij een van beide weg.");
      case "room_sensor_missing": return T`De kamersensor "${ent}" geeft nu geen waarde. VCC rekent met de andere sensoren, of met de kachelmeting als er geen andere is.`;
      case "reads_too_warm_often": return t("De kachel meet vaak veel te warm: het vangnet greep in of de correctie zat aan de grens. Plaats een tweede sensor in de kamer, op ooghoogte en uit de buurt van de kachel; dan regelt VCC op die sensor.");
      case "learned_reads_too_warm": return T`VCC heeft geleerd dat de kachel op ${stage(x.stage)} ${fmt(x.learned, 1, " °C")} te warm meet, meer dan het maximum van ${fmt(x.maximum, 1, " °C")}. VCC trekt hooguit het maximum af, dus de kamer kan kouder blijven dan het doel. Een vaste tweede sensor lost dat op.`;
      case "safety_net_active": return t("Het vangnet is nu actief: de kachelmeting zit al op het doel, dus VCC bouwt de correctie af en gaat uit van de kachelmeting.");
      default: return x.message ? String(x.message) : T`Melding: ${x.code}`;
    }
  }

  _warnBox(items) {
    if (!items.length) return "";
    return `<div class="warnbox" role="status">${items.map(({ name, x }) => `<p>${name ? `<b>${esc(name)}:</b> ` : ""}${esc(this._warnText(x))}</p>`).join("")}</div>`;
  }

  // One line of house-wide info: how many rooms are on target, which room is heating now.
  _houseBar() {
    const rooms = this._rooms();
    if (rooms.length < 2) return "";
    const info = rooms.map((r) => {
      const st = r.heaters.map((h) => this._hstate(h.entry_id)).filter((s) => s && !s.error);
      const temps = st.map((s) => this._roomOf(s)).filter((v) => v !== null);
      const avg = temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : null;
      const targets = st.map((s) => num(s.target)).filter((v) => v !== null);
      const target = targets.length ? targets.reduce((a, b) => a + b, 0) / targets.length : null;
      const heating = st.some((s) => s.actual_power && s.actual_power !== "off");
      const onTarget = avg !== null && target !== null && Math.abs(avg - target) <= 0.3;
      return { name: r.name, heating, onTarget };
    });
    const onTargetCount = info.filter((r) => r.onTarget).length;
    const heatingNow = info.filter((r) => r.heating);
    return `<div class="housebar">
      <div class="item"><div class="v">${onTargetCount} / ${info.length}</div><div class="l">${t("kamers op doel")}</div></div>
      <div class="sep"></div>
      <div class="item"><div class="v${heatingNow.length ? " hot" : ""}">${heatingNow.length ? esc(heatingNow.map((r) => r.name).join(", ")) : t("Geen")}</div>
        <div class="l">${t("verwarmt nu")}</div></div>
    </div>`;
  }

  // Phase 5's CV-overzicht: warmtevraag en aandeel per ruimte, geen regeling
  // - alleen de huidige en de over een uur verwachte vraag (panel/rooms).
  _cvOverviewSection() {
    const rooms = this._cvRooms;
    if (!Array.isArray(rooms) || rooms.length < 2) return "";
    const rows = rooms.map((r) => {
      const demand = r.demand_percent;
      const expected = r.expected_demand_percent;
      return `<div class="row plain">
        <span class="what"><b>${esc(r.name)}</b></span>
        <span class="roomtemp">${demand == null ? "–" : fmt(demand, 0, "%")}
          ${expected != null ? `<span class="roomarrow">${T`→ ${fmt(expected, 0, "%")} over 1 uur`}</span>` : ""}
        </span>
        <span class="sub">${T`${fmt(r.share_percent, 0, "%")} van de totale vraag nu`}</span>
      </div>`;
    }).join("");
    return this._sec("cvoverview", t("CV-overzicht"), rows,
      t("Warmtevraag en aandeel per ruimte, nu en over een uur"), true, "cvoverview");
  }

  // The bar with every room: always visible, one click to switch.
  _roomBar() {
    const rooms = this._rooms();
    if (rooms.length < 2 && !rooms.some((r) => r.key)) return "";
    const cur = this._curRoom();
    return `<div class="roombar" role="tablist" aria-label="${t("Ruimtes")}">${rooms.map((r) => {
      const st = r.heaters.map((h) => this._hstate(h.entry_id)).filter((s) => s && !s.error);
      const temps = st.map((s) => this._roomOf(s)).filter((v) => v !== null);
      const avg = temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : null;
      const targets = st.map((s) => num(s.target)).filter((v) => v !== null);
      const target = targets.length ? targets.reduce((a, b) => a + b, 0) / targets.length : null;
      const on = st.map((s) => s.actual_power).filter((p) => p && p !== "off");
      const top = on.reduce((a, p) => ((STAGE_PCT[p] ?? 0) > (STAGE_PCT[a] ?? 0) ? p : a), "off");
      const warn = st.some((s) => this._warnList(s).some((w) => w.code !== "safety_net_active"));
      const heating = top !== "off";
      const tooWarm = !heating && avg !== null && target !== null && avg > target + 0.3;
      const icon = heating ? ICONS.flame : tooWarm ? ICONS.snow : ICONS.moon;
      const status = heating ? T`${t("Verwarmt")}, ${stage(top)}${r.heaters.length > 1 ? " · " + T`${r.heaters.length} kachels` : ""}`
        : tooWarm ? t("Te warm, kachel uit") : t("Op doel, kachel uit");
      return `<button role="tab" data-room="${esc(r.key)}" aria-selected="${r.key === cur?.key}">
        <span class="roomicon ${heating ? "hot" : ""}">${icon}</span>
        <span class="roominfo"><b>${esc(r.name)}${warn ? ` <span class="wmark" title="${t("Er is een melding")}">⚠</span>` : ""}</b>
          <span class="roomsub">${status}</span></span>
        <span class="roomtemp">${avg === null ? "–" : fmt(avg, 1, "°")}<span class="roomarrow">→ ${target === null ? "–" : fmt(target, 1, "°")}</span></span></button>`;
    }).join("")}</div>`;
  }

  // A small cutaway of the room: its heaters, how much each reads too warm, the room and outside.
  _roomView(r) {
    const hs = r.heaters.map((h) => ({ h, s: this._hstate(h.entry_id) })).filter((x) => x.s && !x.s.error);
    if (!hs.length) return "";
    const temps = hs.map((x) => this._roomOf(x.s)).filter((v) => v !== null);
    const room = temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : null;
    const main = hs.find((x) => x.h.entry_id === this._entry) || hs[0];
    const target = num(main.s.target);
    const out = num(hs.map((x) => x.s.measurement?.outdoor_temperature).find((v) => v != null));
    const off = hs.every((x) => x.s.mode === "off");
    const gap = room !== null && target !== null ? target - room : null;
    const P = (x) => num(x.s.powers?.[x.s.actual_power]) ?? STAGE_PCT[x.s.actual_power] ?? 0;
    const hasSensor = this._roomSensors(hs).some((x) => x.include && x.weight > 0 && x.available);
    const cards = `<div class="grid rcards">
      <div class="card layer-measure"><h3>${hasSensor ? t("Kamer, actueel") : t("Kamer, geschat")}</h3><div class="big">${fmt(room, 1, " °C")}</div>
        <div class="sub">${hasSensor ? t("gewogen waarde van de kamersensoren") : hs.length > 1 ? T`gemiddelde van ${hs.length} kachels` : t("kachelmeting min te warm gemeten")}</div></div>
      <div class="card layer-measure"><h3>${t("Doel")}</h3><div class="big">${off ? t("uit") : fmt(target, 1, " °C")}</div>
        <div class="sub">${gap === null || off ? "" : gap > 0.2 ? T`${fmt(gap, 1, " °C")} te koud` : gap < -0.2 ? T`${fmt(-gap, 1, " °C")} te warm` : t("op doel")}</div></div>
      <div class="card layer-execute"><h3>${hs.length > 1 ? t("Kachels") : t("Stand")}</h3><div class="big${hs.length > 1 ? " many" : ""}">${hs.map((x) => stage(x.s.actual_power)).join(" + ")}</div>
        <div class="sub">${T`${fmt(hs.reduce((a, x) => a + P(x), 0) / hs.length, 0, "%")} van vol vermogen`}</div></div>
      <div class="card layer-effect"><h3>${t("Buiten")}</h3><div class="big">${fmt(out, 1, " °C")}</div>
        <div class="sub">${out === null || room === null ? t("geen buitentemperatuur") : T`${fmt(room - out, 1, " °C")} kouder dan binnen`}</div>
        ${(() => { const L = this._roomLoss(hs, room, out); return L ? `<div class="sub">${hs.length > 1 ? T`De kachels nemen nu samen ongeveer ${fmt(L.pct, 0, "%")} van hun volle vermogen op` : T`De kachel neemt nu ongeveer ${fmt(L.pct, 0, "%")} van vol vermogen op`} (${T`${fmt(L.q, 1)} %/°C`}, ${L.learned ? t("geleerd") : t("nog de startaanname")}).</div>` : ""; })()}</div></div>`;
    const sum = [fmt(room, 1, " °C"), off ? t("uit") : T`doel ${fmt(target, 1, " °C")}`, hs.map((x) => `${x.h.name}: ${stage(x.s.actual_power)}`).join(", ")].join(" · ");
    const warns = hs.flatMap((x) => this._warnList(x.s).map((w) => ({ name: hs.length > 1 ? x.h.name : "", x: w })));
    const told = new Set(warns.filter((w) => w.x.code === "room_sensor_unavailable").flatMap((w) => [w.x.entity_id, ...(w.x.sensors || [])]));
    this._roomSensors(hs).filter((x) => x.include && x.weight > 0 && !x.available && !told.has(x.entity_id))
      .forEach((x) => warns.push({ name: hs.length > 1 ? x.heaters.join(", ") : "", x: { code: "room_sensor_missing", entity_id: x.entity_id } }));
    return this._sec("room", esc(r.name), this._warnBox(warns) + this._sceneSvg(hs, room, target, out) + cards
      + `<p class="muted" style="font-size:12px;margin:8px 0 0">${t("Te warm gemeten: de meter zit in de kachel zelf. Als de kachel stookt, voelt die meter de kachel en geeft hij meer aan dan de kamer echt is. VCC trekt dat eraf.")}</p>`, sum, true, "roomsec");
  }

  // The room picture's icon for one heater: a fan-mode Eurom tower, a wall
  // thermostat (setpoint) or one or more radiator valves (cv_zone), so the
  // three kinds of device read apart at a glance. See
  // docs/dashboard-richtlijnen.md §5.
  // Every icon returns { waves, body, cy }: cy is the point on the device, in scene
  // coordinates, where the connecting line to the room circle should touch it and
  // where its "− lead" correction label sits, so the line actually meets the icon
  // instead of floating at a fixed height that only happens to suit the Eurom tower.
  _heaterIcon(kind, kx, ky, hhW, hh, s, i, waveN, st) {
    if (kind === "setpoint") return this._thermostatIcon(kx, ky, hhW, hh, s, i);
    if (kind === "cv_zone") return this._valveIcon(kx, ky, hhW, hh, s, i);
    let w = "";
    for (let j = 0; j < (waveN[st] ?? 0) * 3; j++) {
      const cx = kx + hhW * (0.2 + (j % 3) * 0.3);
      w += `<path class="wave" pointer-events="none" style="animation-delay:${((j + i) * 0.37).toFixed(2)}s" d="M${cx} ${ky - 8} q 5 -7 0 -14 q -5 -7 0 -14" fill="none" stroke="var(--vcc-room)" stroke-width="2.2" stroke-linecap="round"/>`;
    }
    const dots = ["low", "medium", "high"].map((d, k) => `<circle cx="${kx + hhW / 2 - 9 + k * 9}" cy="${ky + 48}" r="2.6" fill="${(waveN[st] ?? 0) > k ? "var(--vcc-room)" : "#5a5f66"}"/>`).join("");
    const body = `<rect x="${kx}" y="${ky}" width="${hhW}" height="${hh}" rx="7" fill="#3b4048"/>
        ${[0, 1, 2, 3].map((j) => `<rect x="${kx + 6}" y="${ky + 60 + j * ((hh - 70) / 4)}" width="${hhW - 12}" height="2.5" rx="1" fill="#2a2e34"/>`).join("")}
        <rect x="${kx + 4}" y="${ky + 8}" width="${hhW - 8}" height="30" rx="3" fill="#101317"/>
        <text x="${kx + hhW / 2}" y="${ky + 29}" text-anchor="middle" font-size="16" font-weight="600" fill="#ffb07c">${s.eurom_reading == null ? "–" : Math.round(s.eurom_reading)}°</text>${dots}`;
    return { waves: w, body, cy: ky + 22 };
  }

  // A round wall thermostat (CV-thermostaat / setpoint backend): mounted flush on the
  // wall behind the devices, like a real one — no floor stand, no pole, since a wall
  // thermostat doesn't stand on anything. The target temperature sits in the dial; a
  // flame shows when it's calling for heat.
  _thermostatIcon(kx, ky, hhW, hh, s, i) {
    const r = Math.min(hhW, hh) * 0.3, cx = kx + hhW / 2, cyC = ky + hh * 0.3;
    const on = !!s.heating_on;
    let w = "";
    if (on) {
      for (let j = 0; j < 3; j++) {
        w += `<path class="wave" pointer-events="none" style="animation-delay:${((j + i) * 0.37).toFixed(2)}s" d="M${cx - r * 0.5 + j * r * 0.5} ${cyC - r - 6} q 5 -7 0 -14 q -5 -7 0 -14" fill="none" stroke="#e8722c" stroke-width="2.2" stroke-linecap="round"/>`;
      }
    }
    // A small square plate behind the dial, flush against the wall.
    const body = `<rect x="${cx - r - 5}" y="${cyC - r - 5}" width="${2 * r + 10}" height="${2 * r + 10}" rx="5" fill="#d8d4c8"/>
        <circle cx="${cx}" cy="${cyC}" r="${r}" fill="#f4f0e8" stroke="#8a8378" stroke-width="2"/>
        <circle cx="${cx}" cy="${cyC}" r="${r - 5}" fill="${on ? "#fde3cf" : "#ece7dc"}"/>
        <text x="${cx}" y="${cyC + r * 0.3}" text-anchor="middle" font-size="${Math.max(10, r * 0.55)}" font-weight="600" fill="${on ? "#c0552a" : "#55504a"}">${s.target == null ? "–" : Math.round(s.target)}°</text>`;
    return { waves: w, body, cy: cyC };
  }

  // A radiator valve (cv_zone backend): a radiator with a valve knob above it (target
  // inside the knob, like the wall thermostat, so nothing crowds the fins), and a fill
  // level plus percentage for how hard it's heating right now (the same learned/band
  // power share the Eurom tower shows as Low/Medium/High dots, but a zone has no fan
  // stages of its own, so it is shown as a percentage instead). A zone of several
  // valves draws one of these per valve, side by side (see _sceneSvg's `slots`).
  _valveIcon(kx, ky, hhW, hh, s, i) {
    const on = !!s.heating_on;
    const pct = num(s.band?.percent);
    const kr = Math.min(16, hhW * 0.28);
    const kcy = ky + kr + 2, top = kcy + kr + 8;
    const rx = kx + 4, rw = hhW - 8, fullH = ky + hh - 14 - top;
    const kcx = rx + rw / 2;
    let w = "";
    if (on) {
      for (let j = 0; j < 3; j++) {
        const cx = rx + rw * (0.2 + j * 0.3);
        w += `<path class="wave" pointer-events="none" style="animation-delay:${((j + i) * 0.37).toFixed(2)}s" d="M${cx} ${kcy - kr - 6} q 5 -7 0 -14 q -5 -7 0 -14" fill="none" stroke="#e8722c" stroke-width="2" stroke-linecap="round"/>`;
      }
    }
    const fins = [0, 1, 2, 3, 4].map((j) => `<rect x="${rx + 4 + j * (rw - 8) / 5}" y="${top}" width="${(rw - 8) / 5 - 3}" height="${fullH}" rx="2" fill="${on ? "#d8754a" : "#8d9096"}"/>`).join("");
    const frac = pct === null ? 0 : Math.max(0, Math.min(100, pct)) / 100;
    const fillH = fullH * frac;
    const fill = frac <= 0 ? "" : `<rect x="${rx}" y="${top + fullH - fillH}" width="${rw}" height="${fillH}" rx="4" fill="#e8722c" fill-opacity=".45"/>`;
    const body = `<rect x="${rx}" y="${top}" width="${rw}" height="${fullH}" rx="4" fill="${on ? "#c45a30" : "#6b6e73"}"/>${fins}${fill}
        <circle cx="${kcx}" cy="${kcy}" r="${kr}" fill="#f4f0e8" stroke="#8a8378" stroke-width="2"/>
        <circle cx="${kcx}" cy="${kcy}" r="${kr - 4}" fill="${on ? "#fde3cf" : "#ece7dc"}"/>
        <text x="${kcx}" y="${kcy + kr * 0.35}" text-anchor="middle" font-size="${Math.min(11, kr * 0.75)}" font-weight="600" fill="${on ? "#c0552a" : "#55504a"}">${s.target == null ? "–" : Math.round(s.target)}°</text>
        ${pct === null ? "" : `<text x="${kx + hhW / 2}" y="${ky + hh - 2}" text-anchor="middle" font-size="10" font-weight="600" fill="var(--secondary-text-color)">${fmt(pct, 0, "%")}</text>`}`;
    return { waves: w, body, cy: kcy };
  }

  _sceneSvg(hs, room, target, out) {
    const W = this._chartWidth(), narrow = W < 600, H = narrow ? 230 : 270;
    const hour = new Date().getHours(), night = hour < 7 || hour >= 21;
    const sky = night ? ["#1d2a44", "#3a4b6b"] : ["#8ec5ea", "#d7ecf8"];
    const gy = H - 30, hx = narrow ? 8 : W * 0.04, hw = narrow ? W * 0.76 : W * 0.68;
    const top = H * 0.3, ridge = H * 0.05, wt = 12;
    const ix = hx + wt, iw = hw - 2 * wt, iy = top + wt, ih = gy - iy;
    const ox = hx + hw + (W - hx - hw) / 2;
    // A cv_zone entry with several valves draws one radiator per valve, side by side,
    // instead of one radiator with a "×N" badge: the house has width to spare, and a
    // badge reads less clearly than just showing the valves that are actually there.
    // A cv_zone valve has no name of its own in panel data (only the zone entry
    // does), so every valve's label would otherwise read the same. Fall back to
    // the shared zone name only when the valve's own entity can't be found.
    const valveName = (entityId, fallback) => (entityId && this._hass?.states?.[entityId]?.attributes?.friendly_name) || fallback;
    const slots = [];
    hs.forEach((x, hIdx) => {
      const zc = x.s.backend_kind === "cv_zone" ? Math.max(1, x.s.zone_count || 1) : 1;
      for (let j = 0; j < zc; j++) {
        const valveEntity = zc > 1 ? (x.s.zone_entities || [])[j] : null;
        slots.push({ x, hIdx, name: valveEntity ? valveName(valveEntity, x.h.name) : x.h.name });
      }
    });
    // Icon size comes from the distinct heaters, not the expanded slot count: adding a
    // second or third valve to a zone fits more icons in by spacing them closer, not by
    // shrinking them.
    const n = slots.length, hhH = Math.min(ih * 0.72, 150), hhW = Math.max(30, Math.min(56, iw * 0.09 * Math.max(1, n / Math.max(1, hs.length))));
    const sx = ix + iw * (narrow ? 0.82 : 0.74), sy = iy + ih * 0.36, sr = narrow ? 22 : 28;
    const waveN = { off: 0, low: 1, medium: 2, high: 3 };
    // Slot each heater gets for its own name label, so neighbouring names don't run into
    // each other: truncated to fit rather than left to overlap.
    const slot = (narrow ? 0.6 : 0.5) / Math.max(1, n) * iw;
    // Heaters (and, within a cv_zone, valves) in the same room often share a name
    // prefix ("Virtual Mock Eurom kachel", "Mock kraan woonkamer 1", "... 2", ...):
    // drop the common words so a tight label still tells them apart, rather than
    // truncating all of them down to the same prefix.
    const words = slots.map((sl) => sl.name.split(" "));
    let common = 0;
    if (words.length > 1) {
      while (words.every((w) => w[common] !== undefined && w[common] === words[0][common])) common++;
    }
    const shortName = (name) => { const w = name.split(" "); return w.length > common ? w.slice(common).join(" ") : name; };
    const fitName = (name, px, size) => {
      const max = Math.max(1, Math.floor(px / (size * 0.56)));
      return name.length > max ? `${name.slice(0, Math.max(1, max - 1))}…` : name;
    };
    // Every heater line is its own smooth curve, as before, but they all end at exactly
    // the same point beside the room circle, so they still converge into one visible
    // stroke there, like a river delta, rather than meeting at hard right angles.
    const endX = sx - sr - 5, endY = sy;
    let heaters = "", drops = "";
    const halo = (d) => `<path pointer-events="none" d="${d}" fill="none" stroke="var(--card-background-color, #fff)" stroke-opacity=".8" stroke-width="3.4"/>`;
    const wire = (d) => `<path pointer-events="none" class="link" d="${d}" fill="none" stroke-width="1.4"/>`;
    slots.forEach(({ x, hIdx, name }, i) => {
      const s = x.s, st = s.actual_power || "off", lead = num(s.measurement?.lead ?? s.decision?.lead);
      // The staggered-height offset alternates by heater, not by slot: two valves of
      // the same zone are the same physical device and must stay the same height.
      const kx = ix + iw * (narrow ? 0.04 + i * (0.6 / Math.max(1, n)) : 0.06 + i * (0.5 / Math.max(1, n))), ky = gy - hhH * (1 - (hIdx % 2) * 0.06);
      const hh = gy - ky;
      const { waves: w, body, cy: ly } = this._heaterIcon(s.backend_kind || "stage", kx, ky, hhW, hh, s, i, waveN, st);
      if (room !== null) {
        const startX = kx + hhW + 5, midX = (startX + endX) / 2;
        const d = `M${startX} ${ly} C ${midX} ${ly}, ${midX} ${endY}, ${endX} ${endY}`;
        drops += halo(d) + wire(d);
      }
      heaters += `<g class="hit" data-tip="h${hIdx}" tabindex="0">${w}${body}
        ${lead === null || Math.abs(lead) < 0.05 ? "" : `<text class="lab" x="${kx + hhW + 6}" y="${ly - 8}" font-size="${narrow ? 11 : 13}">− ${fmt(lead, 1, narrow ? "°" : " °C")}</text>`}
        ${narrow ? "" : `<text class="lab" x="${kx + hhW / 2}" y="${gy + 18}" text-anchor="middle" font-size="12">${esc(fitName(shortName(name), slot, 12))}</text>`}</g>`;
    });
    heaters = drops + heaters;
    // Room sensors are no longer drawn as separate bubbles: the room circle below shows
    // the weighted result, and the hover on it lists every sensor with its weight.
    const live = this._roomSensors(hs).filter((x) => x.include && x.weight > 0 && x.available);
    const hasSensor = live.length > 0;
    const nArrows = out === null || room === null ? 2 : Math.max(2, Math.min(5, Math.round((room - out) / 4)));
    const L = this._roomLoss(hs, room, out);
    const sw = L ? Math.max(2, Math.min(6, 1.5 + L.pct / 25)) : 2.6;  // thicker arrows for more heat flowing out
    let loss = "";
    for (let i = 0; i < nArrows; i++) { const y = iy + ih * (0.12 + i * (0.5 / Math.max(1, nArrows - 1))); loss += `<path d="M${hx + hw - 3} ${y} h ${narrow ? 10 : 24}" stroke="#7c9cbf" stroke-width="${sw.toFixed(1)}" stroke-linecap="round" marker-end="url(#vcc-ar)"/>`; }
    // The arrows carry no number: it isn't a pure heat-loss figure. The power behind it
    // sits with the heater(s) instead, as "opgenomen vermogen" (power drawn).
    let power = "";
    if (L) {
      const px = ix + 8, py = iy + (narrow ? 20 : 22);
      power = `<g class="hit" data-tip="power" tabindex="0"><rect x="${px - 4}" y="${py - 15}" width="${narrow ? 96 : 118}" height="22" fill="transparent"/>
        <text class="lab" x="${px}" y="${py}" font-size="${narrow ? 10 : 12}">${t("opgenomen vermogen")} <tspan font-weight="600">${fmt(L.pct, 0, "%")}</tspan></text></g>`;
    }
    const sun = night ? `<circle cx="${ox}" cy="${H * 0.14}" r="13" fill="#f3efe0"/><circle cx="${ox + 6}" cy="${H * 0.14 - 4}" r="11" fill="${sky[0]}"/>` : `<circle cx="${ox}" cy="${H * 0.14}" r="16" fill="#ffd166"/>`;
    const ph = narrow ? gy - top + 10 : 74;
    this._tips = this._sceneTips(hs, live, room, target, out, L, hasSensor);
    return `<div class="scenewrap"><svg class="scene" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${t("Doorsnede van de kamer met kachels, kamertemperatuur en buiten")}">
      <defs><linearGradient id="vcc-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient>
        <marker id="vcc-ar" viewBox="0 0 10 10" refX="6" refY="5" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" orient="auto"><path d="M0 0 L10 5 L0 10z" fill="#7c9cbf"/></marker></defs>
      <rect width="${W}" height="${H}" fill="url(#vcc-sky)"/>${sun}
      <rect y="${gy}" width="${W}" height="${H - gy}" fill="var(--vcc-ground)"/>
      <path d="M${hx - 10} ${top + 2} L${hx + hw / 2} ${ridge} L${hx + hw + 10} ${top + 2}z" fill="#8b5a45"/>
      <rect x="${hx}" y="${top}" width="${hw}" height="${gy - top}" fill="var(--vcc-wall)"/>
      <rect x="${ix}" y="${iy}" width="${iw}" height="${ih}" fill="var(--vcc-inside)"/>
      ${loss}${power}${heaters}
      ${room === null ? "" : `<g class="hit" data-tip="room" tabindex="0"><circle cx="${sx}" cy="${sy}" r="${sr}" fill="var(--card-background-color)" stroke="var(--vcc-room)" stroke-width="3" stroke-dasharray="5 4"/>
        <text x="${sx}" y="${sy + 5}" text-anchor="middle" font-size="${narrow ? 14 : 17}" font-weight="600" fill="var(--vcc-room)">${fmt(room, 1)}</text>
        <text class="lab" x="${sx}" y="${sy + sr + 16}" text-anchor="middle" font-size="12">${hasSensor ? t("kamer, actueel") : t("kamer, geschat")}</text>
        ${target === null ? "" : `<text class="lab" x="${sx}" y="${sy - sr - 8}" text-anchor="middle" font-size="12" style="fill:var(--vcc-target)">${T`doel ${fmt(target, 1, " °C")}`}</text>`}</g>`}
      <g class="hit" data-tip="out" tabindex="0" transform="translate(${ox},${gy})"><rect x="-2.5" y="-${ph}" width="5" height="${ph}" fill="#6b7280"/>
        <rect x="-${narrow ? 26 : 34}" y="-${ph + 42}" width="${narrow ? 52 : 68}" height="44" rx="7" fill="var(--card-background-color)" stroke="var(--vcc-line)"/>
        <text y="-${ph + 26}" text-anchor="middle" font-size="12" fill="var(--secondary-text-color)">${t("buiten")}</text>
        <text y="-${ph + 6}" text-anchor="middle" font-size="${narrow ? 15 : 18}" font-weight="600" fill="#7c9cbf">${out === null ? "–" : fmt(out, 1, "°")}</text></g>
    </svg><div class="stip" role="tooltip" hidden></div></div>
    <p class="muted scenehint">${t("Wijs een onderdeel aan of tik erop voor details.")}</p>`;
  }

  // Hover, focus or tap a part of the room picture for its details; a tap pins it, a tap elsewhere closes.
  _wireScene(wrap) {
    const tip = wrap.querySelector(".stip");
    let pinned = null;
    tip.addEventListener("click", (ev) => {
      const a = ev.target.closest("a.ent[data-entity]");
      if (!a) return;
      ev.preventDefault(); ev.stopPropagation();
      this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId: a.dataset.entity } }));
    });
    const show = (g, ev) => {
      const html = this._tips?.[g.dataset.tip];
      if (!html) return;
      tip.innerHTML = html; tip.hidden = false;
      const wr = wrap.getBoundingClientRect(), gr = g.getBoundingClientRect();
      const cx = ev && ev.clientX ? ev.clientX - wr.left : gr.left - wr.left + gr.width / 2;
      const cy = ev && ev.clientY ? ev.clientY - wr.top : gr.top - wr.top + gr.height / 2;
      const tw = tip.offsetWidth, th = tip.offsetHeight;
      tip.style.left = `${Math.max(4, Math.min(wr.width - tw - 4, cx + 12 + tw > wr.width ? cx - tw - 12 : cx + 12))}px`;
      tip.style.top = `${Math.max(4, Math.min(Math.max(4, wr.height - th - 4), cy - th / 2))}px`;
    };
    const hide = () => { this._hoverTip = null; if (!pinned) tip.hidden = true; };
    const unpin = () => { pinned = null; this._pinTip = null; tip.classList.remove("pinned"); tip.hidden = true; wrap.querySelectorAll(".hit.on").forEach((x) => x.classList.remove("on")); };
    wrap.querySelectorAll(".hit").forEach((g) => {
      g.addEventListener("mouseenter", (e) => { this._hoverTip = g.dataset.tip; if (!pinned) show(g, e); });
      g.addEventListener("mousemove", (e) => { if (!pinned) show(g, e); });
      g.addEventListener("mouseleave", hide);
      g.addEventListener("focus", () => { if (!pinned) show(g); });
      g.addEventListener("blur", hide);
      g.addEventListener("click", (e) => {
        e.stopPropagation();
        if (pinned === g) { unpin(); return; }
        unpin();
        pinned = g; this._pinTip = g.dataset.tip; g.classList.add("on"); tip.classList.add("pinned"); show(g, e);
      });
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); g.dispatchEvent(new MouseEvent("click")); } if (e.key === "Escape") unpin(); });
    });
    wrap.addEventListener("click", unpin);
    // The page re-renders on every update: keep a pinned or hovered detail open.
    const again = wrap.querySelector(`.hit[data-tip="${this._pinTip || this._hoverTip || ""}"]`);
    if (again && this._pinTip) { pinned = again; again.classList.add("on"); tip.classList.add("pinned"); show(again); }
    else if (again) show(again);
  }

  // Every room sensor of the heaters in this room, once, with its value and how it counts.
  _roomSensors(hs) {
    const out = new Map();
    hs.forEach((x) => {
      const g = x.s.measurement?.group_result || {}, used = new Set(g.used || []), skipped = Object.fromEntries(g.skipped || []);
      (x.s.room_sensors || []).forEach((r) => {
        const st = this._hass?.states?.[r.entity_id];
        const raw = st && !["unavailable", "unknown"].includes(st.state) ? num(st.state) : null;
        const prev = out.get(r.entity_id);
        if (prev) { prev.heaters.push(x.h.name); return; }
        out.set(r.entity_id, { ...r, value: raw, available: raw !== null, used: used.has(r.entity_id), why: skipped[r.entity_id] || null,
          heaters: [x.h.name], name: this._entityName(r.entity_id) });
      });
    });
    return [...out.values()];
  }

  // The details shown when you point at or tap a part of the room picture.
  _sceneTips(hs, live, room, target, out, L, hasSensor) {
    const row = (k, v) => `<div class="r"><span>${k}</span><span>${v}</span></div>`;
    const SRC = { sensor_group: "kamersensoren", heater_minus_lead: "kachelmeting min te warm gemeten", heater_reading: "kachelmeting", none: "geen meting" };
    const tips = {};
    hs.forEach((x, i) => {
      const s = x.s, lead = num(s.measurement?.lead ?? s.decision?.lead), w = this._warnList(s);
      tips[`h${i}`] = `<div class="t">${esc(x.h.name)}</div>
        ${row(t("kachelmeting"), fmt(s.eurom_reading, 0, " °C"))}
        ${row(t("Stand"), esc(stage(s.actual_power)))}
        ${row(t("Te warm gemeten nu"), lead === null ? "–" : fmt(lead, 1, " °C"))}
        ${row(t("Kamer volgens deze kachel"), fmt(this._roomOf(s), 1, " °C"))}
        <div class="dec">${row(t("Apparaat"), this._link(x.h.source, x.h.source_name))}
        ${row(t("Thermostaat"), esc(x.h.climate_name || x.h.climate || "–"))}
        ${row(t("Doel"), s.mode === "off" ? t("uit") : fmt(s.target, 1, " °C"))}
        ${row(t("Regeling"), esc(modeName(s.operating_mode)))}</div>
        ${s.status ? `<div class="dec">${esc(s.status)}</div>` : ""}
        ${w.length ? `<div class="dec">⚠ ${esc(this._warnText(w[0]))}</div>` : ""}`;
    });
    const per = hs.map((x) => row(esc(x.h.name), `${fmt(this._roomOf(x.s), 1, " °C")} <small>(${t(SRC[x.s.measurement?.room_source] || "kachelmeting")})</small>`)).join("");
    const sensorRows = live.map((x) => row(esc(x.name), `${fmt(x.value, 1, " °C")} <small>(${T`gewicht ${fmt(x.weight, 1)}`})</small>`)).join("");
    const targets = [...new Set(hs.map((x) => (x.s.mode === "off" ? null : num(x.s.target))).filter((v) => v !== null))];
    const targetLine = targets.length > 1 ? T`De kachels hebben elk een eigen doel: ${targets.map((v) => fmt(v, 1, " °C")).join(", ")}.` : targets.length ? T`Doel ${fmt(targets[0], 1, " °C")}.` : t("De thermostaat staat uit.");
    tips.room = `<div class="t">${hasSensor ? t("Kamer, actueel") : t("Kamer, geschat")}: ${fmt(room, 1, " °C")}</div>
      ${hasSensor ? sensorRows : per}
      <div class="dec">${hasSensor ? t("Gewogen waarde van deze kamersensor(en). Gewicht en correctie pas je aan onder Sensoren.") : ""} ${targetLine}
      ${hs.length > 1 ? " " + t("Het plaatje toont het gemiddelde van de kachels.") : ""}</div>
      ${hasSensor ? `<div class="dec">${t("Zonder kamersensor zou dit de schatting per kachel zijn:")}${per}</div>` : ""}`;
    const src = hs.map((x) => x.s.outdoor_entity).find(Boolean);
    tips.out = `<div class="t">${t("Buiten")}: ${fmt(out, 1, " °C")}</div>
      ${row(t("Bron"), src ? this._link(src) : t("niet ingesteld"))}
      ${room !== null && out !== null ? row(t("Verschil met binnen"), fmt(room - out, 1, " °C")) : ""}
      <div class="dec">${t("Hoe kouder buiten, hoe meer warmte de kamer verliest. VCC leert dat per 2 °C buitentemperatuur.")}</div>`;
    const periods = hs.reduce((a, x) => a + Object.entries(x.s.learner?.sums || {}).filter(([k]) => k !== "none").reduce((b, [, v]) => b + (v?.[0] || 0), 0), 0);
    tips.power = L ? `<div class="t">${t("Opgenomen vermogen")}: ${fmt(L.pct, 0, "%")}</div>
      ${row(t("Per °C binnen min buiten"), T`${fmt(L.q, 1)} %/°C`)}
      ${row(t("Geleerd uit"), L.learned ? T`${fmt(periods, 1)} rustige periodes` : t("nog niets: startaanname"))}
      <div class="dec">${hs.length > 1 ? t("Deel van het volle vermogen van de kachels samen, nu nodig om op temperatuur te komen of te blijven.") : t("Deel van het volle vermogen van de kachel, nu nodig om op temperatuur te komen of te blijven.")} ${t("Dit is niet alleen het warmteverlies: ook de kamer die nog opwarmt telt mee. Dikkere pijlen naar buiten tonen hoeveel warmte er nu wegstroomt; de grafiek staat onder Leren.")}</div>`
      : `<div class="t">${t("Opgenomen vermogen")}</div><div class="dec">${t("Zonder buitentemperatuur kan VCC dit niet tonen.")}</div>`;
    return tips;
  }

  // Learning: how much heat the room needs per outdoor temperature, from the quiet half hours.
  _lossChart(s) {
    const L = s.learner || {}, sums = L.sums || {}, P = s.powers || {};
    const target = num(s.target) ?? 19, outNow = num(s.measurement?.outdoor_temperature);
    const bands = Object.entries(sums).filter(([k, v]) => k !== "none" && v && v[0] > 0).map(([k, [w, wq]]) => ({ b: Number(k), w, q: wq / w }));
    const tw = bands.reduce((a, x) => a + x.w, 0), tq = bands.reduce((a, x) => a + x.w * x.q, 0);
    const qAll = (tq + 0.5 * 4) / (tw + 0.5);
    const W = this._chartWidth(), H = 280, Lm = 62, R = 12, Tm = 12, B = 58;
    const x0 = -6, x1 = 18, x = (v) => Lm + (v - x0) / (x1 - x0) * (W - Lm - R), y = (v) => Tm + (100 - Math.max(0, Math.min(100, v))) / 100 * (H - Tm - B);
    let g = "";
    for (let v = 0; v <= 100; v += 25) g += `<line x1="${Lm}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--vcc-line)"/><text x="${Lm - 6}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`;
    for (let v = -6; v <= 18; v += W < 520 ? 6 : 2) g += `<text x="${x(v)}" y="${y(0) + 16}" text-anchor="middle">${v}°</text>`;
    g += `<text x="${(Lm + W - R) / 2}" y="${y(0) + 30}" text-anchor="middle">${t("buitentemperatuur")}</text>`;
    const by = H - 12;
    let cells = `<text x="${Lm - 6}" y="${by + 4}" text-anchor="end">${t("periodes")}</text>`;
    for (let b = -6; b < 18; b += 2) {
      const n = sums[String(b)]?.[0] || 0;
      cells += `<rect x="${x(b) + 1.5}" y="${by - 8}" width="${x(b + 2) - x(b) - 3}" height="14" rx="3" fill="${n > 0.05 ? `color-mix(in srgb, var(--vcc-delivered) ${Math.round(Math.min(100, 25 + n * 12))}%, transparent)` : "var(--vcc-line)"}"/>
        ${n > 0.05 ? `<text x="${(x(b) + x(b + 2)) / 2}" y="${by + 3}" text-anchor="middle" style="font-size:10px;fill:var(--primary-text-color)">${fmt(n, n < 10 ? 1 : 0)}</text>` : ""}`;
    }
    const need = (q, v) => q * (target - v);
    const low = num(P.low) ?? 40;
    const dots = bands.map((d) => `<circle cx="${x(d.b + 1)}" cy="${y(need(d.q, d.b + 1))}" r="${4 + Math.min(6, d.w)}" fill="var(--vcc-delivered)" fill-opacity=".85" stroke="var(--card-background-color)" stroke-width="2"><title>${T`${d.b} tot ${d.b + 2} °C buiten: ${fmt(d.q, 2)} %/°C uit ${fmt(d.w, 1)} periodes`}</title></circle>`).join("");
    const nowDot = outNow === null ? "" : `<line x1="${x(outNow)}" x2="${x(outNow)}" y1="${y(need(qAll, outNow))}" y2="${y(0)}" stroke="var(--vcc-room)" stroke-dasharray="3 3"/>
      <circle cx="${x(outNow)}" cy="${y(need(qAll, outNow))}" r="6" fill="var(--vcc-room)" stroke="var(--card-background-color)" stroke-width="2"/>
      <text class="ll" x="${x(outNow) + 10}" y="${y(need(qAll, outNow)) - 8}" style="fill:var(--vcc-room)">${T`nu ${fmt(outNow, 1, " °C")}: ${fmt(need(qAll, outNow), 0, "%")}`}</text>`;
    return `<div class="legend static"><span><i style="background:var(--vcc-delivered);border-radius:50%;height:9px;width:9px"></i>${t("Geleerd, per 2 °C buiten")}</span>
        <span><i style="background:var(--primary-text-color)"></i>${t("Wat VCC daaruit afleidt")}</span><span><i style="background:var(--secondary-text-color)"></i>${t("Startaanname")}</span>
        <span><i style="background:var(--vcc-room);border-radius:50%;height:9px;width:9px"></i>${t("Nu")}</span></div>
      <svg class="losschart" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${T`Vermogen nodig om ${fmt(target, 1, " °C")} te houden, per buitentemperatuur`}">${g}${cells}
        <line x1="${Lm}" x2="${W - R}" y1="${y(low)}" y2="${y(low)}" stroke="rgba(230,160,90,.9)" stroke-dasharray="4 4"/>
        <text class="ll" x="${W - R - 4}" y="${y(low) - 6}" text-anchor="end" style="fill:#c9803e">${T`Low = ${fmt(low, 0, "%")}`}</text>
        <path d="M${x(x0)} ${y(need(4, x0))}L${x(x1)} ${y(need(4, x1))}" stroke="var(--secondary-text-color)" stroke-width="1.4" stroke-dasharray="2 4"/>
        <path d="M${x(x0)} ${y(need(qAll, x0))}L${x(x1)} ${y(need(qAll, x1))}" stroke="var(--primary-text-color)" stroke-width="2"/>
        ${dots}${nowDot}</svg>
      <p class="sub">${T`Vermogen dat nodig is om ${fmt(target, 1, " °C")} te houden, als deel van High. Elke stip is een buitentemperatuur van 2 °C breed; hoe groter, hoe meer rustige periodes erachter zitten. De blokjes onderaan tellen ze.`}</p>`;
  }

  // Learning: what counts as a quiet half hour, and how it counts.
  _quietText() {
    return `<ul class="checks">
        <li>${t("VCC kiest zelf de stand: thermostaat aan, stand op Automatisch, geen handbediening op de kachel en Doorleren aan.")}</li>
        <li>${t("De kamer verandert minder dan 0,2 °C per uur. Bij opwarmen of afkoelen gaat warmte in de muren zitten of komt eruit, dan klopt de som niet.")}</li>
        <li>${t("Geen andere warmtebron. Wordt de kamer warmer terwijl de kachel uit staat (cv, zon, koken), dan pauzeert VCC een uur.")}</li>
        <li>${t("Buiten is minstens 3 °C kouder dan binnen, anders is het verschil te klein om te rekenen.")}</li></ul>
      <p>${t("Zo'n half uur geeft één getal: het vermogen gedeeld door het verschil tussen binnen en buiten. VCC bewaart het bij de buitentemperatuur van dat moment, in stappen van 2 °C.")}</p>
      <p>${t("Er is geen minimum. Zonder iets geleerd gaat VCC ervan uit dat Low de kamer op 18 °C houdt bij 8 °C buiten (de stippellijn). Eén rustig half uur weegt al twee keer zo zwaar als die aanname, dus na één periode telt het geleerde voor twee derde.")}</p>
      <p>${t("Een periode van een week geleden telt nog voor de helft. Heeft VCC voor een buitentemperatuur nog niets, dan neemt het het gemiddelde van de andere.")}</p>`;
  }

  // Learning: how much the Eurom reads too warm per stage, with the samples behind it.
  _leadCards(s) {
    const LL = s.measurement?.lead_learned || {}, v = s.values || {}, sensor = s.measurement?.room_source === "sensor_group";
    const icon = (n) => {
      let w = ""; for (let i = 0; i < n; i++) w += `<path d="M${18 + i * 8} 20 q 4 -6 0 -12 q -4 -6 0 -12" fill="none" stroke="var(--vcc-room)" stroke-width="2" stroke-linecap="round" transform="translate(${-4 * (n - 1)},0)"/>`;
      return `<svg width="52" height="84" viewBox="0 0 52 84" aria-hidden="true">${w}<rect x="10" y="26" width="32" height="56" rx="6" fill="#3b4048"/><rect x="14" y="31" width="24" height="12" rx="2" fill="#101317"/>${[0, 1, 2].map((i) => `<rect x="14" y="${54 + i * 8}" width="24" height="2.5" fill="#2a2e34"/>`).join("")}</svg>`;
    };
    return `<div class="leadcards">${["low", "medium", "high"].map((st, i) => {
      const x = LL[st] || {}, set = x.setting ?? v[`lead_${st}`], cnt = x.samples ?? 0, used = num(x.used ?? set);
      const max = num(x.maximum), counts = max !== null && used !== null ? Math.min(used, max) : used;
      const cal = x.calibrated ?? cnt >= 3;
      const when = x.at ? new Date(x.at).toLocaleDateString(LOC, { day: "numeric", month: "long" }) : null;
      const names = (x.sensors || []).map((e) => this._entityName(e)).join(", ");
      const note = cal ? (when ? T`gekalibreerd op ${when}, ${cnt} metingen` : T`gekalibreerd, ${cnt} metingen`) + (names ? ` · ${T`met ${names}`}` : "")
        : sensor && cnt ? T`${cnt} van 3 metingen, nog startwaarde` : t("startwaarde");
      const capped = !cal && counts !== null && used !== null && counts < used - 0.05 ? `<div class="sub">${T`ingesteld ${fmt(used, 1, " °C")}, telt hooguit ${fmt(counts, 1, " °C")} (maximum)`}</div>` : "";
      return `<div class="card leadcard">${icon(i + 1)}<h3>${stage(st)}</h3><div class="big">+${fmt(counts, 1, " °C")}</div><div class="sub">${note}</div>${capped}
        <div class="pips">${[0, 1, 2].map((j) => `<i class="${j < Math.min(3, cnt) ? "on" : ""}"></i>`).join("")}</div></div>`;
    }).join("")}</div>
      <details class="fold" data-fold="${esc(`meting|${this._entry}`)}" ${this._foldOpen(`meting|${this._entry}`) ? "open" : ""}><summary>${t("Wat is een meting?")}</summary>
      <p class="sub">${t("Als de kachel lang genoeg in dezelfde stand staat, ongeveer drie keer de naijltijd, is de meter in de kachel op temperatuur: dan is ongeveer 95 % van het verschil bereikt. Het verschil tussen de kachel en de kamersensor op dat moment is één meting.")}
        <b>${t("Waarom 3?")}</b> ${t("Eén meting kan toevallig mis zijn, door een open deur of zon op de sensor. Vanaf 3 metingen vertrouwt VCC het gemiddelde; elke nieuwe meting telt daarna voor een vijfde mee.")}
        ${sensor ? "" : `<b>${t("Zonder kamersensor?")}</b> ${t("Koppel tijdelijk een losse sensor (Sensoren, Kamersensoren), laat elke stand ongeveer een uur draaien en haal hem weer weg. Een gekalibreerde stand telt daarna volledig mee, niet alleen het maximum, en blijft bewaard. Beter nog is een vaste tweede sensor.")}`}</p>
      <p class="sub">${t("Zonder sensor leert VCC dit niet bij, dus de kalibratie verandert pas als je weer een sensor koppelt. Leerdata wissen laat de kalibratie staan.")}</p></details>
      ${this._isAdmin && Object.values(LL).some((x) => x && x.samples) ? `<button class="btn ${this._confirmCal ? "primary" : ""} reset-cal">${this._confirmCal ? t("Zeker weten? Klik nogmaals om de kalibratie te wissen") : t("Kalibratie wissen")}</button>` : ""}`;
  }

  // Settings: where each stage starts, drawn on a scale around the target.
  _scaleHtml(ctx) {
    const val = (k) => num(ctx.drafts[k] ?? ctx.spec(k)?.value ?? this._scope("g").spec(k)?.value ?? this._spec(k)?.value);
    const med = val("medium") ?? 2, high = val("high") ?? 3, over = val("max_overshoot") ?? 1;
    const s = this._state || {};
    const tgt = num(s.target) ?? 19, room = this._roomOf(s);
    const lo = tgt - Math.max(high + 1.5, 5), hi = tgt + Math.max(over + 1, 2);
    const pc = (v) => `${((v - lo) / (hi - lo) * 100).toFixed(2)}%`;
    const ok = high > med;
    const zones = [[lo, tgt - high, "High", STAGE_FILL.high], [tgt - high, tgt - med, "Medium", STAGE_FILL.medium], [tgt - med, tgt, "Low", STAGE_FILL.low],
      [tgt, tgt + over, t("Uit"), "color-mix(in srgb, var(--vcc-target) 22%, transparent)"], [tgt + over, hi, t("Altijd uit"), "color-mix(in srgb, #7c9cbf 50%, transparent)"]];
    let ticks = "";
    for (let v = Math.ceil(lo); v <= hi; v += 1) if (Math.abs(v - tgt) > 0.6) ticks += `<span class="tick" style="left:${pc(v)}">${v}°</span>`;
    const shown = room !== null && room > lo && room < hi;
    const short = room === null ? null : tgt - room;
    const now = !ok ? t("High moet bij meer graden te koud beginnen dan Medium.") : short === null ? "" : short <= 0 ? T`De kamer (${fmt(room, 1, " °C")}) is op of boven het doel: de kachel gaat uit.`
      : T`De kamer (${fmt(room, 1, " °C")}) is ${fmt(short, 1, " °C")} te koud, dus de kachel gaat op ${short >= high ? "High" : short >= med ? "Medium" : "Low"}.`;
    return `<div class="stscale">${zones.filter(([a, b]) => b > a).map(([a, b, l, c]) => `<div class="z" style="left:${pc(a)};width:calc(${pc(b)} - ${pc(a)});background:${c}"><span>${esc(l)}</span></div>`).join("")}${ticks}
        ${shown ? `<div class="mark" style="left:${pc(room)}"><span>${T`kamer ${fmt(room, 1, "°")}`}</span></div>` : ""}<div class="mark tgt" style="left:${pc(tgt)}"><span>${T`doel ${fmt(tgt, 1, "°")}`}</span></div></div>
      <p class="sub" style="margin-top:4px">${now} ${t("Om heen en weer springen te voorkomen geldt ook Opnieuw aan vanaf en de stabiliteitsvertraging.")}</p>`;
  }

  // Settings: the power of each stage of this heater, as bars.
  _powerBars(ctx) {
    const val = (k, d) => num(ctx.drafts[k] ?? ctx.spec(k)?.value) ?? d;
    const pl = val("power_low", 40), pm = val("power_medium", 60), it = val("intervention", 0);
    return `<div class="pwbars">${[["Low", pl, STAGE_FILL.low], ["Medium", pm, STAGE_FILL.medium], ["High", 100, STAGE_FILL.high]].map(([l, v, c]) =>
        `<div class="pw"><span>${l}</span><div class="t"><span style="width:${Math.max(0, Math.min(100, v))}%;background:${c}"></span></div><em>${fmt(v, 0, "%")}</em></div>`).join("")}
      ${pm <= pl ? `<p class="err" style="margin:4px 0">${t("Medium moet meer vermogen hebben dan Low.")}</p>` : ""}
      <div class="mix"><span style="flex-basis:${100 - it}%;background:color-mix(in srgb, var(--vcc-target) 40%, transparent)">${it < 85 ? T`standen ${fmt(100 - it, 0, "%")}` : ""}</span><span style="flex-basis:${it}%;background:var(--vcc-delivered)">${it > 15 ? T`geleerd ${fmt(it, 0, "%")}` : ""}</span></div>
      <p class="sub" style="margin-top:2px">${t("De balk onder het vermogen laat zien hoeveel het geleerde van deze kachel meebeslist naast de standen (de ingrijpfactor).")}</p></div>`;
  }

  _updateVisuals(root) {
    const g = root.querySelector("[data-scale]");
    if (g) g.innerHTML = this._scaleHtml(this._scope(g.dataset.scale));
    const p = root.querySelector("[data-pwbars]");
    if (p) p.innerHTML = this._powerBars(this._scope("h"));
  }

  _body() {
    if (this._error) return `<div class="card">${T`Fout: ${esc(this._error)}`}</div>`;
    if (!this._heaters.length && this._hass) return `<div class="soon">${t("Nog geen kachel ingesteld.")}</div>`;
    const r = this._curRoom();
    const list = r ? r.heaters : this._heaters;
    return (this._tab === "settings" ? this._generalSettings() : "") + (this._tab === "overview" && r ? this._roomView(r) : "")
      + list.map((h) => this._heaterFold(h)).join("");
  }

  _updateEffects(root) {
    root.querySelectorAll("[data-effect]").forEach((e) => {
      const [sc, key] = e.dataset.effect.split("|");
      e.textContent = this._effect(key, this._scope(sc));
    });
  }

  // A plain-language line at the top of a tab, for people who are not technical: the first
  // sentence always shows, the rest sits behind an info button instead of its own card.
  _story(lines) {
    const ps = lines.filter(Boolean);
    if (!ps.length) return "";
    const key = `story|${this._tab}|${this._entry}`, open = this._openInfo.has(key);
    return `<p class="storyline">${ps[0]}${ps.length > 1 ? ` <button class="i" data-key="${esc(key)}" title="${t("Meer uitleg")}" aria-expanded="${open}">i</button>` : ""}</p>
      ${open ? `<div class="story desc">${ps.slice(1).map((x) => `<p>${x}</p>`).join("")}</div>` : ""}`;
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

  // Same three-dot stage indicator as the room illustration's heater icon (_sceneSvg), so the
  // stand is visible at a glance even on a closed fold, not just as text.
  _stageDots(st) {
    const n = { off: 0, low: 1, medium: 2, high: 3 }[st] ?? 0;
    return `<span class="stagedots">${[0, 1, 2].map((i) => `<span class="${i < n ? "on" : ""}"></span>`).join("")}</span>`;
  }

  // "Aansturing nu": the same band/lerend/gevraagd/stand values as before, now drawn as a
  // connected chain of bar-chips so the control path reads as one graphical story, not four
  // separate stat cards. No data is removed or renamed, only the layout.
  _controlChain(bandPct, learned, requested, standName, standPower) {
    const bars = [
      { cls: "layer-decide", label: t("Bandadvies"), pct: num(bandPct), val: fmt(bandPct, 0, "%") },
      { cls: "layer-decide", label: t("Lerend advies"), pct: learned == null ? null : num(learned), val: learned == null ? "–" : fmt(learned, 0, "%") },
      { cls: "layer-mix", label: t("Gevraagd vermogen"), pct: num(requested ?? bandPct), val: fmt(requested ?? bandPct, 0, "%") },
    ];
    const steps = bars.map((b) => `<div class="chainstep">
        <div class="chainbar ${b.cls}"><span style="height:${b.pct == null ? 0 : Math.max(0, Math.min(100, b.pct))}%"></span></div>
        <div class="chainval">${b.val}</div><div class="chainlabel">${esc(b.label)}</div></div>`).join(`<div class="chainarrow">${ICONS.chevron}</div>`);
    const standStep = `<div class="chainstep">
        <div class="chainbar layer-execute stage">${this._stageDots(standPower)}</div>
        <div class="chainval">${esc(standName)}</div><div class="chainlabel">${t("Stand")}</div></div>`;
    return `<div class="chain">${steps}<div class="chainarrow">${ICONS.chevron}</div>${standStep}</div>`;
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
      <summary><span class="title">${esc(h.name || "")}</span>${this._stageDots(s?.actual_power)}<span class="sumline">${esc(this._heaterSum(s))}</span></summary>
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
      <div class="grp"><h4>${t("Ruimte")}</h4>
        ${admin ? `<select data-area aria-label="${t("Ruimte")}"><option value="">${t("Zonder ruimte")}</option>${(this._areas || []).map((a) =>
          `<option value="${esc(a.area_id)}" ${a.area_id === h.area_id ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select>`
          : `<b>${esc(this._curRoom()?.name || "–")}</b>`}
        <div class="desc">${t("De ruimte is het gebied in Home Assistant, net als bij Apparaten. Nieuwe ruimtes maak je in Home Assistant onder Instellingen, Gebieden.")}</div></div>
      <div class="grp"><h4>${t("Data")}</h4>
        ${admin ? `<button class="btn ${this._confirmWipe ? "primary" : ""} reset-learning">${this._confirmWipe ? t("Zeker weten? Klik nogmaals om te wissen") : t("Leerdata wissen")}</button>` : `<span class="muted">${t("Alleen een beheerder kan dit.")}</span>`}
        <div class="desc">${t("Wist de geleerde warmteverliezen. De kachel regelt daarna weer op de band tot er genoeg geleerd is. De kalibratie van te warm gemeten blijft staan.")}</div></div>
    </div>${h.climate ? "" : `<div class="note err">${t("Geen virtuele thermostaat gevonden.")}</div>`}${this._notes()}`;
  }

  async _moveRoom(areaId) {
    this._notice = null;
    try {
      await this._hass.callWS({ type: `${DOMAIN}/panel/set_area`, entry_id: this._entry, area_id: areaId || null });
      await this._loadHeaters();
      this._room = areaId || "";
      try { localStorage.setItem("vcc-panel-room", this._room); } catch (e) { /* private mode */ }
      this._notice = { text: t("Ruimte opgeslagen.") };
    } catch (err) {
      this._notice = { text: T`Niet gelukt: ${err.message || String(err)}`, error: true };
    }
    this._render();
  }

  _devLinks(h) {
    const dev = h.devices || {};
    return `<div class="devbar">
      <span class="muted">${t("Thermostaat:")}</span> ${this._link(h.climate, h.climate_name)}
      <span class="muted">${t("Kachel:")}</span> ${this._link(h.source, h.source_name)}
      ${dev.eurom ? `<a class="chip" href="#" data-device="${esc(dev.eurom)}">${t("Kachelapparaat")} ↗</a>` : ""}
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
         <div class="sub">${esc(SOURCE_NAMES[roomSource] ? t(SOURCE_NAMES[roomSource]) : roomSource || t("geschat"))} · ${this._link(s.source, t("kachelmeting"))} ${fmt(s.eurom_reading, 0, " °C")}</div>`
      : `<div class="big ${this._changed("eurom_reading")}">${fmt(s.eurom_reading, 0, " °C")}</div>
         <div class="sub">${t("kachelmeting (nog geen kamerschatting)")}</div>`;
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
    const LL = m.lead_learned || {};
    const hasRoomSensor = m.room_source === "sensor_group";
    const calStages = ["low", "medium", "high"];
    const calDone = calStages.filter((st) => LL[st]?.calibrated);
    const calBusy = calStages.find((st) => !LL[st]?.calibrated && (LL[st]?.samples ?? 0) > 0);
    const calCard = hasRoomSensor ? `<div class="card ${calDone.length === 3 ? "layer-execute" : "layer-measure"}"><h3>${t("Kalibratie (kamersensor)")}</h3>
      <div class="big">${calDone.length}/3</div>
      <div class="sub">${calDone.length === 3 ? t("Alle standen gekalibreerd")
        : calDone.length ? T`Gekalibreerd: ${calDone.map((st) => stage(st)).join(", ")}`
        : t("Nog geen stand gekalibreerd")}${calBusy ? " · " + T`${stage(calBusy)}: ${LL[calBusy].samples ?? 0} van 3 metingen` : ""}
      · ${t("Details bij Leren → Kachelmodel")}</div></div>` : "";
    const story = this._story([
      s.available === false ? `<b>${t("De kachel is nu niet bereikbaar. VCC stuurt niets tot hij terug is.")}</b>` : null,
      off ? t("De thermostaat staat uit. De kachel blijft uit tot de thermostaat weer op Automatisch gaat.")
        : (gap !== null && gap > 0
            ? T`Het is nog ${fmt(gap, 1, " °C")} te koud, daarom staat de kachel op <b>${stage(s.actual_power)}</b>.`
            : s.actual_power === "off" ? t("Het is warm genoeg, daarom staat de kachel uit.") : T`Het doel is bereikt; de kachel draait nog op ${stage(s.actual_power)} en gaat zo terug.`),
      s.manual_power && s.manual_power !== "auto" ? T`Je hebt de stand zelf op ${stage(s.manual_power)} gezet. Na de ingestelde tijd kiest VCC weer zelf.` : null,
      T`Wie kiest de stand: ${esc(modeWho(s.operating_mode))} (${esc(modeName(s.operating_mode))}).`,
      s.operating_mode === "learning" ? (L.samples ? T`VCC heeft al ${L.samples} rustige periodes van je kamer geleerd.` : t("VCC heeft nog niets van je kamer geleerd; dat gaat vanzelf als het een tijdje rustig is."))
        + " " + (num(intervention) ? T`Het geleerde telt voor ${fmt(intervention, 0, "%")} mee.` : t("Het geleerde telt nog niet mee (ingrijpfactor 0 %), VCC kijkt alleen mee.")) : null,
      !off && Array.isArray(fc) && fc.length > 1 ? T`Over een uur verwacht VCC ongeveer ${fmt(fc[1], 1, " °C")} in de kamer.` : null,
    ]);
    return story + this._sec("now", t("Nu"), `
      ${off ? "" : this._controlChain(bandPct, learned, requested, stage(s.actual_power), s.actual_power)}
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
        ${calCard}
      </div>`, plain, false) + this._sec("why", t("Waarom"), `
        <p><b>${esc(statusText(s.status))}</b><span class="badge">${esc(modeName(s.operating_mode))}</span>
          ${s.manual_power && s.manual_power !== "auto" ? `<span class="badge">${T`Handmatig ${stage(s.manual_power)}`}</span>` : ""}
          ${s.available ? "" : `<span class="badge">${t("Kachel onbereikbaar")}</span>`}</p>
        <p>${esc(s.reason || "")}</p>
        ${band.explanation ? `<p class="muted">${T`Band: ${esc(band.explanation)}`}</p>` : ""}
        ${s.last_action ? `<p class="muted">${T`Laatste actie: ${esc(s.last_action)}`}</p>` : ""}
        ${s.feedback?.status ? `<p class="muted">${T`Terugmelding kachel: ${esc(s.feedback.status)}`}</p>` : ""}`,
        [statusText(s.status), s.reason].filter(Boolean).join(" · "), false, "why")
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
    const room = this._curRoom();
    const roomSec = room && room.heaters.length > 1
      ? this._sec("roompath", T`Regelpad van ${esc(room.name)}`,
          this._roomPath === null ? `<div class="muted">${t("Laden…")}</div>`
            : this._roomPath.length ? this._roomPath.map((r) => this._roomPathRow(r)).join("")
            : `<div class="muted">${t("Nog geen beslissingen van de apparaten in deze ruimte.")}</div>`,
          t("Laatste keuzes van alle apparaten in deze ruimte, nieuwste eerst"), true, "roompathsec")
      : "";
    return story + roomSec + this._sec("calc", t("Rekenpad nu"), this._calcView(this._state, "live"), calcSum, false)
      + this._sec("expected", t("Verwacht en gedaan"), this._rangeBar() + this._expectedChart(), this._rangeLabel(), true, "chart")
      + this._sec("log", t("Beslissingen"), `
      <div class="toolbar"><span class="spacer"></span>${chips}</div>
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
        <span class="kind">${ICONS[KIND_ICON[r.kind]] || ""}${esc(kind)}</span></button>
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
      const ikey = `wiz|${ctx.sc}|${x.key}`;
      const open = this._openInfo.has(ikey);
      return `<div class="card wfield"><div class="wlabel"><b>${esc(SPEC_NAMES[x.key] ? t(SPEC_NAMES[x.key]) : x.name)}</b> ${g ? this._differs(x.key) : ""}
          <button class="i" data-key="${esc(ikey)}" title="${t("Uitleg")}" aria-expanded="${open}">i</button></div>
        <div class="sym">(${T`${esc(x.min)} tot ${esc(x.max)}`} ${esc(x.unit)})</div>
        <div class="winput">${input}</div>
        ${open ? `<div class="desc">${esc(LANG === "nl" && SPEC_DESC_NL[x.key] ? SPEC_DESC_NL[x.key] : x.description || "")}</div>
          <div class="effect" data-effect="${ctx.sc}|${x.key}">${esc(this._effect(x.key, ctx))}</div>` : ""}</div>`;
    };
    const save = admin ? `<button class="btn primary" ${g ? `data-wiz="save"` : `data-hsave`} ${dirty ? "" : "disabled"}>${g ? t("Deze stap opslaan") : t("Opslaan")}</button>` : "";
    return `${chips}
      <div class="card section wizard">
        <h3>${g ? T`Stap ${i + 1} van ${steps.length}: ${t(step.title)}` : t(step.title)}</h3>
        <p class="wintro">${t(step.intro)}</p>
        ${g ? "" : this._warnBox(this._warnList(this._state).map((x) => ({ name: "", x })))}
        ${step.keys.includes("medium") ? `<div data-scale="${ctx.sc}">${this._scaleHtml(ctx)}</div>` : ""}
        ${step.keys.includes("power_low") ? `<div data-pwbars>${this._powerBars(ctx)}</div>` : ""}
        <div class="grid wfields">${specs.map(field).join("")}</div>
        <div class="wnav">
          ${g ? `<button class="btn" data-wiz="prev" ${i === 0 ? "disabled" : ""}>${t("Vorige")}</button>` : ""}
          <span class="spacer"></span>${save}
          ${g ? `<button class="btn" data-wiz="next" ${i === steps.length - 1 ? "disabled" : ""}>${t("Volgende")}</button>` : ""}
        </div>
        <p class="muted" style="font-size:12px;margin:8px 0 0">${g && this._heaters.length > 1 ? t("Opslaan zet dit voor alle kachels. Elke wijziging werkt meteen en komt in het Regelpad.") : t("Elke wijziging werkt meteen en komt in het Regelpad.")}
          ${t("Alle instellingen staan ook in een lijst hieronder.")}</p>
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
        return T`Op ${stage(st)} gaat VCC ervan uit dat de kachel ${c(v)} meer meet dan de kamer.`
          + (L && L.samples >= 3 ? " " + T`Geleerd: ${c(L.learned, 2)}, dat wordt nu gebruikt.` : L && L.samples ? " " + T`Al ${L.samples} van de 3 metingen geleerd.` : "");
      }
      case "lead_cap": return v ? T`Effect: VCC schat de kamer hooguit ${c(v)} lager dan de kachel meet.` : t("Effect: VCC trekt niets af en neemt de kachelmeting als kamer.");
      case "lead_fade_after": return v ? T`Effect: na ${fmt(v, 0)} minuten stoken met de kachelmeting op het doel bouwt de correctie in 30 minuten af naar 0.` : t("Effect: het vangnet staat uit.");
      case "lag_minutes": return T`Na een standwissel is het te warm meten na ongeveer ${fmt(v, 0)} minuten grotendeels aangepast.`;
      case "max_overshoot": return target !== null ? T`Effect: bij doel ${c(target)} gaat de kachel altijd uit boven ${c(target + v)}.` : T`De kachel gaat altijd uit ${c(v)} boven het doel.`;
      case "heater_limit": return T`Effect: meet de kachel zelf ${c(v, 0)} of meer, dan gaat de kachel uit.`;
      case "manual_expiry": return v ? T`Effect: een stand die je zelf kiest loopt na ${fmt(v, 0)} minuten af; daarna kiest VCC weer.` : t("Effect: een stand die je zelf kiest blijft staan tot je hem verandert.");
      case "feedback_delay": return T`VCC wacht ${fmt(v, 1)} seconden op de bevestiging van de kachel voordat het opnieuw stuurt.`;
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
    return this._notes() + this._settingsBody(this._scope("h")) + this._exportSection();
  }

  // Export section: the Regelpad diagnostic export (everyone) and, for admins, the
  // config/settings/learned-data backup (panel/export_settings, panel/import_settings) -
  // a JSON file meant to leave the integration, not a Store file.
  _exportSection() {
    const admin = this._isAdmin;
    return this._sec("export", t("Export"), `
      <p>${t("Regelpad-export: de geschiedenis van metingen, beslissingen en verwachtingen van deze kachel, voor diagnose of om een melding bij toe te voegen.")}</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px"><button class="btn export" title="${t("Download als JSON voor diagnose")}">${t("Regelpad exporteren")}</button></div>
      ${admin ? `
      <p>${t("Instellingen-backup: de instellingen van deze kachel, de kamer- en buitenbron en wat VCC heeft geleerd, als één bestand: handig voor als je de kachel opnieuw instelt, of straks overzet. De geleerde waarden van de kachel zelf (verliesgetal, te warm gemeten) zitten erin; de Regelpad-geschiedenis niet.")}</p>
      <p>${t("Herstellen vervangt de huidige instellingen en geleerde data van deze kachel door die uit het bestand, en herlaadt de kachel. VCC controleert het bestand eerst (versie, integratie, elke waarde); klopt er iets niet, dan verandert er niets.")}</p>
      <div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn export-backup">${t("Backup downloaden")}</button>
      <button class="btn import-backup">${t("Backup herstellen")}</button>
      <input type="file" class="backup-file" accept="application/json" hidden></div>`
      : `<p class="muted">${t("Instellingen en geleerde data herstellen uit een backup kan alleen een beheerder.")}</p>`}`,
      "", false);
  }

  async _exportBackup() {
    this._notice = null;
    try {
      const heater = this._heaters.find((h) => h.entry_id === this._entry) || {};
      const res = await this._hass.callWS({ type: `${DOMAIN}/panel/export_settings`, entry_id: this._entry });
      const blob = new Blob([JSON.stringify(res.backup, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `vcc-backup-${(heater.name || "kachel").replace(/\W+/g, "_")}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (err) {
      this._notice = { text: T`Niet gelukt: ${err.message || String(err)}`, error: true };
      this._render();
    }
  }

  async _importBackup(file) {
    this._notice = null;
    try {
      const backup = JSON.parse(await file.text());
      await this._hass.callWS({ type: `${DOMAIN}/panel/import_settings`, entry_id: this._entry, backup });
      this._notice = { text: T`Herstellen gelukt. De kachel herlaadt met de instellingen en geleerde data uit het bestand.` };
      this._render();
      this._afterReload(this._entry, 0);
    } catch (err) {
      this._notice = { text: T`Herstellen mislukt: ${err.message || String(err)}`, error: true };
      this._render();
    }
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
      ${this._houseStroomBlock()}
      ${ctx.specs.length ? this._settingsBody(ctx) : `<div class="muted">${t("Geen instellingen gevonden.")}</div>`}
      <h3 class="grouphead">${many ? t("Per kachel: vermogen, te warm gemeten, ingrijpfactor en grens") : t("Deze kachel: vermogen, te warm gemeten, ingrijpfactor en grens")}</h3>`;
  }

  // Stroom (huis): the one house-wide power ceiling, same "own framed section" idea
  // as the per-heater Stroom group in SETTING_GROUPS - set apart because it is a
  // house-wide value (house.py), not one of this heater's own specs.
  _houseStroomBlock() {
    if (!this._house) return "";
    if (this._house.error) return "";
    const admin = this._isAdmin;
    const d = this._houseDraftGet();
    return this._sec("stroom", t("Stroom"), `
      <p class="sub">${t("Huis-maximum vermogen: de hoofdaansluiting van het huis, in Watt. Leeg laat de begrenzing uit - dan verandert er niets totdat hier een echt getal staat.")}</p>
      <table class="form"><tr><td>${t("Huis-maximum vermogen")}</td><td style="white-space:nowrap">
        ${admin ? `<input type="number" min="0" step="50" data-house="max_power_watts" value="${esc(d.max_power_watts)}" placeholder="${t("geen grens")}">
           <span class="muted">W</span>`
          : (d.max_power_watts ? `<b>${esc(d.max_power_watts)}</b> <span class="muted">W</span>` : `<span class="muted">${t("geen grens")}</span>`)}
      </td></tr></table>
      <p class="sub">${t("Vermogen op Hoog per kachel en het ruimte-maximum (groep/zekering) staan hieronder bij elke kachel, in dezelfde Stroom-sectie.")}</p>`,
      "", false);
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
    // The list repeats every setting of this scope; skip it when the wizard already
    // shows them all on its one, unpaginated step (today: the per-heater step).
    const paginated = WIZARD.filter((w) => (w.scope === "heater") !== g).length > 1;
    const groups = SETTING_GROUPS.map((gr) => ({ ...gr, specs: gr.keys.map((k) => ctx.spec(k)).filter(Boolean) }));
    // Stroom: show the Watt this heater's own Low/Medium percentages work out to,
      // next to Power on High - purely informational, never editable here (Low/Medium
      // themselves stay percentages, set in Kachelmodel above).
    const wattPerStage = (x) => {
      if (x.key !== "power_high_watts") return "";
      const high = Number(ctx.drafts[x.key] ?? x.value);
      if (!high) return "";
      const lowSpec = ctx.spec("power_low"), medSpec = ctx.spec("power_medium");
      const low = lowSpec ? Math.round((Number(lowSpec.value) / 100) * high) : null;
      const med = medSpec ? Math.round((Number(medSpec.value) / 100) * high) : null;
      if (low === null || med === null) return "";
      return `<div class="sym">${T`Low ${esc(low)} W · Medium ${esc(med)} W · High ${esc(Math.round(high))} W`}</div>`;
    };
    const row = (x) => {
      const draft = ctx.drafts[x.key];
      const input = admin
        ? `<input type="number" ${A.spec}="${x.key}" min="${x.min}" max="${x.max}" step="${x.step}" value="${esc(draft ?? x.value)}">
           <span class="muted">${esc(x.unit)}</span>
           <button class="btn" ${A.save}="${x.key}" ${draft === undefined ? "disabled" : ""}>${t("Opslaan")}</button>`
        : `<b>${fmt(x.value, String(x.step).includes(".") ? 1 : 0)}</b> <span class="muted">${esc(x.unit)}</span>`;
      return `<tr><td>${esc(SPEC_NAMES[x.key] ? t(SPEC_NAMES[x.key]) : x.name)} ${g ? this._differs(x.key) : ""}<div class="desc">${esc(LANG === "nl" && SPEC_DESC_NL[x.key] ? SPEC_DESC_NL[x.key] : x.description || "")}
        <span class="sym">(${T`${esc(x.min)} tot ${esc(x.max)}`} ${esc(x.unit)})</span></div>${wattPerStage(x)}</td><td style="white-space:nowrap">${input}</td></tr>`;
    };
    const list = groups.filter((gr) => gr.specs.length).map((gr) => `<h4 class="lgroup">${t(gr.label)}</h4>
      <div class="scroll"><table class="form">${gr.specs.map(row).join("")}</table></div>`).join("");
    const all = ctx.specs.map((x) => `${SPEC_NAMES[x.key] ? t(SPEC_NAMES[x.key]) : x.name} ${fmt(x.value, String(x.step).includes(".") ? 1 : 0)} ${x.unit}`).join(" · ");
    return this._wizard(ctx, A) + (paginated ? this._sec(`${ctx.sc}|list`, t("Alle instellingen in een lijst"), list, all, false) : "");
  }

  _entityName(id) { return this._hass.states?.[id]?.attributes?.friendly_name || id; }

  _houseOutdoorBlock(admin, states, weathers, temps) {
    const h = this._house;
    if (!h) return "";
    if (h.error) return `<p class="sub error">${T`Huisinstelling niet geladen: ${esc(h.error)}`}</p>`;
    const d = this._houseDraftGet();
    return `<div class="card section muted" style="margin-top:10px">
      <p class="sub">${t("Huisinstelling: gebruikt door elk apparaat hierboven dat zelf geen weerbron of buitensensor instelt (één buitentemperatuur voor het hele huis).")}</p>
      <table class="form">
        <tr><td>${t("Weerbron")}</td><td>${admin ? `<select class="in" data-house="outdoor_weather"><option value="">${t("Geen")}</option>
          ${pickList(weathers, states, d.outdoor_weather)}</select>` : this._link(d.outdoor_weather || null)}</td></tr>
        <tr><td>${t("Buitensensor")}</td><td>${admin ? `<select class="in" data-house="outdoor_sensor"><option value="">${t("Geen")}</option>
          ${pickList(temps, states, d.outdoor_sensor)}</select>` : this._link(d.outdoor_sensor || null)}</td></tr>
      </table>
    </div>`;
  }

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
    const weightTotal = d.room_sensors.filter((x) => used.has(x.entity_id)).reduce((s, x) => s + (num(x.weight) ?? 0), 0);
    const rows = d.room_sensors.map((x, i) => {
      const raw = num(states[x.entity_id]?.state);
      const name = states[x.entity_id]?.attributes?.friendly_name || x.entity_id;
      const isUsed = used.has(x.entity_id);
      const status = isUsed ? t("gebruikt")
        : skipped[x.entity_id] !== undefined ? (SKIP[skipped[x.entity_id]] || skipped[x.entity_id] || t("niet gebruikt"))
        : (d.saving ? t("wordt opgeslagen…") : "–");
      const corr = num(x.correction) ?? 0;
      const pct = isUsed && weightTotal > 0 ? ((num(x.weight) ?? 0) / weightTotal) * 100 : null;
      return `<tr><td>${this._link(x.entity_id, name)}${states[x.entity_id] ? "" : `<div class="desc">${t("niet gevonden")}</div>`}</td>
        <td>${fmt(raw, 1, " °C")}</td>
        <td>${admin ? `<input type="number" step="0.1" min="-10" max="10" data-sensor="${i}|correction" value="${esc(x.correction)}">` : fmt(corr, 1, " °C")}</td>
        <td>${fmt(raw === null ? null : raw + corr, 1, " °C")}</td>
        <td>${admin ? `<input type="checkbox" data-sensor="${i}|include" ${x.include ? "checked" : ""}>` : (x.include ? t("ja") : t("nee"))}</td>
        <td>${admin ? `<input type="number" step="0.1" min="0" max="10" data-sensor="${i}|weight" value="${esc(x.weight)}">` : fmt(x.weight, 1)}</td>
        <td>${pct === null ? "–" : fmt(pct, 0, "%")}</td>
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
        : t("Er telt geen kamersensor mee. VCC schat de kamer dan uit de meting van de kachel zelf, die warmer is dan de kamer. Een kamersensor maakt de regeling veel beter."),
      t("Gewicht is relatief, geen percentage: een sensor met gewicht 2 telt twee keer zo zwaar als een met gewicht 1, ongeacht het getal zelf. De kolom Aandeel toont hoeveel procent elke sensor nu echt meetelt. Correctie: een vaste plus of min als een sensor te hoog of te laag meet."),
      m.outdoor_temperature != null ? T`Buiten is het ${fmt(m.outdoor_temperature, 1, " °C")}. VCC gebruikt dat om te leren hoeveel warmte je kamer verliest.`
        : t("Er is geen buitentemperatuur. Kies een weerbron, dan kan VCC leren hoeveel warmte je kamer verliest."),
    ]);
    return `
      ${admin ? "" : `<div class="card section muted">${t("Je kunt de sensoren bekijken. Alleen een beheerder kan ze wijzigen.")}</div>`}
      ${this._notes()}
      ${sstory}
      ${this._sec("room", t("Kamersensoren"), `
        ${d.room_sensors.length ? `<div class="scroll"><table class="form"><tr><th>${t("Sensor")}</th><th>${t("Waarde")}</th><th>${t("Correctie")}</th><th>${t("Gecorrigeerd")}</th>
          <th>${t("Telt mee")}</th><th>${t("Gewicht")}</th><th>${t("Aandeel")}</th><th>${t("Status")}</th><th></th></tr>${rows}</table></div>`
          : `<div class="muted">${t("Geen kamersensoren. VCC schat de kamer uit de kachelmeting min wat de kachel te warm meet.")}</div>`}
        <p class="sub">${T`Kamertemperatuur nu: <b>${fmt(room, 2, " °C")}</b> (${esc(SOURCE_NAMES[m.room_source] ? t(SOURCE_NAMES[m.room_source]) : m.room_source || "–")}).`}
          ${t("Een sensor zonder waarde valt weg en de andere gewichten schalen mee.")}</p>
        ${admin ? `<div style="display:flex;gap:8px;margin-top:8px">
          <select class="in new-sensor" style="flex:1"><option value="">${t("Kies een temperatuursensor…")}</option>
            ${pickList(temps.filter((id) => !d.room_sensors.some((x) => x.entity_id === id)), states)}</select>
          <button class="btn add-sensor">${t("Toevoegen")}</button></div>` : ""}`,
        T`${fmt(room, 2, " °C")} uit ${d.room_sensors.filter((x) => x.include).length} van ${d.room_sensors.length} sensoren`)}
      ${this._sec("outdoor", t("Buitentemperatuur"), `
        <table class="form">
          <tr><td>${t("Weerbron (eerst)")}<div class="desc">${t("Een weerdienst, bijvoorbeeld Buienradar. Leeg = gebruikt de huisinstelling hieronder.")}</div></td>
            <td>${admin ? `<select class="in" data-outdoor="outdoor_weather"><option value="">${t("Geen, gebruik de huisinstelling")}</option>
              ${pickList(weathers, states, d.outdoor_weather)}</select>` : this._link(d.outdoor_weather || null)}</td></tr>
          <tr><td>${t("Buitensensor (daarna)")}<div class="desc">${t("Gebruikt als de weerbron geen waarde heeft")}</div></td>
            <td>${admin ? `<select class="in" data-outdoor="outdoor_sensor"><option value="">${t("Geen")}</option>
              ${pickList(temps, states, d.outdoor_sensor)}</select>` : this._link(d.outdoor_sensor || null)}</td></tr>
        </table>
        <p class="sub">${T`Nu: ${fmt(m.outdoor_temperature, 1, " °C")}`}${this._state?.outdoor?.source ? " " + T`uit ${esc(this._state.outdoor.source)}` : ""}.</p>
        ${this._houseOutdoorBlock(admin, states, weathers, temps)}`,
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
      "learning paused": "doorleren staat uit", "hand control on the heater": "handbediening op de kachel" };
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
      "manual stage": "handmatige stand", "hand control on the heater": "handbediening op de kachel", "thermostat off": "thermostaat uit",
      "VCC does not choose the stage": "VCC kiest de stand niet", "heater unavailable": "kachel onbereikbaar", "learning paused": "doorleren staat uit" };
    const modelRows = ["low", "medium", "high"].map((st) => {
      const x = LL[st] || {};
      const set = x.setting ?? v[`lead_${st}`];
      const pw = P[st];
      return `<tr><td>${stage(st)}</td>
        <td>${pw === undefined ? "–" : `<div class="pbar"><div style="width:${Math.min(100, pw)}%"></div></div><span>${fmt(pw, 0, "%")}</span>`}</td>
        <td>${fmt(set, 1, " °C")}</td>
        <td>${x.learned == null ? "–" : fmt(x.learned, 2, " °C")} <span class="muted">(${x.samples ?? 0}×)</span></td>
        <td><b>${fmt(num(x.maximum) !== null ? Math.min(num(x.used ?? set), num(x.maximum)) : (x.used ?? set), 1, " °C")}</b></td></tr>`;
    }).join("");
    const leadUsed = ["low", "medium", "high"].filter((st) => (m.lead_learned?.[st]?.samples ?? 0) >= 3);
    const lstory = this._story([
      L.samples ? t("VCC leert hoeveel vermogen je kamer nodig heeft bij elke buitentemperatuur, uit rustige periodes (zie Leerstatus hieronder voor het aantal).")
        : t("VCC heeft nog niets geleerd. Het leert van rustige perioden van een half uur, als de kamer stabiel is en er geen andere warmtebron is."),
      s.keep_learning === false ? `<b>${t("Doorleren staat uit: VCC leert niets bij en gebruikt wat het al weet. Aanzetten kan bij Bediening.")}</b>`
        : t("Doorleren staat aan: VCC leert doorlopend bij, niet eenmalig. Nieuwe metingen tellen het zwaarst; na een week telt een meting nog half."),
      s.learning_active ? t("Het geleerde stuurt nu mee bij het kiezen van de stand.")
        : t("Het geleerde stuurt nog niet mee: VCC kijkt alleen mee. Zet de ingrijpfactor hoger als je het wilt laten meesturen."),
      leadUsed.length ? T`Hoeveel de kachel te warm meet, is geleerd voor ${leadUsed.map((st) => stage(st)).join(", ")}.`
        : t("Hoeveel de kachel te warm meet, is nog niet geleerd; daarvoor is een kamersensor nodig en moet de kachel een tijd op dezelfde stand draaien."),
    ]);
    return `
      ${this._notes()}
      ${lstory}
      ${this._sec("status", t("Leerstatus"), `<div class="grid">
        <div class="card layer-decide"><h3>${t("Leerstatus")}</h3><div class="big" style="font-size:20px">${esc(REASONS[L.last_reason] ? t(REASONS[L.last_reason]) : L.last_reason || "–")}</div>
          <div class="sub">${T`${L.samples ?? 0} bruikbare periodes geleerd`} · ${s.learning_active ? t("lerende regelaar stuurt mee") : t("alleen meekijken")}</div></div>
        <div class="card layer-measure"><h3>${t("Meting naast schatting")}</h3>
          <div class="big">${fmt(s.eurom_reading, 0, " °C")} → ${fmt(m.room_temperature, 1, " °C")}</div>
          <div class="sub">${T`kachelmeting → kamer (${esc(SOURCE_NAMES[m.room_source] ? t(SOURCE_NAMES[m.room_source]) : m.room_source || "–")}), te warm gemeten nu ${fmt(m.lead, 2, " °C")}`}</div></div>
        <div class="card layer-effect"><h3>${t("Voorspelfout na een uur")}</h3><div class="big">${mae === null ? "–" : fmt(mae, 2, " °C")}</div>
          <div class="sub">${errs.length ? T`gemiddeld over ${errs.length} verwachtingen` : t("nog geen verwachtingen die een uur oud zijn")}</div></div>
      </div>`, T`${L.samples ?? 0} bruikbare periodes geleerd`)}
      ${this._sec("lossviz", t("Warmte nodig per buitentemperatuur"), `${this._lossChart(s)}
        <details class="fold" data-fold="${esc(`quiet|${this._entry}`)}" ${this._foldOpen(`quiet|${this._entry}`) ? "open" : ""}><summary>${t("Wat is een rustige periode?")}</summary>
        ${this._quietText()}</details>`, T`${L.samples ?? 0} rustige periodes`, false, "chart")}
      ${this._sec("loss", t("Basisvermogen: verliesgetal per buitentemperatuur"), `
        ${bandRows ? `<div class="scroll"><table class="form">${bandRows}</table></div>` : `<div class="muted">${t("Nog niets geleerd. VCC gebruikt het startgetal (4 %/°C, Low houdt 18 °C bij 8 °C buiten).")}</div>`}
        <p class="sub">${t("Basisvermogen = verliesgetal × (doel − buiten). Geleerd uit rustige periodes van 30 minuten. Grenzen: 0 tot 100%.")}</p>
        <details class="fold" data-fold="${esc(`whatif|${this._entry}`)}" ${this._foldOpen(`whatif|${this._entry}`) ? "open" : ""}><summary>${t("Wat lerend zou doen bij elke ingrijpfactor")}</summary>
        <table class="form"><tr><th>${t("Ingrijpfactor")}</th><th>${t("Gevraagd vermogen")}</th><th>${t("Ongeveer per blok van 30 min")}</th></tr>${what}</table></details>`, "", false)}
      ${(() => { const infoKey = `model-info|${this._entry}`, infoOpen = this._openInfo.has(infoKey); return this._sec("model", t("Kachelmodel"), `${this._leadCards(s)}
        <p class="sub">${m.room_source === "sensor_group" ? t("Kamersensor aanwezig: VCC meet zelf na.") : `<b>${t("Geen kamersensor: VCC gebruikt de ingestelde waarden.")}</b>`}
          <button class="i" data-key="${esc(infoKey)}" title="${t("Uitleg")}" aria-expanded="${infoOpen}">i</button></p>
        ${infoOpen ? `<p class="desc">${m.room_source === "sensor_group"
          ? t("Je hebt een kamersensor: VCC meet zelf hoeveel de kachel te warm meet als de kachel ruim een uur op dezelfde stand staat, en gebruikt de gemeten waarde vanaf 3 metingen.")
          : t("Er is geen kamersensor, dus VCC kan niet nameten hoeveel de kachel te warm meet en gebruikt de ingestelde waarden. Voeg een kamersensor toe op het tabblad Sensoren voor een betrouwbare kamertemperatuur.")}
          ${T`Naijltijd ${fmt(v.lag_minutes, 0, " min")}.`} ${t("Instellen doe je bij Instellingen, onder deze kachel.")}
          ${m.lead_reason ? T`Laatste: ${esc(LEAD_REASONS[m.lead_reason] ? t(LEAD_REASONS[m.lead_reason]) : m.lead_reason)}.` : ""}</p>` : ""}
        <details class="fold" data-fold="${esc(`cijfers|${this._entry}`)}" ${this._foldOpen(`cijfers|${this._entry}`) ? "open" : ""}><summary>${t("Cijfers per stand")}</summary>
        <div class="scroll"><table class="form"><tr><th>${t("Stand")}</th><th>${t("Vermogen")}</th><th>${t("Te warm gemeten, ingesteld")}</th>
          <th>${t("Te warm gemeten, nagemeten")}</th><th>${t("Gebruikt")}</th></tr>${modelRows}</table></div>
        <p class="desc">${t("Vermogen: hoe hard deze kachel stookt per stand, als deel van High. Dat leert VCC niet; je stelt het in.")}
          ${t("Te warm gemeten: de meter zit in de kachel zelf en voelt de warmte van de kachel, dus terwijl hij stookt geeft hij meer aan dan de kamer echt is. Zonder kamersensor trekt VCC dit af van de kachelmeting om de kamer te schatten; klopt het niet, dan zit de geschatte kamer ernaast.")}</p></details>`,
        T`te warm gemeten ${["low", "medium", "high"].map((st) => fmt(LL[st]?.used ?? v[`lead_${st}`], 1)).join(" / ")} °C`
          + (P.low !== undefined ? " · " + T`vermogen ${fmt(P.low, 0)} / ${fmt(P.medium, 0)} / 100 %` : ""), false); })()}
      ${skipped ? this._sec("skipped", t("Overgeslagen periodes"), `<table class="form">${skipped}</table>`, "", false) : ""}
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
      t("Smart Heating Control bepaalt het doel en het schema. VCC bepaalt hoe de kachel dat doel haalt en vasthoudt. VCC verandert nooit iets in SHC."),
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
      ${this._sec("calls", t("Opdrachten aan de thermostaat"), `
        ${calls ? `<div class="scroll"><table class="form"><tr><th>${t("Tijd")}</th><th>${t("Opdracht")}</th><th>${t("Waarden")}</th><th>${t("Door")}</th><th></th></tr>${calls}</table></div>`
          : `<div class="muted">${t("Nog geen opdrachten vastgelegd.")}</div>`}`, T`${x.calls.length} opdrachten`, false)}`;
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
          { key: "eurom", label: "kachelmeting", color: "var(--vcc-eurom)", points: ser.eurom, step: true, width: 1.4, unit: " °C", digits: 0 },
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
  { short: "Bijsturen", title: "Hoe fel stuurt VCC bij?", keys: ["kp", "ki"],
    intro: "VCC leert hoeveel warmte je kamer nodig heeft. Hier bepaal je hoe fel VCC bijstuurt als het te koud is. Hoeveel het geleerde meetelt (de ingrijpfactor) stel je per kachel in, want een nieuwe kachel weet nog niets." },
  { short: "Jouw kachel", title: "Hoe werkt deze kachel?", scope: "heater", keys: ["intervention", "power_low", "power_medium", "lead_low", "lead_medium", "lead_high", "lead_cap", "lead_fade_after", "lag_minutes", "heater_limit"],
    intro: "Dit hoort bij deze kachel alleen. Vermogen: hoe hard hij stookt op Low en Medium, als deel van High. Te warm gemeten: hoeveel graden de meter in de kachel per stand meer aangeeft dan de kamer. Met een kamersensor meet VCC dat zelf; dan zijn dit startwaarden. Hoeveel VCC hooguit aftrekt, en het vangnet als de kachel al op het doel zit, stel je hier ook in. Ingrijpfactor: hoeveel het geleerde van deze kachel meestuurt; een nieuwe kachel begint op 0 % en leert eerst." },
  { short: "Veiligheid", title: "Wanneer moet de kachel altijd uit?", keys: ["max_overshoot"],
    intro: "Een grens boven het doel waarboven de kachel altijd uit gaat. Dit komt bovenop de beveiliging van de kachel zelf, het vervangt die niet." },
  { short: "Zelf bedienen", title: "Als je zelf de stand kiest", keys: ["manual_expiry", "feedback_delay"],
    intro: "Wat er gebeurt als je de stand zelf kiest, op het scherm of op de kachel, en hoe lang VCC wacht op de kachel." },
];

// Settings that describe the heater itself; everything else is shared by all heaters.
const HEATER_KEYS = ["intervention", "power_low", "power_medium", "lead_low", "lead_medium", "lead_high", "lead_cap", "lead_fade_after", "lag_minutes", "heater_limit", "power_high_watts", "room_max_power_watts"];

const SETTING_GROUPS = [
  { label: "Lerende regeling", keys: ["intervention", "kp", "ki"] },
  { label: "Kachelmodel", keys: ["power_low", "power_medium", "lead_low", "lead_medium", "lead_high", "lead_cap", "lead_fade_after", "lag_minutes", "heater_limit"] },
  { label: "Bandregeling", keys: ["medium", "high", "hysteresis", "delay"] },
  { label: "Veiligheid", keys: ["max_overshoot"] },
  { label: "Bediening en terugmelding", keys: ["manual_expiry", "feedback_delay"] },
  { label: "Stroom", keys: ["power_high_watts", "room_max_power_watts"] },
];
const SPEC_NAMES = {
  power_low: "Vermogen Low", power_medium: "Vermogen Medium",
  intervention: "Ingrijpfactor", kp: "Bijstuurkracht", ki: "Trage correctie", lead_low: "Te warm gemeten op Low",
  lead_medium: "Te warm gemeten op Medium", lead_high: "Te warm gemeten op High", lag_minutes: "Naijltijd",
  lead_cap: "Maximaal te warm gemeten", lead_fade_after: "Vangnet: te warm gemeten afbouwen na",
  medium: "Drempel Medium", high: "Drempel High", hysteresis: "Opnieuw aan vanaf", delay: "Stabiliteitsvertraging",
  max_overshoot: "Maximale overshoot", heater_limit: "Harde grens kachelmeting", manual_expiry: "Handmatige stand en handbediening duren",
  feedback_delay: "Wachttijd terugmelding",
  power_high_watts: "Vermogen op Hoog (W)", room_max_power_watts: "Ruimte-maximum vermogen (W)",
};

// Dutch explanations of the settings (the integration sends English ones).
const SPEC_DESC_NL = {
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
  power_high_watts: "Het eigen vermogen van deze kachel op High, in Watt (Alutherm 2000: 2000 W). Low en Medium (hierboven als percentage van High) worden hier automatisch uit teruggerekend. 0 laat het open: er geldt dan geen huis- of ruimtegrens voor deze kachel.",
  room_max_power_watts: "Maximaal gecombineerd vermogen, in Watt, dat de groep/zekering van deze ruimte mag trekken. 0 betekent geen grens. Werkt alleen samen met een ingesteld Vermogen op Hoog.",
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

const SOURCE_NAMES = { group: "sensorgroep", sensor_group: "sensorgroep", estimate: "schatting", heater_minus_lead: "kachelmeting min te warm gemeten", eurom: "kachelmeting", heater_reading: "kachelmeting", none: "geen" };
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
  [/^Hand control on the heater until (.+)$/, "Handbediening op de kachel tot $1"],
  [/^Holding (\w+)$/, (m, x) => `Houdt ${stage(x)} vast`], [/^Waiting for (\w+)$/, (m, x) => `Wacht op ${stage(x)}`],
  [/^Command failed$/, "Opdracht mislukt"], [/^Off confirmed$/, "Uit bevestigd"],
  [/^OFF requested; awaiting physical confirmation$/, "Uit gevraagd; wacht op bevestiging"], [/^Eco passthrough$/, "Eco van de kachel"],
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
    { key: "reading", name: t("kachelmeting"), path: "eurom_reading", value: fmt(reading, 0, " °C"),
      formula: T`kachelmeting = ${val(reading, 0, " °C")}`, source: T`Gemeten door ${esc(s.source)} (hele graden)`,
      info: t("De temperatuur die de kachel zelf meldt. Die sensor zit bij de kachel en leest hoger dan de kamer zolang de kachel aan staat.") },
    { key: "group", name: t("Sensorgroep"), bypassed: !group, value: group ? fmt(room, 1, " °C") : t("uit"),
      formula: group ? T`Gewogen gemiddelde van ${esc((group.used || []).length)} sensoren` : t("Sensorgroep uit, kamer = kachelmeting − te warm gemeten"),
      source: group && (group.skipped || []).length ? T`Niet meegeteld: ${esc(group.skipped.map((x) => (Array.isArray(x) ? T`${x[0]} (${x[1]})` : x)).join(", "))}` : "",
      info: t("Optionele groep kamersensoren met per sensor een correctie en gewicht. Een sensor die meer dan 2 °C van de rest afwijkt telt tijdelijk niet mee.") },
    { key: "lead", name: t("Te warm gemeten"), symbol: "b, v", bypassed: lead === null, path: "decision.lead",
      value: lead === null ? t("nog niet geleerd") : fmt(lead, 2, " °C"),
      formula: lead === null ? t("Nog niet bekend hoeveel de kachel te warm meet, gebruikt: 0 °C") : T`Te warm gemeten = ${val(lead, 2, " °C")}`,
      source: lead === null ? "" : t("Geleerd uit uitschakelmomenten"),
      info: t("Hoeveel de kachelmeting boven de kamer ligt. Bouwt op als de kachel aan staat en zakt in ongeveer 20 tot 30 minuten weg na uitzetten.") },
    { key: "room", name: t("Kamertemperatuur"), symbol: "T_kamer", result: true, path: "decision.room",
      value: fmt(usedRoom, 1, " °C"),
      formula: room === null
        ? T`Kamertemperatuur = kachelmeting ${val(reading, 0, " °C")} (nog geen schatting)`
        : group ? T`Kamertemperatuur = sensorgroep ${val(room, 2, " °C")}`
        : T`Kamertemperatuur = kachelmeting ${val(reading, 0, " °C")} − te warm gemeten ${val(lead, 2, " °C")} = ${val(room, 2, " °C")}`,
      source: T`Bron: ${esc(SOURCE_NAMES[roomSource] ? t(SOURCE_NAMES[roomSource]) : roomSource || t("kachelmeting"))}`,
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
      info: t("De stand die naar de kachel gaat.") },
  ];

  const effect = [
    { key: "actual", name: t("Bevestiging kachel"), result: true, path: "actual_power", value: stage(s.actual_power),
      formula: T`kachel meldt ${stage(s.actual_power)}`, source: esc(s.feedback?.status ? T`Terugmelding: ${s.feedback.status}` : ""),
      info: t("Wat de kachel zelf terugmeldt. Wijkt die af van de gekozen stand, dan probeert VCC het opnieuw of neemt een handbediening over.") },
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
  "Stroom": "Power",
  "Low {} W · Medium {} W · High {} W": "Low {} W · Medium {} W · High {} W",
  "Vermogen op Hoog (W)": "Power on High (W)",
  "Ruimte-maximum vermogen (W)": "Room power limit (W)",
  "Huis-maximum vermogen": "House power limit",
  "Huis-maximum vermogen: de hoofdaansluiting van het huis, in Watt. Leeg laat de begrenzing uit - dan verandert er niets totdat hier een echt getal staat.":
    "House power limit: the house’s main connection, in Watt. Leave it blank to switch the limit off - nothing changes until a real number is set here.",
  "Vermogen op Hoog per kachel en het ruimte-maximum (groep/zekering) staan hieronder bij elke kachel, in dezelfde Stroom-sectie.":
    "Power on High per heater and the room limit (group/fuse) are below, per heater, in the same Power section.",
  "geen grens": "no limit",
  "Huis-maximum vermogen opgeslagen": "House power limit saved",
  "Het eigen vermogen van deze kachel op High, in Watt (Alutherm 2000: 2000 W). Low en Medium (hierboven als percentage van High) worden hier automatisch uit teruggerekend. 0 laat het open: er geldt dan geen huis- of ruimtegrens voor deze kachel.":
    "This heater’s own power on High, in Watt (Alutherm 2000: 2000 W). Low and Medium (set above as a percent of High) are worked out from this automatically. 0 leaves it unset: no house or room power limit applies to this heater.",
  "Maximaal gecombineerd vermogen, in Watt, dat de groep/zekering van deze ruimte mag trekken. 0 betekent geen grens. Werkt alleen samen met een ingesteld Vermogen op Hoog.":
    "Maximum combined power, in Watt, this room’s own group or fuse may draw. 0 means no limit. Only matters once Power on High is also set.",
  "CV-overzicht": "Heating overview",
  "Warmtevraag en aandeel per ruimte, nu en over een uur": "Heat demand and share per room, now and in an hour",
  "→ {} over 1 uur": "→ {} in 1 hour",
  "{} van de totale vraag nu": "{} of the current total demand",
  "Overzicht": "Overview", "Regelpad": "Control path", "Leren": "Learning", "Optimalisatie": "Optimization", "Meer": "More", "Sensoren": "Sensors", "Instellingen": "Settings",
  "SHC-koppeling": "SHC link", "Uit": "Off", "Automatisch": "Automatic", "Onbekend": "Unknown", "uit": "off", "automatisch": "automatic",
  "Lerende regeling": "Learning control", "Bandregeling": "Band control", "Eco van de kachel": "Heater eco", "1-op-1 doorgeven": "1:1 passthrough",
  "Stand": "Stage", "Veiligheid": "Safety", "SHC": "SHC", "Handbediening": "Hand control", "Kachelmodel": "Heater model", "Cijfers per stand": "Figures per stage",
  "Kamersensor aanwezig: VCC meet zelf na.": "Room sensor present: VCC measures this itself.",
  "Geen kamersensor: VCC gebruikt de ingestelde waarden.": "No room sensor: VCC uses the configured values.",
  "Bediening en terugmelding": "Operation and feedback", "Overig": "Other",
  "Meten": "Measure", "Beslissen": "Decide", "Mengen": "Mix", "Uitvoeren": "Execute", "Effect": "Effect",
  "Temperatuur": "Temperature", "Kamer": "Room", "Doel": "Target", "Kamer en verwachting": "Room and forecast",
  "Kamer (echt)": "Room (actual)", "Verwachting nu": "Forecast now", "Zonder ingreep": "Without intervention", "Vermogen": "Power",
  "Gevraagd vermogen": "Requested power", "Geleverde stand": "Delivered stage", "kachelmeting": "heater reading",
  "Ingrijpfactor": "Intervention factor", "Bijstuurkracht": "Correction strength", "Trage correctie": "Slow correction",
  "Te warm gemeten op Low": "Reads too warm on Low", "Te warm gemeten op Medium": "Reads too warm on Medium", "Te warm gemeten op High": "Reads too warm on High",
  "Naijltijd": "Lead lag", "Drempel Medium": "Medium threshold", "Drempel High": "High threshold", "Opnieuw aan vanaf": "Switch on again from",
  "Stabiliteitsvertraging": "Stability delay", "Maximale overshoot": "Maximum overshoot", "Harde grens kachelmeting": "Hard limit on heater reading",
  "Handmatige stand en handbediening duren": "Manual power and hand control duration", "Wachttijd terugmelding": "Feedback delay",
  "sensorgroep": "sensor group", "schatting": "estimate", "kachelmeting min te warm gemeten": "heater reading minus reading too warm", "geen": "none",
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
  "Kachelapparaat": "Heater device", "VCC-apparaat": "VCC device", "onbereikbaar": "unavailable",
  "Kachel op <b>{}</b>": "Heater on <b>{}</b>", "{} kachels. Klik op een kachel voor de details.": "{} heaters. Click a heater for its details.",
  "{} komt in een volgende versie.": "{} comes in a later version.",
  // overview
  "geschat": "estimated", "kachelmeting (nog geen kamerschatting)": "heater reading (no room estimate yet)",
  "De thermostaat staat uit. Kamer {}, kachel {}.": "The thermostat is off. Room {}, heater {}.",
  "Kamer <b>{}</b>, doel <b>{}</b>.": "Room <b>{}</b>, target <b>{}</b>.", ", {} is gevraagd": ", {} requested",
  "Nog {} te gaan.": "{} to go.", "Het doel is bereikt.": "The target is reached.", "Kamertemperatuur": "Room temperature",
  "Thermostaat staat uit": "Thermostat is off", "Tekort {}": "Shortfall {}", "Bandadvies": "Band advice", "Lerend advies": "Learned advice",
  "Nog niet actief": "Not active yet", "Verschil met band {}": "Difference from band {}", "Gevraagd {}": "Requested {}",
  ", wacht nog {} s": ", waiting {} s", "Blok: {}": "Block: {}", "Waarom": "Why", "Handmatig {}": "Manual {}", "Kachel onbereikbaar": "Heater unavailable",
  "Band: {}": "Band: {}", "Laatste actie: {}": "Last action: {}", "Terugmelding kachel: {}": "Heater feedback: {}", "Temperatuur en stand": "Temperature and stage",
  // control path tab
  "Regelpad niet beschikbaar: {}": "Control path not available: {}", "Meer tonen ({} oudere)": "Show more ({} older)",
  "Geen beslissingen met dit filter in deze periode.": "No decisions with this filter in this period.", "Rekenpad nu": "Calculation path now",
  "Regelpad van {}": "Control path of {}", "Nog geen beslissingen van de apparaten in deze ruimte.": "No decisions yet from the devices in this room.",
  "Laatste keuzes van alle apparaten in deze ruimte, nieuwste eerst": "Latest choices of every device in this room, newest first",
  "Verwacht en gedaan": "Expected and done", "Beslissingen": "Decisions", "Download als JSON voor diagnose": "Download as JSON for diagnosis",
  "Exporteren": "Export", "door {}": "by {}", "overgeslagen": "skipped", "Uitleg": "Explanation", "Berekening": "Calculation",
  // settings
  "Opslaan": "Save", "{} tot {}": "{} to {}", "Je kunt de instellingen bekijken. Alleen een beheerder kan ze wijzigen.": "You can view the settings. Only an administrator can change them.",
  "Werkwijze": "Operating mode", "Elke wijziging komt in het Regelpad.": "Every change is logged in the Control path.",
  // sensors
  "telt niet mee": "not included", "geen waarde": "no value", "wijkt af, tijdelijk uitgesloten": "deviates, temporarily excluded",
  "gebruikt": "used", "niet gebruikt": "not used", "wordt opgeslagen…": "saving…", "niet gevonden": "not found", "ja": "yes", "nee": "no",
  "Verwijderen": "Remove", "Je kunt de sensoren bekijken. Alleen een beheerder kan ze wijzigen.": "You can view the sensors. Only an administrator can change them.",
  "Kamersensoren": "Room sensors", "Sensor": "Sensor", "Waarde": "Value", "Gecorrigeerd": "Corrected", "Telt mee": "Included", "Aandeel": "Share", "Status": "Status",
  "Geen kamersensoren. VCC schat de kamer uit de kachelmeting min wat de kachel te warm meet.": "No room sensors. VCC estimates the room from the heater reading minus how much the heater reads too warm.",
  "Kamertemperatuur nu: <b>{}</b> ({}).": "Room temperature now: <b>{}</b> ({}).",
  "Een sensor zonder waarde valt weg en de andere gewichten schalen mee.": "A sensor without a value drops out and the other weights scale along.",
  "Kies een temperatuursensor…": "Choose a temperature sensor…", "Toevoegen": "Add", "Buitentemperatuur": "Outdoor temperature",
  "Weerbron (eerst)": "Weather source (first)",
  "Een weerdienst, bijvoorbeeld Buienradar. Leeg = gebruikt de huisinstelling hieronder.": "A weather service. Empty = uses the house setting below.",
  "Geen, gebruik de huisinstelling": "None, use the house setting",
  "Huisinstelling: gebruikt door elk apparaat hierboven dat zelf geen weerbron of buitensensor instelt (één buitentemperatuur voor het hele huis).":
    "House setting: used by any device above that sets no weather source or outdoor sensor of its own (one outdoor temperature for the whole house).",
  "Huis-weerbron opgeslagen": "House weather source saved", "Huis-buitensensor opgeslagen": "House outdoor sensor saved",
  "Geen": "None",
  "Buitensensor (daarna)": "Outdoor sensor (then)", "Gebruikt als de weerbron geen waarde heeft": "Used when the weather source has no value",
  "Nu: {}": "Now: {}", "uit {}": "from {}",
  "Elke wijziging hier wordt meteen opgeslagen in de integratie-instellingen (dezelfde als via Configureren) en blijft bewaard na een herstart. De kachel herlaadt kort.": "Every change here is saved at once in the integration settings (the same as Configure) and is kept after a restart. The heater reloads briefly.",
  "Integratie-instellingen openen": "Open integration settings",
  // learning
  "De lerende regelaar zit nog niet in deze versie. Zodra hij er is, zie je hier wat VCC leert.": "This version has no learning controller yet. Once it has, this tab shows what VCC learns.",
  "zonder buitentemperatuur": "without outdoor temperature", "{} tot {} °C buiten": "{} to {} °C outdoor", "nu": "now", "buiten grenzen": "out of bounds",
  "{} periodes (telt af met halfwaardetijd 7 dagen)": "{} periods (fading with a 7-day half-life)", "Leerstatus": "Learning status",
  "{} bruikbare periodes geleerd": "{} usable periods learned", "lerende regelaar stuurt mee": "learning controller is steering", "alleen meekijken": "watching only",
  "Meting naast schatting": "Reading next to estimate", "kachelmeting → kamer ({}), te warm gemeten nu {}": "heater reading → room ({}), reads too warm now {}",
  "Voorspelfout na een uur": "Forecast error after an hour", "gemiddeld over {} verwachtingen": "average over {} forecasts",
  "nog geen verwachtingen die een uur oud zijn": "no forecasts an hour old yet", "Basisvermogen: verliesgetal per buitentemperatuur": "Base power: loss factor per outdoor temperature",
  "Nog niets geleerd. VCC gebruikt het startgetal (4 %/°C, Low houdt 18 °C bij 8 °C buiten).": "Nothing learned yet. VCC uses the starting value (4 %/°C, Low holds 18 °C at 8 °C outdoor).",
  "Basisvermogen = verliesgetal × (doel − buiten). Geleerd uit rustige periodes van 30 minuten. Grenzen: 0 tot 100%.": "Base power = loss factor × (target − outdoor). Learned from calm 30-minute periods. Bounds: 0 to 100%.",
  "Wat lerend zou doen bij elke ingrijpfactor": "What learning would do at each intervention factor", "Ongeveer per blok van 30 min": "Roughly per 30-minute block",
  "Kachelmodel (instellingen)": "Heater model (settings)", "Aanpassen kan in Instellingen.": "Change these in Settings.", "Overgeslagen periodes": "Skipped periods",
  "Kalibratie (kamersensor)": "Calibration (room sensor)", "Alle standen gekalibreerd": "All stages calibrated", "Gekalibreerd: {}": "Calibrated: {}",
  "Nog geen stand gekalibreerd": "No stage calibrated yet", "{}: {} van 3 metingen": "{}: {} of 3 readings", "Details bij Leren → Kachelmodel": "Details under Learning → Heater model",
  "Geleerde waarden wissen": "Reset learned values",
  // SHC
  "<b>{}</b> <span class=\"muted\">({})</span> stuurt {}": "<b>{}</b> <span class=\"muted\">({})</span> controls {}", "in kamer <b>{}</b>": "in room <b>{}</b>",
  "Smart Heating Control (<b>{}</b>) is geïnstalleerd, maar geen kamer noemt {}.": "Smart Heating Control (<b>{}</b>) is installed, but no room uses {}.",
  "Kies deze thermostaat in een kamer van SHC als SHC hem moet sturen.": "Choose this thermostat in an SHC room if SHC should control it.",
  "SHC niet gevonden. Er is geen Smart Heating Control geïnstalleerd en geen andere integratie noemt {}.": "SHC not found. Smart Heating Control is not installed and no other integration uses {}.",
  "doel {} → <b>{}</b>": "target {} → <b>{}</b>",
  "Alleen lezen. VCC stuurt SHC nooit: SHC bepaalt doel en schema, VCC hoe de kachel dat doel vasthoudt.": "Read only. VCC never controls SHC: SHC sets the target and schedule, VCC how the heater holds that target.",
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
  "kachelmeting = {}": "heater reading = {}", "Gemeten door {} (hele graden)": "Measured by {} (whole degrees)",
  "De temperatuur die de kachel zelf meldt. Die sensor zit bij de kachel en leest hoger dan de kamer zolang de kachel aan staat.": "The temperature the heater reports itself. Its sensor sits at the heater and reads higher than the room while the heater is on.",
  "Sensorgroep": "Sensor group", "Gewogen gemiddelde van {} sensoren": "Weighted average of {} sensors",
  "Sensorgroep uit, kamer = kachelmeting − te warm gemeten": "Sensor group off, room = heater reading − reading too warm", "Niet meegeteld: {}": "Not counted: {}",
  "Optionele groep kamersensoren met per sensor een correctie en gewicht. Een sensor die meer dan 2 °C van de rest afwijkt telt tijdelijk niet mee.": "Optional group of room sensors, each with a correction and weight. A sensor more than 2 °C away from the rest is left out for a while.",
  "Te warm gemeten": "Reads too warm", "nog niet geleerd": "not learned yet", "Nog niet bekend hoeveel de kachel te warm meet, gebruikt: 0 °C": "Not known yet how much the heater reads too warm, using 0 °C",
  "Te warm gemeten = {}": "Reads too warm = {}", "Geleerd uit uitschakelmomenten": "Learned from switch-off moments",
  "Hoeveel de kachelmeting boven de kamer ligt. Bouwt op als de kachel aan staat en zakt in ongeveer 20 tot 30 minuten weg na uitzetten.": "How far the heater reading is above the room. It builds up while the heater runs and fades in about 20 to 30 minutes after switching off.",
  "Kamertemperatuur = kachelmeting {} (nog geen schatting)": "Room temperature = heater reading {} (no estimate yet)",
  "Kamertemperatuur = sensorgroep {}": "Room temperature = sensor group {}",
  "Kamertemperatuur = kachelmeting {} − te warm gemeten {} = {}": "Room temperature = heater reading {} − reading too warm {} = {}", "Bron: {}": "Source: {}",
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
  "Regeling: {} · {}": "Control: {} · {}", "lerend": "learning", "band": "band", "De stand die naar de kachel gaat.": "The stage sent to the heater.",
  "Bevestiging kachel": "Heater confirmation", "kachel meldt {}": "heater reports {}", "Terugmelding: {}": "Feedback: {}",
  "Wat de kachel zelf terugmeldt. Wijkt die af van de gekozen stand, dan probeert VCC het opnieuw of neemt een handbediening over.": "What the heater reports back. If it differs from the chosen stage, VCC tries again or takes over a hand control.",
  "Regeling: hoe VCC de kachel stuurt": "Control: how VCC drives the heater",
  "Werkt meteen. De oude en nieuwe regeling, en wie het wijzigde, komen in het Regelpad.": "Takes effect at once. The old and new control, and who changed it, are logged in the Control path.",
  "VCC mengt de bandregeling met wat het over je kamer geleerd heeft, volgens de ingrijpfactor. Bij 0% werkt het precies als de bandregeling.": "VCC mixes band control with what it has learned about your room, by the intervention factor. At 0% it works exactly like band control.",
  "VCC kiest Low, Medium of High uit het verschil tussen doel en kamer, en zet de kachel uit op het doel. Er wordt niets geleerd dat meestuurt.": "VCC picks Low, Medium or High from the difference between target and room, and switches off at the target. Nothing learned is used.",
  "VCC zet de kachel in zijn eigen Eco-stand en laat de stand aan de kachel. VCC zet hem alleen uit als de thermostaat uit staat of het te warm wordt.": "VCC puts the heater in its own Eco preset and leaves the stage to the heater. VCC only switches it off when the thermostat is off or it gets too warm.",
  "VCC stuurt Uit/Aan en het doel 1-op-1 door; de kachel regelt zelf (en kan naar zijn eigen Auto gaan).": "VCC forwards Off/On and the target as they are; the heater regulates itself (and may go to its own Auto).",
  "{} · {}": "{} · {}", " → {} = {}": " → {} = {}", "Low": "Low", "Medium": "Medium", "High": "High",
  "Regeling: wie kiest de stand?": "Control: who chooses the stage?",
  "VCC kiest, en leert van je kamer": "VCC chooses, and learns your room",
  "VCC kiest met vaste drempels": "VCC chooses with fixed thresholds",
  "de kachel kiest zelf (Eco)": "the heater chooses itself (Eco)",
  "de kachel kiest zelf; VCC geeft alleen het doel door": "the heater chooses itself; VCC only passes on the target",
  "Sleep de grepen om in te zoomen, of het venster om te verschuiven": "Drag the handles to zoom, or the window to move",
  "Sleep de grepen om in te zoomen": "Drag the handles to zoom",
  "Bediening": "Controls", "Nu": "Now", "stand automatisch": "stage automatic", "thermostaat uit": "thermostat off", "doel {}": "target {}",
  "gevraagd {}": "requested {}", "stand {}": "stage {}", "{} in deze periode": "{} in this period",
  "{} uit {} van {} sensoren": "{} from {} of {} sensors", "Doel en waarschuwingen": "Target and warnings",
  "{} waarschuwingen": "{} warnings", "{} wijzigingen": "{} changes", "{} opdrachten": "{} commands",
  "Vermogen": "Power", "Te warm gemeten, instelling": "Lead setting", "Geleerd": "Learned", "Gebruikt": "Used",
  "Te warm gemeten, ingesteld": "Lead (set)", "Te warm gemeten, nagemeten": "Lead (measured)",
  "Vermogen: hoe hard deze kachel stookt per stand, als deel van High. Dat leert VCC niet; je stelt het in.": "Power: how hard this heater heats per stage, as part of High. VCC does not learn this; you set it.",
  "Te warm gemeten: de meter zit in de kachel zelf en voelt de warmte van de kachel, dus terwijl hij stookt geeft hij meer aan dan de kamer echt is. Zonder kamersensor trekt VCC dit af van de kachelmeting om de kamer te schatten; klopt het niet, dan zit de geschatte kamer ernaast.": "Reads too warm: the sensor sits inside the heater and feels the heater, so while heating it shows more than the room really is. Without a room sensor VCC subtracts this from the heater reading to estimate the room; if it is wrong, the estimated room is off.",
  "Je hebt een kamersensor: VCC meet zelf hoeveel de kachel te warm meet als de kachel ruim een uur op dezelfde stand staat, en gebruikt de gemeten waarde vanaf 3 metingen.": "You have a room sensor: VCC measures itself how much the heater reads too warm when the heater runs over an hour on one stage, and uses the measured value from 3 samples.",
  "Er is geen kamersensor, dus VCC kan niet nameten hoeveel de kachel te warm meet en gebruikt de ingestelde waarden. Voeg een kamersensor toe op het tabblad Sensoren voor een betrouwbare kamertemperatuur.": "There is no room sensor, so VCC cannot measure how much the heater reads too warm and uses the set values. Add a room sensor on the Sensors tab for a reliable room temperature.",
  "Instellen doe je bij Instellingen, onder deze kachel.": "Change these in Settings, under this heater.",
  "Algemeen: geldt voor alle kachels": "General: applies to all heaters", "Algemeen": "General", "Geen instellingen gevonden.": "No settings found.",
  "Per kachel: vermogen, te warm gemeten, ingrijpfactor en grens": "Per heater: power, reads too warm, intervention factor and limit", "Deze kachel: vermogen, te warm gemeten, ingrijpfactor en grens": "This heater: power, reads too warm, intervention factor and limit",
  "verschilt per kachel: {}": "differs per heater: {}", "Opgeslagen voor alle kachels.": "Saved for all heaters.",
  "Hoe werkt deze kachel?": "How does this heater work?",
  "Dit hoort bij deze kachel alleen. Vermogen: hoe hard hij stookt op Low en Medium, als deel van High. Te warm gemeten: hoeveel graden de meter in de kachel per stand meer aangeeft dan de kamer. Met een kamersensor meet VCC dat zelf; dan zijn dit startwaarden. Hoeveel VCC hooguit aftrekt, en het vangnet als de kachel al op het doel zit, stel je hier ook in. Ingrijpfactor: hoeveel het geleerde van deze kachel meestuurt; een nieuwe kachel begint op 0 % en leert eerst.": "This belongs to this heater only. Power: how hard it heats on Low and Medium, as part of High. Reads too warm: how many degrees the heater's own sensor shows above the room, per stage. With a room sensor VCC measures this itself; these are then start values. How much VCC subtracts at most, and the safety net for when the heater already reads the target, are set here too. Intervention factor: how much the learned part of this heater steers; a new heater starts at 0 % and learns first.",
  "Een grens boven het doel waarboven de kachel altijd uit gaat. Dit komt bovenop de beveiliging van de kachel zelf, het vervangt die niet.": "A limit above the target where the heater always goes off. This comes on top of the heater's own protection; it does not replace it.",
  "Opslaan zet dit voor alle kachels. Elke wijziging werkt meteen en komt in het Regelpad.": "Saving sets this for all heaters. Every change works at once and appears in the Control path.",
  "Elke wijziging werkt meteen en komt in het Regelpad.": "Every change works at once and appears in the Control path.",
  "Kies Alle details rechtsboven voor alle instellingen in een lijst.": "Choose All details, top right, for all settings in one list.", "Naijltijd {}.": "Lag {}.",
  "Hoeveel de kachel te warm meet, wordt per stand geleerd met een kamersensor, als de stand drie naijltijden aan staat; vanaf 3 metingen gebruikt VCC de geleerde waarde. Vermogen en startwaarden pas je aan in Instellingen.":
    "How much the heater reads too warm is learned per stage with a room sensor, once the stage has run for three lag times; from 3 samples VCC uses the learned value. Power and start values are set in Settings.",
  "Laatste: {}.": "Last: {}.", "te warm gemeten {} °C": "reads too warm {} °C", "vermogen {} / {} / 100 %": "power {} / {} / 100 %",
  "kachel uit": "heater off", "geen kamersensor": "no room sensor", "stand nog niet lang genoeg aan": "stage not on long enough yet",
  "onwaarschijnlijke meting": "implausible sample", "handbediening op de kachel": "hand control on the heater", "Vermogen Low": "Power on Low", "Vermogen Medium": "Power on Medium",
  "Laatste uur": "Last hour",
  "De cijfers en berekeningen staan in de ingeklapte blokken hieronder.": "The numbers and calculations are in the folded blocks below.",
  "Alle instellingen in een lijst": "All settings in one list",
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
  "Er telt geen kamersensor mee. VCC schat de kamer dan uit de meting van de kachel zelf, die warmer is dan de kamer. Een kamersensor maakt de regeling veel beter.": "No room sensor counts. VCC then estimates the room from the heater's own reading, which is warmer than the room. A room sensor makes control much better.",
  "Gewicht is relatief, geen percentage: een sensor met gewicht 2 telt twee keer zo zwaar als een met gewicht 1, ongeacht het getal zelf. De kolom Aandeel toont hoeveel procent elke sensor nu echt meetelt. Correctie: een vaste plus of min als een sensor te hoog of te laag meet.": "Weight is relative, not a percentage: a sensor with weight 2 counts twice as much as one with weight 1, whatever the number itself is. The Share column shows what percentage each sensor actually counts for right now. Correction: a fixed plus or minus when a sensor reads too high or too low.",
  "Er is geen buitentemperatuur. Kies een weerbron, dan kan VCC leren hoeveel warmte je kamer verliest.": "There is no outdoor temperature. Choose a weather source, so VCC can learn how much heat your room loses.",
  "VCC heeft nog niets geleerd. Het leert van rustige perioden van een half uur, als de kamer stabiel is en er geen andere warmtebron is.": "VCC has not learned anything yet. It learns from calm half hours, when the room is steady and there is no other heat source.",
  "Het geleerde stuurt nu mee bij het kiezen van de stand.": "What it learned now helps choose the stage.",
  "Het geleerde stuurt nog niet mee: VCC kijkt alleen mee. Zet de ingrijpfactor hoger als je het wilt laten meesturen.": "What it learned does not steer yet: VCC only watches. Raise the intervention factor to let it steer.",
  "Hoeveel de kachel te warm meet, is nog niet geleerd; daarvoor is een kamersensor nodig en moet de kachel een tijd op dezelfde stand draaien.": "How much the heater reads too warm is not learned yet; that needs a room sensor and the heater running on one stage for a while.",
  "Smart Heating Control bepaalt het doel en het schema. VCC bepaalt hoe de kachel dat doel haalt en vasthoudt. VCC verandert nooit iets in SHC.": "Smart Heating Control sets the target and the schedule. VCC decides how the heater reaches and holds that target. VCC never changes anything in SHC.",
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
  "Op {} gaat VCC ervan uit dat de kachel {} meer meet dan de kamer.": "On {} VCC assumes the heater reads {} more than the room.",
  "Geleerd: {}, dat wordt nu gebruikt.": "Learned: {}, which is used now.",
  "Al {} van de 3 metingen geleerd.": "{} of the 3 samples learned so far.",
  "Na een standwissel is het te warm meten na ongeveer {} minuten grotendeels aangepast.": "After a stage change, reading too warm has mostly adjusted after about {} minutes.",
  "Effect: bij doel {} gaat de kachel altijd uit boven {}.": "Effect: at target {} the heater always goes off above {}.",
  "De kachel gaat altijd uit {} boven het doel.": "The heater always goes off {} above the target.",
  "Effect: meet de kachel zelf {} of meer, dan gaat de kachel uit.": "Effect: when the heater itself reads {} or more, the heater goes off.",
  "Effect: een stand die je zelf kiest loopt na {} minuten af; daarna kiest VCC weer.": "Effect: a stage you choose yourself ends after {} minutes; then VCC chooses again.",
  "VCC wacht {} seconden op de bevestiging van de kachel voordat het opnieuw stuurt.": "VCC waits {} seconds for the heater to confirm before sending again.",
  "De kamertemperatuur ({}) is het gemiddelde van {}.": "The room temperature ({}) is the average of {}.",
  "Buiten is het {}. VCC gebruikt dat om te leren hoeveel warmte je kamer verliest.": "Outside it is {}. VCC uses that to learn how much heat your room loses.",
  "VCC heeft <b>{}</b> rustige periodes geleerd. Daaruit weet het hoeveel vermogen je kamer nodig heeft bij elke buitentemperatuur.": "VCC has learned <b>{}</b> calm periods. From those it knows how much power your room needs at each outdoor temperature.",
  "Hoeveel de kachel te warm meet, is geleerd voor {}.": "How much the heater reads too warm is learned for {}.",
  "Let op: SHC stuurde de afgelopen dag iets wat VCC niet verwacht ({}).": "Note: in the last day SHC sent something VCC does not expect ({}).",
  "Stand kiezen": "Choosing the stage",
  "Wanneer gaat de kachel harder?": "When does the heater go up?",
  "De bandregeling kiest de stand uit hoeveel graden het te koud is: een klein verschil geeft Low, groter Medium, veel te koud High.": "Band control picks the stage from how many degrees it is too cold: a small difference gives Low, a larger one Medium, much too cold High.",
  "Hoeveel mag het geleerde meesturen?": "How much may learning steer?",
  "VCC leert hoeveel warmte je kamer nodig heeft. Hier bepaal je hoeveel dat meetelt en hoe fel VCC bijstuurt als het te koud is.": "VCC learns how much heat your room needs. Here you set how much that counts and how strongly VCC corrects when it is too cold.",
  "Jouw kachel": "Your heater",
  "Hoe werkt jouw kachel?": "How does your heater work?",
  "Vertel VCC hoe sterk je kachel per stand is, en hoeveel warmer de eigen meter van de kachel is dan de kamer. Met een kamersensor leert VCC dat laatste zelf; dan zijn dit startwaarden.": "Tell VCC how strong your heater is per stage, and how much warmer the heater's own sensor is than the room. With a room sensor VCC learns the latter itself; these are then start values.",
  "Wanneer moet de kachel altijd uit?": "When must the heater always go off?",
  "Grenzen waarboven de kachel altijd uit gaat. Dit komt bovenop de beveiliging van de kachel zelf, het vervangt die niet.": "Limits above which the heater always goes off. This comes on top of the heater's own protection; it does not replace it.",
  "Zelf bedienen": "Your own control",
  "Als je zelf de stand kiest": "When you choose the stage yourself",
  "Wat er gebeurt als je de stand zelf kiest, op het scherm of op de kachel, en hoe lang VCC wacht op de kachel.": "What happens when you choose the stage yourself, on screen or on the heater, and how long VCC waits for the heater.",
  "Doorleren": "Keep learning", "Aan": "On", "Uit, bevriezen": "Off, freeze",
  "Uit: VCC leert niets meer bij, maar blijft gebruiken wat het al geleerd heeft.": "Off: VCC learns nothing new, but keeps using what it already learned.",
  "Aan: VCC blijft doorlopend leren van je kamer; oudere metingen tellen na een week nog half mee. Zet uit om het geleerde te bevriezen.": "On: VCC keeps learning about your room all the time; after a week older samples count half. Turn off to freeze what it learned.",
  "Doorleren staat uit: VCC leert niets bij en gebruikt wat het al weet. Aanzetten kan bij Bediening.": "Keep learning is off: VCC learns nothing new and uses what it already knows. Turn it on in Controls.",
  "Doorleren staat aan: VCC leert doorlopend bij, niet eenmalig. Nieuwe metingen tellen het zwaarst; na een week telt een meting nog half.": "Keep learning is on: VCC keeps learning, not just once. New samples count most; after a week a sample counts half.",
  "doorleren staat uit": "keep learning is off",
  // notes written by the integration
  "Geleerde waarden gewist": "Learned values reset",
  "De kamersensor \"{}\" geeft nu geen waarde. VCC rekent met de andere sensoren, of met de kachelmeting als er geen andere is.": "The room sensor \"{}\" has no value right now. VCC uses the other sensors, or the heater reading if there is none.",
  "+{}": "+{}",
  // details on the room picture
  "Wijs een onderdeel aan of tik erop voor details.": "Point at a part or tap it for details.",
  "Te warm gemeten nu": "Reads too warm now", "Kamer volgens deze kachel": "Room according to this heater", "onbeschikbaar": "unavailable",
  "nee, uitgezet": "no, switched off", "nee, geen waarde": "no, no value", "De thermostaat staat uit.": "The thermostat is off.",
  "Het plaatje toont het gemiddelde van de kachels.": "The picture shows the average of the heaters.", "Bron": "Source", "niet ingesteld": "not set",
  "Verschil met binnen": "Difference with inside",
  "Hoe kouder buiten, hoe meer warmte de kamer verliest. VCC leert dat per 2 °C buitentemperatuur.": "The colder outside, the more heat the room loses. VCC learns this per 2 °C of outdoor temperature.",
  "Opgenomen vermogen": "Power drawn", "Per °C binnen min buiten": "Per °C inside minus outside", "Geleerd uit": "Learned from", "nog niets: startaanname": "nothing yet: start assumption",
  "Deel van het volle vermogen van de kachels samen, nu nodig om op temperatuur te komen of te blijven.": "Part of the full power of the heaters together, now needed to reach or hold temperature.",
  "Deel van het volle vermogen van de kachel, nu nodig om op temperatuur te komen of te blijven.": "Part of the heater's full power, now needed to reach or hold temperature.",
  "Dit is niet alleen het warmteverlies: ook de kamer die nog opwarmt telt mee. Dikkere pijlen naar buiten tonen hoeveel warmte er nu wegstroomt; de grafiek staat onder Leren.":
    "This isn't only heat loss: a room still warming up counts too. Thicker arrows to the outside show how much heat is flowing out now; the chart is under Learning.",
  "Zonder buitentemperatuur kan VCC dit niet tonen.": "Without an outdoor temperature VCC cannot show this.",
  "Hoort bij {}. Gewicht en correctie pas je aan onder Sensoren.": "Belongs to {}. Change weight and correction under Sensors.",
  "De kachels hebben elk een eigen doel: {}.": "The heaters each have their own target: {}.", "Doel {}.": "Target {}.",
  "kamersensoren": "room sensors", "geen meting": "no reading",
  // the room picture: power drawn, now and weighted
  "nog de startaanname": "still the start assumption", "{} %/°C": "{} %/°C",
  "De kachels nemen nu samen ongeveer {} van hun volle vermogen op": "The heaters together now draw about {} of their full power",
  "De kachel neemt nu ongeveer {} van vol vermogen op": "The heater now draws about {} of full power",
  "opgenomen vermogen": "power drawn", "gewicht {}": "weight {}",
  "gewogen waarde van de kamersensoren": "weighted value of the room sensors",
  "Gewogen waarde van deze kamersensor(en). Gewicht en correctie pas je aan onder Sensoren.": "Weighted value of this room sensor (or sensors). Change weight and correction under Sensors.",
  "Zonder kamersensor zou dit de schatting per kachel zijn:": "Without a room sensor this would be the estimate per heater:",
  // calibration (0.8.1b4)
  "gekalibreerd op {}, {} metingen": "calibrated on {}, {} samples", "gekalibreerd, {} metingen": "calibrated, {} samples", "met {}": "with {}",
  "ingesteld {}, telt hooguit {} (maximum)": "set {}, counts at most {} (maximum)",
  "Koppel tijdelijk een losse sensor (Sensoren, Kamersensoren), laat elke stand ongeveer een uur draaien en haal hem weer weg. Een gekalibreerde stand telt daarna volledig mee, niet alleen het maximum, en blijft bewaard. Beter nog is een vaste tweede sensor.": "Link a separate sensor for a while (Sensors, Room sensors), let each stage run for about an hour and remove it again. A calibrated stage then counts in full, not just the maximum, and is kept. A permanent second sensor is better still.",
  "Zonder sensor leert VCC dit niet bij, dus de kalibratie verandert pas als je weer een sensor koppelt. Leerdata wissen laat de kalibratie staan.": "Without a sensor VCC does not learn this, so the calibration only changes when you link a sensor again. Reset learned data keeps the calibration.",
  "Zeker weten? Klik nogmaals om de kalibratie te wissen": "Sure? Click again to reset the calibration", "Kalibratie wissen": "Reset calibration", "Kalibratie gewist.": "Calibration reset.",
  "Wist de geleerde warmteverliezen. De kachel regelt daarna weer op de band tot er genoeg geleerd is. De kalibratie van te warm gemeten blijft staan.": "Discards the learned heat losses. The heater then uses band control until enough is learned again. The calibration of reads too warm stays.",
  // export/import of settings and learned data, and the Regelpad export (moved here from the Regelpad tab)
  "Export": "Export", "Regelpad exporteren": "Export control path", "Backup downloaden": "Download backup",
  "Backup herstellen": "Restore backup",
  "Regelpad-export: de geschiedenis van metingen, beslissingen en verwachtingen van deze kachel, voor diagnose of om een melding bij toe te voegen.":
    "Control path export: this heater's history of measurements, decisions and forecasts, for diagnosis or to attach to a report.",
  "Instellingen-backup: de instellingen van deze kachel, de kamer- en buitenbron en wat VCC heeft geleerd, als één bestand: handig voor als je de kachel opnieuw instelt, of straks overzet. De geleerde waarden van de kachel zelf (verliesgetal, te warm gemeten) zitten erin; de Regelpad-geschiedenis niet.":
    "Settings backup: this heater's settings, its room/outdoor source and what VCC has learned, as one file: useful when you set the heater up again, or move it later. The heater's own learned values (loss factor, reads too warm) are in it; the Control path history is not.",
  "Herstellen vervangt de huidige instellingen en geleerde data van deze kachel door die uit het bestand, en herlaadt de kachel. VCC controleert het bestand eerst (versie, integratie, elke waarde); klopt er iets niet, dan verandert er niets.":
    "Restoring replaces this heater's current settings and learned data with those from the file, and reloads the heater. VCC checks the file first (version, integration, every value); if anything is wrong, nothing changes.",
  "Instellingen en geleerde data herstellen uit een backup kan alleen een beheerder.": "Only an admin can restore settings and learned data from a backup.",
  "Niet gelukt: {}": "Failed: {}", "Herstellen mislukt: {}": "Restore failed: {}",
  "Herstellen gelukt. De kachel herlaadt met de instellingen en geleerde data uit het bestand.":
    "Restore successful. The heater reloads with the settings and learned data from the file.",
  // second sensor, warnings, safety net (0.8.1b3)
  "Een kamersensor is onbeschikbaar of weg. VCC rekent nu met de kachelmeting min te warm gemeten, tot de sensor terug is.": "A room sensor is unavailable or gone. VCC now uses the heater reading minus reads too warm, until the sensor is back.",
  "Een kamersensor zit ook bij een andere kachel in een andere ruimte. Een sensor hoort bij één ruimte; haal hem bij een van beide weg.": "A room sensor is also used by a heater in another room. A sensor belongs to one room; remove it from one of them.",
  "De kachel meet vaak veel te warm: het vangnet greep in of de correctie zat aan de grens. Plaats een tweede sensor in de kamer, op ooghoogte en uit de buurt van de kachel; dan regelt VCC op die sensor.": "The heater often reads much too warm: the safety net stepped in or the correction was at its limit. Place a second sensor in the room, at eye level and away from the heater; VCC then controls on that sensor.",
  "Er is een melding": "There is a warning",
  "Zonder kamersensor?": "No room sensor?",
  "Koppel tijdelijk een losse sensor, laat elke stand een tijdje draaien en haal hem weer weg: wat VCC dan leert blijft bewaard en wordt gebruikt. Beter nog is een vaste tweede sensor.": "Link a separate sensor for a while, let each stage run for some time and remove it again: what VCC learns is kept and used. A permanent second sensor is better still.",
  "Effect: VCC trekt niets af en neemt de kachelmeting als kamer.": "Effect: VCC subtracts nothing and takes the heater reading as the room.",
  "Effect: het vangnet staat uit.": "Effect: the safety net is off.",
  "De kamersensor \"{}\" is onbeschikbaar of weg. VCC rekent nu met de kachelmeting min te warm gemeten, tot de sensor terug is.": "The room sensor \"{}\" is unavailable or gone. VCC now uses the heater reading minus reads too warm, until the sensor is back.",
  "De kamersensor \"{}\" zit ook bij een andere kachel in een andere ruimte. Een sensor hoort bij één ruimte; haal hem bij een van beide weg.": "The room sensor \"{}\" is also used by a heater in another room. A sensor belongs to one room; remove it from one of them.",
  "Melding: {}": "Warning: {}",
  "nagemeten en bewaard, {} metingen": "measured and kept, {} samples",
  "Effect: VCC schat de kamer hooguit {} lager dan de kachel meet.": "Effect: VCC estimates the room at most {} below the heater reading.",
  "Effect: na {} minuten stoken met de kachelmeting op het doel bouwt de correctie in 30 minuten af naar 0.": "Effect: after {} minutes of heating with the heater reading at the target, the correction fades to 0 in 30 minutes.",
  "Maximaal te warm gemeten": "Maximum reads too warm",
  "Vangnet: te warm gemeten afbouwen na": "Safety net: fade out reads too warm after",
  "Niet opgeslagen: {} hoort al bij {}. Een sensor hoort bij één ruimte; kies een andere sensor of haal hem daar eerst weg.": "Not saved: {} already belongs to {}. A sensor belongs to one room; pick another sensor or remove it there first.",
  "VCC heeft geleerd dat de kachel op {} {} te warm meet, meer dan het maximum van {}. VCC trekt hooguit het maximum af, dus de kamer kan kouder blijven dan het doel. Een vaste tweede sensor lost dat op.": "VCC learned that on {0} the heater reads {1} too warm, more than the maximum of {2}. VCC subtracts at most the maximum, so the room may stay colder than the target. A permanent second sensor solves that.",
  "Het vangnet is nu actief: de kachelmeting zit al op het doel, dus VCC bouwt de correctie af en gaat uit van de kachelmeting.": "The safety net is active now: the heater reading is already at the target, so VCC fades out the correction and goes by the heater reading.",
  // rooms and pictures (0.8.1b2)
  "Zonder ruimte": "No room",
  "Ruimtes": "Rooms",
  "Kamer, geschat": "Room, estimated",
  "Kamer, actueel": "Room, current",
  "op doel": "at target",
  "Kachels": "Heaters",
  "Buiten": "Outside",
  "geen buitentemperatuur": "no outdoor temperature",
  "Te warm gemeten: de meter zit in de kachel zelf. Als de kachel stookt, voelt die meter de kachel en geeft hij meer aan dan de kamer echt is. VCC trekt dat eraf.": "Reads too warm: the sensor sits inside the heater. While the heater runs, that sensor feels the heater and shows more than the room really is. VCC subtracts that.",
  "Doorsnede van de kamer met kachels, kamertemperatuur en buiten": "Cutaway of the room with heaters, room temperature and outside",
  "kamer, geschat": "room, estimated",
  "kamer, actueel": "room, current",
  "buiten": "outside",
  "buitentemperatuur": "outdoor temperature",
  "periodes": "periods",
  "Geleerd, per 2 °C buiten": "Learned, per 2 °C outside",
  "Wat VCC daaruit afleidt": "What VCC derives from it",
  "Startaanname": "Starting assumption",
  "VCC kiest zelf de stand: thermostaat aan, stand op Automatisch, geen handbediening op de kachel en Doorleren aan.": "VCC chooses the stage itself: thermostat on, stage on Automatic, no hand control on the heater and Keep learning on.",
  "De kamer verandert minder dan 0,2 °C per uur. Bij opwarmen of afkoelen gaat warmte in de muren zitten of komt eruit, dan klopt de som niet.": "The room changes less than 0.2 °C per hour. While warming up or cooling down, heat goes into the walls or comes out, and the sum is off.",
  "Geen andere warmtebron. Wordt de kamer warmer terwijl de kachel uit staat (cv, zon, koken), dan pauzeert VCC een uur.": "No other heat source. If the room gets warmer while the heater is off (central heating, sun, cooking), VCC pauses for an hour.",
  "Buiten is minstens 3 °C kouder dan binnen, anders is het verschil te klein om te rekenen.": "Outside is at least 3 °C colder than inside, otherwise the difference is too small to compute with.",
  "Zo'n half uur geeft één getal: het vermogen gedeeld door het verschil tussen binnen en buiten. VCC bewaart het bij de buitentemperatuur van dat moment, in stappen van 2 °C.": "Such a half hour gives one number: the power divided by the difference between inside and outside. VCC stores it with the outdoor temperature of that moment, in steps of 2 °C.",
  "Er is geen minimum. Zonder iets geleerd gaat VCC ervan uit dat Low de kamer op 18 °C houdt bij 8 °C buiten (de stippellijn). Eén rustig half uur weegt al twee keer zo zwaar als die aanname, dus na één periode telt het geleerde voor twee derde.": "There is no minimum. Before learning anything, VCC assumes Low holds the room at 18 °C with 8 °C outside (the dotted line). One quiet half hour already weighs twice as much as that assumption, so after one period the learned part counts for two thirds.",
  "Een periode van een week geleden telt nog voor de helft. Heeft VCC voor een buitentemperatuur nog niets, dan neemt het het gemiddelde van de andere.": "A period from a week ago still counts for half. When VCC has nothing yet for an outdoor temperature, it takes the average of the others.",
  "startwaarde": "start value",
  "Wat is een meting?": "What is a sample?",
  "Als de kachel lang genoeg in dezelfde stand staat, ongeveer drie keer de naijltijd, is de meter in de kachel op temperatuur: dan is ongeveer 95 % van het verschil bereikt. Het verschil tussen de kachel en de kamersensor op dat moment is één meting.": "When the heater stays on one stage long enough, about three lag times, the heater's sensor has warmed up: about 95 % of the difference is reached. The difference between the heater and the room sensor at that moment is one sample.",
  "Waarom 3?": "Why 3?",
  "Eén meting kan toevallig mis zijn, door een open deur of zon op de sensor. Vanaf 3 metingen vertrouwt VCC het gemiddelde; elke nieuwe meting telt daarna voor een vijfde mee.": "One sample can be off by chance, from an open door or sun on the sensor. From 3 samples VCC trusts the average; after that each new sample counts for one fifth.",
  "Altijd uit": "Always off",
  "High moet bij meer graden te koud beginnen dan Medium.": "High must start at more degrees too cold than Medium.",
  "Om heen en weer springen te voorkomen geldt ook Opnieuw aan vanaf en de stabiliteitsvertraging.": "To prevent switching back and forth, On again from and the stability delay also apply.",
  "Medium moet meer vermogen hebben dan Low.": "Medium must have more power than Low.",
  "De balk onder het vermogen laat zien hoeveel het geleerde van deze kachel meebeslist naast de standen (de ingrijpfactor).": "The bar under the power shows how much the learned part of this heater decides next to the stages (the intervention factor).",
  "Ruimte": "Room",
  "De ruimte is het gebied in Home Assistant, net als bij Apparaten. Nieuwe ruimtes maak je in Home Assistant onder Instellingen, Gebieden.": "The room is the area in Home Assistant, the same as under Devices. You create new rooms in Home Assistant under Settings, Areas.",
  "Ruimte opgeslagen.": "Room saved.",
  "Alle instellingen staan ook in een lijst hieronder.": "All settings are also in a list below.",
  "Warmte nodig per buitentemperatuur": "Heat needed per outdoor temperature",
  "Wat is een rustige periode?": "What is a quiet period?",
  "een half uur waarin VCC zuiver kan meten": "a half hour in which VCC can measure cleanly",
  "{} kachels": "{} heaters",
  "gemiddelde van {} kachels": "average of {} heaters",
  "{} te koud": "{} too cold",
  "{} te warm": "{} too warm",
  "{} van vol vermogen": "{} of full power",
  "{} kouder dan binnen": "{} colder than inside",
  "{} tot {} °C buiten: {} %/°C uit {} periodes": "{} to {} °C outside: {} %/°C from {} periods",
  "nu {}: {}": "now {}: {}",
  "Vermogen nodig om {} te houden, per buitentemperatuur": "Power needed to hold {}, per outdoor temperature",
  "Low = {}": "Low = {}",
  "Vermogen dat nodig is om {} te houden, als deel van High. Elke stip is een buitentemperatuur van 2 °C breed; hoe groter, hoe meer rustige periodes erachter zitten. De blokjes onderaan tellen ze.": "Power needed to hold {}, as part of High. Each dot is an outdoor temperature range 2 °C wide; the bigger, the more quiet periods behind it. The blocks below count them.",
  "nagemeten, {} metingen": "measured, {} samples",
  "{} van 3 metingen, nog startwaarde": "{} of 3 samples, still the start value",
  "De kamer ({}) is op of boven het doel: de kachel gaat uit.": "The room ({}) is at or above the target: the heater goes off.",
  "De kamer ({}) is {} te koud, dus de kachel gaat op {}.": "The room ({}) is {} too cold, so the heater goes to {}.",
  "kamer {}": "room {}",
  "standen {}": "stages {}",
  "geleerd {}": "learned {}",
  "{} rustige periodes": "{} quiet periods",
  "Bijsturen": "Correcting",
  "Hoe fel stuurt VCC bij?": "How hard does VCC correct?",
  "VCC leert hoeveel warmte je kamer nodig heeft. Hier bepaal je hoe fel VCC bijstuurt als het te koud is. Hoeveel het geleerde meetelt (de ingrijpfactor) stel je per kachel in, want een nieuwe kachel weet nog niets.": "VCC learns how much heat your room needs. Here you set how hard VCC corrects when it is too cold. How much the learned part counts (the intervention factor) is set per heater, because a new heater knows nothing yet.",
};
