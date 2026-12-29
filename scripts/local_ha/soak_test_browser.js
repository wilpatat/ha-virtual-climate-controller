/*
 * Soaktest van drie uur voor de grote lokale testopstelling (browser, geen token).
 *
 * Gebruik: open de test-HA (http://localhost:8123, als admin) en houd dat tabblad open.
 * Plak dit hele bestand in de console (of het javascript-hulpmiddel). Het start vanzelf.
 *   window.vccSoakStatus()  tussenstand (aantal monsters, cycli, overschrijdingen)
 *   window.vccSoakStop()    stoppen en het eindrapport tonen
 *
 * Wat het doet (alleen testentiteiten: mock_* en virtual_mock_*):
 * - elke 5 minuten: alle kamertemperaturen (en de extra kamersensoren) naar een willekeurige
 *   waarde tussen 10 en 23 °C, de buitentemperatuur tussen -5 en 14 °C;
 * - in ongeveer een derde van de cycli een huisgrens-belasting (21800 W) voor 15 minuten;
 * - elke minuut: het huisvermogen (P1) tegen de huisgrens van 22000 W. Een overschrijding van
 *   meer dan 10 minuten is een fout (de huishold is 5 minuten, dus meer is niet normaal);
 * - elke minuut: VCC-entiteiten die langer dan 10 minuten "unavailable" staan;
 * - elke 10 minuten: het paneel (panel/house) en de HA-foutlog op VCC-meldingen.
 *
 * Alleen lezen en testinputs zetten. Niets aan de eigen HA van de eigenaar.
 */
(() => {
  const DURATION_MIN = 180;
  const SAMPLE_MS = 60 * 1000;
  const CYCLE_MS = 5 * 60 * 1000;
  const PANEL_EVERY_MS = 10 * 60 * 1000;
  const HOUSE_MAX_W = 22000;
  const OVER_LIMIT_MS = 10 * 60 * 1000;
  const UNAVAIL_LIMIT_MS = 10 * 60 * 1000;
  const P1 = "sensor.mock_p1_totaal_alle_apparaten";
  const EXTRA_LOAD = "input_number.mock_p1_extra_belasting";
  const OUTDOOR = "input_number.mock_outdoor_temp";
  const OVERLOAD_W = 21800;
  const OVERLOAD_MS = 15 * 60 * 1000;

  const hass = () => document.querySelector("home-assistant")?.hass;
  // Home Assistant sluit de verbinding van een tabblad dat 5 minuten verborgen is; dan stuurt de test niets meer.
  document.querySelector("home-assistant")?.dispatchEvent(new CustomEvent("hass-suspend-when-hidden", { detail: { suspend: false }, bubbles: true, composed: true }));
  const errText = e => e?.message || e?.code || (typeof e === "string" ? e : JSON.stringify(e));
  const now = () => Date.now();
  const rnd = (a, b) => a + Math.random() * (b - a);
  const half = v => Math.round(v * 2) / 2;

  const started = now();
  const log = { samples: 0, cycles: 0, overloads: 0, overLimitEpisodes: [], unavailable: [], panelErrors: [], panelMs: [], logErrors: [], p1Max: 0, notes: [] };
  let overSince = null, overloadEnd = 0, nextCycle = started, nextPanel = started;
  const unavailSince = {};
  const seenLogErrors = new Set();

  const sliders = () => Object.keys(hass().states).filter(e => /^input_number\.mock_(room_temp|sensor_extra)_/.test(e));
  const vccEntities = () => Object.keys(hass().states).filter(e => /^(climate\.virtual_|climate\.mock_kraan)/.test(e));

  async function setValue(entity, value) {
    try {
      await hass().callService("input_number", "set_value", { value }, { entity_id: entity });
    } catch (e) {
      log.notes.push({ t: now(), setValue: entity, error: errText(e) });
    }
  }

  async function cycle() {
    log.cycles++;
    const ranges = slidersRanges();
    for (const e of sliders()) {
      const r = ranges[e];
      // Binnen het bereik van de schuif, en binnen 10-23 °C (dat is het bereik van een kamer).
      const lo = Math.max(10, r.min), hi = Math.min(23, r.max);
      await setValue(e, half(rnd(lo, hi)));
    }
    if (hass().states[OUTDOOR]) await setValue(OUTDOOR, half(rnd(-5, 14)));
    if (Math.random() < 1 / 3 && now() > overloadEnd) {
      log.overloads++;
      overloadEnd = now() + OVERLOAD_MS;
      // Net onder de huisgrens, rekening houdend met het vaste verbruik: anders kan VCC er nooit onder komen.
      const rest = Number(hass().states["input_number.mock_p1_rest_power"]?.state) || 0;
      await setValue(EXTRA_LOAD, Math.max(0, OVERLOAD_W - rest));
    }
  }

  function slidersRanges() {
    const out = {};
    for (const e of sliders()) {
      const a = hass().states[e]?.attributes || {};
      out[e] = { min: a.min ?? 10, max: a.max ?? 23 };
    }
    return out;
  }

  function sample() {
    log.samples++;
    const t = now();
    const p1 = Number(hass().states[P1]?.state);
    if (Number.isFinite(p1)) {
      log.p1Max = Math.max(log.p1Max, p1);
      if (p1 > HOUSE_MAX_W) {
        overSince ??= t;
        if (t - overSince >= OVER_LIMIT_MS && !log.overLimitEpisodes.some(x => x.start === overSince)) {
          log.overLimitEpisodes.push({ start: overSince, p1 });
        }
      } else overSince = null;
    }
    // Na de overbelasting weer op 0, zodat de volgende cyclus opnieuw kan beginnen.
    if (t >= overloadEnd && Number(hass().states[EXTRA_LOAD]?.state) !== 0) setValue(EXTRA_LOAD, 0);
    for (const e of vccEntities()) {
      const bad = hass().states[e]?.state === "unavailable";
      if (bad) {
        unavailSince[e] ??= t;
        if (t - unavailSince[e] >= UNAVAIL_LIMIT_MS && !log.unavailable.some(x => x.entity === e)) {
          log.unavailable.push({ entity: e, since: unavailSince[e] });
        }
      } else delete unavailSince[e];
    }
  }

  async function panelCheck() {
    const t0 = now();
    try {
      await hass().callWS({ type: "virtual_climate_controller/panel/house" });
      log.panelMs.push(now() - t0);
    } catch (e) {
      log.panelErrors.push({ t: now(), error: errText(e) });
    }
    try {
      const list = await hass().callWS({ type: "system_log/list" });
      for (const e of list || []) {
        const text = JSON.stringify(e);
        if (!/virtual_climate_controller/.test(text)) continue;
        const key = (e.message || "").toString().slice(0, 200) + "|" + (e.level || "");
        if (!seenLogErrors.has(key)) {
          seenLogErrors.add(key);
          log.logErrors.push({ t: now(), level: e.level, message: (e.message || "").toString().slice(0, 300) });
        }
      }
    } catch (e) {
      log.notes.push({ t: now(), systemLog: String(e) });
    }
  }

  function summary() {
    const panelMs = log.panelMs.slice().sort((a, b) => a - b);
    return {
      minutes: Math.round((now() - started) / 60000),
      samples: log.samples,
      cycles: log.cycles,
      overloads_started: log.overloads,
      p1_max_w: log.p1Max,
      house_limit_violations_over_10min: log.overLimitEpisodes.length,
      vcc_unavailable_over_10min: log.unavailable.length,
      panel_errors: log.panelErrors.length,
      panel_ms_median: panelMs.length ? panelMs[Math.floor(panelMs.length / 2)] : null,
      log_errors_new: log.logErrors.length,
      details: log,
    };
  }

  const timers = [];
  timers.push(setInterval(() => { try { sample(); } catch (e) { log.notes.push({ t: now(), sample: String(e) }); } }, SAMPLE_MS));
  timers.push(setInterval(() => { if (now() >= nextCycle) { nextCycle = now() + CYCLE_MS; cycle(); } }, 10 * 1000));
  timers.push(setInterval(() => { if (now() >= nextPanel) { nextPanel = now() + PANEL_EVERY_MS; panelCheck(); } }, 30 * 1000));
  const stopTimer = setTimeout(() => window.vccSoakStop(), DURATION_MIN * 60 * 1000);
  timers.push(stopTimer);
  cycle();

  window.vccSoakStatus = () => { const s = summary(); const { details, ...rest } = s; return rest; };
  window.vccSoakStop = () => {
    timers.forEach(clearInterval); timers.forEach(clearTimeout);
    const s = summary();
    window.vccSoakResult = s;
    try { localStorage.setItem("vcc-soak-result", JSON.stringify(s)); } catch (e) {}
    console.log("vcc soaktest klaar", JSON.stringify({ ...s, details: undefined }));
    return { ...s, details: undefined };
  };
  window.vccSoak = log;
  return "vccSoak gestart: " + DURATION_MIN + " minuten; stoppen met vccSoakStop()";
})();
