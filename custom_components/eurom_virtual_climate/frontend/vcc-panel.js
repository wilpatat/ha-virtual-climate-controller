// VCC sidebar panel. Plain web component, no build step.
// Every user can look; changing settings is for admins (later tabs).

const DOMAIN = "eurom_virtual_climate";

const TABS = [
  { id: "overview", label: "Overzicht" },
  { id: "path", label: "Regelpad" },
  { id: "learning", label: "Leren" },
  { id: "sensors", label: "Sensoren" },
  { id: "settings", label: "Instellingen" },
  { id: "shc", label: "SHC-koppeling" },
];

const STAGE_NAMES = { off: "Uit", low: "Low", medium: "Medium", high: "High", auto: "Automatisch", unknown: "Onbekend" };
const MODE_NAMES = { learning: "Lerende regeling", band: "Bandregeling", eco: "Eco van de Eurom", passthrough: "1-op-1 doorgeven" };

const fmt = (v, digits = 1, unit = "") =>
  v === null || v === undefined || Number.isNaN(Number(v))
    ? "–"
    : `${Number(v).toLocaleString("nl-NL", { minimumFractionDigits: digits, maximumFractionDigits: digits })}${unit}`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const stage = (s) => STAGE_NAMES[s] || s || "–";

const STYLE = `
  :host { display: block; height: 100%; background: var(--primary-background-color); color: var(--primary-text-color);
    font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif);
    --vcc-measure: rgba(120, 160, 200, 0.12); --vcc-decide: rgba(150, 130, 190, 0.12);
    --vcc-mix: rgba(200, 170, 110, 0.13); --vcc-execute: rgba(110, 170, 140, 0.13); --vcc-effect: rgba(190, 130, 130, 0.11);
    --vcc-line: var(--divider-color, rgba(127,127,127,0.25)); --vcc-muted: var(--secondary-text-color); }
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
  .card { overflow-x: auto; }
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
  .layer { border-radius: 12px; padding: 10px 12px; border: 1px solid var(--vcc-line); }
  .layer > h4 { margin: 0 0 8px; font-size: 12px; font-weight: 500; letter-spacing: .04em; text-transform: uppercase; color: var(--vcc-muted); }
  .blocks { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 8px; }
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
    this._openCalc = new Set();
    this._openRows = new Set();
    this._filters = new Set(KINDS.map((k) => k.id));
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._init();
  }

  set narrow(v) { this.toggleAttribute("narrow", !!v); }
  set panel(p) { this._panel = p; }

  disconnectedCallback() { this._stop(); }
  connectedCallback() { if (this._hass && this._entry && !this._unsub) this._start(); }

  async _init() {
    this._render();
    try {
      const res = await this._hass.callWS({ type: `${DOMAIN}/panel/heaters` });
      this._heaters = res.heaters || [];
      this._isAdmin = !!res.is_admin;
      const saved = localStorage.getItem("vcc-panel-entry");
      const pick = this._heaters.find((h) => h.entry_id === saved) || this._heaters[0];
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
        (rec) => { if (entry === this._entry) { this._forecasts.push(rec); if (this._tab === "path") this._render(); } },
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
      const res = await this._hass.callWS({ type: `${DOMAIN}/panel/path`, entry_id: entry });
      if (entry !== this._entry) return;
      this._records = res.records || [];
      this._unsubPath = await this._hass.connection.subscribeMessage(
        (rec) => {
          if (entry !== this._entry) return;
          this._records.push(rec);
          if (this._records.length > 500) this._records.shift();
          if (this._tab === "path") this._render();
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
    const start = new Date(Date.now() - 24 * 3600 * 1000);
    try {
      const res = await this._hass.callWS({
        type: "history/history_during_period", start_time: start.toISOString(), entity_ids: ids,
        minimal_response: false, no_attributes: false, significant_changes_only: false,
      });
      this._history = { start, heater, data: res };
      this._historyAt = Date.now();
    } catch (err) {
      this._history = { error: err.message || String(err) };
    }
    this._render();
  }

  _editing() {
    const a = this.shadowRoot.activeElement;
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

  async _save(payload, reload = false) {
    this._notice = null;
    try {
      const res = await this._hass.callWS({ ...payload, entry_id: this._entry });
      if (reload || res.reloading) {
        this._notice = { text: "Opgeslagen. De kachel herlaadt met de nieuwe sensoren." };
        setTimeout(() => { this._start(); this._loadSettings(); }, 2500);
      } else if (res && res.specs) {
        this._settings = res; this._drafts = {};
        this._notice = { text: "Opgeslagen." };
      } else {
        this._notice = { text: "Opgeslagen." };
      }
    } catch (err) {
      this._notice = { text: err.message || String(err), error: true };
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
    if (this._history && !this._history.error && Date.now() - this._historyAt > 5 * 60 * 1000) {
      this._historyAt = Date.now();
      this._loadHistory();
    }
    const heaters = this._heaters.map((h) =>
      `<option value="${esc(h.entry_id)}" ${h.entry_id === this._entry ? "selected" : ""}>${esc(h.name)}</option>`).join("");
    const tabs = TABS.map((t) =>
      `<button role="tab" data-tab="${t.id}" aria-selected="${t.id === this._tab}">${t.label}</button>`).join("");
    this.shadowRoot.innerHTML = `
      <style>${STYLE}</style>
      <header>
        <button class="menu" title="Menu" aria-label="Menu">☰</button>
        <h1>VCC</h1>
        ${this._heaters.length > 1 ? `<select aria-label="Kachel">${heaters}</select>` : ""}
      </header>
      <nav role="tablist">${tabs}</nav>
      <main>${this._body()}</main>`;
    const root = this.shadowRoot;
    root.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => this._selectTab(b.dataset.tab)));
    const sel = root.querySelector("header select");
    if (sel) sel.addEventListener("change", () => {
      this._entry = sel.value;
      localStorage.setItem("vcc-panel-entry", sel.value);
      this._start();
    });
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
    }));
    root.querySelectorAll("button[data-save]").forEach((b) => b.addEventListener("click", () => {
      const key = b.dataset.save;
      if (this._drafts[key] !== undefined) this._save({ type: `${DOMAIN}/panel/set_value`, key, value: Number(this._drafts[key]) });
    }));
    root.querySelectorAll("input[type=range][data-spec]").forEach((el) => el.addEventListener("change", () => {
      this._save({ type: `${DOMAIN}/panel/set_value`, key: el.dataset.spec, value: Number(el.value) });
    }));
    const mode = root.querySelector("select[data-mode]");
    if (mode) mode.addEventListener("change", () => this._save({ type: `${DOMAIN}/panel/set_operating_mode`, operating_mode: mode.value }));
    root.querySelectorAll("[data-sensor]").forEach((el) => el.addEventListener(el.type === "checkbox" ? "change" : "input", () => {
      const [i, field] = el.dataset.sensor.split("|");
      const d = this._sensorDraftGet();
      d.room_sensors[i][field] = el.type === "checkbox" ? el.checked : el.value;
      d.dirty = true;
      root.querySelector("button.save-sensors").disabled = false;
    }));
    root.querySelectorAll("button[data-remove]").forEach((b) => b.addEventListener("click", () => {
      const d = this._sensorDraftGet(); d.room_sensors.splice(Number(b.dataset.remove), 1); d.dirty = true; this._render();
    }));
    const add = root.querySelector("button.add-sensor");
    if (add) add.addEventListener("click", () => {
      const inp = root.querySelector("input.new-sensor");
      const id = (inp.value || "").trim();
      if (!/^sensor\.[a-z0-9_]+$/.test(id)) { this._notice = { text: "Kies een sensor (sensor.…).", error: true }; this._render(); return; }
      const d = this._sensorDraftGet();
      if (!d.room_sensors.some((x) => x.entity_id === id)) d.room_sensors.push({ entity_id: id, include: true, weight: 1, correction: 0 });
      d.dirty = true; this._render();
    });
    root.querySelectorAll("input[data-outdoor]").forEach((el) => el.addEventListener("input", () => {
      const d = this._sensorDraftGet(); d[el.dataset.outdoor] = el.value.trim(); d.dirty = true;
      root.querySelector("button.save-sensors").disabled = false;
    }));
    const saveS = root.querySelector("button.save-sensors");
    if (saveS) saveS.addEventListener("click", () => {
      const d = this._sensorDraftGet();
      this._save({ type: `${DOMAIN}/panel/set_options`,
        room_sensors: d.room_sensors.map((x) => ({ entity_id: x.entity_id, include: !!x.include,
          weight: Number(x.weight), correction: Number(x.correction) })),
        outdoor_weather: d.outdoor_weather || null, outdoor_sensor: d.outdoor_sensor || null }, true);
    });
    const wipe = root.querySelector("button.reset-learning");
    if (wipe) wipe.addEventListener("click", () => {
      if (this._confirmWipe) { this._confirmWipe = false; this._save({ type: `${DOMAIN}/panel/reset_learning` }, false); }
      else { this._confirmWipe = true; this._render(); }
    });
    const exp = root.querySelector("button.export");
    if (exp) exp.addEventListener("click", () => this._export());
    root.querySelector(".menu").addEventListener("click", () =>
      this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true })));
  }

  _body() {
    if (this._error) return `<div class="card">Fout: ${esc(this._error)}</div>`;
    if (!this._heaters.length && this._hass) return `<div class="soon">Nog geen kachel ingesteld.</div>`;
    if (!this._state) return `<div class="soon">Laden…</div>`;
    if (this._tab === "overview") return this._overview();
    if (this._tab === "path") return this._pathTab();
    if (this._tab === "settings") return this._settingsTab();
    if (this._tab === "sensors") return this._sensorsTab();
    if (this._tab === "learning") return this._learningTab();
    if (this._tab === "shc") return this._shcTab();
    const tab = TABS.find((t) => t.id === this._tab);
    return `<div class="soon">${esc(tab ? tab.label : "")} komt in een volgende versie.</div>`;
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
         <div class="sub">${esc(SOURCE_NAMES[roomSource] || roomSource || "geschat")} · Eurom-meting ${fmt(s.eurom_reading, 0, " °C")}</div>`
      : `<div class="big ${this._changed("eurom_reading")}">${fmt(s.eurom_reading, 0, " °C")}</div>
         <div class="sub">Eurom-meting (nog geen kamerschatting)</div>`;
    const off = s.mode === "off";
    return `
      <div class="grid">
        <div class="card layer-measure"><h3>Kamertemperatuur</h3>${roomCard}</div>
        <div class="card layer-measure"><h3>Doel</h3>
          <div class="big ${this._changed("target")}">${fmt(s.target, 1, " °C")}</div>
          <div class="sub">${off ? "Thermostaat staat uit" : `Tekort ${fmt(s.delta, 1, " °C")}`}
          ${s.climate ? ` · ${esc(s.climate)}` : ""}</div></div>
        <div class="card layer-decide"><h3>Bandadvies</h3>
          <div class="big ${this._changed("band")}">${fmt(bandPct, 0, "%")}</div>
          <div class="sub">${stage(d.band_stage ?? band.stage)}</div></div>
        <div class="card layer-decide"><h3>Lerend advies</h3>
          <div class="big">${learned == null ? "–" : fmt(learned, 0, "%")}</div>
          <div class="sub">${learned == null ? "Nog niet actief" : `Verschil met band ${fmt(d.learned_minus_band, 0, "%")}`}</div></div>
        <div class="card layer-mix"><h3>Gevraagd vermogen</h3>
          <div class="big">${requested == null ? fmt(bandPct, 0, "%") : fmt(requested, 0, "%")}</div>
          <div class="sub">Ingrijpfactor <span data-show="intervention">${intervention == null ? "0%" : fmt(intervention, 0, "%")}</span></div>
          ${this._isAdmin && this._spec("intervention") ? `<input type="range" data-spec="intervention" min="0" max="100" step="5"
            value="${esc(intervention ?? 0)}" aria-label="Ingrijpfactor">` : ""}</div>
        <div class="card layer-execute"><h3>Stand</h3>
          <div class="big ${this._changed("actual_power")}">${stage(s.actual_power)}</div>
          <div class="sub">Gevraagd ${stage(shown)}${s.pending ? `, wacht nog ${s.remaining} s` : ""}
          ${d.plan ? `<br>Blok: ${esc(d.plan)}` : ""}</div></div>
      </div>
      <div class="card why">
        <h3>Waarom</h3>
        <p><b>${esc(s.status)}</b><span class="badge">${esc(MODE_NAMES[s.operating_mode] || s.operating_mode)}</span>
          ${s.manual_power && s.manual_power !== "auto" ? `<span class="badge">Handmatig ${stage(s.manual_power)}</span>` : ""}
          ${s.available ? "" : `<span class="badge">Kachel onbereikbaar</span>`}</p>
        <p>${esc(s.reason || "")}</p>
        ${band.explanation ? `<p class="muted">Band: ${esc(band.explanation)}</p>` : ""}
        ${s.last_action ? `<p class="muted">Laatste actie: ${esc(s.last_action)}</p>` : ""}
        ${s.feedback?.status ? `<p class="muted">Terugmelding Eurom: ${esc(s.feedback.status)}</p>` : ""}
      </div>
      <div class="card chart"><h3>Afgelopen 24 uur</h3>${this._chart()}</div>`;
  }

  _pathTab() {
    const live = this._calcView(this._state, "live");
    let timeline;
    if (this._pathError) timeline = `<div class="muted">Regelpad niet beschikbaar: ${esc(this._pathError)}</div>`;
    else if (!this._records) timeline = `<div class="muted">Laden…</div>`;
    else {
      const rows = this._records.filter((r) => this._filters.has(r.kind)).slice().reverse();
      timeline = rows.length ? rows.map((r) => this._row(r)).join("") : `<div class="muted">Geen beslissingen met dit filter.</div>`;
    }
    const chips = KINDS.map((k) =>
      `<button class="chip" data-kind="${k.id}" aria-pressed="${this._filters.has(k.id)}">${k.label}</button>`).join("");
    return `
      <div class="card"><h3>Rekenpad nu</h3>${live}</div>
      <div class="card chart"><h3>Verwacht en gedaan</h3>${this._expectedChart()}</div>
      <div class="toolbar"><b>Beslissingen</b><span class="spacer"></span>${chips}
        <button class="chip export" title="Download als JSON voor diagnose">Exporteren</button></div>
      <div class="timeline">${timeline}</div>`;
  }

  _row(r) {
    const s = r.state || {};
    const open = this._openRows.has(r.time);
    const t = new Date(r.time);
    const when = t.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const day = t.toLocaleDateString("nl-NL", { day: "numeric", month: "short" });
    const kind = (KINDS.find((k) => k.id === r.kind) || {}).label || r.kind;
    return `<div class="row"><button data-time="${esc(r.time)}" aria-expanded="${open}">
        <span class="when" title="${esc(day)}">${when}</span>
        <span class="what">${r.note
          ? `<b>${esc(r.note)}</b>${r.user ? ` <span class="muted">door ${esc(r.user)}</span>` : ""}`
          : `<b>${stage(s.pending || s.commanded)}</b> · ${esc(s.status)}<br>
          <span class="muted">${esc(s.reason || s.last_action || "")}</span>`}</span>
        <span class="kind">${esc(kind)}</span></button>
      ${open ? `<div class="open">${this._calcView(s, r.time)}</div>` : ""}</div>`;
  }

  _calcView(state, scope) {
    return `<div class="layers">${calcPath(state).map((layer) => `
      <div class="layer layer-${layer.id}"><h4>${layer.label}</h4><div class="blocks">
        ${layer.blocks.map((b) => this._block(b, `${scope}|${b.key}`, scope === "live")).join("")}
      </div></div>`).join("")}</div>`;
  }

  _block(b, key, live) {
    const info = this._openInfo.has(key);
    const calcOpen = this._openCalc.has(key);
    const flash = live && b.path ? this._changed(b.path) : "";
    return `<div class="block ${b.bypassed ? "bypassed" : ""} ${b.result ? "result" : ""}">
      <div class="head"><span class="name">${esc(b.name)}</span>
        ${b.bypassed ? `<span class="tag">overgeslagen</span>` : ""}
        <button class="i" data-key="${esc(key)}" title="Uitleg" aria-expanded="${info}">i</button></div>
      <div class="val ${flash}">${b.value}</div>
      ${b.formula ? `<details data-key="${esc(key)}" ${calcOpen ? "open" : ""}><summary>Berekening</summary>
        <div class="formula">${b.formula}</div>
        ${b.source ? `<div class="src">${b.source}</div>` : ""}</details>` : ""}
      ${info ? `<div class="info">${b.info}${b.symbol ? ` <span class="sym">(${esc(b.symbol)})</span>` : ""}</div>` : ""}
    </div>`;
  }

  _spec(key) { return (this._settings?.specs || []).find((x) => x.key === key); }

  _notes() {
    return this._notice ? `<div class="note ${this._notice.error ? "err" : ""}">${esc(this._notice.text)}</div>` : "";
  }

  _settingsTab() {
    const st = this._settings;
    if (!st) return `<div class="soon">Laden…</div>`;
    if (st.error) return `<div class="card">Fout: ${esc(st.error)}</div>`;
    const admin = this._isAdmin;
    const used = new Set();
    const groups = SETTING_GROUPS.map((g) => {
      const specs = g.keys.map((k) => this._spec(k)).filter(Boolean);
      specs.forEach((x) => used.add(x.key));
      return { ...g, specs };
    });
    const rest = (st.specs || []).filter((x) => !used.has(x.key));
    if (rest.length) groups.push({ label: "Overig", specs: rest });
    const row = (x) => {
      const draft = this._drafts?.[x.key];
      const input = admin
        ? `<input type="number" data-spec="${x.key}" min="${x.min}" max="${x.max}" step="${x.step}" value="${esc(draft ?? x.value)}">
           <span class="muted">${esc(x.unit)}</span>
           <button class="btn" data-save="${x.key}" ${draft === undefined ? "disabled" : ""}>Opslaan</button>`
        : `<b>${fmt(x.value, String(x.step).includes(".") ? 1 : 0)}</b> <span class="muted">${esc(x.unit)}</span>`;
      return `<tr><td>${esc(SPEC_NAMES[x.key] || x.name)}<div class="desc">${esc(x.description || "")}
        <span class="sym">(${esc(x.min)} tot ${esc(x.max)} ${esc(x.unit)})</span></div></td><td style="white-space:nowrap">${input}</td></tr>`;
    };
    const modes = (st.operating_modes || []).map((m) =>
      `<option value="${m}" ${m === st.operating_mode ? "selected" : ""}>${esc(MODE_NAMES[m] || m)}</option>`).join("");
    return `
      ${admin ? "" : `<div class="card section muted">Je kunt de instellingen bekijken. Alleen een beheerder kan ze wijzigen.</div>`}
      ${this._notes()}
      <div class="card section"><h3>Werkwijze</h3>
        ${admin ? `<select class="in" data-mode>${modes}</select>` : `<b>${esc(MODE_NAMES[st.operating_mode] || st.operating_mode)}</b>`}
        <div class="desc muted" style="font-size:12px;margin-top:6px">Elke wijziging komt in het Regelpad.</div></div>
      ${groups.filter((g) => g.specs.length).map((g) => `<div class="card section"><h3>${g.label}</h3>
        <table class="form">${g.specs.map(row).join("")}</table></div>`).join("")}`;
  }

  _sensorDraftGet() {
    if (!this._sensorDraft) {
      const st = this._settings || {};
      this._sensorDraft = {
        room_sensors: (st.room_sensors || []).map((x) => ({ include: true, weight: 1, correction: 0, ...x })),
        outdoor_weather: st.outdoor_weather || "", outdoor_sensor: st.outdoor_sensor || "", dirty: false,
      };
    }
    return this._sensorDraft;
  }

  _sensorsTab() {
    const st = this._settings;
    if (!st) return `<div class="soon">Laden…</div>`;
    if (st.error) return `<div class="card">Fout: ${esc(st.error)}</div>`;
    const admin = this._isAdmin;
    const d = this._sensorDraftGet();
    const m = this._state?.measurement || {};
    const group = m.group_result || {};
    const used = new Set(group.used || []);
    const skipped = Object.fromEntries((group.skipped || []).map((x) => (Array.isArray(x) ? x : [x, ""])));
    const SKIP = { "not included": "telt niet mee", "no value": "geen waarde", outlier: "wijkt af, tijdelijk uitgesloten" };
    const states = this._hass.states || {};
    const rows = d.room_sensors.map((x, i) => {
      const raw = num(states[x.entity_id]?.state);
      const name = states[x.entity_id]?.attributes?.friendly_name || x.entity_id;
      const status = used.has(x.entity_id) ? "gebruikt"
        : skipped[x.entity_id] !== undefined ? (SKIP[skipped[x.entity_id]] || skipped[x.entity_id] || "niet gebruikt")
        : (d.dirty ? "nog niet opgeslagen" : "–");
      const corr = num(x.correction) ?? 0;
      return `<tr><td>${esc(name)}<div class="desc">${esc(x.entity_id)}</div></td>
        <td>${fmt(raw, 1, " °C")}</td>
        <td>${admin ? `<input type="number" step="0.1" min="-10" max="10" data-sensor="${i}|correction" value="${esc(x.correction)}">` : fmt(corr, 1, " °C")}</td>
        <td>${fmt(raw === null ? null : raw + corr, 1, " °C")}</td>
        <td>${admin ? `<input type="checkbox" data-sensor="${i}|include" ${x.include ? "checked" : ""}>` : (x.include ? "ja" : "nee")}</td>
        <td>${admin ? `<input type="number" step="0.1" min="0" max="10" data-sensor="${i}|weight" value="${esc(x.weight)}">` : fmt(x.weight, 1)}</td>
        <td>${esc(status)}</td>
        <td>${admin ? `<button class="btn" data-remove="${i}" title="Verwijderen">✕</button>` : ""}</td></tr>`;
    }).join("");
    const temps = Object.keys(states).filter((id) => id.startsWith("sensor.") && states[id].attributes?.device_class === "temperature");
    const weathers = Object.keys(states).filter((id) => id.startsWith("weather."));
    const room = m.room_temperature;
    return `
      ${admin ? "" : `<div class="card section muted">Je kunt de sensoren bekijken. Alleen een beheerder kan ze wijzigen.</div>`}
      ${this._notes()}
      <div class="card section"><h3>Kamersensoren</h3>
        ${d.room_sensors.length ? `<table class="form"><tr><th>Sensor</th><th>Waarde</th><th>Correctie</th><th>Gecorrigeerd</th>
          <th>Telt mee</th><th>Gewicht</th><th>Status</th><th></th></tr>${rows}</table>`
          : `<div class="muted">Geen kamersensoren. VCC schat de kamer uit de Eurom-meting min de kachelvoorsprong.</div>`}
        <p class="sub">Kamertemperatuur nu: <b>${fmt(room, 2, " °C")}</b> (${esc(SOURCE_NAMES[m.room_source] || m.room_source || "–")}).
          Een sensor zonder waarde valt weg en de andere gewichten schalen mee.</p>
        ${admin ? `<div style="display:flex;gap:8px;margin-top:8px"><input type="text" class="new-sensor" list="vcc-temps" placeholder="sensor.…">
          <datalist id="vcc-temps">${temps.map((t) => `<option value="${esc(t)}">${esc(states[t].attributes.friendly_name || "")}</option>`).join("")}</datalist>
          <button class="btn add-sensor">Toevoegen</button></div>` : ""}
      </div>
      <div class="card section"><h3>Buitentemperatuur</h3>
        <table class="form">
          <tr><td>Weerbron (eerst)<div class="desc">Bijvoorbeeld weather.buienradar</div></td>
            <td>${admin ? `<input type="text" data-outdoor="outdoor_weather" list="vcc-weather" value="${esc(d.outdoor_weather)}">
              <datalist id="vcc-weather">${weathers.map((w) => `<option value="${esc(w)}">`).join("")}</datalist>` : esc(d.outdoor_weather || "–")}</td></tr>
          <tr><td>Buitensensor (daarna)</td>
            <td>${admin ? `<input type="text" data-outdoor="outdoor_sensor" list="vcc-temps" value="${esc(d.outdoor_sensor)}">` : esc(d.outdoor_sensor || "–")}</td></tr>
        </table>
        <p class="sub">Nu: ${fmt(m.outdoor_temperature, 1, " °C")}${this._state?.outdoor?.source ? ` uit ${esc(this._state.outdoor.source)}` : ""}.</p>
      </div>
      ${admin ? `<button class="btn primary save-sensors" ${d.dirty ? "" : "disabled"}>Opslaan</button>
        <span class="muted" style="font-size:12px;margin-left:8px">Opslaan herlaadt de kachel, net als bij Configureren.</span>` : ""}`;
  }

  _learningTab() {
    const s = this._state;
    const L = s.learner;
    const d = s.decision || {};
    const m = s.measurement || {};
    const v = s.values || {};
    const admin = this._isAdmin;
    if (!L) {
      return `<div class="soon">De lerende regelaar zit nog niet in deze versie. Zodra hij er is, zie je hier wat VCC leert.</div>`;
    }
    const sums = L.sums || {};
    const bands = Object.keys(sums).sort((a, b) => (a === "none" ? 1 : b === "none" ? -1 : Number(a) - Number(b)));
    const outdoorBand = m.outdoor_temperature == null ? "none" : String(Math.floor(m.outdoor_temperature / 2) * 2);
    const bandRows = bands.map((k) => {
      const [w, wq] = sums[k];
      const q = w > 0 ? wq / w : null;
      const label = k === "none" ? "zonder buitentemperatuur" : `${k} tot ${Number(k) + 2} °C buiten`;
      const pct = Math.min(100, (w / 5) * 100);
      const value = k === "none" ? fmt(q, 0, "%") : `${fmt(q, 2)} %/°C`;
      const inRange = q === null || (k === "none" ? q >= 0 && q <= 100 : q >= 0 && q <= 20);
      return `<tr ${k === outdoorBand ? `style="font-weight:500"` : ""}><td>${esc(label)}${k === outdoorBand ? ` <span class="badge">nu</span>` : ""}</td>
        <td>${value}${inRange ? "" : ` <span class="badge">buiten grenzen</span>`}</td>
        <td><div style="background:var(--vcc-line);border-radius:4px;height:6px;width:120px"><div style="background:rgb(110,170,140);height:6px;border-radius:4px;width:${pct}%"></div></div>
          <span class="desc">${fmt(w, 1)} periodes (telt af met halfwaardetijd 7 dagen)</span></td></tr>`;
    }).join("");
    const REASONS = { learned: "geleerd", collecting: "verzamelt een rustige periode", starting: "start", "other heat source": "andere warmtebron",
      "room not steady": "kamer niet stabiel", "too warm outside": "te warm buiten", "thermostat off": "thermostaat uit",
      "VCC does not choose the stage": "VCC kiest de stand niet", "manual stage": "handmatige stand", "heater unavailable": "kachel onbereikbaar" };
    const skipped = Object.entries(L.skipped || {}).sort((a, b) => b[1] - a[1])
      .map(([r, n]) => `<tr><td>${esc(REASONS[r] || r)}</td><td>${n}×</td></tr>`).join("");
    const band = num(d.band ?? s.band?.percent);
    const learned = num(d.learned);
    const what = [0, 25, 50, 75, 100].map((I) => {
      const u = learned === null ? null : (1 - I / 100) * (band ?? 0) + (I / 100) * learned;
      const cur = Math.round(num(d.intervention ?? v.intervention) ?? 0) === I;
      return `<tr ${cur ? `style="font-weight:500"` : ""}><td>${I}%${cur ? ` <span class="badge">nu</span>` : ""}</td><td>${fmt(u, 0, "%")}</td>
        <td>${u === null ? "–" : blockStages(u)}</td></tr>`;
    }).join("");
    const errs = this._history && !this._history.error && this._forecasts
      ? forecastErrors(this._forecasts, chartSeries(this._history.data, this._history.heater).room, Date.now()) : [];
    const mae = errs.length ? errs.reduce((a, e) => a + Math.abs(e.error), 0) / errs.length : null;
    const leadRow = (k, label) => v[k] === undefined ? "" : `<tr><td>${label}</td><td>${fmt(v[k], 1, " °C")}</td></tr>`;
    return `
      ${this._notes()}
      <div class="grid section">
        <div class="card layer-decide"><h3>Leerstatus</h3><div class="big" style="font-size:20px">${esc(REASONS[L.last_reason] || L.last_reason || "–")}</div>
          <div class="sub">${L.samples ?? 0} bruikbare periodes geleerd · ${s.learning_active ? "lerende regelaar stuurt mee" : "alleen meekijken"}</div></div>
        <div class="card layer-measure"><h3>Meting naast schatting</h3>
          <div class="big">${fmt(s.eurom_reading, 0, " °C")} → ${fmt(m.room_temperature, 1, " °C")}</div>
          <div class="sub">Eurom-meting → kamer (${esc(SOURCE_NAMES[m.room_source] || m.room_source || "–")}), voorsprong nu ${fmt(m.lead, 2, " °C")}</div></div>
        <div class="card layer-effect"><h3>Voorspelfout na een uur</h3><div class="big">${mae === null ? "–" : fmt(mae, 2, " °C")}</div>
          <div class="sub">${errs.length ? `gemiddeld over ${errs.length} verwachtingen` : "nog geen verwachtingen die een uur oud zijn"}</div></div>
      </div>
      <div class="card section"><h3>Basisvermogen: verliesgetal per buitentemperatuur</h3>
        ${bandRows ? `<table class="form">${bandRows}</table>` : `<div class="muted">Nog niets geleerd. VCC gebruikt het startgetal (4 %/°C, Low houdt 18 °C bij 8 °C buiten).</div>`}
        <p class="sub">Basisvermogen = verliesgetal × (doel − buiten). Geleerd uit rustige periodes van 30 minuten. Grenzen: 0 tot 100%.</p></div>
      <div class="card section"><h3>Wat lerend zou doen bij elke ingrijpfactor</h3>
        <table class="form"><tr><th>Ingrijpfactor</th><th>Gevraagd vermogen</th><th>Ongeveer per blok van 30 min</th></tr>${what}</table></div>
      <div class="card section"><h3>Kachelmodel (instellingen)</h3>
        <table class="form">${leadRow("lead_low", "Kachelvoorsprong Low")}${leadRow("lead_medium", "Kachelvoorsprong Medium")}
          ${leadRow("lead_high", "Kachelvoorsprong High")}${v.lag_minutes === undefined ? "" : `<tr><td>Naijltijd</td><td>${fmt(v.lag_minutes, 0, " min")}</td></tr>`}</table>
        <p class="sub">Aanpassen kan in Instellingen.</p></div>
      ${skipped ? `<div class="card section"><h3>Overgeslagen periodes</h3><table class="form">${skipped}</table></div>` : ""}
      ${admin ? `<button class="btn ${this._confirmWipe ? "primary" : ""} reset-learning">${this._confirmWipe ? "Zeker weten? Klik nogmaals om te wissen" : "Geleerde waarden wissen"}</button>` : ""}`;
  }

  _shcTab() {
    const x = this._shc;
    if (!x) return `<div class="soon">Laden…</div>`;
    if (x.error) return `<div class="card">Fout: ${esc(x.error)}</div>`;
    const BY = { user: "gebruiker", automation: "automatisering", integration: "integratie" };
    const links = x.links.length ? x.links.map((l) => `<div class="section"><b>${esc(l.title)}</b> <span class="muted">(${esc(l.domain)})</span>
        ${l.entities.length ? `<table class="form">${l.entities.map((e) => `<tr><td>${esc(e.name || e.entity_id)}<div class="desc">${esc(e.entity_id)}</div></td>
          <td>${esc(e.state ?? "–")} ${esc(e.unit || "")}</td></tr>`).join("")}</table>` : ""}</div>`).join("")
      : `<div class="muted">SHC niet gevonden: geen andere integratie noemt ${esc(x.climate || "de virtuele thermostaat")} in haar instellingen.</div>`;
    const calls = x.calls.slice().reverse().map((c) => `<tr><td>${new Date(c.time).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}</td>
      <td>${esc(c.service)}</td><td>${esc(Object.entries(c.data).map(([k, v]) => `${k} ${v}`).join(", "))}</td>
      <td>${esc(BY[c.by] || c.by)}</td><td>${c.warning ? `<span class="badge">${esc(c.warning)}</span>` : ""}</td></tr>`).join("");
    return `
      <div class="card section muted">Alleen lezen. VCC stuurt SHC nooit: SHC bepaalt doel en schema, VCC hoe de Eurom dat doel vasthoudt.</div>
      <div class="grid section">
        <div class="card layer-measure"><h3>Doel van de thermostaat</h3><div class="big">${fmt(x.target, 1, " °C")}</div>
          <div class="sub">${x.mode === "off" ? "uit" : "verwarmen"} · ${esc(x.climate || "")}</div></div>
        <div class="card ${x.warnings.length ? "layer-effect" : "layer-execute"}"><h3>Waarschuwingen</h3>
          <div class="big" style="font-size:20px">${x.warnings.length ? esc(x.warnings.join(", ")) : "geen"}</div>
          <div class="sub">VCC verwacht alleen een doel en Uit/Verwarmen.</div></div>
      </div>
      <div class="card section"><h3>Gekoppelde integratie</h3>${links}</div>
      <div class="card section"><h3>Laatste opdrachten aan de thermostaat</h3>
        ${calls ? `<table class="form"><tr><th>Tijd</th><th>Opdracht</th><th>Waarden</th><th>Door</th><th></th></tr>${calls}</table>`
          : `<div class="muted">Nog geen opdrachten sinds de laatste herstart.</div>`}</div>`;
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

  _expectedChart() {
    const h = this._history;
    const fc = this._forecasts;
    if (!fc || !h) return `<div class="muted">Laden…</div>`;
    if (!fc.length) {
      return `<div class="muted">Nog geen verwachtingen. Zodra de lerende regelaar een kamertemperatuur en buitentemperatuur heeft, legt VCC per blok vast wat het verwacht. Die verwachtingen blijven 7 dagen staan.</div>`;
    }
    const room = h.error ? [] : chartSeries(h.data, h.heater).room;
    return renderExpected(fc, room, h.error ? [] : chartSeries(h.data, h.heater).heating, Date.now());
  }

  _chart() {
    const h = this._history;
    if (!h) return `<div class="muted">Historie laden…</div>`;
    if (h.error) return `<div class="muted">Historie niet beschikbaar: ${esc(h.error)}</div>`;
    const series = chartSeries(h.data, h.heater);
    return renderChart(series, h.start.getTime(), Date.now());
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

const SETTING_GROUPS = [
  { label: "Lerende regeling", keys: ["intervention", "kp", "ki"] },
  { label: "Kachelmodel", keys: ["lead_low", "lead_medium", "lead_high", "lag_minutes"] },
  { label: "Bandregeling", keys: ["medium", "high", "hysteresis", "delay"] },
  { label: "Veiligheid", keys: ["max_overshoot", "heater_limit"] },
  { label: "Bediening en terugmelding", keys: ["manual_expiry", "feedback_delay"] },
];
const SPEC_NAMES = {
  intervention: "Ingrijpfactor", kp: "Bijstuurkracht", ki: "Trage correctie", lead_low: "Kachelvoorsprong Low",
  lead_medium: "Kachelvoorsprong Medium", lead_high: "Kachelvoorsprong High", lag_minutes: "Naijltijd",
  medium: "Drempel Medium", high: "Drempel High", hysteresis: "Opnieuw aan vanaf", delay: "Stabiliteitsvertraging",
  max_overshoot: "Maximale overshoot", heater_limit: "Harde grens Eurom-meting", manual_expiry: "Handmatige stand verloopt na",
  feedback_delay: "Wachttijd terugmelding",
};

// Rough split of a requested percent over two adjacent stages in 30 minutes.
function blockStages(u) {
  const steps = [["off", 0], ["low", 40], ["medium", 60], ["high", 100]];
  if (u <= 0) return "uit";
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

function toggle(set, key) { if (set.has(key)) set.delete(key); else set.add(key); }

const SOURCE_NAMES = { group: "sensorgroep", sensor_group: "sensorgroep", estimate: "schatting", heater_minus_lead: "Eurom-meting min voorsprong", eurom: "Eurom-meting", heater_reading: "Eurom-meting", none: "geen" };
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
    { key: "reading", name: "Eurom-meting", path: "eurom_reading", value: fmt(reading, 0, " °C"),
      formula: `Eurom-meting = ${val(reading, 0, " °C")}`, source: `Gemeten door ${esc(s.source)} (hele graden)`,
      info: "De temperatuur die de Eurom zelf meldt. Die sensor zit bij de kachel en leest hoger dan de kamer zolang de kachel aan staat." },
    { key: "group", name: "Sensorgroep", bypassed: !group, value: group ? fmt(room, 1, " °C") : "uit",
      formula: group ? `Gewogen gemiddelde van ${esc((group.used || []).length)} sensoren` : "Sensorgroep uit, kamer = Eurom-meting − kachelvoorsprong",
      source: group && (group.skipped || []).length ? `Niet meegeteld: ${esc(group.skipped.map((x) => (Array.isArray(x) ? `${x[0]} (${x[1]})` : x)).join(", "))}` : "",
      info: "Optionele groep kamersensoren met per sensor een correctie en gewicht. Een sensor die meer dan 2 °C van de rest afwijkt telt tijdelijk niet mee." },
    { key: "lead", name: "Kachelvoorsprong", symbol: "b, v", bypassed: lead === null, path: "decision.lead",
      value: lead === null ? "nog niet geleerd" : fmt(lead, 2, " °C"),
      formula: lead === null ? "Nog geen geleerde voorsprong, gebruikt: 0 °C" : `Kachelvoorsprong = ${val(lead, 2, " °C")}`,
      source: lead === null ? "" : "Geleerd uit uitschakelmomenten",
      info: "Hoeveel de Eurom-meting boven de kamer ligt. Bouwt op als de kachel aan staat en zakt in ongeveer 20 tot 30 minuten weg na uitzetten." },
    { key: "room", name: "Kamertemperatuur", symbol: "T_kamer", result: true, path: "decision.room",
      value: fmt(usedRoom, 1, " °C"),
      formula: room === null
        ? `Kamertemperatuur = Eurom-meting ${val(reading, 0, " °C")} (nog geen schatting)`
        : group ? `Kamertemperatuur = sensorgroep ${val(room, 2, " °C")}`
        : `Kamertemperatuur = Eurom-meting ${val(reading, 0, " °C")} − voorsprong ${val(lead, 2, " °C")} = ${val(room, 2, " °C")}`,
      source: `Bron: ${esc(SOURCE_NAMES[roomSource] || roomSource || "Eurom-meting")}`,
      info: "De temperatuur waarop VCC regelt." },
    { key: "outdoor", name: "Buitentemperatuur", bypassed: outdoor === null, value: outdoor === null ? "geen bron" : fmt(outdoor, 1, " °C"),
      formula: outdoor === null ? "Geen buitenbron: één basisvermogen voor alle weer" : `Buiten = ${val(outdoor, 1, " °C")}`,
      info: "Kiest welk geleerd basisvermogen geldt (per band van 2 °C)." },
    { key: "shortfall", name: "Tekort", symbol: "doel − kamer", result: true, path: "delta",
      value: off ? "thermostaat uit" : fmt(shortfall, 2, " °C"),
      formula: `Tekort = doel ${val(target, 1, " °C")} − kamer ${val(usedRoom, 2, " °C")} = ${val(shortfall, 2, " °C")}`,
      source: "Doel ingesteld via de thermostaat (SHC)",
      info: "Hoeveel graden de kamer onder het doel zit. Negatief is te warm." },
  ];

  const decide = [
    { key: "band", name: "Bandadvies", symbol: "u_band", result: true, path: "band",
      value: `${fmt(bandPct, 0, "%")} · ${stage(d.band_stage ?? band.stage)}`,
      formula: `Tekort ${val(shortfall, 2, " °C")} tegen drempels: Medium vanaf ${val(num(v.medium) + num(v.hysteresis), 2, " °C")}, `
        + `High vanaf ${val(num(v.high) + num(v.hysteresis), 2, " °C")}, opnieuw aan vanaf ${val(v.hysteresis, 2, " °C")}`
        + ` → ${stage(d.band_stage ?? band.stage)} = ${val(bandPct, 0, "%")}`,
      source: esc(d.band_reason || band.explanation || ""),
      info: "Wat de huidige bandregeling zou kiezen, omgerekend naar procent van High (Low 40%, Medium 60%, High 100%)." },
    { key: "base", name: "Basisvermogen", symbol: "u_vast", bypassed: !hasLearning, path: "decision.base",
      value: hasLearning ? fmt(d.base, 0, "%") : "nog niet actief",
      formula: hasLearning ? `Basisvermogen = ${val(d.base, 1, "%")}` : "",
      source: esc(d.base_source || ""),
      info: "Geleerd vermogen dat het doel vasthoudt bij deze buitentemperatuur." },
    { key: "correction", name: "Bijsturing", symbol: "Kp × tekort", bypassed: !hasLearning, path: "decision.correction",
      value: hasLearning ? fmt(d.correction, 1, "%") : "nog niet actief",
      formula: hasLearning ? `Bijsturing = ${val(d.correction, 1, "%")} voor tekort ${val(shortfall, 2, " °C")}` : "",
      info: "Extra vermogen voor het huidige tekort." },
    { key: "slow", name: "Trage correctie", symbol: "integrator", bypassed: !hasLearning, path: "decision.slow",
      value: hasLearning ? fmt(d.slow, 1, "%") : "nog niet actief",
      formula: hasLearning ? `Trage correctie = ${val(d.slow, 1, "%")}` : "",
      info: "Werkt kleine blijvende fouten langzaam weg en loopt terug naar het basisvermogen." },
    { key: "learned", name: "Lerend advies", symbol: "u_lerend", result: true, bypassed: !hasLearning, path: "decision.learned",
      value: hasLearning ? fmt(learned, 0, "%") : "nog niet actief",
      formula: hasLearning
        ? `Lerend advies = basisvermogen ${val(d.base, 1, "%")} + bijsturing ${val(d.correction, 1, "%")} + trage correctie ${val(d.slow, 1, "%")} = ${val(learned, 1, "%")}`
        : "Lerende regelaar nog niet actief, gebruikt: bandadvies",
      source: hasLearning ? `Verschil met band: ${fmt(d.learned_minus_band, 1, "%")}` : "",
      info: "Wat de lerende regelaar zou vragen, zonder afronding." },
  ];

  const mix = [
    { key: "intervention", name: "Ingrijpfactor", symbol: "I", bypassed: !hasLearning, value: fmt(I, 0, "%"),
      formula: `Ingrijpfactor = ${val(I, 0, "%")}`, source: "Ingesteld",
      info: "Hoeveel het lerend advies meetelt. 0% is alleen de bandregeling, 100% alleen de lerende regeling." },
    { key: "requested", name: "Gevraagd vermogen", symbol: "u", result: true, path: "decision.requested",
      value: fmt(requested, 0, "%"),
      formula: hasLearning
        ? `Gevraagd = (1 − ${fmt(I, 0, "%")}) × bandadvies ${val(bandPct, 0, "%")} + ${fmt(I, 0, "%")} × lerend advies ${val(learned, 1, "%")} = ${val(requested, 1, "%")}`
        : `Gevraagd = bandadvies ${val(bandPct, 0, "%")}`,
      source: esc(d.mix_reason || ""),
      info: "De mix van bandadvies en lerend advies. Kiezen de banden uit, dan blijft de kachel uit." },
  ];

  const execute = [
    { key: "manual", name: "Handmatige stand", bypassed: !manual, value: manual ? stage(s.manual_power) : "automatisch",
      formula: manual ? `Handmatige stand ${stage(s.manual_power)} gaat voor` : "Geen handmatige stand",
      info: "Een stand die je zelf kiest gaat voor op de regeling, tot hij verloopt." },
    { key: "plan", name: "Blokplan", bypassed: !d.plan, value: d.plan ? esc(d.plan) : "direct",
      formula: d.plan ? `Plan: ${esc(d.plan)}; rest naar volgend blok ${fmt(d.rest_seconds, 0, " s")}` : "Geen blokken: stand direct uit het bandadvies",
      info: "Zet het gevraagde vermogen om in rustige blokken van twee naburige standen." },
    { key: "stage", name: "Gekozen stand", result: true, path: "commanded",
      value: stage(d.stage ?? (s.pending || s.commanded)),
      formula: `Verstuurd: ${stage(s.pending || s.commanded)}${s.pending ? `, wacht ${s.remaining} s op bevestiging` : ""}`,
      source: `Regeling: ${esc(d.applied === "learning" ? "lerend" : "band")} · ${esc(MODE_NAMES[s.operating_mode] || s.operating_mode)}`,
      info: "De stand die naar de Eurom gaat." },
  ];

  const effect = [
    { key: "actual", name: "Bevestiging Eurom", result: true, path: "actual_power", value: stage(s.actual_power),
      formula: `Eurom meldt ${stage(s.actual_power)}`, source: esc(s.feedback?.status ? `Terugmelding: ${s.feedback.status}` : ""),
      info: "Wat de Eurom zelf terugmeldt. Wijkt die af van de gekozen stand, dan probeert VCC het opnieuw of neemt een handbediening over." },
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

function renderChart(series, t0, t1) {
  const W = 800, H = 220, L = 34, R = 8, T = 8, B = 22;
  const all = [...series.eurom, ...series.target].map((p) => p.v);
  if (!all.length) return `<div class="muted">Geen historie in de afgelopen 24 uur.</div>`;
  let lo = Math.floor(Math.min(...all) - 1), hi = Math.ceil(Math.max(...all) + 1);
  if (hi - lo < 4) hi = lo + 4;
  const x = (t) => L + ((Math.max(t0, t) - t0) / (t1 - t0)) * (W - L - R);
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const step = (pts) => {
    if (!pts.length) return "";
    let d = `M${x(pts[0].t).toFixed(1)},${y(pts[0].v).toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) d += `H${x(pts[i].t).toFixed(1)}V${y(pts[i].v).toFixed(1)}`;
    return d + `H${x(t1).toFixed(1)}`;
  };
  const shades = { low: 0.10, medium: 0.17, high: 0.26 };
  let bands = "";
  series.heating.forEach((p, i) => {
    if (!p.on) return;
    const end = i + 1 < series.heating.length ? series.heating[i + 1].t : t1;
    bands += `<rect x="${x(p.t).toFixed(1)}" y="${T}" width="${Math.max(0.5, x(end) - x(p.t)).toFixed(1)}" height="${H - T - B}"
      fill="rgb(220,140,90)" fill-opacity="${shades[p.fan] || 0.1}"><title>${esc(p.fan)}</title></rect>`;
  });
  let grid = "";
  for (let v = lo; v <= hi; v += Math.max(1, Math.round((hi - lo) / 5))) {
    grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" stroke-opacity="0.1"/>
      <text x="${L - 4}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity="0.6">${v}</text>`;
  }
  for (let hr = 0; hr <= 24; hr += 6) {
    const t = t1 - (24 - hr) * 3600 * 1000;
    const label = new Date(t).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
    grid += `<text x="${x(t)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity="0.6">${label}</text>`;
  }
  return `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Temperatuur afgelopen 24 uur">
      ${bands}${grid}
      <path d="${step(series.target)}" fill="none" stroke="rgb(120,150,200)" stroke-width="1.5" stroke-dasharray="5 4"/>
      <path d="${step(series.eurom)}" fill="none" stroke="rgb(200,110,80)" stroke-width="2"/>
    </svg>
    <div class="legend"><span><i style="background:rgb(200,110,80)"></i>Eurom-meting</span>
      <span><i style="background:rgb(120,150,200)"></i>Doel</span>
      <span><i style="background:rgba(220,140,90,0.3);height:10px"></i>Kachel aan (donkerder is hogere stand)</span></div>`;
}

const STAGE_PCT = { off: 0, low: 40, medium: 60, high: 100 };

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

function renderExpected(records, room, heating, now) {
  const W = 800, H = 220, L = 34, R = 8, T = 8, B = 22, P = 90;
  const t0 = now - 12 * 3600 * 1000, t1 = now + 3600 * 1000;
  const x = (t) => L + ((Math.min(t1, Math.max(t0, t)) - t0) / (t1 - t0)) * (W - L - R);
  const shown = records.filter((r) => Date.parse(r.time) + 3600 * 1000 >= t0);
  const line = (r, key) => (r[key] || []).map(([m, v]) => ({ t: Date.parse(r.time) + m * 60000, v }));
  const roomShown = room.filter((p) => p.t >= t0 - 3600 * 1000);
  const vals = [...roomShown.map((p) => p.v), ...shown.flatMap((r) => [...line(r, "forecast"), ...line(r, "forecast_without")].map((p) => p.v))];
  if (!vals.length) return `<div class="muted">Geen gegevens in de afgelopen 12 uur.</div>`;
  let lo = Math.floor(Math.min(...vals) - 0.5), hi = Math.ceil(Math.max(...vals) + 0.5);
  if (hi - lo < 3) hi = lo + 3;
  const y = (v) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const path = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const stepPath = (pts) => {
    if (!pts.length) return "";
    let d = `M${x(pts[0].t).toFixed(1)},${y(pts[0].v).toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) d += `H${x(pts[i].t).toFixed(1)}V${y(pts[i].v).toFixed(1)}`;
    return d + `H${x(now).toFixed(1)}`;
  };
  const latest = records[records.length - 1];
  const old = shown.filter((r) => r !== latest).map((r) =>
    `<path d="${path(line(r, "forecast"))}" fill="none" stroke="currentColor" stroke-opacity="0.35" stroke-width="1" stroke-dasharray="3 3"><title>Verwachting van ${new Date(r.time).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}</title></path>`).join("");
  let grid = "";
  for (let v = lo; v <= hi; v += Math.max(1, Math.round((hi - lo) / 5))) {
    grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="currentColor" stroke-opacity="0.1"/>
      <text x="${L - 4}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity="0.6">${v}</text>`;
  }
  for (let hr = -12; hr <= 0; hr += 3) {
    const t = now + hr * 3600 * 1000;
    grid += `<text x="${x(t)}" y="${H - 6}" text-anchor="middle" font-size="11" fill="currentColor" fill-opacity="0.6">${hr ? `${hr} u` : "nu"}</text>`;
  }
  grid += `<line x1="${x(now)}" x2="${x(now)}" y1="${T}" y2="${H - B}" stroke="currentColor" stroke-opacity="0.3"/>`;

  // Power: requested per block (from the stored forecasts) and delivered stage.
  const py = (v) => 6 + (1 - v / 100) * (P - 24);
  const reqPts = records.filter((r) => r.requested !== null && r.requested !== undefined)
    .map((r) => ({ t: Date.parse(r.time), v: Number(r.requested) }));
  const delPts = heating.map((p) => ({ t: p.t, v: p.on ? (STAGE_PCT[p.fan] ?? 0) : 0 }));
  const pstep = (pts) => {
    const vis = pts.filter((p, i) => p.t >= t0 || (pts[i + 1] && pts[i + 1].t >= t0));
    if (!vis.length) return "";
    let d = `M${x(vis[0].t).toFixed(1)},${py(vis[0].v).toFixed(1)}`;
    for (let i = 1; i < vis.length; i++) d += `H${x(vis[i].t).toFixed(1)}V${py(vis[i].v).toFixed(1)}`;
    return d + `H${x(now).toFixed(1)}`;
  };

  const errs = forecastErrors(records, room, now);
  const mae = errs.length ? errs.reduce((a, e) => a + Math.abs(e.error), 0) / errs.length : null;
  const bias = errs.length ? errs.reduce((a, e) => a + e.error, 0) / errs.length : null;
  return `
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Verwachte en echte kamertemperatuur">
      ${grid}${old}
      <path d="${stepPath(roomShown)}" fill="none" stroke="rgb(200,110,80)" stroke-width="2"/>
      ${latest ? `<path d="${path(line(latest, "forecast_without"))}" fill="none" stroke="rgb(150,130,190)" stroke-width="1.5" stroke-dasharray="1 3"/>
      <path d="${path(line(latest, "forecast"))}" fill="none" stroke="rgb(110,150,200)" stroke-width="2"/>` : ""}
    </svg>
    <svg viewBox="0 0 ${W} ${P}" role="img" aria-label="Gevraagd en geleverd vermogen">
      <text x="${L - 4}" y="${py(100) + 4}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity="0.6">100%</text>
      <text x="${L - 4}" y="${py(0) + 4}" text-anchor="end" font-size="11" fill="currentColor" fill-opacity="0.6">0%</text>
      <line x1="${L}" x2="${W - R}" y1="${py(0)}" y2="${py(0)}" stroke="currentColor" stroke-opacity="0.15"/>
      <path d="${pstep(delPts)}" fill="none" stroke="rgb(110,170,140)" stroke-width="2"/>
      <path d="${pstep(reqPts)}" fill="none" stroke="rgb(200,170,110)" stroke-width="1.5" stroke-dasharray="4 3"/>
    </svg>
    <div class="legend">
      <span><i style="background:rgb(200,110,80)"></i>Kamer (echt)</span>
      <span><i style="background:rgb(110,150,200)"></i>Verwachting nu</span>
      <span><i style="background:rgb(150,130,190)"></i>Zonder ingreep</span>
      <span><i style="background:currentColor;opacity:.35"></i>Eerdere verwachtingen</span>
      <span><i style="background:rgb(200,170,110)"></i>Gevraagd vermogen</span>
      <span><i style="background:rgb(110,170,140)"></i>Geleverde stand</span>
    </div>
    <p class="sub">Voorspelfout na een uur: ${mae === null ? "nog niet te bepalen" :
      `gemiddeld ${fmt(mae, 2, " °C")} over ${errs.length} verwachtingen (kamer ${bias >= 0 ? "warmer" : "kouder"} dan verwacht: ${fmt(bias, 2, " °C")})`}.</p>`;
}

customElements.define("vcc-panel", VccPanel);
