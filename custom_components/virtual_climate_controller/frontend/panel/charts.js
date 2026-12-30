// Stap 6 (opsplitsing van vcc-panel-dev.js): de methoden van het onderwerp 'charts'.
// Geen logica-wijziging: ze worden in vcc-panel-dev.js op VccPanelDev.prototype gezet.
import { CL, CR, HOUSE_HISTORY, LOC, MANUAL_POWER_LABEL, STAGE_LEGEND, STAGE_PCT, T, chartSeries, esc, fmt, isoLocal, lossFactorUsed, lossLegend, num, periodLabel, renderNav, renderTimeChart, seriesAt, stageBands, t, viewBounds } from "./common.js";
import { houseChartSeries, houseHeatKinds } from "../vcc-house-charts.js";
import { fewPeriods, lossDotRadius } from "../vcc-regelpad.js";

export const chartsMethods = {

  // Zoom/pan: letterlijke port van vcc-panel.js's _setView/_zoom/_zoomBar/_wireNav/_wireChart,
  // op _chartView[deviceKey] i.p.v. één gedeeld this._view (elk apparaat zoomt onafhankelijk).
  _setChartView(deviceKey, t0, t1, f0, f1) {
    const MIN = 10 * 60 * 1000;
    if (t1 - t0 < MIN) { const c = (t0 + t1) / 2; t0 = c - MIN / 2; t1 = c + MIN / 2; }
    if (t1 - t0 >= (f1 - f0) * 0.98) delete this._chartView[deviceKey];
    else {
      if (t0 < f0) { t1 += f0 - t0; t0 = f0; }
      if (t1 > f1) { t0 -= t1 - f1; t1 = f1; }
      this._chartView[deviceKey] = { t0, t1 };
    }
    this._render();
  },

  _zoomChart(how, deviceKey) {
    const spec = this._chartSpecs[deviceKey];
    if (!spec) return;
    const { t0, t1, full0, full1 } = spec;
    const span = t1 - t0, mid = (t0 + t1) / 2;
    if (how === "all") { delete this._chartView[deviceKey]; this._render(); }
    else if (how === "in") this._setChartView(deviceKey, mid - span / 4, mid + span / 4, full0, full1);
    else if (how === "out") this._setChartView(deviceKey, mid - span, mid + span, full0, full1);
    else if (how === "left") this._setChartView(deviceKey, t0 - span / 2, t1 - span / 2, full0, full1);
    else if (how === "right") this._setChartView(deviceKey, t0 + span / 2, t1 + span / 2, full0, full1);
  },

  // Periode-knoppen (2026-12-16, elfde ronde: "periode kiezen is er nu niet" - het oude
  // paneel heeft dit zelf ook niet, maar de eigenaar mist het nu wel, dus toegevoegd als
  // eigen stuk). Korte, vaste keuzes binnen de al opgehaalde 24u-historie (geen grotere
  // backend-fetch, geen nieuwe route) - bij elk apparaat en de ruimtegrafiek hetzelfde.
  _rangePresets(spec) {
    const totalH = Math.max(1, Math.round((spec.full1 - spec.full0) / 3600000));
    const options = [6, 12, totalH].filter((h, i, a) => h > 0 && h <= totalH && a.indexOf(h) === i);
    const curH = Math.round((spec.t1 - spec.t0) / 3600000);
    const isAll = spec.t0 <= spec.full0 + 1000 && spec.t1 >= spec.full1 - 1000;
    const customOpen = this._customRangeOpen === spec.id;
    const custom = `<button type="button" class="chip" data-custom-range-toggle="${esc(spec.id)}" aria-pressed="${customOpen}">${t("Eigen periode…")}</button>`;
    const form = customOpen ? `<div class="custom-range-form">
        <label>${t("Van")} <input type="datetime-local" data-custom-from="${esc(spec.id)}" value="${isoLocal(spec.t0)}"></label>
        <label>${t("Tot")} <input type="datetime-local" data-custom-to="${esc(spec.id)}" value="${isoLocal(spec.t1)}"></label>
        <button type="button" class="chip" data-custom-apply="${esc(spec.id)}">${t("Toepassen")}</button>
      </div>` : "";
    return `<div class="seg range-presets">${options.map((h) => {
      const active = h === totalH ? isAll : !isAll && h === curH;
      return `<button type="button" class="chip" data-range="${esc(spec.id)}|${h}" aria-pressed="${active}">${h === totalH ? t("Hele periode") : T`${h} uur`}</button>`;
    }).join("")}${custom}</div>${form}`;
  },

  _setChartRange(deviceKey, hours) {
    const spec = this._chartSpecs[deviceKey];
    if (!spec) return;
    const totalH = Math.round((spec.full1 - spec.full0) / 3600000);
    if (hours >= totalH) { delete this._chartView[deviceKey]; this._render(); return; }
    this._chartView[deviceKey] = { t0: spec.full1 - hours * 3600000, t1: spec.full1 };
    this._render();
  },

  // Eigen periode (twaalfde ronde): binnen de al opgehaalde geschiedenis gewoon een
  // view instellen zoals de vaste knoppen hierboven; ligt "van" vóór wat al is opgehaald,
  // dan eerst een bredere history/history_during_period-fetch (zelfde call als
  // _ensureDeviceHistories, nu met een expliciet start_time) voordat de view wordt gezet -
  // geen aparte route, dezelfde databron, alleen een groter venster als dat echt nodig is.
  async _setCustomRange(id, fromMs, toMs) {
    const spec = this._chartSpecs[id];
    if (!spec || !(fromMs < toMs)) return;
    const key = spec.historyKey;
    const existing = key === HOUSE_HISTORY ? this._houseHistory : this._deviceHistory[key];
    if (existing && !existing.error && fromMs < existing.t0 - 1000) {
      const t0 = fromMs, t1 = Math.max(toMs, existing.t1);
      try {
        const data = await this._hass.callWS({
          type: "history/history_during_period", start_time: new Date(t0).toISOString(),
          end_time: new Date(t1).toISOString(), entity_ids: existing.ids || [existing.source, existing.climate].filter(Boolean),
          minimal_response: false, no_attributes: false, significant_changes_only: false,
        });
        const widened = { ...existing, data, t0, t1 };
        if (key === HOUSE_HISTORY) this._houseHistory = widened; else this._deviceHistory[key] = widened;
      } catch (err) { this._error = err?.message || String(err); this._render(); return; }
    }
    this._chartView[id] = { t0: fromMs, t1: toMs };
    this._customRangeOpen = null;
    this._render();
  },

  _zoomBar(spec) {
    const zoomed = spec.t0 > spec.full0 + 1000 || spec.t1 < spec.full1 - 1000;
    return `<div class="zoombar" data-chart="${esc(spec.id)}">
      ${this._rangePresets(spec)}
      <button type="button" class="chip" data-zoom="in" title="${t("Inzoomen")}">+</button>
      <button type="button" class="chip" data-zoom="out" title="${t("Uitzoomen")}" ${zoomed ? "" : "disabled"}>-</button>
      <button type="button" class="chip" data-zoom="left" title="${t("Eerder")}" ${spec.t0 > spec.full0 + 1000 ? "" : "disabled"}>&lt;</button>
      <button type="button" class="chip" data-zoom="right" title="${t("Later")}" ${spec.t1 < spec.full1 - 1000 ? "" : "disabled"}>&gt;</button>
      ${zoomed ? `<span class="sub">${T`In beeld: ${esc(periodLabel(spec.t0, spec.t1))}`}</span>` : `<span class="sub">${t("Sleep over de grafiek om in te zoomen")}</span>`}</div>`;
  },

  // De strook onder een grafiek is een bereik-schuifbalk: sleep een greep om te zoomen, het
  // venster om te verschuiven, klik om te springen - letterlijke port van vcc-panel.js's
  // _wireNav().
  _wireNavEl(el) {
    const spec = this._chartSpecs[el.dataset.chart];
    const svg = el.querySelector("svg");
    if (!spec || !svg) return;
    const W = spec.cw || 320;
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
      let a = spec.t0, b = spec.t1, mode;
      if (Math.abs(tt - a) <= near * 1.5 || ev.target.classList.contains("h0")) mode = "a";
      else if (Math.abs(tt - b) <= near * 1.5 || ev.target.classList.contains("h1")) mode = "b";
      else if (tt > a && tt < b && b - a < (full1 - full0) * 0.98) mode = "move";
      else {
        const span = b - a >= (full1 - full0) * 0.98 ? (full1 - full0) / 4 : b - a;
        a = Math.max(full0, Math.min(full1 - span, tt - span / 2)); b = a + span; mode = "move";
      }
      drag = { mode, a, b, off: tt - a };
      svg.setPointerCapture(ev.pointerId);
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
      this._setChartView(el.dataset.chart, a, b, full0, full1);
    };
    svg.addEventListener("pointerup", end);
    svg.addEventListener("pointercancel", () => { drag = null; });
  },

  // Sleep zijwaarts over de grafiek om in dat stuk in te zoomen; beweeg de muis voor een
  // kruisdraad-tooltip met de waarden op dat moment - letterlijke port van vcc-panel.js's
  // _wireChart(), zonder de "Rekenpad openen"-knop (die hoort bij de bewust vervallen
  // Regelpad-historie, niet bij de grafiek/geleerde data die juist behouden moeten blijven).
  _wireChartEl(el) {
    const spec = this._chartSpecs[el.dataset.chart];
    if (!spec) return;
    const CW = spec.cw || 320;
    const tip = el.querySelector(".tip");
    const svgs = [...el.querySelectorAll("svg")];
    const show = (t) => {
      const span = spec.t1 - spec.t0;
      const frac = (t - spec.t0) / span;
      const px = CL + frac * (CW - CL - CR);
      svgs.forEach((svg) => { const c = svg.querySelector(".cursor"); if (c) { c.setAttribute("x1", px); c.setAttribute("x2", px); } });
      tip.innerHTML = this._tipHtml(spec, t);
      tip.hidden = false;
      const w = el.clientWidth || CW;
      const left = (px / CW) * w;
      tip.style.left = `${Math.max(0, Math.min(w - 160, left + (left > w / 2 ? -172 : 12)))}px`;
    };
    const timeAt = (ev) => {
      const r = svgs[0].getBoundingClientRect();
      const vx = ((ev.clientX - r.left) / r.width) * CW;
      const frac = Math.min(1, Math.max(0, (vx - CL) / (CW - CL - CR)));
      return spec.t0 + frac * (spec.t1 - spec.t0);
    };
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
        if (!dragged) { dragged = true; svg.setPointerCapture(sel.id); tip.hidden = true; }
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
        if (!dragged) return;
        box.hidden = true;
        const t = timeAt(ev);
        this._setChartView(el.dataset.chart, Math.min(start, t), Math.max(start, t), spec.full0, spec.full1);
      });
      svg.addEventListener("pointercancel", () => { sel = null; dragged = false; box.hidden = true; });
      svg.addEventListener("mousemove", (ev) => { if (!sel) show(timeAt(ev)); });
      svg.addEventListener("mouseleave", () => { tip.hidden = true; });
    });
  },

  _tipHtml(spec, at) {
    const rows = [];
    spec.panels.forEach((panel) => panel.series.forEach((ser) => {
      if (this._hiddenSeries.has(ser.key)) return;
      const v = seriesAt(ser, at);
      if (v === null || v === undefined) return;
      rows.push(`<div class="r"><i style="background:${ser.color}"></i><span>${esc(ser.label)}</span><span>${fmt(v, ser.digits ?? 1, ser.unit ?? "")}</span></div>`);
    }));
    const heat = spec.heating ? spec.heating.filter((p) => p.t <= at).slice(-1)[0] : null;
    if (heat) rows.push(`<div class="r"><span>${t("Stand kachel")}</span><span>${esc(t(MANUAL_POWER_LABEL[heat.on ? heat.fan : "off"]) ?? heat.fan ?? "–")}</span></div>`);
    return `<div class="t">${esc(new Date(at).toLocaleString(LOC, { weekday: "short", hour: "2-digit", minute: "2-digit" }))}</div>${rows.join("")}`;
  },

  // Grafieken (bijgesteld 2026-12-16, tiende ronde): weer achter een knop i.p.v. altijd
  // zichtbaar, en de apparaatgrafieken NAAST elkaar in .device-cols op brede schermen,
  // gestapeld op smalle - zelfde indeling als Optimalisatie al kreeg. Eerst, als eigen
  // kaart, een ruimte-brede grafiek (kamertemperatuur + doel): er bestaat geen eigen
  // opgeslagen tijdreeks voor "ruimte" los van een apparaat, dus deze hergebruikt de
  // kamer-/doelreeks van het eerste apparaat met historie (zelfde kamersensor/doel als de
  // andere apparaten in deze ruimte delen) - geen nieuwe berekening of databron.
  _chartsBlock(room) {
    const devices = room.devices || [];
    if (!devices.length) return `<p class="block-body sub">${t("Geen apparaten in deze ruimte.")}</p>`;
    return `<div class="block-body">
        <p class="sub">${t("De grafiek toont per apparaat de kamertemperatuur, de kachelmeting en het doel van de laatste 24 uur, met de stand als kleurstrip eronder. Sleep over de grafiek of de strook eronder om in te zoomen.")}</p>
        ${this._roomLevelChart(room, devices)}
        <div class="device-cols">${devices.map((d) => this._chartForDevice(d)).join("")}</div>
      </div>`;
  },

  _roomLevelChart(room, devices) {
    const withHistory = devices.find((d) => this._deviceHistory[d.key] && !this._deviceHistory[d.key].error);
    if (!withHistory) return "";
    const h = this._deviceHistory[withHistory.key];
    const ser = chartSeries(h.data, h);
    const id = `${room.key}-ruimte`;
    const view = this._chartView[id];
    const [t0, t1] = view ? viewBounds(view, h.t0, h.t1) : [h.t0, h.t1];
    const spec = {
      id, t0, t1, full0: h.t0, full1: h.t1, heating: ser.heating, cw: this._cw(id), historyKey: withHistory.key,
      panels: [
        { height: 170, unit: "°C", label: t("Kamertemperatuur en doel"), series: [
          { key: "room", label: t("Kamer"), color: "var(--vcc-room)", points: ser.room, width: 2, unit: " °C" },
          { key: "target", label: t("Doel"), color: "var(--vcc-target)", points: ser.target, step: true, dash: "6 4", width: 1.4, unit: " °C" },
        ] },
      ],
    };
    this._chartSpecs[id] = spec;
    return `<div class="card room-chart">
        <h3>${esc(room.name ?? room.key ?? "–")}</h3>
        ${this._zoomBar(spec)}${renderTimeChart(spec, this._hiddenSeries, renderNav(spec, ser.room))}
      </div>`;
  },

  // Interactieve zoom/pan-grafiek (afgesproken volgorde na de pariteitsinventaris, deel 1):
  // letterlijke port van vcc-panel.js's renderTimeChart/renderNav/_zoomBar/_viewBounds, met
  // dezelfde databron als de eerdere (statische) Stap G-grafiek - alleen het tekenwerk is nu
  // het volledige zoom/pan-systeem in plaats van staticChart(). De tooltip laat de "beslissing"
  // (open-record-knop) weg: die hoort bij de bewust vervallen Regelpad-historie.
  _chartForDevice(device) {
    const h = this._deviceHistory[device.key];
    if (!h) return `<div class="sensor-device"><h5>${esc(device.name ?? "–")}</h5><p class="sub">${t("Laden…")}</p></div>`;
    if (h.error) return `<div class="sensor-device"><h5>${esc(device.name ?? "–")}</h5><p class="sub">${T`Niet beschikbaar: ${esc(h.error)}`}</p></div>`;
    const ser = chartSeries(h.data, h);
    const full0 = h.t0, full1 = h.t1;
    const view = this._chartView[device.key];
    const [t0, t1] = view ? viewBounds(view, full0, full1) : [full0, full1];
    const spec = {
      id: device.key, t0, t1, full0, full1, heating: ser.heating, cw: this._cw(device.key), historyKey: device.key,
      panels: [
        { height: 170, unit: "°C", label: t("Temperatuur"), series: [
          { key: "room", label: t("Kamer"), color: "var(--vcc-room)", points: ser.room, width: 2, unit: " °C" },
          { key: "eurom", label: t("Kachelmeting"), color: "var(--vcc-eurom)", points: ser.eurom, step: true, width: 1.3, unit: " °C" },
          { key: "target", label: t("Doel"), color: "var(--vcc-target)", points: ser.target, step: true, dash: "6 4", width: 1.4, unit: " °C" },
        ] },
        // Hoogte 46: de balken staan op 6-26, de tijdas eronder (buffer, 24-12: de tijdbalk mag niet door de stages heen).
        { height: 46, min: 0, max: 1, label: t("Stand"), series: [], bands: stageBands(ser.heating, t1, 6, 20), bandLegend: STAGE_LEGEND },
      ],
    };
    this._chartSpecs[device.key] = spec;
    return `<div class="sensor-device"><h5>${esc(device.name ?? "–")}</h5>${this._zoomBar(spec)}${renderTimeChart(spec, this._hiddenSeries, renderNav(spec, ser.room))}
        ${this._expectedChartForDevice(device, ser, full0, full1)}</div>`;
  },

  // Verwacht-en-gedaan-grafiek (deel 2): kamer (echt) vs. de laatste voorspelling vs. "zonder
  // ingreep", plus gevraagd vermogen (uit panel/path, alleen de cijferreeks - niet de bewust
  // vervallen Regelpad-historie-weergave zelf) vs. geleverde stand (uit dezelfde heating-
  // reeks als de eerste grafiek). Letterlijke port van vcc-panel.js's _expectedChart, met een
  // eigen zoom/view (device.key + "-verwacht") zodat de twee grafieken onafhankelijk zoomen.
  _expectedChartForDevice(device, ser, full0, full1) {
    const fc = this._deviceForecasts[device.entry_id];
    const path = this._devicePath[device.entry_id];
    if (!fc) return `<p class="sub">${t("Verwachting laden…")}</p>`;
    if (fc.error) return `<p class="sub">${T`Verwachting niet beschikbaar: ${esc(fc.error)}`}</p>`;
    const id = `${device.key}-verwacht`;
    const view = this._chartView[id];
    let [t0, t1] = view ? viewBounds(view, full0, full1) : [full0, full1];
    const line = (r, key) => (r[key] || []).map(([m, v]) => [Date.parse(r.time) + m * 60000, v]).map(([t, v]) => ({ t, v }));
    const latest = fc[fc.length - 1];
    const requested = (path || []).filter((r) => r.state?.decision?.requested != null)
      .map((r) => ({ t: Date.parse(r.time), v: Number(r.state.decision.requested) }));
    const delivered = ser.heating.map((p) => ({ t: p.t, v: p.on ? (STAGE_PCT[p.fan] ?? 0) : 0 }));
    const spec = {
      id, t0, t1, full0, full1, heating: ser.heating, cw: this._cw(id),
      panels: [
        { height: 140, unit: "°C", label: t("Kamer en verwachting"), series: [
          { key: "room2", label: t("Kamer (echt)"), color: "var(--vcc-room)", points: ser.room, width: 2, unit: " °C" },
          { key: "forecast", label: t("Verwachting nu"), color: "var(--vcc-forecast)", points: latest ? line(latest, "forecast") : [], width: 1.6, unit: " °C", future: true },
          { key: "without", label: t("Zonder ingreep"), color: "var(--vcc-without)", points: latest ? line(latest, "forecast_without") : [], dash: "2 4", width: 1.4, unit: " °C", future: true },
        ] },
        { height: 70, min: 0, max: 100, unit: "%", label: t("Vermogen"), series: [
          { key: "requested", label: t("Gevraagd vermogen"), color: "var(--vcc-requested)", points: requested, step: true, dash: "5 3", width: 1.4, unit: "%", digits: 0 },
          { key: "delivered", label: t("Geleverde stand"), color: "var(--vcc-delivered)", points: delivered, step: true, width: 1.8, unit: "%", digits: 0 },
        ] },
      ],
    };
    this._chartSpecs[id] = spec;
    return `<p class="sub" style="margin-top:10px">${t("Verwacht vs. gedaan")}</p>${this._zoomBar(spec)}${renderTimeChart(spec, this._hiddenSeries, renderNav(spec, ser.room))}`;
  },

  // De verliesgetal-grafiek: letterlijke port van vcc-panel.js's eigen _lossChart - zelfde
  // assen, zelfde stippen-per-band, zelfde "nu"-lijn, maar met een vaste breedte in plaats van
  // this._chartWidth() (de dev-panel-cards zijn smaller dan vcc-panel.js's volle-breedte tabs).
  _lossChart(s, width = 320) {
    const L = s.learner || {}, sums = L.sums || {};
    const target = num(s.target) ?? 19, outNow = num(s.decision?.outdoor) ?? num(s.measurement?.outdoor_temperature);
    const bands = Object.entries(sums).filter(([k, v]) => k !== "none" && v && v[0] > 0).map(([k, [w, wq]]) => ({ b: Number(k), w, q: wq / w }));
    // V31, variant A (24-12): as-titels in de grafiek zelf, en de uitleg eronder is een legenda.
    // De stip groeit met het aantal periodes (lossDotRadius); weinig periodes = stippellijn-ring.
    const W = Math.max(260, Math.min(560, width)), H = 214, Lm = 56, R = 12, Tm = 10, B = 54;
    const plotBottom = H - B;
    const x0 = -6, x1 = 18, x = (v) => Lm + (v - x0) / (x1 - x0) * (W - Lm - R), y = (v) => Tm + (100 - Math.max(0, Math.min(100, v))) / 100 * (plotBottom - Tm);
    let g = "";
    for (let v = 0; v <= 100; v += 25) g += `<line x1="${Lm}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--vcc-line, #444)"/><text x="${Lm - 6}" y="${y(v) + 4}" text-anchor="end" style="font-size:11px" fill="currentColor" fill-opacity="0.7">${v}%</text>`;
    for (let v = -6; v <= 18; v += 6) g += `<text x="${x(v)}" y="${plotBottom + 14}" text-anchor="middle" style="font-size:11px" fill="currentColor" fill-opacity="0.7">${v}°</text>`;
    g += `<text x="${(Lm + W - R) / 2}" y="${plotBottom + 28}" text-anchor="middle" style="font-size:11px" fill="currentColor" fill-opacity="0.8">${esc(t("buitentemperatuur (°C)"))}</text>`;
    g += `<text transform="translate(14 ${(Tm + plotBottom) / 2}) rotate(-90)" text-anchor="middle" style="font-size:11px" fill="currentColor" fill-opacity="0.8">${esc(t("% van vol vermogen"))}</text>`;
    const stripY = plotBottom + 36;
    let cells = "";
    for (let b = -6; b < 18; b += 2) {
      const n = sums[String(b)]?.[0] || 0;
      const cx = (x(b) + x(b + 2)) / 2;
      cells += `<rect x="${x(b) + 1}" y="${stripY}" width="${x(b + 2) - x(b) - 2}" height="12" rx="2" fill="${n > 0.05 ? `color-mix(in srgb, var(--vcc-delivered) ${Math.round(Math.min(100, 25 + n * 12))}%, transparent)` : "var(--vcc-line, #444)"}"><title>${esc(T`${b} tot ${b + 2} °C buiten: ${fmt(n, 1)} periodes`)}</title></rect>`
        + `<text x="${cx}" y="${stripY + 9}" text-anchor="middle" style="font-size:9px" fill="currentColor" fill-opacity="0.85">${n >= 0.5 ? Math.round(n) : ""}</text>`;
    }
    const need = (q, v) => q * (target - v);
    const dots = bands.map((d) => {
      const few = fewPeriods(d.w), r = lossDotRadius(d.w);
      const ring = few ? `<circle cx="${x(d.b + 1)}" cy="${y(need(d.q, d.b + 1))}" r="${r + 3}" fill="none" stroke="var(--vcc-delivered)" stroke-dasharray="2 2"/>` : "";
      return `${ring}<circle cx="${x(d.b + 1)}" cy="${y(need(d.q, d.b + 1))}" r="${r}" fill="var(--vcc-delivered)" fill-opacity="${few ? 0.4 : 0.85}" stroke="var(--card-background-color, #1b1b1b)" stroke-width="1.5"><title>${esc(T`${d.b} tot ${d.b + 2} °C buiten: ${fmt(d.q, 2)} %/°C uit ${fmt(d.w, 1)} periodes`)}${few ? esc(t(" · weinig periodes")) : ""}</title></circle>`;
    }).join("");
    // De volle lijn is waar VCC mee rekent: per band van 2 °C een eigen verliesgetal, dus met
    // een trede op elke bandgrens (lossFactorUsed volgt Learner.base_power).
    let curve = "";
    for (let b = x0; b < x1; b += 2) {
      const q = lossFactorUsed(bands, b);
      for (let v = b; v <= b + 2; v += 0.5) curve += `${curve ? "L" : "M"}${x(v).toFixed(1)} ${y(need(q, v)).toFixed(1)}`;
    }
    const yNow = outNow === null ? 0 : y(need(lossFactorUsed(bands, outNow), outNow));
    const nowDot = outNow === null ? "" : `<line x1="${x(outNow)}" x2="${x(outNow)}" y1="${yNow}" y2="${y(0)}" stroke="var(--vcc-room)" stroke-dasharray="3 3"/>
      <circle cx="${x(outNow)}" cy="${yNow}" r="5" fill="var(--vcc-room)" stroke="var(--card-background-color, #1b1b1b)" stroke-width="1.5"/>`;
    return `<p class="sub">${T`Vermogen nodig om ${fmt(target, 1, " °C")} te houden, als deel van het volle vermogen, per buitentemperatuur (2 °C breed).`}</p>
      <svg width="100%" viewBox="0 0 ${W} ${H}" style="max-width:${W}px;display:block" role="img" aria-label="${esc(t("Vermogen nodig per buitentemperatuur"))}">${g}${cells}
        <path d="M${x(x0)} ${y(need(4, x0))}L${x(x1)} ${y(need(4, x1))}" stroke="var(--secondary-text-color, #999)" stroke-width="1.2" stroke-dasharray="2 4"/>
        <path d="${curve}" fill="none" stroke="var(--primary-text-color, #fff)" stroke-width="1.6"/>
        ${dots}${nowDot}</svg>
      ${lossLegend()}`;
  },

  // De vier Huis-grafieken als definitie (reeksen per paneel), gedeeld door het paneel
  // Grafieken en de kleine trends in de tabs CV en Tapwater (stap 5) - één definitie, zodat
  // de trend in CV precies dezelfde lijnen toont als de ketelgrafiek bij Grafieken.
  _houseChartDefs(ser) {
    const DEMAND_COLORS = ["#64b5f6", "#81c784", "#ffb74d", "#ba68c8", "#4db6ac", "#f06292", "#a1887f", "#90a4ae", "#dce775", "#e57373"];
    return [
      { id: "huis-buiten", title: t("Buiten en warmtevraag"), panels: [
        { height: 120, unit: "°C", label: t("Buitentemperatuur"), series: [
          { key: "h-outdoor", label: t("Buiten"), color: "var(--vcc-outdoor)", points: ser.outdoor, width: 2, unit: " °C" },
        ] },
        { height: 120, min: 0, max: 100, unit: "%", label: ser.cv?.length ? t("Vraag: ketel en ruimtes") : t("Vraag per ruimte"), series: [
          // De ketel vraagt ook zonder kraan of CV-thermostaat in VCC.
          ...(ser.cv?.length ? [{ key: "h-cv", label: t("CV (ketel)"), color: "var(--vcc-supply)", points: ser.cv, step: true, width: 2.5, unit: "%", digits: 0 }] : []),
          ...ser.demand.map((d, i) => (
            { key: `h-demand-${d.room}`, label: d.name, color: DEMAND_COLORS[i % DEMAND_COLORS.length], points: d.points, step: true, width: 1.5, unit: "%", digits: 0 }))] },
      ] },
      { id: "huis-energie", title: t("Energie"), panels: [
        { height: 110, min: 0, unit: "W", label: t("Stroom (P1)"), ystep: 0, series: [
          { key: "h-p1", label: t("Stroom (P1)"), color: "var(--vcc-power)", points: ser.p1, step: true, width: 1.6, unit: " W", digits: 0 },
        ] },
        { height: 110, min: 0, unit: "m³/h", label: t("Gas"), pad: 0.05, minSpan: 0.5, series: [
          { key: "h-gas", label: t("Gas"), color: "var(--vcc-gas)", points: ser.gas, step: true, width: 1.6, unit: " m³/h", digits: 2 },
        ] },
      ] },
      { id: "huis-ketel", title: t("Ketel"), panels: [
        { height: 130, unit: "°C", label: t("Aanvoer, retour en setpoint"), series: [
          { key: "h-supply", label: t("Aanvoer"), color: "var(--vcc-supply)", points: ser.supply, width: 2, unit: " °C" },
          { key: "h-return", label: t("Retour"), color: "var(--vcc-return)", points: ser.ret, width: 2, unit: " °C" },
          { key: "h-satsp", label: t("Setpoint (SAT)"), color: "var(--vcc-target)", points: ser.satSetpoint, step: true, dash: "6 4", width: 1.4, unit: " °C" },
        ] },
        { height: 80, min: 0, max: 100, unit: "%", label: t("Modulatie"), series: [
          { key: "h-mod", label: t("Modulatie"), color: "var(--vcc-mod)", points: ser.modulation, step: true, width: 1.5, unit: "%", digits: 0 },
        ] },
      ] },
      { id: "huis-tapwater", title: t("Tapwater"), panels: [
        { height: 100, min: 0, unit: "L/min", label: t("Debiet"), pad: 0.5, series: [
          { key: "h-flow", label: t("Debiet"), color: "var(--vcc-tap)", points: ser.flow, step: true, width: 1.6, unit: " L/min" },
        ] },
        { height: 100, min: 0, unit: "L", label: t("Tapwater vandaag"), pad: 1, series: [
          { key: "h-today", label: t("Tapwater vandaag"), color: "var(--vcc-tap-today)", points: ser.today, step: true, width: 1.6, unit: " L" },
        ] },
      ] },
    ];
  },

  // Eén grafiekkaart; id is de zoom-sleutel, zodat een trend apart zoomt van dezelfde grafiek
  // bij Grafieken.
  _houseChartCard(c, h, id = c.id) {
      const panels = c.panels.filter((p) => p.series.some((x) => x.points.length));
      if (!panels.length) return `<div class="sensor-device"><h5>${esc(c.title)}</h5><p class="sub">${t("Niets gekoppeld of nog geen metingen - koppel de sensoren bij Instellingen.")}</p></div>`;
      const view = this._chartView[id];
      const [t0, t1] = view ? viewBounds(view, h.t0, h.t1) : [h.t0, h.t1];
      const spec = { id, t0, t1, full0: h.t0, full1: h.t1, cw: this._cw(id), historyKey: HOUSE_HISTORY, captions: true,
        panels: panels.map((p) => ({ ...p, series: p.series.filter((x) => x.points.length) })) };
      this._chartSpecs[id] = spec;
      const navLine = spec.panels[0].series[0].points;
      return `<div class="sensor-device"><h5>${esc(c.title)}</h5>${this._zoomBar(spec)}${renderTimeChart(spec, this._hiddenSeries, renderNav(spec, navLine))}</div>`;
  },

  // Kleine trend (stap 5, bouwplan "klikgedrag"): de laatste 24 uur van de reeksen die bij dit
  // paneel horen, uit dezelfde Huis-geschiedenis als het paneel Grafieken.
  _houseTrend(chartId) {
    const h = this._houseHistory;
    if (!h || h.loading) return `<p class="sub">${t("Trend laden…")}</p>`;
    if (h.error) return `<p class="sub">${T`Niet beschikbaar: ${esc(h.error)}`}</p>`;
    const c = this._houseChartDefs(houseChartSeries(h.data, h.src)).find((x) => x.id === chartId);
    return c ? `<div class="house-trend">${this._houseChartCard({ ...c, title: t("Laatste 24 uur") }, h, `trend-${chartId}`)}</div>` : "";
  },

  // "Open in Home Assistant" voor de ruwe sensoren (stap 5): één knop per gekoppelde
  // entiteit, die HA's eigen venster opent - wat een klik op de kaart vroeger direct deed.
  _moreInfoChips(items) {
    const list = items.filter(([, id]) => id);
    if (!list.length) return "";
    return `<div class="moreinfo-row"><span class="sub">${t("Open in Home Assistant:")}</span>
      ${list.map(([label, id]) => `<button type="button" class="chip" data-more-info="${esc(id)}">${esc(label)}</button>`).join("")}</div>`;
  },

  // Paneel Grafieken op Huis: vier grafieken naast elkaar (gestapeld op smal), elk met eigen
  // zoom, in de kleuren van het schema (aanvoer rood, retour blauw, elektra paars, gas amber,
  // tapwater lichtblauw). Een grafiek zonder gekoppelde sensor zegt dat, in plaats van leeg
  // te blijven of iets te verzinnen.
  _houseChartsPanel() {
    const h = this._houseHistory;
    if (!h || h.loading) return `<p class="block-body sub">${t("Laden…")}</p>`;
    if (h.error) return `<p class="block-body sub">${T`Niet beschikbaar: ${esc(h.error)}`}</p>`;
    const ser = houseChartSeries(h.data, h.src);
    // Ketel- en tapwatergrafieken alleen als het huis die heeft (houseHeatKinds).
    const kinds = houseHeatKinds(this._house, this._rooms);
    const charts = this._houseChartDefs(ser).filter((c) => (c.id !== "huis-ketel" || kinds.cv) && (c.id !== "huis-tapwater" || kinds.hotWater));
    const cards = charts.map((c) => this._houseChartCard(c, h)).join("");
    return `<div class="block-body">
        <p class="sub">${t("De laatste 24 uur van wat bij Instellingen gekoppeld is. Sleep over een grafiek om in te zoomen; klik op een naam in de legenda om die lijn te verbergen.")}</p>
        <div class="device-cols">${cards}</div>
      </div>`;
  },

};
