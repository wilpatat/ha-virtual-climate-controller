// Stap 6 (opsplitsing van vcc-panel-dev.js): de methoden van het onderwerp 'house'.
// Geen logica-wijziging: ze worden in vcc-panel-dev.js op VccPanelDev.prototype gezet.
import { DOMAIN, SAT_BLOCK, dec, houseLimit, ICONS_SM, LOC, MANUAL_POWER_LABEL, T, esc, fmt, num, powerLimitText, t, isElectric, heaterWatts, isoLocal } from "./common.js";
import { houseHeatKinds, boilerModulation } from "../vcc-house-charts.js";
import { powerBalance, heaterTrack, setupGaps, barShade } from "../vcc-power-balance.js";

// Bovenwaarde van aardgas, om gas en stroom in een balk te kunnen zetten.
const DEFAULT_KWH_PER_M3 = 9.8;
const ENERGY_COLOR = { gas: "var(--vcc-gas)", tap: "var(--vcc-tap)", power: "var(--vcc-power)" };
const kwhText = (v) => fmt(v, v < 10 ? 2 : 1, " kWh");
const STRIPES = "repeating-linear-gradient(45deg, var(--vcc-target) 0 2px, color-mix(in srgb, var(--vcc-target) 18%, transparent) 2px 5px)";

// Van donker naar licht; opengeklapt zijn het er meer dan de zes vaste tinten.
const energyShade = (i, n) => `color-mix(in srgb, var(--vcc-target) ${n > 6 ? Math.round(100 - (75 * i) / (n - 1)) : [100, 80, 63, 48, 35, 25][i]}%, var(--card-background-color))`;
// Een samengevoegde regel is een knop: openklappen toont alles, en dan vervalt die regel.
const moreButton = (what, body) => `<button type="button" data-energy-more="${what}" aria-expanded="false" title="${esc(t("Alles tonen"))}" style="display:block;width:100%;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer">${body}</button>`;
const lessButton = (what) => `<button type="button" class="chip" data-energy-more="${what}" aria-expanded="true">${esc(t("Minder tonen"))} ▴</button>`;

// Dik: het totaal van een ruimte, vol wat geteld is en gestreept wat er nog bij lijkt te komen.
function energyBar(total, rest, max, now, later) {
  const part = (fill, value, tip) => value > 0 ? `<div title="${esc(tip)}" style="width:${((value / max) * 100).toFixed(2)}%;flex:none;height:100%;background:${fill}"></div>` : "";
  return `<div style="display:flex;height:8px;border-radius:4px;overflow:hidden;background:color-mix(in srgb, var(--primary-text-color) 10%, transparent)">${part("var(--vcc-target)", total, now)}${part(STRIPES, rest, later)}</div>`;
}

// Dun eronder: het aandeel gas en stroom (volle breedte = 100%). Alleen zinvol in een huis met beide.
function energyShare(gasKwh, powerKwh) {
  const sum = gasKwh + powerKwh;
  if (!sum) return "";
  const gas = (gasKwh / sum) * 100;
  const pct = (v) => (v > 0 && v < 1 ? "<1" : v > 99 && v < 100 ? ">99" : Math.round(v));
  const part = (color, v) => v > 0 ? `<div style="flex:${v.toFixed(2)} 1 0;min-width:3px;background:${color}"></div>` : "";
  return `<div title="${esc(`${t("Gas")} ${pct(gas)}% · ${t("Stroom")} ${pct(100 - gas)}%`)}" style="display:flex;height:3px;margin-top:1px;border-radius:2px;overflow:hidden;opacity:.6">${part(ENERGY_COLOR.gas, gas)}${part(ENERGY_COLOR.power, 100 - gas)}</div>`;
}

// Legenda met dezelfde vormen als in de balken: dik = totaal, dun = gas en stroom.
function energyLegend(forecast, share) {
  if (!forecast && !share) return "";
  const key = (height, fill, label) => `<span style="display:inline-flex;align-items:center;gap:6px;white-space:nowrap"><span style="width:18px;flex:none;height:${height}px;border-radius:${height / 2}px;background:${fill}"></span>${esc(label)}</span>`;
  return `<div class="sub" style="display:flex;flex-wrap:wrap;gap:4px 16px;margin:0 0 4px">${key(8, "var(--vcc-target)", t("Totaal"))}${forecast ? key(8, STRIPES, t("Verwacht tot middernacht")) : ""}${share ? key(3, ENERGY_COLOR.gas, t("Gas")) + key(3, ENERGY_COLOR.power, t("Stroom")) : ""}</div>`;
}
const POWER_OTHER = "#26a69a";
const POWER_HELD = "repeating-linear-gradient(45deg, #26a69a 0 2px, transparent 2px 5px)";
const POWER_FREE = "repeating-linear-gradient(45deg, color-mix(in srgb, var(--success-color, #43a047) 55%, transparent) 0 2px, color-mix(in srgb, var(--success-color, #43a047) 12%, transparent) 2px 6px)";

export const houseMethods = {

  // Tab CV (2026-12-22, op verzoek van de eigenaar): Ketel en SAT samen, want het is één
  // CV-systeem - eerst de ketel (OpenTherm Gateway), dan de regeling die hem aanstuurt (SAT).
  // Het gas voor verwarmen van vandaag, verdeeld over de ruimtes, en welke het meest gebruikte.
  _gasToday() {
    const rooms = (this._rooms || []).map((r) => ({ name: r.name ?? r.key, devices: (r.devices || []).filter((d) => d.gas_today_m3 != null) }))
      .filter((r) => r.devices.length).map((r) => ({ name: r.name, m3: r.devices.reduce((s, d) => s + Number(d.gas_today_m3), 0) }));
    if (!rooms.length) return "";
    const top = [...rooms].sort((a, b) => b.m3 - a.m3)[0];
    return `<div class="detail-row"><span>${t("Gas voor verwarmen vandaag (geschat)")}</span><b>${fmt(rooms.reduce((s, r) => s + r.m3, 0), 2, " m³")}</b></div>
      ${rooms.length > 1 && top.m3 >= 0.01 ? `<div class="detail-row"><span>${t("Meeste gas vandaag")}</span><b>${esc(top.name)} · ${fmt(top.m3, 2, " m³")}</b></div>` : ""}`;
  },

  // Tab Energie: waar de energie heen ging, in de gekozen periode. Gas voor verwarmen in m³, stroom van
  // de elektrische kachels in kWh; samen in kWh. Alles geschat, behalve de gasmeter. "Vandaag" rekent met
  // de waarden van nu en toont ook wat er tot middernacht naar verwachting bij komt; een eerdere periode
  // komt uit de geschiedenis van HA (panel/energy_period).
  _energyToday() {
    const house = this._house || {};
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    const hoursGone = (Date.now() - midnight.getTime()) / 3600000;
    const hoursLeft = Math.max(0, 24 - hoursGone);
    // Dezelfde meterstand-sinds-middernacht als op de gaskaart, als de meter een stand geeft.
    const base = this._gasDayBase;
    const now = Number(this._hass?.states?.[house.gas_sensor]?.state);
    const meter = base && base.id === house.gas_sensor && base.value != null && Number.isFinite(now) && now >= base.value
      ? now - base.value : null;
    const rooms = (this._rooms || []).map((r) => {
      const devices = r.devices || [];
      const electric = devices.filter(isElectric);
      // De warmtevraag van straks tegenover die van nu (weer en wat VCC leerde), begrensd.
      const demand = Number(r.demand_percent), expected = Number(r.expected_demand_percent);
      const factor = demand > 10 && r.expected_demand_percent != null ? Math.min(1.5, Math.max(0.5, expected / demand)) : 1;
      return {
        key: r.key, name: r.name ?? r.key, factor,
        m3: devices.reduce((s, d) => s + (Number(d.gas_today_m3) || 0), 0),
        kwh: electric.reduce((s, d) => s + (Number(d.energy_wh_today) || 0), 0) / 1000,
        // kWh per uur van wat tot nu toe is geteld; pas na een half uur tellen.
        rate: electric.reduce((s, d) => s + (Number(d.energy_hours) >= 0.5 ? Number(d.energy_wh_today || 0) / Number(d.energy_hours) : 0), 0) / 1000,
        counted: electric.some((d) => Number(d.energy_hours) >= 0.5),
      };
    });
    const shared = rooms.reduce((s, r) => s + r.m3, 0);
    const liters = Number(house.energy_snapshot?.hot_water_today?.liters) || 0;
    const tapEstimate = house.gas_sensor ? liters * (Number(house.gas_per_liter_hot_water) || 0) : 0;
    const tap = meter == null ? tapEstimate : Math.min(tapEstimate, meter);
    const heating = Math.max(shared, meter == null ? 0 : meter - tap);
    const gasRate = hoursGone >= 0.5 ? heating / hoursGone : null; // m³ per uur, gemiddeld vandaag
    for (const r of rooms) {
      r.gas = r.m3 * this._kwhPerM3();
      r.total = r.gas + r.kwh;
      r.gasRest = gasRate == null || !shared ? 0 : gasRate * (r.m3 / shared) * hoursLeft * r.factor * this._kwhPerM3();
      r.powerRest = r.rate * hoursLeft * r.factor;
    }
    const sum = (key) => rooms.reduce((s, r) => s + r[key], 0);
    const power = sum("kwh");
    const loose = Math.max(0, heating - shared);
    const forecast = gasRate != null || rooms.some((r) => r.counted);
    const soFar = heating * this._kwhPerM3() + power;
    const expected = !forecast ? null : soFar + sum("gasRest") + sum("powerRest");
    return { rooms, tap, heating, loose, power, soFar, expected };
  },

  // Energie in 1 m³ gas: de huisinstelling, anders de standaard.
  _kwhPerM3() {
    return Number(this._house?.gas_kwh_per_m3) || DEFAULT_KWH_PER_M3;
  },

  // Hetzelfde beeld uit de geschiedenis van een eerdere periode.
  _energyPast(data) {
    const rooms = (data.rooms || []).map((r) => ({ key: r.key, name: r.name ?? t("Zonder ruimte"), m3: r.m3, kwh: r.kwh,
      gas: r.m3 * this._kwhPerM3(), total: r.m3 * this._kwhPerM3() + r.kwh, gasRest: 0, powerRest: 0 }));
    const shared = rooms.reduce((s, r) => s + r.m3, 0);
    const heating = data.heating_m3;
    return { rooms, tap: data.tap_m3 || 0, heating, loose: Math.max(0, heating - shared), power: data.power_kwh,
      soFar: data.total_kwh, expected: null, previous: data.previous_total_kwh, previousRooms: data.previous_rooms };
  },

  // Zelfde keuzeknoppen als bij de grafieken: uren, dagen of een eigen periode.
  _energyRangeBar() {
    const range = this._energyRange || "today";
    const chip = (key, label) => `<button type="button" class="chip" data-energy-range="${key}" aria-pressed="${range === key}">${label}</button>`;
    const at = (ms) => isoLocal(ms);
    const custom = range === "custom" ? `<div class="custom-range-form">
        <label>${t("Van")} <input type="datetime-local" data-energy-from value="${at(this._energyCustom?.[0] ?? Date.now() - 7 * 86400000)}"></label>
        <label>${t("Tot")} <input type="datetime-local" data-energy-to value="${at(this._energyCustom?.[1] ?? Date.now())}"></label>
        <button type="button" class="chip" data-energy-apply>${t("Toepassen")}</button>
      </div>` : "";
    return `<div class="seg range-presets">${chip("today", t("Vandaag"))}${[6, 12, 24].map((h) => chip(String(h), T`${h} uur`)).join("")}${[7, 30].map((d) => chip(String(d * 24), T`${d} dagen`)).join("")}${chip("custom", t("Eigen periode…"))}</div>${custom}`;
  },

  _setEnergyRange(range) {
    this._energyRange = range;
    this._energyData = null;
    if (range !== "today" && range !== "custom") this._loadEnergyPeriod(Date.now() - Number(range) * 3600000, Date.now());
    this._render();
  },

  // Gisteren tot dit tijdstip, om vandaag mee te vergelijken; hooguit eens per tien minuten.
  async _ensureEnergyYesterday() {
    if (this._energyYesterday && Date.now() - this._energyYesterday.at < 600000) return;
    this._energyYesterday = { ...this._energyYesterday, at: Date.now() };
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    const before = new Date(midnight); before.setDate(before.getDate() - 1);
    try {
      const data = await this._hass.callWS({ type: `${DOMAIN}/panel/energy_period`, start: midnight.toISOString(), end: new Date().toISOString(), compare_start: before.toISOString() });
      this._energyYesterday = { at: Date.now(), kwh: data.previous_total_kwh, rooms: data.previous_rooms };
      this._render();
    } catch (_err) { /* geen geschiedenis: dan is er niets te vergelijken */ }
  },

  async _loadEnergyPeriod(from, to) {
    const asked = `${this._energyRange}|${from}|${to}`;
    this._energyData = { asked, loading: true };
    this._render();
    try {
      const data = await this._hass.callWS({ type: `${DOMAIN}/panel/energy_period`, start: new Date(from).toISOString(), end: new Date(to).toISOString() });
      if (this._energyData?.asked === asked) this._energyData = { asked, data };
    } catch (_err) {
      if (this._energyData?.asked === asked) this._energyData = { asked, failed: true };
    }
    this._render();
  },

  // Een ringdiagram met legenda; `parts` = [{ label, color, value, text }].
  _donut(title, parts, centre, under) {
    const total = parts.reduce((s, p) => s + p.value, 0);
    let at = 0;
    const gap = parts.length > 1 ? 0.8 : 0;
    const arcs = parts.map((p) => {
      const share = (p.value / total) * 100;
      const arc = `<circle cx="21" cy="21" r="15.915" fill="none" style="stroke:${p.color}" stroke-width="6" stroke-dasharray="${Math.max(0.3, share - gap).toFixed(2)} ${(100 - Math.max(0.3, share - gap)).toFixed(2)}" stroke-dashoffset="${(25 - at).toFixed(2)}"><title>${esc(`${p.label}: ${p.text}`)}</title></circle>`;
      at += share;
      return arc;
    }).join("");
    const legend = parts.map((p) => {
      const item = `<div style="display:flex;align-items:center;gap:6px;padding:2px 0">
        <span style="width:10px;height:10px;border-radius:2px;flex:none;background:${p.color}"></span>
        <span style="flex:1;min-width:0">${esc(p.label)}</span><span class="sub" style="white-space:nowrap;margin:0">${esc(p.text)} · ${Math.round((p.value / total) * 100)}%</span></div>`;
      return p.more ? moreButton(p.more, item) : item;
    }).join("");
    return `<div style="flex:1 1 280px;min-width:0">
        <h4 class="cv-sub">${esc(title)}</h4>
        <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">
          <svg viewBox="0 0 42 42" width="130" height="130" role="img" aria-label="${esc(title)}" style="flex:none">
            ${arcs}
            <text x="21" y="${under ? 20 : 22.5}" text-anchor="middle" style="fill:var(--primary-text-color);font-size:4.6px;font-weight:700">${esc(centre)}</text>
            ${under ? `<text x="21" y="26" text-anchor="middle" style="fill:var(--secondary-text-color);font-size:3.4px">${esc(under)}</text>` : ""}
          </svg>
          <div style="flex:1 1 150px;min-width:0">${legend}</div>
        </div>
      </div>`;
  },

  _houseEnergyPanel() {
    const bar = this._energyRangeBar();
    const today = (this._energyRange || "today") === "today";
    if (!today) {
      const got = this._energyData;
      if (!got?.data) {
        const note = got?.failed ? t("De geschiedenis kon niet worden gelezen.") : got?.loading ? t("Laden…") : t("Kies van en tot, en daarna Toepassen.");
        return `${bar}<p class="sub">${note}</p>`;
      }
    }
    const e = today ? this._energyToday() : this._energyPast(this._energyData.data);
    const kwh = kwhText;
    const kinds = houseHeatKinds(this._house, this._rooms);
    const both = kinds.cv && kinds.electric;
    const meterNote = kinds.cv && !this._house?.gas_sensor ? `<p class="sub">${t("Koppel een gasmeter bij Huis > Instellingen om het gas per ruimte te zien.")}</p>` : "";
    const p1 = this._house?.energy_snapshot?.p1_power;
    const restNow = !today || p1 == null || !kinds.electric ? null : Math.max(0, p1 - this._powerHeaters().reduce((s, h) => s + h.nowWatts, 0));
    const other = [
      e.tap >= 0.005 ? T`Tapwater: ${fmt(e.tap, 2, " m³")} gas.` : "",
      restNow == null ? "" : T`Rest van het huis nu: ${fmt(restNow, 0, " W")}.`,
    ].filter(Boolean).join(" ");
    const otherLine = other ? `<p class="sub">${esc(other)}</p>` : "";
    const history = today ? "" : ` ${t("Er is geschiedenis vanaf het moment dat deze sensoren zijn gemaakt.")}`;
    if (e.soFar < 0.005) return `${bar}${meterNote}<p class="sub">${today ? t("Vandaag nog niets geteld.") : t("Niets geteld in deze periode.")}${history}</p>${otherLine}`;

    const expectedText = e.expected == null ? "" : `≈ ${kwh(e.expected)}`;
    if (today) this._ensureEnergyYesterday();
    const previous = today ? this._energyYesterday?.kwh : e.previous;
    const change = previous > 0 ? Math.round(((e.soFar - previous) / previous) * 100) : null;
    const heatingParts = [
      { label: t("Gas"), color: ENERGY_COLOR.gas, value: e.heating * this._kwhPerM3(), text: fmt(e.heating, 2, " m³") },
      { label: t("Stroom"), color: ENERGY_COLOR.power, value: e.power, text: kwh(e.power) },
    ].filter((p) => p.value > 0.005);
    // Een kleur, van donker naar licht met de grootte; na vijf ruimtes samengevoegd.
    const byRoom = e.rooms.filter((r) => r.total >= 0.005).sort((a, b) => b.total - a.total);
    const openRooms = this._energyOpen?.has("rooms");
    const shown = byRoom.length > 6 && !openRooms ? 5 : byRoom.length;
    const roomParts = byRoom.slice(0, shown).map((r, i) => ({ label: r.name, color: energyShade(i, shown), value: r.total, text: kwh(r.total) }));
    const tail = byRoom.slice(shown).reduce((s, r) => s + r.total, 0);
    if (tail) roomParts.push({ more: "rooms", label: T`Nog ${byRoom.length - shown} ruimtes ▾`, color: "color-mix(in srgb, var(--primary-text-color) 25%, var(--card-background-color))", value: tail, text: kwh(tail) });

    // Per ruimte: vol wat al geteld is, gestreept wat er tot middernacht nog bij lijkt te komen.
    const list = e.rooms.filter((r) => r.total >= 0.005 || r.gasRest + r.powerRest >= 0.05);
    if (e.loose * this._kwhPerM3() >= 0.1) list.push({ name: t("Niet verdeeld"), m3: e.loose, kwh: 0, gas: e.loose * this._kwhPerM3(), total: e.loose * this._kwhPerM3(), gasRest: 0, powerRest: 0 });
    list.sort((a, b) => b.total - a.total);
    const max = Math.max(...list.map((r) => r.total + r.gasRest + r.powerRest), 0.001);
    const listTotal = list.reduce((s, r) => s + r.total, 0) || 1;
    const rows = list.map((r) => {
      const now = [r.m3 ? `${t("Gas")} ${fmt(r.m3, 2, " m³")}` : "", r.kwh ? `${t("Stroom")} ${kwh(r.kwh)}` : ""].filter(Boolean).join(" · ");
      const rest = r.gasRest + r.powerRest;
      const later = rest >= 0.05 ? `${t("Verwacht tot middernacht")} ≈ ${kwh(r.total + rest)}` : "";
      return `<div style="padding:6px 0">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><span><b>${esc(r.name)}</b></span><span class="sub" style="margin:0">${esc(now)} · ${Math.round((r.total / listTotal) * 100)}%</span></div>
          ${energyBar(r.total, rest, max, now, later)}
          ${both ? energyShare(r.gas, r.kwh) : ""}
          ${later ? `<div class="sub" style="text-align:right;margin:2px 0 0">${esc(later)}</div>` : ""}
        </div>`;
    }).join("");

    const explain = !today ? history.trim()
      : e.expected == null ? t("De verwachting volgt na een half uur tellen.")
        : t("Vol is al geteld, gestreept komt er naar verwachting nog bij, volgens het verbruik van vandaag en de warmtevraag met het weer.");
    return `${bar}${meterNote}
      <div class="detail-row"><span>${today ? t("Tot nu toe (geschat)") : t("In deze periode (geschat)")}</span><b>${kwh(e.soFar)}</b></div>
      ${e.expected == null ? "" : `<div class="detail-row"><span>${t("Verwacht tot middernacht")}</span><b>${expectedText}</b></div>`}
      ${change == null
        ? (previous === null ? `<div class="detail-row"><span>${today ? t("Gisteren tot dit tijdstip") : t("De periode ervoor")}</span><b>${t("nog geen gegevens")}</b></div>` : "")
        : `<div class="detail-row"><span>${today ? t("Gisteren tot dit tijdstip") : t("De periode ervoor")}</span><b>${kwh(previous)} · ${change > 0 ? "+" : ""}${change}%</b></div>`}
      ${byRoom.length > 1 ? `<div class="detail-row"><span>${t("Grootste verbruiker")}</span><b>${esc(byRoom[0].name)} · ${Math.round((byRoom[0].total / byRoom.reduce((s, r) => s + r.total, 0)) * 100)}%</b></div>` : ""}
      <div style="display:flex;flex-wrap:wrap;gap:12px 28px">
        ${both ? this._donut(t("Verwarming: gas en stroom"), heatingParts, kwh(e.soFar), expectedText ? `→ ${expectedText}` : "") : ""}
        ${roomParts.length ? this._donut(t("Verdeling over de ruimtes"), roomParts, String(byRoom.length), t("ruimtes")) : ""}
      </div>
      ${openRooms && byRoom.length > 6 ? lessButton("rooms") : ""}
      ${otherLine}
      <h4 class="cv-sub">${t("Per ruimte")}</h4>${energyLegend(e.expected != null, both)}${rows}
      <p class="sub">${explain} ${kinds.cv ? T`De verdeling over de ruimtes is een schatting. 1 m³ gas telt als ${fmt(this._kwhPerM3(), Number.isInteger(this._kwhPerM3() * 10) ? 1 : 2)} kWh.` : t("De verdeling over de ruimtes is een schatting.")}</p>`;
  },

  // Energie van een ruimte: hetzelfde beeld als op Huis, met de apparaten in plaats van de ruimtes.
  _roomEnergyPanel(room) {
    const devices = room.devices || [];
    const gasRoom = devices.some((d) => d.backend_kind === "cv_zone" || d.backend_kind === "setpoint");
    const powerRoom = devices.some(isElectric);
    if (!gasRoom && !powerRoom) return `<p class="sub">${t("Hier is geen verwarming die VCC telt.")}</p>`;
    this._ensureGasToday();
    const bar = this._energyRangeBar();
    const today = (this._energyRange || "today") === "today";
    const meterNote = gasRoom && !this._house?.gas_sensor ? `<p class="sub">${t("Koppel een gasmeter bij Huis > Instellingen om het gas per ruimte te zien.")}</p>` : "";
    if (!today && !this._energyData?.data) {
      const got = this._energyData;
      return `${bar}<p class="sub">${got?.failed ? t("De geschiedenis kon niet worden gelezen.") : got?.loading ? t("Laden…") : t("Kies van en tot, en daarna Toepassen.")}</p>`;
    }
    if (today) this._ensureEnergyYesterday();
    const e = today ? this._energyToday() : this._energyPast(this._energyData.data);
    const r = e.rooms.find((x) => x.key === room.key);
    const total = r?.total ?? 0;
    const rest = e.expected == null ? 0 : (r?.gasRest ?? 0) + (r?.powerRest ?? 0);
    const history = today ? "" : t("Er is geschiedenis vanaf het moment dat deze sensoren zijn gemaakt.");
    if (total < 0.005 && rest < 0.05) return `${bar}${meterNote}<p class="sub">${today ? t("Vandaag nog niets geteld.") : t("Niets geteld in deze periode.")} ${history}</p>`;
    const row = (label, value) => `<div class="detail-row"><span>${esc(label)}</span><b>${value}</b></div>`;
    const later = rest >= 0.05 ? `${t("Verwacht tot middernacht")} ≈ ${kwhText(total + rest)}` : "";
    const both = gasRoom && powerRoom;

    // Apparaten: alleen van vandaag (per apparaat is er geen gasgeschiedenis). Elk krijgt van de
    // verwachting van de ruimte zijn deel van het gas of de stroom.
    const used = !today ? [] : devices.map((d) => {
      const electric = isElectric(d);
      const raw = electric ? d.energy_wh_today : d.gas_today_m3;
      if (raw == null) return null;
      const amount = electric ? Number(raw) / 1000 : Number(raw);
      const kwh = electric ? amount : amount * this._kwhPerM3();
      return { name: d.name ?? "–", kwh, gas: electric ? 0 : kwh, power: electric ? kwh : 0, rest: 0,
        text: electric ? `${t("Stroom")} ${kwhText(amount)}` : `${t("Gas")} ${fmt(amount, 2, " m³")}` };
    }).filter((d) => d && d.kwh >= 0.005).sort((a, b) => b.kwh - a.kwh);
    const gasSum = used.reduce((s, d) => s + d.gas, 0);
    const powerSum = used.reduce((s, d) => s + d.power, 0);
    if (later) {
      for (const d of used) d.rest = (gasSum ? (r.gasRest * d.gas) / gasSum : 0) + (powerSum ? (r.powerRest * d.power) / powerSum : 0);
    }
    const openDevices = this._energyOpen?.has("devices");
    const shown = used.length > 6 && !openDevices ? 5 : used.length;
    const list = used.slice(0, shown);
    const tail = used.slice(shown);
    if (tail.length) {
      const sum = (key) => tail.reduce((s, d) => s + d[key], 0);
      list.push({ more: "devices", name: T`Nog ${tail.length} apparaten ▾`, kwh: sum("kwh"), gas: sum("gas"), power: sum("power"), rest: sum("rest"), text: kwhText(sum("kwh")) });
    }
    const usedTotal = used.reduce((s, d) => s + d.kwh, 0) || 1;
    const deviceParts = list.map((d, i) => ({ more: d.more, label: d.name, color: energyShade(i, list.length), value: d.kwh, text: kwhText(d.kwh) }));
    const heatingParts = !r ? [] : [
      { label: t("Gas"), color: ENERGY_COLOR.gas, value: r.gas, text: fmt(r.m3, 2, " m³") },
      { label: t("Stroom"), color: ENERGY_COLOR.power, value: r.kwh, text: kwhText(r.kwh) },
    ].filter((p) => p.value > 0.005);
    const rings = [
      both && heatingParts.length ? this._donut(t("Verwarming: gas en stroom"), heatingParts, kwhText(total), later ? `→ ≈ ${kwhText(total + rest)}` : "") : "",
      list.length > 1 ? this._donut(t("Verdeling over de apparaten"), deviceParts, String(used.length), t("apparaten")) : "",
    ].join("");

    // Vergelijk: deze ruimte, de gemiddelde ruimte en dezelfde tijd ervoor, op een schaal.
    const previousRooms = today ? this._energyYesterday?.rooms : e.previousRooms;
    const previous = previousRooms?.[room.key];
    const change = previous > 0 ? Math.round(((total - previous) / previous) * 100) : null;
    const counted = e.rooms.filter((x) => x.total >= 0.005);
    const average = counted.length > 1 ? counted.reduce((s, x) => s + x.total, 0) / counted.length : null;
    const compare = [
      { label: t("Deze ruimte"), value: total, more: rest, text: kwhText(total) },
      average == null ? null : { label: t("Gemiddelde ruimte"), value: average, more: 0, text: kwhText(average) },
      previousRooms == null ? null : { label: today ? t("Gisteren tot dit tijdstip") : t("De periode ervoor"), value: previous ?? 0, more: 0,
        text: previous == null ? t("nog geen gegevens") : `${kwhText(previous)}${change == null ? "" : ` · ${change > 0 ? "+" : ""}${change}%`}` },
    ].filter(Boolean);
    const scale = Math.max(...compare.map((c) => c.value + c.more), 0.001);
    const line = (name, text, body) => `<div style="padding:6px 0">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><span><b>${esc(name)}</b></span><span class="sub" style="margin:0">${esc(text)}</span></div>
          ${body}
        </div>`;
    const comparison = compare.length < 2 ? "" : `<h4 class="cv-sub">${t("Vergelijk")}</h4>${compare.map((c) => line(c.label, c.text, energyBar(c.value, c.more, scale, c.text, c.more ? later : ""))).join("")}`;

    const max = Math.max(...list.map((d) => d.kwh + d.rest), 0.001);
    const perDevice = !list.length || devices.length < 2 ? "" : `<h4 class="cv-sub">${t("Per apparaat")}</h4>${energyLegend(Boolean(later), both)}${list.map((d) => {
      const item = line(d.name, `${d.text} · ${Math.round((d.kwh / usedTotal) * 100)}%`,
        `${energyBar(d.kwh, d.rest, max, d.text, later ? `${t("Verwacht tot middernacht")} ≈ ${kwhText(d.kwh + d.rest)}` : "")}${both ? energyShare(d.gas, d.power) : ""}`);
      return d.more ? moreButton(d.more, item) : item;
    }).join("")}${openDevices && used.length > 6 ? lessButton("devices") : ""}`;

    return `${bar}${meterNote}
      ${row(today ? t("Tot nu toe (geschat)") : t("In deze periode (geschat)"), kwhText(total))}
      ${later ? row(t("Verwacht tot middernacht"), `≈ ${kwhText(total + rest)}`) : ""}
      ${e.soFar > 0 ? row(t("Aandeel van het huis"), `${Math.round((total / e.soFar) * 100)}%`) : ""}
      ${used.length > 1 ? row(t("Grootste verbruiker"), `${esc(used[0].name)} · ${Math.round((used[0].kwh / usedTotal) * 100)}%`) : ""}
      ${r?.m3 && !both ? row(t("Gas"), fmt(r.m3, 2, " m³")) : ""}
      ${rings ? `<div style="display:flex;flex-wrap:wrap;gap:12px 28px">${rings}</div>` : ""}
      ${comparison}
      ${perDevice}
      <p class="sub">${today ? (later ? t("Vol is al geteld, gestreept komt er naar verwachting nog bij, volgens het verbruik van vandaag en de warmtevraag met het weer.") : "") : `${t("Per apparaat is er alleen voor vandaag.")} ${history}`}</p>`;
  },

  _houseCvPanel() {
    const h = this._house || {};
    const b = h.boiler || {};
    return `${this._gasToday()}
      <h4 class="cv-sub">${t("Ketel")}</h4>${this._houseBoilerPanel()}
      <h4 class="cv-sub">${t("SAT-regeling")}</h4>${this._houseSatPanel()}
      ${this._houseTrend("huis-ketel")}
      ${this._moreInfoChips([[t("Aanvoer"), h.supply_temp_sensor], [t("Retour"), h.return_temp_sensor],
        [t("Modulatie"), b.modulation], [t("Vlam"), b.flame], [t("Waterdruk"), b.pressure], [t("SAT-regeling"), h.sat_climate]])}`;
  },

  // Tab Elektrische verwarming (2026-12-22, op verzoek van de eigenaar): elke Eurom (stage-
  // apparaat) met zijn stand en geschatte vermogen nu, in de terugschakelvolgorde van
  // House-prioriteit, plus de grenzen (huis en ruimte). Alleen lezen; de instellingen zelf
  // houden hun ene bewerkplek (Instellingen). Het vermogen is een schatting: Vermogen op Hoog
  // maal het percentage van de stand (power_low/power_medium), geen meting per kachel.
  // Blok "Vermogen" op de Huis-pagina (2026-12-24, samengevoegd met Elektrische verwarming op besluit
  // van de eigenaar): het Nu-overzicht en de uitleg over terugschakelen uit het oude blok, het
  // huismaximum als balk, en de kachels per verdieping en ruimte. De rekenregels staan in
  // vcc-power-balance.js (getest in tests/js). Meldingen bij grenzen die nog niet zijn ingesteld: setupGaps.
  // Uitklapbare tabel met alle ruimtes en hun apparaten, op prioriteit (de eigenaar, 2026-12-24).
  // Laagste getal = hoogste prioriteit: die kachel houdt zijn vermogen het langst, dus bij een tekort
  // schakelt eerst de kachel onderaan terug. Huisprioriteit en ruimte-maximum gaan via dezelfde
  // handlers als Instellingen (data-house-priority, data-room-max-power); de volgorde binnen de
  // ruimte via room_priority per apparaat (data-device-prio). Zonder beheerdersrecht alleen lezen.
  _priorityTable() {
    const admin = this._hass?.user?.is_admin;
    const setting = (entryId, key) => this._deviceSettings[entryId]?.specs?.find((x) => x.key === key)?.value;
    const rooms = (this._rooms || [])
      .filter((r) => (r.devices || []).some(isElectric))
      .map((r) => ({ ...r, prio: Number(r.house_priority ?? 0) }))
      .sort((a, b) => a.prio - b.prio || String(a.name).localeCompare(String(b.name)));
    if (!rooms.length) return "";
    // Ontbreekt er iets (net na een wijziging elders), dan alsnog ophalen: anders blijft een veld leeg.
    if (!this._loadingPrio && rooms.some((r) => (r.devices || []).some((d) => isElectric(d) && d.entry_id && !this._deviceSettings[d.entry_id]))) {
      this._loadingPrio = true;
      Promise.resolve(this._ensureAllSettings()).finally(() => { this._loadingPrio = false; });
    }
    // Invoer past in zijn kader (dashboard 12.7). Per ruimte één kader (ontwerpregel 9 en 11): de huisprioriteit
    // en het ruimte-maximum bovenaan, daaronder de volgorde van de kachels in die ruimte.
    const field = (attrs, value, step = "1", max = "") => admin
      ? `<input type="number" min="0" ${max ? `max="${max}"` : ""} step="${step}" value="${esc(value ?? "")}" ${attrs}>`
      : `<b>${esc(value ?? "–")}</b>`;
    const cards = rooms.map((r) => {
      const stage = (r.devices || []).filter(isElectric);
      const roomMax = setting(stage[0]?.entry_id, "room_max_power_watts") ?? "";
      const devs = stage.map((d) => `<div class="prio-dev-row">
          <span class="prio-dev-name">${esc(d.name)}</span>
          <label class="prio-field"><span class="prio-lbl">${esc(t("Volgorde in ruimte"))}</span>${field(`data-device-prio="${esc(d.entry_id)}"`, setting(d.entry_id, "room_priority") ?? 0)}</label>
        </div>`).join("");
      return `<div class="prio-room">
        <div class="prio-room-head"><b>${esc(r.name)}</b></div>
        <div class="prio-room-fields">
          <label class="prio-field"><span class="prio-lbl">${esc(t("Huisprioriteit"))}</span>${field(`data-house-priority="${esc(r.key)}"`, r.prio, "1", "9")}</label>
          <label class="prio-field"><span class="prio-lbl">${esc(t("Maximum ruimte"))}</span>${field(`data-room-max-power="${esc(r.key)}"`, roomMax, "100")}</label>
        </div>
        ${devs}
      </div>`;
    }).join("");
    // Een waarschuwing binnen het vak (een ruimte met meerdere kachels zonder ruimtemaximum) maakt de samenvatting
    // een oranje kader, ook als het vak dicht is (ontwerpregel 9).
    const warn = rooms.some((r) => {
      const stage = (r.devices || []).filter(isElectric);
      return stage.length > 1 && !Number(setting(stage[0]?.entry_id, "room_max_power_watts"));
    });
    // Niet opgeslagen wijzigingen in dit vak: de samenvatting krijgt een randje, ook als het vak dicht is (ontwerpregel 17).
    const dirty = [...(this._pending || new Map()).values()].some((p) => /^data-(house-priority|room-max-power|device-prio)$/.test(p.attr));
    return `<details class="prio-details ${warn ? "warn" : ""} ${dirty ? "unsaved" : ""}" ${this._prioOpen ? "open" : ""} style="margin-top:12px;min-width:0">
      <summary style="cursor:pointer;font-weight:600">${esc(t("Prioriteiten per ruimte en apparaat"))}</summary>
      <p class="sub">${esc(t("0 gaat voor. Bij een tekort schakelt de onderste kachel eerst terug."))}</p>
      <div class="prio-rooms">${cards}</div>
    </details>`;
  },

  // De elektrische kachels met wat ze nu trekken; voor beide vermogensbalken.
  // Vandaag samen en wie het meest gebruikte, uit de geschatte dagtelling per kachel. `by` kiest de
  // naam waarop wordt opgeteld (kachel of ruimte).
  _useToday(heaters, by) {
    const counted = heaters.filter((h) => h.todayWh != null);
    const sums = new Map();
    for (const h of counted) sums.set(h[by], (sums.get(h[by]) || 0) + h.todayWh);
    const top = [...sums].sort((a, b) => b[1] - a[1])[0];
    return { wh: counted.length ? counted.reduce((s, h) => s + h.todayWh, 0) : null,
      top: sums.size > 1 && top[1] >= 10 ? { name: top[0], wh: top[1] } : null };
  },

  _powerHeaters() {
    const setting = (entryId, key) => this._deviceSettings[entryId]?.specs?.find((x) => x.key === key)?.value;
    const states = this._hass?.states || {};
    const heaters = [];
    for (const r of this._rooms || []) {
      for (const d of (r.devices || []).filter(isElectric)) {
        // V34: het vermogen op Hoog komt uit de paneeldata per apparaat (panel_data.py).
        const high = Number(d.power_high_watts) || 0;
        const stand = d.backend_kind === "electric_setpoint" ? (d.heating_on ? "on" : "off") : d.actual_power;
        heaters.push({
          name: d.name ?? "–", room: r.name ?? r.key, roomKey: r.key, stand,
          nowWatts: heaterWatts(d), todayWh: d.energy_wh_today ?? null,
          allowanceWatts: d.allowance_watts ?? null, limit: d.power_limit ?? null, highWatts: high,
          roomMax: Number(setting(d.entry_id, "room_max_power_watts")) || 0,
          prio: Number(setting(d.entry_id, "house_priority") ?? 0),
          reachable: !!states[d.source] && states[d.source].state !== "unavailable",
        });
      }
    }
    return heaters;
  },

  // De balk van de hele aansluiting: paars de kachels (licht naar donker), blauwgroen de rest van het huis,
  // gestreept groen wat vrij is, en grijs gestreept (andersom) de reserve.
  _powerSegments(b, fuse, max) {
    const scale = Math.max(fuse, b.total || 0);
    const tip = esc(T`Gereserveerd: ${Math.round(fuse - max)} W. VCC blijft onder ${Math.round(max)} W.`);
    let at = 0;
    const parts = b.segments.map((s) => {
      const width = scale > 0 ? (s.watts / scale) * 100 : 0;
      const middle = at + width / 2;
      at += width;
      const label = s.kind === "heater" ? s.name : s.kind === "other" ? t("Rest van het huis") : s.kind === "held" ? t("Vastgehouden na een piek") : t("Vrij");
      const fill = s.kind === "heater" ? `background:${barShade(Math.round(middle), 101)};box-shadow:inset -1px 0 0 var(--card-background-color)`
        : s.kind === "free" ? `background:${POWER_FREE}`
        : s.kind === "held" ? `background:${POWER_HELD}`
          : `background:${POWER_OTHER};border-left:2px solid var(--card-background-color);box-sizing:border-box`;
      return `<div title="${esc(`${label}: ${Math.round(s.watts)} W`)}" style="width:${width.toFixed(2)}%;flex:none;height:100%;${fill}"></div>`;
    }).join("");
    const over = max > 0 && b.total > fuse
      ? `<div class="max-mark" style="left:${((fuse / scale) * 100).toFixed(1)}%" title="${esc(T`Huismaximum: ${Math.round(fuse)} W`)}"></div>` : "";
    return parts + (fuse > max ? `<div class="reserve-mark" style="left:${((max / scale) * 100).toFixed(1)}%" title="${tip}"></div>` : "") + over;
  },

  // Eén rekensom voor de balk op de huiskaart en die bij Elektrische verwarming: kachels, wat de rest van
  // het huis nu gebruikt, wat VCC na een piek nog vasthoudt, en wat vrij is.
  _powerNow() {
    const heaters = this._powerHeaters();
    // Bovenaan de hoogste prioriteit (laagste getal): die houdt zijn vermogen het langst.
    heaters.sort((a, b) => a.prio - b.prio || a.room.localeCompare(b.room));
    const used = heaters.reduce((sum, h) => sum + h.nowWatts, 0);
    const snap = this._house?.energy_snapshot || {};
    const peak = snap.other_load; // waar VCC mee rekent: een piek van de laatste 5 minuten telt nog (deels) mee
    const rest = snap.p1_power == null ? Number(peak) || 0 : Math.max(0, snap.p1_power - used);
    const held = peak == null ? 0 : Math.max(0, peak - rest);
    return { heaters, rest, b: powerBalance({ maxWatts: houseLimit(this._house), heaters, otherWatts: rest, heldWatts: held }) };
  },

  // De toestand in een paar woorden; de getallen staan in de legenda. Met een marge tussen aan en uit,
  // zodat hij niet heen en weer springt.
  _powerState(b, reserved) {
    if (b.max === null) return ["off", t("Geen huismaximum ingesteld")];
    const was = this._lastPowerState;
    let state = "ok";
    // Wel een P1-meter ingesteld, maar geen verse meting: VCC ziet de rest van het huis dan niet.
    const blind = this._house?.p1_power_sensor && this._house.energy_snapshot && this._house.energy_snapshot.other_load == null;
    if (blind) state = "full blind";
    else if (b.used + b.other > b.max) state = reserved > 0 && b.used + b.other <= b.max + reserved ? "over reserve" : b.used < 1 ? "over idle" : "over"; // wat er nu echt gebruikt wordt, zonder het vastgehoudene
    else if (b.held > (was === "held" ? 500 : 1000)) state = "held";
    else if (b.free < (was === "full" ? 2000 : 1000)) state = "full";
    this._lastPowerState = state;
    const labels = {
      ok: t("Ruimte vrij"),
      held: t("Wacht na een piek"),
      full: t("Bijna vol"),
      over: t("Boven het maximum: kachels schakelen terug"),
      "over idle": t("Boven het maximum door de rest van het huis: de kachels staan uit"),
      "over reserve": t("Reserve in gebruik"),
      "full blind": t("Geen P1-meting: alleen de kachels tellen"),
    };
    return [state, labels[state]];
  },

  // Na een piek: hoeveel er nog vrijkomt en wanneer alles terug is, met een smal balkje in blokken.
  // Hele kW en hele minuten, zodat de regel rustig blijft.
  _releaseBar(b) {
    if (this._lastPowerState !== "held") return "";
    this._tickRelease();
    const blocks = [];
    for (const [seconds, watts] of this._house?.energy_snapshot?.other_load_release || []) {
      const since = (Date.now() - (this._houseAt || Date.now())) / 1000;
      if (seconds - since <= 0) continue;
      const minutes = Math.ceil((seconds - since) / 60);
      const last = blocks[blocks.length - 1];
      if (last && last[0] === minutes) last[1] += watts;
      else blocks.push([minutes, watts]);
    }
    const total = blocks.reduce((sum, x) => sum + x[1], 0);
    if (!total) return "";
    const parts = blocks.map(([, watts], i) =>
      `<div style="width:${((watts / total) * 100).toFixed(1)}%;flex:none;height:100%;background:color-mix(in srgb, #26a69a ${Math.max(25, 100 - i * 22)}%, transparent);box-shadow:inset -2px 0 0 var(--card-background-color)"></div>`).join("");
    const text = T`${Math.max(1, Math.round(total / 1000))} kW komt binnen ${blocks[blocks.length - 1][0]} min weer vrij`;
    return `<p class="sub release-line">${esc(text)}</p><div class="power-bar release" aria-hidden="true">${parts}</div>`;
  },

  // Zonder nieuwe meting komt er geen push; dan vraagt het paneel zelf, zodat de minuten aftellen.
  _tickRelease() {
    if (this._releaseTick || !this._hass) return;
    this._releaseTick = setTimeout(async () => {
      this._releaseTick = null;
      if (!this.isConnected || document.hidden) return;
      try { this._onPushedHouse(await this._hass.callWS({ type: `${DOMAIN}/panel/house` })); } catch (_err) { /* de volgende push */ }
    }, 15000);
  },

  _powerBar(b, fuse, big = false) {
    return `<div class="power-bar${big ? " big" : ""}" role="img" aria-label="${esc(t("Verdeling van het huismaximum over de kachels"))}">${this._powerSegments(b, fuse, b.max)}</div>`;
  },

  _housePowerPanel() {
    // max = waar VCC onder blijft; fuse = de aansluiting, het verschil is de reserve.
    const max = houseLimit(this._house);
    const fuse = Number(this._house?.max_power_watts) || 0;
    const reserved = fuse - max;
    const setting = (entryId, key) => this._deviceSettings[entryId]?.specs?.find((x) => x.key === key)?.value;
    const states = this._hass?.states || {};
    const { heaters, rest, b } = this._powerNow();
    if (!heaters.length) return `<p class="sub">${t("Geen elektrische kachels in het huis.")}</p>`;
    const other = this._house?.energy_snapshot?.other_load;
    const loaded = this._allEntryIds().every((id) => this._deviceSettings[id]);
    const w = (v) => (v == null ? "–" : `${esc(Math.round(v))} W`);
    const kw = (v) => fmt(v / 1000, 1, " kW");

    // Nu en terugschakelen (de inhoud van het oude blok Elektrische verwarming, ongewijzigd).
    const p1 = this._house?.energy_snapshot?.p1_power;
    const today = this._useToday(heaters, "room");
    const nowBlock = `<div class="detail-col"><div class="detail-section">
      <div class="detail-heading"><span class="detail-icon">${ICONS_SM.elecHeat}</span><h4>${t("Nu")}</h4></div>
      <div class="detail-row"><span>${t("Elektrische verwarming samen (geschat)")}</span><b>${loaded ? w(b.used) : t("Laden…")}</b></div>
      ${today.wh == null ? "" : `<div class="detail-row"><span>${t("Vandaag samen (geschat)")}</span><b>${fmt(today.wh / 1000, 2, " kWh")}</b></div>`}
      ${today.top ? `<div class="detail-row"><span>${t("Meest verbruikt vandaag")}</span><b>${esc(today.top.name)} · ${fmt(today.top.wh / 1000, 2, " kWh")}</b></div>` : ""}
      <div class="detail-row"><span>${t("Hele huis (P1)")}</span><b>${p1 == null ? "–" : w(p1)}</b></div>
      <div class="detail-row"><span>${t("Huismaximum")}</span><b>${fuse > 0 ? w(fuse) : t("geen grens")}</b></div>
      ${reserved > 0 ? `<div class="detail-row"><span>${t("Reserve")}</span><b>${w(reserved)}</b></div>` : ""}
      ${max > 0 && this._house?.p1_power_sensor ? `<div class="detail-row"><span>${t("Rest van het huis (P1 min kachels)")}</span><b>${other == null ? t("geen verse meting") : w(rest)}</b></div>` : ""}
    </div></div>`;
    const terugBlock = `<div class="detail-col"><div class="detail-section">
      <div class="detail-heading"><span class="detail-icon">${ICONS_SM.target}</span><h4>${t("Terugschakelen")}</h4></div>
      <p class="sub">${max > 0
        ? t("Te veel? Dan schakelt de kachel onderaan de lijst eerst terug. Gelijke prioriteit deelt de stroom.")
        : t("Er is geen huismaximum ingesteld, dus er schakelt niets terug. Stel het in bij Instellingen.")}</p>
      ${max > 0 ? `<p class="sub">${this._house?.p1_power_sensor
        ? t("Met de P1-meter telt het hele huis mee. Terugschakelen gaat meteen. Na een piek komt het vermogen na 2 minuten geleidelijk vrij, na 5 minuten helemaal. Zonder meting tellen alleen de kachels.")
        : t("Zonder P1-meter tellen alleen de kachels zelf mee, niet de rest van het huis.")}</p>` : ""}
    </div></div>`;

    // Balk en meldingen (zie vcc-power-balance.js en de ontwerpregel voor waarschuwingen).
    const [state, label] = this._powerState(b, reserved);
    const summary = `<p class="power-state ${state}" role="status"><span aria-hidden="true"></span>${esc(label)}</p>`;
    // De balk is de hele aansluiting: grijs de rest van het huis, paars de kachels (de tint loopt mee met de
    // plek in de balk, van licht naar donker), dan wat vrij is, en gearceerd de reserve.
    const scale = Math.max(fuse, b.total || 0);
    const reservedTip = esc(T`Gereserveerd: ${Math.round(reserved)} W. VCC blijft onder ${Math.round(max)} W.`);
    // Onder de balk per kleur wat het is en hoeveel.
    const key = (style, label, watts) => `<span style="display:inline-flex;align-items:center;gap:5px"><span style="width:10px;height:10px;border-radius:2px;${style}"></span>${esc(label)} ${esc(kw(watts))}</span>`;
    const legend = b.max === null ? "" : [
      key(`background:${barShade(1, 3)}`, t("Kachels"), b.used),
      b.other > 0 ? key(`background:${POWER_OTHER}`, t("Rest van het huis"), b.other) : "",
      b.held > 200 ? key(`background:${POWER_HELD}`, t("Vastgehouden na een piek"), b.held) : "",
      key(`background:${POWER_FREE}`, t("Vrij"), b.free),
      reserved > 0 ? key("background:repeating-linear-gradient(135deg, color-mix(in srgb, var(--primary-text-color) 45%, transparent) 0 2px, transparent 2px 4px)", t("Reserve"), reserved) : "",
    ].join("");
    const bar = b.max === null ? "" : `
      ${this._powerBar(b, fuse, true)}
      <div class="sub" style="display:flex;justify-content:space-between"><span>0</span><span>${esc(kw(scale))}</span></div>
      <div class="sub" style="display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:4px">${legend}</div>
      ${this._releaseBar(b)}`;
    const roomMaxByRoom = {};
    for (const h of heaters) if (h.roomMax > 0) roomMaxByRoom[h.room] = Math.max(roomMaxByRoom[h.room] || 0, h.roomMax);
    const gaps = loaded ? setupGaps({ houseMaxWatts: max, heaters, roomMaxByRoom }) : [];
    const gapText = (g) => g.kind === "house" ? t("Huismaximum: nog niet ingesteld. VCC bewaakt de huisgrens nu niet.")
      : g.kind === "room" ? T`Ruimte-maximum voor ${g.room}: nog niet ingesteld. VCC bewaakt de groep van deze ruimte nu niet.`
      : T`Vermogen op Hoog bij ${g.name}: nog niet ingesteld. Deze kachel wordt niet begrensd.`;
    const gapBox = gaps.length ? `<div role="status" style="border:1px solid var(--warning-color, #ffa726);border-radius:8px;padding:8px 10px;margin:8px 0">
        <div style="font-weight:600;margin-bottom:4px">${t("Niet ingesteld")}</div>
        <ul style="margin:0;padding-left:18px">${gaps.map((g) => `<li>${esc(gapText(g))}</li>`).join("")}</ul>
        <div class="sub" style="margin-top:4px">${t("Stel dit in bij de instellingen van het huis of van de ruimte.")}</div></div>` : "";

    // Een kachel per rij: icoon, naam en stand, een balk (nu gebruikt, en het "mag nu max"-streepje),
    // de reden als een grens hem tegenhoudt, en de instellingen die het oude blok ook liet zien.
    const GAUGE_ICON = `<svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 16a8 8 0 1 1 16 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M12 16l4-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
    const rowHtml = (r) => {
      const track = heaterTrack({ nowWatts: r.nowWatts, allowanceWatts: r.allowanceWatts, highWatts: r.highWatts });
      const off = r.stand === "off" || !r.stand;
      const standLabel = t(r.stand === "on" ? "Aan" : MANUAL_POWER_LABEL[r.stand] ?? r.stand ?? "–");
      const limitBy = r.limit ? (r.limit.by === "house" ? "house" : "room") : null;
      const again = limitBy === "house" && b.free > 3000 && r.limit.stage === "off"; // zelfde moment als "Wacht op beurt"
      const reason = !r.limit ? "" : again ? T`Er is weer ruimte; de kachel schakelt zo bij (wil ${t(MANUAL_POWER_LABEL[r.limit.desired] ?? r.limit.desired)}).` : powerLimitText(r.limit, MANUAL_POWER_LABEL);
      const allowText = r.allowanceWatts == null ? `${t("Mag nu max")}: –` : `${t("Mag nu max")}: ${Math.round(r.allowanceWatts)} W`;
      const tip = `${esc(r.name)} · ${esc(standLabel)} · ${esc(t("Nu"))}: ${Math.round(r.nowWatts)} W · ${esc(allowText)}${reason ? ` · ${esc(reason)}` : ""}`;
      const details = `${t("Op Hoog")}: ${r.highWatts ? w(r.highWatts) : "–"} · ${t("Ruimte-max.")}: ${r.roomMax ? w(r.roomMax) : "–"} · ${t("Prio")}: ${esc(r.prio)}${r.reachable ? "" : ` · ${t("onbereikbaar")}`}`;
      // Dezelfde verloop-balk als het huismaximum: tien stukjes van Low naar High, van licht naar donker,
      // gevuld tot het vermogen nu. Het streepje is wat de kachel nog mag (mag nu max).
      const N = 10;
      const segs = Array.from({ length: N }, (_, i) => {
        const f = Math.max(0, Math.min(1, (track.nowPct / 100) * N - i));
        return `<div style="flex:1 1 0;height:100%;background:color-mix(in srgb, ${barShade(i, N)} ${Math.round(f * 100)}%, transparent)"></div>`;
      }).join("");
      return `<div class="power-row" title="${tip}" aria-label="${tip}"
          style="display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid color-mix(in srgb, var(--primary-text-color) 10%, transparent);${off ? "opacity:.6" : ""}">
          <span style="color:var(--vcc-power);display:flex" aria-hidden="true">${ICONS_SM.elecHeat}</span>
          <div style="min-width:0">
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
              <span><b>${esc(r.name)}</b></span>
              <span class="sub">${esc(standLabel)} · ${Math.round(r.nowWatts)} W</span>
            </div>
            <div class="sub">${details}</div>
            <div role="img" aria-label="${esc(t("Nu"))}: ${Math.round(r.nowWatts)} W" style="position:relative;display:flex;height:8px;margin-top:6px;border-radius:4px;background:color-mix(in srgb, var(--primary-text-color) 10%, transparent)">
              ${segs}
              ${track.allowPct === null ? "" : `<div style="position:absolute;top:-3px;bottom:-3px;left:calc(${track.allowPct.toFixed(1)}% - 1px);width:2px;background:var(--primary-text-color);border-radius:1px"></div>`}
            </div>
          </div>
          <span style="display:flex;align-items:center;gap:4px;color:var(--warning-color, var(--primary-text-color))">
            ${limitBy ? `<span title="${esc(reason)}" aria-label="${esc(reason)}" style="display:flex;align-items:center;gap:4px">${limitBy === "house" ? ICONS_SM.house : GAUGE_ICON}<span class="sub">${esc(limitBy === "house" ? (b.free > 3000 ? t("Wacht op beurt") : t("Huis vol")) : t("Ruimte vol"))}</span></span>` : ""}
          </span>
        </div>`;
    };

    // Per verdieping en per ruimte, zoals de rest van het paneel (_houseGroups): de bovenste verdieping
    // eerst, "Geen verdieping" achteraan.
    const floors = this._houseGroups().map((g) => {
      const rooms = g.rooms.map((room) => {
        const list = heaters.filter((h) => h.roomKey === room.key);
        if (!list.length) return "";
        const used = list.reduce((s, h) => s + h.nowWatts, 0);
        const rmax = roomMaxByRoom[room.name ?? room.key] || 0;
        // Zelfde kaart als de instellingen (vorm met een 4 px rand links). De rand is de vaste markering
        // voor "let op" in het hele paneel: paars normaal, oranje zodra een grens ingrijpt of een
        // maximum of vermogen op Hoog ontbreekt (zie de meldingen hierboven).
        const maxText = rmax > 0 ? T`${kw(used)} van ${kw(rmax)}` : T`${kw(used)} (geen max)`;
        const warn = list.some((h) => h.limit) || !(rmax > 0) || list.some((h) => !(h.highWatts > 0));
        const edge = warn ? "var(--warning-color, #ffa726)" : "var(--vcc-power)";
        return `<div style="margin-top:10px;padding:8px 10px 6px 12px;border-radius:8px;box-shadow:inset 4px 0 0 ${edge};background:color-mix(in srgb, var(--primary-text-color) 4%, transparent)">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>${esc(room.name ?? room.key)}</b><span class="sub"><b>${esc(maxText)}</b></span></div>
          ${list.map(rowHtml).join("")}</div>`;
      }).join("");
      if (!rooms) return "";
      return `<div style="margin-top:14px">
        <h4 style="margin:0 0 4px;padding-bottom:4px;color:var(--primary-text-color);border-bottom:1px solid color-mix(in srgb, var(--primary-text-color) 15%, transparent)">${esc(t(g.name))}</h4>
        ${rooms}</div>`;
    }).join("");

    return `
      <div class="card room-detailkaart">
        <div class="detail-cols">${nowBlock}${terugBlock}</div>
        <p class="sub">${t("De kachels blijven samen met de rest van het huis onder het maximum. De balk is de hele aansluiting.")}</p>
        ${summary}
        ${this._priorityTable()}
        ${gapBox}
        ${bar}
        <div aria-label="${esc(t("Kachels per verdieping en ruimte"))}">${floors}</div>
        <p class="sub">${t("Vermogen nu is een schatting uit Vermogen op Hoog en de stand, geen meting per kachel.")}</p>
      </div>`;
  },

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
    const flowUnit = "l/min";
    const todayText = !today ? "–" : `${esc(Number(today.liters).toFixed(0))} L`;
    const source = !today ? "–" : today.source === "meter" ? t("watermeter (exact)") : t("geteld uit het debiet");
    return `<div class="card room-detailkaart">
        <div class="detail-cols">
          <div class="detail-col">
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${ICONS_SM.flame}</span><h4>${t("Nu")}</h4></div>
              ${row(t("Tapt nu"), flow == null ? "–" : flow > 0 ? t("ja") : t("nee"))}
              ${row(t("Debiet"), flow == null ? "–" : `${esc(dec(flow, 1))} ${esc(flowUnit)}`)}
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
  },

  _houseSatPanel() {
    if (!this._house?.sat_climate) return `<p class="sub">${t("Nog geen SAT gekoppeld - kies de SAT-regeling bij Instellingen.")}</p>`;
    const st = this._satState();
    if (!st) return `<p class="sub">${t("SAT is nu niet bereikbaar.")}</p>`;
    const a = st.attributes || {};
    const deg = (v) => (v == null || Number.isNaN(Number(v)) ? "–" : `${esc(dec(v, 1))} °C`);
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
                [t("Stooklijn"), a.heating_curve == null ? "–" : esc(dec(a.heating_curve, 1))],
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
                [t("Geblokkeerd door"), a.heating_blocked_by ? esc(t(SAT_BLOCK[a.heating_blocked_by] ?? a.heating_blocked_by)) : t("niets")],
              ])}
            </div>
          </div>
        </div>
      </div>`;
  },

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
    const deg = (v) => (v == null || Number.isNaN(Number(v)) ? "–" : `${esc(dec(v, 1))} °C`);
    const zoneRows = !zones.length
      ? `<div class="detail-section"><div class="detail-heading"><span class="detail-icon">${ICONS_SM.flame}</span><h4>${t("Deze ruimte")}</h4></div>
          <p class="sub">${t("Geen CV-kraan in deze ruimte: SAT regelt hier niets.")}</p></div>`
      : zones.map((d) => {
      const err = errors[d.climate_entity_id];
      const known = err !== undefined;
      const ask = !known ? "–" : Number(err) > 0 ? T`ja, ${esc(dec(err, 1))} °C te koud` : t("nee");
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
                [t("Geblokkeerd door"), a.heating_blocked_by ? esc(t(SAT_BLOCK[a.heating_blocked_by] ?? a.heating_blocked_by)) : t("niets")],
              ])}
            </div>
          </div>
        </div>
      </div>`;
  },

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
      return `${esc(dec(n, unit === "W" ? 0 : digits))}${unit ? ` ${esc(unit)}` : ""}`;
    };
    const yesNo = (v, yes, no) => (v == null ? "–" : v ? t(yes) : t(no));
    const snap = this._house?.energy_snapshot || {};
    const deg = (v) => (v == null ? "–" : `${esc(dec(v, 1))} °C`);
    const delta = snap.supply_temp != null && snap.return_temp != null ? `${esc(dec(snap.supply_temp - snap.return_temp, 1))} °C` : "–";
    const modulation = boilerModulation(boiler.modulation, states, this._house?.sat_climate);
    const actualMod = modulation.actual == null ? "–" : `${esc(modulation.actual.toFixed(0))} %`;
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
              ${row(t("Modulatie"), actualMod)}
              ${modulation.isMax ? row(t("Max. modulatie (instelling)"), val("modulation")) : ""}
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
  },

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
        g.rooms.flatMap((r) => (r.devices || []).filter((d) => d.backend_kind === "stage" || d.backend_kind === "electric_setpoint")).length,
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
  },

};
