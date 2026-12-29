// Gezondheidscheck (health_check.py): een knop naast "Apparaat wijzigen", gekleurd naar de ernst
// (rood, oranje, groen). De pagina loopt in stappen, net als de wizard: Huis, Ruimtes, Apparaten,
// Klaar. Per stap staan de meldingen in drie categorieën: rood (moet gekoppeld of ingesteld zijn,
// je komt niet verder), oranje (waarschuwing) en info (suggestie). Elke melding heeft een knop
// "Ga naar" naar de plek waar je de instelling wijzigt. Alleen lezen: er verandert niets zonder
// dat je zelf iets opslaat op die plek.
import { T, DOMAIN, btnIcon, esc, fmt, noticeBox, t } from "./common.js";

const STEPS = ["Huis", "Ruimtes", "Apparaten", "Klaar"];
const STEP_OF_SCOPE = { house: 0, room: 1, device: 2 };
const KIND_BOX = { fault: "fault", limit: "limit", info: "info" };
const CATEGORIES = [
  { kind: "fault", heading: "Moet gekoppeld of ingesteld zijn", cls: "state-fault" },
  { kind: "limit", heading: "Waarschuwing", cls: "state-limit" },
  { kind: "info", heading: "Info", cls: "state-info" },
];
const MEASUREMENT = ["sensor_shared", "room_sensor_unavailable", "room_sensor_frozen", "heater_reading_stuck", "learned_reads_too_warm", "reads_too_warm_often", "safety_net_active"];
const KIND_LABEL = { stage: "Elektrische kachel", setpoint: "CV-thermostaat", electric_setpoint: "Elektrische thermostaat", cv_zone: "CV-kraan" };

const TEXT = {
  house_max_missing: { heading: "Huismaximum ontbreekt", text: "VCC weet niet hoeveel stroom het huis mag gebruiken, dus begrenst het de kachels niet.", where: "Waar: Instellingen → Huis → Huismaximum (watt)." },
  house_p1_missing: { heading: "P1-meter ontbreekt", text: "Zonder P1-meter ziet VCC het huisverbruik niet en kan het de grens niet bewaken.", where: "Waar: Instellingen → Huis → P1-meter." },
  house_p1_silent: { heading: "P1-meter geeft geen waarde", text: "VCC heeft al twee minuten niets van de meter gehoord. Het telt nu alleen de eigen kachels mee, niet de rest van het huis.", where: "Waar: controleer de meter in Home Assistant, of kies een andere bij Instellingen → Huis → P1-meter." },
  outdoor_missing: { heading: "Geen buitentemperatuur", text: "VCC gebruikt dan geen weersverwachting en rekent met de binnenmeting alleen.", where: "Waar: Instellingen → Huis → Buitentemperatuur." },
  outdoor_silent: { heading: "Buitentemperatuur geeft geen waarde", text: "Het gekozen weer of de buitensensor geeft niets. VCC rekent nu zonder buitentemperatuur en kijkt niet vooruit.", where: "Waar: controleer de sensor in Home Assistant, of kies een andere bij Instellingen → Huis → Buitentemperatuur." },
  p1_phase_silent: { heading: "Een fase van de P1-meter geeft niets", text: "Een fase geeft al een dag niets. Kies bij Controles welke fasen je ziet; de stroomgrens werkt gewoon door.", where: "Waar: controleer de fasesensoren van je P1-meter in Home Assistant." },
  gas_silent: { heading: "Gasmeter geeft niets", text: "De gekoppelde gasmeter geeft geen waarde. Het gasverbruik ontbreekt tot hij weer meet.", where: "Waar: controleer de meter in Home Assistant." },
  water_silent: { heading: "Watersensor geeft niets", text: "Een gekoppelde watersensor geeft geen waarde. Het tapwaterverbruik klopt dan niet.", where: "Waar: controleer de sensor in Home Assistant." },
  boiler_silent: { heading: "Ketel geeft niets", text: "Een gekoppelde ketelsensor of de CV-regeling geeft geen waarde.", where: "Waar: controleer de ketelkoppeling in Home Assistant." },
  gas_liter_missing: { heading: "Gas per 100 liter niet ingesteld", text: "VCC weet niet hoeveel gas het warme water kost. Warm water telt dan mee als verwarmen, en de gassensoren voor verwarmen en tapwater blijven leeg.", where: "Waar: Instellingen → Huis → Gas → Gas per 100 liter warm water." },
  room_uses_most: { heading: "Een ruimte gebruikt het meeste", text: "", where: "Waar: Huis → Energie." },
  priorities_equal: { heading: "Alle ruimtes even belangrijk", text: "Bij stroomtekort heeft dan geen ruimte voorrang. Geef een ruimte een lagere huisprioriteit als die voor moet gaan.", where: "Waar: Elektrische verwarming → Prioriteiten per ruimte en apparaat." },
  priority_group_big: { heading: "Te veel vermogen op één prioriteit", text: "", where: "Waar: Elektrische verwarming → Prioriteiten per ruimte en apparaat." },
  house_overload: { heading: "Huisgrens overschreden", text: "", where: "Waar: Elektrische verwarming." },
  room_temperature_unknown: { heading: "Temperatuur onbekend", text: "Geen enkele sensor of apparaat in deze ruimte geeft nu een temperatuur.", where: "Waar: de ruimte, blok Sensoren." },
  room_priority_equal: { heading: "Kachels in de ruimte even belangrijk", text: "", where: "Waar: Elektrische verwarming → Prioriteiten per ruimte en apparaat." },
  room_sensor_missing: { heading: "Ruimte zonder kamersensor", text: "Geen werkende kamersensor, kraan- of kachelmeting, dus VCC weet de temperatuur hier niet goed.", where: "Waar: Sensoren van deze ruimte." },
  room_sensor_device_only: { heading: "Kamertemperatuur van de kraan of kachel", text: "VCC gebruikt nu de meting van de kraan of kachel. Een eigen kamersensor meet nauwkeuriger.", where: "Waar: Sensoren van deze ruimte." },
  room_sensor_gone: { heading: "Kamersensor niet beschikbaar", text: "Een kamersensor geeft niets. De andere werkt nog, maar de meting is minder goed.", where: "Waar: Sensoren van deze ruimte." },
  room_max_missing: { heading: "Ruimtemaximum ontbreekt", text: "Deze ruimte heeft meerdere kachels maar geen maximum. Zonder maximum kan één ruimte alle stroom opeisen.", where: "Waar: Instellingen van de ruimte → Ruimtemaximum (watt)." },
  device_unavailable: { heading: "Apparaat niet bereikbaar", text: "VCC kan dit apparaat nu niet sturen of uitlezen.", where: "Waar: controleer het apparaat in Home Assistant." },
  power_high_missing: { heading: "Hoog vermogen niet ingesteld", text: "VCC weet niet wat dit apparaat trekt. Het telt niet mee in de grenzen en wordt niet teruggeschakeld.", where: "Waar: Instellingen van het apparaat → Vermogen hoog (watt)." },
  room_sensor_unavailable: { heading: "Kamersensor onbeschikbaar", text: "", where: "" },
  room_sensor_frozen: { heading: "Kamersensor beweegt niet", text: "", where: "" },
  heater_reading_stuck: { heading: "Kachelmeting beweegt niet", text: "", where: "" },
  sensor_shared: { heading: "Kamersensor bij twee ruimtes", text: "", where: "" },
  reads_too_warm_often: { heading: "Kachel meet vaak te warm", text: "", where: "" },
  learned_reads_too_warm: { heading: "Kachel meet geleerd te warm", text: "", where: "" },
  safety_net_active: { heading: "Vangnet actief", text: "", where: "" },
  learning_not_started: { heading: "Nog niet geleerd", text: "VCC heeft voor deze kachel nog geen metingen geleerd. Dat komt vanzelf met de tijd.", where: "Niet instelbaar: VCC leert dit zelf." },
};

const CHECKS = [
  { name: "Huismaximum", what: "Is er een maximum voor de huisaansluiting ingevuld.", now: "max", todo: "Vul het in bij Huis > Instellingen, met daarnaast de reserve.", codes: ["house_max_missing", "house_overload"] },
  { name: "P1-meter", what: "Is de meter gekoppeld en geeft hij waarden. Na 2 minuten stilte telt VCC alleen de kachels.", now: "p1", todo: "Kies de meter bij Huis > Instellingen, of kijk in Home Assistant of hij nog meet.", codes: ["house_p1_missing", "house_p1_silent"] },
  { name: "Fasen van de P1-meter", what: "VCC kijkt een dag lang: pas als een fase zo lang niets geeft, meldt hij het.", now: "phases", todo: "Zet hieronder per fase aan wat je wilt zien.", codes: ["p1_phase_silent"] },
  { name: "Buitentemperatuur", what: "Is er een weer of buitensensor, en geeft die iets.", now: "outdoor", todo: "Kies een andere bron bij Huis > Instellingen.", codes: ["outdoor_missing", "outdoor_silent"] },
  { name: "Gasmeter", what: "Optioneel. Geeft de gekoppelde meter iets.", now: "gas", todo: "Kijk in Home Assistant of de meter nog meet.", codes: ["gas_silent", "gas_liter_missing"] },
  { name: "Verdeling van het verbruik", what: "Gebruikt een ruimte vandaag meer dan de helft van de verwarming.", now: "use", todo: "Kijk bij die ruimte of het doel, een open raam of de sensor klopt.", codes: ["room_uses_most"] },
  { name: "Warm water", what: "Optioneel. Geven de watersensoren iets.", now: "water", todo: "Kijk in Home Assistant of de sensor nog meet.", codes: ["water_silent"] },
  { name: "Ketel", what: "Optioneel. Geven de gekoppelde ketelsensoren en de CV-regeling iets.", now: "boiler", todo: "Kijk in Home Assistant of de ketelkoppeling nog werkt.", codes: ["boiler_silent"] },
  { name: "Prioriteiten", what: "Heeft één prioriteit niet meer vermogen dan het huis mag, en heeft een volle ruimte een volgorde.", now: "priorities", todo: "Stel de volgorde in bij Elektrische verwarming → Prioriteiten per ruimte en apparaat.", codes: ["priorities_equal", "priority_group_big", "room_priority_equal"] },
  { name: "Kamersensoren", what: "Heeft elke ruimte een werkende meting.", now: "rooms", todo: "Kies sensoren bij de ruimte.", codes: ["room_sensor_missing", "room_sensor_device_only", "room_sensor_gone", "room_sensor_unavailable", "room_sensor_frozen", "sensor_shared", "room_temperature_unknown"] },
  { name: "Maximum per ruimte", what: "Is bij meer apparaten een maximum voor de ruimte ingevuld.", now: "roommax", todo: "Vul het in bij de ruimte.", codes: ["room_max_missing"] },
  { name: "Apparaten bereikbaar", what: "Geeft elk apparaat zijn stand door.", now: "reach", todo: "Controleer stroom en wifi van het apparaat.", codes: ["device_unavailable"] },
  { name: "Vermogen op Hoog", what: "Weet VCC wat elke elektrische kachel trekt.", now: "high", todo: "Vul het in bij het apparaat, of meet het met de vermogentest.", codes: ["power_high_missing"] },
  { name: "Leren", what: "Is het opwarmgedrag van elke kachel al geleerd.", now: "learn", todo: "Niets doen: VCC leert dit vanzelf tijdens het stoken.", codes: ["learning_not_started"] },
  { name: "Metingen van de kachels", what: "Klopt wat de kachels melden met wat je verwacht.", now: "measure", todo: "Open de melding: daar staat wat je kunt doen.", codes: [] },
];

export const healthMethods = {

  // silent = een stille ververping (elke 5 minuten): geen "Laden…" in beeld, en bij een fout blijft het vorige resultaat staan.
  async _healthLoad(silent = false) {
    if (!silent) this._healthLoading = true;
    try {
      this._health = await this._hass.callWS({ type: `${DOMAIN}/panel/health_check` });
      this._healthAt = Date.now();
    } catch (err) {
      if (!silent || !this._health) this._health = { error: err?.message || String(err) };
    }
    if (!silent) this._healthLoading = false;
    this._render();
  },

  // Eén bron voor wat er mis is: de check van de server, via een abonnement. Die stuurt hem meteen, bij
  // elke wijziging en elke 30 seconden. Aandacht en de checkpagina rekenen zelf niets uit.
  _healthSubscribe() {
    if (this._healthSub !== undefined || !this._hass?.connection) return;
    this._healthSub = null; // aanvraag loopt
    this._hass.connection.subscribeMessage(
      (health) => this._onPushedHealth(health),
      { type: `${DOMAIN}/panel/health/subscribe` },
    ).then((unsub) => {
      if (this._healthSub === undefined) { unsub(); return; } // ondertussen niet meer nodig
      this._healthSub = unsub;
    }).catch(() => { this._healthSub = undefined; });
  },

  _onPushedHealth(health) {
    const before = JSON.stringify(this._health ?? null);
    this._health = health;
    this._healthAt = Date.now();
    this._healthLoading = false;
    if (JSON.stringify(health) === before) return;
    const active = this.shadowRoot?.activeElement;
    if (this._wizard || (active && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName))) { this._stalePush = true; return; }
    this._renderPushed();
  },

  // De kleur van de knop: rood als er iets moet, oranje bij een waarschuwing, anders groen.
  // Leeg zolang de check nog niet is geladen.
  _healthLevel() {
    if (!this._health || this._health.error) return "";
    const list = this._health.findings || [];
    if (list.some((f) => f.kind === "fault")) return "fault";
    if (list.some((f) => f.kind === "limit")) return "limit";
    return "ok";
  },

  _healthStepOf(f) {
    return STEP_OF_SCOPE[f.scope] ?? 0;
  },

  _healthAction(action, el) {
    if (action === "open") {
      this._view = "house";
      this._healthView = { step: Number(el?.dataset?.n) || 0 };
      this._health = undefined;
      this._render();
      return;
    }
    if (action === "close") { this._healthView = null; this._render(); return; }
    if (action === "refresh") { this._health = undefined; this._render(); return; }
    if (action === "fix") { this._healthFix(el.dataset.scope, el.dataset.key); return; }
    const v = this._healthView;
    if (!v) return;
    if (action === "step") v.step = Number(el.dataset.n) || 0;
    if (action === "tab") v.tab = el.dataset.tab;
    this._render();
  },

  // Naar de plek van een melding: het huis (Instellingen van het huis), of de ruimte (en daarin
  // het apparaat). De gewone navigatie van het paneel doet het werk: dezelfde knop wordt aangeklikt.
  _healthFix(scope, key) {
    this._healthView = null;
    if (scope === "house") {
      // Prioriteiten staan in het Vermogen-blok, de rest van het huis in Instellingen.
      this._view = "house";
      this._openHouseBlocks.add(key === "priorities" ? "elektrisch" : "instellingen");
      this._render();
      return;
    }
    const roomKey = scope === "room" ? key
      : (this._health?.rooms || []).find((r) => (r.devices || []).some((d) => d.entry_id === key))?.key;
    this._render();
    if (roomKey) this.shadowRoot.querySelector(`[data-room="${CSS.escape(roomKey)}"]`)?.click();
  },

  _healthName(entityId) {
    return this._hass?.states?.[entityId]?.attributes?.friendly_name || entityId;
  },

  // Wat er per stap gekoppeld is, zodat je ziet welke sensoren en apparaten er al zijn.
  _healthLinked(step) {
    const h = this._health;
    if (step === 0) {
      // Zonder huisgegevens (bijv. een oud antwoord van de server) geen "niet gekoppeld" tonen.
      if (!h.house) return `<p class="sub">${esc(t("Laden…"))}</p>`;
      const house = h.house;
      const row = (label, value, ok) => ({
        ok,
        html: `<div class="health-row"><span>${esc(t(label))}</span><span>${ok ? "✓" : "!"} ${value}</span></div>`,
      });
      const rows = [
        row("P1-meter", house.p1_power_sensor ? esc(this._healthName(house.p1_power_sensor)) : esc(t("Niet gekoppeld")), !!house.p1_power_sensor),
        row("Buitenbron", house.outdoor_weather || house.outdoor_sensor
          ? esc(this._healthName(house.outdoor_weather || house.outdoor_sensor)) : esc(t("Niet gekoppeld")), !!(house.outdoor_weather || house.outdoor_sensor)),
        row("Huismaximum", house.max_power_watts ? `${esc(house.max_power_watts)} W` : esc(t("Niet ingesteld")), !!house.max_power_watts),
      ];
      // Eerst wat aandacht nodig heeft, daarna wat in orde is (ontwerpregel 14).
      return rows.sort((a, b) => Number(a.ok) - Number(b.ok)).map((r) => r.html).join("");
    }
    if (step === 1) {
      // Per ruimte één kaart met een rand in de ernst (ontwerpregel 11): rood = geen temperatuur,
      // oranje = alleen de temperatuur van een kraan of kachel, geen rand = in orde.
      const roomKind = (key) => {
        const fs = (h.findings || []).filter((f) => f.scope === "room" && f.key === key);
        return fs.some((f) => f.kind === "fault") ? "fault" : fs.some((f) => f.kind === "limit") ? "limit" : "";
      };
      // Eerst de ruimtes met aandacht, daarna de ruimtes die in orde zijn (ontwerpregel 14).
      const rank = { fault: 0, limit: 1, "": 2 };
      return [...(h.rooms || [])].sort((a, b) => rank[roomKind(a.key)] - rank[roomKind(b.key)]).map((r) => {
        const kind = roomKind(r.key);
        const gone = new Set(r.sensors_unusable || []);
        const lines = (r.sensors || []).length
          ? (r.sensors || []).map((s) => gone.has(s)
            ? `<div class="room-sensor limit">! ${esc(this._healthName(s))} · ${esc(t("Niet beschikbaar"))}</div>`
            : `<div class="room-sensor ok">✓ ${esc(this._healthName(s))}</div>`).join("")
          : `<div class="room-sensor ${kind || "limit"}">! ${esc(t("Geen kamersensor"))}</div>`;
        return `<div class="health-room ${kind}"><div class="health-room-head"><b>${esc(r.name)}</b></div>${lines}</div>`;
      }).join("") || `<p class="sub">${esc(t("Geen ruimtes gevonden."))}</p>`;
    }
    if (step === 2) {
      const items = (h.rooms || []).flatMap((r) => (r.devices || []).map((d) => {
        const bad = (h.findings || []).some((f) => f.scope === "device" && f.key === d.entry_id && f.kind === "fault");
        const html = `<div class="health-row"><span>${esc(d.name)}<span class="sub health-kind">${esc(t(KIND_LABEL[d.backend_kind] || "Apparaat"))}</span></span><span class="health-val">${bad ? "!" : "✓"} ${esc(r.name)}</span></div>`;
        return { bad, html };
      }));
      // Eerst de apparaten met een fout, daarna de rest (ontwerpregel 14).
      return items.sort((a, b) => Number(b.bad) - Number(a.bad)).map((i) => i.html).join("")
        || `<p class="sub">${esc(t("Geen apparaten gevonden."))}</p>`;
    }
    return "";
  },

  // Eén melding: de tekst, de waar-regel en de knop "Ga naar" naar de juiste plek.
  // Meldingen met getallen: de tekst wordt hier gemaakt.
  _healthText(f) {
    const p = f.params || {};
    const kw = (watts) => fmt((watts || 0) / 1000, 1, " kW");
    if (f.code === "house_overload") return T`De P1 meet ${kw(p.p1_watts)}, het huismaximum is ${kw(p.max_watts)}.`;
    if (f.code === "room_uses_most") return T`Deze ruimte gebruikte vandaag ongeveer ${p.percent}% van alle verwarming. Klopt dat niet met wat je verwacht, kijk dan naar het doel, een open raam of de sensor.`;
    if (f.code === "priority_group_big") {
      return T`Prioriteit ${p.priority}: ${p.rooms} ruimtes vragen samen ${kw(p.demand_watts)}, het huis mag ${kw(p.limit_watts)}. Bij tekort krijgt ieder weinig en sommige niets. Geef de belangrijkste ruimtes een lager getal (0 gaat voor).`;
    }
    if (f.code === "room_priority_equal") {
      return T`Samen ${kw(p.demand_watts)}, de ruimte mag ${kw(p.limit_watts)}. Ze delen dat. Moet er een voorgaan, geef die een lager getal.`;
    }
    return null;
  },

  // Dezelfde melding voor meerdere ruimtes staat in één blok, met een regel per ruimte.
  _healthItems(items) {
    const equal = items.filter((f) => f.code === "room_priority_equal");
    if (equal.length < 2) return items.map((f) => this._healthItem(f)).join("");
    const kw = (watts) => fmt((watts || 0) / 1000, 1, " kW");
    const lines = equal.map((f) => esc(T`${f.name || f.key}: samen ${kw(f.params?.demand_watts)}, de ruimte mag ${kw(f.params?.limit_watts)}`));
    const spec = TEXT.room_priority_equal;
    const button = `<button type="button" class="btn-pill health-go" data-health="fix" data-scope="house" data-key="priorities">${btnIcon("external")}${esc(t("Ga naar"))}: ${esc(t("Elektrische verwarming"))}</button>`;
    return items.filter((f) => f.code !== "room_priority_equal").map((f) => this._healthItem(f)).join("")
      + `<div class="health-item ${KIND_BOX[equal[0].kind] || "limit"}">${noticeBox(t(spec.heading),
        [esc(t("In deze ruimtes delen de kachels wat de ruimte mag. Moet er een voorgaan, geef die een lager getal.")), lines.join("<br>")],
        `${esc(t(spec.where))}<br>${button}`, KIND_BOX[equal[0].kind] || "limit")}</div>`;
  },

  _healthItem(f) {
    const toPriorities = f.code === "room_priority_equal";
    const place = toPriorities ? t("Elektrische verwarming") : f.scope === "house" ? t(f.key === "priorities" ? "Elektrische verwarming" : "Huis-instellingen") : (f.name || f.key);
    const button = `<button type="button" class="btn-pill health-go" data-health="fix" data-scope="${toPriorities ? "house" : esc(f.scope)}" data-key="${toPriorities ? "priorities" : esc(f.key)}">${btnIcon("external")}${esc(t("Ga naar"))}: ${esc(place)}</button>`;
    if (MEASUREMENT.includes(f.code)) {
      const whose = f.name && f.scope !== "house" ? `<p class="sub"><b>${esc(f.name)}</b></p>` : "";
      return `<div class="health-item ${KIND_BOX[f.kind] || "limit"}">${whose}${this._warnBoxes([{ code: f.code, ...(f.params || {}) }])}<p class="health-where">${button}</p></div>`;
    }
    const spec = TEXT[f.code] || { heading: "Melding", text: "", where: "" };
    const who = f.name && f.scope !== "house" ? `${esc(f.name)}: ` : "";
    // Waar de melding zelf iets vraagt (een sensor, een getal), staat de invoer er meteen bij.
    // Anders blijft de verwijzing "Ga naar".
    const control = this._healthControl(f);
    // Eén balk per melding: de rand in de kleur van de ernst (rood, oranje of grijs), zodat elk probleem
    // los van de andere te zien is (de eigenaar, 2026-12-24).
    return `<div class="health-item ${KIND_BOX[f.kind] || "limit"}">${noticeBox(t(spec.heading), [who + esc(this._healthText(f) ?? t(spec.text))], `${esc(t(spec.where))}<br>${control || button}`, KIND_BOX[f.kind] || "limit")}</div>`;
  },

  // De invoer per soort melding (de eigenaar, 2026-12-24: bij "niet gekoppeld" direct kiezen uit een
  // lijst). Alleen voor een beheerder; de bestaande kiezers en invoervelden, zodat de opslag en de
  // grenzen dezelfde zijn als in Instellingen en het Vermogen-blok.
  _healthControl(f) {
    if (!this._hass?.user?.is_admin) return "";
    const house = this._health?.house || {};
    const room = (this._health?.rooms || []).find((r) => r.key === f.key);
    const firstDevice = room?.devices?.[0]?.entry_id;
    const number = (attrs, label, { min = 0, max = null, step = 100 } = {}) => `<label class="health-field"><span>${esc(t(label))}</span>
      <input type="number" min="${min}" ${max === null ? "" : `max="${max}"`} step="${step}" ${attrs}></label>`;
    switch (f.code) {
      case "house_p1_missing":
      case "house_p1_silent":
        return `<div class="health-pick">${this._entityPicker("p1_power_sensor", house.p1_power_sensor)}</div>`;
      case "p1_phase_silent":
        return this._healthPhaseToggle(house);
      case "gas_silent":
      case "water_silent":
      case "boiler_silent":
        return "";
      case "outdoor_silent":
      case "outdoor_missing":
        return `<div class="health-pick">${this._houseOutdoorPicker()}</div>`;
      case "house_max_missing":
        return number('data-house-power=""', "Huismaximum (watt)");
      case "room_sensor_missing":
      case "room_sensor_device_only":
      case "room_sensor_gone":
        return firstDevice ? `<div class="health-pick">${this._sensorEditor(firstDevice)}</div>` : "";
      case "room_max_missing":
        return number(`data-room-max-power="${esc(f.key)}"`, "Ruimtemaximum (watt)");
      case "gas_liter_missing":
        return number('data-house-gas-liter=""', "Gas per 100 liter warm water (m³)", { max: 10, step: 0.01 });
      case "power_high_missing":
        return number(`data-device-set="power_high_watts|${esc(f.key)}"`, "Vermogen hoog (watt)", { min: 50, max: 5000, step: 50 });
      default:
        return "";
    }
  },

  // Per fase aan of uit, met wat die fase nu geeft.
  _healthPhaseToggle(house) {
    const hidden = house.hidden_phases || [];
    return `<div class="health-phases">${[1, 2, 3].map((n) => {
      const watts = house.phases?.[n - 1];
      const quiet = house.phase_quiet_hours?.[n - 1];
      const day = quiet == null ? "" : quiet >= 24 ? t("al een dag niets") : T`${Math.floor(quiet)} van 24 uur niets`;
      return `<label class="health-toggle"><input type="checkbox" data-house-phase="${n}" ${hidden.includes(n) ? "" : "checked"}> L${n} · ${watts == null ? esc(day || t("geen waarde")) : `${esc(Math.round(watts))} W`}${quiet != null && quiet < 24 ? ` <span class="detail-progress health-run"><span style="width:${Math.round((quiet / 24) * 100)}%"></span></span>` : ""}</label>`;
    }).join("")}</div>`;
  },

  // Wat er nu gemeten of ingevuld is, per controle.
  _healthNow(kind) {
    const h = this._health;
    const house = h.house || {};
    const rooms = h.rooms || [];
    const devices = rooms.flatMap((r) => r.devices || []);
    const electric = devices.filter((d) => d.backend_kind === "stage" || d.backend_kind === "electric_setpoint");
    const stage = devices.filter((d) => d.backend_kind === "stage");
    const value = (id) => {
      const s = this._hass?.states?.[id];
      // Home Assistant's eigen woorden voor de toestand, in de taal van de gebruiker (geen "cloudy").
      return s ? this._hass.formatEntityState?.(s) ?? `${s.state} ${s.attributes.unit_of_measurement || ""}`.trim() : "–";
    };
    const off = t("niet gekoppeld");
    const list = (ids) => (ids?.length ? ids.map((id) => `${this._healthName(id)}: ${value(id)}`).join(", ") : off);
    const of = (n, total) => T`${n} van ${total}`;
    switch (kind) {
      case "use": return "";
      case "max": return house.max_power_watts ? `${house.max_power_watts} W` : off;
      case "p1": return house.p1_power_sensor ? value(house.p1_power_sensor) : off;
      case "phases": return house.has_phases ? "" : t("Geen fasesensoren gevonden: er zijn geen balkjes.");
      case "outdoor": { const id = house.outdoor_weather || house.outdoor_sensor; return id ? `${this._healthName(id)}: ${value(id)}` : off; }
      case "gas": return house.gas_sensor ? value(house.gas_sensor) : off;
      case "water": return list(house.water_sensors);
      case "boiler": return house.boiler_sensors?.length
        ? of(house.boiler_sensors.filter((id) => !["unavailable", "unknown", undefined].includes(this._hass?.states?.[id]?.state)).length, house.boiler_sensors.length) : off;
      case "priorities": {
        const levels = new Map();
        for (const r of rooms) {
          const watts = (r.devices || []).reduce((sum, d) => sum + (d.power_high_watts || 0), 0);
          if (!watts) continue;
          const level = r.house_priority || 0;
          const seen = levels.get(level) || { rooms: 0, watts: 0 };
          levels.set(level, { rooms: seen.rooms + 1, watts: seen.watts + watts });
        }
        return [...levels].sort((a, b) => a[0] - b[0])
          .map(([level, v]) => (v.rooms === 1 ? T`prioriteit ${level}: 1 ruimte, ${fmt(v.watts / 1000, 1, " kW")}`
            : T`prioriteit ${level}: ${v.rooms} ruimtes, ${fmt(v.watts / 1000, 1, " kW")}`)).join(" · ") || off;
      }
      case "rooms": return of(rooms.filter((r) => (r.sensors || []).length > (r.sensors_unusable || []).length).length, rooms.length);
      case "roommax": return of(rooms.filter((r) => r.room_max_power_watts).length, rooms.length);
      case "reach": return of(devices.filter((d) => d.available !== false).length, devices.length);
      case "high": return of(electric.filter((d) => d.power_high_watts).length, electric.length);
      case "learn": return of(stage.filter((d) => d.learned_samples).length, stage.length);
      default: return "";
    }
  },

  // Wanneer de controle liep en wanneer hij weer loopt.
  _healthRun() {
    const every = 30 * 1000;
    const gone = this._healthAt ? Math.min(every, Date.now() - this._healthAt) : 0;
    const last = this._healthAt ? new Date(this._healthAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "–";
    return `<p class="sub">${esc(T`Direct bij een wijziging, en elke 30 seconden. Laatst bijgewerkt ${last}.`)}</p><div class="detail-progress health-run"><span style="width:${Math.round((gone / every) * 100)}%"></span></div>`;
  },

  // Het tabje Controles: wat VCC nakijkt, wat hij nu ziet, en wat je kunt doen.
  _healthChecks() {
    const all = this._health.findings || [];
    const house = this._health.house || {};
    const known = CHECKS.flatMap((c) => c.codes);
    const rows = CHECKS.map((c) => {
      const hits = all.filter((f) => (c.codes.length ? c.codes.includes(f.code) : !known.includes(f.code)));
      const cls = hits.some((f) => f.kind === "fault") ? "fault" : hits.some((f) => f.kind === "limit") ? "limit" : hits.length ? "info" : "ok";
      const now = this._healthNow(c.now);
      const extra = c.now === "phases" && house.has_phases && this._hass?.user?.is_admin ? this._healthPhaseToggle(house) : "";
      return `<div class="health-row health-step ${cls}"><span>${esc(t(c.name))}<span class="sub health-kind">${esc(t(c.what))}</span>${now ? `<span class="sub health-kind">${esc(t("Nu"))}: ${esc(now)}</span>` : ""}${hits.length ? `<span class="health-kind">${esc(t("Wat je kunt doen"))}: ${esc(t(c.todo))}</span>` : ""}${extra}</span><span class="health-val">${hits.length ? hits.length : "✓"}</span></div>`;
    }).join("");
    return `${this._healthRun()}<div class="health-linked">${rows}</div>`;
  },

  _healthCategories(step) {
    const list = (this._health?.findings || []).filter((f) => this._healthStepOf(f) === step);
    return CATEGORIES.map((c) => {
      const items = list.filter((f) => f.kind === c.kind);
      if (!items.length) return "";
      return `<h4 class="health-cat ${c.cls}">${esc(t(c.heading))} (${items.length})</h4>${this._healthItems(items)}`;
    }).join("") || `<p class="sub">${esc(t("Geen meldingen in deze stap."))}</p>`;
  },

  // Samenvatting bovenaan: het totaal, zodat je in één oogopslag ziet of er iets moet.
  _healthSummary() {
    const all = this._health.findings || [];
    const reds = all.filter((f) => f.kind === "fault").length;
    const orange = all.filter((f) => f.kind === "limit").length;
    const grey = all.filter((f) => f.kind === "info").length;
    const level = reds ? "fault" : orange ? "limit" : "ok";
    const head = reds ? t("Er moet nog iets gekoppeld worden.") : t("Alles wat nodig is, is gekoppeld.");
    const warn = orange && !reds ? ` ${t("Er zijn wel waarschuwingen.")}` : "";
    return `<div class="health-summary ${level}"><b>${esc(head)}${esc(warn)}</b>
      <p class="sub">${reds} ${esc(t("noodzakelijk"))} · ${orange} ${esc(t("waarschuwing"))} · ${grey} ${esc(grey === 1 ? t("suggestie") : t("suggesties"))}</p></div>`;
  },

  // Zijmenu links: de stappen 1 t/m 4 met hun status. Geen Volgende of Terug: je klikt gewoon op de stap.
  _healthNav() {
    const v = this._healthView || { step: 0 };
    return STEPS.map((name, n) => {
      const list = (this._health.findings || []).filter((f) => this._healthStepOf(f) === n);
      const cls = list.some((f) => f.kind === "fault") ? "fault" : list.some((f) => f.kind === "limit") ? "limit" : "ok";
      return `<button type="button" class="health-nav-item ${cls}" data-health="step" data-n="${n}" aria-pressed="${n === v.step}"><span>${n + 1}. ${esc(t(name))}</span><b>${cls === "ok" ? "✓" : esc(t(cls === "fault" ? "noodzakelijk" : "waarschuwing"))}</b></button>`;
    }).join("");
  },

  // De stap Klaar: per stap het aantal rode en oranje punten.
  // Zelfde rijvorm als de stap Apparaten (ontwerpregel 19): naam links met de aantallen eronder, status rechts.
  // Punten met aandacht staan bovenaan, met een rand in hun kleur (ontwerpregel 14).
  _healthOverviewRows() {
    const rows = STEPS.slice(0, -1).map((name, n) => {
      const list = (this._health.findings || []).filter((f) => this._healthStepOf(f) === n);
      const reds = list.filter((f) => f.kind === "fault").length;
      const orange = list.filter((f) => f.kind === "limit").length;
      const cls = reds ? "fault" : orange ? "limit" : "ok";
      const status = cls === "ok" ? "✓" : esc(t(cls === "fault" ? "noodzakelijk" : "waarschuwing"));
      const html = `<div class="health-row health-step ${cls}"><span>${n + 1}. ${esc(t(name))}<span class="sub health-kind">${reds} ${esc(t("noodzakelijk"))} · ${orange} ${esc(t("waarschuwing"))}</span></span><span class="health-val">${status}</span></div>`;
      return { rank: cls === "fault" ? 0 : cls === "limit" ? 1 : 2, html };
    });
    return rows.sort((a, b) => a.rank - b.rank).map((r) => r.html).join("");
  },

  _healthPage() {
    const v = this._healthView || { step: 0 };
    if (!this._health && !this._healthLoading) this._healthLoad();
    this._healthSubscribe();
    if (!this._health || this._healthLoading) {
      return `<div class="card detail-frame"><h3>${esc(t("Gezondheidscheck"))}</h3><p class="sub">${esc(t("Laden…"))}</p></div>`;
    }
    if (this._health.error) {
      return `<div class="card detail-frame"><h3>${esc(t("Gezondheidscheck"))}</h3><p class="sub">${esc(this._health.error)}</p></div>`;
    }
    const last = v.step === STEPS.length - 1;
    const main = last
      ? `<div class="health-linked">${this._healthOverviewRows()}</div>`
      : `${this._healthCategories(v.step)}<div class="health-linked">${this._healthLinked(v.step)}</div>`;
    return `<div class="card detail-frame health-frame">
      <h3>${esc(t("Gezondheidscheck"))}</h3>
      <p class="sub">${esc(t("Alleen lezen: VCC past hier niets aan. Elke melding zegt waar je het instelt."))}</p>
      ${this._healthSummary()}
      <div class="health-tabs">${[["alerts", "Meldingen"], ["checks", "Controles"]].map(([id, label]) =>
    `<button type="button" class="btn-pill" data-health="tab" data-tab="${id}" aria-pressed="${(v.tab || "alerts") === id}">${esc(t(label))}</button>`).join("")}</div>
      ${v.tab === "checks" ? this._healthChecks() : `<div class="health-body">
        <nav class="health-nav" aria-label="${esc(t("Stappen"))}">${this._healthNav()}</nav>
        <div class="health-main">${main}</div>
      </div>`}
      <div class="wiz-foot">
        <button type="button" class="btn-pill" data-health="refresh">${esc(t("Opnieuw controleren"))}</button>
        <button type="button" class="btn-pill" data-health="close">${esc(t("Sluiten"))}</button>
      </div>
    </div>`;
  },

  // Voor "Aandacht" op de huiskaart: elke oranje of rode melding van de check, een regel per soort.
  // Onbereikbare apparaten staan er al per apparaat; suggesties horen alleen in de check zelf.
  _healthAttention() {
    const groups = new Map();
    for (const f of this._health?.findings || []) {
      if (f.kind === "info" || f.code === "device_unavailable" || f.code === "room_temperature_unknown") continue;
      const group = groups.get(f.code) || { kind: f.kind, names: [], count: 0, step: this._healthStepOf(f) };
      group.count += 1;
      if (f.scope !== "house" && f.name) group.names.push(f.name);
      groups.set(f.code, group);
    }
    return [...groups].map(([code, g]) => {
      const heading = t(TEXT[code]?.heading || "Meting van een kachel");
      const who = g.count === 1 ? g.names[0] : T`${g.count} keer`;
      return { key: `health:${code}`, kind: g.kind, healthStep: g.step, text: who ? `${esc(heading)}: ${esc(who)}` : esc(heading) };
    });
  },

  // De knop naast "Apparaat wijzigen": kleur en icoon volgen de ernst.
  _healthButton() {
    const level = this._healthLevel();
    if (!this._health && !this._healthLoading) this._healthLoad();
    this._healthSubscribe();
    return `<button type="button" class="btn-pill health-btn health-${level || "loading"}" data-health="open">${btnIcon("health")}${esc(t("Gezondheidscheck"))}</button>`;
  },
};
