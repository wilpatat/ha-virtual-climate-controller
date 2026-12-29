// Vermogentest (eigenaar, 2026-12-28): meet het vermogen van een elektrisch apparaat of een Euroms.
// De pagina "VCC vermogentest": apparaat kiezen (per ruimte of zoeken), meten en de uitkomst. Het paneel
// zet in <slot name="control"> de bedienkaart van het gekozen apparaat. Alleen voor de beheerder.
// De teksten komen uit panel/common.js (t()).
import { T, backendText, t } from "./panel/common.js";
import { FIELD_CSS } from "./vcc-fields.js";

const DOMAIN = "virtual_climate_controller";
const STAND_LABEL = { low: "laag", medium: "midden", high: "hoog" };
// Ronde stappen voor de assen van de grafiek.
export function niceStep(range, steps, choices) {
  return choices.find((c) => range / c <= steps) ?? choices[choices.length - 1];
}

// De grenzen van de watt-as: ronde getallen, met ook de verwachte vensters in beeld.
export function wattScale(values) {
  let lo = Math.min(...values), hi = Math.max(...values);
  if (hi - lo < 100) { const mid = (hi + lo) / 2; lo = mid - 50; hi = mid + 50; }
  const step = niceStep(hi - lo, 5, [20, 50, 100, 200, 250, 500, 1000, 2000, 5000]);
  return { lo: Math.floor(lo / step) * step, hi: Math.ceil(hi / step) * step, step };
}

// Het zichtbare stuk van de tijdas (in seconden): alles, of waarop is ingezoomd (minstens 10 s).
export function clampView(view, tMax) {
  if (!view) return [0, tMax];
  const span = Math.min(tMax, Math.max(10, view[1] - view[0]));
  const from = Math.min(Math.max(0, view[0]), tMax - span);
  return [from, from + span];
}

// Factor < 1 zoomt in, > 1 uit; helemaal uit is weer null (alles).
export function zoomView(view, tMax, factor) {
  const [a, b] = clampView(view, tMax);
  const mid = (a + b) / 2, span = (b - a) * factor;
  return span >= tMax ? null : clampView([mid - span / 2, mid + span / 2], tMax);
}

export function panView(view, tMax, share) {
  const [a, b] = clampView(view, tMax);
  const step = (b - a) * share;
  return clampView([a + step, b + step], tMax);
}

// Een hogere stand hoort meer te trekken. Trekt hij niet minstens 10% meer dan de lagere, dan klopt de stand
// waarschijnlijk niet. `rows`: [{stand, watts}]. Geeft de paren [hoger, lager] die niet kloppen.
export function standOrderProblems(rows) {
  const order = ["low", "medium", "high"];
  const measured = order.map((s) => rows.find((r) => r.stand === s && r.watts != null)).filter(Boolean);
  return measured.slice(1).flatMap((r, i) => (r.watts < measured[i].watts * 1.1 ? [[r.stand, measured[i].stand]] : []));
}

// Waarom de betrouwbaarheid is wat hij is, in gewone woorden.
export function whyReliability(r) {
  if (r.watts == null || !r.cycles) return "";
  const parts = [r.cycles === 1 ? t("1 cyclus telt mee") : T`${r.cycles} cycli tellen mee`];
  if (r.spread_pct != null) parts.push(T`onderling ${Math.round(r.spread_pct)}% verschil`);
  if (r.flat_pct != null) parts.push(T`tijdens Aan ${Math.round(r.flat_pct)}% van de tijd vlak`);
  if (r.stand_other?.length) parts.push(t("het apparaat meldde ook een andere stand"));
  return `${t("Betrouwbaarheid")} ${t(r.reliability)}: ${parts.join(", ")}. ${t("Voor een hoge betrouwbaarheid zijn 3 cycli nodig, hooguit 10% verschil en 85% vlak.")}`;
}

// Welke instelling hoort bij een gemeten stand, en met welke waarde. Laag en Midden zijn percentages van Hoog.
// `null` als het niet kan: geen geldig getal, of Laag/Midden zonder vermogen op Hoog.
// Knipsels die elkaar raken of overlappen worden er één, in volgorde van tijd.
export function mergeCuts(cuts) {
  const out = [];
  for (const [from, to] of [...cuts].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}

// Een nieuw blok met basisverbruik vervangt de blokken die het raakt.
export function setBase(bases, block) {
  return [...(bases || []).filter(([from, to]) => to <= block[0] || from >= block[1]), block].sort((a, b) => a[0] - b[0]);
}

// Voor de schaal van de grafiek: een piek van vóór de eerste of na de laatste aan-fase (de andere kachels
// gaan uit of weer aan) mag de meting niet platdrukken; de lijn loopt dan gewoon de grafiek uit.
export function scaleWatts(series, from, to = Infinity, others = []) {
  const core = (p) => from === undefined || (p[0] >= from && p[0] <= to);
  const top = Math.max(...series.filter(core).map((p) => p[1]), ...others, 0) * 1.2;
  return [...series.filter((p) => core(p) || !top || p[1] <= top).map((p) => p[1]), ...others];
}

// Laag en Midden worden als percentage van Hoog bewaard. Is Hoog gemeten maar nog niet overgenomen, dan
// klopt dat percentage straks niet meer: eerst Hoog overnemen.
export function highFirst(measuredHigh, high) {
  return Number(measuredHigh) > 0 && Math.abs(Number(measuredHigh) - Number(high || 0)) >= 1;
}

export function takeValue(kind, stand, watts, high) {
  if (!Number.isFinite(watts) || watts <= 0) return null;
  if (kind === "electric" || !stand || stand === "high") return ["power_high_watts", Math.round(watts)];
  if (!high) return null;
  return [stand === "low" ? "power_low" : "power_medium", Math.round((watts / high) * 100)];
}

// De toelichting van de meting komt als Nederlandse zin(nen) uit de backend; hier per zin vertaald.
export function noteText(note) {
  const left = /^(.*?) (\d+) cyclus(?:sen)? weggelaten: (.*)$/.exec(String(note || ""));
  if (!left) return backendText(note || "");
  const [, head, count, why] = left;
  return `${backendText(head)} ${T`Weggelaten cycli: ${count}.`} ${backendText(why)}`;
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

class VccPowerTest extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    // devices: de apparaten; pick: het apparaat dat getoond wordt; stand: de gekozen stand per apparaat;
    // status: de laatste meting per apparaat (van de backend); results: de uitkomst per gemeten stand
    // (voor de balken; blijft staan tot de pagina wordt herladen); dur: de ingevulde waarden (blijven staan).
    this._s = { devices: [], pick: null, stand: {}, status: {}, results: {}, dur: { cycles: 3, on: 30, off: 30, restore: 5 }, // terugzetten per 5 s, tegen een stroompiek
      isolate: true, room: "", search: "", loaded: false, error: null,
      plate: {}, margin: 25, // typeplaatje per apparaat (W op Hoog) en de marge van het venster
      view: {}, drag: "zoom", // ingezoomd stuk per apparaat, en wat slepen in de grafiek doet
      adjust: {} }; // met de hand bijgesteld eindresultaat per apparaat en stand (W)
    this._timer = null;
  }

  // Het paneel verplaatst dit element bij elke tekening; het hertekent zichzelf dan niet,
  // zodat een invoerveld of een lopende meting niet verloren gaat.
  connectedCallback() {
    if (!this.shadowRoot.innerHTML) this._render();
    if (typeof ResizeObserver !== "undefined" && !this._resize) {
      this._resize = new ResizeObserver(() => this._fitChart());
      this._resize.observe(this);
    }
  }

  // Past de tekening niet (meer) bij de breedte op het scherm (venster gedraaid of groter), teken dan opnieuw.
  _fitChart() {
    const svg = this.shadowRoot?.querySelector?.("svg[data-plot]");
    const width = Math.round(svg?.getBoundingClientRect?.().width || 0);
    if (width < 200 || Math.abs(width - (this._chartWidth || 640)) < 4) return;
    this._chartWidth = width;
    this._render();
  }

  // Het paneel geeft elke keer de nieuwste hass-verbinding door; alleen de eerste keer laden we.
  set hass(h) {
    const first = !this._hass;
    this._hass = h;
    if (first) this._load();
  }

  // Welk apparaat gekozen is en of er nu gemeten wordt; het paneel zet hierbij de bedienkaart.
  get selection() {
    const id = this._s.pick;
    return { entryId: id, busy: this._s.status[id]?.status === "bezig" };
  }

  // De apparaten die bij de gekozen ruimte en de zoektekst horen.
  _matches() {
    const words = this._s.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return this._s.devices.filter((d) => (!this._s.room || (d.room || "-") === this._s.room)
      && words.every((w) => `${d.name} ${d.room || ""}`.toLowerCase().includes(w)));
  }

  _roomOptions() {
    const names = [...new Set(this._s.devices.map((d) => d.room || "-"))].sort((a, b) => a.localeCompare(b));
    const count = (name) => this._s.devices.filter((d) => (d.room || "-") === name).length;
    return `<option value="">${t("Alle ruimtes")} (${this._s.devices.length})</option>`
      + names.map((n) => `<option value="${esc(n)}"${n === this._s.room ? " selected" : ""}>${esc(n === "-" ? t("Zonder ruimte") : n)} (${count(n)})</option>`).join("");
  }

  // De keuzelijst, per ruimte gegroepeerd. Valt het gekozen apparaat buiten de zoektekst, dan staat
  // bovenaan hoeveel er gevonden zijn, zodat de keuze niet ongemerkt verspringt.
  _deviceOptions() {
    const found = this._matches();
    const groups = new Map();
    for (const d of found) {
      const name = d.room || t("Zonder ruimte");
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(d);
    }
    const hint = !this._s.loaded || found.some((d) => d.entry_id === this._s.pick) ? ""
      : `<option value="" selected disabled>${found.length} ${t("gevonden, kies een apparaat")}</option>`;
    return hint + [...groups.keys()].sort((a, b) => a.localeCompare(b)).map((name) => `<optgroup label="${esc(name)}">${groups.get(name)
      .map((d) => `<option value="${esc(d.entry_id)}"${d.entry_id === this._s.pick ? " selected" : ""}>${esc(d.name)}</option>`).join("")}</optgroup>`).join("");
  }

  _call(payload) {
    return this._hass.callWS(payload);
  }

  async _load() {
    try {
      const res = await this._call({ type: `${DOMAIN}/panel/power_learn/devices` });
      this._s.devices = res.devices || [];
      if (res.running) this._s.pick = res.running;  // een lopende meting staat altijd voor
      if (!this._s.pick && this._s.devices.length) this._s.pick = this._s.devices[0].entry_id;
      this._s.loaded = true;
      this._s.error = null;
    } catch (err) {
      this._s.error = backendText(err?.message || String(err));
    }
    await this._refresh();
  }

  _device() {
    return this._s.devices.find((d) => d.entry_id === this._s.pick);
  }

  // De gekozen stand van een Euroms; standaard de eerste die het apparaat heeft.
  // Vermogen op Hoog volgens het typeplaatje: alleen wat hier is ingevuld. Niet vanzelf uit de instelling:
  // die wil je juist meten, en een verkeerde waarde zou goede cycli wegfilteren.
  _plate(device) {
    return this._s.plate[device?.entry_id] ?? "";
  }

  _currentStand() {
    const d = this._device();
    if (!d || d.kind !== "stage" || !d.stands.length) return null;
    const chosen = this._s.stand[d.entry_id];
    return d.stands.includes(chosen) ? chosen : d.stands[0];
  }

  async _refresh() {
    clearTimeout(this._timer);
    const id = this._s.pick;
    if (id) {
      try {
        this._s.status[id] = await this._call({ type: `${DOMAIN}/panel/power_learn/status`, entry_id: id });
      } catch (err) {
        this._s.error = backendText(err?.message || String(err));
      }
    }
    this._remember(id);
    this._render();
    // Bij een lopende meting elke 2 seconden verversen, zodat de voortgang en de grafiek meelopen.
    if (this._s.status[id]?.status === "bezig") this._timer = setTimeout(() => this._refresh(), 2000);
  }

  // Per aan-fase: het gemeten verschil in W, en of die meetelt. Met het vinkje kiest de gebruiker zelf.
  _cycleList(result, busy) {
    const watts = result.cycle_watts || [];
    if (!watts.length) return "";
    const kept = result.cycle_kept || [];
    const chosen = result.cycle_chosen || [];
    const flat = result.cycle_flat || [];
    const start = result.cycle_start || [];
    const end = result.cycle_end || [];
    const rows = watts.map((w, i) => {
      const off = kept[i] === false;
      const style = off ? ' style="opacity: 0.6"' : "";
      const span = `${t("aan van")} ${Math.round(start[i] || 0)} ${t("tot")} ${Math.round(end[i] || 0)} s`;
      let verdict = off ? (result.window ? t("niet meegeteld: buiten het verwachte venster")
        : t("niet meegeteld: week sterk af van de andere cycli, waarschijnlijk schakelde er een ander apparaat mee")) : t("meegeteld");
      if (chosen[i]) verdict = off ? t("door jou uitgezet") : t("door jou aangezet");
      const moment = Math.round(((start[i] || 0) + (end[i] || 0)) * 5) / 10;
      const steady = flat[i] != null ? ` · ${T`${Math.round(flat[i])}% vlak`}` : "";
      return `<li${style}><label><input type="checkbox" data-cycle="${moment}"${off ? "" : " checked"}${busy ? " disabled" : ""}>
        <span><b>${t("Cyclus")} ${i + 1}</b> (${span}): <b>${Math.round(w)} W</b>${steady} · <span class="sub">${verdict}</span></span></label></li>`;
    }).join("");
    return `<p class="sub">${t("Per cyclus")}</p><ul class="cycles">${rows}</ul>`;
  }

  // Onthoud de uitkomst per gemeten stand, zodat de uitkomst alle standen naast elkaar toont.
  _remember(id) {
    const results = this._s.status[id]?.results;
    if (!id || !results) return;
    this._s.results[id] = this._s.results[id] || {};
    for (const [key, r] of Object.entries(results)) {
      this._s.results[id][key] = { stand: key === "aan" ? null : key, watts: r.watts, reliability: r.reliability };
    }
  }

  // Een horizontale balk per gemeten stand. Geen optelsom: een kachel trekt nooit alle standen tegelijk.
  // De schaal is het typeplaatje, of anders de hoogste gemeten stand.
  _bars(id) {
    const rows = Object.values(this._s.results[id] || {});
    if (!rows.length) return "";
    const RELIABILITY = { hoog: t("hoog"), midden: t("midden"), laag: t("laag"), "niet meetbaar": t("niet meetbaar") };
    const max = Math.max(Number(this._plate(this._device())) || 0, ...rows.map((r) => r.watts ?? 0), 1);
    return rows.map((r) => {
      const pct = r.watts == null ? 0 : Math.max(2, Math.min(100, Math.round((r.watts / max) * 100)));
      const value = r.watts == null ? t("niet meetbaar") : `${Math.round(r.watts)} W`;
      const rel = r.watts != null && r.reliability ? `<span class="bar-rel">${t("betrouwbaarheid")} ${esc(RELIABILITY[r.reliability] ?? r.reliability)}</span>` : "";
      return `<div class="bar-row">
          <span class="bar-label">${esc(r.stand ? t(STAND_LABEL[r.stand] || r.stand) : t("Aan"))}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
          <span class="bar-value"><b>${esc(value)}</b>${rel}</span>
        </div>`;
    }).join("");
  }

  async _pick(id) {
    this._s.pick = id;
    this._s.error = null;
    await this._refresh();
  }

  _chooseStand(stand) {
    this._s.stand[this._s.pick] = stand;
    this._render();
  }

  // Start een meting. De test zet het apparaat zelf op Uit en daarna weer terug op Automatisch (in de backend).
  async _start(mode, stands = null) {
    const id = this._s.pick;
    this._s.view[id] = null;
    for (const key of Object.keys(this._s.adjust)) if (key.startsWith(`${id}|`)) delete this._s.adjust[key];
    const body = { type: `${DOMAIN}/panel/power_learn/start`, entry_id: id, mode, stand: stands ? stands[0] : this._currentStand() ?? "" };
    if (stands) body.stands = stands;
    if (mode === "auto") {
      body.cycles = this._s.dur.cycles;
      body.on_seconds = this._s.dur.on;
      body.off_seconds = this._s.dur.off;
    }
    // Met "isolate" zet de test de andere kachels uit en zet ze daarna in stappen terug (elke "restore_step" seconden).
    body.isolate = this._s.isolate;
    body.restore_step = this._s.dur.restore;
    body.nameplate_watts = Number(this._plate(this._device())) || 0;
    body.margin_pct = this._s.margin;
    try {
      this._s.status[id] = await this._call(body);
      this._s.error = null;
    } catch (err) {
      this._s.error = backendText(err?.message || String(err));
    }
    await this._refresh();
  }

  async _switch(on) {
    try {
      this._s.status[this._s.pick] = await this._call({ type: `${DOMAIN}/panel/power_learn/switch`, entry_id: this._s.pick, on });
    } catch (err) {
      this._s.error = backendText(err?.message || String(err));
    }
    await this._refresh();
  }

  // Alle standen van een Euroms na elkaar meten. De backend doet de hele reeks: de andere kachels gaan
  // één keer uit en komen na de laatste stand één keer terug, ook als de pagina intussen dicht is.
  async _runAll() {
    const device = this._device();
    if (!device || device.kind !== "stage") return;
    await this._start("auto", device.stands);
  }

  async _stop() {
    try {
      await this._call({ type: `${DOMAIN}/panel/power_learn/stop`, entry_id: this._s.pick });
    } catch (err) {
      this._s.error = backendText(err?.message || String(err));
    }
    await this._refresh();
  }

  // De vermogensinstellingen van het apparaat, met de gemeten waarden als knop om over te nemen.
  // Laag en Midden zijn percentages van Hoog, dus een gemeten Laag of Midden wordt daarnaar omgerekend.
  _settingsCard(device, id, busy = false) {
    const v = device.settings || {};
    const high = v.power_high_watts ? Number(v.power_high_watts) : 0;
    const rows = [];
    if (device.kind === "stage") {
      for (const [key, label] of [["power_low", "Vermogen op Laag"], ["power_medium", "Vermogen op Midden"]]) {
        if (v[key] != null) {
          const watts = high ? ` · ${Math.round((high * v[key]) / 100)} W` : "";
          rows.push(`<div class="set-row"><span>${t(label)}</span><b>${Math.round(v[key])} %${watts}</b></div>`);
        }
      }
    }
    // Onder Laag en Midden: dezelfde volgorde als de standknoppen.
    rows.push(`<div class="set-row"><span>${t("Vermogen op Hoog")}</span><b>${high ? `${Math.round(high)} W` : t("niet ingesteld")}</b></div>`);
    const measured = Object.values(this._s.results[id] || {}).filter((r) => r.watts != null);
    // Per gemeten stand een veld met de uitkomst (na het wegknippen): met de hand bij te stellen vóór het overnemen.
    const top = measured.find((r) => r.stand === "high");
    const wait = device.kind === "stage" && !!top && highFirst(this._s.adjust[`${id}|high`] ?? Math.round(top.watts), high);
    const takes = measured.map((r) => {
      const stand = r.stand || "";
      const value = this._s.adjust[`${id}|${stand}`] ?? Math.round(r.watts);
      const later = wait && stand !== "" && stand !== "high";
      const taken = takeValue(device.kind, r.stand, Number(value), high);
      if (!taken && device.kind === "stage" && r.stand && r.stand !== "high" && !high) return "";
      const name = device.kind === "stage" && r.stand ? t(STAND_LABEL[r.stand] || r.stand) : t("Hoog");
      const share = taken && taken[0] !== "power_high_watts" ? ` (${taken[1]} %)` : "";
      // Tijdens een meting staat alles vast, ook het overnemen van een al gemeten stand.
      return `<div class="take-row">
          <label>${esc(name)} (W)<input type="number" min="1" max="10000" step="10" value="${esc(value)}" data-adjust="${esc(stand)}"${busy ? " disabled" : ""}></label>
          <button type="button" class="chip" data-take="${esc(stand)}"${taken && !busy && !later ? "" : " disabled"}>${t("Neem over als")} ${esc(name)}${share}</button>
        </div>`;
    }).join("");
    let hint = "";
    if (wait && measured.length > 1) hint = `<p class="sub">${t("Neem eerst Hoog over: Laag en Midden worden als percentage van Hoog bewaard.")}</p>`;
    else if (!measured.length) hint = `<p class="sub">${t("Meet eerst een stand om over te nemen.")}</p>`;
    else if (device.kind === "stage" && !high) hint = `<p class="sub">${t("Stel eerst Vermogen op Hoog in")}</p>`;
    return `<div class="card"><h2>${t("Vermogensinstellingen")}</h2>${rows.join("")}${takes ? `<p class="sub">${t("De gemeten waarde staat ingevuld; stel hem nog bij als je het beter weet en neem hem dan over.")}</p>${takes}` : ""}${hint}</div>`;
  }

  // Een gemeten waarde overnemen als instelling van het apparaat; daarna de instellingen opnieuw laden.
  async _take(key, value) {
    try {
      await this._call({ type: `${DOMAIN}/panel/set_value`, entry_id: this._s.pick, key, value });
      const res = await this._call({ type: `${DOMAIN}/panel/power_learn/devices` });
      this._s.devices = res.devices || [];
      this._s.error = null;
    } catch (err) {
      this._s.error = backendText(err?.message || String(err));
    }
    this._render();
  }

  // Grafiek: het huisverbruik (P1) door de tijd. Oranje: het apparaat aan, verschoven met de vertraging van
  // de meter. Per cyclus de gemeten waarde als streep, en het verwachte venster als gestippeld kader.
  _chart(series, phases, results, cuts = [], view = null, bases = []) {
    if (!series.length) return "";
    const measured = Object.entries(results || {}).flatMap(([key, r]) => (r.cycle_watts || []).map((w, i) => ({
      stand: key === "aan" ? null : key, lag: r.lag_s || 0, from: (r.cycle_start || [])[i], to: (r.cycle_end || [])[i],
      base: (r.cycle_base || [])[i], watts: w, kept: (r.cycle_kept || [])[i] !== false, window: r.window,
    }))).filter((c) => c.base != null);
    const lagOf = (stand) => results?.[stand || "aan"]?.lag_s || 0;
    const tMax = Math.max(...series.map((p) => p[0]), 1);
    // Getekend op de breedte die er echt is: dan blijven tekst en lijnen op elk scherm even groot.
    const W = this._chartWidth || 640, H = 260, pad = { l: 58, r: 12, t: 22, b: 28 };
    const [a, b] = clampView(view, tMax);
    // De watt-as volgt wat in beeld is: ingezoomd op een rustig stuk zie je de kleine schommelingen.
    const shown = series.filter((p) => p[0] >= a && p[0] <= b);
    const inView = measured.filter((c) => c.to + c.lag >= a && c.from + c.lag <= b);
    // Ingezoomd telt alles wat in beeld is; in het hele beeld niet de piek van vóór de eerste aan-fase.
    const firstOn = view ? undefined : phases.find((p) => p[1])?.[0];
    const last = phases[phases.length - 1];
    const scale = wattScale(scaleWatts(shown.length ? shown : series, firstOn, last && !last[1] ? last[0] + 2 : undefined, [
      ...(bases.length ? [0, ...bases.map((b) => b[2])] : []),
      ...inView.flatMap((c) => [c.base + c.watts, ...(c.window ? [c.base + c.window[0], c.base + c.window[1]] : [])])]));
    const x = (sec) => pad.l + ((sec - a) / (b - a)) * (W - pad.l - pad.r);
    const y = (w) => pad.t + (1 - (w - scale.lo) / (scale.hi - scale.lo)) * (H - pad.t - pad.b);
    const text = (tx, ty, value, anchor = "middle", color = "var(--secondary-text-color)") =>
      `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" font-size="11" text-anchor="${anchor}" style="fill: ${color}">${esc(value)}</text>`;
    let grid = "";
    for (let w = scale.lo; w <= scale.hi; w += scale.step) {
      grid += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(w)}" y2="${y(w)}" style="stroke: var(--line)"/>${text(pad.l - 6, y(w) + 4, `${w} W`, "end")}`;
    }
    const tick = niceStep(b - a, Math.round(W / 70), [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600]);
    for (let sec = Math.ceil(a / tick) * tick; sec <= b; sec += tick) grid += text(x(sec), H - 8, `${sec} s`);
    const shades = phases.map(([t0, on, stand], i) => {
      if (!on) return "";
      const lag = lagOf(stand);
      const t1 = i + 1 < phases.length ? phases[i + 1][0] : tMax;
      const left = x(t0 + lag), width = Math.max(0, x(t1 + lag) - left);
      const name = stand && width > 34 ? text(left + width / 2, pad.t - 8, t(STAND_LABEL[stand] || stand)) : "";
      return `<rect x="${left.toFixed(1)}" y="${pad.t}" width="${width.toFixed(1)}" height="${H - pad.t - pad.b}" fill="#f59e0b" opacity="0.18"/>${name}`;
    }).join("");
    const marks = measured.map((c) => {
      const left = x(c.from + c.lag), width = Math.max(2, x(c.to + c.lag) - left);
      const under = `<rect x="${left.toFixed(1)}" y="${y(c.base).toFixed(1)}" width="${width.toFixed(1)}" height="${Math.max(0, H - pad.b - y(c.base)).toFixed(1)}" style="fill: var(--primary-text-color)" opacity="0.12"/>`;
      const band = under + (c.window
        ? `<rect x="${left.toFixed(1)}" y="${y(c.base + c.window[1]).toFixed(1)}" width="${width.toFixed(1)}" height="${Math.max(1, y(c.base + c.window[0]) - y(c.base + c.window[1])).toFixed(1)}" fill="url(#hatch)" stroke="var(--green)" stroke-dasharray="4 3"/>`
        : "");
      const level = y(c.base + c.watts);
      return `${band}<line x1="${left.toFixed(1)}" x2="${(left + width).toFixed(1)}" y1="${level.toFixed(1)}" y2="${level.toFixed(1)}" stroke="var(--primary-text-color)" stroke-width="2"${c.kept ? "" : ' stroke-dasharray="3 3"'}/>${width > 30 ? text(left + width / 2, level - 5, `${Math.round(c.watts)} W`, "middle", "var(--primary-text-color)") : ""}`;
    }).join("");
    const line = series.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
    // De weggeknipte stukken: grijs over de grafiek.
    const removed = cuts.map(([from, to]) => `<rect x="${x(from).toFixed(1)}" y="${pad.t}" width="${Math.max(1, x(to) - x(from)).toFixed(1)}" height="${H - pad.t - pad.b}" style="fill: var(--primary-text-color)" opacity="0.22"/>`).join("");
    // De aangewezen blokken basisverbruik: van 0 tot die hoogte telt niet mee.
    const floor = bases.map(([from, to, watts]) => {
      const left = x(from), width = Math.max(2, x(to) - left), top = y(watts);
      return `<rect x="${left.toFixed(1)}" y="${top.toFixed(1)}" width="${width.toFixed(1)}" height="${Math.max(1, H - pad.b - top).toFixed(1)}" style="fill: var(--primary-text-color)" opacity="0.18"/><line x1="${left.toFixed(1)}" x2="${(left + width).toFixed(1)}" y1="${top.toFixed(1)}" y2="${top.toFixed(1)}" style="stroke: var(--primary-text-color)" stroke-width="1.5" stroke-dasharray="5 3"/>${width > 40 ? text(left + width / 2, top - 4, `${Math.round(watts)} W`) : ""}`;
    }).join("");
    const lag = Math.max(0, ...Object.values(results || {}).map((r) => r.lag_s || 0));
    const legend = [`<span style="color: var(--power)">■</span> ${t("Huisverbruik (P1-meter)")}`,
      `<span style="color:#f59e0b">■</span> ${t("Apparaat aan")}`];
    if (measured.length) legend.push(`<span>―</span> ${t("Gemeten per cyclus")}`,
      `<span style="opacity:.5">■</span> ${t("Basisverbruik (telt niet mee)")}`);
    if (measured.some((c) => c.window)) legend.push(`<span style="color: var(--green)">▨</span> ${t("Verwacht venster")}`);
    const late = lag ? `<p class="sub">${T`De meter loopt ongeveer ${lag} s achter op het schakelen; daar is in de uitkomst en de grafiek rekening mee gehouden.`}</p>` : "";
    return `<svg class="plot" data-plot data-a="${a}" data-b="${b}" data-w="${W}" data-l="${pad.l}" data-r="${W - pad.r}" data-top="${pad.t}" data-height="${H - pad.t - pad.b}" data-lo="${scale.lo}" data-hi="${scale.hi}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t("Grafiek van het huisverbruik"))}">
        <defs><clipPath id="plot"><rect x="${pad.l}" y="0" width="${W - pad.l - pad.r}" height="${H - pad.b}"/></clipPath>
          <pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" style="stroke: var(--green)" stroke-width="2" opacity="0.55"/></pattern></defs>
        ${grid}
        <g clip-path="url(#plot)">${shades}<polyline points="${line}" fill="none" style="stroke: var(--power)" stroke-width="2"/>${marks}${removed}${floor}</g>
      </svg>
      <p class="sub">${legend.join(" · ")}</p>${late}`;
  }

  // Boven de grafiek: wat slepen doet, zoomen en schuiven. Eronder: de weggeknipte stukken, terug te zetten.
  _chartTools(st, id) {
    const running = st.status === "bezig";
    const zoomed = !!this._s.view[id];
    const nav = (key, label, title, off = false) => `<button type="button" class="chip" data-zoom="${key}" title="${esc(title)}" aria-label="${esc(title)}"${off ? " disabled" : ""}>${label}</button>`;
    const mode = (key, label) => `<button type="button" class="chip${this._s.drag === key ? " on" : ""}" data-drag="${key}">${label}</button>`;
    return `<div class="chips">${running ? "" : `${mode("zoom", t("Slepen: inzoomen"))}${mode("cut", t("Slepen: wegknippen"))}${mode("base", t("Slepen: basisverbruik"))}`}
        ${nav("in", "+", t("Inzoomen"))}${nav("out", "−", t("Uitzoomen"), !zoomed)}${nav("left", "&lt;", t("Eerder"), !zoomed)}${nav("right", "&gt;", t("Later"), !zoomed)}${nav("all", t("Alles"), t("Alles tonen"), !zoomed)}</div>
      <p class="sub">${running ? t("Na de meting kun je stukken wegknippen.") : this._s.drag === "cut"
    ? t("Sleep over een stuk dat niet klopt (er ging bijvoorbeeld een koelkast aan); de uitkomst rekent meteen opnieuw.")
    : this._s.drag === "base" ? t("Sleep over een blok en laat los op de hoogte van het verbruik zonder dit apparaat. Een tik geldt voor die ene cyclus.")
    : t("Sleep over de grafiek om in te zoomen")}</p>`;
  }

  _cutList(st) {
    const cuts = st.cuts || [];
    const choices = st.choices || [];
    const floor = (st.bases || []).map(([from, to, watts], i) => `<button type="button" class="chip" data-unbase="${i}">${T`Basis ${Math.round(watts)} W van ${Math.round(from)} tot ${Math.round(to)} s`} ✕</button>`).join("");
    if (!cuts.length && !choices.length && !floor) return "";
    const items = cuts.map(([from, to], i) => `<button type="button" class="chip" data-uncut="${i}">${T`Geknipt ${Math.round(from)} tot ${Math.round(to)} s`} ✕</button>`).join("");
    return `<div class="chips">${items}${floor}<button type="button" class="chip" data-reset="1">${t("Alles terugzetten")}</button></div>`;
  }

  // Na de meting opnieuw laten rekenen (in de backend, met dezelfde regels als de meting zelf).
  async _recalc(cuts, choices, bases = this._s.status[this._s.pick]?.bases || []) {
    const id = this._s.pick;
    try {
      this._s.status[id] = await this._call({ type: `${DOMAIN}/panel/power_learn/recalc`, entry_id: id, cuts, choices, bases });
      for (const key of Object.keys(this._s.adjust)) if (key.startsWith(`${id}|`)) delete this._s.adjust[key];
      this._s.error = null;
    } catch (err) {
      this._s.error = backendText(err?.message || String(err));
    }
    this._remember(id);
    this._render();
  }

  // Basisverbruik voor een blok: het gesleepte stuk, of bij een tik de aan-fase onder (of het dichtst bij) de aanwijzer.
  _setBase(from, to, watts) {
    const st = this._s.status[this._s.pick] || {};
    if (st.status === "bezig") return;
    if (from === to) {
      const phases = st.phases || [];
      const blocks = phases.map(([t0, on, stand], i) => {
        const lag = st.results?.[stand || "aan"]?.lag_s || 0;
        const t1 = i + 1 < phases.length ? phases[i + 1][0] : t0;
        return on ? [t0 + lag, t1 + lag] : null;
      }).filter(Boolean);
      const gap = ([a, b]) => Math.max(a - from, from - b, 0);
      const hit = blocks.sort((p, q) => gap(p) - gap(q))[0];
      if (!hit) return;
      [from, to] = hit;
    }
    const round = (v) => Math.max(0, Math.round(v * 10) / 10);
    this._recalc(st.cuts || [], st.choices || [], setBase(st.bases, [round(from), round(to), Math.max(0, Math.round(watts))]));
  }

  _dragged(from, to) {
    const st = this._s.status[this._s.pick] || {};
    if (this._s.drag === "cut" && st.status !== "bezig") {
      this._recalc(mergeCuts([...(st.cuts || []), [Math.round(from * 10) / 10, Math.round(to * 10) / 10]]), st.choices || []);
      return;
    }
    this._s.view[this._s.pick] = [from, to];
    this._render();
  }

  // Slepen over de grafiek (muis, pen of vinger): een vlak tekenen en de seconden eronder doorgeven.
  _wireDrag(svg) {
    const at = (ev) => {
      const box = svg.getBoundingClientRect();
      const d = svg.dataset;
      const vx = ((ev.clientX - box.left) / box.width) * Number(d.w);
      const x = Math.min(Number(d.r), Math.max(Number(d.l), vx));
      const share = (x - Number(d.l)) / (Number(d.r) - Number(d.l));
      // De hoogte onder de aanwijzer, voor het basisverbruik (viewBox en scherm hebben dezelfde verhouding).
      const vy = ((ev.clientY - box.top) / box.width) * Number(d.w);
      const y = Math.min(Number(d.top) + Number(d.height), Math.max(Number(d.top), vy));
      const up = (Number(d.top) + Number(d.height) - y) / Number(d.height);
      return { x, y, sec: Number(d.a) + share * (Number(d.b) - Number(d.a)), watts: Number(d.lo) + up * (Number(d.hi) - Number(d.lo)) };
    };
    let start = null, mark = null;
    // Basisverbruik: een blok van het beginpunt tot de aanwijzer, van onderaan tot de hoogte van de aanwijzer.
    const level = (p) => ({ x: Math.min(start.x, p.x), y: p.y, width: Math.max(2, Math.abs(p.x - start.x)),
      height: Number(svg.dataset.top) + Number(svg.dataset.height) - p.y });
    svg.addEventListener("pointerdown", (ev) => {
      if (ev.button > 0) return;
      start = at(ev);
      svg.setPointerCapture?.(ev.pointerId);
      mark = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      const area = this._s.drag === "base" ? level(start) : { x: start.x, y: svg.dataset.top, width: 0, height: svg.dataset.height };
      for (const [key, value] of Object.entries({ ...area, class: "drag" })) mark.setAttribute(key, value);
      svg.appendChild(mark);
    });
    svg.addEventListener("pointermove", (ev) => {
      if (!start) return;
      const now = at(ev);
      if (this._s.drag === "base") {
        for (const [key, value] of Object.entries(level(now))) mark.setAttribute(key, value);
        return;
      }
      mark.setAttribute("x", Math.min(start.x, now.x));
      mark.setAttribute("width", Math.abs(now.x - start.x));
    });
    const done = (ev) => {
      if (!start) return;
      const from = start, to = at(ev);
      start = null;
      mark.remove();
      if (ev.type === "pointercancel") return;
      if (this._s.drag === "base") {
        const tap = Math.abs(to.x - from.x) < 6;
        this._setBase(tap ? to.sec : Math.min(from.sec, to.sec), tap ? to.sec : Math.max(from.sec, to.sec), to.watts);
        return;
      }
      if (Math.abs(to.x - from.x) < 6) return;
      this._dragged(Math.min(from.sec, to.sec), Math.max(from.sec, to.sec));
    };
    svg.addEventListener("pointerup", done);
    svg.addEventListener("pointercancel", done);
  }

  // Meldt het apparaat zelf een andere stand, of trekt een hogere stand niet meer: dat staat bij de uitkomst.
  _standWarnings(st, id) {
    const out = [];
    for (const [key, r] of Object.entries(st.results || {})) {
      if (r.stand_other?.length) {
        const other = r.stand_other.map((s) => t(STAND_LABEL[s] || (s === "off" ? "uit" : s))).join(", ");
        out.push(T`Let op: bij ${t(STAND_LABEL[key] || key)} meldde het apparaat ook stand ${other}. Meet die stand opnieuw.`);
      }
    }
    for (const [high, low] of standOrderProblems(Object.values(this._s.results[id] || {}))) {
      out.push(T`Let op: ${t(STAND_LABEL[high])} trekt niet meer dan ${t(STAND_LABEL[low])}. Klopt de stand op de kachel?`);
    }
    return out.map((text) => `<div class="warn">${esc(text)}</div>`).join("");
  }

  _timeline(phases) {
    if (!phases.length) return "";
    const onLabel = (stand) => (stand ? `${t("Aan")} (${esc(t(STAND_LABEL[stand] || stand))})` : t("Aan"));
    // Twee keer "Uit" na elkaar (het einde van een stand en het begin van de volgende) is één regel.
    const changes = phases.filter(([, on], i) => i === 0 || on || phases[i - 1][1]);
    return `<ol class="tl">${changes.map(([sec, on, stand]) => `<li>${on ? onLabel(stand) : t("Uit")} · ${t("vanaf")} ${esc(Math.round(sec))} s</li>`).join("")}</ol>`;
  }

  // De bedien-opties: een Eurom heeft zijn standen (kies er één; de meting test die stand).
  _options(device) {
    if (device.kind !== "stage" || !device.stands.length) return "";
    const st = this._s.status[this._s.pick] || {};
    // Tijdens een meting is de stand die nu gemeten wordt gemarkeerd.
    const cur = st.status === "bezig" && st.stand ? st.stand : this._currentStand();
    const buttons = device.stands.map((s) => `<button type="button" class="chip${s === cur ? " on" : ""}" data-stand="${esc(s)}"${this._s.status[this._s.pick]?.status === "bezig" ? " disabled" : ""}>${esc(t(STAND_LABEL[s] || s))}</button>`).join("");
    return `<div class="chips">${buttons}</div>`;
  }

  _render() {
    if (!this.shadowRoot) return;
    const s = this._s;
    const id = s.pick;
    const st = s.status[id] || {};
    const device = this._device();
    const running = st.status === "bezig";
    const manual = st.mode === "manual";

    // Kiezen: per ruimte, met zoeken. Tijdens een meting staat de keuze vast.
    const lock = running ? " disabled" : "";
    const picks = `<div class="card pickers">
        <label class="pick">${t("Ruimte")}<select data-room-select${lock}>${this._roomOptions()}</select></label>
        <label class="pick">${t("Zoeken")}<input type="search" data-search value="${esc(s.search)}" placeholder="${esc(t("Naam of ruimte"))}"${lock}></label>
        <label class="pick">${t("Apparaat")}<select data-pick-select${lock}>${this._deviceOptions()}</select></label>
      </div>`;

    // Voortgang: bij automatisch is de duur bekend (eerst een Uit-fase, dan per cyclus Aan en Uit).
    // Bij handmatig niet: dan loopt de balk alleen als teken dat de meting bezig is.
    const series = st.series || [];
    const elapsed = series.length ? series[series.length - 1][0] : 0;
    const watts = series.length ? series[series.length - 1][1] : null;
    const count = st.stands?.length || 1;
    const standTotal = st.mode === "auto" ? st.off_seconds + st.cycles * (st.on_seconds + st.off_seconds) : null;
    const restoring = st.step === "terugzetten";
    const standElapsed = Math.max(0, elapsed - (st.stand_started || 0));
    const standDone = standTotal ? (restoring ? standTotal : Math.min(standTotal, standElapsed)) : 0;
    const standNumber = count > 1 ? st.stands.indexOf(st.stand) + 1 : 1;
    const standName = st.stand ? `${t("Stand")}: ${t(STAND_LABEL[st.stand] || st.stand)}` : "";
    const bar = (label, pct, extra = "") => `<div class="prog">
        <div class="prog-label">${esc(label)}</div>
        <div class="progress"><div class="progress-fill ${extra}" style="width:${Math.min(100, Math.round(pct))}%"></div></div>
      </div>`;
    const nowWatts = watts != null ? ` · ${Math.round(watts)} W ${t("nu")}` : "";

    let controls;
    if (running) {
      let bars = "";
      if (count > 1 && standTotal) {
        const done = (standNumber - 1) * standTotal + standDone;
        bars += bar(`${t("Totaal")} · ${t("stand")} ${standNumber} ${t("van")} ${count}`, (done / (count * standTotal)) * 100);
      }
      const measured = standTotal ? `${Math.round(standDone)} ${t("van")} ${standTotal} s` : `${Math.round(elapsed)} s`;
      bars += bar(`${t("Meting")}${standName ? ` · ${standName}` : ""} · ${measured}${restoring ? "" : nowWatts}`,
        standTotal ? (standDone / standTotal) * 100 : 30, standTotal ? "" : "indet");
      if (restoring) {
        const total = st.restore_total || 0;
        const done = st.restore_done || 0;
        bars += bar(`${t("Bezig met terugzetten")}${total ? ` · ${done} ${t("van")} ${total}` : ""}`,
          total ? (done / total) * 100 : 30, total ? "restore" : "restore indet");
      }
      controls = `<button type="button" class="chip stop" data-stop="1"${restoring ? " disabled" : ""}>${t("Stop")}</button>
        ${bars}
        ${manual && !restoring ? `<button type="button" class="chip good" data-switch="1">${t("Aan")}</button> <button type="button" class="chip amber" data-switch="0">${t("Uit")}</button>` : ""}`;
    } else {
      controls = `<div class="fields">
          <label>${t("Aantal cycli")}<input type="number" min="1" max="10" value="${s.dur.cycles}" data-dur="cycles"></label>
          <label>${t("Aan (seconden)")}<input type="number" min="5" max="1800" value="${s.dur.on}" data-dur="on"></label>
          <label>${t("Uit (seconden)")}<input type="number" min="5" max="1800" value="${s.dur.off}" data-dur="off"></label>
          <label>${t("Andere kachels terug: seconden ertussen")}<input type="number" min="0" max="60" value="${s.dur.restore}" data-dur="restore"></label>
        </div>
        <div class="fields">
          <label>${t("Typeplaatje: vermogen (W)")}<input type="number" min="0" max="10000" step="50" value="${esc(this._plate(device))}" data-plate></label>
          <label>${t("Toegestane afwijking van het typeplaatje (%)")}<input type="number" min="5" max="100" step="5" value="${s.margin}" data-margin></label>
        </div>
        <p class="sub">${t("Staat er op het typeplaatje bijvoorbeeld 1000 W, vul dat in: dan tellen alleen cycli mee die daarbij passen. Niet verplicht: leeg meet alles gewoon, zonder venster.")}</p>
        <button type="button" class="chip" data-start="auto">${t("Automatisch meten")}</button>
        <button type="button" class="chip" data-start="manual">${t("Handmatig meten")}</button>
        ${device?.kind === "stage" && device.stands.length > 1 ? `<button type="button" class="chip" data-start-all="1">${t("Alle standen na elkaar meten")}</button>` : ""}
        <label class="check"><input type="checkbox" data-isolate${s.isolate ? " checked" : ""}> ${t("Andere kachels uit tijdens de meting (daarna weer terug)")}</label>`;
    }

    // De uitkomst: alle gemeten standen naast elkaar.
    let outcome = this._standWarnings(st, id) + this._bars(id);
    for (const [key, r] of Object.entries(st.results || {})) {
      const name = key === "aan" ? "" : `<h3>${esc(t(STAND_LABEL[key] || key))}</h3>`;
      const expected = r.window ? `<p class="sub">${T`Verwacht ${r.expected_watts} W; een cyclus telt mee van ${r.window[0]} tot ${r.window[1]} W.`}</p>` : "";
      // Korte fasen bij een trage meter: zeg hoe lang wel genoeg is.
      const need = Math.max(30, Math.ceil((r.lag_s * 4) / 10) * 10);
      const longer = r.lag_s && st.on_seconds && Math.min(st.on_seconds, st.off_seconds) < r.lag_s * 4
        ? `<p class="sub">${T`Voor een zekerder getal: neem Aan en Uit minstens ${need} s.`}</p>` : "";
      const why = whyReliability(r);
      const reported = r.stand_ok_pct === 100 ? `<p class="sub">${t("Het apparaat meldde de hele meting zelf deze stand.")}</p>` : "";
      outcome += `${name}${expected}<p class="sub">${esc(noteText(r.note))}</p>${why ? `<p class="sub">${esc(why)}</p>` : ""}${reported}${longer}${this._cycleList(r, running)}`;
    }
    if (st.auto_stopped) {
      outcome += `<p class="sub">${st.auto_stopped === "alone" ? t("De meting is vanzelf gestopt: de pagina was 3 minuten niet in beeld.")
        : t("De meting is vanzelf gestopt na 15 minuten.")}</p>`;
    }
    if (st.status === "fout") {
      outcome += `<p class="sub">${t("Meten mislukt")}: ${esc(backendText(st.error || ""))}</p>`;
    } else if (st.status === "gestopt") {
      outcome += `<p class="sub">${t("Gestopt. Alles is weer teruggezet.")}</p>`;
    }
    if (!outcome) outcome = `<p class="sub">${t("Nog geen uitkomst.")}</p>`;

    const error = s.error ? `<div class="error">${esc(s.error)}</div>` : "";
    const empty = s.loaded && !s.devices.length ? `<p class="sub">${t("Geen elektrische kachel of vloerverwarming gevonden. Voeg er eerst een toe met Apparaat toevoegen.")}</p>` : "";
    const heading = `<h1>${t("VCC vermogentest")}</h1><p class="sub">${t("VCC meet wat een elektrische kachel trekt door hem een paar keer aan en uit te zetten en op de P1-meter te kijken. Je hebt een P1-meter nodig (koppelen bij Huis > Instellingen > Huis-energiesensoren). Zet tijdens de meting geen waterkoker, oven of wasmachine aan.")}</p>`;

    this.shadowRoot.innerHTML = `
      <style>${FIELD_CSS}
        :host { display: block; color: var(--primary-text-color); font-family: var(--paper-font-body1_-_font-family, sans-serif);
          --line: var(--divider-color, rgba(127,127,127,.3)); --amber: var(--vcc-attention, #e0a800); --green: var(--vcc-delivered, #43a047);
          --power: var(--vcc-power, #8b5cf6); }
        h1 { font-size: 1.4em; margin: 0 0 8px; }
        h2 { font-size: 1.05em; margin: 0 0 8px; padding-bottom: 6px; border-bottom: 1px solid var(--line); }
        h3 { font-size: 1em; margin: 10px 0 4px; padding-bottom: 4px; border-bottom: 1px solid var(--line); }
        .sub { color: var(--secondary-text-color); font-size: 0.9em; margin: 4px 0; }
        .card { background: var(--card-background-color); border: 1px solid var(--line); border-radius: 10px; padding: 14px; margin-bottom: 14px; }
        .chips { display: flex; flex-wrap: wrap; gap: 6px; }
        .chip { background: var(--card-background-color); color: var(--primary-text-color); border: 1px solid var(--line); border-radius: 16px; padding: 6px 12px; cursor: pointer; font: inherit; margin: 4px 4px 4px 0; }
        .chip.on { border-color: var(--primary-color); background: color-mix(in srgb, var(--primary-color) 20%, var(--card-background-color)); }
        .chip.stop, .chip.amber { border-color: var(--amber); background: color-mix(in srgb, var(--amber) 20%, var(--card-background-color)); }
        .chip.good { border-color: var(--green); background: color-mix(in srgb, var(--green) 20%, var(--card-background-color)); }
        .chip.stop { font-weight: 700; padding: 10px 18px; }
        button:disabled, select:disabled, input:disabled { opacity: 0.5; cursor: default; }
        .check { display: block; margin: 8px 0; font-size: 0.9em; }
        .pickers { display: flex; flex-wrap: wrap; gap: 10px; }
        .pick { display: flex; flex-direction: column; gap: 4px; flex: 1 1 180px; min-width: 0; }
        .prog { margin: 10px 0; }
        .prog-label { font-size: 0.9em; margin-bottom: 4px; }
        .progress { background: color-mix(in srgb, var(--primary-text-color) 12%, transparent); border-radius: 6px; height: 12px; overflow: hidden; position: relative; }
        .progress-fill { background: var(--power); height: 100%; transition: width 1s linear; }
        .progress-fill.restore { background: var(--primary-color); }
        .progress-fill.indet { width: 30% !important; animation: indet 1.4s linear infinite; }
        @keyframes indet { from { transform: translateX(-100%); } to { transform: translateX(340%); } }
        @media (prefers-reduced-motion: reduce) { .progress-fill.indet { animation: none; } }
        .bar-row { display: grid; grid-template-columns: 90px 1fr 190px; gap: 10px; align-items: center; margin: 8px 0; }
        .bar-track { background: color-mix(in srgb, var(--primary-text-color) 12%, transparent); border-radius: 6px; height: 16px; overflow: hidden; }
        .bar-fill { background: var(--power); height: 100%; }
        .bar-rel { display: block; color: var(--secondary-text-color); font-size: 0.85em; }
        .bar-value { font-size: 0.9em; white-space: nowrap; }
        @media (max-width: 560px) { .bar-row { grid-template-columns: 60px 1fr; } .bar-value { grid-column: 2; white-space: normal; } }
        .set-row { display: grid; grid-template-columns: minmax(90px, 1fr) auto; gap: 12px; padding: 6px 0; border-bottom: 1px solid var(--line); }
        .fields { display: flex; flex-wrap: wrap; gap: 10px; margin: 8px 0; }
        .fields label { display: flex; flex-direction: column; gap: 4px; font-size: 0.9em; min-width: 130px; }
        .fields input { width: 100%; }
        .error { color: var(--error-color, #db4437); background: color-mix(in srgb, var(--error-color, #db4437) 8%, transparent); box-shadow: inset 4px 0 0 var(--error-color, #db4437); border-radius: 6px; padding: 8px 12px; margin-bottom: 12px; }
        .tl { margin: 6px 0; padding-left: 2.6em; }
        svg { display: block; max-width: 100%; height: auto; }
        .take-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; margin: 8px 0; }
        .take-row label { display: flex; flex-direction: column; gap: 4px; font-size: 0.9em; }
        .take-row input { width: 130px; }
        .plot { width: 100%; height: auto; touch-action: pan-y; cursor: crosshair; user-select: none; }
        .plot .drag { fill: var(--primary-color, #03a9f4); opacity: 0.25; }
        .cycles { padding-left: 0; list-style: none; }
        .cycles label { display: flex; gap: 8px; align-items: flex-start; padding: 3px 0; cursor: pointer; }
        .warn { color: var(--primary-text-color); background: color-mix(in srgb, var(--amber) 14%, transparent); border: 1px solid var(--amber); border-radius: 6px; padding: 8px 12px; margin-bottom: 10px; }
      </style>
      ${heading}
      ${error}${empty}
      ${picks}
      <slot name="control"></slot>
      ${device ? `<div class="card">
        <h2>${esc(device.name)}</h2>
        ${this._options(device)}
        ${controls}
      </div>
      ${series.length ? `<div class="card"><h2>${t("Huisverbruik tijdens de meting")}</h2>${this._chartTools(st, id)}${this._chart(series, st.phases || [], st.results, st.cuts || [], s.view[id], st.bases || [])}${this._cutList(st)}</div>` : ""}
      ${(st.phases || []).length ? `<div class="card"><h2>${t("Wat het apparaat deed")}</h2>${this._timeline(st.phases || [])}</div>` : ""}
      <div class="card"><h2>${t("Uitkomst")}</h2>${outcome}</div>
      ${this._settingsCard(device, id, running)}` : ""}`;

    const root = this.shadowRoot;
    root.querySelectorAll("[data-pick-select]").forEach((sel) => sel.addEventListener("change", () => this._pick(sel.value)));
    root.querySelectorAll("[data-room-select]").forEach((sel) => sel.addEventListener("change", () => {
      s.room = sel.value;
      const found = this._matches();
      if (found.length && !found.some((d) => d.entry_id === s.pick)) this._pick(found[0].entry_id);
      else this._render();
    }));
    // Alleen de lijst bijwerken: opnieuw tekenen zou de cursor uit het zoekveld halen.
    root.querySelectorAll("[data-search]").forEach((inp) => inp.addEventListener("input", () => {
      s.search = inp.value;
      root.querySelector("[data-pick-select]").innerHTML = this._deviceOptions();
    }));
    root.querySelectorAll("[data-dur]").forEach((inp) => inp.addEventListener("change", () => {
      s.dur[inp.dataset.dur] = Number(inp.value);
    }));
    root.querySelectorAll("[data-plate]").forEach((inp) => inp.addEventListener("change", () => {
      s.plate[s.pick] = inp.value === "" ? "" : Number(inp.value);
    }));
    root.querySelectorAll("[data-margin]").forEach((inp) => inp.addEventListener("change", () => { s.margin = Number(inp.value) || 25; }));
    root.querySelectorAll("[data-isolate]").forEach((c) => c.addEventListener("change", () => { s.isolate = c.checked; }));
    root.querySelectorAll("[data-stand]").forEach((b) => b.addEventListener("click", () => this._chooseStand(b.dataset.stand)));
    root.querySelectorAll("[data-start]").forEach((b) => b.addEventListener("click", () => this._start(b.dataset.start)));
    root.querySelectorAll("[data-start-all]").forEach((b) => b.addEventListener("click", () => this._runAll()));
    root.querySelectorAll("[data-switch]").forEach((b) => b.addEventListener("click", () => this._switch(b.dataset.switch === "1")));
    root.querySelectorAll("[data-stop]").forEach((b) => b.addEventListener("click", () => this._stop()));
    root.querySelectorAll("[data-plot]").forEach((svg) => this._wireDrag(svg));
    root.querySelectorAll("[data-drag]").forEach((b) => b.addEventListener("click", () => { s.drag = b.dataset.drag; this._render(); }));
    root.querySelectorAll("[data-zoom]").forEach((b) => b.addEventListener("click", () => {
      const tMax = Math.max(...series.map((p) => p[0]), 1);
      const key = b.dataset.zoom;
      s.view[id] = key === "all" ? null : key === "in" ? zoomView(s.view[id], tMax, 0.5) : key === "out" ? zoomView(s.view[id], tMax, 2)
        : panView(s.view[id], tMax, key === "left" ? -0.5 : 0.5);
      this._render();
    }));
    root.querySelectorAll("[data-uncut]").forEach((b) => b.addEventListener("click", () => this._recalc(
      (st.cuts || []).filter((_, i) => i !== Number(b.dataset.uncut)), st.choices || [])));
    root.querySelectorAll("[data-reset]").forEach((b) => b.addEventListener("click", () => this._recalc([], [], [])));
    root.querySelectorAll("[data-unbase]").forEach((b) => b.addEventListener("click", () => this._recalc(
      st.cuts || [], st.choices || [], (st.bases || []).filter((_, i) => i !== Number(b.dataset.unbase)))));
    root.querySelectorAll("[data-cycle]").forEach((c) => c.addEventListener("change", () => {
      const moment = Number(c.dataset.cycle);
      this._recalc(st.cuts || [], [...(st.choices || []).filter(([m]) => m !== moment), [moment, c.checked]]);
    }));
    root.querySelectorAll("[data-adjust]").forEach((inp) => inp.addEventListener("change", () => {
      s.adjust[`${id}|${inp.dataset.adjust}`] = inp.value;
      this._render();
    }));
    root.querySelectorAll("[data-take]").forEach((b) => b.addEventListener("click", () => {
      const stand = b.dataset.take;
      const measured = Object.values(s.results[id] || {}).find((r) => (r.stand || "") === stand);
      const high = Number(device?.settings?.power_high_watts) || 0;
      const taken = takeValue(device?.kind, stand || null, Number(s.adjust[`${id}|${stand}`] ?? measured?.watts), high);
      if (taken) this._take(taken[0], taken[1]);
    }));
    this._fitChart();
    const chosen = `${id}|${running}`;
    if (chosen !== this._announced) {
      this._announced = chosen;
      this.dispatchEvent(new CustomEvent("vcc-power-pick", { bubbles: true, composed: true }));
    }
  }
}

if (!customElements.get("vcc-power-test")) customElements.define("vcc-power-test", VccPowerTest);
