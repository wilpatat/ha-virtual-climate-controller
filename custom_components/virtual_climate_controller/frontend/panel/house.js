// Stap 6 (opsplitsing van vcc-panel-dev.js): de methoden van het onderwerp 'house'.
// Geen logica-wijziging: ze worden in vcc-panel-dev.js op VccPanelDev.prototype gezet.
import { ICONS_SM, LOC, MANUAL_POWER_LABEL, T, esc, fmt, num, powerLimitText, t } from "./common.js";
import { houseHeatKinds } from "../vcc-house-charts.js";
import { powerBalance, heaterTrack, setupGaps } from "../vcc-power-balance.js";

export const houseMethods = {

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
      .filter((r) => (r.devices || []).some((d) => d.backend_kind === "stage"))
      .map((r) => ({ ...r, prio: Number(r.house_priority ?? 0) }))
      .sort((a, b) => a.prio - b.prio || String(a.name).localeCompare(String(b.name)));
    if (!rooms.length) return "";
    // Invoer past in zijn kader (dashboard 12.7). Per ruimte één kader (ontwerpregel 9 en 11): de huisprioriteit
    // en het ruimte-maximum bovenaan, daaronder de volgorde van de kachels in die ruimte.
    const field = (attrs, value, step = "1", max = "") => admin
      ? `<input type="number" min="0" ${max ? `max="${max}"` : ""} step="${step}" value="${esc(value ?? "")}" ${attrs}>`
      : `<b>${esc(value ?? "–")}</b>`;
    const cards = rooms.map((r) => {
      const stage = (r.devices || []).filter((d) => d.backend_kind === "stage");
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
      const stage = (r.devices || []).filter((d) => d.backend_kind === "stage");
      return stage.length > 1 && !Number(setting(stage[0]?.entry_id, "room_max_power_watts"));
    });
    // Niet opgeslagen wijzigingen in dit vak: de samenvatting krijgt een randje, ook als het vak dicht is (ontwerpregel 17).
    const dirty = [...(this._pending || new Map()).values()].some((p) => /^data-(house-priority|room-max-power|device-prio)$/.test(p.attr));
    return `<details class="prio-details ${warn ? "warn" : ""} ${dirty ? "unsaved" : ""}" ${this._prioOpen ? "open" : ""} style="margin-top:12px;min-width:0">
      <summary style="cursor:pointer;font-weight:600">${esc(t("Prioriteiten per ruimte en apparaat"))}</summary>
      <p class="sub">${esc(t("Laagste getal = hoogste prioriteit: die kachel houdt zijn vermogen het langst. Bij een tekort schakelt eerst de kachel onderaan terug."))}</p>
      <div class="prio-rooms">${cards}</div>
    </details>`;
  },

  _housePowerPanel() {
    const max = Number(this._house?.max_power_watts) || 0;
    const setting = (entryId, key) => this._deviceSettings[entryId]?.specs?.find((x) => x.key === key)?.value;
    const states = this._hass?.states || {};
    const heaters = [];
    for (const r of this._rooms || []) {
      for (const d of (r.devices || []).filter((x) => x.backend_kind === "stage")) {
        // V34: het vermogen op Hoog komt uit de paneeldata per apparaat (panel_data.py).
        const high = Number(d.power_high_watts) || 0;
        const pct = d.actual_power === "high" ? 100 : d.actual_power === "medium" ? Number(d.power_medium) : d.actual_power === "low" ? Number(d.power_low) : 0;
        heaters.push({
          name: d.name ?? "–", room: r.name ?? r.key, roomKey: r.key, stand: d.actual_power,
          nowWatts: high && Number.isFinite(pct) ? (high * pct) / 100 : 0,
          allowanceWatts: d.allowance_watts ?? null, limit: d.power_limit ?? null, highWatts: high,
          roomMax: Number(setting(d.entry_id, "room_max_power_watts")) || 0,
          prio: Number(setting(d.entry_id, "house_priority") ?? 0),
          reachable: !!states[d.source] && states[d.source].state !== "unavailable",
        });
      }
    }
    if (!heaters.length) return `<p class="sub">${t("Geen elektrische kachels in het huis.")}</p>`;
    // Bovenaan de hoogste prioriteit (laagste getal): die houdt zijn vermogen het langst.
    heaters.sort((a, b) => a.prio - b.prio || a.room.localeCompare(b.room));
    const b = powerBalance({ maxWatts: max, heaters });
    const loaded = this._allEntryIds().every((id) => this._deviceSettings[id]);
    const w = (v) => (v == null ? "–" : `${esc(Math.round(v))} W`);
    const kw = (v) => fmt(v / 1000, 1, " kW");

    // Nu en terugschakelen (de inhoud van het oude blok Elektrische verwarming, ongewijzigd).
    const p1 = this._house?.energy_snapshot?.p1_power;
    const other = this._house?.energy_snapshot?.other_load;
    const nowBlock = `<div class="detail-col"><div class="detail-section">
      <div class="detail-heading"><span class="detail-icon">${ICONS_SM.elecHeat}</span><h4>${t("Nu")}</h4></div>
      <div class="detail-row"><span>${t("Elektrische verwarming samen (geschat)")}</span><b>${loaded ? w(b.used) : t("Laden…")}</b></div>
      <div class="detail-row"><span>${t("Hele huis (P1)")}</span><b>${p1 == null ? "–" : w(p1)}</b></div>
      <div class="detail-row"><span>${t("Huismaximum")}</span><b>${max > 0 ? w(max) : t("geen grens")}</b></div>
      ${max > 0 && this._house?.p1_power_sensor ? `<div class="detail-row"><span>${t("Rest van het huis (P1 min kachels)")}</span><b>${other == null ? t("geen verse meting") : w(other)}</b></div>` : ""}
    </div></div>`;
    const terugBlock = `<div class="detail-col"><div class="detail-section">
      <div class="detail-heading"><span class="detail-icon">${ICONS_SM.target}</span><h4>${t("Terugschakelen")}</h4></div>
      <p class="sub">${max > 0
        ? t("Komt het huis boven het maximum, dan schakelt eerst de kachel onderaan de lijst terug (hoogste House-prioriteit). Bovenaan houdt zijn vermogen het langst.")
        : t("Er is geen huismaximum ingesteld, dus er schakelt niets terug. Stel het in bij Instellingen.")}</p>
      ${max > 0 ? `<p class="sub">${this._house?.p1_power_sensor
        ? t("Met de P1-meter telt ook de rest van het huis mee (oven, wasmachine, laadpaal). Terugschakelen gaat meteen; weer opschakelen pas na 5 minuten ruimte. Valt de meting weg, dan tellen alleen de kachels.")
        : t("Zonder P1-meter tellen alleen de kachels zelf mee, niet de rest van het huis.")}</p>` : ""}
    </div></div>`;

    // Balk en meldingen (zie vcc-power-balance.js en de ontwerpregel voor waarschuwingen).
    const summary = b.max === null
      ? T`${kw(b.used)} in gebruik (geen huismaximum ingesteld)`
      : T`${kw(b.used)} van ${kw(b.max)} in gebruik, ${kw(b.free)} vrij`;
    const palette = (i) => `color-mix(in srgb, var(--vcc-power) ${Math.max(45, 100 - i * 12)}%, transparent)`;
    const bar = b.max === null ? "" : `
      <div role="img" aria-label="${esc(t("Verdeling van het huismaximum over de kachels"))}"
        style="display:flex;height:22px;border-radius:6px;overflow:hidden;margin:10px 0 2px;background:color-mix(in srgb, var(--primary-text-color) 10%, transparent)">
        ${b.segments.map((s, i) => `<div title="${esc(s.kind === "heater" ? `${s.name}: ${Math.round(s.watts)} W` : `${t("Vrij")}: ${Math.round(s.watts)} W`)}"
          style="width:${s.pct.toFixed(2)}%;flex:none;height:100%;${s.kind === "heater" ? `background:${palette(i)};box-shadow:inset -1px 0 0 var(--card-background-color)` : ""}"></div>`).join("")}
      </div>
      <div class="sub" style="display:flex;justify-content:space-between"><span>0</span><span>${esc(kw(b.max))}</span></div>`;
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
      const standLabel = MANUAL_POWER_LABEL[r.stand] ?? r.stand ?? "–";
      const limitBy = r.limit ? (r.limit.by === "house" ? "house" : "room") : null;
      const reason = r.limit ? powerLimitText(r.limit, MANUAL_POWER_LABEL) : "";
      const allowText = r.allowanceWatts == null ? `${t("Mag nu max")}: –` : `${t("Mag nu max")}: ${Math.round(r.allowanceWatts)} W`;
      const tip = `${esc(r.name)} · ${esc(standLabel)} · ${esc(t("Nu"))}: ${Math.round(r.nowWatts)} W · ${esc(allowText)}${reason ? ` · ${esc(reason)}` : ""}`;
      const details = `${t("Op Hoog")}: ${r.highWatts ? w(r.highWatts) : "–"} · ${t("Ruimte-max.")}: ${r.roomMax ? w(r.roomMax) : "–"} · ${t("Prio")}: ${esc(r.prio)}${r.reachable ? "" : ` · ${t("onbereikbaar")}`}`;
      // Dezelfde verloop-balk als het huismaximum: tien stukjes van Low naar High, van licht naar donker,
      // gevuld tot het vermogen nu. Het streepje is wat de kachel nog mag (mag nu max).
      const N = 10;
      const segs = Array.from({ length: N }, (_, i) => {
        const f = Math.max(0, Math.min(1, (track.nowPct / 100) * N - i));
        return `<div style="flex:1 1 0;height:100%;background:color-mix(in srgb, var(--vcc-power) ${Math.round(f * (100 - i * 7))}%, transparent)"></div>`;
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
            ${limitBy ? `<span title="${esc(reason)}" aria-label="${esc(reason)}" style="display:flex;align-items:center;gap:4px">${limitBy === "house" ? ICONS_SM.house : GAUGE_ICON}<span class="sub">${esc(limitBy === "house" ? t("Huis vol") : t("Ruimte vol"))}</span></span>` : ""}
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
        <h4 style="margin:0 0 4px;padding-bottom:4px;color:var(--primary-text-color);border-bottom:1px solid color-mix(in srgb, var(--primary-text-color) 15%, transparent)">${esc(g.name)}</h4>
        ${rooms}</div>`;
    }).join("");

    return `
      <div class="card room-detailkaart">
        <div class="detail-cols">${nowBlock}${terugBlock}</div>
        <p class="sub">${t("De elektrische kachels samen blijven onder het huismaximum. Het balkje is dat maximum: de gekleurde delen zijn de kachels, het lege deel is wat nog vrij is. Bij een tekort houdt de kachel bovenaan de lijst zijn vermogen het langst; een kachel lager op de lijst staat lager omdat het budget op is.")}</p>
        <p class="sub"><b>${esc(summary)}</b></p>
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
  },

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
      return `${esc(n.toFixed(digits))}${unit ? ` ${esc(unit)}` : ""}`;
    };
    const yesNo = (v, yes, no) => (v == null ? "–" : v ? t(yes) : t(no));
    const snap = this._house?.energy_snapshot || {};
    const deg = (v) => (v == null ? "–" : `${esc(Number(v).toFixed(1))} °C`);
    const delta = snap.supply_temp != null && snap.return_temp != null ? `${esc((snap.supply_temp - snap.return_temp).toFixed(1))} °C` : "–";
    // "Modulatie" is what the boiler really does right now: SAT's relative_modulation_value.
    // The OpenTherm sensor (val("modulation")) is the maximum setting, shown on its own row below.
    const satMod = Number(states[this._house?.sat_climate]?.attributes?.relative_modulation_value);
    const actualMod = Number.isFinite(satMod) ? `${esc(satMod.toFixed(0))} %` : "–";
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
              ${row(t("Max. modulatie (instelling)"), val("modulation"))}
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
  },

};
