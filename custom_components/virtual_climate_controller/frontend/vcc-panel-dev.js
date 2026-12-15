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

  // Hoe koud de aanvoer al is op een gegeven punt in de lus: fraction 0 = net de ketel uit
  // (heetst/rood), fraction 1 = alle vraag onderweg al afgenomen (koudst/blauwig, vlak voor
  // de retour). Puur gebaseerd op vraag%, er is geen echte aanvoer/retour-meting.
  _flowColor(fraction) {
    const f = Math.max(0, Math.min(1, fraction));
    const hue = f * 220; // 0 (rood, heet) -> 220 (koel blauw)
    return `hsl(${hue}, 70%, 50%)`;
  }

  // Hetzelfde statusicoon als de bestaande huisweergave (frontend/huis/*.svg, zie
  // explain.py's IMAGES/IMAGE_URL), zodat het CV-netwerk niet zijn eigen icoonstijl verzint.
  // panel/rooms kent geen kant-en-klare "situation" zoals explain.py die voor een heater
  // kent, dus een eenvoudige, beste-gok afleiding uit demand/expected: vraag nu -> heating,
  // niets nu maar straks verwacht -> off (nog niets aan de hand), niets nu en niets verwacht
  // -> at_target, geen bruikbare waarde -> unavailable.
  _roomImage(demand, expected) {
    if (demand === null || demand === undefined || Number.isNaN(Number(demand))) return "unavailable";
    if (demand > 0) return "heating";
    if (expected > 0) return "off";
    return "at_target";
  }

  // Een gesloten CV-lus (aanvoer + retour), met elke ruimte als aftakking -- niet een losse
  // ster-verbinding per ruimte. De aanvoer koelt cumulatief af naar de vraag% die elke
  // radiator onderweg al heeft afgenomen; de retour komt al afgekoeld terug (kalme vaste
  // kleur). Alleen demand_percent/expected_demand_percent uit panel/rooms -- geen echte
  // aanvoer/retour-temperatuur, die hardware (OpenTherm) is er nog niet (fase 6).
  //
  // Leesbaarheid bij veel ruimtes: de lus slingert in meerdere rijen (boustrophedon -- rij 0
  // van links naar rechts, rij 1 terug van rechts naar links, enzovoort) in plaats van alles
  // in één krappe rij te persen. Elke kaart krijgt een vaste, ruime minimumbreedte.
  _houseNetwork() {
    const rooms = this._rooms || [];
    const n = rooms.length || 1;
    const cardW = 128;
    const cardH = 46;
    const colGap = 28;
    const colWidth = cardW + colGap;
    const maxCols = Math.min(n, 6);
    const left = 40;
    const right = left + maxCols * colWidth;
    const width = right + 40;
    const rowBlockH = 200;
    const topMargin = 110; // ruimte voor de ketel bovenaan
    const rowCount = Math.ceil(n / maxCols);
    const height = topMargin + rowCount * rowBlockH + 30;
    const boilerW = 120;
    const boilerH = 56;
    const boilerX = left;
    const boilerY = 50;

    const totalDemand = rooms.reduce((s, r) => s + (Number(r.demand_percent) || 0), 0);
    let cumulative = 0;
    const fractionsBefore = rooms.map((r) => {
      const before = totalDemand > 0 ? cumulative / totalDemand : 0;
      cumulative += Number(r.demand_percent) || 0;
      return before;
    });
    const finalFraction = totalDemand > 0 ? cumulative / totalDemand : 0;

    const rowOf = (i) => Math.floor(i / maxCols);
    const colOf = (i) => i % maxCols;
    const dirOf = (row) => (row % 2 === 0 ? 1 : -1);
    const supplyYOf = (row) => topMargin + row * rowBlockH + 40;
    const returnYOf = (row) => topMargin + row * rowBlockH + 150;
    const xOf = (i) => {
      const row = rowOf(i);
      const col = colOf(i);
      return dirOf(row) === 1
        ? left + col * colWidth + colWidth / 2
        : right - col * colWidth - colWidth / 2;
    };
    // Waar een rij begint/eindigt (voor de verbinding naar de volgende rij of, bij de laatste
    // rij, de bocht terug naar de retour).
    const rowStartX = (row) => (dirOf(row) === 1 ? left : right);
    const rowEndX = (row) => (dirOf(row) === 1 ? right : left);

    let svg = "";
    // Ketel, met een korte toevoer naar het begin van rij 0.
    svg += `<rect x="${boilerX}" y="${boilerY - boilerH / 2}" width="${boilerW}" height="${boilerH}" rx="8"
              fill="var(--card-background-color, #fff)" stroke="var(--primary-color, #03a9f4)" stroke-width="2"/>
            <text x="${boilerX + boilerW / 2}" y="${boilerY + 5}" fill="var(--primary-text-color)" font-size="12" text-anchor="middle">CV-ketel</text>`;
    const row0Start = rowStartX(0);
    svg += `<line x1="${row0Start}" y1="${boilerY}" x2="${row0Start}" y2="${supplyYOf(0)}" stroke="${this._flowColor(0)}" stroke-width="5"/>`;
    svg += `<line x1="${row0Start}" y1="${returnYOf(0)}" x2="${row0Start}" y2="${boilerY + 14}" stroke="var(--secondary-text-color)" stroke-width="3" opacity="0.6"/>`;

    // Retourleiding per rij: kalm, egaal, dunner -- komt al afgekoeld terug.
    for (let row = 0; row < rowCount; row++) {
      svg += `<line x1="${left}" y1="${returnYOf(row)}" x2="${right}" y2="${returnYOf(row)}"
                stroke="var(--secondary-text-color)" stroke-width="3" opacity="0.6"/>`;
    }
    // Verbindingen tussen rijen (aanvoer + retour lopen door) en, aan het eind van de laatste
    // rij, de bocht die de aanvoer bij de retour laat uitkomen (de lus sluit).
    for (let row = 0; row < rowCount; row++) {
      const x = rowEndX(row);
      if (row < rowCount - 1) {
        const nextSupplyY = supplyYOf(row + 1);
        svg += `<line x1="${x}" y1="${supplyYOf(row)}" x2="${x}" y2="${nextSupplyY}" stroke="${this._flowColor(finalFraction)}" stroke-width="5"/>`;
        svg += `<line x1="${x}" y1="${returnYOf(row)}" x2="${x}" y2="${returnYOf(row + 1)}" stroke="var(--secondary-text-color)" stroke-width="3" opacity="0.6"/>`;
      } else {
        svg += `<line x1="${x}" y1="${supplyYOf(row)}" x2="${x}" y2="${returnYOf(row)}" stroke="${this._flowColor(finalFraction)}" stroke-width="4"/>`;
      }
    }

    // Aanvoersegmenten per rij, in de volgorde waarin de ruimtes de lus doorlopen.
    for (let row = 0; row < rowCount; row++) {
      const first = row * maxCols;
      const last = Math.min(n, first + maxCols) - 1;
      const points = [rowStartX(row), ...rooms.slice(first, last + 1).map((_, k) => xOf(first + k)), rowEndX(row)];
      const fractions = [...fractionsBefore.slice(first, last + 1), finalFraction];
      for (let i = 0; i < points.length - 1; i++) {
        const color = this._flowColor(fractions[i] ?? finalFraction);
        svg += `<line x1="${points[i]}" y1="${supplyYOf(row)}" x2="${points[i + 1]}" y2="${supplyYOf(row)}" stroke="${color}" stroke-width="5"/>`;
      }
    }

    // Eén kaart per ruimte: naam op de eerste regel, vraag%/verwacht-label op de tweede,
    // met het statusicoon uit de bestaande huisweergave.
    rooms.forEach((r, i) => {
      const row = rowOf(i);
      const x = xOf(i);
      const supplyY = supplyYOf(row);
      const returnY = returnYOf(row);
      const cardY = (supplyY + returnY) / 2 - cardH / 2;
      const demand = Number(r.demand_percent) || 0;
      const expected = Number(r.expected_demand_percent) || 0;
      const waiting = demand === 0 && expected > 0;
      const incomingColor = this._flowColor(fractionsBefore[i]);
      const stemColor = waiting ? "var(--secondary-text-color)" : incomingColor;
      const dash = waiting ? `stroke-dasharray="4 4"` : "";
      const label = waiting ? `verwacht ${fmt(expected, 0, "%")}` : `${fmt(demand, 0, "%")}`;
      const image = this._roomImage(r.demand_percent, expected);
      svg += `
        <g opacity="${waiting ? 0.65 : 1}">
          <line x1="${x}" y1="${supplyY}" x2="${x}" y2="${cardY}" stroke="${stemColor}" stroke-width="3" ${dash}/>
          <line x1="${x}" y1="${cardY + cardH}" x2="${x}" y2="${returnY}" stroke="var(--secondary-text-color)" stroke-width="2" opacity="0.6"/>
          <rect x="${x - cardW / 2}" y="${cardY}" width="${cardW}" height="${cardH}" rx="8"
                fill="var(--card-background-color, #fff)" stroke="var(--divider-color, #ccc)"/>
          <image href="/virtual_climate_controller_panel/huis/${image}.svg" x="${x - cardW / 2 + 8}" y="${cardY + 7}" width="22" height="22"/>
          <text x="${x - cardW / 2 + 36}" y="${cardY + 18}" fill="var(--primary-text-color)" font-size="12">${esc(r.name ?? r.key ?? "–")}</text>
          <text x="${x - cardW / 2 + 36}" y="${cardY + 35}" fill="${waiting ? "var(--secondary-text-color)" : incomingColor}" font-size="11">${esc(label)}</text>
        </g>`;
    });

    return `<svg viewBox="0 0 ${width} ${height}" width="100%" style="max-width:${width}px">${svg}</svg>`;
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
          ? `<p class="network-sub">Gesloten aanvoer/retour-lus met elke ruimte als aftakking. De aanvoer
               (bovenste lijn) koelt op basis van vraag% cumulatief af naarmate radiators onderweg warmte
               afnemen — dit is géén echte aanvoer/retour-temperatuurmeting, die hardware (OpenTherm) is
               er nog niet (fase 6); de kleur volgt alleen de gevraagde warmte per ruimte (0-100%).</p>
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
