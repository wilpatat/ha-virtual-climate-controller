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
const MODE_NAMES = { band: "Bandregeling", eco: "Eco van de Eurom", passthrough: "1-op-1 doorgeven" };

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
  .card h3 { margin: 0 0 6px; font-size: 13px; font-weight: 500; color: var(--vcc-muted); }
  .big { font-size: 28px; font-weight: 300; }
  .sub { font-size: 13px; color: var(--vcc-muted); margin-top: 4px; }
  .layer-measure { background: var(--vcc-measure); } .layer-decide { background: var(--vcc-decide); }
  .layer-mix { background: var(--vcc-mix); } .layer-execute { background: var(--vcc-execute); }
  .why { margin-top: 12px; }
  .why p { margin: 4px 0; }
  .chart { margin-top: 12px; }
  .chart svg { width: 100%; height: auto; display: block; }
  .legend { display: flex; gap: 16px; font-size: 12px; color: var(--vcc-muted); margin-top: 6px; flex-wrap: wrap; }
  .legend i { display: inline-block; width: 14px; height: 3px; vertical-align: middle; margin-right: 4px; border-radius: 2px; }
  .soon { color: var(--vcc-muted); padding: 32px 8px; text-align: center; }
  .badge { display: inline-block; font-size: 12px; padding: 2px 8px; border-radius: 10px; background: var(--vcc-line); margin-left: 6px; }
  .muted { color: var(--vcc-muted); }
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
        (state) => { if (entry === this._entry) { this._prev = this._state; this._state = state; this._render(); } },
        { type: `${DOMAIN}/panel/subscribe`, entry_id: entry },
      );
    } catch (err) {
      this._error = err.message || String(err);
      this._render();
    }
    this._loadHistory();
  }

  _stop() {
    if (this._unsub) { this._unsub(); this._unsub = null; }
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

  _selectTab(id) {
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
    root.querySelector(".menu").addEventListener("click", () =>
      this.dispatchEvent(new Event("hass-toggle-menu", { bubbles: true, composed: true })));
  }

  _body() {
    if (this._error) return `<div class="card">Fout: ${esc(this._error)}</div>`;
    if (!this._heaters.length && this._hass) return `<div class="soon">Nog geen kachel ingesteld.</div>`;
    if (!this._state) return `<div class="soon">Laden…</div>`;
    if (this._tab === "overview") return this._overview();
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
         <div class="sub">${esc(roomSource || "geschat")} · Eurom-meting ${fmt(s.eurom_reading, 0, " °C")}</div>`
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
          <div class="sub">Ingrijpfactor ${intervention == null ? "0%" : fmt(intervention, 0, "%")}</div></div>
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

  _chart() {
    const h = this._history;
    if (!h) return `<div class="muted">Historie laden…</div>`;
    if (h.error) return `<div class="muted">Historie niet beschikbaar: ${esc(h.error)}</div>`;
    const series = chartSeries(h.data, h.heater);
    return renderChart(series, h.start.getTime(), Date.now());
  }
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
  return { eurom, target, heating };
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

customElements.define("vcc-panel", VccPanel);
