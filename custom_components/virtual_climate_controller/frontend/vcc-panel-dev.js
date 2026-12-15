// Tijdelijk dev-paneel voor het UI-herontwerp (fase 4e). Groeit fase voor fase naar de
// echte schermindeling; bewijst elke fase dat de sidebar-entry werkt met dezelfde data als
// het bestaande paneel (vcc-panel.js). Geen framework, geen bundler - verdwijnt weer zodra
// de cutover naar het nieuwe ontwerp klaar is.

const DOMAIN = "virtual_climate_controller";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (v, digits = 0, unit = "") =>
  v === null || v === undefined || Number.isNaN(Number(v)) ? "–" : `${Number(v).toLocaleString("nl", { minimumFractionDigits: digits, maximumFractionDigits: digits })}${unit}`;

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
    this.shadowRoot.addEventListener("click", (e) => {
      const tab = e.target.closest("[data-view]");
      if (tab) { this._view = tab.dataset.view; this._render(); return; }
      const row = e.target.closest("[data-room]");
      if (!row) return;
      this._selected = row.dataset.room;
      this._render();
    });
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._init();
  }

  set narrow(v) { this.toggleAttribute("narrow", !!v); }
  set panel(p) { this._panel = p; }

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
      this._house = house;
      this._floors = floors || [];
      this._areas = areas || [];
      this._selected = this._rooms[0]?.key ?? null;
    } catch (err) {
      this._error = err?.message || String(err);
    }
    this._render();
  }

  // De huis-buitentemperatuur: een weather-entiteit geeft z'n huidige temperatuur via
  // hass.states, een sensor geeft direct zijn waarde. Alleen tonen wat er echt is.
  _outdoorLine() {
    const entity = this._house?.outdoor_weather || this._house?.outdoor_sensor || null;
    if (!entity) return "(geen huisinstelling)";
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

  // Kleur per ruimte naar vraag% (0=blauwig/koud, 100=rood/warm); geen verloop over de
  // lijnlengte nodig voor deze fase, één kleur per lijn op basis van die ruimte's vraag.
  _demandColor(demand) {
    const d = Math.max(0, Math.min(100, Number(demand) || 0));
    const hue = 220 - d * 2.2; // 220 (koel blauw) -> 0 (rood)
    return `hsl(${hue}, 70%, 50%)`;
  }

  // Simpele SVG van ketel -> elke ruimte. Alleen demand_percent/expected_demand_percent uit
  // panel/rooms; er is nog geen echte ketelmeting (aanvoer/retour), dus die worden niet getoond.
  _houseNetwork() {
    const rooms = this._rooms || [];
    const rowH = 56;
    const top = 24;
    const width = 560;
    const boilerX = 20;
    const boilerW = 110;
    const roomX = 220;
    const roomW = width - roomX - 20;
    const height = top * 2 + Math.max(rooms.length, 1) * rowH;
    const boilerY = height / 2;

    const rows = rooms.map((r, i) => {
      const y = top + i * rowH + rowH / 2;
      const demand = Number(r.demand_percent) || 0;
      const expected = Number(r.expected_demand_percent) || 0;
      const waiting = demand === 0 && expected > 0;
      const color = waiting ? "var(--secondary-text-color)" : this._demandColor(demand);
      const dash = waiting ? `stroke-dasharray="5 4"` : "";
      const label = waiting
        ? `verwacht ${fmt(expected, 0, "%")}`
        : `${fmt(demand, 0, "%")}`;
      return `
        <g>
          <path d="M ${boilerX + boilerW} ${boilerY} C ${(boilerX + boilerW + roomX) / 2} ${boilerY}, ${(boilerX + boilerW + roomX) / 2} ${y}, ${roomX} ${y}"
                fill="none" stroke="${color}" stroke-width="3" ${dash} opacity="${waiting ? 0.6 : 1}"/>
          <rect x="${roomX}" y="${y - 18}" width="${roomW}" height="36" rx="8"
                fill="var(--card-background-color, #fff)" stroke="var(--divider-color, #ccc)"/>
          <g transform="translate(${roomX + 10},${y - 7})" stroke="var(--secondary-text-color)" stroke-width="2">
            <line x1="0" y1="0" x2="0" y2="14"/><line x1="5" y1="0" x2="5" y2="14"/>
            <line x1="10" y1="0" x2="10" y2="14"/><line x1="15" y1="0" x2="15" y2="14"/>
          </g>
          <text x="${roomX + 28}" y="${y - 2}" fill="var(--primary-text-color)" font-size="13">${esc(r.name ?? r.key ?? "–")}</text>
          <text x="${roomX + roomW - 10}" y="${y - 2}" fill="${waiting ? "var(--secondary-text-color)" : color}" font-size="12" text-anchor="end">${esc(label)}</text>
        </g>`;
    }).join("");

    return `
      <svg viewBox="0 0 ${width} ${height}" width="100%" style="max-width:${width}px">
        <rect x="${boilerX}" y="${boilerY - 28}" width="${boilerW}" height="56" rx="8"
              fill="var(--card-background-color, #fff)" stroke="var(--primary-color, #03a9f4)" stroke-width="2"/>
        <text x="${boilerX + boilerW / 2}" y="${boilerY + 5}" fill="var(--primary-text-color)" font-size="13" text-anchor="middle">CV-ketel</text>
        ${rows}
      </svg>`;
  }

  _render() {
    const rooms = this._rooms || [];
    const selected = rooms.find((r) => r.key === this._selected) || null;
    const groups = this._rooms ? this._grouped() : [];

    const roomList = groups.map((g) => `
      <div class="floor">
        <div class="floor-name">${esc(g.name)}</div>
        ${g.rooms.map((r) => `
          <div class="room-row${r.key === this._selected ? " selected" : ""}" data-room="${esc(r.key)}">
            <span class="room-name">${esc(r.name ?? r.key ?? "–")}</span>
            <span class="room-demand">${fmt(r.demand_percent, 0, "%")}</span>
          </div>`).join("")}
      </div>`).join("");

    const detail = selected
      ? `<dl>
           <dt>Ruimte</dt><dd>${esc(selected.name ?? selected.key ?? "–")}</dd>
           <dt>Vraag nu</dt><dd>${fmt(selected.demand_percent, 0, "%")}</dd>
           <dt>Verwachte vraag</dt><dd>${fmt(selected.expected_demand_percent, 0, "%")}</dd>
           <dt>Aandeel</dt><dd>${fmt(selected.share_percent, 0, "%")}</dd>
         </dl>`
      : `<p class="sub">${this._rooms ? "Geen ruimte geselecteerd." : "Laden…"}</p>`;

    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; padding: 16px 24px; font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif); color: var(--primary-text-color); }
        h1 { font-size: 1.3em; margin: 0 0 4px; }
        .sub { color: var(--secondary-text-color); margin: 0 0 16px; }
        .house { margin: 0 0 16px; }
        .error { color: var(--error-color, #c62828); }
        .layout { display: flex; gap: 24px; align-items: flex-start; flex-wrap: wrap; }
        .list { min-width: 240px; }
        .floor { margin: 0 0 14px; }
        .floor-name { color: var(--secondary-text-color); font-size: 0.85em; text-transform: uppercase; letter-spacing: .02em; margin: 0 0 4px; }
        .room-row { display: flex; justify-content: space-between; gap: 12px; padding: 6px 8px; border-radius: 6px; cursor: pointer; }
        .room-row:hover { background: var(--secondary-background-color, #f0f0f0); }
        .room-row.selected { background: var(--primary-color, #03a9f4); color: var(--text-primary-color, #fff); }
        .detail { min-width: 240px; }
        dl { margin: 0; }
        dt { color: var(--secondary-text-color); font-size: 0.85em; margin-top: 10px; }
        dt:first-child { margin-top: 0; }
        dd { margin: 0; font-size: 1.1em; }
        .tabs { display: flex; gap: 8px; margin: 0 0 16px; }
        .tab { padding: 6px 12px; border-radius: 16px; cursor: pointer; color: var(--secondary-text-color); font-size: 0.9em; }
        .tab:hover { background: var(--secondary-background-color, #f0f0f0); }
        .tab.active { background: var(--primary-color, #03a9f4); color: var(--text-primary-color, #fff); }
        .network-sub { color: var(--secondary-text-color); font-size: 0.85em; margin: 0 0 12px; max-width: 560px; }
      </style>
      <h1>VCC (nieuw) — fase ${this._view === "house" ? "2" : "1"}</h1>
      <div class="tabs">
        <span class="tab${this._view === "rooms" ? " active" : ""}" data-view="rooms">Ruimtes</span>
        <span class="tab${this._view === "house" ? " active" : ""}" data-view="house">Huis-overzicht</span>
      </div>
      ${this._error
        ? `<p class="error">Ophalen is mislukt: ${esc(this._error)}</p>`
        : this._view === "house"
          ? `<p class="network-sub">Op basis van gevraagde warmte per ruimte (0-100%) — er is nog geen echte
               ketelmeting (aanvoer/retour volgt met een OpenTherm-koppeling, nog niet aangesloten).</p>
             ${this._rooms ? this._houseNetwork() : "<p class=\"sub\">Laden…</p>"}`
          : `<p class="house">Buitentemperatuur huis: <strong>${this._outdoorLine()}</strong></p>
             <div class="layout">
               <div class="list">${roomList || `<p class="sub">${this._rooms ? "Geen ruimtes gevonden." : "Laden…"}</p>`}</div>
               <div class="detail">${detail}</div>
             </div>`}
    `;
  }
}

customElements.define("vcc-panel-dev", VccPanelDev);
