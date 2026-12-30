import { TILE_BG, electricGlyph, euromSymbol, radiatorGlyph, tile } from "../vcc-icons.js";
// Stap 6 (opsplitsing van vcc-panel-dev.js): de methoden van het onderwerp 'network'.
// Geen logica-wijziging: ze worden in vcc-panel-dev.js op VccPanelDev.prototype gezet.
import { heaterWatts, DOMAIN, ICONS_SM, MANUAL_POWER_LABEL, STAGE_PCT, T, dec, esc, fmt, houseLimit, isElectric, t } from "./common.js";
import { colorVar, heatColor, roomStatus } from "../vcc-colors.js";
import { electricSummary, meterFraction } from "../vcc-electric.js";
import { boilerSummary, cvDemand, cvRooms, houseHeatKinds, boilerModulation, noValveWarmth } from "../vcc-house-charts.js";
import { buildRiserSegments } from "../vcc-pipes.js";
import { noValveRadiators } from "../vcc-regelpad.js";
import { loadMuted, pruneMuted, saveMuted, splitMuted } from "../vcc-mute.js";

export const networkMethods = {
  // Dempen van een melding op het Huis-overzicht (eigenaar, 2026-12-24; zie vcc-mute.js). De demping
  // hoort bij deze browser. Een beheerder haalt de melding ook uit Notificaties; lukt dat niet, dan blijft
  // de rij in het paneel gedempt en zegt een regel dat de melding in Notificaties nog staat.
  _mute(key, entryId) {
    saveMuted({ ...loadMuted(), [key]: true });
    this._muteNote = "";
    if (entryId && this._hass) {
      this._hass.callWS({ type: `${DOMAIN}/panel/dismiss_fault_notice`, entry_id: entryId })
        .catch(() => {
          this._muteNote = t("Gedempt in het paneel, maar de melding in Notificaties is niet weggehaald.");
          this._render();
        });
    }
    this._render();
  },
  _unmute(key) {
    const muted = loadMuted();
    delete muted[key];
    saveMuted(muted);
    this._render();
  },

  // Alleen de temperatuurwaarde, voor in de kop van het huis-overzicht (geen entiteitsnaam
  // erbij, dat past niet in een korte kopregel). Dezelfde bron als _outdoorLine().
  _outdoorShort() {
    const entity = this._house?.outdoor_weather || this._house?.outdoor_sensor || null;
    if (!entity) return "–";
    const st = this._hass?.states?.[entity];
    if (!st) return "–";
    const temp = this._house?.outdoor_weather ? st.attributes?.temperature : st.state;
    return temp === undefined || temp === null || temp === "" || Number.isNaN(Number(temp)) ? "–" : fmt(temp, 1, "°");
  },

  // Wind hoort bij het buitenweer: bij wind rekent VCC met een lagere buitentemperatuur
  // (core/weather.py; de twee getallen komen van de server). Alleen met een weerstation.
  _outdoorWind() {
    const st = this._house?.outdoor_weather ? this._hass?.states?.[this._house.outdoor_weather] : null;
    const raw = st?.attributes?.wind_speed;
    if (raw === undefined || raw === null || raw === "" || Number.isNaN(Number(raw))) return null;
    const unit = st.attributes.wind_speed_unit || "km/h";
    const toMs = { "km/h": 1 / 3.6, "m/s": 1, mph: 0.44704, kn: 0.514444, "ft/s": 0.3048 }[unit];
    const temp = Number(st.attributes.temperature);
    const drop = toMs === undefined ? 0
      : (this._house.wind_k || 0) * Math.max(0, Number(raw) * toMs - (this._house.wind_free_ms || 0));
    return {
      text: fmt(raw, 0, ` ${unit === "km/h" ? t("km/u") : esc(unit)}`),
      effective: drop >= 0.05 && Number.isFinite(temp) ? fmt(temp - drop, 1, "°") : null,
    };
  },

  // Wat VCC voor een ruimte mat en waarmee het rekent (bij wind lager), uit dezelfde beslissing als
  // het rekenpad. Overal waar een ruimte 'Buiten' toont, anders staan daar twee verschillende getallen.
  _outdoorRows(states) {
    const s = (states || []).find((x) => x && !x.error && Number.isFinite(Number.parseFloat(x.decision?.outdoor)));
    const measured = Number.parseFloat(s?.measurement?.outdoor_temperature);
    const raw = Number.isFinite(measured) ? fmt(measured, 1, "°") : this._outdoorShort();
    const used = s ? fmt(s.decision.outdoor, 1, "°") : null;
    return { raw, used: used && used !== raw ? used : null };
  },

  _windReason(wind) {
    return wind?.effective ? T`Door de wind koelt het huis sneller af. VCC rekent daarom met ${wind.effective} in plaats van ${this._outdoorShort()}.` : "";
  },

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
  },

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
  },

  _houseIcon(x, y, color) {
    return `<path transform="translate(${x},${y})" d="M2 9.5 10 3l8 6.5M4 8.5v8h12v-8" fill="none"
              stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  },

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
  },

  // V39 (bouwplan, besloten 23-12 door de eigenaar): de radiator met een kraan erover, en de
  // radiator toont met een warmtebeeld hoeveel warmte hij vraagt: grijs bij geen vraag, rood bij
  // 100 %. Dezelfde tekening voor de CV-ruimtekaarten en de boost-kaart. Een radiator zonder
  // kraan (later, bouwplan V37) hergebruikt dit icoon met valve = false: dan geen kop en geen steel.
  // Kleuren komen uit vcc-colors.js (heatColor voor het warmtebeeld). De temperatuur op de kop
  // is het doel; on maakt de kop iets warmer van toon als er warmte gevraagd wordt.
  // Kraan / radiator in het netwerk-overzicht: de tekening uit de iconbibliotheek (vcc-icons.js), in de
  // warmtekleur van de vraag, met het doel in de kraankop. Geschaald in het vak (x, topY, w, h).
  _radiatorIcon(x, topY, w, h, demand, target, on, valve = true) {
    const frac = Math.max(0, Math.min(100, Number(demand) || 0));
    const color = on ? heatColor(frac) : "#8a8f98";
    const label = target != null && Number.isFinite(Number(target)) ? `${Math.round(Number(target))}°` : "";
    const size = Math.min(w, h);
    return tile(radiatorGlyph({ color, valve, label }), { size, x: x + (w - size) / 2, y: topY + (h - size) / 2 });
  },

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
    if (devs.some((d) => d.backend_kind === "stage" || d.backend_kind === "electric_setpoint")) rings.push({ color: "power", on: this._roomElecOn(r), target: own(["stage", "electric_setpoint"]) });
    return rings;
  },

  _roomStatusDot(r) {
    const status = roomStatus(r.current_temperature, r.target_temperature, (r.devices || []).some((d) => d.available === false));
    const label = t({ onTarget: "op doel", tooCold: "te koud", fault: "apparaat onbereikbaar", noReading: "geen meting" }[status]);
    return `<span class="status-dot" style="background:${colorVar(status)}" title="${esc(label)}"></span>`;
  },

  // Stap 6c, toegankelijkheid: wat een schermlezer bij een ruimtekaart voorleest - naam,
  // temperatuur, doel en wat er gebeurt - in plaats van alleen losse getallen.
  _roomSpoken(r) {
    const doing = this._roomCvOn(r) && this._roomElecOn(r) ? t("verwarmt met CV en elektrisch")
      : this._roomCvOn(r) ? t("CV verwarmt") : this._roomElecOn(r) ? t("Elektrische kachel verwarmt") : t("verwarmt niet");
    return T`${r.name ?? r.key ?? "–"}: ${fmt(r.current_temperature, 1, " °C")}, doel ${fmt(r.target_temperature, 1, " °C")}, ${doing}`;
  },

  // Kaart van een ruimte in het CV-overzicht (V37, 24-12, eigenaar: "per ruimte kraan 1, kraan 2,
  // geen kraan"): één radiator per kraan en per radiator zonder kraan, twee naast elkaar op het
  // gewone formaat; de derde gaat op een tweede rij binnen dezelfde kaart. De radiatoren zonder kraan krijgen de vraagkleur
  // van de ruimte, en hun formaat is dat van de kraan-radiatoren.
  _roomRadiators(room, x, cardY, demand, on, cardW, warmth = { on, fraction: demand }) {
    const names = noValveRadiators(room, this._house?.radiators_no_valve);
    const found = (room?.devices || []).filter((d) => d.backend_kind === "cv_zone" || d.backend_kind === "setpoint").length;
    const valves = found || (names.length ? 0 : 1);
    // Elektrische kachels (Eurom, stage) staan niet in de CV-kaart: die tonen het elektra-overzicht.
    const n = valves + names.length;
    const w = 56, h = 58, perRow = 2, gap = 6, rowH = 86;
    const slots = Array.from({ length: n }, (_, i) => {
      const row = Math.floor(i / perRow);
      const inRow = Math.min(perRow, n - row * perRow);
      const col = i - row * perRow;
      const step = inRow === 1 ? 0 : Math.min(w + gap, (cardW - 12 - w) / (inRow - 1));
      const left = x + (cardW - (w + step * (inRow - 1))) / 2;
      return { x: left + col * step, y: cardY + 38 + row * rowH, w, h };
    });
    // Naam klein onder elke radiator (eigenaar, 24-12). Lang wordt afgekapt (12 tekens); de volle naam staat in de tooltip.
    const label = (slot, full, second) => {
      const v = String(full || "–");
      const short = v.length > 12 ? `${v.slice(0, 11)}…` : v;
      const cx = slot.x + slot.w / 2;
      const line2 = second ? `<text x="${cx}" y="${slot.y + slot.h + 20}" text-anchor="middle" font-size="7" fill="var(--secondary-text-color)">${esc(second)}</text>` : "";
      return `<text x="${cx}" y="${slot.y + slot.h + 10}" text-anchor="middle" font-size="8" fill="var(--secondary-text-color)"><title>${esc(v)}</title>${esc(short)}</text>${line2}`;
    };
    const valveDevs = (room?.devices || []).filter((d) => d.backend_kind === "cv_zone" || d.backend_kind === "setpoint");
    let out = "";
    for (let i = 0; i < valves; i += 1) {
      const s = slots[i];
      const dev = valveDevs[i];
      // Aansturing van deze kraan: aan of uit (heating_on), en het doel van de kraan.
      const aan = dev?.heating_on === true ? t("aan") : t("uit");
      const doel = dev?.target == null ? "–" : fmt(dev.target, 1, "°");
      out += this._radiatorIcon(s.x, s.y, s.w, s.h, demand, room.target_temperature, on) + label(s, dev?.name, `${aan} · ${doel}`);
    }
    if (names.length) {
      const grey = names.map((name, j) => {
        const s = slots[valves + j];
        // Zonder kraan volgt hij de ketel; alleen de kop van de kraan ontbreekt.
        return this._radiatorIcon(s.x, s.y, s.w, s.h, warmth.fraction, room.target_temperature, warmth.on, "mechanical") + label(s, name);
      }).join("");
      out += `<g data-no-valve-radiators="${names.length}"><title>${esc(names.join(", "))}</title>${grey}</g>`;
    }
    return out;
  },

  // Het radiator-icoon van een kaart: de vraag van de ruimte als vulling, en met een kraan een kop
  // met het doel. valve=false (V37, radiator zonder kraan) tekent dezelfde radiator zonder kop.
  _radiatorCardIcon(room, on, valve = true, fraction = null) {
    const demand = room?.demand_percent;
    const demandPct = fraction != null ? fraction : demand == null ? 0 : Math.max(0, Math.min(100, Number(demand)));
    return `<svg width="44" height="48" viewBox="0 0 44 48">
        ${this._radiatorIcon(0, 0, 44, 48, demandPct, room?.target_temperature, on, valve)}
      </svg>`;
  },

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
  },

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
  },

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
  },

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
  },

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
    const scale = (Math.min(bw, bh) / 48) * 0.9;
    const iconX = bx + bw / 2 - 24 * scale, iconY = by + bh / 2 - 24 * scale;
    return `
      <rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="6" fill="${TILE_BG}" stroke="#3d4147"/>
      ${frac > 0 ? `<rect class="level" x="${bx}" y="${by + bh - fillH}" width="${bw}" height="${fillH}" rx="6" fill="${colorVar("power")}" fill-opacity=".45"/>` : ""}
      <g transform="translate(${iconX},${iconY}) scale(${scale})">${electricGlyph(on ? "on" : "off", { color: heatColor, grey: "#aaa" })}
      </g>`;
  },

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
    const cardH = 150; // ruimte voor de aansturing onder elke kraan (buffer, 24-12)
    const colGap = 22;
    const colWidth = cardW + colGap;
    const narrow = !!window.matchMedia?.("(max-width: 720px)").matches;
    const maxCols = narrow ? 2 : 4; // telefoon: twee ruimtes naast elkaar
    const riserGap = 16; // tussen aanvoer- en retourlijn van de hoofdleiding
    // Afstand tussen aanvoer en retour in elke aftakking (horizontaal naar een rij
    // ruimtes, verticaal naar een ruimtekaart) en sinds 2026-12-22 ook in de elleboog
    // bij de ketel - op verzoek van de eigenaar overal dezelfde tussenafstand.
    const branchGap = riserGap / 2;
    const riserX = 14;
    const cardsX = riserX + riserGap + 36;
    const branchY = 20;
    const subRowH = cardH + 28; // kaart 14 onder de aftakking, en ruimte tot de volgende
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
      .map((g) => ({ ...g, rooms: cvRooms(g.rooms, this._house?.radiators_no_valve) }))
      .filter((g) => g.rooms.length > 0);

    const flatRooms = groups.flatMap((g) => g.rooms);
    const totalDemand = flatRooms.reduce((s, r) => s + (cvDemand(r) || 0), 0);
    // Staat de ketel uit, dan is de aanvoer koud: grijs.
    const flow = (fraction) => (boiler.present && boiler.heating === false ? greyPipe : this._flowColor(fraction));
    let cumulative = 0;
    const fractionBefore = new Map();
    for (const r of flatRooms) {
      fractionBefore.set(r.key, totalDemand > 0 ? cumulative / totalDemand : 0);
      cumulative += cvDemand(r) || 0;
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
    // Op een telefoon niet verkleinen tot onleesbaar: de tekening houdt 80% van zijn maat en schuift opzij.
    const minWidthPx = narrow ? Math.round(width * 0.8) : 0;

    const pipeRow = (height, color) => `
      <svg viewBox="0 0 ${width} ${height}" width="100%" style="max-width:${displayWidth}px;min-width:${minWidthPx}px;display:block">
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
    const RAD_ROW_H = 86; // ruimte voor naam en aansturing onder elke radiator (zie _roomRadiators)
    const roomItems = (room) => Math.max(1, (room.devices || []).filter((d) => d.backend_kind === "cv_zone" || d.backend_kind === "setpoint").length
      + noValveRadiators(room, this._house?.radiators_no_valve).length);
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
        <svg viewBox="0 0 ${width} ${ketelH}" width="100%" style="max-width:${displayWidth}px;min-width:${minWidthPx}px;display:block" class="ketel-row">
          <path d="M ${kx} ${cardH} L ${kx} ${elbowY} L ${riserX} ${elbowY} L ${riserX} ${ketelH}"
                fill="none" stroke="${flow(0)}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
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
            const v = boilerModulation(this._house?.boiler?.modulation, this._hass?.states, this._house?.sat_climate).actual;
            return v == null ? "–" : `${Math.round(v)}%`;
          })())}
          ${stat(kx + 6, 118, t("Aanvoer"), snapshot?.supply_temp == null ? "–" : `${dec(snapshot.supply_temp, 1)}°`)}
          ${stat(kx + 56, 118, t("Retour"), snapshot?.return_temp == null ? "–" : `${dec(snapshot.return_temp, 1)}°`)}
          ${stat(kx + 106, 118, t("Gas (verwarmen)"), snapshot?.gas_split?.gas_for_heating == null ? "–" : `${dec(snapshot.gas_split.gas_for_heating, 2)} m³/h`)}
          <rect x="8" y="0" width="128" height="${cardH}" rx="10" style="cursor:pointer"
                data-house-open="gas" fill="var(--card-background-color, #fff)" stroke="${gasColor}" stroke-width="2"><title>${esc(t("Details"))}</title></rect>
          <text x="18" y="15" fill="${gasColor}" font-size="9" font-weight="700" letter-spacing="0.03em">${esc(t("GAS-AANSLUITING"))}</text>
          <text x="18" y="29" fill="var(--secondary-text-color)" font-size="10">${snapshot?.gas_rate == null ? esc(this._house?.gas_sensor ? "–" : t("Niet gekoppeld")) : `${esc(dec(snapshot.gas_rate, 2))} m³/h`}</text>
          ${this._meterIcon(18, 38, 36, gasColor, meterFraction(snapshot?.gas_rate, this._house?.gas_max_m3h))}
          <path d="M 136 60 L ${kx - 6} 60"
                fill="none" stroke="${gasColor}" stroke-width="4" stroke-linecap="round"/>
          <path d="M ${kx + 184} 60 L ${tapCardX} 60"
                fill="none" stroke="${tapColor}" stroke-width="3" stroke-linecap="round"/>
          <rect x="${tapCardX}" y="0" width="${tapCardW}" height="${cardH}" rx="10" style="cursor:pointer"
                data-house-open="tapwater" fill="var(--card-background-color, #fff)" stroke="${tapColor}" stroke-width="2"><title>${esc(t("Details"))}</title></rect>
          <text x="${tapCardX + 10}" y="15" fill="${tapColor}" font-size="9" font-weight="700" letter-spacing="0.03em">${esc(t("TAPWATER"))}</text>
          <text x="${tapCardX + 10}" y="29" fill="var(--secondary-text-color)" font-size="10">${snapshot?.hot_water_flow == null ? esc(this._house?.hot_water_flow_sensor ? "–" : t("Niet gekoppeld")) : `${esc(dec(snapshot.hot_water_flow, 1))} l/min`}</text>
          ${this._tapIcon(tapCardX + 10, 38, 36, tapColor)}
          ${stat(tapCardX + 10, 92, t("Gas (tapwater)"), snapshot?.gas_split?.gas_for_hot_water == null ? "–" : `${dec(snapshot.gas_split.gas_for_hot_water, 2)} m³/h`)}
        </svg>`);
      if (sections.length) rows.push(pipeRow(connectorH, flow(floorFraction(groups[0]))));
    }
    if (!groups.length) {
      // Alleen de ketel gekoppeld (OpenTherm/SAT op huisniveau), nog geen CV-ruimte in VCC.
      rows.push(`<p class="sub">${t("Nog geen ruimtes aan de CV. Voeg met Apparaat toevoegen een radiator zonder kraan, een CV-kraan of een CV-thermostaat toe; de ketel zelf werkt al zonder.")}</p>`);
    }

    for (const seg of segments) {
      const section = sections[seg.section];
      const group = section.group;
      const floorColor = flow(floorFraction(group));

      if (seg.part === "header") {
        const collapsed = !section.open;
        rows.push(`<div data-floor-toggle="${esc(group.name)}" class="floor-head">
            <svg viewBox="0 0 ${width} ${seg.height}" width="100%" style="max-width:${displayWidth}px;min-width:${minWidthPx}px;display:block">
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

          const demand = cvDemand(r) || 0;
          const hasCv = (r.devices || []).some((d) => d.backend_kind === "cv_zone" || d.backend_kind === "setpoint");
          const expected = hasCv ? Number(r.expected_demand_percent) || 0 : 0;
          const waiting = demand === 0 && expected > 0;
          const on = demand > 0;
          const incoming = flow(fractionBefore.get(r.key) ?? floorColor);
          const dash = waiting ? `stroke-dasharray="4 4"` : "";

          if (col === 0) {
            const rowRightX = cardsX + colsInRow * colWidth - colGap;
            if (subRow > 0) {
              // Eén doorlopend path, inclusief de knik naar de volgende sub-rij kaarten --
              // geen los lijnstuk dat toevallig op dezelfde plek eindigt.
              // Eerst terug langs de stam op de vorige rij, dan pas omlaag: anders loopt de leiding
              // schuin van het einde van de vorige rij naar de nieuwe rij (zelfde fout als e6ba6ee).
              const prevY = branchY + section.subOffsets[subRow - 1];
              aanvoerPath += ` L ${riserX} ${prevY} L ${riserX} ${rowBranchY}`;
              retourPath += ` L ${riserX + riserGap} ${prevY + branchGap} L ${riserX + riserGap} ${rowBranchY + branchGap}`;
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
              ${this._roomRadiators(r, x, cardY, demand, on, cardW, noValveWarmth(r, boiler))}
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

        rows.push(`<svg viewBox="0 0 ${width} ${section.bodyHeight}" width="100%" style="max-width:${displayWidth}px;min-width:${minWidthPx}px;display:block">
            <path d="${aanvoerPath}" fill="none" stroke="${floorColor}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
            <path d="${retourPath}" fill="none" stroke="${returnColor}" stroke-width="3" opacity="0.8" stroke-linejoin="round" stroke-linecap="round"/>
            ${cardsSvg}
          </svg>`);
      } else if (seg.part === "connector") {
        const nextColor = flow(floorFraction(sections[seg.section + 1].group));
        rows.push(pipeRow(seg.height, nextColor));
      }
    }

    return `<div class="network">${rows.join("")}</div>`;
  },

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
    const cardH = 150; // zelfde als de cv-ruimtekaart
    const colGap = 22;
    const colWidth = cardW + colGap;
    const narrow = !!window.matchMedia?.("(max-width: 720px)").matches;
    const maxCols = narrow ? 2 : 4; // telefoon: twee ruimtes naast elkaar
    const riserX = 14;
    const cardsX = riserX + 36;
    const branchY = 20;
    const subRowH = cardH + 28; // zelfde als het cv-schema
    const headerH = 40;
    const connectorH = 22;
    // Paars i.p.v. geel (bevestigd door de eigenaar 2026-12-21): onderscheidt zich van
    // zowel de rode CV-aanvoer als de toekomstige gele gasleiding (zie
    // docs/design/cv-ketelsturing-opentherm.md, "Huis-overzicht-tekening").
    const elecColor = colorVar("power");
    const barH = 6;

    // Per ruimte één kaart (buffer, 24-12): de Euroms van die ruimte, in de volgorde van de lijst.
    const groups = this._houseGroups()
      .map((g) => ({ ...g, rooms: g.rooms
        .map((r) => ({ roomKey: r.key, roomName: r.name, devices: (r.devices || []).filter((d) => d.backend_kind === "stage" || d.backend_kind === "electric_setpoint") }))
        .filter((r) => r.devices.length > 0) }))
      .filter((g) => g.rooms.length > 0);

    let width = Math.max(260, minWidth || 0);
    for (const group of groups) {
      const cols = Math.min(group.rooms.length, maxCols);
      width = Math.max(width, cardsX + cols * colWidth - colGap + 16);
    }
    // Elektrische verwarming naast de aansluiting (eigenaar, 24-12): de breedte moet die kaart ook passen.
    const elecX = riserX + 196;
    width = Math.max(width, elecX + 190 + 16);
    const displayWidth = width + 220;
    // Op een telefoon niet verkleinen tot onleesbaar: de tekening houdt 80% van zijn maat en schuift opzij.
    const minWidthPx = narrow ? Math.round(width * 0.8) : 0;

    const pipeRow = (height) => `
      <svg viewBox="0 0 ${width} ${height}" width="100%" style="max-width:${displayWidth}px;min-width:${minWidthPx}px;display:block">
        <line x1="${riserX}" y1="0" x2="${riserX}" y2="${height}" stroke="${elecColor}" stroke-width="4" stroke-linecap="round"/>
      </svg>`;

    // Zelfde extra hoogte als de cv-kaart: elke twee kachels een tegelrij erbij (RAD_ROW_H 86).
    const roomExtra = (room) => (Math.ceil(room.devices.length / 2) - 1) * 86;
    const sections = groups.map((group) => {
      const subRows = Math.ceil(group.rooms.length / maxCols);
      // Een rij ruimtes is zo hoog als de hoogste kaart in die rij.
      const rowHeights = Array.from({ length: subRows }, (_, s) =>
        subRowH + Math.max(0, ...group.rooms.slice(s * maxCols, (s + 1) * maxCols).map(roomExtra)));
      const subOffsets = rowHeights.map((_, s) => rowHeights.slice(0, s).reduce((a, b) => a + b, 0));
      const total = rowHeights.reduce((a, b) => a + b, 0);
      return {
        group,
        open: !this._collapsedFloors.has(`eurom-${group.name}`),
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
    const anchorH = 96;
    // Eén rij: de aansluiting links, de elektrische verwarming rechts ervan, met een verbinding op middelhoogte.
    rows.push(`
      <svg class="click-card" viewBox="0 0 ${width} ${anchorH}" width="100%" style="max-width:${displayWidth}px;min-width:${minWidthPx}px;display:block">
        ${sections.length
          // De leiding naar de ruimten komt uit het blok Elektrische verwarming (zoals de CV-leiding uit de ketel),
          // horizontaal via een knik onder de meter door; de energiemeter zelf hangt niet meer aan de leiding.
          ? `<path d="M ${elecX + 24} ${anchorH - 18} L ${elecX + 24} ${anchorH - 9} L ${riserX} ${anchorH - 9} L ${riserX} ${anchorH}" fill="none" stroke="${elecColor}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`
          : `<line x1="${riserX}" y1="${anchorH - 18}" x2="${riserX}" y2="${anchorH}" stroke="${elecColor}" stroke-width="4" stroke-linecap="round"/>`}
        <rect x="${riserX - 6}" y="0" width="190" height="${anchorH - 18}" rx="10" style="cursor:pointer" data-house-open="p1"
              fill="var(--card-background-color, #fff)" stroke="${elecColor}" stroke-width="2"><title>${esc(t("Details"))}</title></rect>
        <text x="${riserX + 6}" y="15" fill="${elecColor}" font-size="9" font-weight="700" letter-spacing="0.03em">${esc(t("ELEKTRA-AANSLUITING"))}</text>
        <text x="${riserX + 6}" y="29" fill="var(--primary-text-color)" font-size="10">${this._house?.energy_snapshot?.p1_power == null ? esc(this._house?.p1_power_sensor ? "–" : t("Niet gekoppeld")) : `${esc(Math.round(this._house.energy_snapshot.p1_power))} W`}</text>
        ${this._meterIcon(riserX + 6, 36, 36, elecColor, meterFraction(this._house?.energy_snapshot?.p1_power, this._house?.max_power_watts))}
        ${sections.length ? `<line x1="${riserX + 184}" y1="${anchorH / 2 - 9}" x2="${elecX}" y2="${anchorH / 2 - 9}" stroke="${elecColor}" stroke-width="3" stroke-linecap="round"/>
        <g transform="translate(${elecX},0)">${this._electricContent(elecColor)}</g>` : ""}
      </svg>`);
    if (sections.length) rows.push(pipeRow(connectorH));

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
            <svg viewBox="0 0 ${width} ${seg.height}" width="100%" style="max-width:${displayWidth}px;min-width:${minWidthPx}px;display:block">
              <line x1="${riserX}" y1="0" x2="${riserX}" y2="${seg.height}" stroke="${elecColor}" stroke-width="4" stroke-linecap="round"/>
              <g transform="translate(${cardsX - 20}, ${seg.height / 2 - 8})">${this._houseIcon(0, 0, "var(--secondary-text-color)")}</g>
              <text x="${cardsX + 2}" y="${seg.height / 2 + 5}" fill="var(--primary-text-color)" font-size="13" font-weight="600">${esc(t(group.name))}</text>
              <text x="${width - 18}" y="${seg.height / 2 + 5}" text-anchor="middle" fill="var(--secondary-text-color)" font-size="12">${collapsed ? "▸" : "▾"}</text>
            </svg>
          </div>`);
      } else if (seg.part === "body") {
        const n = group.rooms.length;
        let cardsSvg = "";
        let linePath = `M ${riserX} 0 L ${riserX} ${branchY}`;

        group.rooms.forEach((room, i) => {
          const subRow = Math.floor(i / maxCols);
          const col = i % maxCols;
          const rowBranchY = branchY + section.subOffsets[subRow];
          const x = cardsX + col * colWidth;
          const cardY = rowBranchY + 14;
          const colsInRow = Math.min(group.rooms.length - subRow * maxCols, maxCols);
          const n = room.devices.length;
          const roomH = cardH + roomExtra(room);
          // Een elektrische thermostaat is aan (vol vermogen) of uit.
          const standOf = (d) => d.backend_kind === "electric_setpoint" ? (d.heating_on ? "high" : "off") : (d.actual_power || "off");
          const tilePct = (d) => {
            const stand = standOf(d);
            return stand === "high" ? 100
              : stand === "medium" ? (Number(d.power_medium) || STAGE_PCT.medium)
              : stand === "low" ? (Number(d.power_low) || STAGE_PCT.low) : 0;
          };
          const onCount = room.devices.filter((d) => standOf(d) !== "off").length;
          const roomPct = n ? room.devices.reduce((a, d) => a + tilePct(d), 0) / n : 0;

          if (col === 0) {
            const rowRightX = cardsX + colsInRow * colWidth - colGap;
            // Een tweede rij: eerst terug naar de stam op de vorige rij, dan recht omlaag (zie e6ba6ee).
            if (subRow > 0) linePath += ` L ${riserX} ${branchY + section.subOffsets[subRow - 1]} L ${riserX} ${rowBranchY}`;
            linePath += ` L ${rowRightX} ${rowBranchY}`;
          }

          // Tegels in een rooster van twee, zoals de radiatoren op de cv-kaart (56x58, rij 86 px, label eronder).
          const tw = 56, th = 58, tgap = 6, perRow = 2, tRowH = 86;
          const tiles = room.devices.map((d, k) => {
            const row = Math.floor(k / perRow);
            const inRow = Math.min(perRow, n - row * perRow);
            const c = k - row * perRow;
            const step = inRow === 1 ? 0 : Math.min(tw + tgap, (cardW - 12 - tw) / (inRow - 1));
            const tx = x + (cardW - (tw + step * (inRow - 1))) / 2 + c * step;
            const ty = cardY + 38 + row * tRowH;
            const on = standOf(d) !== "off";
            const pct = tilePct(d);
            const full = String(d.name ?? "–");
            const short = full.length > 12 ? `${full.slice(0, 11)}…` : full;
            const cx = tx + tw / 2;
            return `${this._euromIcon(tx, ty, tw, th, pct, on)}
              <text x="${cx}" y="${ty + th + 10}" text-anchor="middle" font-size="8" fill="var(--secondary-text-color)"><title>${esc(full)}</title>${esc(short)}</text>
              <text x="${cx}" y="${ty + th + 20}" text-anchor="middle" font-size="7" fill="${on ? elecColor : "var(--secondary-text-color)"}">${on ? t("aan") : t("uit")} · ${fmt(pct, 0, "%")}</text>`;
          }).join("");

          const barX = x + 11;
          const barW = cardW - 22;
          const barY = cardY + roomH - 16;

          cardsSvg += `
            <g data-room="${esc(room.roomKey ?? "")}" class="svg-room" style="cursor:pointer" role="button" tabindex="0"
               aria-label="${esc(`${room.roomName ?? ""}: ${onCount} van ${n} aan`)}">
              <line x1="${x + 8}" y1="${rowBranchY}" x2="${x + 8}" y2="${cardY}" stroke="${elecColor}" stroke-width="2.5"/>
              <rect x="${x}" y="${cardY}" width="${cardW}" height="${roomH}" rx="10"
                    fill="var(--card-background-color, #fff)" stroke="var(--divider-color, #ccc)"/>
              <text x="${x + cardW / 2}" y="${cardY + 18}" text-anchor="middle" fill="var(--primary-text-color)" font-size="12" font-weight="600">${esc(room.roomName ?? "")}</text>
              <text x="${x + cardW / 2}" y="${cardY + 33}" text-anchor="middle" fill="var(--secondary-text-color)" font-size="11">${esc(t("Kachels aan"))} ${onCount} ${esc(t("van"))} ${n}</text>
              ${tiles}
              <text x="${x + 8}" y="${cardY + roomH - 22}" fill="${elecColor}" font-size="11" font-weight="600">${fmt(roomPct, 0, "%")}</text>
              <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="3" fill="var(--divider-color, #ddd)"/>
              <rect x="${barX}" y="${barY}" width="${barW * roomPct / 100}" height="${barH}" rx="3" fill="${elecColor}"/>
            </g>`;
        });
        linePath += ` M ${riserX} ${section.lastBranchY} L ${riserX} ${seg.height}`;

        rows.push(`<svg viewBox="0 0 ${width} ${section.bodyHeight}" width="100%" style="max-width:${displayWidth}px;min-width:${minWidthPx}px;display:block">
            <path d="${linePath}" fill="none" stroke="${elecColor}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
            ${cardsSvg}
          </svg>`);
      } else if (seg.part === "connector") {
        rows.push(pipeRow(seg.height));
      }
    }

    return `<div class="network">${rows.join("")}</div>`;
  },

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
  },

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
    const normal = rooms.filter((r) => (r.devices || []).length); // alleen een radiator zonder kraan: niets te regelen
    const boiler = boilerSummary(this._house, this._hass?.states, rooms);
    const wind = this._outdoorWind();
    const onTarget = normal.filter((r) => r.current_temperature != null && r.target_temperature != null
      && Math.abs(r.current_temperature - r.target_temperature) <= 0.3);
    // "Verwarmt nu" telt ketel en elektrisch samen (zoals zijn venster); de vlam rechtsboven blijft de cv.
    const heatingNow = normal.filter((r) => this._roomCvOn(r) || this._roomElecOn(r));
    const outdoorEntity = this._house?.outdoor_weather || this._house?.outdoor_sensor || null;
    const outdoorSource = outdoorEntity ? (this._hass?.states?.[outdoorEntity]?.attributes?.friendly_name || outdoorEntity) : null;

    // Alle Eurom-achtige (stage) apparaten, uit alle ruimtes - dezelfde percentages-per-stand
    // als de ruimte-scene (_roomView): Low/Medium uit de eigen instelling, High = vol vermogen.
    // V8 (besloten 27-12): ook de elektrische thermostaten (vloerverwarming) horen bij deze tegel. Een
    // vloerthermostaat staat aan of uit, dus die telt als 100 % of 0 %.
    const stageDevices = rooms.flatMap((r) => r.devices || []).filter((d) => d.backend_kind === "stage");
    const floorDevices = rooms.flatMap((r) => r.devices || []).filter((d) => d.backend_kind === "electric_setpoint");
    const electricDevices = [...stageDevices, ...floorDevices];
    const stagePct = (d) => d.backend_kind === "electric_setpoint" ? (d.heating_on ? 100 : 0)
      : d.actual_power === "high" ? 100
      : d.actual_power === "medium" ? (Number(d.power_medium) || STAGE_PCT.medium)
      : d.actual_power === "low" ? (Number(d.power_low) || STAGE_PCT.low) : 0;
    const stageOn = electricDevices.filter((d) => d.backend_kind === "electric_setpoint" ? d.heating_on : (d.actual_power && d.actual_power !== "off"));
    const stageAvgPct = electricDevices.length ? electricDevices.reduce((s, d) => s + stagePct(d), 0) / electricDevices.length : null;
    // Met ingesteld vermogen is het in watt bekend; anders blijft het percentage.
    const wattsNow = electricDevices.length && electricDevices.every((d) => Number(d.power_high_watts) > 0)
      ? electricDevices.reduce((s, d) => s + heaterWatts(d), 0) : null;

    const kinds = houseHeatKinds(this._house, rooms);
    // De ketel vraagt warmte als hij de radiatoren stookt, ook zonder kraan of CV-thermostaat in VCC.
    const cvAsks = boiler.heating === true || boiler.demand > 0;
    const cvValue = boiler.demand > 0 ? fmt(boiler.demand, 0, "%")
      : boiler.heating != null ? (boiler.heating ? t("Aan") : t("Uit")) : boiler.demand != null ? fmt(0, 0, "%") : "–";
    const segments = [
      kinds.cv && this._houseSegment(ICONS_SM.ketel, t("CV"),
        cvValue,
        !boiler.present ? t("geen ketel/regelaar gevonden")
          : cvAsks ? t("vraagt warmte") : boiler.on ? t("maakt tapwater") : t("geen vraag"), "", "cv"),
      kinds.electric && this._houseSegment(ICONS_SM.eurom, t("Elektrische verwarming"),
        electricDevices.length ? `${stageOn.length}/${electricDevices.length}` : "–",
        !electricDevices.length ? t("geen elektrische kachels")
          : wattsNow == null ? T`${fmt(stageAvgPct, 0, "%")} gemiddeld vermogen` : T`${fmt(wattsNow, 0, " W")} nu`, "", electricDevices.length ? "elektrisch" : ""),
      this._houseSegment(ICONS_SM.outdoor, t("Buiten"),
        `${this._outdoorShort()}${wind ? `<span class="hb-wind" aria-label="${t("Wind")}">${ICONS_SM.wind}${wind.text}</span>` : ""}`,
        [outdoorSource ? esc(outdoorSource) : t("geen bron"), wind?.effective && T`VCC rekent met ${wind.effective} door de wind`].filter(Boolean).join("<br>"),
        "", "buiten"),
      this._houseSegment(ICONS_SM.target, t("Kamers op doel"),
        `${onTarget.length}/${normal.length}`, t("binnen 0,3°"), "", normal.length ? "doel" : ""),
      this._houseSegment(ICONS_SM.flame, t("Verwarmt nu"),
        heatingNow.length || t("Geen"), heatingNow.length ? esc(heatingNow.map((r) => r.name).join(", ")) : t("nergens"),
        heatingNow.length ? "hot" : "", "verwarmt"),
    ].filter(Boolean).join("");
    const heating = boiler.heating === true || normal.some((r) => this._roomCvOn(r));
    // Op verzoek van de eigenaar (2026-12-16, derde ronde) is het tekstbadge (Rustig/
    // Verwarmt) weg -- het ronde vlam-icoon zegt dat al. Erbij: een los elektrisch-icoon
    // dat verschijnt zodra minstens één Eurom aan staat, naast het vlam-icoon (niet erin
    // samengevoegd, want CV en Euroms zijn twee aparte systemen die allebei aan kunnen staan).
    return `<div class="card house-bar">
      <div class="hb-head">
        <span class="hb-head-icon">${ICONS_SM.house}</span>
        <h2>${t("Woning")}</h2>
        ${this._versionBadge()}
        <span class="hb-status-group">
          ${stageOn.length ? `<span class="hb-status-dot hb-status-dot-elec" title="${t("Elektrische verwarming staat aan")}">${ICONS_SM.elecHeat}</span>` : ""}
          ${kinds.cv ? `<span class="hb-status-dot${heating ? " hot" : ""}" title="${heating ? t("Verwarmt") : t("Rustig")}">${ICONS_SM.flame}</span>` : ""}
        </span>
      </div>
      <div class="hb-segs">${segments}</div>
    </div>`;
  },

  // Basisoverzicht van het hele huis (2026-12-22): alleen wat nergens anders al staat.
  // Buiten, CV-vraag, Euroms totaal, kamers op doel en verwarmt nu staan in de header;
  // de ruimtes per stuk in het linkermenu; ketel/gas/tapwater in het netwerk.
  // V34 (bouwplan, besloten 23-12): de kachels van het huis in één plek. Alle getallen komen uit
  // vcc-electric.js (pure, getest): kachels aan, vermogen nu, totaal kachelvermogen, de huisgrens
  // en met P1 de ruimte die er nog over is. Een kachel zonder Vermogen op Hoog telt als onbekend:
  // er wordt niets geschat, en de kaart noemt welke kachel het is.
  _electricSummary() {
    // V9 (besloten 27-12): de vloerthermostaten tellen mee in het huistotaal, net als in de grenscontrole.
    // Een vloerthermostaat is aan (de stand high, 100 % van zijn Vermogen op Hoog) of uit.
    const heaters = (this._rooms || []).flatMap((r) => (r.devices || [])
      .filter((d) => d.backend_kind === "stage" || d.backend_kind === "electric_setpoint")
      .map((d) => d.backend_kind === "electric_setpoint"
        ? { name: d.name, stage: d.heating_on ? "high" : "off", power_high_watts: d.power_high_watts }
        : {
          name: d.name, stage: d.actual_power, power_low: d.power_low,
          power_medium: d.power_medium, power_high_watts: d.power_high_watts,
        }));
    const p1 = this._house?.energy_snapshot?.p1_power;
    return electricSummary(heaters, {
      max_power_watts: this._house?.max_power_watts == null ? null : houseLimit(this._house),
      p1_power: p1,
    });
  },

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
      ${s.freeWatts == null ? "" : `<div class="detail-row"><span>${t("Nu vrij voor kachels")}</span><b>${W(this._powerNow().b.free)}</b></div>`}`;
    const warn = s.unknown.map((name) => `<p class="warnbox">⚠ ${T`Vermogen van ${esc(name)} ontbreekt: vul het in via Apparaat wijzigen`}</p>`).join("");
    return rows + warn;
  },

  // De inhoud van de kaart "Elektrische verwarming" in het Euroms-schema, naast de elektra-aansluiting
  // (zie de rij hierboven). Een compact kader met een paar getallen; de volledige lijst blijft in het detail.
  _electricContent(color) {
    const s = this._electricSummary();
    const W = (v) => (v == null ? "–" : `${esc(Math.round(v))} W`);
    const rows = [
      [t("Kachels aan"), T`${s.onCount} van ${s.total}`],
      [t("Vermogen nu"), `${W(s.nowWatts)}${s.nowWatts != null && !s.nowComplete ? ` <tspan font-weight="400" fill="var(--secondary-text-color)">${esc(t("(onvolledig)"))}</tspan>` : ""}`],
      [t("Huisgrens"), s.maxWatts ? W(s.maxWatts) : t("geen grens")],
    ];
    if (s.unknown?.length) rows.push([t("Vermogen onbekend"), `${esc(s.unknown.length)}`]);
    const rowsSvg = rows.map(([label, value], i) => `
        <text x="6" y="${31 + i * 13}" fill="var(--secondary-text-color)" font-size="10">${esc(label)}</text>
        <text x="180" y="${31 + i * 13}" text-anchor="end" fill="var(--primary-text-color)" font-size="10" font-weight="600">${value}</text>`).join("");
    return `<rect x="0" y="0" width="190" height="78" rx="10" fill="var(--card-background-color, #fff)" stroke="${color}" stroke-width="2"/>
        <text x="6" y="15" fill="${color}" font-size="9" font-weight="700" letter-spacing="0.03em">${esc(t("ELEKTRISCHE VERWARMING"))}</text>${rowsSvg}`;
  },

  // In gewone woorden wat de stroombegrenzing nu doet (eigenaar 28-12: alles op de kaart moet nuttig
  // en te snappen zijn).
  _powerSentence() {
    const heaters = (this._rooms || []).flatMap((r) => (r.devices || []).filter(isElectric));
    if (!heaters.length) return "";
    const held = (by, off) => heaters.filter((d) => d.power_limit && (d.power_limit.by === "house") === by && (off === undefined || (d.power_limit.stage === "off") === off)).length;
    const house = held(true);
    const houseOff = held(true, true);
    const houseLower = held(true, false);
    const roomOff = held(false, true);
    const roomLower = held(false, false);
    const kept = heaters.filter((d) => d.limit_off).length; // thermostaten: alleen aan of uit
    const p1 = this._house?.energy_snapshot?.p1_power;
    const max = houseLimit(this._house);
    const lines = [];
    // Dezelfde toestand als de balk, zodat de kaart en de balk elkaar niet tegenspreken.
    const [state, label] = this._powerState(this._powerNow().b, (Number(this._house?.max_power_watts) || 0) - max);
    if (state.startsWith("over") || state.startsWith("full blind")) lines.push(label);
    const roomy = max > 0 && p1 != null && this._powerNow().b.free > 3000;
    if (house === 1 && roomy) lines.push(t("1 kachel wacht op zijn beurt en schakelt zo bij."));
    else if (house && roomy) lines.push(T`${house} kachels wachten op hun beurt en schakelen zo bij.`);
    else {
      if (houseOff === 1) lines.push(t("Huis vol: 1 kachel wacht op stroom."));
      else if (houseOff) lines.push(T`Huis vol: ${houseOff} kachels wachten op stroom.`);
      if (houseLower === 1) lines.push(t("Huis vol: 1 kachel krijgt nu minder dan hij wil."));
      else if (houseLower) lines.push(T`Huis vol: ${houseLower} kachels krijgen nu minder dan ze willen.`);
    }
    if (roomOff === 1) lines.push(t("1 kachel wacht omdat zijn ruimte vol zit."));
    else if (roomOff) lines.push(T`${roomOff} kachels wachten omdat hun ruimte vol zit.`);
    if (roomLower === 1) lines.push(t("1 kachel krijgt minder dan hij wil omdat zijn ruimte vol zit."));
    else if (roomLower) lines.push(T`${roomLower} kachels krijgen minder dan ze willen omdat hun ruimte vol zit.`);
    if (kept === 1) lines.push(t("1 apparaat staat uit door de vermogensgrens."));
    else if (kept) lines.push(T`${kept} apparaten staan uit door de vermogensgrens.`);
    if (!lines.length && max > 0) lines.push(t("Genoeg stroom: geen kachel wordt tegengehouden."));
    return lines.map((line) => `<p class="power-sentence">${esc(line)}</p>`).join("");
  },

  // Dezelfde balk als bij Elektrische verwarming.
  _cardPowerBar(fuse) {
    const { b } = this._powerNow();
    return b.max === null ? "" : this._powerBar(b, fuse);
  },

  // De belasting per fase. Een volle balk is een derde van het huismaximum.
  _phaseRows() {
    const phases = this._house?.energy_snapshot?.p1_phases;
    if (!phases) return "";
    const max = Number(this._house?.max_power_watts) || 0;
    const full = max > 0 ? max / 3 : Math.max(1, ...phases.map((v) => Number(v) || 0));
    const hidden = this._house?.hidden_phases || [];
    if (hidden.length >= 3) return "";
    return `<div class="phase-rows" title="${esc(max > 0 ? t("Een volle balk is een derde van het huismaximum.") : t("Balken ten opzichte van de zwaarste fase."))}">${phases.map((v, i) => {
      if (hidden.includes(i + 1)) return "";
      const pct = Math.max(0, Math.min(100, ((Number(v) || 0) / full) * 100));
      return `<div class="phase-row${max > 0 && v > full ? " over" : ""}"><span>L${i + 1}</span><span class="detail-progress elec"><span style="width:${pct.toFixed(1)}%"></span></span><b>${v == null ? "–" : `${esc(Math.round(v))} W`}</b></div>`;
    }).join("")}</div>`;
  },

  _houseBasis() {
    const rooms = this._rooms || [];
    const states = this._hass?.states || {};
    // Stroom: P1-vermogen nu tegenover het ingestelde huismaximum.
    const p1 = this._house?.energy_snapshot?.p1_power;
    const max = Number(this._house?.max_power_watts) || 0;
    const load = p1 != null && max > 0 ? Math.round((p1 / max) * 100) : null;
    const limit = houseLimit(this._house);
    const reserved = max - limit;
    const stroomRows = this._powerSentence() + this._electricRows() + (!this._house?.p1_power_sensor
      ? `<p class="sub">${t("Geen P1-meter gekoppeld - koppel die bij Instellingen.")}</p>`
      : `<div class="detail-row"><span>${t("Hele huis (P1)")}</span><b>${p1 == null ? "–" : `${esc(Math.round(p1))} W`}</b></div>
         ${this._phaseRows()}
         <div class="detail-row"><span>${t("Huismaximum")}</span><b>${max > 0 ? `${esc(max)} W` : t("geen grens")}</b></div>
         ${reserved > 0 ? `<div class="detail-row"><span>${t("Reserve")}</span><b>${esc(Math.round(reserved))} W</b></div>` : ""}
         ${load == null ? "" : `<div class="detail-row"><span>${t("Belasting")}</span><b>${esc(load)}%</b></div>
         ${this._cardPowerBar(max)}`}`);
    // Gas (2026-12-22, op verzoek van de eigenaar): alleen de basis - debiet nu, verbruik
    // vandaag (meterstand nu min die van middernacht), en waarvoor nu (CV of tapwater) als de
    // opsplitsing te berekenen is. De rest staat in het netwerk en de tab CV.
    const snap = this._house?.energy_snapshot || {};
    const gasSt = this._house?.gas_sensor ? states[this._house.gas_sensor] : null;
    const gasNow = Number(gasSt?.state);
    const base = this._gasDayBase;
    const gasToday = base && base.id === this._house?.gas_sensor && base.value != null && Number.isFinite(gasNow) && gasNow >= base.value
      ? gasNow - base.value : null;
    const m3h = (v) => (v == null || Number.isNaN(Number(v)) ? "–" : `${esc(dec(v, 2))} m³/h`);
    const split = snap.gas_split;
    const gasRows = !this._house?.gas_sensor
      ? `<p class="sub">${t("Geen gasmeter gekoppeld - koppel die bij Instellingen.")}</p>`
      : `<div class="detail-row"><span>${t("Nu")}</span><b>${m3h(snap.gas_rate)}</b></div>
         <div class="detail-row"><span>${t("Vandaag")}</span><b>${gasToday == null ? "–" : `${esc(dec(gasToday, 2))} m³`}</b></div>
         ${split ? `<div class="detail-row"><span>${t("Voor CV / tapwater")}</span><b>${m3h(split.gas_for_heating)} / ${m3h(split.gas_for_hot_water)}</b></div>` : ""}`;
    // Aandacht: ruimtes zonder temperatuur en apparaten die Home Assistant niet bereikt.
    // Tekst -> soort: "fault" (rood: een apparaat dat niet bereikbaar is) of "limit" (oranje: een
    // ontbrekende meting of een grens). Kleurregel, ontwerpregel 11.
    // Elke melding heeft een vaste sleutel (voor dempen, zie vcc-mute.js): de storing zelf, niet de tekst.
    const items = [];
    const add = (key, text, kind, entryId, room) => {
      if (!items.some((i) => i.key === key)) items.push({ key, text, kind, entryId, room });
    };
    // Alles komt uit de gezondheidscheck (een bron): onbereikbaar en onbekende temperatuur per apparaat en
    // ruimte, de rest per soort. De sleutels blijven die van het dempen (vcc-mute.js).
    for (const f of this._health?.findings || []) {
      if (f.code === "room_temperature_unknown") add(`temp:${f.key}`, T`${esc(f.name)}: temperatuur onbekend`, "limit", undefined, f.key);
      if (f.code !== "device_unavailable") continue;
      const r = rooms.find((x) => (x.devices || []).some((d) => d.entry_id === f.key));
      const d = r?.devices.find((x) => x.entry_id === f.key);
      add(`unreach:${d?.source || f.key}`, T`${esc(f.name)} onbereikbaar`, "fault", f.key, r?.key);
    }
    for (const i of this._healthAttention()) if (!items.some((x) => x.key === i.key)) items.push(i);
    const healthKnown = !!this._health && !this._health.error;
    // Dempen (eigenaar, 2026-12-24): een gedempte melding verdwijnt tot de storing voorbij is.
    // Een demping waarvan de melding weg is, vervalt (pruneMuted), zodat een nieuwe storing weer komt.
    let muted = loadMuted();
    if (this._rooms) {
      // Zolang de check nog niet geladen is, weten we niet of zijn meldingen weg zijn: die dempingen blijven.
      const current = new Set(items.map((i) => i.key));
      if (!healthKnown) for (const key of Object.keys(muted)) if (key.startsWith("health:")) current.add(key);
      const pruned = pruneMuted(muted, current);
      if (Object.keys(pruned).length !== Object.keys(muted).length) saveMuted(pruned);
      muted = pruned;
    }
    const { shown, hidden } = splitMuted(items, muted);
    // Alleen een beheerder dempt ook de melding in Notificaties (dat is een wijziging in Home Assistant).
    const admin = !!this._hass?.user?.is_admin;
    const row = (i, isHidden) => `<div class="detail-row attn-row state-${i.kind}"><span>${i.text}</span><span class="attention-actions">${isHidden ? "" : i.healthStep !== undefined ? `<button type="button" class="chip" data-health="open" data-n="${i.healthStep}">${t("Bekijk")}</button>` : i.room ? `<button type="button" class="chip" data-room="${esc(i.room)}">${t("Bekijk")}</button>` : ""}${isHidden
      ? `<button type="button" class="chip" data-unmute="${esc(i.key)}">${t("Herstel")}</button>`
      : `<button type="button" class="chip" data-mute="${esc(i.key)}"${i.entryId && admin ? ` data-mute-entry="${esc(i.entryId)}"` : ""}>${t("Demp")}</button>`}</span></div>`;
    const hiddenLine = hidden.length
      ? `<p class="sub">${T`${hidden.length} gedempt`} · <button type="button" class="chip" data-show-muted>${this._showMuted ? t("Verberg") : t("Toon")}</button></p>`
      : "";
    const muteNote = this._muteNote ? `<p class="sub">${esc(this._muteNote)}</p>` : "";
    const attention = !this._rooms
      ? `<p class="sub">${t("Laden…")}</p>`
      : items.length === 0
        ? `<p class="sub">${this._health?.error ? t("De gezondheidscheck lukt nu niet.") : healthKnown ? t("Alles in orde.") : t("Laden…")}</p>`
        // Rood eerst, dan oranje: het dringendste bovenaan.
        : [...[...shown].sort((a, b) => (a.kind === "fault" ? 0 : 1) - (b.kind === "fault" ? 0 : 1)).map((i) => row(i, false)), ...(this._showMuted ? hidden.map((i) => row(i, true)) : []), hiddenLine, muteNote].join("");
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
    ].filter(Boolean);
    // Aandacht over de volle breedte, boven de kolommen: in een smalle derde kolom brak elke melding in
    // drie regels en stonden de knoppen onder elkaar.
    const open = this._rooms && shown.length ? ` (${shown.length})` : "";
    return `<div class="card room-detailkaart">
        <div class="detail-section attn-strip">
          <div class="detail-heading"><span class="detail-icon">${ICONS_SM.target}</span><h4>${t("Aandacht")}${open}</h4></div>
          ${attention}
        </div>
        <div class="detail-cols">${cols.join("")}
        </div>
      </div>`;
  },

};
