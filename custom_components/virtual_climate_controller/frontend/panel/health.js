// Gezondheidscheck (health_check.py): een knop naast "Apparaat wijzigen", gekleurd naar de ernst
// (rood, oranje, groen). De pagina loopt in stappen, net als de wizard: Huis, Ruimtes, Apparaten,
// Klaar. Per stap staan de meldingen in drie categorieën: rood (moet gekoppeld of ingesteld zijn,
// je komt niet verder), oranje (waarschuwing) en info (suggestie). Elke melding heeft een knop
// "Ga naar" naar de plek waar je de instelling wijzigt. Alleen lezen: er verandert niets zonder
// dat je zelf iets opslaat op die plek.
import { DOMAIN, btnIcon, esc, noticeBox, t } from "./common.js";

const STEPS = ["Huis", "Ruimtes", "Apparaten", "Klaar"];
const STEP_OF_SCOPE = { house: 0, room: 1, device: 2 };
const KIND_BOX = { fault: "fault", limit: "limit", info: "info" };
const CATEGORIES = [
  { kind: "fault", heading: "Moet gekoppeld of ingesteld zijn", cls: "state-fault" },
  { kind: "limit", heading: "Waarschuwing", cls: "state-limit" },
  { kind: "info", heading: "Info", cls: "state-info" },
];
const MEASUREMENT = ["sensor_shared", "room_sensor_unavailable", "reads_too_warm_often", "safety_net_active"];
const KIND_LABEL = { stage: "Elektrische kachel", setpoint: "CV-thermostaat", electric_setpoint: "Elektrische thermostaat", cv_zone: "CV-kraan" };

const TEXT = {
  house_max_missing: { heading: "Huismaximum ontbreekt", text: "VCC weet niet hoeveel stroom het huis mag gebruiken, dus begrenst het de kachels niet.", where: "Waar: Instellingen → Huis → Huismaximum (watt)." },
  house_p1_missing: { heading: "P1-meter ontbreekt", text: "Zonder P1-meter ziet VCC het huisverbruik niet en kan het de grens niet bewaken.", where: "Waar: Instellingen → Huis → P1-meter." },
  outdoor_missing: { heading: "Geen buitentemperatuur", text: "VCC gebruikt dan geen weersverwachting en rekent met de binnenmeting alleen.", where: "Waar: Instellingen → Huis → Buitentemperatuur." },
  priorities_equal: { heading: "Alle ruimtes even belangrijk", text: "Bij stroomtekort schakelt VCC dan geen voorkeur in. Stel per ruimte een huisprioriteit in als je dat wilt.", where: "Waar: Vermogen → Prioriteiten per ruimte en apparaat." },
  room_sensor_missing: { heading: "Ruimte zonder kamersensor", text: "Deze ruimte heeft geen kamersensor en geen kraan die de temperatuur meldt. Zonder kamermeting weet VCC de temperatuur van deze ruimte niet goed.", where: "Waar: Sensoren van deze ruimte." },
  room_sensor_device_only: { heading: "Kamertemperatuur van de kraan", text: "Deze ruimte heeft geen kamersensor. VCC gebruikt de temperatuur die de kraan zelf meldt. Een eigen kamersensor meet nauwkeuriger.", where: "Waar: Sensoren van deze ruimte." },
  room_sensor_gone: { heading: "Kamersensor niet beschikbaar", text: "Een van de kamersensoren van deze ruimte is weg of geeft geen waarde. De andere werkt nog, dus VCC meet nog wel, maar minder goed.", where: "Waar: Sensoren van deze ruimte." },
  room_max_missing: { heading: "Ruimtemaximum ontbreekt", text: "Deze ruimte heeft meerdere kachels maar geen maximum. Zonder maximum kan één ruimte alle stroom opeisen.", where: "Waar: Instellingen van de ruimte → Ruimtemaximum (watt)." },
  device_unavailable: { heading: "Apparaat niet bereikbaar", text: "VCC kan dit apparaat nu niet sturen of uitlezen.", where: "Waar: controleer het apparaat in Home Assistant." },
  power_high_missing: { heading: "Hoog vermogen niet ingesteld", text: "De kachel heeft geen hoog-stand. VCC kan dan niet afschalen tussen de standen.", where: "Waar: Instellingen van het apparaat → Vermogen hoog (watt)." },
  learning_not_started: { heading: "Nog niet geleerd", text: "VCC heeft voor deze kachel nog geen metingen geleerd. Dat komt vanzelf met de tijd.", where: "Niet instelbaar: VCC leert dit zelf." },
};

export const healthMethods = {

  // silent = een stille ververping (elke 5 minuten): geen "Laden…" in beeld, en bij een fout blijft het vorige resultaat staan.
  async _healthLoad(silent = false) {
    if (!silent) this._healthLoading = true;
    try {
      this._health = await this._hass.callWS({ type: `${DOMAIN}/panel/health_check` });
    } catch (err) {
      if (!silent || !this._health) this._health = { error: err?.message || String(err) };
    }
    if (!silent) this._healthLoading = false;
    this._render();
  },

  // De check ververst zichzelf elke 5 minuten, licht: alleen als het paneel zichtbaar is en niet getypt wordt.
  _healthStartTimer() {
    if (this._healthTimer) return;
    this._healthTimer = setInterval(() => this._healthTick(), 5 * 60 * 1000);
  },

  async _healthTick() {
    if (!this.isConnected || document.hidden || !this._hass || this._healthLoading || this._wizard) return;
    const active = this.shadowRoot?.activeElement;
    if (active && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName)) return;
    await this._healthLoad(true);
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
      this._healthView = { step: 0 };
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
  _healthItem(f) {
    const place = f.scope === "house" ? t(f.key === "priorities" ? "Vermogen" : "Huis-instellingen") : (f.name || f.key);
    const button = `<button type="button" class="btn-pill health-go" data-health="fix" data-scope="${esc(f.scope)}" data-key="${esc(f.key)}">${btnIcon("external")}${esc(t("Ga naar"))}: ${esc(place)}</button>`;
    if (MEASUREMENT.includes(f.code)) {
      return `<div class="health-item ${KIND_BOX[f.kind] || "limit"}">${this._warnBoxes([{ code: f.code, ...(f.params || {}) }])}<p class="health-where">${button}</p></div>`;
    }
    const spec = TEXT[f.code] || { heading: "Melding", text: "", where: "" };
    const who = f.name && f.scope !== "house" ? `${esc(f.name)}: ` : "";
    // Waar de melding zelf iets vraagt (een sensor, een getal), staat de invoer er meteen bij.
    // Anders blijft de verwijzing "Ga naar".
    const control = this._healthControl(f);
    // Eén balk per melding: de rand in de kleur van de ernst (rood, oranje of grijs), zodat elk probleem
    // los van de andere te zien is (de eigenaar, 2026-12-24).
    return `<div class="health-item ${KIND_BOX[f.kind] || "limit"}">${noticeBox(t(spec.heading), [who + esc(t(spec.text))], `${esc(t(spec.where))}<br>${control || button}`, KIND_BOX[f.kind] || "limit")}</div>`;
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
        return `<div class="health-pick">${this._entityPicker("p1_power_sensor", house.p1_power_sensor)}</div>`;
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
      case "power_high_missing":
        return number(`data-device-set="power_high_watts|${esc(f.key)}"`, "Vermogen hoog (watt)", { min: 50, max: 5000, step: 50 });
      default:
        return "";
    }
  },

  _healthCategories(step) {
    const list = (this._health?.findings || []).filter((f) => this._healthStepOf(f) === step);
    return CATEGORIES.map((c) => {
      const items = list.filter((f) => f.kind === c.kind);
      if (!items.length) return "";
      return `<h4 class="health-cat ${c.cls}">${esc(t(c.heading))} (${items.length})</h4>${items.map((f) => this._healthItem(f)).join("")}`;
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
    this._healthStartTimer();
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
      <div class="health-body">
        <nav class="health-nav" aria-label="${esc(t("Stappen"))}">${this._healthNav()}</nav>
        <div class="health-main">${main}</div>
      </div>
      <div class="wiz-foot">
        <button type="button" class="btn-pill" data-health="refresh">${esc(t("Opnieuw controleren"))}</button>
        <button type="button" class="btn-pill" data-health="close">${esc(t("Sluiten"))}</button>
      </div>
    </div>`;
  },

  // De knop naast "Apparaat wijzigen": kleur en icoon volgen de ernst.
  _healthButton() {
    const level = this._healthLevel();
    if (!this._health && !this._healthLoading) this._healthLoad();
    this._healthStartTimer();
    return `<button type="button" class="btn-pill health-btn health-${level || "loading"}" data-health="open">${btnIcon("health")}${esc(t("Gezondheidscheck"))}</button>`;
  },
};
