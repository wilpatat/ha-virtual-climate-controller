// Stap 6 (opsplitsing van vcc-panel-dev.js): de methoden van het onderwerp 'rooms'.
// Geen logica-wijziging: ze worden in vcc-panel-dev.js op VccPanelDev.prototype gezet.
import { DOMAIN, ICONS_SM, LOC, MODE_NAMES, T, backendText, bandReasonText, esc, fmt, mixReasonText, powerLimitText, renderNav, renderTimeChart, t, viewBounds, noticeBox, dec, heaterWatts, nowText } from "./common.js";
import { boilerSummary, noValveWarmth, numericPoints } from "../vcc-house-charts.js";
import { roomSensorChoices } from "../vcc-wizard.js";
import { heatColor, ringSvg } from "../vcc-colors.js";
import { electricGlyph, floorGlyph, radiatorGlyph, tile } from "../vcc-icons.js";
import { PATH_WINDOWS_HOURS, bundleRoomPath } from "./path.js";
import { deviceLayers, firstDecision, noValveRadiators, roomLayers } from "../vcc-regelpad.js";


// Het doel van de ruimte in de kraankop, zoals de oude kraan ("21°"); leeg als er geen doel is.
const targetLabel = (room) => (room?.target_temperature != null && Number.isFinite(Number(room.target_temperature))
  ? `${Math.round(Number(room.target_temperature))}°` : "");

// Geschat verbruik vandaag (buffer V10, besloten 27-12): altijd met "geschat", en met het aantal gemeten
// uren erbij zolang het nog kort is. Het telt niet mee voor de huisgrens.
const energyNote = (d) => {
  if (d.gas_today_m3 != null) return `<p class="sub device-note energy-note">${T`Geschat vandaag: ${dec(d.gas_today_m3, 2)} m³ gas.`}</p>`;
  if (d.energy_wh_today == null) return "";
  const kwh = dec(Number(d.energy_wh_today) / 1000, 2);
  const hours = dec(d.energy_hours ?? 0, 1);
  return `<p class="sub device-note energy-note">${d.energy_reliable
    ? T`Geschat vandaag: ${kwh} kWh.`
    : T`Geschat vandaag: ${kwh} kWh (nog maar ${hours} uur gemeten).`}</p>`;
};

export const roomsMethods = {

  async _stepRoomTarget(delta) {
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const entity = room?.climate_entity_id;
    const t = Number(room?.target_temperature);
    if (!entity || !Number.isFinite(t)) return;
    const want = Math.round((t + delta) * 2) / 2;
    this._targetAsked = { room: room.key, value: want };
    this._targetHeld = null;
    try {
      await this._hass.callService("climate", "set_temperature", { entity_id: entity, temperature: want });
      await this._refetchRooms();
      setTimeout(() => this._checkTargetKept(), 2000);
    } catch (err) {
      this._error = err?.message || String(err);
      this._render();
    }
  },

  // Een thermostaatschema of kinderslot (zoals van Smart Heating Control) kan een nieuw doel meteen
  // terugzetten. Dan lijkt de knop niets te doen; zeg het dan.
  async _checkTargetKept() {
    const asked = this._targetAsked;
    if (!asked) return;
    await this._refetchRooms();
    if (this._targetAsked !== asked) return; // intussen opnieuw geklikt: die klik controleert zelf
    const now = Number((this._rooms || []).find((r) => r.key === asked.room)?.target_temperature);
    this._targetAsked = null;
    if (!Number.isFinite(now) || Math.abs(now - asked.value) < 0.05) return;
    this._targetHeld = { room: asked.room, value: now };
    this._render();
  },

  // Alle kamersensoren weg: de getallen hieronder komen dan van de apparaten zelf, en dat moet je zien.
  _sensorsDownNotice(room) {
    if (!room.sensors_down) return "";
    return noticeBox(t("Kamersensoren niet beschikbaar"),
      [esc(t("Geen van de kamersensoren geeft een waarde. VCC werkt nu met de temperatuur die de apparaten zelf melden; dat is minder nauwkeurig. Controleer de sensoren, of kies andere bij Sensoren."))], "", room.current_temperature == null ? "fault" : "limit");
  },

  _targetHeldNotice(room) {
    if (this._targetHeld?.room !== room.key) return "";
    return noticeBox(t("Doel teruggezet"),
      [esc(T`Het nieuwe doel is meteen weer op ${fmt(this._targetHeld.value, 1, "°")} gezet. Iets anders bepaalt het doel van deze kamer, bijvoorbeeld het schema of kinderslot van Smart Heating Control. Pas het daar aan.`)], "", "limit");
  },

  async _backToRoom(entity) {
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const t0 = Number(room?.target_temperature);
    if (!entity || !Number.isFinite(t0)) return;
    try {
      await this._hass.callService("climate", "set_temperature", { entity_id: entity, temperature: t0 });
      await this._refetchRooms();
    } catch (err) {
      this._error = err?.message || String(err);
      this._render();
    }
  },

  // Eén regel van de historie: wanneer (van - tot), welk apparaat, en de stand of notitie. Bij een
  // blok met meer records staat (n×) erachter.
  _roomPathRow(s) {
    const st = s.rec.state || {};
    const STAGE_LABEL = { off: t("Uit"), on: t("Aan"), low: t("Laag"), medium: t("Midden"), high: t("Hoog") };
    const clock = (ms) => new Date(ms).toLocaleTimeString(LOC, { hour: "2-digit", minute: "2-digit" });
    const when = s.start === s.end ? clock(s.start) : `${clock(s.start)} – ${clock(s.end)}`;
    // Bij handbediening of zonder eigen commando telt wat de kachel doet; thermostaten en kranen kennen alleen aan/uit.
    let ran = /^Hand control/.test(st.status || "") ? st.actual_power : (st.pending ?? st.commanded);
    if (!ran || ran === "unknown") ran = st.actual_power;
    if (st.backend_kind && st.backend_kind !== "stage") ran = st.heating_on == null ? null : st.heating_on ? "on" : "off";
    const stand = STAGE_LABEL[ran] ?? (ran && ran !== "unknown" ? ran : "–");
    const what = s.rec.note
      ? `<b>${esc(backendText(s.rec.note))}</b>${s.rec.user ? ` <span class="muted">${esc(T`door ${s.rec.user}`)}</span>` : ""}`
      : `<b>${esc(stand)}</b>${st.status && !/^Learning control: (off|low|medium|high)$/.test(st.status) ? ` · ${esc(backendText(st.status))}` : ""}`;
    return `<p class="sub">${esc(when)} - <b>${esc(s.heater)}</b>: ${what}${s.count > 1 ? ` <span class="muted">(${s.count}×)</span>` : ""}</p>`;
  },

  // Regelpad-historie van de ruimte, voor elk apparaat (ook bij één apparaat). Wisselingen worden
  // samengevoegd tot blokken en gefilterd op het gekozen tijdvenster. Inklapbaar: standaard dicht; de
  // knop toont het aantal wisselingen. Het tijdvenster is een knoppenrij (aria-pressed, blauw).
  _pathHistBlock(room) {
    const devices = room.devices || [];
    const entryIds = [...new Set(devices.map((d) => d.entry_id).filter(Boolean))];
    if (!entryIds.length) return "";
    const open = this._openBlocks.has("pathhist");
    const hours = this._pathWindow ?? PATH_WINDOWS_HOURS[0];
    const WINDOW_LABEL = { 1: t("Laatste uur"), 2: t("2 uur"), 6: t("6 uur"), 12: t("12 uur") };
    const loaded = entryIds.every((id) => Array.isArray(this._devicePath[id]));
    const segs = loaded
      ? bundleRoomPath(entryIds.map((id) => ({
          heater: devices.find((d) => d.entry_id === id)?.name || id,
          records: this._devicePath[id],
        })), Date.now() - hours * 3600000)
      : [];
    const summary = loaded ? ` · ${segs.length} ${segs.length === 1 ? t("wisseling") : t("wisselingen")}` : "";
    const chips = PATH_WINDOWS_HOURS.map((h) =>
      `<button type="button" class="chip" aria-pressed="${h === hours}" data-path-window="${h}">${esc(WINDOW_LABEL[h])}</button>`).join("");
    const list = !loaded ? `<p class="sub">${t("Laden…")}</p>`
      : segs.length ? segs.map((s) => this._roomPathRow(s)).join("")
      : `<p class="sub">${t("Geen wisselingen in deze periode.")}</p>`;
    return `<button type="button" class="block-btn${open ? " active" : ""}" data-block-toggle="pathhist" aria-expanded="${open}">${esc(t("Historie"))}${esc(summary)}</button>
      ${open ? `<div class="card blocks-frame" role="group" aria-label="${esc(t("Tijdvenster"))}">${chips}</div>
      <div class="card roompath">${list}</div>` : ""}`;
  },

  // Namen van backend_kind, voor het basisinfo-blok en de apparaatkaarten.
  _deviceKindLabel(kind) {
    return t({ stage: "Kachel (standen)", setpoint: "CV-thermostaat", electric_setpoint: "Elektrische thermostaat", cv_zone: "Radiatorkraan" }[kind] ?? kind ?? "–");
  },

  // House-prioriteit heeft maar één bewerkplek (de Huis-tab, zie _houseSettingsPage) - op
  // uitdrukkelijke instructie van de eigenaar (2026-12-16): één instelling bewerk je op één
  // plek, nooit op twee (dat overschreef elkaar stilletjes). Hier dus alleen de waarde + een
  // verwijzing, geen tweede invoerveld.
  _housePriorityField(room) {
    if (room.house_priority_entry_id == null) return "–";
    return `${fmt(room.house_priority, 0)} <span class="sub" style="display:inline">(${t("ingesteld op de Huis-tab")})</span>`;
  },

  // De ruimte-brede regelaar (het gedeelde doel, fase 2 - niet een losse regelaar per
  // apparaat): dezelfde ±0.5-stepper als vcc-panel.js's ".ctl .tgt" (_controlPanel daar),
  // hier op room.climate_entity_id i.p.v. een los apparaat. Zet het doel via
  // climate.set_temperature, dat Room.broadcast_target binnen de ruimte verder verspreidt.
  _roomTargetStepper(room) {
    if (room.climate_entity_id == null) return fmt(room.target_temperature, 0, "°");
    const admin = this._hass?.user?.is_admin;
    const dis = admin ? "" : "disabled";
    return `<span class="tgt-stepper">
        <button type="button" class="chip" data-room-target="-0.5" ${dis}>－</button>
        <b>${fmt(room.target_temperature, 1, "°")}</b>
        <button type="button" class="chip" data-room-target="0.5" ${dis}>＋</button>
      </span>`;
  },

  // Fase 4: één kaart per apparaat, met tekenlogica die bewust hetzelfde beeld gebruikt
  // als vcc-panel.js (golfjes + stand-stippen voor stage, ronde wijzerplaat voor setpoint/
  // cv_zone -- zie _heaterIcon/_stageDots/_valveIcon daar) i.p.v. een nieuwe visuele taal
  // te verzinnen voor iets dat al bestaat. Gedeelde velden (doel, kamersensor, buitentemp)
  // staan al in _baseInfoBlock en worden hier niet herhaald.
  _deviceCards(room) {
    const devices = room.devices || [];
    // Een ruimte met alleen radiatoren zonder kraan (geen VCC-apparaat) toont ze ook.
    const noValve = noValveRadiators(room, this._house?.radiators_no_valve);
    if (!devices.length && !noValve.length) return "";
    // Per apparaattype achter elkaar (buffer, 24-12): eerst de cv-kranen, dan de radiatoren zonder kraan,
    // dan de elektrische kachels (stage). Binnen een type blijft de volgorde van de lijst.
    const cvDevices = devices.filter((d) => d.backend_kind === "cv_zone" || d.backend_kind === "setpoint");
    const electricDevices = devices.filter((d) => !cvDevices.includes(d));
    const group = (key, title, cards) => cards
      ? `<div class="device-group" data-device-group="${key}"><h4>${esc(title)}</h4><div class="device-cards">${cards}</div></div>` : "";
    // Eigen kader "Apparaten" binnen het totaalkader (2026-12-16, elfde ronde) - elk
    // apparaat behoudt zijn eigen kaartje daarbinnen (kader-in-kader).
    return `<div class="card device-cards-frame">
        <h3>${t("Apparaten")}</h3>
        ${group("cv", t("CV-verwarming"), cvDevices.map((d) => this._deviceCard(d, room)).join("") + noValve.map((n) => this._noValveRadiatorCard(n, room)).join(""))}
        ${group("electric", t("Elektrische verwarming"), electricDevices.map((d) => this._deviceCard(d, room)).join(""))}
      </div>`;
  },

  // Een ruimte met alleen radiatoren zonder kraan: VCC regelt er niets, maar toont wel de temperatuur
  // en de historie van een kamersensor die de beheerder kiest (eigenaar, 2026-12-28).
  _radiatorSensorCard(room) {
    if ((room.devices || []).length || !noValveRadiators(room, this._house?.radiators_no_valve).length) return "";
    const current = this._house?.radiator_sensors?.[room.key] || "";
    const states = this._hass?.states || {};
    const { inRoom, others } = roomSensorChoices(room.key, states, this._hass?.entities, this._hass?.devices, []);
    const option = (id) => `<option value="${esc(id)}"${id === current ? " selected" : ""}>${esc(states[id]?.attributes?.friendly_name || id)}</option>`;
    const listed = [...inRoom, ...others].filter((id) => id.startsWith("sensor."));
    const picker = this._hass?.user?.is_admin
      ? `<select data-radiator-sensor="${esc(room.key)}"><option value="">${t("Geen sensor")}</option>
          ${current && !listed.includes(current) ? option(current) : ""}${listed.map(option).join("")}</select>`
      : `<b>${esc(current ? (states[current]?.attributes?.friendly_name || current) : t("Geen sensor"))}</b>`;
    return `<div class="card radiator-sensor">
        <h3>${t("Kamersensor")}</h3>
        <p class="sub">${t("Hier valt niets te regelen; met een sensor zie je wel de temperatuur en de historie van deze ruimte.")}</p>
        ${picker}
        ${current ? this._radiatorSensorChart(room, current) : ""}
      </div>`;
  },

  _radiatorSensorChart(room, sensor) {
    const key = `radiator:${room.key}`;
    const h = this._deviceHistory[key];
    if (!h || h.source !== sensor) { this._loadRadiatorHistory(key, sensor); return `<p class="sub">${t("Trend laden…")}</p>`; }
    if (h.loading) return `<p class="sub">${t("Trend laden…")}</p>`;
    if (h.error) return `<p class="sub">${T`Niet beschikbaar: ${esc(h.error)}`}</p>`;
    const points = numericPoints(h.data?.[sensor]);
    const view = this._chartView[key];
    const [t0, t1] = view ? viewBounds(view, h.t0, h.t1) : [h.t0, h.t1];
    const spec = { id: key, t0, t1, full0: h.t0, full1: h.t1, cw: this._cw(key), historyKey: key,
      panels: [{ height: 170, unit: "°C", label: t("Kamertemperatuur"), series: [
        { key: "room", label: t("Kamer"), color: "var(--vcc-room)", points, width: 2, unit: " °C" },
      ] }] };
    this._chartSpecs[key] = spec;
    return `${this._zoomBar(spec)}${renderTimeChart(spec, this._hiddenSeries, renderNav(spec, points))}`;
  },

  async _loadRadiatorHistory(key, sensor) {
    this._deviceHistory[key] = { source: sensor, loading: true };
    const t1 = Date.now();
    const t0 = t1 - 24 * 3600 * 1000;
    try {
      const data = await this._hass.callWS({
        type: "history/history_during_period", start_time: new Date(t0).toISOString(),
        end_time: new Date(t1).toISOString(), entity_ids: [sensor],
        minimal_response: false, no_attributes: false, significant_changes_only: false,
      });
      this._deviceHistory[key] = { source: sensor, ids: [sensor], data, t0, t1 };
    } catch (err) {
      this._deviceHistory[key] = { source: sensor, error: err?.message || String(err) };
    }
    this._render();
  },

  async _setRadiatorSensor(areaId, entityId) {
    try {
      await this._hass.callWS({ type: `${DOMAIN}/panel/set_house`, radiator_sensors: { [areaId]: entityId } });
      this._house = { ...(this._house || {}), radiator_sensors: { ...(this._house?.radiator_sensors || {}), [areaId]: entityId } };
      await this._refetchRooms();
    } catch (err) {
      this._error = err?.message || String(err);
      this._render();
    }
  },

  // Een radiator zonder kraan (V37, 24-12, eigenaar: "in de ruimte moet ook de radiator zonder
  // kraan komen"): dezelfde kaart en hetzelfde radiator-icoon als een kraan-kaart, maar zonder
  // kop en zonder de regelinfo (vraag-balk, boost, Levert): er valt niets te regelen.
  _noValveRadiatorCard(name, room) {
    return `<div class="device-card device-card-noval" data-no-valve-card="${esc(name)}">
        <div class="device-name" title="${esc(name)}">${esc(name)}</div>
        <div class="device-kind">${esc(t("Radiator zonder kraan"))}</div>
        <div class="device-visual"><div class="device-visual-top">${tile(radiatorGlyph({ color: this._noValveColor(room), valve: "mechanical" }))}</div>
          <p class="sub device-note">${esc(t("Geen kraan: VCC stuurt hem niet aan."))}</p></div>
      </div>`;
  },

  // Compacte, vierkante kaart (±4 per rij -- bijgesteld 2026-12-15 op verzoek van de
  // eigenaar: de eerdere kaarten waren vollebreedte en te groot). Prioriteit en Levert%
  // staan altijd zichtbaar onderaan, niet weggestopt achter nog een knop.
  // Meer dan één regelaar (entry) in de ruimte? Dan pas betekent Ruimteprioriteit iets. Twee
  // kranen van één CV-zone zijn samen één regelaar.
  _roomHasSiblings(room) {
    return new Set((room?.devices || []).map((d) => d.entry_id).filter(Boolean)).size > 1;
  },

  // Het geleerde verbruik van een elektrische kachel (keuze 3, stap 1): een schatting is er pas met genoeg
  // goede schakelingen, en blijft zichtbaar als "niet betrouwbaar" tot de spreiding klein genoeg is.
  _learnNote(d) {
    const l = d.learned_power;
    const cls = "sub device-note learn-note";
    if (!l) return `<p class="${cls}">${t("Nog niets geleerd: VCC kijkt alleen mee.")}</p>`;
    if (l.watts == null) return `<p class="${cls}">${T`Nog niet genoeg schakelingen om te leren (${esc(String(l.steps ?? 0))} tot nu toe).`}</p>`;
    if (l.reliable) return `<p class="${cls}">${T`Geleerd verbruik ${esc(String(l.watts))} W (${esc(String(l.steps))} schakelingen, betrouwbaar).`}</p>`;
    return `<p class="${cls}">${T`Geleerd ${esc(String(l.watts))} W, nog niet betrouwbaar (${esc(String(l.steps))} schakelingen). Ingesteld: ${esc(String(d.power_high_watts ?? "–"))} W.`}</p>`;
  },

  _deviceCard(d, room) {
    const priority = d.room_priority == null ? "–" : fmt(d.room_priority, 0);
    const gone = d.available === false;
    const output = gone ? "–" : nowText([d]) ?? (d.output_percent == null ? "–" : fmt(this._delivers(d), 0, "%"));
    // Vloerverwarming (eigenschap, alleen tekening): een vloer met warmtestralen i.p.v. het apparaatplaatje.
    const visual = gone ? this._goneCardVisual(d)
      : d.floor_heating ? this._floorCardVisual(d, room)
      : d.backend_kind === "setpoint" || d.backend_kind === "cv_zone" ? this._boostCardVisual(d, room) : this._stageCardVisual(d, room);
    // Een apparaatkaart opent nu ook zijn eigen thermostaat (2026-12-16, tiende ronde: "de
    // thermostaten om de ruimte zelf" misten dit nog, alleen de grote dial deed het al) -
    // zelfde hass-more-info-event, rechtstreeks op deze ene climate-entiteit.
    const clickable = d.climate_entity_id ? ` data-thermostat-pick="${esc(d.climate_entity_id)}" title="${esc(t("Open de thermostaat"))}"` : "";
    // Kleurregel (ontwerpregel 11): rood bij een echte fout (niet bereikbaar), oranje bij een beperking.
    const off = d.mode === "off";
    const state = d.available === false ? " state-fault" : (d.power_limit || off) ? " state-limit" : "";
    // Keuze 1 (2026-12-26): een apparaat dat uit staat verwarmt niet; dat zegt de kaart, met waar het aan gaat.
    const offNote = off ? `<p class="sub device-note limit-note off-note"><b>${t("Staat uit: verwarmt niet.")}</b> ${t("Zet hem aan bij Bediening > Thermostaat (Automatisch).")}</p>` : "";
    // Keuze 3, stap 1: het geleerde verbruik van een elektrische kachel, altijd met betrouwbaarheid erbij.
    const learnNote = d.backend_kind === "electric_setpoint" ? this._learnNote(d) : "";
    return `<div class="device-card${state}"${clickable}>
        <div class="device-name" title="${esc(d.name ?? "–")}">${esc(d.name ?? "–")}</div>
        <div class="device-kind">${esc(this._deviceKindLabel(d.backend_kind))}</div>
        ${visual}${offNote}${learnNote}
        ${gone ? "" : this._deviationNote(d, room)}
        <dl class="device-meta">
          <dt>${t("Levert")}</dt><dd>${output}</dd>
          ${this._roomHasSiblings(room) ? `<dt>${t("Prioriteit")}</dt><dd>${priority}</dd>` : ""}
        </dl>
      </div>`;
  },

  // Niet bereikbaar: geen vraag of stand tonen (die kunnen niet kloppen), wel zeggen wat er is.
  _goneCardVisual(d) {
    const grey = "var(--disabled-text-color, #777)";
    const electric = d.backend_kind === "stage" || d.backend_kind === "electric_setpoint";
    const icon = tile(electric ? electricGlyph("off", { color: grey }) : radiatorGlyph({ color: grey, valve: "mechanical" }));
    return `<div class="device-visual"><div class="device-visual-top">${icon}</div><p class="sub device-note limit-note"><b>${t("Niet bereikbaar.")}</b> ${t("VCC kan dit apparaat nu niet aansturen. Controleer de voeding en de verbinding.")}</p></div>`;
  },

  // V27: met de hand op het apparaat zelf gezet geldt alleen voor dit apparaat. De kaart zegt
  // het, met een knop terug naar het ruimtedoel (zelfde VCC-entiteit als SHC gebruikt: een
  // doel daarop is weer het ruimtedoel, Controller.set_climate_request).
  _deviationNote(d, room) {
    if (!d.deviating || d.target == null) return "";
    const back = this._hass?.user?.is_admin && d.climate_entity_id && room?.target_temperature != null
      ? `<button type="button" class="chip" data-back-to-room="${esc(d.climate_entity_id)}">${t("Terug naar de ruimte")}</button>` : "";
    return `<p class="sub device-note deviation-note">${T`Met de hand op het apparaat gezet: doel ${fmt(d.target, 1, "°")}, de ruimte ${fmt(room?.target_temperature, 1, "°")}. De andere apparaten regelen bij; een nieuw ruimtedoel zet dit terug.`}</p>${back}`;
  },

  // Stage-apparaat (Eurom-achtig): golfjes-icoon + stand-stippen, zelfde beeldtaal als
  // vcc-panel.js's _heaterIcon/_stageDots. Bijgesteld 2026-12-15: de eerdere drie
  // vermogensbalken (Low/Medium/High) zeiden de eigenaar niets ("doe een check op
  // zinvolle info") -- vervangen door wat het bestaande paneel wél als zinvolle info
  // toont voor een kachel: de stand in tekst, en één zin die 'm koppelt aan de
  // werkelijke vraag van de ruimte (room.demand_percent, al beschikbaar, niets nieuws
  // berekend) -- zelfde soort uitleg als vcc-panel.js's _heaterSum/calcSum.
  // Een vierkant kader voor elke apparaatsoort: zelfde maat (48) en achtergrond als de elektrische en de
  // vloer-tegel, zodat de kaarten naast elkaar gelijk staan.
  _tile(inner) {
    return tile(inner);
  },

  // Elektrische thermostaat: alleen aan of uit, geen standen (actual_power is voor dit type leeg).
  _electricCardVisual(d, room) {
    const on = !!d.heating_on;
    const icon = tile(electricGlyph(on ? "high" : "off", { color: "var(--vcc-eurom)" }));
    const note = on ? t("Verwarmt.") : this._limitedNote(d) || this._offNote(d) || (Number(room?.demand_percent) > 0 ? t("Verwarmt nu niet.") : t("Geen vraag, staat uit."));
    return `<div class="device-visual"><div class="device-visual-top">${icon}<div class="stage-label">${on ? t("Aan") : t("Uit")}</div></div><p class="sub device-note">${note}</p>${energyNote(d)}</div>`;
  },

  // Waarom hij uit staat, als dat een keuze van iemand is.
  _offNote(d) {
    const reason = this._deviceStates?.[d.entry_id]?.reason;
    return reason === "Off: manual stage is Off" ? t("Staat uit: handmatige stand Uit.")
      : reason === "Virtual HVAC off" ? t("Staat uit: de VCC-thermostaat staat uit.") : "";
  },

  _limitedNote(d) {
    return this._deviceStates?.[d.entry_id]?.reason === "Off for the power limit" ? t("Geen vermogen over binnen de vermogensgrens.") : "";
  },

  _stageCardVisual(d, room) {
    if (d.backend_kind === "electric_setpoint") return this._electricCardVisual(d, room);
    const STAGE_LABEL = { off: t("Uit"), low: t("Laag"), medium: t("Midden"), high: t("Hoog") };
    const st = d.actual_power || "off";
    const waveN = { off: 0, low: 1, medium: 2, high: 3 };
    // Elektrisch krijgt overal dezelfde amberkleur (--vcc-eurom); de tekening komt uit vcc-icons.js.
    const icon = tile(electricGlyph(st, { color: "var(--vcc-eurom)" }));
    const demand = room?.demand_percent;
    const own = this._deviceStates?.[d.entry_id]?.allocated_demand; // zijn eigen deel van de ruimtevraag
    const chosenOff = d.mode !== "off" ? this._offNote(d) : ""; // staat de thermostaat uit, dan zegt de kaart dat al
    const note = st === "off"
      ? chosenOff || (demand != null && demand > 0 ? (own != null && own < 0.5 ? t("Staat uit: een ander apparaat met voorrang levert al.") : T`Staat uit, vraag is ${fmt(demand, 0, "%")}.`) : t("Geen vraag, staat uit."))
      : (demand == null ? T`Stand ${esc(STAGE_LABEL[st] ?? st)}.` : T`Stand ${esc(STAGE_LABEL[st] ?? st)} bij ${fmt(demand, 0, "%")} vraag.`);
    // Stap 6b: waarom de vermogensgrens deze kachel lager houdt dan hij wil.
    const limit = d.power_limit ? `<p class="sub device-note limit-note">${esc(powerLimitText(d.power_limit, STAGE_LABEL))}</p>` : "";
    // Load balancing (2026-12-24): wat deze kachel nu mag gebruiken, na prioriteit en de grens.
    const allow = d.allowance_watts != null ? `<p class="sub device-note allowance-note">${T`Mag nu max ${esc(String(Math.round(d.allowance_watts)))} W.`}</p>` : "";
    return `<div class="device-visual"><div class="device-visual-top">${icon}<div class="stage-label">${esc(STAGE_LABEL[st] ?? st)}</div></div><p class="sub device-note">${note}</p>${allow}${limit}${energyNote(d)}</div>`;
  },

  // Setpoint/cv_zone-apparaat (CV-thermostaat/kraan): radiator-icoon zoals de kraankaarten
  // in het Huis-netwerk al hadden (_radiatorIcon, zelfde tekenfunctie hergebruikt i.p.v. een
  // tweede visuele taal te verzinnen), plus een boost-schaal: hoeveel van de toegestane marge
  // boven het doel (anticipation_max) nu wordt gebruikt (zie Controller.output_percent).
  // Vraagbalk toegevoegd (2026-12-16, elfde ronde: de kraankaart miste het "warmtevraag"-
  // concept dat de Eurom-kaart al had) - zelfde opzet, vraag% + balk, CV-rood i.p.v. amber,
  // uit room.demand_percent (al bestaand veld, niets nieuws). Het icoon zelf vulde toen nog
  // niet mee met de vraag (bleef een vlak aan/uit-rondje) - bijgesteld (2026-12-16, twaalfde
  // ronde, op verzoek van de eigenaar: "eurom geeft aan hoeveel heat vraag, dat mis ik bij de
  // kraan"): hetzelfde vul-naar-vraagpercentage-concept dat _euromIcon al had, hier via
  // _radiatorIcon (dezelfde functie die de Huis-netwerk-kraankaarten al gebruiken). Blijft
  // naast de bestaande boost-marge-regel staan (ander cijfer, geen dubbeling).
  // De kleur van een radiator zonder kraan: warm als de ketel stookt, zoals in het CV-overzicht.
  _noValveColor(room) {
    const warmth = noValveWarmth(room, boilerSummary(this._house, this._hass?.states, this._rooms));
    return warmth.on ? heatColor(warmth.fraction) : "#8a8f98";
  },

  // Vloerverwarming: de tekening is een vloer met warmtestralen; de stralen kleuren als het apparaat aan staat.
  // Een kraan of thermostaat die niet verwarmt levert niets, ook als zijn doel is verhoogd.
  _delivers(d) {
    return (d.backend_kind === "setpoint" || d.backend_kind === "cv_zone") && d.heating_on === false ? 0 : d.output_percent;
  },

  _floorCardVisual(d, room) {
    const on = d.backend_kind === "stage" ? (d.output_percent ?? 0) > 0 : !!d.heating_on;
    // Kleur volgt de soort: elektrisch (Eurom, thermostaat) in de elektrische kleur; een CV-kraan of
    // CV-thermostaat in de warmtevraagkleur van de CV (zoals het radiatorplaatje).
    const electric = d.backend_kind === "stage" || d.backend_kind === "electric_setpoint";
    const rays = !on ? "var(--divider-color, #999)" : electric ? "var(--vcc-eurom)" : heatColor(Number(room?.demand_percent) || 0);
    const icon = tile(floorGlyph(rays));
    const demand = room?.demand_percent;
    const note = on ? t("Vloer staat aan.") : this._limitedNote(d) || (d.mode !== "off" && this._offNote(d)) || t("Vloer staat uit.");
    const sub = demand != null ? `<p class="sub device-note">${T`Vraag ${fmt(demand, 0, "%")}.`}</p>` : "";
    const limit = d.power_limit ? `<p class="sub device-note limit-note">${esc(powerLimitText(d.power_limit, {}))}</p>` : "";
    const allow = d.allowance_watts != null ? `<p class="sub device-note allowance-note">${T`Mag nu max ${esc(String(Math.round(d.allowance_watts)))} W.`}</p>` : "";
    return `<div class="device-visual"><div class="device-visual-top">${icon}<div class="stage-label">${on ? t("Aan") : t("Uit")}</div></div><p class="sub device-note">${note}</p>${sub}${allow}${limit}${energyNote(d)}</div>`;
  },

  _boostCardVisual(d, room) {
    const on = !!d.heating_on;
    const demand = room?.demand_percent;
    const demandPct = demand == null ? 0 : Math.max(0, Math.min(100, Number(demand)));
    // Zelfde vierkante radiator als de radiator zonder kraan (met kraanknop); de kleur toont de warmtevraag.
    const icon = tile(radiatorGlyph({ color: on ? heatColor(demandPct) : "#8a8f98", valve: true, label: targetLabel(room) }));
    const demandBar = demand == null ? "" : `
        <div class="boost-scale demand-scale"><div class="t"><span style="width:${demandPct}%"></span></div></div>
        <p class="sub device-note">${T`Vraag ${fmt(demand, 0, "%")}`}</p>`;
    const cap = d.anticipation_max == null ? null : Number(d.anticipation_max);
    const used = d.output_percent == null ? 0 : Math.max(0, Math.min(100, Number(d.output_percent)));
    const scale = cap == null
      ? (demand == null ? `<p class="sub device-note">${t("Geen boost-marge ingesteld.")}</p>` : "")
      : `<div class="boost-scale"><div class="t"><span style="width:${used}%"></span></div></div>
        <p class="sub device-note">${T`+${fmt((cap * used) / 100, 1, "°")} van +${fmt(cap, 1, "°")}`}</p>`;
    // Zelfde opbouw als de vloer- en elektrische kaart: het icoon, en daaronder de Aan/Uit-regel.
    return `<div class="device-visual"><div class="device-visual-top">${icon}</div>${demandBar}${scale}${energyNote(d)}</div>`;
  },

  // Hoofdkaart van de ruimte-overzichtspagina (2026-12-16, zesde ronde - SHC-concept):
  // naam + werkwijze-badge (uit de eerste apparaat-state, alleen als die al geladen is -
  // geen placeholder-tekst verzinnen) + vlam, een grote wijzerplaat met kamertemperatuur en
  // de bestaande ±0,5°-stepper op het gedeelde doel, en twee kleine statusblokjes: "Nu"
  // (vraag%, gemiddeld Levert% over de apparaten, Doorleren aan/uit) en "Verwacht komend
  // uur" (room.expected_demand_percent - al bestaand veld, zelfde als in Regelpad). Een
  // "standaard min/°C"-cijfer stond in de vraag maar heeft geen duidelijk bestaand veld;
  // bewust weggelaten i.p.v. verzonnen, zie het rapport terug naar de eigenaar.
  // Tweede statusicoon naast de vlam (2026-12-16, tiende ronde): vlam = CV verwarmt (een
  // cv_zone/setpoint-apparaat met output > 0, bestaande demand_percent-logica), dit icoon =
  // een elektrische kachel (stage-apparaat, bv. Eurom) verwarmt - zelfde "verwarmt nu"-regel,
  // nu per backend_kind gesplitst i.p.v. generiek. Beide kunnen tegelijk aan staan.
  _roomElecOn(room) {
    return (room.devices || []).some((d) => (d.backend_kind === "stage" && (Number(d.output_percent) || 0) > 0)
      || (d.backend_kind === "electric_setpoint" && d.heating_on === true));
  },

  // CV-specifiek (2026-12-16, twaalfde ronde correctie): room.demand_percent is de
  // ruimte's warmtevraag in het algemeen, ongeacht welk apparaattype die invult. De rode
  // vlam/ring betekende tot nu toe "er is vraag", dus een ruimte met ALLEEN een Eurom
  // (geen kraan/cv_zone) kreeg ook de rode CV-vlam met tekst "CV verwarmt" - niet waar.
  // d.output_percent is voor setpoint/cv_zone de boost-marge-benutting, niet "verwarmt
  // nu" (zie Controller.output_percent) - dat zou bij gewone vraag zonder boost ten
  // onrechte 0 geven. d.heating_on (panel_data.py's _heating_on, al in elk apparaat
  // dat geen stage is) is wel precies "ctrl.physical.state == heat" - de juiste bron.
  _roomCvOn(room) {
    if ((room.devices || []).some((d) => (d.backend_kind === "setpoint" || d.backend_kind === "cv_zone") && d.heating_on === true)) return true;
    // Een radiator zonder kraan wordt warm zodra de ketel stookt.
    return noValveRadiators(room, this._house?.radiators_no_valve).length > 0
      && boilerSummary(this._house, this._hass?.states, this._rooms).heating === true;
  },

  // Kleine keuzelijst onder de wijzerplaat als een ruimte meer dan één apparaat met een
  // climate-entiteit heeft (2026-12-16, achtste ronde) - bij precies één apparaat opent de
  // dial direct, dit wordt dan niet getoond (zie de click-listener in de constructor).
  _thermostatPicker(room) {
    const devices = (room.devices || []).filter((d) => d.climate_entity_id);
    if (!devices.length) return "";
    return `<div class="thermostat-picker">
        ${devices.map((d) => `<button type="button" class="chip" data-thermostat-pick="${esc(d.climate_entity_id)}">${esc(d.name ?? d.climate_entity_id)}</button>`).join("")}
      </div>`;
  },

  // Alleen radiator(en) zonder kraan: er is niets te regelen en niets te leren.
  _radiatorOnly(room) {
    return !(room.devices || []).length && noValveRadiators(room, this._house?.radiators_no_valve).length > 0;
  },

  _radiatorOnlyHeadCard(room) {
    return `<div class="card room-hoofdkaart">
        <div class="room-hoofd-head"><h2>${esc(room.name ?? room.key ?? "–")}</h2></div>
        <div class="room-hoofd-body">
          <div class="room-dial-wrap">
            <div class="room-dial-big ring-dial">
              ${ringSvg({ size: 120, current: room.current_temperature, target: null, rings: [] })}
              <div class="room-dial-big-temp">${room.current_temperature == null ? "–" : fmt(room.current_temperature, 1, "°")}</div>
            </div>
          </div>
          <p class="sub">${t("In deze ruimte zit alleen een radiator zonder kraan. VCC regelt hier niets en leert niets; de radiator wordt warm zodra de CV draait.")}</p>
        </div>
      </div>`;
  },

  // Verbruik van deze ruimte: elektrisch (kWh) en haar deel van het gas (m³), allebei geschat.
  _roomUseBlock(room) {
    const devices = room.devices || [];
    const heaters = devices.filter((d) => d.backend_kind === "stage" || d.backend_kind === "electric_setpoint");
    const electric = heaters.some((d) => Number(d.power_high_watts) > 0);
    const gas = devices.filter((d) => d.gas_today_m3 != null);
    if (!electric && !gas.length) return "";
    const today = this._useToday(heaters.map((d) => ({ name: d.name ?? "–", todayWh: d.energy_wh_today ?? null })), "name");
    const row = (label, value) => `<div class="room-stat-row"><span>${label}</span><b>${value}</b></div>`;
    return `<div class="room-stat-block">
              <div class="room-stat-label">${t("Verbruik (geschat)")}</div>
              ${electric ? row(t("Vermogen nu"), fmt(heaters.reduce((s, d) => s + heaterWatts(d), 0), 0, " W")) : ""}
              ${electric ? row(t("Vandaag"), today.wh == null ? "–" : fmt(today.wh / 1000, 2, " kWh")) : ""}
              ${gas.length ? row(t("Gas vandaag"), fmt(gas.reduce((s, d) => s + Number(d.gas_today_m3), 0), 2, " m³")) : ""}
              ${electric && today.top ? `<div class="room-stat-hint">${t("Grootste verbruiker vandaag")}: ${esc(today.top.name)} (${fmt(today.top.wh / 1000, 2, " kWh")})</div>` : ""}
            </div>`;
  },

  _roomHoofdkaart(room) {
    if (this._radiatorOnly(room)) return this._radiatorOnlyHeadCard(room);
    const demand = Number(room.demand_percent) || 0;
    const cvOn = this._roomCvOn(room);
    const elecOn = this._roomElecOn(room);
    const devices = room.devices || [];
    const firstEntry = devices.find((d) => d.entry_id)?.entry_id;
    const firstState = firstEntry ? this._deviceStates[firstEntry] : null;
    const modeBadge = firstState?.operating_mode
      ? `<span class="room-mode-badge">${esc(t(MODE_NAMES[firstState.operating_mode] ?? firstState.operating_mode))}</span>`
      : "";
    const outputs = devices.map((d) => Number(this._delivers(d))).filter((n) => !Number.isNaN(n));
    const avgOutput = outputs.length ? outputs.reduce((a, b) => a + b, 0) / outputs.length : null;
    const learningOn = devices.some((d) => d.entry_id && this._deviceStates[d.entry_id] && this._deviceStates[d.entry_id].keep_learning !== false);
    // Ringen (stap 6d, zie _roomRings): CV rood buiten, elektrisch paars binnen; vol als die
    // bron nu verwarmt, getint als niet.
    return `<div class="card room-hoofdkaart">
        <div class="room-hoofd-head">
          <h2>${esc(room.name ?? room.key ?? "–")}</h2>
          ${modeBadge}
          ${cvOn ? `<span class="room-card-flame room-hoofd-flame" title="${esc(t("CV verwarmt"))}">${ICONS_SM.flame}</span>` : ""}
          ${elecOn ? `<span class="room-card-elec room-hoofd-flame" title="${esc(t("Elektrische kachel verwarmt"))}">${ICONS_SM.elecHeat}</span>` : ""}
        </div>
        ${(room.devices || []).some((d) => d.backend_kind === "stage" || d.backend_kind === "electric_setpoint") ? `<p class="sub room-hoofd-sub">${t("Huisprioriteit")}: ${this._housePriorityField(room)}</p>` : ""}
        ${this._sensorsDownNotice(room)}${this._targetHeldNotice(room)}
        <div class="room-hoofd-body">
          <div class="room-dial-wrap">
            <div class="room-dial-big ring-dial" data-dial-thermostat="${esc(room.key)}" title="${esc(t("Open de thermostaat"))}">
              ${ringSvg({ size: 120, current: room.current_temperature, target: room.target_temperature, rings: this._roomRings(room) })}
              <div class="room-dial-big-temp">${room.current_temperature == null ? "–" : fmt(room.current_temperature, 1, "°")}</div>
              <div class="room-dial-big-sub">${T`doel ${fmt(room.target_temperature, 1, "°")}`}</div>
            </div>
            <div class="room-dial-big-target">${this._roomTargetStepper(room)}</div>
            ${this._thermostatPickerFor === room.key ? this._thermostatPicker(room) : ""}
          </div>
          <div class="room-hoofd-stats">
            <div class="room-stat-block">
              <div class="room-stat-label">${t("Nu")}</div>
              <div class="room-stat-row"><span>${t("Vraag")}</span><b>${room.demand_percent == null ? "–" : fmt(demand, 0, "%")}</b></div>
              <div class="room-stat-hint">${t("zoveel warmte heeft de ruimte nu nodig")}</div>
              <div class="room-stat-row"><span>${t("Levert")}</span><b>${nowText(devices) ?? (avgOutput == null ? "–" : fmt(avgOutput, 0, "%"))}</b></div>
              <div class="room-stat-hint">${t("zoveel geven de apparaten nu")}</div>
              <div class="room-stat-row"><span>${t("Doorleren")}</span><b>${devices.length ? (learningOn ? t("Aan") : t("Uit")) : "–"}</b></div>
              <div class="room-stat-hint">${learningOn || !devices.length ? t("VCC blijft bijleren wat de ruimte nodig heeft") : t("VCC leert nu niet bij; wat al geleerd is blijft staan")}</div>
            </div>
            <div class="room-stat-block">
              <div class="room-stat-label">${t("Verwacht komend uur")}</div>
              <div class="room-stat-row"><span>${t("Vraag")}</span><b>${fmt(room.expected_demand_percent, 0, "%")}</b></div>
              <div class="room-stat-hint">${t("zoveel is er straks nodig, volgens het weer en wat VCC leerde")}</div>
            </div>
            ${this._roomUseBlock(room)}
          </div>
        </div>
      </div>`;
  },

  // Fase 3: de vier vaste blokken van een ruimte-detail, als knoppenrij i.p.v. losse
  // klapkoppen (zie de constructor). Regelpad en Sensoren tonen de echte velden die
  // panel/rooms al meegeeft; Optimalisatie en Instellingen bestaan in de productiepaneel
  // (vcc-panel.js) maar zijn in dit dev-paneel nog niet geport -- dat wordt eerlijk gezegd
  // i.p.v. verzonnen cijfers te tonen (zie CLAUDE.md: nooit cijfers fabriceren).
  _roomDetailBlocks(room) {
    // "Grafieken" staat sinds de zesde ronde altijd zichtbaar in een eigen Grafiekkaart
    // (zie _roomGrafiekkaart) i.p.v. achter een knop - daarom niet meer in deze lijst.
    // Vaste volgorde (2026-12-16, achtste ronde): de panelen hieronder staan altijd in
    // DEZE volgorde, ongeacht de volgorde waarin de knoppen zijn aangezet - geen dialoog
    // meer (dat was de zevende ronde, expliciet teruggedraaid: "de popups moeten geen
    // popups zijn maar vensters die eronder worden weergegeven of niet, vaste volgorde").
    const BLOCKS = [
      { key: "bediening", label: "Bediening" },
      { key: "regelpad", label: "Regelpad" },
      // SAT-deel (bouwplan stap 4, V1/V3): in elke ruimte, voor uniformiteit (de eigenaar,
      // 2026-12-22) - ook zonder CV-kraan, dan zegt het paneel dat SAT hier niets regelt.
      { key: "sat", label: "SAT" },
      { key: "grafieken", label: "Grafieken" },
      { key: "energie", label: "Energie" },
      { key: "optimalisatie", label: "Optimalisatie" },
      { key: "sensoren", label: "Sensoren" },
      { key: "instellingen", label: "Instellingen" },
    ];
    // V28 (2026-12-23, de eigenaar: verbergen): de SAT-knop alleen in een ruimte met een
    // CV-kraan of CV-thermostaat. Een elektrische ruimte krijgt hem niet.
    const hasCv = (room.devices || []).some((d) => d.backend_kind === "cv_zone" || d.backend_kind === "setpoint");
    const counted = hasCv || (room.devices || []).some((d) => d.backend_kind === "stage" || d.backend_kind === "electric_setpoint");
    const shown = BLOCKS.filter((b) => (b.key !== "sat" || hasCv) && (b.key !== "energie" || counted));
    const buttons = shown.map((b) => `
      <button type="button" class="block-btn${this._openBlocks.has(b.key) ? " active" : ""}" data-block-toggle="${b.key}">${esc(t(b.label))}</button>`).join("");
    const panels = shown.filter((b) => this._openBlocks.has(b.key)).map((b) => `
      <div class="card block-panel">
        <h3>${esc(t(b.label))}</h3>
        ${this._roomBlockBody(room, b.key)}
      </div>`).join("");
    // Eigen totaalkader om de knoppenrij + open panelen (2026-12-16, elfde ronde) - de
    // knoppen zelf blijven ongekaderd, de panelen behouden hun eigen kader daarbinnen.
    return `<div class="card blocks-frame"><div class="block-buttons">${buttons}</div>${panels}</div>`;
  },

  // Inhoud van de vijf panelen - ongewijzigd gebleven tijdens de dialoog-ronde en nu weer
  // inline getoond i.p.v. in een overlay (zie _roomDetailBlocks hierboven).
  _roomBlockBody(room, key) {
    if (key === "bediening") return this._controlBlock(room);
    if (key === "sat") return this._roomSatPanel(room);
    if (key === "regelpad") {
      return `<p class="sub">${t("Regelpad laat per apparaat zien wat deze ruimte nu vraagt en welke keuze het apparaat daarop maakte.")}
        ${room.demand_percent != null ? ` ${T`Nu vraagt deze ruimte ${fmt(room.demand_percent, 0, "%")} van het vermogen.`}` : ""}
        ${t("Aandeel is het deel van de totale CV-vraag van het huis dat deze ruimte op dit moment krijgt.")}</p>
      <dl class="block-body two-col">
        <dt>${t("Vraag nu")}</dt><dd>${fmt(room.demand_percent, 0, "%")}</dd>
        <dt>${t("Verwachte vraag")}</dt><dd>${fmt(room.expected_demand_percent, 0, "%")}</dd>
        <dt>${t("Aandeel")}</dt><dd>${fmt(room.share_percent, 0, "%")}</dd>
      </dl>${this._pathBlock(room)}${this._pathHistBlock(room)}`;
    }
    if (key === "grafieken") return this._chartsBlock(room);
    if (key === "energie") return this._roomEnergyPanel(room);
    if (key === "optimalisatie") return this._learningBlock(room);
    if (key === "sensoren") return this._sensorsBlock(room);
    if (key === "instellingen") return this._settingsBlock(room);
    return `<p class="block-body sub">${t("Nog niet beschikbaar in dit dev-paneel (staat wel in het bestaande paneel).")}</p>`;
  },

  // Altijd-zichtbare detailkaart (2026-12-16, zevende ronde, SHC-concept): alleen-lezen
  // samenvatting met vaste kopjes, uit dezelfde state/accessor-functies als de bestaande
  // onderdelen hierboven - geen nieuwe databron, geen tweede websocket-koppeling.
  // "Verwarmingstijd vandaag" en "vraagt warmte sinds" bestaan niet als veld in panel/rooms
  // of panel/state; bewust weggelaten i.p.v. verzonnen (zie CLAUDE.md).
  _roomDetailkaart(room) {
    const devices = room.devices || [];
    const firstEntry = devices.find((d) => d.entry_id)?.entry_id;
    const firstState = firstEntry ? this._deviceStates[firstEntry] : null;
    const byEntry = new Map();
    for (const d of devices) {
      if (!d.entry_id) continue;
      if (!byEntry.has(d.entry_id)) byEntry.set(d.entry_id, []);
      byEntry.get(d.entry_id).push(d.name);
    }
    const STAGE_LABEL = { off: t("Uit"), low: t("Laag"), medium: t("Midden"), high: t("Hoog") };
    // D7 (eigenaar, 2026-12-24): wat de ruimte samen nu mag, de som van "mag nu max" per kachel.
    // Alleen bij twee of meer kachels met een grens; bij één staat het al op de kaart van die kachel.
    const allowed = devices.map((d) => d.allowance_watts).filter((v) => v != null).map(Number);
    const roomAllowRow = allowed.length >= 2
      ? `<div class="detail-row"><span>${t("Ruimte mag nu max")}</span><b>${fmt(allowed.reduce((s, v) => s + v, 0), 0, " W")}</b></div>`
      : "";
    // CV-brander (vlam) aan of uit, uit het ketel-blok van het huis. Ontbreekt de sensor, dan geen regel.
    const flameId = this._house?.boiler?.flame;
    const flameState = flameId ? this._hass?.states?.[flameId]?.state : null;
    const flameRow = flameState === "on" || flameState === "off"
      ? `<div class="detail-row"><span>${t("CV-brander")}</span><b>${flameState === "on" ? t("aan") : t("uit")}</b></div>`
      : "";
    const verwarmingRows = [...byEntry.entries()].map(([entryId, names]) => {
      const state = this._deviceStates[entryId];
      const heading = names.join(", ");
      if (!state) return `<div class="detail-row"><span>${esc(heading)}</span><b>${t("Laden…")}</b></div>`;
      if (state.error) return `<div class="detail-row"><span>${esc(heading)}</span><b>${T`Niet beschikbaar: ${esc(state.error)}`}</b></div>`;
      const d = state.decision || {};
      // Alleen een apparaat met standen (stage) heeft een stand; bij een kraan of CV-thermostaat
      // stond hier "stand unknown" (2026-12-22).
      const staged = devices.some((x) => x.entry_id === entryId && x.backend_kind === "stage");
      const stand = STAGE_LABEL[state.actual_power] ?? state.commanded ?? "–";
      const last = backendText(state.reason || state.last_action || state.status) || "–";
      // Zijn eigen deel: lager dan de ruimtevraag als een apparaat met voorrang al levert.
      const own = state.allocated_demand ?? d.requested;
      const covered = own != null && d.requested != null && own < d.requested - 0.5;
      const parts = [own != null ? T`gevraagd ${fmt(own, 0, "%")}` : null, staged ? `${t("stand")} ${esc(stand)}` : null, covered ? t("een ander apparaat met voorrang levert al") : null].filter(Boolean);
      return `<div class="detail-row"><span>${esc(heading)}</span><b>${parts.join(", ") || "–"}</b></div>
        <div class="detail-row"><span>${t("Laatste beslissing")}</span><b>${esc(last)}</b></div>`;
    }).join("");
    const learnRows = [...byEntry.entries()].map(([entryId, names]) => {
      const state = this._deviceStates[entryId];
      const heading = names.join(", ");
      if (!state || state.error || !state.learner) return "";
      const L = state.learner;
      const total = L.samples ?? 0;
      const pct = Math.max(0, Math.min(100, total));
      return `<div class="detail-row"><span>${esc(heading)}</span><b>${total === 1 ? t("1 periode") : T`${total} periodes`}${state.learning_active ? ` · ${t("stuurt mee")}` : ` · ${t("kijkt mee")}`}</b></div>
        <div class="detail-progress"><span style="width:${pct}%"></span></div>`;
    }).join("");
    const sensorWarnings = devices.flatMap((d) => {
      const state = d.entry_id ? this._deviceStates[d.entry_id] : null;
      if (!state || state.error) return [];
      const m = state.measurement || {};
      return (Array.isArray(m.warnings) ? m.warnings : []).map((w) => (typeof w === "string" ? { code: w } : w || {})).filter((w) => w.code);
    });
    const outdoor = this._outdoorRows([...byEntry.keys()].map((id) => this._deviceStates[id]));
    const windRow = outdoor.used
      ? `<div class="detail-row" title="${esc(T`Door de wind koelt het huis sneller af. VCC rekent daarom met ${outdoor.used} in plaats van ${outdoor.raw}.`)}"><span>${t("VCC rekent met (wind)")}</span><b>${outdoor.used}</b></div>`
      : "";
    return `<div class="card room-detailkaart">
        <div class="detail-cols">
          <div class="detail-col">
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${ICONS_SM.target}</span><h4>${t("Temperaturen")}</h4></div>
              <div class="detail-row"><span>${t("Kamer")}</span><b>${room.current_temperature == null ? "–" : fmt(room.current_temperature, 1, "°")}</b></div>
              <div class="detail-row"><span>${t("Doel")}</span><b>${fmt(room.target_temperature, 1, "°")}</b></div>
              <div class="detail-row"><span>${t("Buiten")}</span><b>${outdoor.raw}</b></div>
              ${windRow}
            </div>
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${ICONS_SM.flame}</span><h4>${t("Verwarming")}</h4></div>
              <div class="detail-row"><span>${t("Vraag nu")}</span><b>${fmt(room.demand_percent, 0, "%")}</b></div>
              ${flameRow}
              ${verwarmingRows || `<p class="sub">${t("Geen apparaten in deze ruimte.")}</p>`}
              ${roomAllowRow}
            </div>
          </div>
          <div class="detail-col">
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${ICONS_SM.network}</span><h4>${t("Leren")}</h4></div>
              ${learnRows || `<p class="sub">${t("Nog niets geleerd of leerstatus nog niet geladen.")}</p>`}
              <button type="button" class="chip" data-block-toggle="optimalisatie">${t("Resetten in Optimalisatie…")}</button>
            </div>
            <div class="detail-section">
              <div class="detail-heading"><span class="detail-icon">${ICONS_SM.outdoor}</span><h4>${t("Sensoren")}</h4></div>
              ${this._detailSensorSummary(room, devices)}
              ${sensorWarnings.length ? this._warnBoxes(sensorWarnings) : ""}
            </div>
          </div>
        </div>
      </div>`;
  },

  // Sensoren in de Detailkaart: echte per-sensor meetwaarden i.p.v. alleen "Beschikbaar/
  // Niet beschikbaar" (2026-12-16, elfde ronde correctie - dat zei niets). Letterlijke
  // uitlezing van state.room_sensors/measurement.group_result, dezelfde bron als
  // _sensorsForDevice/vcc-panel.js's sensortabel - geen nieuwe databron, geen verzonnen
  // cijfers. Bij precies één device-groep tonen we die rechtstreeks (compact, past in de
  // Detailkaart); bij meerdere groepen (zelden verschillende sensor-sets per apparaat in
  // dezelfde ruimte) alleen een korte samenvatting, de volledige tabel staat al in het
  // Sensoren-paneel.
  _detailSensorSummary(room, devices) {
    const byEntry = new Map();
    for (const d of devices) {
      if (!d.entry_id) continue;
      if (!byEntry.has(d.entry_id)) byEntry.set(d.entry_id, []);
      byEntry.get(d.entry_id).push(d.name);
    }
    const entries = [...byEntry.keys()];
    if (!entries.length) return `<p class="sub">${t("Geen apparaten in deze ruimte.")}</p>`;
    if (entries.length > 1) {
      // Eén set sensoren per ruimte (voor de kalibratie): samengevoegd over alle apparaten, niet per apparaat.
      const states = entries.map((entryId) => this._deviceStates[entryId]);
      if (states.some((st) => !st)) return `<p class="sub">${t("Laden…")}</p>`;
      const failed = states.find((st) => st.error);
      if (failed) return `<div class="detail-row"><span>${t("Sensoren van de ruimte")}</span><b>${T`Niet beschikbaar: ${esc(failed.error)}`}</b></div>`;
      const byId = new Map();
      const used = new Set();
      for (const st of states) {
        for (const x of st.room_sensors || []) byId.set(x.entity_id, x);
        for (const id of st.measurement?.group_result?.used || []) used.add(id);
      }
      const sensors = [...byId.values()];
      const count = sensors.length
        ? T`${sensors.filter((x) => used.has(x.entity_id)).length} van ${sensors.length} sensoren gebruikt`
        : t("Nog geen sensoren toegevoegd");
      return `<div class="detail-row"><span>${t("Sensoren van de ruimte")}</span><b>${count}</b></div>`
        + `<button type="button" class="chip" data-block-toggle="sensoren">${t("Alle sensoren…")}</button>`;
    }
    const state = this._deviceStates[entries[0]];
    if (!state) return `<p class="sub">${t("Laden…")}</p>`;
    if (state.error) return `<p class="sub">${T`Niet beschikbaar: ${esc(state.error)}`}</p>`;
    return this._sensorRows(state);
  },

  // V32 (bouwplan, besloten 23-12 door de eigenaar, "compact"): het rekenpad in twee lagen. De
  // ruimte één keer (Meten en Beslissen: de ruimte leert ook), daaronder per apparaat (Mengen,
  // Uitvoeren, Effect). Elke stap is ingeklapt één regel met de kerngetallen; uitklappen op
  // verzoek (_openLayers). De getallen komen uit learning.py's update_decision via
  // vcc-regelpad.js. Ontbreekt er één, dan staat er "–": nooit iets verzinnen.
  _pathBlock(room) {
    const devices = room.devices || [];
    if (!devices.length) return "";
    const byEntry = new Map();
    for (const d of devices) {
      if (!d.entry_id) continue;
      if (!byEntry.has(d.entry_id)) byEntry.set(d.entry_id, []);
      byEntry.get(d.entry_id).push(d.name);
    }
    const entries = [...byEntry.keys()];
    const M = roomLayers(firstDecision(entries.map((id) => this._deviceStates[id])));
    const SOURCE = {
      sensor_group: t("kamersensoren"),
      heater_minus_lead: t("kachelmeting, min te warm gemeten"),
      heater_reading: t("kachelmeting, nog zonder correctie"),
      none: t("geen meting"),
    };
    const STAGE_LABEL = { off: t("Uit"), low: t("Laag"), medium: t("Midden"), high: t("Hoog") };
    const APPLIED = { learning: t("geleerd advies"), band: t("bandadvies") };
    const meten = M.meten;
    const outside = this._outdoorRows(entries.map((id) => this._deviceStates[id]));
    const beslissen = M.beslissen;
    const roomSteps = `
        ${this._layerStep(`${room.key}/meten`, "meten", t("Meten"),
          `${t("kamer")} ${fmt(meten.room, 1, "°")} · ${t("doel")} ${fmt(meten.target, 1, "°")} · ${t("tekort")} ${fmt(meten.shortfall, 1, "°")}`,
          [
            [t("Kamer"), fmt(meten.room, 1, "°")],
            [t("Bron van de kamertemperatuur"), meten.roomSource ? esc(SOURCE[meten.roomSource] ?? meten.roomSource) : "–"],
            [t("Buiten"), outside.raw],
            ...(outside.used ? [[t("VCC rekent met (wind)"), outside.used]] : []),
            [t("Doel"), fmt(meten.target, 1, "°")],
            [t("Tekort"), fmt(meten.shortfall, 1, "°")],
          ])}
        ${this._layerStep(`${room.key}/beslissen`, "beslissen", t("Beslissen"),
          `${t("band")} ${fmt(beslissen.band, 0, "%")} · ${t("geleerd")} ${fmt(beslissen.learned, 0, "%")}`,
          [
            [t("Bandadvies"), `${esc(STAGE_LABEL[beslissen.bandStage] ?? beslissen.bandStage ?? "–")} · ${fmt(beslissen.band, 0, "%")}`],
            [t("Bandadvies, waarom"), beslissen.bandReason ? bandReasonText(beslissen.bandReason, STAGE_LABEL) : "–"],
            [t("Geleerd advies"), fmt(beslissen.learned, 1, "%")],
            [t("Basis (geleerd vermogen bij dit doel)"), `${fmt(beslissen.base, 1, "%")}${beslissen.baseSource ? ` · ${esc(beslissen.baseSource)}` : ""}`],
            [t("Correctie op het tekort"), fmt(beslissen.correction, 1, "%")],
            [t("Trage correctie"), fmt(beslissen.slow, 1, "%")],
          ])}`;
    const deviceBlocks = entries.map((entryId) => {
      const heading = esc(byEntry.get(entryId).join(", "));
      const state = this._deviceStates[entryId];
      if (!state) return `<div class="sensor-device"><h5>${heading}</h5><p class="sub">${t("Laden…")}</p></div>`;
      if (state.error) return `<div class="sensor-device"><h5>${heading}</h5><p class="sub">${T`Niet beschikbaar: ${esc(state.error)}`}</p></div>`;
      const L = deviceLayers(state.decision, state);
      const staged = devices.some((x) => x.entry_id === entryId && x.backend_kind === "stage");
      const stand = staged ? (STAGE_LABEL[L.uitvoeren.stage] ?? L.uitvoeren.stage ?? "–") : "–";
      const applied = L.uitvoeren.applied ? (APPLIED[L.uitvoeren.applied] ?? L.uitvoeren.applied) : "–";
      const limit = L.uitvoeren.powerLimit ? `<p class="sub limit-note">${esc(powerLimitText(L.uitvoeren.powerLimit, STAGE_LABEL))}</p>` : "";
      const last = backendText(L.effect.lastAction) || "–";
      // De rand links van de kaart is het let-op-signaal (ontwerpregel 11): oranje zodra de huisgrens
      // of het ruimte-maximum deze kachel begrenst.
      return `<div class="sensor-device layer-device${L.uitvoeren.powerLimit ? " limited" : ""}">
          <h5>${heading}</h5>
          ${this._layerStep(`${entryId}/mengen`, "mengen", t("Mengen"),
            `${t("ingreep")} ${fmt(L.mengen.intervention, 0, "%")} · ${t("gevraagd")} ${fmt(L.mengen.requested, 0, "%")}`,
            [
              [t("Bandadvies"), fmt(L.mengen.band, 0, "%")],
              [t("Geleerd advies"), fmt(L.mengen.learned, 0, "%")],
              [t("Ingrijpfactor"), fmt(L.mengen.intervention, 0, "%")],
              [t("Gevraagd"), fmt(L.mengen.requested, 0, "%")],
              [t("Toelichting"), L.mengen.mixReason ? mixReasonText(L.mengen.mixReason) : "–"],
            ])}
          ${this._layerStep(`${entryId}/uitvoeren`, "uitvoeren", t("Uitvoeren"),
            `${staged ? `${t("stand")} ${esc(stand)} · ` : ""}${esc(applied)}`,
            [
              ...(staged ? [[t("Stand"), esc(stand)]] : []),
              [t("Toegepast"), esc(applied)],
              [t("Plan"), L.uitvoeren.plan ? esc(L.uitvoeren.plan) : "–"],
              [t("Wachttijd"), L.uitvoeren.restSeconds == null ? "–" : fmt(L.uitvoeren.restSeconds, 0, " s")],
            ])}${limit}
          ${this._layerStep(`${entryId}/effect`, "effect", t("Effect"),
            esc(last),
            [
              [t("Toegewezen vraag"), fmt(L.effect.allocated, 0, "%")],
              [t("Verdeling over het huis"), fmt(L.effect.houseAllocated, 0, "%")],
              [t("Laatste actie"), esc(last)],
            ])}
        </div>`;
    }).join("");
    return `<div class="device-stack layers">
        <div class="sensor-device layer-room"><h5>${esc(t("Ruimte"))}</h5>${roomSteps}</div>
        ${deviceBlocks}
      </div>`;
  },

  // Eén stap van het rekenpad (V32): een kopregel met de naam en één regel met de kerngetallen,
  // en uitgeklapt de losse waarden. rows: [label, waarde-als-HTML]; de aanroeper zet dynamische
  // tekst door esc(). Standaard ingeklapt; _openLayers onthoudt wat open staat.
  _layerStep(key, layer, title, summaryHtml, rows) {
    const open = this._openLayers.has(key);
    const body = open
      ? `<dl class="layer-body">${rows.map(([label, value]) => `<dt>${esc(label)}</dt><dd>${value}</dd>`).join("")}</dl>`
      : "";
    return `<div class="layer-step layer-${layer}${open ? " open" : ""}">
        <button type="button" class="layer-head" data-layer-toggle="${esc(key)}" aria-expanded="${open ? "true" : "false"}">
          <span class="layer-title">${esc(title)}</span>
          <span class="layer-sum">${summaryHtml}</span>
          <span class="layer-chev" aria-hidden="true">${open ? "▾" : "▸"}</span>
        </button>${body}
      </div>`;
  },

};
