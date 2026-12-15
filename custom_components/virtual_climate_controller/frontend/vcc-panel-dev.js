// Tijdelijk dev-paneel voor het UI-herontwerp (fase 4e). Groeit fase voor fase naar de
// echte schermindeling; bewijst elke fase dat de sidebar-entry werkt met dezelfde data als
// het bestaande paneel (vcc-panel.js). Geen framework, geen bundler - verdwijnt weer zodra
// de cutover naar het nieuwe ontwerp klaar is.

const DOMAIN = "virtual_climate_controller";
// Dezelfde statische route als de bestaande huisweergave (zie explain.py's IMAGE_URL) -
// hergebruik het bestand zelf, geen eigen getekende kopie.
const houseImageUrl = (situation) => `/${DOMAIN}_panel/huis/${situation}.svg`;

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
    this._fetchedAt = null;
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
      this._fetchedAt = new Date();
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

  // Eén omlijnd blok per verdieping (dezelfde groepering als fase 1's ruimtelijst), met
  // binnen elk blok een rode aanvoerlijn en een blauwe retourlijn die er horizontaal
  // doorheen lopen, en een korte aftakking naar elke ruimte/apparaat-kaart. Geen kleurverloop
  // meer (dat was de vorige iteratie): effen rood/blauw, net als de rustige lijnstijl van de
  // rest van het paneel. Een apparaat zonder eigen Home Assistant Area (zoals de CV-ketel/
  // regelaar, zolang die geen Area heeft) is zelf ook gewoon zo'n kaart, in de groep waar
  // zijn Area het plaatst -- geen apart "ketel-gebied" verzonnen.
  //
  // Alleen demand_percent/expected_demand_percent uit panel/rooms -- geen echte aanvoer/
  // retour-temperatuur, die hardware (OpenTherm) is er nog niet (fase 6).
  // Nederlands statuswoord bij hetzelfde beste-gok statusicoon (_roomImage), voor onder de
  // naam op de kaart.
  _statusLabel(image) {
    return { heating: "Vraagt warmte", at_target: "Op temperatuur", off: "Wacht",
      unavailable: "Onbekend" }[image] ?? image;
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

  // Letterlijk hetzelfde statusplaatje als de bestaande huisweergave (frontend/huis/*.svg,
  // via dezelfde route als explain.py's IMAGE_URL) -- geen eigen getekende radiator-stijl.
  _roomIconImage(situation, x, y, size) {
    return `<image href="${houseImageUrl(situation)}" x="${x}" y="${y}" width="${size}" height="${size}"/>`;
  }

  // De CV-ketel/-regelaar (backend_kind "setpoint") ziet er bewust anders uit dan een
  // gewone ruimte-kaart: een ketel-silhouet met vlam (zelfde vlampad als vcc-panel.js's
  // ICONS.flame) naast een ronde thermostaat-wijzerplaat met de doeltemperatuur.
  _ketelIcon(x, topY, w, h, target, on) {
    const boilerW = w * 0.46;
    const dialCx = x + boilerW + 10 + (w - boilerW - 10) / 2;
    const dialCy = topY + h / 2;
    const dialR = Math.min(w - boilerW - 10, h) / 2 - 2;
    const flameColor = on ? "var(--error-color, #c62828)" : "var(--disabled-text-color, #888)";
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

  // Huis-overzicht: één doorlopende aanvoer/retour-hoofdstijging links (twee lijnen naast
  // elkaar), die door alle verdiepingen heen loopt -- niet per verdieping een eigen kringetje
  // (zie de vorige iteratie). Per verdieping (dezelfde floor-groepering als fase 1) een
  // horizontale aftakking vanaf die hoofdstijging naar een rij ruimte/apparaat-kaarten, elk
  // met een korte stub. Elke kaart toont hetzelfde statusplaatje als de huisweergave
  // (frontend/huis/*.svg), naam, kamer/doeltemperatuur en de vraag% met een balk eronder.
  // De CV-ketel/-regelaar (backend_kind "setpoint") krijgt in plaats daarvan het
  // ketel+thermostaat-plaatje (_ketelIcon), zodat die kaart duidelijk anders oogt.
  //
  // TIJDELIJKE AANNAME: de aanvoerleiding kleurt op basis van de cumulatieve demand_percent
  // die ruimtes onderweg al "afnemen" (heet/rood vlak bij de ketel, kouder na elke aftakking)
  // -- dit is geen gemeten aanvoertemperatuur, want die hardware (OpenTherm) bestaat nog niet.
  // Zodra fase 6 een echte aanvoer/retour-meting toevoegt, vervangt die 1-op-1 deze aanname op
  // precies dezelfde plek (dezelfde segmenten, nu met een gemeten in plaats van afgeleide kleur).
  // De retourleiding blijft bewust kalm/egaal (komt sowieso al afgekoeld terug).
  //
  // Een apparaat zonder eigen Area (zoals de mock CV-thermostaat/-regelaar, zolang die er geen
  // heeft) is zelf ook gewoon zo'n kaart, in de groep waar zijn eigen Area het plaatst (vandaag
  // "Geen verdieping") -- geen apart, los "ketel-gebied" verzonnen.
  _houseNetwork() {
    const groups = this._grouped();
    const cardW = 150;
    const cardH = 134;
    const colGap = 22;
    const colWidth = cardW + colGap;
    const maxCols = 4;
    const riserGap = 16; // tussen aanvoer- en retourlijn van de hoofdstijging
    const riserX = 14;
    const branchStart = riserX + riserGap + 16;
    const cardsX = branchStart + 20;
    const headerH = 30;
    const subRowH = 160;
    const blockGap = 30;
    const supplyBase = "var(--error-color, #c62828)";
    const returnColor = "var(--info-color, #1976d2)";
    const barH = 6;

    const flatRooms = groups.flatMap((g) => g.rooms);
    const totalDemand = flatRooms.reduce((s, r) => s + (Number(r.demand_percent) || 0), 0);
    let cumulative = 0;
    const fractionBefore = new Map();
    for (const r of flatRooms) {
      fractionBefore.set(r.key, totalDemand > 0 ? cumulative / totalDemand : 0);
      cumulative += Number(r.demand_percent) || 0;
    }
    const finalFraction = totalDemand > 0 ? cumulative / totalDemand : 0;

    let y = 10;
    let svg = "";
    let maxWidth = 0;
    const riserSegments = []; // { y0, y1 } per verdieping, kleur = fractie bij binnenkomst

    for (const group of groups) {
      const n = group.rooms.length;
      const cols = Math.min(n, maxCols);
      const subRows = Math.ceil(n / maxCols);
      const blockWidth = cardsX + cols * colWidth - colGap + 16;
      const blockHeight = headerH + subRows * subRowH + 10;
      maxWidth = Math.max(maxWidth, blockWidth);

      svg += this._houseIcon(cardsX - 20, y + 8, "var(--secondary-text-color)");
      svg += `<text x="${cardsX + 2}" y="${y + 22}" fill="var(--primary-text-color)" font-size="13" font-weight="600">${esc(group.name)}</text>`;

      const branchY = y + headerH + 20;
      riserSegments.push({ y0: y, y1: branchY, fraction: fractionBefore.get(group.rooms[0]?.key) ?? finalFraction });

      group.rooms.forEach((r, i) => {
        const subRow = Math.floor(i / maxCols);
        const col = i % maxCols;
        const rowTop = y + headerH + subRow * subRowH;
        const rowBranchY = subRow === 0 ? branchY : rowTop + 20;
        const x = cardsX + col * colWidth;
        const cardY = rowBranchY + 14;
        const colsInRow = Math.min(n - subRow * maxCols, maxCols);

        const demand = Math.max(0, Math.min(100, Number(r.demand_percent) || 0));
        const expected = Number(r.expected_demand_percent) || 0;
        const waiting = demand === 0 && expected > 0;
        const on = demand > 0;
        const isKetel = r.backend_kind === "setpoint";
        const incoming = this._flowColor(fractionBefore.get(r.key) ?? finalFraction);
        const dash = waiting ? `stroke-dasharray="4 4"` : "";

        if (col === 0 && subRow > 0) {
          // Verbinding van de verdieping-aftakking naar een volgende sub-rij kaarten.
          svg += `<line x1="${branchStart}" y1="${branchY}" x2="${branchStart}" y2="${rowBranchY}" stroke="${incoming}" stroke-width="3"/>
                  <line x1="${branchStart + riserGap}" y1="${branchY}" x2="${branchStart + riserGap}" y2="${rowBranchY}" stroke="${returnColor}" stroke-width="2.5" opacity="0.8"/>`;
        }
        if (col === 0) {
          const rowRightX = cardsX + colsInRow * colWidth - colGap;
          svg += `<line x1="${branchStart}" y1="${rowBranchY}" x2="${rowRightX}" y2="${rowBranchY}" stroke="${incoming}" stroke-width="3"/>
                  <line x1="${branchStart + riserGap}" y1="${rowBranchY + 8}" x2="${rowRightX}" y2="${rowBranchY + 8}" stroke="${returnColor}" stroke-width="2.5" opacity="0.8"/>`;
        }

        const statusText = waiting
          ? `${fmt(expected, 0, "%")} verwacht`
          : (r.current_temperature === null || r.current_temperature === undefined
              ? "Onbekend"
              : `${fmt(r.current_temperature, 1, "°")} → ${r.target_temperature == null ? "–" : Math.round(r.target_temperature) + "°"}`);
        const barX = x + 11;
        const barW = cardW - 22;
        const barY = cardY + cardH - 16;

        const icon = isKetel
          ? this._ketelIcon(x + 10, cardY + 38, cardW - 20, 58, r.target_temperature, on)
          : this._roomIconImage(this._roomImage(demand, expected), x + (cardW - 56) / 2, cardY + 40, 56);

        svg += `
          <g opacity="${waiting ? 0.65 : 1}">
            <line x1="${x + 8}" y1="${rowBranchY}" x2="${x + 8}" y2="${cardY}" stroke="${incoming}" stroke-width="2.5" ${dash}/>
            <line x1="${x + 8 + riserGap / 2}" y1="${rowBranchY + 8}" x2="${x + 8 + riserGap / 2}" y2="${cardY}" stroke="${returnColor}" stroke-width="2" opacity="0.7"/>
            <rect x="${x}" y="${cardY}" width="${cardW}" height="${cardH}" rx="10"
                  fill="var(--card-background-color, #fff)"
                  stroke="${isKetel ? supplyBase : "var(--divider-color, #ccc)"}" stroke-width="${isKetel ? 2 : 1}"/>
            ${isKetel ? `<text x="${x + cardW / 2}" y="${cardY + 13}" text-anchor="middle" fill="${supplyBase}" font-size="9" font-weight="700" letter-spacing="0.03em">CV-KETEL + REGELAAR</text>` : ""}
            <text x="${x + cardW / 2}" y="${cardY + (isKetel ? 27 : 18)}" text-anchor="middle" fill="var(--primary-text-color)" font-size="12" font-weight="600">${esc(r.name ?? r.key ?? "–")}</text>
            <text x="${x + cardW / 2}" y="${cardY + (isKetel ? 38 : 33)}" text-anchor="middle" fill="var(--secondary-text-color)" font-size="11">${esc(statusText)}</text>
            ${icon}
            <text x="${x + 8}" y="${cardY + cardH - 22}" fill="${waiting ? "var(--secondary-text-color)" : supplyBase}" font-size="11" font-weight="600">${fmt(demand, 0, "%")}</text>
            <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="3" fill="var(--divider-color, #ddd)"/>
            <rect x="${barX}" y="${barY}" width="${barW * demand / 100}" height="${barH}" rx="3" fill="${supplyBase}"/>
          </g>`;
      });

      y += blockHeight + blockGap;
    }

    // De doorlopende hoofdstijging: één aanvoerlijn (cumulatief verkleurend per verdieping-
    // segment) en één egale retourlijn, van de eerste tot de laatste verdieping-aftakking.
    let riser = "";
    riserSegments.forEach((seg, i) => {
      const color = this._flowColor(seg.fraction);
      riser += `<line x1="${riserX}" y1="${seg.y0}" x2="${riserX}" y2="${seg.y1}" stroke="${color}" stroke-width="4"/>
                <line x1="${riserX + riserGap}" y1="${seg.y0}" x2="${riserX + riserGap}" y2="${seg.y1}" stroke="${returnColor}" stroke-width="3" opacity="0.8"/>`;
      const next = riserSegments[i + 1];
      if (next) {
        riser += `<line x1="${riserX}" y1="${seg.y1}" x2="${riserX}" y2="${next.y0}" stroke="${color}" stroke-width="4"/>
                  <line x1="${riserX + riserGap}" y1="${seg.y1}" x2="${riserX + riserGap}" y2="${next.y0}" stroke="${returnColor}" stroke-width="3" opacity="0.8"/>`;
      } else {
        // Einde van de lijn: aanvoer buigt hier terug de retour in (de kring sluit).
        riser += `<line x1="${riserX}" y1="${seg.y1}" x2="${riserX + riserGap}" y2="${seg.y1}" stroke="${this._flowColor(finalFraction)}" stroke-width="3"/>`;
      }
    });

    const width = maxWidth + 16;
    const height = y;
    return `<svg viewBox="0 0 ${width} ${height}" width="100%" style="max-width:${width}px">${riser}${svg}</svg>`;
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
        .cv-header { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; margin: 0 0 4px; flex-wrap: wrap; }
        .cv-title { display: flex; align-items: center; gap: 8px; }
        .cv-title h1 { margin: 0; }
        .cv-outdoor { color: var(--secondary-text-color); font-size: 1em; white-space: nowrap; }
        .cv-footer { color: var(--secondary-text-color); font-size: 0.8em; margin-top: 14px; }
      </style>
      ${this._view === "house"
        ? `<div class="cv-header">
             <div class="cv-title">
               <svg width="22" height="22" viewBox="0 0 24 24"><path fill="var(--error-color, #c62828)"
                 d="M12 2c1 3-2 4-2 7a3 3 0 0 0 6 0c0-1-.5-2-.5-2 1 .5 2 2 2 4a5.5 5.5 0 0 1-11 0c0-3 2-4 3-6 .5-1 .5-2 .5-3z"/></svg>
               <h1>CV Installatie</h1>
             </div>
             <div class="cv-outdoor">Buiten: <strong>${this._outdoorShort()}</strong></div>
           </div>
           <p class="sub">Warmtevraag per ruimte</p>`
        : `<h1>VCC (nieuw) — fase 1</h1>`}
      <div class="tabs">
        <span class="tab${this._view === "rooms" ? " active" : ""}" data-view="rooms">Ruimtes</span>
        <span class="tab${this._view === "house" ? " active" : ""}" data-view="house">Huis-overzicht</span>
      </div>
      ${this._error
        ? `<p class="error">Ophalen is mislukt: ${esc(this._error)}</p>`
        : this._view === "house"
          ? `${this._rooms ? this._houseNetwork() : "<p class=\"sub\">Laden…</p>"}
             ${this._fetchedAt ? `<p class="cv-footer">Laatst bijgewerkt: ${esc(this._fetchedAt.toLocaleTimeString("nl-NL"))}</p>` : ""}`
          : `<p class="house">Buitentemperatuur huis: <strong>${this._outdoorLine()}</strong></p>
             <div class="layout">
               <div class="list">${roomList || `<p class="sub">${this._rooms ? "Geen ruimtes gevonden." : "Laden…"}</p>`}</div>
               <div class="detail">${detail}</div>
             </div>`}
    `;
  }
}

customElements.define("vcc-panel-dev", VccPanelDev);
