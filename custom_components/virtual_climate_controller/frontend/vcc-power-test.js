// Vermogentest (eigenaar, 2026-12-28): meet het vermogen van een elektrisch apparaat of een Euroms.
// De pagina "VCC vermogentest": apparaat kiezen (per ruimte of zoeken), meten en de uitkomst. Het paneel
// zet in <slot name="control"> de bedienkaart van het gekozen apparaat. Alleen voor de beheerder.
// De teksten komen uit panel/common.js (t()).
import { t } from "./panel/common.js";

const DOMAIN = "virtual_climate_controller";
const STAND_LABEL = { low: "laag", medium: "midden", high: "hoog" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

class VccPowerTest extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    // devices: de apparaten; pick: het apparaat dat getoond wordt; stand: de gekozen stand per apparaat;
    // status: de laatste meting per apparaat (van de backend); results: de uitkomst per gemeten stand
    // (voor de balken; blijft staan tot de pagina wordt herladen); dur: de ingevulde waarden (blijven staan).
    this._s = { devices: [], pick: null, stand: {}, status: {}, results: {}, dur: { cycles: 2, on: 30, off: 30, restore: 5 }, // terugzetten per 5 s, tegen een stroompiek
      isolate: true, room: "", search: "", loaded: false, error: null };
    this._timer = null;
  }

  // Het paneel verplaatst dit element bij elke tekening; het hertekent zichzelf dan niet,
  // zodat een invoerveld of een lopende meting niet verloren gaat.
  connectedCallback() { if (!this.shadowRoot.innerHTML) this._render(); }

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
      if (!this._s.pick && this._s.devices.length) this._s.pick = this._s.devices[0].entry_id;
      this._s.loaded = true;
      this._s.error = null;
    } catch (err) {
      this._s.error = err?.message || String(err);
    }
    await this._refresh();
  }

  _device() {
    return this._s.devices.find((d) => d.entry_id === this._s.pick);
  }

  // De gekozen stand van een Euroms; standaard de eerste die het apparaat heeft.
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
        this._s.error = err?.message || String(err);
      }
    }
    this._remember(id);
    this._render();
    // Bij een lopende meting elke 2 seconden verversen, zodat de voortgang en de grafiek meelopen.
    if (this._s.status[id]?.status === "bezig") this._timer = setTimeout(() => this._refresh(), 2000);
  }

  // Per aan-fase: het gemeten verschil in W, en of die meetelt. Een weggelaten cyclus is doorgestreept.
  _cycleList(result) {
    const watts = result.cycle_watts || [];
    if (!watts.length) return "";
    const kept = result.cycle_kept || [];
    const start = result.cycle_start || [];
    const end = result.cycle_end || [];
    const rows = watts.map((w, i) => {
      const off = kept[i] === false;
      const style = off ? ' style="opacity: 0.6"' : "";
      const span = `${t("aan van")} ${Math.round(start[i] || 0)} ${t("tot")} ${Math.round(end[i] || 0)} s`;
      const verdict = off
        ? `<span class="sub">${t("niet meegeteld: week sterk af van de andere cycli, waarschijnlijk schakelde er een ander apparaat mee")}</span>`
        : `<span class="sub">${t("meegeteld")}</span>`;
      return `<li${style}><b>${t("Cyclus")} ${i + 1}</b> (${span}): <b>${Math.round(w)} W</b> · ${verdict}</li>`;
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

  // Een horizontale balk per gemeten stand, met een totaalbalk eronder (de som van alle standen).
  _bars(id) {
    const rows = Object.values(this._s.results[id] || {});
    if (!rows.length) return "";
    const RELIABILITY = { hoog: t("hoog"), midden: t("midden"), laag: t("laag"), "niet meetbaar": t("niet meetbaar") };
    const sum = rows.reduce((acc, r) => acc + (r.watts ?? 0), 0);
    // De schaal is het totaal: elke balk is zijn aandeel van het geheel.
    const max = Math.max(sum, ...rows.map((r) => r.watts ?? 0), 1);
    const line = (label, watts, reliability) => {
      const pct = watts == null ? 0 : Math.max(2, Math.round((watts / max) * 100));
      const value = watts == null ? t("niet meetbaar") : `${Math.round(watts)} W`;
      const rel = reliability ? ` · ${esc(RELIABILITY[reliability] ?? reliability)}` : "";
      return `<div class="bar-row">
          <span class="bar-label">${esc(label)}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
          <span class="bar-value">${esc(value)}${rel}</span>
        </div>`;
    };
    const perStand = rows.map((r) => line(r.stand ? t(STAND_LABEL[r.stand] || r.stand) : t("Aan"), r.watts, r.reliability)).join("");
    const total = rows.length > 1 ? `<div class="bar-total">${line(t("Totaal"), sum, null)}</div>` : "";
    return perStand + total;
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
    try {
      this._s.status[id] = await this._call(body);
      this._s.error = null;
    } catch (err) {
      this._s.error = err?.message || String(err);
    }
    await this._refresh();
  }

  async _switch(on) {
    try {
      this._s.status[this._s.pick] = await this._call({ type: `${DOMAIN}/panel/power_learn/switch`, entry_id: this._s.pick, on });
    } catch (err) {
      this._s.error = err?.message || String(err);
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
      this._s.error = err?.message || String(err);
    }
    await this._refresh();
  }

  // De vermogensinstellingen van het apparaat, met de gemeten waarden als knop om over te nemen.
  // Laag en Midden zijn percentages van Hoog, dus een gemeten Laag of Midden wordt daarnaar omgerekend.
  _settingsCard(device, id) {
    const v = device.settings || {};
    const high = v.power_high_watts ? Number(v.power_high_watts) : 0;
    const rows = [`<div class="set-row"><span>${t("Vermogen op Hoog")}</span><b>${high ? `${Math.round(high)} W` : t("niet ingesteld")}</b></div>`];
    if (device.kind === "stage") {
      for (const [key, label] of [["power_low", "Vermogen op Laag"], ["power_medium", "Vermogen op Midden"]]) {
        if (v[key] != null) {
          const watts = high ? ` · ${Math.round((high * v[key]) / 100)} W` : "";
          rows.push(`<div class="set-row"><span>${t(label)}</span><b>${Math.round(v[key])} %${watts}</b></div>`);
        }
      }
    }
    const measured = Object.values(this._s.results[id] || {}).filter((r) => r.watts != null);
    const takes = measured.map((r) => {
      if (device.kind === "electric" || !r.stand || r.stand === "high") {
        return `<button type="button" class="chip" data-take="power_high_watts|${Math.round(r.watts)}">${t("Neem over als Hoog")} (${Math.round(r.watts)} W)</button>`;
      }
      if (!high) return "";
      const pct = Math.round((r.watts / high) * 100);
      const key = r.stand === "low" ? "power_low" : "power_medium";
      return `<button type="button" class="chip" data-take="${key}|${pct}">${t("Neem over als")} ${esc(t(STAND_LABEL[r.stand] || r.stand))} (${pct} %)</button>`;
    }).join("");
    let hint = "";
    if (!measured.length) hint = `<p class="sub">${t("Meet eerst een stand om over te nemen.")}</p>`;
    else if (device.kind === "stage" && !high) hint = `<p class="sub">${t("Stel eerst Vermogen op Hoog in")}</p>`;
    return `<div class="card"><h2>${t("Vermogensinstellingen")}</h2>${rows.join("")}${takes ? `<div class="chips">${takes}</div>` : ""}${hint}</div>`;
  }

  // Een gemeten waarde overnemen als instelling van het apparaat; daarna de instellingen opnieuw laden.
  async _take(key, value) {
    try {
      await this._call({ type: `${DOMAIN}/panel/set_value`, entry_id: this._s.pick, key, value });
      const res = await this._call({ type: `${DOMAIN}/panel/power_learn/devices` });
      this._s.devices = res.devices || [];
      this._s.error = null;
    } catch (err) {
      this._s.error = err?.message || String(err);
    }
    this._render();
  }

  // Grafiek: het huisverbruik (P1) door de tijd, met oranje vlakken wanneer het apparaat aan stond.
  _chart(series, phases) {
    if (!series.length) return "";
    const W = 640, H = 240, pad = { l: 58, r: 12, t: 12, b: 28 };
    const tMax = Math.max(...series.map((p) => p[0]), 1);
    let wMin = Math.min(...series.map((p) => p[1]));
    let wMax = Math.max(...series.map((p) => p[1]));
    if (wMax - wMin < 100) { const mid = (wMax + wMin) / 2; wMin = mid - 50; wMax = mid + 50; }
    const x = (sec) => pad.l + (sec / tMax) * (W - pad.l - pad.r);
    const y = (w) => pad.t + (1 - (w - wMin) / (wMax - wMin)) * (H - pad.t - pad.b);
    const shades = phases.map(([t0, on], i) => {
      if (!on) return "";
      const t1 = i + 1 < phases.length ? phases[i + 1][0] : tMax;
      return `<rect x="${x(t0).toFixed(1)}" y="${pad.t}" width="${Math.max(0, x(t1) - x(t0)).toFixed(1)}" height="${H - pad.t - pad.b}" fill="#f59e0b" opacity="0.22"/>`;
    }).join("");
    const line = series.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(t("Grafiek van het huisverbruik"))}">
        <rect x="${pad.l}" y="${pad.t}" width="${W - pad.l - pad.r}" height="${H - pad.t - pad.b}" fill="none" style="stroke: var(--line)"/>
        ${shades}
        <polyline points="${line}" fill="none" style="stroke: var(--power)" stroke-width="2"/>
        <text x="${pad.l - 6}" y="${pad.t + 10}" font-size="11" text-anchor="end" style="fill: var(--secondary-text-color)">${Math.round(wMax)} W</text>
        <text x="${pad.l - 6}" y="${H - pad.b}" font-size="11" text-anchor="end" style="fill: var(--secondary-text-color)">${Math.round(wMin)} W</text>
        <text x="${pad.l}" y="${H - 8}" font-size="11" style="fill: var(--secondary-text-color)">0 s</text>
        <text x="${W - pad.r}" y="${H - 8}" font-size="11" text-anchor="end" style="fill: var(--secondary-text-color)">${Math.round(tMax)} s</text>
      </svg>
      <p class="sub"><span style="color: var(--power)">■</span> ${t("Huisverbruik (P1-meter)")} · <span style="color:#f59e0b">■</span> ${t("Apparaat aan")}</p>`;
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
          <label>${t("Terugzetten per (seconden)")}<input type="number" min="0" max="60" value="${s.dur.restore}" data-dur="restore"></label>
        </div>
        <button type="button" class="chip" data-start="auto">${t("Automatisch meten")}</button>
        <button type="button" class="chip" data-start="manual">${t("Handmatig meten")}</button>
        ${device?.kind === "stage" && device.stands.length > 1 ? `<button type="button" class="chip" data-start-all="1">${t("Alle standen na elkaar meten")}</button>` : ""}
        <label class="check"><input type="checkbox" data-isolate${s.isolate ? " checked" : ""}> ${t("Andere kachels uit tijdens de meting (daarna weer terug)")}</label>`;
    }

    // De uitkomst: alle gemeten standen naast elkaar, met de totaalbalk eronder.
    const bars = this._bars(id);
    let outcome = bars;
    for (const [key, r] of Object.entries(st.results || {})) {
      const name = key === "aan" ? "" : `<h3>${esc(t(STAND_LABEL[key] || key))}</h3>`;
      outcome += `${name}<p class="sub">${esc(t(r.note))}</p>${this._cycleList(r)}`;
    }
    if (st.status === "fout") {
      outcome += `<p class="sub">${t("Meten mislukt")}: ${esc(st.error || "")}</p>`;
    } else if (st.status === "gestopt") {
      outcome += `<p class="sub">${t("Gestopt. Alles is weer teruggezet.")}</p>`;
    }
    if (!outcome) outcome = `<p class="sub">${t("Nog geen uitkomst.")}</p>`;

    const error = s.error ? `<div class="error">${esc(s.error)}</div>` : "";
    const empty = s.loaded && !s.devices.length ? `<p class="sub">${t("Geen elektrische apparaten of Euroms gevonden.")}</p>` : "";
    const heading = `<h1>${t("VCC vermogentest")}</h1>`;

    this.shadowRoot.innerHTML = `
      <style>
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
        .pick select, .pick input, .fields input { font: inherit; box-sizing: border-box; max-width: 100%; padding: 8px; border-radius: 8px; background: var(--card-background-color); color: var(--primary-text-color); border: 1px solid var(--line); }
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
        .bar-total { border-top: 1px solid var(--line); margin-top: 6px; padding-top: 6px; }
        .bar-value { font-size: 0.9em; white-space: nowrap; }
        @media (max-width: 560px) { .bar-row { grid-template-columns: 60px 1fr; } .bar-value { grid-column: 2; white-space: normal; } }
        .set-row { display: grid; grid-template-columns: minmax(90px, 1fr) auto; gap: 12px; padding: 6px 0; border-bottom: 1px solid var(--line); }
        .fields { display: flex; flex-wrap: wrap; gap: 10px; margin: 8px 0; }
        .fields label { display: flex; flex-direction: column; gap: 4px; font-size: 0.9em; min-width: 130px; }
        .fields input { width: 100%; }
        .error { color: var(--error-color, #db4437); background: color-mix(in srgb, var(--error-color, #db4437) 8%, transparent); box-shadow: inset 4px 0 0 var(--error-color, #db4437); border-radius: 6px; padding: 8px 12px; margin-bottom: 12px; }
        .tl { margin: 6px 0; padding-left: 20px; }
        svg { display: block; max-width: 100%; height: auto; }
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
      ${series.length ? `<div class="card"><h2>${t("Huisverbruik tijdens de meting")}</h2>${this._chart(series, st.phases || [])}</div>` : ""}
      ${(st.phases || []).length ? `<div class="card"><h2>${t("Wat het apparaat deed")}</h2>${this._timeline(st.phases || [])}</div>` : ""}
      <div class="card"><h2>${t("Uitkomst")}</h2>${outcome}</div>
      ${this._settingsCard(device, id)}` : ""}`;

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
    root.querySelectorAll("[data-isolate]").forEach((c) => c.addEventListener("change", () => { s.isolate = c.checked; }));
    root.querySelectorAll("[data-stand]").forEach((b) => b.addEventListener("click", () => this._chooseStand(b.dataset.stand)));
    root.querySelectorAll("[data-start]").forEach((b) => b.addEventListener("click", () => this._start(b.dataset.start)));
    root.querySelectorAll("[data-start-all]").forEach((b) => b.addEventListener("click", () => this._runAll()));
    root.querySelectorAll("[data-switch]").forEach((b) => b.addEventListener("click", () => this._switch(b.dataset.switch === "1")));
    root.querySelectorAll("[data-stop]").forEach((b) => b.addEventListener("click", () => this._stop()));
    root.querySelectorAll("[data-take]").forEach((b) => b.addEventListener("click", () => {
      const [key, value] = b.dataset.take.split("|");
      this._take(key, Number(value));
    }));
    const chosen = `${id}|${running}`;
    if (chosen !== this._announced) {
      this._announced = chosen;
      this.dispatchEvent(new CustomEvent("vcc-power-pick", { bubbles: true, composed: true }));
    }
  }
}

customElements.define("vcc-power-test", VccPowerTest);
