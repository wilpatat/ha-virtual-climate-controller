import { fitsField, SENSOR_FIELDS } from "./vcc-sensors.js";
import { colorVars, ringSvg } from "./vcc-colors.js";
import { encodeAddress, decodeAddress } from "./vcc-address.js";
import { houseChartSources, sourceIds, gasIsMeter, numericPoints, houseHeatKinds, boilerSummary, boilerModulation } from "./vcc-house-charts.js";
import { DOMAIN, ICONS_SM, PREFS_KEY, T, btnIcon, esc, fmt, loadPrefs, MANUAL_POWERS, MANUAL_POWER_LABEL, noticeBox, num, setLang, stateSig, t, controlState, syncFormControl } from "./panel/common.js";
import { wizardMethods } from "./panel/wizard.js";
import { settingsMethods } from "./panel/settings.js";
import { healthMethods } from "./panel/health.js";
import { parseVersion, RELEASES_URL, storePath, updateInfo } from "./panel/version.js";
import { chartsMethods } from "./panel/charts.js";
import { networkMethods } from "./panel/network.js";
import "./vcc-power-test.js"; // de vermogentest (alleen voor de beheerder), onder de VCC-pagina
import { roomsMethods } from "./panel/rooms.js";
import { houseMethods } from "./panel/house.js";
import { matchChildren, nodeKey } from "./vcc-morph.js";
import { FIELD_CSS } from "./vcc-fields.js";

const VCC_VERSION = "0.11.0b7";

function versionBadge(states, panels) {
  const now = parseVersion(VCC_VERSION);
  const update = updateInfo(states);
  const link = update.entityId ? ` data-more-info="${esc(update.entityId)}"` : "";
  const tag = (v) => (v.pre ? ` <em>${esc(v.pre)}</em>` : "");
  const title = !update.known ? t("Updates niet bekend: VCC is niet via HACS geïnstalleerd")
    : update.latest ? t("Er is een nieuwe versie") : t("Dit is de nieuwste versie");
  const next = update.latest;
  const info = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/></svg>`;
  const more = storePath(panels)
    ? `<button type="button" class="hb-info" data-vcc-store title="${t("VCC in HACS openen")}" aria-label="${t("VCC in HACS openen")}">${info}</button>`
    : `<a class="hb-info" href="${RELEASES_URL}" target="_blank" rel="noopener noreferrer" title="${t("Release-notes op GitHub")}" aria-label="${t("Release-notes op GitHub")}">${info}</a>`;
  return `<span class="hb-version">
    <button type="button"${link} title="${esc(title)}"><i class="${update.known ? "ok" : ""}"></i>v${esc(now.number)}${tag(now)}</button>
    ${next ? `<button type="button" class="hb-new ${next.pre ? "beta" : "release"}"${link}>${next.pre ? T`Nieuw: ${esc(next.number)} ${esc(next.pre)}` : T`Nieuwe versie ${esc(next.number)}`}</button>` : ""}
    ${more}
  </span>`;
}

class VccPanelDev extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._rooms = null;
    this._house = null;
    this._floors = null;
    this._areas = null;
    this._error = null;
    this._selected = null;
    this._view = "rooms";
    // Huis is geen aparte tab meer naast Ruimtes (2026-12-16, derde ronde): het staat als
    // kaartje in het linkermenu en toont rechts een eigen pagina met deze subnavigatie.
    this._fetchedAt = null;
    // Welke verdiepingen zijn ingeklapt in het Huis-overzicht (op naam) -- los van <details>
    // bijgehouden, zodat de verticale hoofdleiding (zie _houseNetwork) nooit van een
    // meekrimpend element afhangt en dus overeind blijft, in- of uitgeklapt.
    this._collapsedFloors = new Set();
    // V32: welke stappen van het Regelpad open staan (sleutel "<ruimte of apparaat>/<stap>").
    this._openLayers = new Set();
    // Fase 3 (bouwplan): de vaste blokken van een ruimte-detail (Regelpad/Optimalisatie/
    // Sensoren/Instellingen) staan als knoppenrij bovenaan, niet als losse klapkoppen door
    // de pagina -- welke blokken open staan, per ruimte-detail, zelfde idee als de
    // in/uitklapbare verdiepingen hierboven. "Regelpad" staat standaard open.
    // Sinds 2026-12-22 standaard niets open (was: Bediening + Regelpad), tenzij er een
    // eerdere keuze onthouden is - zie loadPrefs(). Huis heeft een eigen set, want het
    // heeft andere panelen (Netwerk, Instellingen).
    const prefs = loadPrefs();
    this._openBlocks = new Set(Array.isArray(prefs.roomBlocks) ? prefs.roomBlocks : []);
    // Ketel en SAT zijn sinds 2026-12-22 samen de tab CV: een onthouden "ketel"/"sat" opent CV.
    this._openHouseBlocks = new Set((Array.isArray(prefs.houseBlocks) ? prefs.houseBlocks : [])
      .map((k) => (k === "ketel" || k === "sat" ? "cv" : k)));
    // Gas vandaag: de meterstand van middernacht, één keer per dag opgehaald (zie _ensureGasToday).
    this._gasDayBase = null;
    this._prefRoom = typeof prefs.room === "string" ? prefs.room : null;
    // Ruimtelijst: grote kaarten of kleine tegels (icoon met naam), op elk schermformaat te kiezen.
    // Zonder eigen keuze begint een breed scherm groot en een telefoon klein.
    this._navOpen = typeof prefs.navOpen === "boolean" ? prefs.navOpen : !window.matchMedia("(max-width: 720px)").matches;
    // Zonder onthouden keuze opent het paneel op Huis (was: altijd de eerste ruimte).
    this._view = prefs.view === "rooms" ? "rooms" : "house";
    // V29 (bouwplan 2026-12-23): wijzigingen in de instellingen wachten op Opslaan. Sleutel per
    // veld (attribuut=waarde), met de functie die hem opslaat. _leaveAsk = de vraag "opslaan,
    // negeren of annuleren?" als je wegnavigeert met niet-opgeslagen wijzigingen.
    this._pending = new Map();
    this._leaveAsk = null;
    this._lastHash = location.hash || "";
    // V30: het adres in de hash wint van de onthouden keuze (F5, herstart en terugknop).
    const addr = decodeAddress(location.hash);
    if (addr) {
      if (addr.view) this._view = addr.view;
      if (addr.room) this._prefRoom = addr.room;
      if (addr.roomBlocks) this._openBlocks = new Set(addr.roomBlocks);
      if (addr.houseBlocks) this._openHouseBlocks = new Set(addr.houseBlocks.map((k) => (k === "ketel" || k === "sat" ? "cv" : k)));
    }
    window.addEventListener("popstate", () => {
      const target = decodeAddress(location.hash) || {};
      if (this._pending.size) {
        // Terug met niet-opgeslagen wijzigingen: eerst de vraag, en de hash weer op de huidige plek.
        history.pushState(null, "", this._lastHash);
        this._askLeave(() => { this._applyAddress(target); this._syncAddress(); });
        return;
      }
      this._healthView = null; // de check zit niet in het adres: terug sluit hem
      this._applyAddress(target);
      this._render();
    });
    // F5 of sluiten met niet-opgeslagen wijzigingen: de browser vraagt zelf (het paneel kan die tekst niet kiezen).
    window.addEventListener("beforeunload", (e) => {
      if (this._pending.size) { e.preventDefault(); e.returnValue = ""; }
    });
    // V4: velden waarvoor "toon alle sensoren" gekozen is (alleen deze sessie).
    this._showAllSensors = new Set();
    // Welke ruimte nu de kleine thermostaat-keuzelijst onder de wijzerplaat toont (bij
    // meerdere apparaten met een climate-entiteit), of null (2026-12-16, achtste ronde).
    this._thermostatPickerFor = null;
    // Stap B/C (Regelpad-samenvatting, Sensoren): panel/state per apparaat, lazy opgehaald
    // zodra een van deze blokken openstaat -- niet vooraf voor elk apparaat in elke ruimte,
    // dat zijn onnodige websocket-calls. "Regelpad" staat standaard open, zie _openBlocks.
    this._deviceStates = {};
    this._STATE_BLOCKS = new Set(["regelpad", "sensoren", "optimalisatie", "bediening"]);
    // Tijdvenster van de regelpad-historie, in uren (zie panel/path.js). Standaard: laatste uur.
    this._pathWindow = 1;
    // Stap G: history/history_during_period per apparaat, zelfde lazy-aanpak als
    // _deviceStates hierboven - alleen opgehaald zodra "grafieken" openstaat.
    this._deviceHistory = {};
    this._HISTORY_BLOCKS = new Set(["grafieken"]);
    // Instellingen: panel/settings per apparaat (number.SPECS met min/max/eenheid/omschrijving),
    // zelfde lazy-aanpak als _deviceStates/_deviceHistory hierboven.
    this._deviceSettings = {};
    this._SETTINGS_BLOCKS = new Set(["instellingen"]);
    // Interactieve zoom/pan-grafiek: per apparaat (device.key) een ingezoomd venster of null
    // (hele periode); _hiddenSeries is bewust gedeeld over apparaten (dezelfde serie-namen
    // overal), zelfde keuze als vcc-panel.js's this._hidden.
    this._chartView = {};
    this._hiddenSeries = new Set();
    this._chartSpecs = {};
    // Huis-grafieken (bouwplan stap 4): één gedeelde geschiedenis voor alle Huis-reeksen,
    // pas opgehaald als het paneel Grafieken op Huis voor het eerst open gaat.
    this._houseHistory = null;
    // Wizard "Apparaat toevoegen" (bouwplan stap 6a): null = dicht, anders de keuzes tot nu toe.
    this._wizard = null;
    // Grafieken op hun echte breedte tekenen (2026-12-23, de eigenaar: "x,y as grafiek niet
    // leesbaar"): met een vaste viewBox van 320 werden de as-labels in een smalle kaart
    // verkleind tot ~6 px, en in een brede kaart bleef de grafiek klein. Per grafiek de gemeten
    // breedte van zijn kader, en opnieuw meten als het paneel van grootte verandert.
    this._chartWidths = {};
    this._chartRO = typeof ResizeObserver === "function" ? new ResizeObserver(() => this._measureCharts()) : null;
    this._chartRO?.observe(this);
    // Verwacht-en-gedaan-grafiek (deel 2): forecasts/path per entry_id (controller), niet per
    // device.key - meerdere kleppen van één cv_zone-controller delen dezelfde voorspellingen/
    // beslissingen, dus die hoeven niet dubbel opgehaald te worden.
    this._deviceForecasts = {};
    this._devicePath = {};
    // De bedienkaart op de vermogentest staat dicht tot je hem opent.
    this._powerControlOpen = false;
    this._calOpen = new Set(); // opengeklapte kalibratie-uitleg per apparaat
    // Een ander apparaat gekozen op de testpagina: de ruimte ervan wordt de gekozen ruimte, zodat de
    // bedienkaart dezelfde knoppen en dezelfde gegevens gebruikt als de ruimtepagina.
    this.shadowRoot.addEventListener("vcc-power-pick", () => {
      const room = this._powerRoom();
      if (room && room.key !== this._selected) { this._selected = room.key; this._ensureDeviceStates(); }
      this._render();
    });
    // Een open vak (de prioriteitstabel) blijft open bij een nieuwe weergave, bijvoorbeeld na Opslaan.
    // "toggle" bubbelt niet, daarom luisteren we in de capture-fase.
    this.shadowRoot.addEventListener("toggle", (e) => {
      if (e.target instanceof HTMLDetailsElement && e.target.classList.contains("prio-details")) this._prioOpen = e.target.open;
      if (e.target instanceof HTMLDetailsElement && e.target.classList.contains("power-control")) this._powerControlOpen = e.target.open;
      if (e.target instanceof HTMLDetailsElement && e.target.classList.contains("cal-help")) {
        if (e.target.open) this._calOpen.add(e.target.dataset.fold); else this._calOpen.delete(e.target.dataset.fold);
      }
    }, true);
    this.shadowRoot.addEventListener("click", (e) => {
      if (e.target.closest("[data-nav-toggle]")) {
        this._navOpen = !this._navOpen;
        this._focusAfter = "[data-nav-toggle]";
        this._savePrefs();
        this._render();
        return;
      }
      // V29: de vraag bij het wegnavigeren (Opslaan / Negeren / Annuleren).
      const leave = e.target.closest("[data-leave]");
      if (leave) { this._handleLeave(leave.dataset.leave); return; }
      // V29: Opslaan of Negeren van één wijziging (de knop onder het veld).
      const saveOne = e.target.closest("[data-save-one]");
      if (saveOne) { const sigs = saveOne.dataset.saveOne.split("|"); (async () => { for (const s of sigs) await this._saveOne(s); })(); return; }
      const discardOne = e.target.closest("[data-discard-one]");
      if (discardOne) {
        for (const s of discardOne.dataset.discardOne.split("|")) {
          // Negeren zet het veld terug op de opgeslagen waarde (de waarde uit de weergave), anders blijft de getypte staan.
          const p = this._pending.get(s);
          const el = p && [...this.shadowRoot.querySelectorAll(`[${p.attr}]`)].find((x) => x.getAttribute(p.attr) === p.value);
          if (el && "value" in el) el.value = el.defaultValue;
          this._pending.delete(s);
        }
        this._render();
        return;
      }
      // V36c: het beste voorstel met één klik, en "toon alle sensoren" zet het filter uit.
      const pickBest = e.target.closest("[data-pick-best]");
      if (pickBest) {
        const [field, id] = pickBest.dataset.pickBest.split("|");
        const el = this.shadowRoot.querySelector(`ha-entity-picker[data-house-outdoor="${field}"]`);
        if (el) this._stageHouseField(el, field, id);
        return;
      }
      const pickAll = e.target.closest("[data-pick-all]");
      if (pickAll) { this._showAllSensors.add(pickAll.dataset.pickAll); this._render(); return; }
      // V29: wegnavigeren (ruimte, Huis, blok) met niet-opgeslagen wijzigingen vraagt eerst.
      const nav = e.target.closest("[data-view], [data-room], [data-block-toggle], [data-house-block]");
      if (nav && this._pending.size) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const attr = ["data-view", "data-room", "data-block-toggle", "data-house-block"].find((a) => nav.hasAttribute(a));
        const value = nav.getAttribute(attr);
        this._askLeave(() => {
          const again = [...this.shadowRoot.querySelectorAll(`[${attr}]`)].find((x) => x.getAttribute(attr) === value);
          again?.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
        });
        return;
      }
      // Stap 6c: kamersensor toevoegen/verwijderen (Sensoren, beheerders).
      const sensorAdd = e.target.closest("[data-sensor-add]");
      if (sensorAdd) {
        const id = sensorAdd.dataset.sensorAdd;
        const pick = [...this.shadowRoot.querySelectorAll("[data-sensor-pick]")].find((s) => s.dataset.sensorPick === id);
        if (pick?.value) this._stageRoomSensors(id, (list) => [...list, { entity_id: pick.value, include: true, weight: 1, correction: 0 }]);
        return;
      }
      const sensorRemove = e.target.closest("[data-sensor-remove]");
      if (sensorRemove) {
        const gone = sensorRemove.dataset.sensorId;
        this._stageRoomSensors(sensorRemove.dataset.sensorRemove, (list) => list.filter((s) => s.entity_id !== gone));
        return;
      }
      const linkBtn = e.target.closest("[data-radiator-link]");
      if (linkBtn) { this._linkRadiator(linkBtn.dataset.radiatorLink, linkBtn.dataset.roomKey); return; }
      const healthEl = e.target.closest("[data-health]");
      if (healthEl) { this._healthAction(healthEl.dataset.health, healthEl); return; }
      const wiz = e.target.closest("[data-wiz]");
      if (wiz) { this._wizardAction(wiz.dataset.wiz, wiz); return; }
      const tab = e.target.closest("[data-view]");
      if (tab) {
        this._view = tab.dataset.view;
        this._savePrefs();
        this._render();
        return;
      }
      // Huis-knoppenrij (2026-12-22): zelfde aan/uit-panelen als bij een ruimte, eigen set.
      const houseBlock = e.target.closest("[data-house-block]");
      if (houseBlock) {
        const key = houseBlock.dataset.houseBlock;
        if (this._openHouseBlocks.has(key)) this._openHouseBlocks.delete(key);
        else this._openHouseBlocks.add(key);
        if (this._openHouseBlocks.has(key)) this._houseBlockOpened(key);
        this._savePrefs();
        this._render();
        return;
      }
      const floorToggle = e.target.closest("[data-floor-toggle]");
      if (floorToggle) {
        const key = floorToggle.dataset.floorToggle;
        if (this._collapsedFloors.has(key)) this._collapsedFloors.delete(key);
        else this._collapsedFloors.add(key);
        this._render();
        return;
      }
      // Eigen, voorvoegsel-sleutel (niet dezelfde als data-floor-toggle hierboven) zodat
      // het in-/uitklappen van een verdieping in het Euroms-schema los staat van hetzelfde
      // in het CV-schema - allebei tonen dezelfde verdiepingnamen, maar zijn onafhankelijke
      // schema's met hun eigen in-/uitgeklapt-status.
      const euromFloorToggle = e.target.closest("[data-eurom-floor-toggle]");
      if (euromFloorToggle) {
        const key = `eurom-${euromFloorToggle.dataset.euromFloorToggle}`;
        if (this._collapsedFloors.has(key)) this._collapsedFloors.delete(key);
        else this._collapsedFloors.add(key);
        this._render();
        return;
      }
      // Panelen, geen popups (2026-12-16, achtste ronde - teruggedraaid op uitdrukkelijke
      // instructie: "de popups moeten geen popups zijn maar vensters die eronder worden
      // weergegeven of niet, in vaste volgorde"): een knop zet zijn paneel aan/uit in
      // _openBlocks, meerdere tegelijk open mag, de volgorde ligt vast in _roomDetailBlocks'
      // BLOCKS-array (niet de klikvolgorde). _openBlocks is dus weer zowel zichtbaarheid als
      // het lazy-load-spoor, zoals vóór het (losgelaten) dialoogsysteem.
      const layerToggle = e.target.closest("[data-layer-toggle]");
      if (layerToggle) {
        const key = layerToggle.dataset.layerToggle;
        if (this._openLayers.has(key)) this._openLayers.delete(key);
        else this._openLayers.add(key);
        this._render();
        return;
      }
      const blockToggle = e.target.closest("[data-block-toggle]");
      if (blockToggle) {
        const key = blockToggle.dataset.blockToggle;
        if (this._openBlocks.has(key)) this._openBlocks.delete(key);
        else this._openBlocks.add(key);
        if (this._STATE_BLOCKS.has(key) && this._openBlocks.has(key)) this._ensureDeviceStates();
        if (key === "pathhist" && this._openBlocks.has(key)) this._ensureDeviceForecasts();
        if (this._HISTORY_BLOCKS.has(key) && this._openBlocks.has(key)) { this._ensureDeviceHistories(); this._ensureDeviceForecasts(); }
        if (this._SETTINGS_BLOCKS.has(key) && this._openBlocks.has(key)) this._ensureDeviceSettings();
        this._savePrefs();
        this._render();
        return;
      }
      const backToRoom = e.target.closest("[data-back-to-room]");
      if (backToRoom) {
        this._backToRoom(backToRoom.dataset.backToRoom);
        return;
      }
      const stepper = e.target.closest("[data-room-target]");
      if (stepper) {
        this._stepRoomTarget(Number(stepper.dataset.roomTarget));
        return;
      }
      // Temperatuurwijzerplaat opent de thermostaat van het echte apparaat (2026-12-16,
      // achtste ronde): bij precies één apparaat met een climate-entiteit meteen HA's eigen
      // more-info-venster erop, bij meerdere eerst een kleine keuzelijst (toggle, zelfde rij).
      if (e.target.classList?.contains("vcc-dialog-backdrop") || e.target.closest("[data-detail-close]")) {
        this._closeDetail();
        return;
      }
      const detailMore = e.target.closest("[data-detail-more]");
      if (detailMore) {
        this._detail = null;
        this._openHouseTarget(detailMore.dataset.detailMore);
        return;
      }
      // Een ruimte in het venster openen sluit het venster (de klik gaat verder naar data-room).
      if (this._detail && e.target.closest(".vcc-dialog [data-room]")) this._detail = null;
      // Dempen op het Huis-overzicht (Aandacht): demp, herstel, en toon of verberg de gedempte rijen.
      const mute = e.target.closest("[data-mute]");
      if (mute) { this._mute(mute.dataset.mute, mute.dataset.muteEntry); return; }
      const unmute = e.target.closest("[data-unmute]");
      if (unmute) { this._unmute(unmute.dataset.unmute); return; }
      if (e.target.closest("[data-show-muted]")) { this._showMuted = !this._showMuted; this._render(); return; }
      const houseOpen = e.target.closest("[data-house-open]");
      if (houseOpen) {
        this._openDetail(houseOpen.dataset.houseOpen, houseOpen);
        return;
      }
      if (e.target.closest("[data-vcc-store]")) {
        history.pushState(null, "", storePath(this._hass?.panels));
        window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
        return;
      }
      const moreInfo = e.target.closest("[data-more-info]");
      if (moreInfo) {
        this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: moreInfo.dataset.moreInfo }, bubbles: true, composed: true }));
        return;
      }
      const dialPick = e.target.closest("[data-thermostat-pick]");
      if (dialPick) {
        this.dispatchEvent(new CustomEvent("hass-more-info", {
          detail: { entityId: dialPick.dataset.thermostatPick }, bubbles: true, composed: true,
        }));
        this._thermostatPickerFor = null;
        this._render();
        return;
      }
      const dial = e.target.closest("[data-dial-thermostat]");
      if (dial) {
        const roomKey = dial.dataset.dialThermostat;
        const r = (this._rooms || []).find((x) => x.key === roomKey);
        const ids = [...new Set((r?.devices || []).map((d) => d.climate_entity_id).filter(Boolean))];
        if (ids.length === 1) {
          this.dispatchEvent(new CustomEvent("hass-more-info", { detail: { entityId: ids[0] }, bubbles: true, composed: true }));
        } else if (ids.length > 1) {
          this._thermostatPickerFor = this._thermostatPickerFor === roomKey ? null : roomKey;
          this._render();
        }
        return;
      }
      const hvac = e.target.closest("[data-hvac]");
      if (hvac) { const [entryId, mode] = hvac.dataset.hvac.split("|"); this._setHvac(entryId, mode); return; }
      const opmode = e.target.closest("[data-opmode]");
      if (opmode) { const [entryId, mode] = opmode.dataset.opmode.split("|"); this._setOperatingMode(entryId, mode); return; }
      const manual = e.target.closest("[data-manual-power]");
      if (manual) { const [entryId, power] = manual.dataset.manualPower.split("|"); this._setManualPower(entryId, power); return; }
      const roomChoice = e.target.closest("[data-room-choice]");
      if (roomChoice) {
        const [roomKey, key, value] = roomChoice.dataset.roomChoice.split("|");
        this._setRoomSetting(roomKey, key, key === "keep_learning" ? value === "1" : value);
        return;
      }
      const resetLearn = e.target.closest("[data-reset-learning]");
      if (resetLearn) {
        const roomKey = resetLearn.dataset.resetLearning;
        if (this._confirmResetLearning === roomKey) { this._resetLearning(this._rooms.find((r) => r.key === roomKey)); }
        else { this._confirmResetLearning = roomKey; this._render(); }
        return;
      }
      const resetCal = e.target.closest("[data-reset-calibration]");
      if (resetCal) {
        const entryId = resetCal.dataset.resetCalibration;
        if (this._confirmResetCalibration === entryId) { this._resetCalibration(entryId); }
        else { this._confirmResetCalibration = entryId; this._render(); }
        return;
      }
      const pathWin = e.target.closest("[data-path-window]");
      if (pathWin) { this._pathWindow = Number(pathWin.dataset.pathWindow); this._render(); return; }
      const expRegelpad = e.target.closest("[data-export-regelpad]");
      if (expRegelpad) { this._exportRegelpad(expRegelpad.dataset.exportRegelpad); return; }
      const openIntegration = e.target.closest("[data-open-integration]");
      if (openIntegration) {
        history.pushState(null, "", `/config/integrations/integration/${DOMAIN}`);
        window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
        return;
      }
      if (e.target.closest("[data-export-system]")) { this._exportSystem(); return; }
      if (e.target.closest("[data-import-system]")) { this.shadowRoot.querySelector("[data-system-file]")?.click(); return; }
      const expBackup = e.target.closest("[data-export-backup]");
      if (expBackup) { this._exportBackup(expBackup.dataset.exportBackup); return; }
      const impBackup = e.target.closest("[data-import-backup]");
      if (impBackup) {
        const entryId = impBackup.dataset.importBackup;
        this.shadowRoot.querySelector(`[data-backup-file="${entryId}"]`)?.click();
        return;
      }
      const zoomBtn = e.target.closest("[data-zoom]");
      if (zoomBtn) { this._zoomChart(zoomBtn.dataset.zoom, zoomBtn.closest("[data-chart]")?.dataset.chart); return; }
      if (e.target.closest("[data-panel-reload]")) { this._reloadFresh(); return; }
      const energyMore = e.target.closest("[data-energy-more]");
      if (energyMore) {
        const what = energyMore.dataset.energyMore;
        this._energyOpen = this._energyOpen || new Set();
        if (!this._energyOpen.delete(what)) this._energyOpen.add(what);
        this._render();
        return;
      }
      const energyRange = e.target.closest("[data-energy-range]");
      if (energyRange) { this._setEnergyRange(energyRange.dataset.energyRange); return; }
      if (e.target.closest("[data-energy-apply]")) {
        const at = (name) => { const el = this.shadowRoot.querySelector(`[data-energy-${name}]`); return el?.value ? new Date(el.value).getTime() : NaN; };
        const from = at("from"), to = at("to");
        if (Number.isFinite(from) && Number.isFinite(to) && to > from) { this._energyCustom = [from, to]; this._loadEnergyPeriod(from, to); }
        return;
      }
      const rangeBtn = e.target.closest("[data-range]");
      if (rangeBtn) { const [id, hours] = rangeBtn.dataset.range.split("|"); this._setChartRange(id, Number(hours)); return; }
      const customToggle = e.target.closest("[data-custom-range-toggle]");
      if (customToggle) {
        const id = customToggle.dataset.customRangeToggle;
        this._customRangeOpen = this._customRangeOpen === id ? null : id;
        this._render();
        return;
      }
      const customApply = e.target.closest("[data-custom-apply]");
      if (customApply) {
        const id = customApply.dataset.customApply;
        const fromEl = this.shadowRoot.querySelector(`[data-custom-from="${CSS.escape(id)}"]`);
        const toEl = this.shadowRoot.querySelector(`[data-custom-to="${CSS.escape(id)}"]`);
        const fromMs = fromEl?.value ? new Date(fromEl.value).getTime() : NaN;
        const toMs = toEl?.value ? new Date(toEl.value).getTime() : NaN;
        if (Number.isFinite(fromMs) && Number.isFinite(toMs)) this._setCustomRange(id, fromMs, toMs);
        return;
      }
      const seriesBtn = e.target.closest("[data-series]");
      if (seriesBtn) {
        const key = seriesBtn.dataset.series;
        if (this._hiddenSeries.has(key)) this._hiddenSeries.delete(key); else this._hiddenSeries.add(key);
        this._render();
        return;
      }
      const row = e.target.closest("[data-room]");
      if (!row) return;
      this._selected = row.dataset.room;
      // Een ruimte-kaart aanklikken, ook vanuit Huis-overzicht of de huisbalk, springt naar
      // de ruimte in Ruimtes - zelfde patroon als de oude ruimtebalk al had (navigatie naar
      // componenten werkte hier nog niet, op instructie van de eigenaar 2026-12-16 hersteld).
      this._view = "rooms";
      // De detailkaart (Verwarming/Leren/Sensoren) staat altijd zichtbaar en leest
      // panel/state - dus altijd ophalen, niet alleen als een paneel open staat (dat ging
      // toevallig goed zolang Bediening/Regelpad standaard open stonden, tot 2026-12-22).
      this._ensureDeviceStates();
      if (this._openBlocks.has("pathhist")) this._ensureDeviceForecasts();
      // Grafieken staat sinds de tiende ronde weer achter een knop (zie _roomDetailBlocks) -
      // de historie wordt dus weer pas opgehaald zodra dat paneel voor het eerst open gaat
      // (data-block-toggle-handler hierboven), niet meer onvoorwaardelijk bij elke ruimtewissel.
      if ([...this._openBlocks].some((k) => this._HISTORY_BLOCKS.has(k))) { this._ensureDeviceHistories(); this._ensureDeviceForecasts(); }
      if ([...this._openBlocks].some((k) => this._SETTINGS_BLOCKS.has(k))) this._ensureDeviceSettings();
      this._savePrefs();
      this._render();
    });
    // V36c: een keuze in de kiezer van HA (value-changed) is gewoon een wijziging van dat veld.
    this.shadowRoot.addEventListener("value-changed", (e) => {
      const el = e.target.closest?.("ha-entity-picker[data-house-outdoor]");
      if (!el) return;
      this._stageHouseField(el, el.dataset.houseOutdoor, e.detail?.value ?? "");
    });
    // De kiezer van HA komt pas als hij geladen is; dan opnieuw tekenen zodat hij er staat.
    customElements.whenDefined?.("ha-entity-picker").then(() => { if (this._hass) this._render(); });
    this.shadowRoot.addEventListener("keydown", (e) => {
      const seg = e.target.closest?.("[data-house-open][role=button]");
      if (e.key === "Escape" && this._detail) { e.preventDefault(); this._closeDetail(); return; }
      if (seg && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); this._openDetail(seg.dataset.houseOpen, seg); return; }
      // Ruimtekaarten (lijst en schema) en de Huis-kaart: Enter/spatie doet hetzelfde als klikken.
      const card = e.target.closest?.("[data-room][role=button], [data-view][role=button]");
      if (card && card === e.target && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        const key = card.dataset.room ?? card.dataset.view;
        // Ruimte in de lijst houdt de focus (een kaart in het schema verdwijnt met de wissel).
        if (card.dataset.room !== undefined) this._focusAfter = `.room-card[data-room="${CSS.escape(key)}"]`;
        card.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
      }
    });
    // Tijdens het typen in de wizard: alleen de waarde bijwerken en de knop Volgende aan/uit
    // zetten, zonder opnieuw te tekenen (dat zou de cursor uit het veld halen).
    this.shadowRoot.addEventListener("input", (e) => {
      const el = e.target.closest?.("[data-wiz-field]");
      if (!el || !this._wizard || !(el.type === "number" || el.type === "text")) return;
      const w = this._wizard;
      const name = el.dataset.wizField;
      w[name] = el.type === "number" ? (el.value === "" ? "" : Number(el.value)) : el.value;
      const steps = this._wizardSteps(w);
      const last = w.step === steps.length - 1;
      const blocked = last ? steps.map((x) => this._wizardBlocked(w, x)).find(Boolean) : this._wizardBlocked(w, steps[w.step]);
      const btn = this.shadowRoot.querySelector("[data-wiz=next], [data-wiz=finish]");
      if (btn) btn.disabled = !!blocked;
      let why = this.shadowRoot.querySelector(".wiz-why");
      if (!why && blocked) {
        why = document.createElement("p");
        why.className = "sub wiz-why";
        this.shadowRoot.querySelector(".wiz-buttons")?.before(why);
      }
      if (why) why.textContent = blocked || "";
      this.shadowRoot.querySelector(".wiz-error")?.remove();
      w.error = null;
    });
    this.shadowRoot.addEventListener("change", (e) => {
      const wizField = e.target.closest("[data-wiz-field]");
      if (wizField) { this._wizardField(wizField); return; }
      const radiatorSensor = e.target.closest("[data-radiator-sensor]");
      if (radiatorSensor) { this._setRadiatorSensor(radiatorSensor.dataset.radiatorSensor, radiatorSensor.value); return; }
      const input = e.target.closest("[data-setting]");
      if (input) {
        const [entryId, key] = input.dataset.setting.split("|");
        const raw = input.value;
        this._stage(input, "data-setting", input.dataset.setting, () => this._setValue(entryId, key, Number(raw)));
        return;
      }
      const outdoor = e.target.closest("[data-house-outdoor]");
      if (outdoor && outdoor.value === "__all__") {
        const field = outdoor.dataset.houseOutdoor;
        this._showAllSensors.add(field);
        this._render();
        // 2026-12-22, op verzoek van de eigenaar: na "toon alle sensoren" klapt de (nieuw
        // getekende) lijst meteen weer open, i.p.v. dat je hem nog eens moet aanklikken.
        // showPicker() mag alleen kort na een klik; lukt dat niet, dan staat de focus erop.
        const again = this.shadowRoot.querySelector(`select[data-house-outdoor="${field}"]`);
        if (again) {
          again.focus();
          try { again.showPicker?.(); } catch (err) { /* geen klik-activatie meer: alleen focus */ }
        }
      } else if (outdoor && outdoor.dataset.houseOutdoor.startsWith("boiler_")) {
        // Paneel Ketel (stap 4): de ketelvelden staan samen onder house.boiler.
        const raw = outdoor.value;
        const field = outdoor.dataset.houseOutdoor;
        this._stage(outdoor, "data-house-outdoor", field, () => this._setHouse("boiler", { [field.slice(7)]: raw || null }));
      } else if (outdoor) {
        const raw = outdoor.value;
        const field = outdoor.dataset.houseOutdoor;
        this._stage(outdoor, "data-house-outdoor", field, () => this._setHouse(field, raw));
      }
      const houseGasOther = e.target.closest("[data-house-gas-other]");
      if (houseGasOther) { this._setHouse("gas_other_appliances", houseGasOther.checked); return; }
      const houseGas = e.target.closest("[data-house-gas-max]");
      if (houseGas) {
        const raw = houseGas.value;
        this._stage(houseGas, "data-house-gas-max", "", () => this._setHouse("gas_max_m3h", raw.trim() === "" ? null : Number(raw)));
        return;
      }
      const houseGasLiter = e.target.closest("[data-house-gas-liter]");
      if (houseGasLiter) {
        const raw = houseGasLiter.value;
        this._stage(houseGasLiter, "data-house-gas-liter", "", () => this._setHouse("gas_per_liter_hot_water", raw.trim() === "" ? null : Number(raw) / 100));
        return;
      }
      const houseGasKwh = e.target.closest("[data-house-gas-kwh]");
      if (houseGasKwh) {
        const raw = houseGasKwh.value;
        this._stage(houseGasKwh, "data-house-gas-kwh", "", () => this._setHouse("gas_kwh_per_m3", raw.trim() === "" ? null : Number(raw)));
        return;
      }
      const housePower = e.target.closest("[data-house-power]");
      if (housePower) {
        const raw = housePower.value;
        this._stage(housePower, "data-house-power", "", () => this._setHouse("max_power_watts", raw.trim() === "" ? null : Number(raw)));
      }
      const houseReserve = e.target.closest("[data-house-reserve]");
      if (houseReserve) {
        const raw = houseReserve.value;
        this._stage(houseReserve, "data-house-reserve", "", () => this._setHouse("reserve_watts", raw.trim() === "" ? null : Number(raw)));
      }
      const phase = e.target.closest("[data-house-phase]");
      if (phase) {
        const n = Number(phase.dataset.housePhase);
        const hidden = (this._house?.hidden_phases || this._health?.house?.hidden_phases || []).filter((x) => x !== n);
        this._setHouse("hidden_phases", phase.checked ? hidden : [...hidden, n]).then(() => this._healthLoad(true));
        return;
      }
      const general = e.target.closest("[data-general-setting]");
      if (general) {
        const key = general.dataset.generalSetting;
        const raw = general.value;
        this._stage(general, "data-general-setting", key, () => this._setGeneralValue(key, Number(raw)));
      }
      const housePrio = e.target.closest("[data-house-priority]");
      if (housePrio) {
        const key = housePrio.dataset.housePriority;
        const raw = housePrio.value;
        this._stage(housePrio, "data-house-priority", key, () => this._setHousePriority(key, Number(raw)));
      }
      // Gezondheidscheck: een apparaatwaarde (Vermogen hoog) meteen invullen; "key|entry_id".
      const deviceSet = e.target.closest("[data-device-set]");
      if (deviceSet) {
        const [key, id] = deviceSet.dataset.deviceSet.split("|");
        const raw = deviceSet.value;
        if (raw.trim() !== "") {
          // Buiten de grens (Vermogen hoog: 50 tot 5000 W) meldt de browser het bij het veld, in plaats van een stille fout bij Opslaan.
          if (!deviceSet.checkValidity()) { deviceSet.reportValidity(); return; }
          this._stage(deviceSet, "data-device-set", id, () => this._setValue(id, key, Number(raw)));
        }
        return;
      }
      const devicePrio = e.target.closest("[data-device-prio]");
      if (devicePrio) {
        const id = devicePrio.dataset.devicePrio;
        const raw = devicePrio.value;
        this._stage(devicePrio, "data-device-prio", id, () => this._setValue(id, "room_priority", Number(raw)));
      }
      const roomSetting = e.target.closest("[data-room-setting]");
      if (roomSetting) {
        const [roomKey, key] = roomSetting.dataset.roomSetting.split("|");
        const raw = roomSetting.value;
        this._stage(roomSetting, "data-room-setting", roomSetting.dataset.roomSetting, () => this._setRoomSetting(roomKey, key, Number(raw)));
      }
      const roomMaxPower = e.target.closest("[data-room-max-power]");
      if (roomMaxPower) {
        const key = roomMaxPower.dataset.roomMaxPower;
        const raw = roomMaxPower.value;
        this._stage(roomMaxPower, "data-room-max-power", key, () => this._setRoomMaxPower(key, Number(raw)));
      }
      const systemFile = e.target.closest("[data-system-file]");
      if (systemFile && systemFile.files?.[0]) { this._importSystem(systemFile.files[0]); systemFile.value = ""; }
      const backupFile = e.target.closest("[data-backup-file]");
      if (backupFile && backupFile.files?.[0]) this._importBackup(backupFile.dataset.backupFile, backupFile.files[0]);
    });
  }
  async _refetchRooms() {
    const rooms = await this._hass.callWS({ type: `${DOMAIN}/panel/rooms` });
    this._rooms = rooms.rooms || [];
    this._backendVersion = rooms.version || null;
    this._render();
  }
  // Stap C: de sensorstatus komt van panel/state (hetzelfde als vcc-panel.js's this._state),
  // niet van panel/rooms - dat geeft alleen de samenvatting. Eén keer per apparaat per sessie
  // ophalen (meerdere apparaatkaarten van één cv_zone-controller delen hun entry_id, dus dat
  // haalt niet dubbel op). Daarna blijft de stand actueel via het abonnement van _syncStateSubs.
  // Wat al onderweg is niet nog eens vragen: elke tekening roept de laders opnieuw aan. Zonder dit gingen bij
  // een ruimte met 17 apparaten honderden keren dezelfde vragen de deur uit en duurde de pagina 15 seconden.
  // _claim geeft alleen wat nog niemand haalt; _release geeft het na afloop weer vrij.
  _claim(kind, ids) {
    this._busy ||= new Set();
    const free = ids.filter((id) => !this._busy.has(`${kind}:${id}`));
    free.forEach((id) => this._busy.add(`${kind}:${id}`));
    return free;
  }
  _release(kind, ids) {
    ids.forEach((id) => this._busy?.delete(`${kind}:${id}`));
  }
  async _ensureDeviceStates() {
    this._syncStateSubs();
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const entryIds = [...new Set((room?.devices || []).map((d) => d.entry_id).filter(Boolean))];
    const missing = this._claim("state", entryIds.filter((id) => !this._deviceStates[id]));
    if (!missing.length) return;
    await Promise.all(missing.map(async (entryId) => {
      try {
        this._deviceStates[entryId] = await this._hass.callWS({ type: `${DOMAIN}/panel/state`, entry_id: entryId });
      } catch (err) {
        this._deviceStates[entryId] = { error: err?.message || String(err) };
      }
    }));
    this._release("state", missing);
    this._render();
  }

  // Stap G: history/history_during_period op heater.source + heater.climate, exact de
  // twee entiteiten vcc-panel.js's _loadHistory ook ophaalt - één gedeelde databron voor
  // deze kleine statische grafiek en de latere volledige zoom/pan-versie, geen tweede weg.
  // Per device.key (niet per entry_id): een cv_zone-kraan heeft zijn eigen climate_entity_id
  // per klep, dus elke klep krijgt zijn eigen historie i.p.v. die van de controller te delen.
  async _ensureDeviceHistories() {
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const devices = (room?.devices || []).filter((d) => d.source || d.climate_entity_id);
    const claimed = new Set(this._claim("history", devices.filter((d) => !this._deviceHistory[d.key]).map((d) => d.key)));
    const missing = devices.filter((d) => claimed.has(d.key));
    if (!missing.length) return;
    const t1 = Date.now();
    const t0 = t1 - 24 * 3600 * 1000;
    await Promise.all(missing.map(async (d) => {
      const ids = [d.source, d.climate_entity_id].filter(Boolean);
      try {
        const data = await this._hass.callWS({
          type: "history/history_during_period", start_time: new Date(t0).toISOString(),
          end_time: new Date(t1).toISOString(), entity_ids: ids,
          minimal_response: false, no_attributes: false, significant_changes_only: false,
        });
        this._deviceHistory[d.key] = { data, source: d.source, climate: d.climate_entity_id, t0, t1 };
      } catch (err) {
        this._deviceHistory[d.key] = { error: err?.message || String(err) };
      }
    }));
    this._release("history", claimed);
    this._render();
  }
  // Verwacht-en-gedaan (deel 2): panel/forecasts (7-dagen-voorspellingengeschiedenis) en
  // panel/path (alleen voor de gevraagd-vermogen-cijferreeks, niet om de bewust vervallen
  // Regelpad-historie zelf opnieuw te tonen) - per entry_id, één keer per sessie.
  async _ensureDeviceForecasts() {
    this._syncHeavySubs();
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const entryIds = [...new Set((room?.devices || []).map((d) => d.entry_id).filter(Boolean))];
    const missing = this._claim("forecasts", entryIds.filter((id) => !this._deviceForecasts[id]));
    if (!missing.length) return;
    await Promise.all(missing.map(async (entryId) => {
      try {
        const [fc, path] = await Promise.all([
          this._hass.callWS({ type: `${DOMAIN}/panel/forecasts`, entry_id: entryId }),
          this._hass.callWS({ type: `${DOMAIN}/panel/path`, entry_id: entryId, limit: 1000 }),
        ]);
        this._deviceForecasts[entryId] = fc.records || [];
        this._devicePath[entryId] = path.records || [];
      } catch (err) {
        this._deviceForecasts[entryId] = { error: err?.message || String(err) };
        this._devicePath[entryId] = [];
      }
    }));
    this._release("forecasts", missing);
    this._render();
  }
  set hass(hass) {
    const first = !this._hass;
    const lang = String(hass?.locale?.language || hass?.language || "en");
    setLang(lang);
    this._hass = hass;
    if (first) { this._init(); this._startLive(); }
    else this._watchVersion();
  }
  // A new version shows up without waiting for other data. Looked for at most every ten seconds:
  // Home Assistant hands over its state very often.
  _watchVersion() {
    const now = Date.now();
    if (now - (this._versionSeenAt || 0) < 10000) return;
    this._versionSeenAt = now;
    const sig = JSON.stringify(updateInfo(this._hass?.states));
    const changed = this._versionSig !== undefined && sig !== this._versionSig;
    this._versionSig = sig;
    if (changed && this._rooms) this._render();
  }
  _versionBadge() { return versionBadge(this._hass?.states, this._hass?.panels); }
  set narrow(v) { this.toggleAttribute("narrow", !!v); }
  set panel(p) { this._panel = p; }
  _savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({
        view: this._view === "house" ? "house" : "rooms",
        room: this._selected,
        roomBlocks: [...this._openBlocks],
        houseBlocks: [...this._openHouseBlocks],
        navOpen: this._navOpen,
      }));
    } catch (e) { /* geen opslag beschikbaar: dan gewoon niet onthouden */ }
    this._syncAddress();
  }
  // V30: het adres van de pagina in de hash. Elke wissel van pagina of blok krijgt een stap in de
  // geschiedenis (de terugknop werkt), en F5 of een herstart zet je op dezelfde plek terug.
  _syncAddress() {
    const hash = encodeAddress({
      view: this._view === "house" ? "house" : "rooms",
      room: this._selected,
      roomBlocks: [...this._openBlocks],
      houseBlocks: [...this._openHouseBlocks],
    });
    if (location.hash === hash || (!hash && !location.hash)) { this._lastHash = location.hash || ""; return; }
    try {
      if (location.hash) history.pushState(null, "", hash || location.pathname + location.search);
      else history.replaceState(null, "", hash || location.pathname + location.search);
    } catch (e) { /* geen geschiedenis beschikbaar: dan alleen de weergave */ }
    this._lastHash = hash;
  }
  // Een adres uit de hash toepassen (terugknop, of de vraag bij wegnavigeren met opslaan).
  _applyAddress(a) {
    if (a.view) this._view = a.view;
    if (a.room) this._selected = a.room;
    if (a.roomBlocks) this._openBlocks = new Set(a.roomBlocks);
    if (a.houseBlocks) this._openHouseBlocks = new Set(a.houseBlocks.map((k) => (k === "ketel" || k === "sat" ? "cv" : k)));
  }
  // V29: een instelling is gewijzigd maar nog niet opgeslagen. De weergave toont de nieuwe waarde;
  // na elke render komt die terug (_markDirty), zodat een andere render de wijziging niet wegveegt.
  _stage(el, attr, value, apply) {
    this._pending.set(`${attr}=${value}`, { attr, value, raw: el.value, apply });
    this._markDirty();
  }
  _saveBarHtml(sig, list) {
    return `<div class="save-bar" data-save-sig="${esc(sig)}"><span>${t("Niet opgeslagen")}</span>
      <button type="button" class="btn-pill primary" data-save-one="${esc(list)}">${t("Opslaan")}</button>
      <button type="button" class="btn-pill" data-discard-one="${esc(list)}">${t("Negeren")}</button></div>`;
  }
  _markDirty() {
    const perBox = new Map();
    for (const [sig, p] of this._pending) {
      const el = [...this.shadowRoot.querySelectorAll(`[${p.attr}]`)].find((x) => x.getAttribute(p.attr) === p.value);
      if (!el) continue;
      if ("value" in el) el.value = p.raw;
      // De prioriteitstabel: één balk per ruimte-kader, met alle gewijzigde waarden van die ruimte (de eigenaar, 2026-12-24).
      const table = el.closest(".prio-details");
      if (table) {
        table.classList.add("unsaved"); // ook als het vak dicht is: de samenvatting krijgt het randje (regel 17)
        const box = el.closest(".prio-room") || table;
        box.classList.add("unsaved");
        if (!perBox.has(box)) perBox.set(box, []);
        perBox.get(box).push(sig);
        continue;
      }
      const card = el.closest(".card") || el.parentElement;
      if (!card) continue;
      card.classList.add("unsaved");
      if (![...card.querySelectorAll(".save-bar")].some((b) => b.dataset.saveSig === sig)) {
        card.insertAdjacentHTML("beforeend", this._saveBarHtml(sig, sig));
      }
    }
    for (const [box, sigs] of perBox) {
      const list = sigs.join("|");
      const bar = box.querySelector(":scope > .save-bar");
      if (bar) {
        bar.dataset.saveSig = list;
        bar.querySelector("[data-save-one]").dataset.saveOne = list;
        bar.querySelector("[data-discard-one]").dataset.discardOne = list;
      } else {
        box.insertAdjacentHTML("beforeend", this._saveBarHtml(list, list));
      }
    }
  }
  async _saveOne(sig) {
    const p = this._pending.get(sig);
    if (!p) return;
    this._pending.delete(sig);
    await p.apply();
    this._render();
  }
  async _saveAllPending() {
    const all = [...this._pending.values()];
    this._pending.clear();
    for (const p of all) await p.apply();
  }
  // V29: de vraag bij het wegnavigeren. resume() gaat verder met wat de gebruiker wilde.
  _askLeave(resume) {
    this._leaveAsk = { resume };
    this._render();
  }
  async _handleLeave(choice) {
    const ask = this._leaveAsk;
    if (!ask) return;
    if (choice === "cancel") { this._leaveAsk = null; this._render(); return; }
    if (choice === "save") await this._saveAllPending();
    else this._pending.clear();
    this._leaveAsk = null;
    this._render();
    ask.resume();
  }
  _leaveHtml() {
    return `<div class="leave-ask" role="dialog" aria-modal="true"><div class="leave-box">
      <b>${t("Niet opgeslagen wijzigingen")}</b>
      <p class="sub">${t("Wat wil je met de wijzigingen doen voordat je weggaat?")}</p>
      <div class="wiz-buttons">
        <button type="button" class="btn-pill primary" data-leave="save">${t("Opslaan")}</button>
        <button type="button" class="btn-pill" data-leave="discard">${t("Negeren")}</button>
        <button type="button" class="btn-pill" data-leave="cancel">${t("Annuleren")}</button>
      </div></div></div>`;
  }
  // De ruimtes via een abonnement (panel/rooms/subscribe): de backend meldt elke wijziging van een
  // apparaat, de ruimte-indeling of een ruimtenaam. Geen periodieke opvraging meer.
  _subscribeRooms() {
    if (this._roomsSub !== undefined) return;
    this._roomsSub = null; // aanvraag loopt
    this._hass.connection.subscribeMessage(
      (res) => this._onPushedRooms(res),
      { type: `${DOMAIN}/panel/rooms/subscribe` },
    ).then((unsub) => {
      if (this._roomsSub === undefined) { unsub(); return; } // ondertussen niet meer nodig
      this._roomsSub = unsub;
    }).catch(() => { this._roomsSub = undefined; });
  }
  _onPushedRooms(res) {
    if (!res) return;
    const sig = JSON.stringify(res);
    if (sig === this._roomsSig) return;
    this._roomsSig = sig;
    this._fetchedAt = new Date();  // "Laatst bijgewerkt" onder de huistekening
    this._rooms = res.rooms || [];
    this._backendVersion = res.version || null;
    const active = this.shadowRoot?.activeElement;
    if (this._wizard || (active && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName))) { this._stalePush = true; return; }
    this._renderPushed();
  }
  // Stap 5: de zware data van de gekozen ruimte via de abonnementen (panel/path/subscribe en
  // panel/forecasts/subscribe). Het abonnement stuurt alleen nieuwe records; de eerste lijst haalt het
  // paneel één keer op. Alleen zolang het regelpad of de grafieken openstaan.
  _syncHeavySubs() {
    this._pathSubs = this._pathSubs || {};
    this._fcSubs = this._fcSubs || {};
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const ids = [...new Set((room?.devices || []).map((d) => d.entry_id).filter(Boolean))];
    const hist = [...this._openBlocks].some((k) => this._HISTORY_BLOCKS.has(k));
    const reg = this._openBlocks.has("pathhist") && ids.length >= 1;
    this._subscribeSet(this._pathSubs, new Set(hist || reg ? ids : []),
      `${DOMAIN}/panel/path/subscribe`, (id, rec) => this._onPushedPath(id, rec));
    this._subscribeSet(this._fcSubs, new Set(hist ? ids : []),
      `${DOMAIN}/panel/forecasts/subscribe`, (id, rec) => this._onPushedForecast(id, rec));
  }
  _subscribeSet(store, wanted, type, onRecord) {
    for (const id of Object.keys(store)) {
      if (wanted.has(id)) continue;
      const unsub = store[id];
      delete store[id];
      if (typeof unsub === "function") unsub();
    }
    for (const id of wanted) {
      if (store[id] !== undefined) continue;
      store[id] = null; // aanvraag loopt
      this._hass.connection.subscribeMessage((rec) => onRecord(id, rec), { type, entry_id: id })
        .then((unsub) => { if (store[id] === undefined) { unsub(); return; } store[id] = unsub; })
        .catch(() => { delete store[id]; });
    }
  }
  // Een nieuw regelpad-record van een apparaat: in de apparaatlijst (grafiek en historie). Dubbelen (al in de eerste lijst) worden overgeslagen op het tijdstip.
  _onPushedPath(entryId, rec) {
    if (!rec) return;
    let changed = false;
    const list = this._devicePath[entryId];
    if (Array.isArray(list) && !list.some((x) => x.time === rec.time)) {
      this._devicePath[entryId] = [...list, rec].slice(-1000);
      changed = true;
    }
    if (changed) this._renderPushed();
  }
  _onPushedForecast(entryId, rec) {
    const list = this._deviceForecasts[entryId];
    if (!rec || !Array.isArray(list) || list.some((x) => x.time === rec.time)) return;
    this._deviceForecasts[entryId] = [...list, rec];
    this._renderPushed();
  }
  // Het huisoverzicht via een abonnement (panel/house/subscribe): de backend stuurt het meteen, en daarna
  // bij elke wijziging van de huis-sensoren of de instellingen. Geen periodieke opvraging meer.
  _subscribeHouse() {
    if (this._houseSub !== undefined) return;
    this._houseSub = null; // aanvraag loopt
    this._hass.connection.subscribeMessage(
      (house) => this._onPushedHouse(house),
      { type: `${DOMAIN}/panel/house/subscribe` },
    ).then((unsub) => {
      if (this._houseSub === undefined) { unsub(); return; } // ondertussen niet meer nodig
      this._houseSub = unsub;
    }).catch(() => { this._houseSub = undefined; });
  }
  _onPushedHouse(house) {
    const before = JSON.stringify(this._house ?? null);
    this._house = house;
    this._houseAt = Date.now();
    if (JSON.stringify(house) === before) return;
    this._fetchedAt = new Date();
    const active = this.shadowRoot?.activeElement;
    if (this._wizard || (active && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName))) { this._stalePush = true; return; }
    this._renderPushed();
  }
  // Stand van de apparaten van de gekozen ruimte via een abonnement (panel/subscribe, zoals
  // vcc-panel.js). De backend stuurt de stand meteen en daarna bij elke wijziging, dus geen polling.
  _syncStateSubs() {
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const wanted = new Set((room?.devices || []).map((d) => d.entry_id).filter(Boolean));
    this._stateSubs = this._stateSubs || {};
    for (const id of Object.keys(this._stateSubs)) if (!wanted.has(id)) this._dropStateSub(id);
    for (const id of wanted) {
      if (this._stateSubs[id] !== undefined) continue;
      this._stateSubs[id] = null; // aanvraag loopt
      this._hass.connection.subscribeMessage(
        (state) => this._onPushedState(id, state),
        { type: `${DOMAIN}/panel/subscribe`, entry_id: id },
      ).then((unsub) => {
        if (this._stateSubs[id] === undefined) { unsub(); return; } // ondertussen niet meer nodig
        this._stateSubs[id] = unsub;
      }).catch(() => { delete this._stateSubs[id]; });
    }
  }
  _dropStateSub(id) {
    const unsub = this._stateSubs[id];
    delete this._stateSubs[id];
    if (typeof unsub === "function") unsub();
  }
  // Een gepushte stand: alleen tekenen als hij echt veranderd is. Tijdens de wizard of een actief
  // invoerveld wordt de tekening uitgesteld tot de volgende live-ronde.
  _onPushedState(entryId, state) {
    if (!this._stateSubs || this._stateSubs[entryId] === undefined) return;
    const before = stateSig(this._deviceStates[entryId]);
    this._deviceStates[entryId] = state;
    if (stateSig(state) === before) return;
    const active = this.shadowRoot?.activeElement;
    if (this._wizard || (active && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName))) { this._stalePush = true; return; }
    this._renderPushed();
  }
  // Alle data die de open panelen nodig hebben, voor het eerst of opnieuw. Bij openen (init) en bij de
  // live-verversing, zodat beide dezelfde regels volgen.
  _loadOpenData() {
    this._syncHeavySubs();
    this._ensureDeviceStates(); // detailkaart, altijd zichtbaar - zie de ruimte-klik
    if (this._openBlocks.has("pathhist")) this._ensureDeviceForecasts();
    if ([...this._openBlocks].some((k) => this._HISTORY_BLOCKS.has(k))) { this._ensureDeviceHistories(); this._ensureDeviceForecasts(); }
    if ([...this._openBlocks].some((k) => this._SETTINGS_BLOCKS.has(k))) this._ensureDeviceSettings();
    for (const key of this._openHouseBlocks) this._houseBlockOpened(key);
    this._ensureGasToday();
  }
  // Live verversen: ruimtes, huis en de stand van de apparaten komen via abonnementen (push), dus zonder
  // periodieke opvraging. De 15-seconden-ronde doet alleen het bijwerken van de open blokken; elke 5 min
  // komen daar de zware data en de zekerheidsopvraging van de ruimtes bij. Overgeslagen als er een
  // invoerveld actief is of de wizard openstaat, zodat ingetypte waarden niet verdwijnen.
  _startLive() {
    this._subscribeHouse();
    this._subscribeRooms();
    this._healthSubscribe();
    if (this._liveTimer) return;
    this._liveTimer = setInterval(() => this._liveTick(), 15000);
  }
  async _liveTick() {
    if (!this.isConnected || document.hidden || !this._hass || !this._rooms || this._wizard || this._liveBusy) return;
    const active = this.shadowRoot?.activeElement;
    if (active && /^(INPUT|SELECT|TEXTAREA)$/.test(active.tagName)) return;
    this._liveBusy = true;
    try {
      const now = Date.now();
      let heavy = false;
      if (!this._slowAt || now - this._slowAt > 5 * 60 * 1000) {
        this._slowAt = now;
        heavy = true;
        this._deviceHistory = {}; this._houseHistory = null; // regelpad en voorspellingen komen via push
        this._deviceSettings = {};
        // Zekerheid: één opvraging van de ruimtes, voor een wijziging die geen melding gaf.
        this._onPushedRooms(await this._hass.callWS({ type: `${DOMAIN}/panel/rooms` }));
      }
      this._loadOpenData();
      if (heavy || this._stalePush) { this._stalePush = false; this._render(); }
    } catch (_err) {
      // Bij een fout probeert de volgende ronde het opnieuw; het scherm blijft zoals het was.
    } finally {
      this._liveBusy = false;
    }
  }
  // Met tientallen kachels komen er een paar wijzigingen per seconde binnen. Alles opnieuw tekenen kost de
  // browser dan merkbaar rekenkracht, dus hooguit eens per 1,5 seconde, en niet als de pagina verborgen is.
  // Eigen klikken tekenen wel meteen.
  _renderPushed() {
    // Niet tijdens de wizard of in een invoerveld; dan tekent de volgende ronde.
    const busy = this.shadowRoot?.activeElement;
    if (document.hidden || this._wizard || (busy && /^(INPUT|SELECT|TEXTAREA)$/.test(busy.tagName))) { this._stalePush = true; return; }
    if (this._pushTimer) { this._pushAgain = true; return; }
    this._render();
    this._pushTimer = setTimeout(() => {
      this._pushTimer = null;
      if (!this._pushAgain || !this.isConnected) return;
      this._pushAgain = false;
      this._renderPushed();
    }, 1500);
  }
  disconnectedCallback() {
    if (this._pushTimer) { clearTimeout(this._pushTimer); this._pushTimer = null; }
    if (this._releaseTick) { clearTimeout(this._releaseTick); this._releaseTick = null; }
    if (this._liveTimer) { clearInterval(this._liveTimer); this._liveTimer = null; }
    for (const id of Object.keys(this._stateSubs || {})) this._dropStateSub(id);
    if (typeof this._houseSub === "function") this._houseSub();
    this._houseSub = undefined;
    if (typeof this._roomsSub === "function") this._roomsSub();
    this._roomsSub = undefined;
    if (typeof this._healthSub === "function") this._healthSub();
    this._healthSub = undefined;
    for (const store of [this._pathSubs, this._fcSubs]) {
      for (const id of Object.keys(store || {})) if (typeof store[id] === "function") store[id]();
      if (store) for (const id of Object.keys(store)) delete store[id];
    }
  }
  async _init() {
    this._render();
    try {
      const [rooms, house, floors, areas] = await Promise.all([
        this._hass.callWS({ type: `${DOMAIN}/panel/rooms` }),
        this._hass.callWS({ type: `${DOMAIN}/panel/house` }),
        this._hass.callWS({ type: "config/floor_registry/list" }),
        this._hass.callWS({ type: "config/area_registry/list" }),
      ]);
      this._rooms = rooms.rooms || [];
      this._backendVersion = rooms.version || null;
      this._house = house;
      this._floors = floors || [];
      this._areas = areas || [];
      const remembered = this._rooms.find((r) => r.key === this._prefRoom);
      this._selected = remembered?.key ?? this._rooms[0]?.key ?? null;
      // Bestaat de onthouden ruimte niet meer, dan Huis i.p.v. een willekeurige ruimte.
      if (this._view === "rooms" && !remembered) this._view = "house";
      this._fetchedAt = new Date();
      this._loadOpenData();
    } catch (err) {
      this._error = err?.message || String(err);
    }
    this._render();
  }
  // Een selector die hetzelfde bedieningselement na opnieuw tekenen terugvindt: de tag plus
  // het eerste data-attribuut (data-room, data-view, data-block-toggle, data-setting …).
  // Invoervelden waarin getypt wordt laten we met rust: daar is de cursorpositie belangrijker.
  _focusSelector(el) {
    if (!el || el === this.shadowRoot || el.matches?.("input[type=text], input[type=number], textarea")) return null;
    const attr = [...(el.attributes || [])].find((a) => a.name.startsWith("data-"));
    if (!attr) return null;
    return `${el.tagName.toLowerCase()}[${attr.name}="${CSS.escape(attr.value)}"]`;
  }
  // Alle 6 codes uit vcc-panel.js's _warnText zijn hier geport (fase 4e, pariteitsronde).
  _warnText(w) {
    const ent = w.entity_id ? (this._hass?.states?.[w.entity_id]?.attributes?.friendly_name || w.entity_id) : null;
    switch (w.code) {
      case "room_sensor_unavailable": return ent
        ? T`De kamersensor "${ent}" is onbeschikbaar of weg. VCC rekent nu met de kachelmeting min te warm gemeten, tot de sensor terug is.`
        : t("Een kamersensor is onbeschikbaar of weg. VCC rekent nu met de kachelmeting min te warm gemeten, tot de sensor terug is.");
      case "room_sensor_frozen": if (w.group) return T`De kamersensor "${ent}" beweegt niet terwijl de andere sensoren van deze ruimte warmer worden. VCC gebruikt hem niet tot hij weer beweegt.`;
        return T`De kamersensor "${ent}" staat al uren op ${fmt(w.value, 1, " °C")} terwijl hij had moeten veranderen. Hij is waarschijnlijk kapot, of geeft de waarde van VCC zelf door. VCC gebruikt hem niet tot hij weer beweegt.`;
      case "heater_reading_stuck": return T`De eigen meting van de kachel bleef op ${fmt(w.value, 1, " °C")} terwijl hij lang op Midden of Hoog stond. VCC heeft hem gestopt, omdat het hem zo niet kan bewaken. Zet de VCC-thermostaat uit en aan om het opnieuw te proberen.`;
      case "sensor_shared": return ent
        ? T`De kamersensor "${ent}" zit ook bij een andere kachel in een andere ruimte. Een sensor hoort bij één ruimte; haal hem bij een van beide weg.`
        : t("Een kamersensor zit ook bij een andere kachel in een andere ruimte. Een sensor hoort bij één ruimte; haal hem bij een van beide weg.");
      case "room_sensor_missing": return T`De kamersensor "${ent}" geeft nu geen waarde. VCC rekent met de andere sensoren, of met de kachelmeting als er geen andere is.`;
      case "reads_too_warm_often": return t("De kachel meet vaak veel te warm: het vangnet greep in of de correctie zat aan de grens.");
      case "learned_reads_too_warm": return T`VCC heeft geleerd dat de kachel op ${w.stage} ${fmt(w.learned, 1, " °C")} te warm meet. Meer dan ${fmt(w.maximum, 1, " °C")} rekent VCC niet, dus de kamer kan kouder blijven dan het doel. Een vaste tweede sensor lost dat op.`;
      case "safety_net_active": return t("Het vangnet is nu actief: de kachelmeting zit al op het doel.");
      default: return T`Melding: ${w.code}`;
    }
  }
  // Sensor-waarschuwingen in de vaste meldingsstijl (ontwerpregel 9): per waarschuwing een kader met een
  // kop, de uitleg (_warnText) en een regel waar je het instelt. Rood alleen bij een echte fout
  // (sensor_shared); de rest oranje (ontwerpregel 11). Gebruikt door het Regelpad en de ruimte-instellingen.
  _warnBoxes(list) {
    return list.map((w) => {
      const spec = {
        room_sensor_unavailable: { heading: t("Kamersensor onbeschikbaar"), where: t("Waar: Sensoren van deze ruimte. Zet de sensor terug in Home Assistant, of haal hem weg.") },
        room_sensor_frozen: { heading: t("Kamersensor beweegt niet"), where: t("Waar: Sensoren van deze ruimte. Controleer de sensor in Home Assistant, of kies een andere.") },
        heater_reading_stuck: { heading: t("Kachelmeting beweegt niet"), where: t("Waar: de kachel zelf. Controleer stroom, sensor en verbinding."), kind: "fault" },
        sensor_shared: { heading: t("Kamersensor bij twee ruimtes"), where: t("Waar: Sensoren van de ruimte. Haal hem bij één van de twee ruimtes weg."), kind: "fault" },
        room_sensor_missing: { heading: t("Kamersensor geeft geen waarde"), where: t("Waar: Sensoren van deze ruimte. Controleer de sensor in Home Assistant.") },
        reads_too_warm_often: { heading: t("Kachel meet vaak te warm"), where: t("Niet instelbaar: het vangnet regelt dit zelf.") },
        learned_reads_too_warm: { heading: t("Kachel meet geleerd te warm"), where: t("Niet instelbaar: VCC leert dit zelf en stelt het bij.") },
        safety_net_active: { heading: t("Vangnet actief"), where: t("Niet instelbaar: het vangnet stopt vanzelf zodra de kachelmeting onder het doel komt.") },
      }[w.code] || { heading: t("Melding"), where: "" };
      return noticeBox(spec.heading, [this._warnText(w)], spec.where, spec.kind || "limit");
    }).join("");
  }
  // Het scherm bijwerken zonder het te vervangen: de nieuwe HTML wordt in een template gezet en
  // daarna met het bestaande scherm vergeleken. Alleen wat verschilt (tekst, attributen, of een
  // element dat echt anders is) wordt aangepast. Daardoor knippert het paneel niet bij een
  // live-ronde, en blijven focus, scrollpositie en de listeners op de shadow root staan.
  _morph(html) {
    const tpl = document.createElement("template");
    tpl.innerHTML = html;
    const morphChildren = (oldParent, newParent) => {
      const oldNodes = [...oldParent.childNodes];
      const newNodes = [...newParent.childNodes];
      const match = matchChildren(oldNodes.map(nodeKey), newNodes.map(nodeKey));
      const kept = new Set(match);
      oldNodes.forEach((o, i) => { if (!kept.has(i)) oldParent.removeChild(o); });
      let cursor = oldParent.firstChild;
      newNodes.forEach((w, i) => {
        const o = match[i] >= 0 ? oldNodes[match[i]] : null;
        if (!o) { oldParent.insertBefore(document.importNode(w, true), cursor); return; }
        if (o === cursor) cursor = cursor.nextSibling;
        else oldParent.insertBefore(o, cursor);
        morphNode(oldParent, o, w);
      });
    };
    const morphNode = (parent, o, w) => {
      if (o.nodeType !== w.nodeType || (o.nodeType === 1 && o.tagName !== w.tagName)) {
        parent.replaceChild(document.importNode(w, true), o);
        return;
      }
      if (o.nodeType !== 1) {
        if (o.nodeValue !== w.nodeValue) o.nodeValue = w.nodeValue;
        return;
      }
      const before = controlState(o);
      // data-mounted zet het paneel zelf (de houder van een vermogentest), dus die blijft staan.
      for (const a of [...o.attributes]) if (!w.hasAttribute(a.name) && a.name !== "data-mounted") o.removeAttribute(a.name);
      for (const a of [...w.attributes]) if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value);
      // De inhoud van een vermogentest-houder beheert het element zelf: niet leegmaken bij een hertekening
      // (anders verliest een invoerveld de focus).
      if (w.hasAttribute("data-power-test-host") && o.dataset.mounted !== undefined) return;
      morphChildren(o, w);
      syncFormControl(o, w, before, this.shadowRoot.activeElement);
    };
    morphChildren(this.shadowRoot, tpl.content);
  }
  _powerRoom() {
    const id = this._powerTest?.selection.entryId;
    return (this._rooms || []).find((r) => (r.devices || []).some((d) => d.entry_id === id));
  }

  // De bedienkaart van het gekozen apparaat op de vermogentest: alleen de knoppen om het te bedienen,
  // zodat je niet weg hoeft te navigeren. Tijdens een meting is niets te bedienen.
  _powerControlCard(room, entryId, busy) {
    const device = room.devices.find((d) => d.entry_id === entryId);
    const state = this._deviceStates[entryId];
    const dis = this._hass?.user?.is_admin ? "" : "disabled";
    const chip = (attr, value, label, pressed) => `<button type="button" class="chip${value === "off" ? " chip-off" : ""}" ${attr}="${esc(entryId)}|${value}" aria-pressed="${pressed}" ${dis}>${label}</button>`;
    let rows = `<p class="sub">${state?.error ? T`Niet beschikbaar: ${esc(state.error)}` : t("Laden…")}</p>`;
    if (state && !state.error) {
      const facade = state.mode === "off" ? "off" : "auto";
      const powers = device.backend_kind === "stage" ? MANUAL_POWERS : ["auto", "off"];
      rows = `<div class="ctl-row"><span>${t("Thermostaat")}</span>
          <div class="seg">${chip("data-hvac", "off", t("Uit"), facade === "off")}${chip("data-hvac", "auto", t("Automatisch"), facade === "auto")}</div></div>
        <div class="ctl-row"><span>${t("Handmatige stand")}</span>
          <div class="seg">${powers.map((p) => chip("data-manual-power", p, esc(t(MANUAL_POWER_LABEL[p])), (state.manual_power || "auto") === p)).join("")}</div></div>`;
    }
    const open = device.climate_entity_id
      ? `<button type="button" class="chip" data-thermostat-pick="${esc(device.climate_entity_id)}">${t("Open de thermostaat")}</button>` : "";
    return `<details class="card power-control"${this._powerControlOpen ? " open" : ""}>
        <summary>${t("Bedienkaart")} · ${esc(device.name)}</summary>
        ${busy ? `<p class="sub limit-note">${t("Tijdens de meting niet te bedienen.")}</p>` : ""}
        <fieldset class="plain-set"${busy ? " disabled inert" : ""}>
          <div class="ctl-row"><span>${esc(room.name ?? "")}: ${fmt(room.current_temperature, 1, "°")}</span>
            <div class="seg">${this._roomTargetStepper(room)}${open}</div></div>
          ${this._targetHeldNotice(room)}
          ${rows}
        </fieldset>
      </details>`;
  }

  _renderPowerControl() {
    let box = this._powerTest.querySelector('[slot="control"]');
    if (!box) { box = document.createElement("div"); box.slot = "control"; this._powerTest.appendChild(box); }
    const room = this._powerRoom();
    const { entryId, busy } = this._powerTest.selection;
    const html = room ? this._powerControlCard(room, entryId, busy) : "";
    if (box._html !== html) { box._html = html; box.innerHTML = html; }
  }

  _render() {
    const rooms = this._rooms || [];
    const selected = rooms.find((r) => r.key === this._selected) || null;
    const groups = this._rooms ? this._grouped() : [];
    const normalRooms = rooms.filter((r) => r.backend_kind !== "setpoint");
    const houseTemps = normalRooms.map((r) => r.current_temperature).filter((v) => v != null);
    const houseAvg = houseTemps.length ? houseTemps.reduce((a, b) => a + b, 0) / houseTemps.length : null;

    // Linkermenu in SHC-stijl (2026-12-16, derde ronde): ruimtes als kaartjes (ronde
    // wijzerplaat met kamertemperatuur, naam, statusregel, vlam-badge als er verwarmd
    // wordt, chevron) in plaats van platte rijen. "Huis" staat als eerste kaartje, met
    // dezelfde navigatie als een ruimte (data-view="house", rechts verschijnt dan de
    // Huis-pagina in dezelfde tweedelige indeling - zie _housePage() verderop).
    const heatingAnywhere = boilerSummary(this._house, this._hass?.states, this._rooms).heating === true
      || normalRooms.some((r) => this._roomCvOn(r));
    const elecAnywhere = normalRooms.some((r) => this._roomElecOn(r));
    const houseCard = `<div class="floor">
        <div class="room-card house-card${this._view === "house" ? " selected" : ""}" data-view="house" role="button" tabindex="0"
          aria-label="${esc(`${t("Huis")}: ${t("Overzicht en instellingen")}`)}"${this._view === "house" ? ' aria-current="page"' : ""}>
          <span class="room-dial house-dial">${ICONS_SM.house}</span>
          <div class="room-card-info">
            <div class="room-card-name">${t("Huis")}</div>
            <div class="room-card-sub">${t("Overzicht en instellingen")}</div>
            <div class="room-card-marks">${heatingAnywhere ? `<span class="room-card-flame" title="${esc(t("CV verwarmt"))}">${ICONS_SM.flame}</span>` : ""}${elecAnywhere ? `<span class="room-card-elec" title="${esc(t("Elektrische kachel verwarmt"))}">${ICONS_SM.elecHeat}</span>` : ""}</div>
          </div>
          ${heatingAnywhere ? `<span class="room-card-flame" title="${esc(t("CV verwarmt"))}">${ICONS_SM.flame}</span>` : ""}
          ${elecAnywhere ? `<span class="room-card-elec" title="${esc(t("Elektrische kachel verwarmt"))}">${ICONS_SM.elecHeat}</span>` : ""}
          <span class="room-card-chevron">${ICONS_SM.chevron}</span>
        </div>
      </div>`;

    const roomCard = (r) => {
      const on = this._roomCvOn(r);
      const elecOn = this._roomElecOn(r);
      const sel = this._view === "rooms" && r.key === this._selected;
      // Kleurregel (ontwerpregel 11): een echte fout is rood, een beperking door de huisgrens of het
      // ruimte-maximum is oranje. Een rand links, zoals de ruimte-kaders.
      const devs = r.devices || [];
      const fault = devs.some((d) => d.available === false);
      const limited = devs.some((d) => d.power_limit);
      const state = fault ? " state-fault" : limited ? " state-limit" : "";
      return `<div class="room-card${sel ? " selected" : ""}${state}" data-room="${esc(r.key)}" role="button" tabindex="0"
          aria-label="${esc(this._roomSpoken(r))}"${sel ? ' aria-current="page"' : ""}>
          <span class="room-dial ring-dial">${ringSvg({ size: 40, current: r.current_temperature, target: r.target_temperature, rings: this._roomRings(r) })}<span>${fmt(r.current_temperature, 0, "°")}</span></span>
          <div class="room-card-info">
            <div class="room-card-name">${esc(r.name ?? r.key ?? "–")}</div>
            <div class="room-card-sub">${this._radiatorOnly(r) ? t("Radiator zonder kraan") : `${this._roomStatusDot(r)}${T`Doel ${fmt(r.target_temperature, 1, "°")} · ${fmt(r.demand_percent, 0, "%")} vraag`}`}</div>
            <div class="room-card-marks">${devs.length ? this._roomStatusDot(r) : ""}${on ? `<span class="room-card-flame" title="${esc(t("CV verwarmt"))}">${ICONS_SM.flame}</span>` : ""}${elecOn ? `<span class="room-card-elec" title="${esc(t("Elektrische kachel verwarmt"))}">${ICONS_SM.elecHeat}</span>` : ""}</div>
          </div>
          ${on ? `<span class="room-card-flame" title="${esc(t("CV verwarmt"))}">${ICONS_SM.flame}</span>` : ""}
          ${elecOn ? `<span class="room-card-elec" title="${esc(t("Elektrische kachel verwarmt"))}">${ICONS_SM.elecHeat}</span>` : ""}
          <span class="room-card-chevron">${ICONS_SM.chevron}</span>
        </div>`;
    };

    // Navigatiekader (2026-12-16, zesde ronde correctie): "plaats de knoppen die in kaarten
    // staan in een navigatiekader" - dit vervangt het losse kader per ruimte-kaartje van de
    // vorige ronde. Nu staat de hele navigatielijst (Huis, elke ruimte per verdieping, Woning
    // totaal) in ÉÉN kader (.nav-frame, zelfde `.card`-stijl als de rest); de items zelf zijn
    // platte rijen zonder eigen rand, met een duidelijke hover/geselecteerd-achtergrond.
    // De vermogentest staat onder de VCC-pagina zelf (alleen voor de beheerder), direct onder Huis.
    const isAdmin = !!this._hass?.user?.is_admin;
    // Zonder elektrische kachels valt er niets te meten.
    const hasElectric = rooms.some((r) => (r.devices || []).some((d) => d.backend_kind === "stage" || d.backend_kind === "electric_setpoint"));
    const testCard = isAdmin && (hasElectric || this._view === "test") ? `<div class="room-card house-card${this._view === "test" ? " selected" : ""}" data-view="test" role="button" tabindex="0"
          aria-label="${esc(`${t("Vermogentest")}: ${t("Vermogen van elektrische apparaten en Euroms meten")}`)}"${this._view === "test" ? ' aria-current="page"' : ""}>
        <div class="room-dial house-dial">${ICONS_SM.elecHeat}</div>
        <div class="room-card-info">
          <div class="room-card-name">${t("Vermogentest")}</div>
          <div class="room-card-sub">${t("Vermogen per apparaat meten")}</div>
        </div>
        <span class="room-card-chevron">${ICONS_SM.chevron}</span>
      </div>` : "";
    const navToggle = `<button type="button" class="nav-toggle" data-nav-toggle aria-expanded="${this._navOpen}"><span>${t("Ruimtes")}</span><span class="nav-toggle-hint">${this._navOpen ? t("Klein tonen") : t("Grote kaarten")}${ICONS_SM.chevron}</span></button>`;
    const roomList = `<div class="card nav-frame${this._navOpen ? "" : " compact"}">${navToggle + houseCard + testCard + groups.map((g) => `
      <div class="floor">
        <div class="floor-name">${esc(t(g.name))}</div>
        ${g.rooms.map(roomCard).join("")}
      </div>`).join("")
      + (normalRooms.length ? `<div class="room-row room-total">
          <span class="room-name">${t("Woning (totaal)")}</span>
          <span class="room-temp">${fmt(houseAvg, 1, "°")}</span>
        </div>` : "")}</div>`;

    // Ruimte-overzichtspagina (bijgesteld 2026-12-16, elfde ronde): hoofdkaart, detailkaart,
    // apparaten en de knoppenrij+panelen staan nu samen in ÉÉN totaalkader (`.detail-frame`),
    // net als het linkermenu één `.nav-frame` heeft met de ruimte-kaartjes erin - elk
    // onderdeel blijft zelf ook een eigen kader (kader-in-kader), de knoppen zelf niet.
    // De gezondheidscheck staat alleen op de huispagina (de eigenaar, 2026-12-24).
    // De vermogentest is een eigen element; het paneel zet het na elke tekening weer op zijn plek.
    const detail = this._view === "test" && isAdmin
      ? `<div class="card detail-frame" data-power-test-host></div>`
      : this._view === "house"
      ? (this._wizard ? this._wizardView() : this._healthView ? this._healthPage() : this._housePage())
      : selected
        ? `<div class="card detail-frame">
             ${this._roomHoofdkaart(selected)}
             ${this._radiatorSensorCard(selected)}
             ${this._radiatorOnly(selected) ? "" : this._roomDetailkaart(selected)}
             ${this._deviceCards(selected)}${this._radiatorOnly(selected) ? "" : this._roomDetailBlocks(selected)}
           </div>`
        : `<p class="sub">${this._rooms ? t("Geen ruimte geselecteerd.") : t("Laden…")}</p>`;

    // Toegankelijkheid (stap 6c): het paneel tekent zichzelf helemaal opnieuw, ook als er alleen
    // data binnenkomt. Wie met het toetsenbord werkt, zou dan steeds de focus kwijtraken: bewaar
    // welk bedieningselement focus had (aan zijn data-attribuut) en zet hem daarna terug.
    const focusSel = this._focusAfter || this._focusSelector(this.shadowRoot.activeElement);
    this._focusAfter = null;
    const __html = `
      <style>${FIELD_CSS}
        /* Tot de elfde ronde (2026-12-16) waren dit dezelfde kleuren als vcc-panel.js's eigen
           STYLE (richtlijn 6). Op uitdrukkelijk verzoek nu een levendiger eigen palet voor dit
           nieuwe ontwerp (zie de toelichting direct hieronder) - vcc-panel.js blijft ongemoeid
           als werkende back-up, dus geen parity-eis meer hiervoor. */
        /* Levendiger SHC-palet (2026-12-16, elfde ronde): warmer/voller i.p.v. de gedempte
           tinten hiervoor - CV/warmte blijft oranje-rood, elektrisch wordt dezelfde heldere
           amber als de rest van het paneel (--e0a800, huisheader/Euroms-netwerk), doel blijft
           blauw, accent cyaan (--primary-color, elders al gezet). Vastgelegd in
           docs/dashboard-richtlijnen.md. */
        :host { ${colorVars()}
          --vcc-eurom: var(--vcc-color-eurom, var(--vcc-power));
          --vcc-low: rgba(230, 160, 90, 0.28);
          --vcc-medium: rgba(225, 130, 70, 0.45);
          --vcc-high: rgba(215, 95, 55, 0.65); }
        :host { display: block; padding: 16px 24px; font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif); color: var(--primary-text-color); }
        /* Defensief (2026-12-16, vierde ronde): box-sizing:border-box overal, zodat padding
           nooit een element breder dan zijn eigen kolom kan maken - de gemelde afkapping aan
           de linkerrand van het linkermenu kon ik zelf niet reproduceren, maar dit sluit één
           mogelijke oorzaak sowieso uit. */
        *, *::before, *::after { box-sizing: border-box; }
        h1 { font-size: 1.3em; margin: 0 0 4px; }
        .sub { color: var(--secondary-text-color); margin: 0 0 16px; }
        .house { margin: 0 0 16px; }
        .error { color: var(--error-color, #c62828); }
        .layout { display: flex; gap: 24px; align-items: flex-start; flex-wrap: wrap; }
        .list { min-width: 240px; }
        /* Navigatiekader (2026-12-16, zesde ronde correctie): één kader om de hele
           navigatielijst (Huis + ruimtes per verdieping + Woning totaal), niet meer een
           los kader per knop - de knoppen zijn nu platte rijen binnen dat ene kader. */
        .nav-frame { padding: 10px 12px; }
        .floor { margin: 0 0 14px; }
        .floor:last-of-type { margin-bottom: 0; }
        .floor-name { color: var(--secondary-text-color); font-size: 0.85em; text-transform: uppercase; letter-spacing: .02em; margin: 8px 0 4px; }
        .floor:first-child .floor-name { margin-top: 0; }
        .room-row { display: flex; justify-content: space-between; gap: 12px; padding: 10px 8px; border-radius: 8px;
          margin-top: 6px; border: 1px solid var(--divider-color, #444); }
        .room-name { display: flex; align-items: center; gap: 6px; }
        /* SHC-geïnspireerde ruimteknoppen in het linkermenu (2026-12-16) - ronde wijzerplaat
           met kamertemperatuur, naam, statusregel, vlam-badge, chevron; platte rij binnen het
           gezamenlijke navigatiekader, met een duidelijke hover-/geselecteerd-achtergrond. */
        /* Eigen kader per kaartje bínnen het navigatiekader (2026-12-16, achtste ronde:
           "om de ruimtes moet je ook kaders gebruiken" - naast het ene buitenste
           navigatiekader krijgt nu ook elk kaartje zelf weer een rand, zoals vóór de
           zesde ronde, maar dan genest in plaats van los naast elkaar). */
        .room-card { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 8px;
          border: 1px solid var(--divider-color, #444); cursor: pointer; margin: 0 0 6px; }
        .room-card:hover { background: var(--secondary-background-color, #f0f0f0); }
        .room-card.selected { background: color-mix(in srgb, var(--primary-color, #03a9f4) 16%, transparent);
          border-color: var(--primary-color, #03a9f4); }
        .room-card.selected .room-card-name { color: var(--primary-color, #03a9f4); }
        /* Kleurregel (ontwerpregel 11): rood = echte fout (apparaat onbereikbaar), oranje = beperking. */
        .room-card.state-fault { box-shadow: inset 4px 0 0 var(--error-color, #db4437); background-image: linear-gradient(color-mix(in srgb, var(--error-color, #db4437) 8%, transparent), color-mix(in srgb, var(--error-color, #db4437) 8%, transparent)); }
        .room-card.state-limit { box-shadow: inset 4px 0 0 var(--warning-color, #ffa726); background-image: linear-gradient(color-mix(in srgb, var(--warning-color, #ffa726) 8%, transparent), color-mix(in srgb, var(--warning-color, #ffa726) 8%, transparent)); }
        .room-dial { width: 36px; height: 36px; border-radius: 50%; flex: none; display: flex; align-items: center;
          justify-content: center; font-size: 0.72em; font-weight: 600; border: 2px solid var(--divider-color, #555);
          color: var(--primary-text-color); }
        /* Amber ring als alleen een Eurom (geen CV) de ruimte verwarmt (twaalfde ronde) -
           CV-rood blijft voorrang houden wanneer beide spelen. */
        .room-dial.house-dial { opacity: .85; }
        .room-card-info { flex: 1; min-width: 0; }
        .room-card-name { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .room-card-sub { font-size: 0.75em; color: var(--secondary-text-color); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .room-card-flame { color: var(--vcc-supply); display: flex; flex: none; }
        .room-card-elec { color: var(--vcc-power); display: flex; flex: none; }
        .room-card-chevron { color: var(--secondary-text-color); display: flex; flex: none; opacity: .7; }
        .detail { min-width: 240px; flex: 1 1 480px; }
        dl { margin: 0; }
        dt { color: var(--secondary-text-color); font-size: 0.85em; margin-top: 10px; }
        dt:first-child { margin-top: 0; }
        dd { margin: 0; font-size: 1.1em; }
        /* .room-top-grid/.room-grafiekkaart (zesde ronde, "naast elkaar op brede schermen")
           werden al in de tiende ronde niet meer gebruikt toen Grafieken achter een knop
           kwam; nu pas opgeruimd (twaalfde ronde, bij het ontdekken van de lege-ruimte-bug
           hieronder) - geen template verwijst er nog naar. */
        .room-hoofd-head { display: flex; align-items: center; gap: 10px; }
        .room-hoofd-head h2 { margin: 0; font-size: 1.2em; font-weight: 600; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .room-mode-badge { font-size: 0.72em; padding: 3px 9px; border-radius: 10px; background: var(--secondary-background-color, #2a2a2a);
          color: var(--secondary-text-color); white-space: nowrap; flex: none; }
        .room-hoofd-flame { flex: none; }
        /* Koplijn (elfde ronde, op verzoek: "onder elke kop een nette scheidingslijn" - geen
           kleur-markering, puur structuur) onder de hele hoofdkaart-kop. */
        .room-hoofd-sub, .sub.room-hoofd-sub { color: var(--primary-text-color); margin: 4px 0 10px; padding-bottom: 10px; border-bottom: 1px solid var(--divider-color, #444); }
        .zoombar > .sub { display: block; margin: 4px 0 0; }
        .room-hoofd-body { display: flex; gap: 20px; align-items: center; flex-wrap: wrap; margin-top: 14px; }
        .room-dial-wrap { position: relative; flex: none; }
        .thermostat-picker { position: absolute; top: calc(100% + 6px); left: 0; z-index: 5; display: flex;
          flex-direction: column; gap: 4px; background: var(--card-background-color); border: 1px solid var(--divider-color, #444);
          border-radius: 8px; padding: 6px; min-width: 150px; }
        .room-dial-big { cursor: pointer; width: 110px; height: 110px; border-radius: 50%; flex: none; display: flex; flex-direction: column;
          align-items: center; justify-content: center; gap: 4px; border: 3px solid var(--divider-color, #555); }
        .room-dial-big-temp { font-size: 1.6em; font-weight: 300; }
        .room-dial-big-target { font-size: 0.78em; }
        .room-hoofd-stats { display: flex; gap: 24px; flex-wrap: wrap; flex: 1; min-width: 200px;
          justify-content: center; text-align: center; }
        .room-stat-block { min-width: 140px; }
        .room-stat-label { font-size: 0.72em; text-transform: uppercase; letter-spacing: .02em; color: var(--secondary-text-color); margin: 0 0 4px; text-align: center; }
        .room-stat-row { display: flex; justify-content: center; gap: 6px; font-size: 0.9em; padding: 2px 0; }
        .block-buttons { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin: 0 0 12px; max-width: 420px; }
        /* Telefoon: drie kolommen zijn op 320-360 px te smal voor woorden als "Optimalisatie"; twee kolommen
           en wrappen in de knop, zodat niets buiten het scherm valt. */
        @media (max-width: 480px) {
          .block-buttons { grid-template-columns: repeat(2, minmax(0, 1fr)); }
          .block-btn { min-width: 0; overflow-wrap: anywhere; white-space: normal; }
        }
        .block-btn { font: inherit; font-size: 0.85em; font-weight: 500; padding: 6px 14px; border-radius: 16px;
          border: 1.5px solid var(--divider-color, #555);
          background: var(--card-background-color, transparent); color: var(--primary-text-color, #fff); cursor: pointer; }
        .block-btn:hover { border-color: var(--primary-color, #03a9f4); }
        .card.unsaved { box-shadow: inset 4px 0 0 var(--warning-color, #e0a800); }
        /* Gewijzigd in de prioriteitstabel: de gele rand om het vak zelf, niet om de hele kaart (regel 17). */
        /* Waarschuwing in het prioriteitsvak: de dichte samenvatting krijgt een oranje kader (ontwerpregel 9). */
        .prio-details.warn:not([open]) > summary { border: 1px solid var(--warning-color, #ffa726); border-radius: 6px;
          padding: 6px 10px; background: color-mix(in srgb, var(--warning-color, #ffa726) 8%, transparent); }
        /* Niet opgeslagen: alleen het ruimtekader krijgt de gele rand, het vak eromheen niet (regel 17). */
        .prio-room.unsaved { border-left-color: var(--warning-color, #e0a800); }
        /* Dicht vak met niet opgeslagen wijzigingen: een rechte balk links op de samenvatting (regel 17 en 24). */
        .prio-details.unsaved:not([open]) > summary { border-left: 5px solid var(--warning-color, #e0a800); border-radius: 6px; padding-left: 8px; }
        .save-bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 10px; font-size: 0.9em; }
        .save-bar span { color: var(--warning-color, #e0a800); font-weight: 600; }
        .leave-ask { position: fixed; inset: 0; background: rgba(0, 0, 0, 0.5); display: flex; align-items: center; justify-content: center; z-index: 50; }
        .entity-pick { display: flex; flex-direction: column; gap: 6px; }
        ha-entity-picker { display: block; width: 100%; }
        .leave-box { background: var(--card-background-color, #fff); color: var(--primary-text-color, #000); padding: 18px; border-radius: 12px; max-width: 380px; }
        .block-btn.active { color: var(--primary-text-color, #fff); border-color: var(--primary-color, #03a9f4);
          background: color-mix(in srgb, var(--primary-color, #03a9f4) 20%, transparent); }
        /* Knopkleuren naar functie (twaalfde ronde, tweede keer bijgesteld): tekst altijd wit,
           rand blijft zoals hij was, en het actieve/geselecteerde segment krijgt nu ook een
           transparante kleurtint als achtergrond (eerder bleef die vlak donker) - geel/amber
           voor stoppen/pauzeren/uitschakelen, groen voor aanzetten/inschakelen, blauw voor
           een gewone bediening/navigatie-keuze, rood voor iets onomkeerbaars (reset), en
           neutraal blijft donker met een neutrale rand. .chip is de algemene pil-knop
           (bediening, bereik/zoom, legenda, export/backup/reset), aria-pressed="true" is de
           actieve stand - standaard blauw (normale bediening/selectie). .chip-amber/.chip-good
           herkleuren dat alleen in actieve toestand naar amber/groen voor een segment waarvan
           de ene kant "uit/stop" en de andere "aan" betekent (Thermostaat Uit, Doorleren
           Uit-bevriezen = amber; Doorleren Aan = groen). .chip-action is voor losstaande
           acties (export/backup/reset) die altijd hun kleur tonen, niet pas bij een
           toggle-status. */
        .chip, .btn-pill { font: inherit; font-size: 0.85em; font-weight: 500; padding: 6px 14px; border-radius: 16px;
          border: 1.5px solid var(--divider-color, #555);
          background: var(--card-background-color, transparent); color: var(--primary-text-color, #fff); cursor: pointer; margin: 2px 4px 2px 0; }
        .chip:hover, .btn-pill:hover { border-color: var(--primary-color, #03a9f4); }
        .chip[aria-pressed="true"] { color: var(--primary-text-color, #fff); border-color: var(--primary-color, #03a9f4);
          background: color-mix(in srgb, var(--primary-color, #03a9f4) 20%, transparent); }
        .chip:disabled, .btn-pill:disabled { opacity: 0.4; cursor: default; border-color: var(--divider-color, #666); background: transparent; box-shadow: none; }
        .chip-amber[aria-pressed="true"] { border-color: var(--vcc-attention);
          background: color-mix(in srgb, var(--vcc-attention) 20%, transparent); }
        .chip-good[aria-pressed="true"] { border-color: var(--vcc-delivered);
          background: color-mix(in srgb, var(--vcc-delivered) 20%, transparent); }
        /* Losstaande actieknoppen: altijd hun eigen kleur, niet pas na een toggle. */
        .chip-action { border-width: 1.5px; color: var(--primary-text-color, #fff); }
        .chip-action.amber { border-color: var(--vcc-attention); background: color-mix(in srgb, var(--vcc-attention) 18%, transparent); }
        .chip-action.amber:hover { background: color-mix(in srgb, var(--vcc-attention) 28%, transparent); }
        /* Uit (thermostaat, handmatige stand, doorleren): grijs, geen melding-kleur en niet het blauw van "geselecteerd". */
        /* §12.4: uitzetten is amber, aanzetten is groen - ook als gekozen segment (de tint, geen volle vulling). */
        .chip-off[aria-pressed="true"] { border-color: var(--vcc-attention, #e0a800); background: color-mix(in srgb, var(--vcc-attention, #e0a800) 22%, transparent); }
        .chip-good[aria-pressed="true"] { border-color: var(--vcc-delivered, #43a047); background: color-mix(in srgb, var(--vcc-delivered, #43a047) 22%, transparent); }
        .chip-action.danger { border-color: var(--error-color, #c62828); background: color-mix(in srgb, var(--error-color, #c62828) 18%, transparent); }
        .chip-action.danger:hover { background: color-mix(in srgb, var(--error-color, #c62828) 28%, transparent); }
        .chip-action.good { border-color: var(--vcc-delivered); background: color-mix(in srgb, var(--vcc-delivered) 18%, transparent); }
        .chip-action.good:hover { background: color-mix(in srgb, var(--vcc-delivered) 28%, transparent); }
        .reset-row { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--divider-color, #444); }
        .custom-range-form { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 4px 0 8px; font-size: 0.85em; }
        .custom-range-form label { display: flex; align-items: center; gap: 6px; color: var(--secondary-text-color); }
        .custom-range-form input { max-width: 100%; }
        .block-body { margin: 0 0 14px; }
        .block-body.two-col { display: grid; grid-template-columns: repeat(2, auto); column-gap: 24px; row-gap: 0; }
        /* Panelen in vaste volgorde (2026-12-16, achtste ronde - vervangt het modale
           dialoogsysteem van de vorige ronde): gewoon kaarten onder de knoppenrij, net als
           de rest van de pagina, elk los aan/uit te zetten. */
        .block-panel { margin: 0 0 14px; }
        .block-panel h3 { margin: 0 0 10px; font-size: 1em; font-weight: 600; color: var(--primary-text-color); }
        /* Detailkaart (SHC-stijl, altijd zichtbaar): twee kolommen op brede schermen voor
           compactheid, één kolom op smalle (2026-12-16, achtste ronde). */
        .room-detailkaart { margin: 0 0 16px; }
        .room-chart { margin: 0 0 14px; }
        .detail-cols { display: grid; grid-template-columns: 1fr 1fr; column-gap: 28px; }
        @media (max-width: 720px) { .detail-cols { grid-template-columns: 1fr; } }
        .detail-cols.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        @media (max-width: 900px) { .detail-cols.three { grid-template-columns: 1fr; } }
        .hb-click { cursor: pointer; border-radius: 6px; }
        .hb-click:hover, .hb-click:focus-visible { background: color-mix(in srgb, var(--primary-color, #03a9f4) 10%, transparent); outline: none; }
        .house-trend { margin-top: 14px; }
        .vcc-dialog-backdrop { position: fixed; inset: 0; z-index: 10; background: rgba(0,0,0,.45);
          display: flex; align-items: center; justify-content: center; padding: 16px; }
        .vcc-dialog { width: min(440px, 100%); max-height: calc(100vh - 32px); overflow: auto; padding: 16px; box-sizing: border-box; }
        .dlg-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
        .dlg-head h3 { margin: 0; font-size: 1.1em; }
        .dlg-room { cursor: pointer; }
        .detail-heading .dlg-open { margin-left: auto; }
        .dlg-room:hover, .dlg-room:focus-visible { background: var(--secondary-background-color, rgba(127,127,127,.12)); }
        .dlg-foot { display: flex; justify-content: flex-end; margin-top: 12px; }
        .moreinfo-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-top: 10px; }
        .ketel-row * { pointer-events: none; }
        .ketel-row [data-house-open] { pointer-events: all; }
        .click-card * { pointer-events: none; }
        .click-card [data-house-open] { pointer-events: all; }
        .cv-sub { margin: 14px 0 6px; font-size: 13px; text-transform: uppercase; letter-spacing: .04em; opacity: .7; }
        .cv-sub:first-child { margin-top: 0; }
        .table-scroll { overflow-x: auto; margin-top: 12px; }
        .elec-table { width: 100%; border-collapse: collapse; font-size: 13px; }
        .elec-table th, .elec-table td { text-align: left; padding: 5px 8px; border-bottom: 1px solid var(--divider-color, rgba(127,127,127,.25)); white-space: nowrap; }
        .elec-table th { font-weight: 600; opacity: .7; }
        .elec-table .num { text-align: right; }
        .detail-section { margin: 0 0 16px; }
        .detail-section:last-child { margin-bottom: 0; }
        /* Aandacht: één regel per melding, tekst links en de knoppen naast elkaar rechts. */
        .attn-strip:last-child, .attn-strip { margin-bottom: 14px; }
        .detail-row.attn-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
          gap: 4px 12px; padding-top: 5px; padding-bottom: 5px; padding-right: 6px; margin: 4px 0; }
        .attn-row > span:first-child { flex: 1 1 14em; min-width: 0; }
        .attn-row .attention-actions { display: inline-flex; flex: none; gap: 6px; margin-left: auto; }
        .detail-heading { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; padding-bottom: 6px;
          border-bottom: 1px solid var(--divider-color, #444); }
        .detail-heading h4 { margin: 0; font-size: 0.95em; font-weight: 600; color: var(--primary-text-color); }
        .detail-icon { display: flex; opacity: .8; }
        .detail-row span { color: var(--secondary-text-color); }
        .detail-progress { height: 5px; border-radius: 3px; background: var(--divider-color, #444); margin: 4px 0 8px; overflow: hidden; }
        .detail-progress span { display: block; height: 100%; background: var(--primary-color, #03a9f4); }
        /* Twee kolommen bij meerdere apparaten (2026-12-16, achtste ronde - "het idee van 2
           kolommen overal doorvoeren"): elk apparaat krijgt een eigen cel, op smalle
           schermen terug naar één kolom. Bij één apparaat (of een oneven aantal) liet een
           vaste "1fr 1fr" een lege tweede kolom staan (elfde ronde-fix) - auto-fit laat een
           losse cel de volle breedte innemen i.p.v. half leeg te blijven. */
        .device-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); column-gap: 20px; }
        @media (max-width: 720px) { .device-cols { grid-template-columns: 1fr; } }
        /* Volle breedte per apparaat, gestapeld (elfde ronde: Bediening/Regelpad/Sensoren -
           "elk apparaat een eigen kader dat de hele breedte beslaat", i.p.v. naast elkaar). */
        .device-stack > .sensor-device { margin-bottom: 14px; }
        .device-stack > .sensor-device:last-child { margin-bottom: 0; }
        /* Instellingen-pagina (Huis-tab), "Algemeen"-velden - zelfde 2-koloms idee, ook hier
           auto-fit tegen een lege tweede kolom bij een oneven aantal velden. */
        .wfields { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px 20px; margin: 0 0 14px; }
        @media (max-width: 720px) { .wfields { grid-template-columns: 1fr; } }
        .wfield { margin: 0; padding: 10px 12px; min-width: 0; }
        .wlabel { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; margin: 0 0 2px; }
        .wfield input[type="number"] { width: 90px; }
        /* Overloop-bug (2026-12-16, twaalfde ronde): een <select> zonder breedte sizet naar
           zijn langste optietekst en steekt buiten zijn kader. Elk veld krijgt nu zijn volle
           kolombreedte als maximum i.p.v. zijn eigen content-breedte. */
        select, input, .wfield, .prio-row { min-width: 0; max-width: 100%; }
        .wfield select, .wfield input:not([type="number"]) { width: 100%; }

        /* Statuswaarden netjes uitgelijnd (2026-12-16, twaalfde ronde: gecentreerd op
           tekstlengte was niet wat gevraagd werd - een vast tweekoloms-grid i.p.v.
           flex/space-between, zodat elke waarde op dezelfde x-positie begint). */
        .detail-row { display: grid; grid-template-columns: minmax(90px, 1fr) auto; align-items: baseline; justify-content: space-between; gap: 4px 12px; font-size: 0.88em; padding: 3px 0; }
        .detail-row > b, .detail-row > span + * { text-align: right; justify-self: end; }

        /* House-prioriteit per ruimte: compact label+veld bij elkaar i.p.v. over de hele
           kolombreedte uit elkaar getrokken (was .device-cols + .detail-row's space-between,
           dus het veld landde aan de verre rechterrand). */
        .prio-grid { display: grid; grid-template-columns: repeat(2, minmax(180px, 1fr)); column-gap: 24px; row-gap: 2px; }
        @media (max-width: 560px) { .prio-grid { grid-template-columns: 1fr; } }
        .prio-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 3px 0; font-size: 0.88em; }
        .prio-row input { width: 48px; flex: none; text-align: center; }
        .badge { font-size: 0.72em; padding: 1px 6px; border-radius: 10px; background: var(--secondary-background-color, #333); color: var(--secondary-text-color); }
        /* Elk apparaat-blok krijgt zelf ook een kader (2026-12-16, tiende ronde: "kaders in
           het kader" overal, niet alleen in het linkermenu) - zelfde stijl als .card. */
        .sensor-device { margin: 0 0 14px; background: var(--card-background-color); border-radius: 12px;
          padding: 14px 16px; border: 1px solid color-mix(in srgb, var(--divider-color, #444) 70%, transparent); }
        /* Kaart met een beperking: de rand links is oranje (ontwerpregel 11, het let-op-signaal). */
        .sensor-device.limited { box-shadow: inset 4px 0 0 var(--warning-color, #ffa726); background-image: linear-gradient(color-mix(in srgb, var(--warning-color, #ffa726) 8%, transparent), color-mix(in srgb, var(--warning-color, #ffa726) 8%, transparent)); }
        .settings-cat { margin: 0 0 12px; }
        .settings-cat:last-of-type { margin-bottom: 0; }
        .settings-cat h4 { margin: 0 0 8px; font-size: 0.92em; font-weight: 600; color: var(--primary-color, #03a9f4); }
        .sensor-device h5 { margin: 0 0 8px; padding-bottom: 6px; font-size: 0.9em; border-bottom: 1px solid var(--divider-color, #444); }
        .sensor-table { border-collapse: collapse; font-size: 0.85em; margin-bottom: 6px; display: block; max-width: 100%; overflow-x: auto; }
        .sensor-table th, .sensor-table td { padding: 2px 10px 2px 0; text-align: left; }
        /* Sensoren van een ruimte: past altijd in de kaart (vaste kolombreedte, tekst breekt af). */
        .sensor-table-live { display: table; width: 100%; table-layout: fixed; }
        .sensor-table-live th, .sensor-table-live td { padding: 2px 4px 2px 0; overflow-wrap: break-word; vertical-align: top; }
        .sensor-table-live th:nth-child(1) { width: 27%; } .sensor-table-live th:nth-child(2) { width: 13%; }
        .sensor-table-live th:nth-child(3) { width: 17%; } .sensor-table-live th:nth-child(4) { width: 13%; }
        .sensor-table-live th:nth-child(5) { width: 30%; white-space: nowrap; }
        /* Een waarde rechts in een detailrij breekt af in plaats van uit de kaart te lopen. */
        .detail-row > b { overflow-wrap: anywhere; text-align: right; min-width: 0; }
        /* Telefoon: kaarten in kaarten houden 16px padding per laag; op smal scherm krap houden,
           anders krijgt een tabel of een rij nog minder ruimte dan het scherm al geeft. */
        @media (max-width: 480px) {
          .card .card { padding: 10px 8px; }
          .sensor-table { font-size: 0.8em; }
          .sensor-table th, .sensor-table td { padding: 2px 6px 2px 0; }
        }
        /* Waarschuwingen in het Regelpad: oranje (een ingreep of een ontbrekende meting), rood alleen bij een echte fout. */
        .warnbox p { color: var(--warning-color, #ffa726); font-size: 0.85em; margin: 2px 0; }
        .warnbox p.state-limit { box-shadow: inset 4px 0 0 var(--warning-color, #ffa726); padding-left: 8px; border-radius: 6px; background: color-mix(in srgb, var(--warning-color, #ffa726) 8%, transparent); }
        .warnbox p.state-fault { color: var(--error-color, #c62828); box-shadow: inset 4px 0 0 var(--error-color, #c62828); padding-left: 8px; border-radius: 6px; background: color-mix(in srgb, var(--error-color, #c62828) 8%, transparent); }
        /* Info (een suggestie): grijs, niet oranje - de eigenaar 2026-12-24: categorieën moeten te zien zijn. */
        .warnbox p.state-info { color: var(--secondary-text-color, #9e9e9e); box-shadow: inset 4px 0 0 var(--secondary-text-color, #9e9e9e); padding-left: 8px; }
        .warnbox p b { font-weight: 600; }
        /* Eén kader per melding (op de melding zelf, niet per regel): de regels erin krijgen geen eigen balk. */
        .warnbox.state-limit { box-shadow: inset 4px 0 0 var(--warning-color, #ffa726); padding: 4px 8px; border-radius: 6px; background: color-mix(in srgb, var(--warning-color, #ffa726) 8%, transparent); }
        .warnbox.state-fault { box-shadow: inset 4px 0 0 var(--error-color, #c62828); padding: 4px 8px; border-radius: 6px; background: color-mix(in srgb, var(--error-color, #c62828) 8%, transparent); }
        .warnbox.state-fault p { color: var(--error-color, #c62828); }
        .health-btn.health-fault { border-color: var(--error-color, #c62828); color: var(--error-color, #c62828); font-weight: 600; background: color-mix(in srgb, var(--error-color, #c62828) 8%, transparent); }
        .health-btn.health-limit { border-color: var(--warning-color, #ffa726); color: var(--warning-color, #ffa726); font-weight: 600; background: color-mix(in srgb, var(--warning-color, #ffa726) 8%, transparent); }
        .health-btn.health-ok { border-color: var(--success-color, #43a047); color: var(--success-color, #43a047); font-weight: 600; background: color-mix(in srgb, var(--success-color, #43a047) 8%, transparent); }
        .health-chip.fault { color: var(--error-color, #c62828); }
        .health-chip.limit { color: var(--warning-color, #ffa726); }
        .health-chip.ok { color: var(--success-color, #43a047); }
        .health-cat { margin: 12px 0 4px; font-size: 0.95em; }
        .health-cat.state-fault { color: var(--error-color, #c62828); }
        .health-cat.state-limit { color: var(--warning-color, #ffa726); }
        .health-cat.state-info { color: var(--secondary-text-color, #9e9e9e); }
        /* Label/waarde-rij als vast raster (dashboard 12.6): de waarde begint op dezelfde plek. */
        .health-row { display: grid; grid-template-columns: minmax(90px, 1fr) minmax(0, auto); gap: 12px; align-items: baseline; padding: 4px 0; border-bottom: 1px solid var(--divider-color, #333); font-size: 0.9em; }
        .health-row > span:last-child { text-align: right; overflow-wrap: anywhere; }
        .health-kind { display: block; font-size: 0.92em; }
        /* Stap Klaar: punten met aandacht krijgen een rand in hun kleur, de rest geen rand (ontwerpregel 14). */
        .health-step.info { box-shadow: inset 4px 0 0 var(--secondary-text-color); padding-left: 8px; border-radius: 6px; }
        .health-step.fault { box-shadow: inset 4px 0 0 var(--error-color, #db4437); padding-left: 8px; border-radius: 6px; background: color-mix(in srgb, var(--error-color, #db4437) 8%, transparent); }
        .health-step.limit { box-shadow: inset 4px 0 0 var(--warning-color, #ffa726); padding-left: 8px; border-radius: 6px; background: color-mix(in srgb, var(--warning-color, #ffa726) 8%, transparent); }
        .health-frame { min-width: 0; max-width: 100%; box-sizing: border-box; }
        .health-frame .wiz-foot { flex-wrap: wrap; }
        /* De knoppen blijven onderin beeld staan bij een lange pagina. */
        .health-frame .wiz-foot, .wiz-buttons { position: sticky; bottom: 0; z-index: 3; padding: 8px 0; }
        .health-frame .wiz-foot { background: inherit; border-top: 1px solid var(--divider-color, #444); }
        .wiz-buttons { background: var(--card-background-color); }
        .health-where { margin: 4px 0 0; }
        .health-go { margin-top: 4px; }
        /* Eén balk per melding: de rand in de kleur van de ernst, zodat elk probleem los te zien is. */
        .health-item { --vcc-edge: var(--secondary-text-color, #9e9e9e); border-left: 5px solid var(--vcc-edge);
          border-radius: 6px; padding: 6px 10px 4px; margin: 8px 0;
          background: color-mix(in srgb, var(--vcc-edge) 8%, transparent); }
        .health-item.fault { --vcc-edge: var(--error-color, #db4437); }
        .health-item.limit { --vcc-edge: var(--warning-color, #ffa726); }
        .health-item.info { --vcc-edge: var(--secondary-text-color, #9e9e9e); }
        /* Ruimte-overzicht (gezondheidscheck, stap Ruimtes): één kaart per ruimte, rand in de ernst. */
        /* Rand en achtergrond alleen bij een punt dat aandacht vraagt (ontwerpregel 14): in orde = geen rand. */
        .health-room { --vcc-edge: transparent; border-left: 5px solid var(--vcc-edge);
          border-radius: 6px; padding: 6px 10px; margin: 6px 0; }
        .health-room.fault { --vcc-edge: var(--error-color, #db4437); background: color-mix(in srgb, var(--vcc-edge) 6%, transparent); }
        .health-room.limit { --vcc-edge: var(--warning-color, #ffa726); background: color-mix(in srgb, var(--vcc-edge) 6%, transparent); }
        .health-room-head { font-weight: 600; margin-bottom: 2px; }
        .room-sensor { font-size: 0.92em; padding: 1px 0; overflow-wrap: anywhere; }
        .room-sensor.ok { color: var(--secondary-text-color); }
        .room-sensor.fault { color: var(--error-color, #db4437); }
        .room-sensor.limit { color: var(--warning-color, #ffa726); }
        /* Gezondheidscheck: samenvatting bovenaan, zijmenu links met de stappen, de meldingen rechts. */
        .health-summary { --vcc-edge: var(--success-color, #43a047); border-left: 5px solid var(--vcc-edge);
          border-radius: 6px; padding: 8px 12px; margin: 8px 0 12px; background: color-mix(in srgb, var(--vcc-edge) 8%, transparent); }
        .health-summary.fault { --vcc-edge: var(--error-color, #db4437); }
        .health-summary.limit { --vcc-edge: var(--warning-color, #ffa726); }
        .health-body { display: grid; grid-template-columns: minmax(150px, 200px) minmax(0, 1fr); gap: 12px; align-items: start; }
        .health-nav { display: flex; flex-direction: column; gap: 4px; border: 1px solid var(--divider-color, #444);
          border-radius: 8px; padding: 6px; }
        .health-nav-item { --vcc-edge: var(--divider-color, #444); display: flex; justify-content: space-between; align-items: center;
          gap: 8px; text-align: left; background: transparent; color: inherit; font: inherit; cursor: pointer;
          border: 0; border-left: 4px solid var(--vcc-edge); border-radius: 6px; padding: 6px 8px; flex-wrap: wrap; }
        .health-nav-item > span { white-space: nowrap; min-width: 0; }
        .health-nav-item > b { font-size: 0.8em; font-weight: 500; white-space: nowrap; }
        .health-nav-item.fault { --vcc-edge: var(--error-color, #db4437); }
        .health-nav-item.limit { --vcc-edge: var(--warning-color, #ffa726); }
        .health-nav-item.ok { --vcc-edge: var(--success-color, #43a047); }
        .health-nav-item.fault, .health-nav-item.limit, .health-nav-item.ok { border-radius: 6px; background-image: linear-gradient(color-mix(in srgb, var(--vcc-edge) 8%, transparent), color-mix(in srgb, var(--vcc-edge) 8%, transparent)); }
        /* Geselecteerde stap: de kleur van de status, maar doorzichtig (regel 20), niet grijs. */
        .health-nav-item[aria-pressed="true"] { font-weight: 600;
          background: color-mix(in srgb, var(--vcc-edge) 15%, transparent); }
        .health-main { min-width: 0; }
        @media (max-width: 640px) { .health-body { grid-template-columns: minmax(0, 1fr); } }
        .health-item .warnbox { padding: 0; }
        .health-item .warnbox.state-limit, .health-item .warnbox.state-fault { box-shadow: none; background: none; border-radius: 0; }
        .health-item .warnbox p { box-shadow: none; padding-left: 0; color: var(--primary-text-color); }
        .health-item .warnbox p:first-child { color: var(--vcc-edge); font-size: 0.95em; }
        .health-item .warnbox p:last-child { color: var(--secondary-text-color); }
        /* Prioriteiten op het Vermogen-blok: één kader per ruimte; de rand is paars (elektrische kachel, ontwerpregel 10). */
        .prio-rooms { display: grid; gap: 8px; margin-top: 8px; min-width: 0; }
        .prio-room { border-left: 5px solid var(--vcc-power, #9c6ade); border-radius: 6px; padding: 6px 10px 8px; min-width: 0;
          background: color-mix(in srgb, var(--vcc-power, #9c6ade) 6%, transparent); }
        .prio-room-head { font-weight: 600; margin-bottom: 6px; overflow-wrap: anywhere; }
        .prio-room-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
        .prio-field { display: grid; gap: 2px; min-width: 0; }
        .prio-field input { width: 100%; max-width: 100%; box-sizing: border-box; min-width: 0; }
        .prio-lbl { font-size: 0.8em; color: var(--secondary-text-color); }
        .prio-dev-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(90px, 130px); gap: 8px; align-items: end;
          margin-top: 6px; padding: 6px 0 0 12px; border-top: 1px solid var(--divider-color, #333); }
        .prio-dev-name { overflow-wrap: anywhere; font-size: 0.92em; }
        @media (max-width: 560px) { .prio-room-fields { grid-template-columns: minmax(0, 1fr); } }
        /* Prioriteitstabel: vaste kolommen, namen mogen afbreken, invoer past in de cel. */
        .prio-name, .prio-val { min-width: 0; overflow-wrap: anywhere; }
        .prio-dev-name { padding-left: 14px; font-size: 0.92em; color: var(--secondary-text-color); }
        .prio-head { font-size: 0.85em; font-weight: 600; color: var(--secondary-text-color); }
        .prio-val input { font: inherit; }
        .block-body.sub { color: var(--secondary-text-color); font-size: 0.9em; }
        .tgt-stepper { display: inline-flex; align-items: center; gap: 8px; }
        .tgt-stepper b { font-size: 1.1em; }
        .tgt-stepper .chip { border: 1px solid var(--divider-color, #999); border-radius: 50%; width: 26px; height: 26px; line-height: 24px; text-align: center; padding: 0; background: var(--card-background-color, #222); color: inherit; cursor: pointer; font-size: 1em; }
        .tgt-stepper .chip:disabled { opacity: 0.4; cursor: default; }
        /* Compacte, vierkante kaarten naast elkaar, ±4 per rij (bijgesteld 2026-12-15 op
           verzoek van de eigenaar -- was vollebreedte, één onder de ander). */
        .device-cards { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 14px; }
        .device-group h4 { margin: 0 0 8px; padding-bottom: 4px; border-bottom: 1px solid var(--divider-color, rgba(127,127,127,.3)); }
        .device-card { width: 128px; background: var(--card-background-color); border: 1px solid var(--divider-color, #444); border-radius: 8px; padding: 8px; display: flex; flex-direction: column; align-items: center; text-align: center; }
        .power-control > summary { cursor: pointer; font-weight: 600; }
        .power-control[open] > summary { margin-bottom: 10px; }
        .plain-set { border: 0; margin: 0; padding: 0; min-width: 0; }
        .plain-set:disabled { opacity: 0.5; }
        .ctl-row { display: grid; grid-template-columns: minmax(130px, max-content) 1fr; gap: 6px 12px; align-items: center; margin: 6px 0; }
        @media (max-width: 560px) { .ctl-row { grid-template-columns: 1fr; } }
        .device-card[data-thermostat-pick] { cursor: pointer; }
        /* Kleurregel (ontwerpregel 11): de rand links is het let-op-signaal. */
        .device-card.state-fault { box-shadow: inset 4px 0 0 var(--error-color, #db4437); background-image: linear-gradient(color-mix(in srgb, var(--error-color, #db4437) 8%, transparent), color-mix(in srgb, var(--error-color, #db4437) 8%, transparent)); }
        .device-card.state-limit { box-shadow: inset 4px 0 0 var(--warning-color, #ffa726); background-image: linear-gradient(color-mix(in srgb, var(--warning-color, #ffa726) 8%, transparent), color-mix(in srgb, var(--warning-color, #ffa726) 8%, transparent)); }
        .detail-row.state-fault { box-shadow: inset 4px 0 0 var(--error-color, #db4437); padding-left: 8px; border-radius: 6px; background-image: linear-gradient(color-mix(in srgb, var(--error-color, #db4437) 8%, transparent), color-mix(in srgb, var(--error-color, #db4437) 8%, transparent)); }
        .detail-row.state-limit { box-shadow: inset 4px 0 0 var(--warning-color, #ffa726); padding-left: 8px; border-radius: 6px; background-image: linear-gradient(color-mix(in srgb, var(--warning-color, #ffa726) 8%, transparent), color-mix(in srgb, var(--warning-color, #ffa726) 8%, transparent)); }
        /* Handmatige afwijking: alleen informatie (besluit eigenaar 2026-12-24), dus grijs, geen melding-oranje. */
        .deviation-note { color: var(--secondary-text-color, #9a9ea6); }
        /* Geleerd verbruik (keuze 3, stap 1): alleen informatie, dus grijs; geen waarschuwing. */
        .learn-note { color: var(--secondary-text-color, #9a9ea6); }
        .device-card[data-thermostat-pick]:hover { border-color: var(--primary-color, #03a9f4); }
        .device-name { font-weight: 600; font-size: 0.82em; width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .device-kind { color: var(--secondary-text-color); font-size: 0.72em; margin: 0 0 4px; }
        .device-visual { width: 100%; }
        .device-visual-top { display: flex; flex-direction: column; align-items: center; gap: 2px; }
        .device-visual svg { flex: none; }
        .stage-label { font-size: 0.78em; font-weight: 600; }
        /* V32: de twee lagen van het Regelpad. Elke laag een eigen kleur uit vcc-colors.js
           (paars is stroom en blijft dat: die komt hier niet voor). */
        .layer-step { border-bottom: 1px solid var(--divider-color, #333); border-left: 3px solid transparent; padding-left: 8px; }
        .layer-step:last-child { border-bottom: 0; }
        .layer-meten { border-left-color: var(--vcc-target); }
        .layer-beslissen { border-left-color: var(--vcc-forecast); }
        .layer-mengen { border-left-color: var(--vcc-requested); }
        .layer-uitvoeren { border-left-color: var(--vcc-delivered); }
        .layer-effect { border-left-color: var(--vcc-supply); }
        .layer-head { display: grid; grid-template-columns: minmax(70px, auto) minmax(0, 1fr) auto; gap: 8px; align-items: baseline;
          width: 100%; background: none; border: 0; padding: 6px 0; color: var(--primary-text-color); font: inherit; text-align: left; cursor: pointer; }
        .layer-title { font-weight: 600; font-size: 0.9em; }
        .layer-sum { color: var(--secondary-text-color); font-size: 0.85em; overflow-wrap: anywhere; }
        .layer-chev { color: var(--secondary-text-color); }
        .layer-body { display: grid; grid-template-columns: minmax(120px, 1fr) minmax(0, auto); gap: 4px 12px; align-items: baseline; margin: 2px 0 8px; font-size: 0.88em; }
        .layer-body dt { margin: 0; padding: 0; color: var(--secondary-text-color); line-height: 1.4; }
        .layer-body dd { margin: 0; padding: 0; text-align: right; line-height: 1.4; overflow-wrap: anywhere; }
        .elec-table .limit-note{white-space:normal;min-width:180px;max-width:260px}
      .device-note { color: var(--secondary-text-color); font-size: 0.68em; margin: 3px 0 0; line-height: 1.25; }
        /* V20 (2026-12-28): de iconen uit vcc-icons.js hebben klassen, zodat de stylesheet ze kan aanpassen.
           De waarden hier zijn dezelfde als de attributen in de tekening: het uiterlijk verandert niet. */
        .vcc-icon-tile { fill: var(--vcc-icon-tile, #3b4048); }
        .vcc-icon-label { font-family: sans-serif; font-weight: 700; }
        .vcc-icon-floor { fill: #8a8f98; }
        /* Beperking door de huisgrens of het ruimte-maximum: oranje kader met een rand links (ontwerpregel 9 en 11).
           Staat na .device-note, zodat de kleur niet grijs wordt. */
        /* Alle beperkingsmeldingen (ook de Regelpad-regel "Uitvoeren", die geen .device-note is) krijgen
           de oranje rand links: de rand is het "let op"-signaal van ontwerpregel 11. */
        .limit-note { color: var(--warning-color,#e8b23c); margin-top: 2px; font-size: 0.78em; padding: 3px 0 3px 9px; border-radius: 4px;
          box-shadow: inset 3px 0 0 var(--warning-color,#e8b23c); background-image: linear-gradient(color-mix(in srgb, var(--warning-color,#e8b23c) 8%, transparent), color-mix(in srgb, var(--warning-color,#e8b23c) 8%, transparent)); }
        .boost-scale .t { margin-top: 4px; height: 6px; background: var(--divider-color, #ddd); border-radius: 3px; overflow: hidden; }
        .boost-scale .t span { display: block; height: 100%; background: var(--error-color, #c62828); }
        .device-meta { display: flex; flex-wrap: wrap; justify-content: center; gap: 2px 10px; margin: 6px 0 0; width: 100%; }
        .device-meta dt { margin: 0; font-size: 0.65em; }
        .device-meta dd { font-size: 0.8em; }
        .tabs { display: flex; gap: 8px; margin: 0 0 16px; }
        .tab { padding: 6px 12px; border-radius: 16px; cursor: pointer; color: var(--secondary-text-color); font-size: 0.9em; }
        .tab:hover { background: var(--secondary-background-color, #f0f0f0); }
        .tab.active { background: var(--primary-color, #03a9f4); color: var(--text-primary-color, #fff); }
        .cv-header { display: flex; align-items: baseline; justify-content: space-between; gap: 16px; margin: 0 0 4px; flex-wrap: wrap; }
        .cv-title { display: flex; align-items: center; gap: 8px; }
        .cv-title h1 { margin: 0; }
        .cv-outdoor { color: var(--secondary-text-color); font-size: 1em; white-space: nowrap; }
        .cv-footer { color: var(--secondary-text-color); font-size: 0.8em; margin-top: 14px; }
        .network { display: flex; flex-direction: column; overflow-x: auto; }
        .network > svg { flex-shrink: 0; }
        .floor-head { cursor: pointer; }
        .card { background: var(--card-background-color); border-radius: 12px; padding: 14px 16px;
          border: 1px solid var(--divider-color, #444); }
        /* Totaalkader rond de ruimtepagina (elfde ronde): een eigen, iets donkerdere
           achtergrond i.p.v. dezelfde kaart-kleur als de onderdelen erin - anders vallen
           kader-in-kader-lagen van dezelfde kleur tegen elkaar weg, zoals bij .nav-frame
           (waar de binnenste .room-card's juist GEEN eigen vulling hebben). */
        .detail-frame { background: var(--secondary-background-color, #1a1a1a); display: flex;
          flex-direction: column; gap: 14px; }
        .detail-frame > .card { margin: 0; }
        .card h3 { margin: 0 0 10px; padding-bottom: 8px; font-size: 0.95em; font-weight: 600;
          color: var(--primary-text-color); border-bottom: 1px solid var(--divider-color, #444); }
        .house-bar { margin: 0 0 16px; padding: 12px 16px 14px; }
        .hb-head { display: flex; align-items: center; gap: 10px; margin: 0 0 12px; padding-bottom: 12px;
          border-bottom: 1px solid var(--divider-color, #444); color: var(--secondary-text-color); }
        .hb-head h2 { margin: 0; font-size: 1.05em; font-weight: 600; color: var(--primary-text-color); }
        .hb-head-icon { display: flex; opacity: .8; }
        .hb-status-group { display: flex; align-items: center; gap: 6px; flex: none; }
        .hb-version { margin-left: auto; display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: center; gap: 4px 8px;
          min-width: 0; font-size: .75em; color: var(--secondary-text-color); }
        .hb-version button { all: unset; display: inline-flex; align-items: center; gap: 5px; border-radius: 999px; }
        .hb-version button[data-more-info] { cursor: pointer; }
        .hb-version button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
        .hb-version .hb-info { all: unset; display: inline-flex; cursor: pointer; color: var(--secondary-text-color); border-radius: 50%; }
        .hb-version .hb-info:hover { color: var(--primary-color); }
        .hb-version .hb-info:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
        /* On a phone the version gets its own line under the title, so the title row stays one row. */
        @media (max-width: 600px) {
          .hb-head { flex-wrap: wrap; }
          .hb-status-group { margin-left: auto; }
          .hb-version { order: 3; flex-basis: 100%; margin-left: 0; justify-content: flex-start; }
        }
        .hb-version i { width: 7px; height: 7px; border-radius: 50%; background: var(--disabled-text-color, #777); }
        .hb-version i.ok { background: var(--success-color, #43a047); box-shadow: 0 0 6px color-mix(in srgb, var(--success-color, #43a047) 70%, transparent); }
        .hb-version em { font-style: normal; font-size: .9em; padding: 0 5px; border: 1px solid var(--divider-color); border-radius: 999px; }
        .hb-version .hb-new { padding: 1px 9px; border: 1px solid var(--primary-color); color: var(--primary-color); }
        .hb-version .hb-new.release { background: var(--primary-color); color: var(--text-primary-color, #fff); font-weight: 600; }
        .hb-version .hb-new.beta { border-style: dashed; }
        .hb-status-dot { display: flex; align-items: center; justify-content: center;
          width: 30px; height: 30px; border-radius: 50%; background: color-mix(in srgb, var(--secondary-text-color) 15%, transparent);
          color: var(--disabled-text-color, #888); flex: none; }
        .hb-status-dot.hot { background: color-mix(in srgb, var(--vcc-supply) 18%, transparent); color: var(--vcc-supply); }
        .hb-status-dot-elec { background: color-mix(in srgb, var(--vcc-power) 22%, transparent); color: var(--vcc-power); }
        .hb-segs { display: flex; flex-wrap: wrap; gap: 0; }
        .hb-seg { flex: 0 1 auto; max-width: 220px; padding: 2px 14px; border-left: 1px solid var(--divider-color, #444); }
        .hb-seg:first-child { border-left: none; padding-left: 0; }
        .hb-label { display: flex; align-items: center; gap: 5px; font-size: 0.72em; text-transform: uppercase;
          letter-spacing: .02em; color: var(--secondary-text-color); white-space: nowrap; }
        .hb-icon { display: flex; opacity: .8; }
        .hb-big { font-size: 1.4em; font-weight: 300; line-height: 1.3; overflow-wrap: anywhere; }
        .hb-wind { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
        .hb-big:has(.hb-wind) { display: flex; flex-wrap: wrap; align-items: center; column-gap: 12px; }
        .hb-seg.hot .hb-big { color: var(--vcc-supply); }
        .hb-sub { font-size: 0.75em; color: var(--secondary-text-color); overflow-wrap: anywhere; }
        /* Telefoon: een echt raster van twee kolommen, scheidingslijn alleen tussen de kolommen
           (de oude regel zette de lijn links van de linkerkolom, en een breed segment kreeg
           een hele regel voor zich alleen). */
        @media (max-width: 480px) {
          .hb-segs { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
          .hb-label { white-space: normal; overflow-wrap: anywhere; }
          .hb-icon { flex: none; }
          .hb-seg { max-width: none; border-left: none; padding: 8px 8px 8px 0; border-top: 1px solid var(--divider-color, #444); }
          .hb-seg:nth-child(even) { border-left: 1px solid var(--divider-color, #444); padding-left: 10px; }
          .hb-seg:first-child, .hb-seg:nth-child(2) { border-top: none; }
        }
        .room-row { display: grid; grid-template-columns: 1fr auto; }
        .room-temp { color: var(--secondary-text-color); }
        .room-total { font-weight: 600; cursor: default; margin-top: 10px; }
        .house-ov-card { margin: 0 0 16px; }
        .house-ov-title { font-size: 1.05em !important; font-weight: 600; color: var(--primary-text-color) !important; }
        .house-ov-grid { display: flex; gap: 28px; flex-wrap: wrap; align-items: flex-start; }
        .house-ov-col.single { max-width: 640px; }
        .wiz-open-row { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
        .btn-pill.danger { border-color: var(--error-color, #db4437); color: var(--error-color, #db4437); }
        .btn-pill.danger:hover { background: color-mix(in srgb, var(--error-color, #db4437) 12%, transparent); }
        .wiz-danger { border-color: color-mix(in srgb, var(--error-color, #db4437) 50%, var(--divider-color)); }
        .wiz-steps { display: flex; gap: 6px; flex-wrap: wrap; margin: 10px 0 10px; }
        .wiz-line { margin: 0 0 8px; }
        .wiz-body { max-width: 880px; }
        .wiz-step { font-size: 0.8em; padding: 3px 10px; border-radius: 12px; border: 1px solid var(--divider-color, #444); color: var(--secondary-text-color); }
        .wiz-step.active { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
        .wiz-step.done { color: var(--primary-text-color); }
        .wiz-choice { display: flex; align-items: center; gap: 8px; padding: 5px 0; }
        .wiz-choice input[type] { width: auto; flex: none; margin: 0; }
        .wiz-choice .muted { font-size: 0.85em; }
        .wiz-choice-text { display: flex; flex-direction: column; min-width: 0; }
        .wiz-list { max-height: 240px; overflow: auto; padding-right: 6px; }
        .wiz-body select, .wiz-body input[type=text] { max-width: 360px; width: 100%; }
        .wiz-body input[type=number] { width: 120px; }
        .wiz-buttons { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; margin-top: 14px; }
        .wiz-buttons .primary { background: var(--card-background-color, transparent); color: var(--primary-text-color, #fff); border-color: var(--primary-color); }
        .wiz-error { color: var(--error-color, #db4437); }
        .wiz-why { text-align: right; margin: 10px 0 0; }
        .wiz-other { margin-top: 10px; }
        .wiz-body > .card.wfield { margin-bottom: 4px; }
        .wiz-other-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 3px 0; }
        .wiz-buttons button[disabled] { opacity: 0.4; cursor: not-allowed; }
        .intervention-table{margin-top:6px;font-size:12px}
        .intervention-table tr.current td{background:color-mix(in srgb, var(--primary-color, #03a9f4) 18%, transparent);font-weight:600}
        .sensor-edit{margin-top:8px}
        .sensor-edit .chip-row{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px}
        .sensor-chip{display:inline-flex;align-items:center;gap:4px}
        .chip-x{border:0;background:none;color:inherit;cursor:pointer;font-size:14px;line-height:1;padding:0 2px}
        .chip-x:focus-visible{outline:2px solid var(--primary-color,#03a9f4);border-radius:4px}
        .sensor-add{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
        .sensor-add select{max-width:100%}
        .room-card:focus-visible{outline:2px solid var(--primary-color,#03a9f4);outline-offset:1px}
        g.svg-room{outline:none}
        g.svg-room:focus-visible > rect{stroke:var(--primary-color,#03a9f4);stroke-width:2.5}
        .btn-pill { display: inline-flex; align-items: center; gap: 6px;
          border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 55%, var(--divider-color, #555)); }
        /* Richtlijn 12.4: geen volle kleurvulling in rust. De primaire knop is vlak als de andere
           knoppen, met een blauwe rand en witte tekst; de kleurtint komt pas bij hover. */
        .btn-pill.primary { background: var(--card-background-color, transparent); border-color: var(--primary-color, #03a9f4);
          color: var(--primary-text-color, #fff); }
        .btn-pill.primary:hover { background: color-mix(in srgb, var(--primary-color, #03a9f4) 15%, transparent); }
        .btn-icon { flex: none; }
        .ring-dial { position: relative; border: 0 !important; }
        .ring-dial > svg.ring { position: absolute; inset: 0; margin: auto; pointer-events: none; }
        .ring-dial > :not(svg) { position: relative; }
        .room-dial.ring-dial { width: 40px; height: 40px; }
        .room-dial-big.ring-dial { width: 120px; height: 120px; }
        .status-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 5px; vertical-align: 1px; }
        .room-stat-hint { font-size: 0.72em; color: var(--secondary-text-color); margin: -2px 0 4px; }
        .room-dial-big-sub { font-size: 0.75em; color: var(--secondary-text-color); }
        .room-dial-wrap > .room-dial-big-target { display: flex; justify-content: center; margin-top: 4px; }
        @media (max-width: 480px) { .room-dial-wrap { margin-inline: auto; } }
        .detail-progress.elec span { background: var(--vcc-power); }
        .power-bar { position: relative; display: flex; height: 12px; margin: 4px 0 8px; border-radius: 4px; overflow: hidden; background: color-mix(in srgb, var(--primary-text-color) 10%, transparent); }
        .power-bar.big { height: 22px; margin: 10px 0 2px; border-radius: 6px; }
        .power-bar.release { height: 6px; margin: 2px 0 8px; } .release-line { margin: 8px 0 0; }
        .power-state { display: flex; align-items: center; gap: 8px; margin: 8px 0 0; font-weight: 600; }
        .power-state span { width: 10px; height: 10px; border-radius: 50%; background: var(--secondary-text-color, #9e9e9e); }
        .power-state.ok span { background: var(--success-color, #4caf50); }
        .power-state.held span, .power-state.full span, .power-state.reserve span { background: var(--warning-color, #ffa726); }
        .power-state.over:not(.reserve) span { background: var(--error-color, #c62828); }
        /* Veranderingen lopen over 1 seconde in plaats van te verspringen (eigenaar 28-12): balken, ringen
           van de ruimtekaarten en de meters in het netwerk. */
        .power-bar > div, .detail-progress > span, .reserve-mark { transition: width 1s ease, left 1s ease; }
        svg rect.level { transition: y 1s ease, height 1s ease; }
        svg.ring path, svg.ring circle { transition: d 1s ease, cx 1s ease, cy 1s ease, opacity 1s, stroke 1s; }
        @media (prefers-reduced-motion: reduce) {
          .power-bar > div, .detail-progress > span, .reserve-mark, svg rect.level, svg.ring path, svg.ring circle { transition: none; } }
        .reserve-mark { border-left: 2px solid var(--primary-text-color); background: repeating-linear-gradient(135deg, color-mix(in srgb, var(--primary-text-color) 45%, transparent) 0 2px, transparent 2px 5px); }
        .reserve-mark { position: absolute; top: 0; bottom: 0; right: 0; }
        .max-mark { position: absolute; top: 0; bottom: 0; width: 0; margin-left: -3px; border-left: 3px solid var(--error-color, #db4437); }
        .health-tabs { display: flex; gap: 8px; margin: 0 0 10px; }
        .health-tabs [aria-pressed="true"] { border-color: var(--primary-color); color: var(--primary-text-color); background: color-mix(in srgb, var(--primary-color, #03a9f4) 20%, transparent); }
        .health-toggle { display: flex; align-items: center; gap: 6px; }
        .health-phases { display: flex; flex-wrap: wrap; gap: 14px; margin-top: 6px; }
        .health-row .health-kind { display: block; }
        .detail-progress.health-run { max-width: 260px; display: block; }
        .health-toggle .health-run { width: 60px; margin: 0; }
        .power-sentence { margin: 2px 0 6px; font-weight: 600; font-size: 13px; }
        .phase-rows { margin: 0 0 6px; }
        .phase-row { display: grid; grid-template-columns: 22px minmax(0,1fr) 56px; gap: 8px; align-items: center; font-size: 12px; color: var(--secondary-text-color); }
        .phase-row b { text-align: right; color: var(--primary-text-color); }
        .phase-row .detail-progress { margin: 2px 0; }
        .phase-row.over .detail-progress span { background: var(--warning-color, #ffa726); }
        @media (max-width: 720px) { .list { flex: 1 1 100%; } }
        /* Ruimtelijst klein: alleen de ring en de naam. De ring toont al rood (CV) en paars
           (elektrisch), dus de losse vlammetjes vervallen hier. */
        /* Kop van de ruimtelijst: de hele breedte is de knop voor groot of klein. */
        .nav-toggle { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 4px 8px;
          width: 100%; margin: 0 0 10px; padding: 2px 2px 8px; background: none; border: 0;
          border-bottom: 1px solid var(--divider-color, #444); color: var(--primary-text-color);
          font: inherit; font-size: 0.95em; font-weight: 600; text-align: left; cursor: pointer; }
        .nav-toggle:focus-visible { outline: 2px solid var(--primary-color, #03a9f4); outline-offset: 1px; }
        .nav-toggle-hint { display: inline-flex; align-items: center; gap: 2px; margin-left: auto;
          font-size: 0.8em; font-weight: 400; color: var(--secondary-text-color); }
        .nav-toggle:hover .nav-toggle-hint { color: var(--primary-text-color); }
        .nav-toggle-hint svg { transform: rotate(90deg); }
        .nav-toggle[aria-expanded="true"] .nav-toggle-hint svg { transform: rotate(-90deg); }
        .nav-frame.compact { display: grid; grid-template-columns: repeat(auto-fill, minmax(68px, 1fr)); gap: 6px; align-content: start; }
        .nav-frame.compact .floor { display: contents; }
        .nav-frame.compact .nav-toggle, .nav-frame.compact .room-total { grid-column: 1 / -1; margin: 0; }
        .nav-frame.compact .floor-name, .nav-frame.compact .room-card-sub, .nav-frame.compact .room-card-chevron,
        .nav-frame.compact .room-card > .room-card-flame, .nav-frame.compact .room-card > .room-card-elec { display: none; }
        .room-card-marks { display: none; }
        .nav-frame.compact .room-card-marks { display: flex; justify-content: center; align-items: center; gap: 4px; min-height: 14px; }
        .nav-frame.compact .room-card-marks svg { width: 13px; height: 13px; }
        .nav-frame.compact .room-card-marks .status-dot { margin: 0; }
        .nav-frame.compact .room-card { flex-direction: column; gap: 4px; padding: 6px 2px; margin: 0; min-width: 0; }
        .nav-frame.compact .room-card-info { flex: none; width: 100%; text-align: center; }
        .nav-frame.compact .room-card-name { font-size: 0.7em; }
        /* Naast de pagina (breed scherm) wordt de kleine lijst ook smal: twee tegels naast elkaar. */
        @media (min-width: 721px) { .list:has(> .compact) { min-width: 0; width: 190px; flex: none; } }
        .warn-line { color: var(--warning-color, #ffa600); margin: 4px 0; font-size: 0.9em; }
        .house-ov-col { flex: 1 1 340px; min-width: 300px; }
        @media (max-width: 480px) { .house-ov-col { flex: 1 1 100%; min-width: 0; } }
        .house-ov-head { display: flex; align-items: center; gap: 8px; margin: 0 0 2px; }
        .house-ov-head h3 { margin: 0; font-size: 1.05em; font-weight: 600; color: var(--primary-text-color); }
        .house-ov-icon { display: flex; opacity: .8; }
        /* Telefoon: de zijbalk van HA is alleen via deze knop te openen (het paneel vult het scherm). */
        .menu-bar { display: none; align-items: center; margin: 0 0 10px; }
        :host([narrow]) .menu-bar { display: flex; }
        .menu-btn { display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; padding: 0; border-radius: 8px; border: 1px solid var(--divider-color, #888); background: var(--card-background-color, transparent); color: var(--primary-text-color); cursor: pointer; }
      </style>
      ${this._menuBar()}
      ${this._houseBar()}
      ${this._backendVersion && this._backendVersion !== VCC_VERSION
        ? `<div class="restart-needed">${noticeBox(t("Paneel en Home Assistant lopen niet gelijk"), [T`Dit paneel is VCC ${esc(VCC_VERSION)}, Home Assistant draait VCC ${esc(this._backendVersion)}.`], t("Oplossen: laad de pagina vers. Blijft dit staan, herstart dan Home Assistant."))}<button type="button" class="btn-pill" data-panel-reload>${t("Pagina vers laden")}</button></div>`
        : ""}
      ${this._error
        ? `<p class="error">${T`Ophalen is mislukt: ${esc(this._error)}`}</p>`
        : `<div class="layout">
             <div class="list">${roomList || `<p class="sub">${this._rooms ? t("Geen ruimtes gevonden.") : t("Laden…")}</p>`}</div>
             <div class="detail">${detail}</div>
           </div>`}
      ${this._detail ? this._detailPopup() : ""}
      ${this._leaveAsk ? this._leaveHtml() : ""}
    `;
    this._morph(__html);
    // De vermogentest: één blijvend element, dat na elke tekening terug in het detailgebied komt
    // (zo gaat de stand van de test niet verloren als het paneel zichzelf opnieuw tekent).
    const powerHost = this.shadowRoot.querySelector("[data-power-test-host]");
    if (powerHost) {
      if (!this._powerTest) this._powerTest = document.createElement("vcc-power-test");
      this._powerTest.hass = this._hass;
      if (powerHost.firstChild !== this._powerTest) powerHost.replaceChildren(this._powerTest);
      powerHost.dataset.mounted = powerHost.getAttribute("data-power-test-host");
      this._renderPowerControl();
    }
    // Knop van de telefoon-menubalk: opent de zijbalk van HA (zelfde event als de menuknop van HA).
    const menuBtn = this.shadowRoot.querySelector("[data-menu]");
    if (menuBtn) menuBtn.onclick = () => this.dispatchEvent(new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true }));
    if (focusSel) {
      const again = this.shadowRoot.querySelector(focusSel);
      if (again && again !== this.shadowRoot.activeElement) again.focus({ preventScroll: true });
    }
    this._wirePickers();
    this._markDirty();
    this._wireCharts();
    this._measureCharts();
  }
  // Menubalk voor smalle schermen (telefoon): alleen zichtbaar als HA het paneel smal meldt (CSS :host([narrow])).
  _menuBar() {
    return `<div class="menu-bar"><button type="button" class="menu-btn" data-menu aria-label="${esc(t("Menu"))}" title="${esc(t("Menu"))}">
      <svg viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z"/></svg></button></div>`;
  }
  // V36c: de kiezer van HA krijgt na het tekenen zijn gegevens: de zoekbare lijst (alleen wat bij
  // het veld past, tenzij "toon alle sensoren") en de huidige keuze.
  _wirePickers() {
    const entities = this._hass?.entities;
    for (const el of this.shadowRoot.querySelectorAll("ha-entity-picker[data-house-outdoor]")) {
      const field = el.dataset.houseOutdoor;
      el.hass = this._hass;
      el.value = el.dataset.current || "";
      const rule = SENSOR_FIELDS[field];
      if (rule) el.includeDomains = [rule.domain];
      el.entityFilter = this._showAllSensors.has(field) ? undefined : (st) => fitsField(field, st, entities);
    }
  }
  _cw(id) {
    return this._chartWidths[id] || 320;
  }
  // Meet elk grafiekkader; is een breedte duidelijk anders dan waarmee getekend is, dan één
  // keer opnieuw tekenen op de echte breedte.
  _measureCharts() {
    if (!this.shadowRoot) return;
    let changed = false;
    this.shadowRoot.querySelectorAll("[data-chart-box]").forEach((el) => {
      const w = Math.round(el.clientWidth);
      const key = el.dataset.chartBox;
      if (w > 120 && Math.abs((this._chartWidths[key] || 320) - w) > 12) { this._chartWidths[key] = w; changed = true; }
    });
    // Synchroon opnieuw tekenen: de browser schildert pas als deze stap klaar is, dus er is maar één
    // zichtbare tekening (met de echte breedte). De vlag voorkomt een herhaling.
    if (changed && !this._chartRedraw) {
      this._chartRedraw = true;
      try { this._render(); } finally { this._chartRedraw = false; }
    }
  }
  // Interactieve zoom/pan-grafiek (Regelpad-overzicht): na elke render de nav-stroken en de
  // grafieken zelf van pointer-events voorzien, zelfde aanpak als vcc-panel.js's eigen
  // _wireNav()/_wireChart() (die ook na render, niet via de centrale click-listener hierboven,
  // werken omdat drag/move gebeurtenissen buiten een enkel klikmoment lopen).
  _wireCharts() {
    this.shadowRoot.querySelectorAll(".nav[data-chart]").forEach((el) => this._wireNavEl(el));
    this.shadowRoot.querySelectorAll(".tchart[data-chart]").forEach((el) => this._wireChartEl(el));
  }
  // Huis-pagina (2026-12-16, derde ronde): geen aparte tab meer naast Ruimtes, maar de
  // rechterkant die verschijnt als je het "Huis"-kaartje in het linkermenu kiest. Eigen
  // subnavigatie (SHC-achtige knoppenrij, hergebruikt .block-buttons/.block-btn) naar
  // "Overzicht" (CV-schema + Euroms, zie _houseOverviewBody) en "Instellingen" (wat
  // hiervoor _houseSettingsPage als enige inhoud was).
  // Zelfde totaalkader als de ruimtepagina (twaalfde ronde: "de hele Huis-tab mist dit,
  // niet alleen Instellingen"). De Overzicht/Instellingen-knoppenrij is een
  // weergave-keuze (segmentknoppen), geen paneel-schakelaar - die krijgt daarom wel een
  // eigen kader, zoals Bediening's Thermostaat Uit/Automatisch-segment er ook een heeft
  // via .card.blocks-frame (dezelfde klasse als de panelen-knoppenrij onder de ruimtekaart
  // gebruikt - zie _render()'s regel 1297). De panelen-schakelrij zelf (Bediening/Regelpad/
  // ...) blijft z'n eigen kader houden en dit onderscheid is bewust: een
  // weergave/stand-keuze krijgt een kader, een paneel-tab-strook ook (beide via
  // .blocks-frame) - alleen losse acties/export-chips blijven ongekaderd.
  _housePage() {
    // 2026-12-22, op verzoek van de eigenaar: Huis werkt nu net als een ruimte - eerst een
    // eigen basisoverzicht van het hele huis, onderaan een knoppenrij die panelen aan/uit
    // zet (vaste volgorde, meerdere tegelijk open mag, laatste keuze onthouden). Het
    // basisoverzicht herhaalt niets uit de huisstatus-header of het CV-schema. Was: een
    // keuze tussen Overzicht en Instellingen. Ketel/SAT, Tapwater en Grafieken komen er
    // in stap 4 van het bouwplan bij, zodra die data er is.
    // Alleen de knoppen voor wat dit huis heeft (houseHeatKinds); Instellingen blijft altijd.
    const kinds = houseHeatKinds(this._house, this._rooms);
    const BLOCKS = [
      { key: "netwerk", label: "Netwerk" },
      { key: "grafieken", label: "Grafieken" },
      { key: "energie", label: "Energie", show: kinds.cv || kinds.electric },
      { key: "cv", label: "CV", show: kinds.cv },
      { key: "tapwater", label: "Tapwater", show: kinds.hotWater },
      { key: "elektrisch", label: "Elektrische verwarming", show: kinds.electric },
      { key: "instellingen", label: "Instellingen" },
    ].filter((b) => b.show !== false);
    const buttons = BLOCKS.map((b) => `
      <button type="button" class="block-btn${this._openHouseBlocks.has(b.key) ? " active" : ""}" data-house-block="${b.key}">${esc(t(b.label))}</button>`).join("");
    const tapExtra = () => `${this._houseTrend("huis-tapwater")}${this._moreInfoChips([
      [t("Debiet"), this._house?.hot_water_flow_sensor], [t("Watermeter"), this._house?.water_meter_sensor],
      [t("Tapwater vandaag"), houseChartSources(this._house, this._rooms, this._hass?.entities, this._hass?.devices).today]])}`;
    const body = (key) => (key === "grafieken" ? this._houseChartsPanel()
      : key === "energie" ? this._houseEnergyPanel()
      : key === "cv" ? this._houseCvPanel()
      : key === "elektrisch" ? this._housePowerPanel()
      : key === "tapwater" ? `${this._houseTapPanel()}${tapExtra()}` : this._houseSettingsPage());
    const panels = BLOCKS.filter((b) => this._openHouseBlocks.has(b.key)).map((b) => b.key === "netwerk"
      // Het netwerk heeft al een eigen kaart met kop ("Huis-netwerk"), geen tweede kader.
      ? this._houseOverviewBody()
      : `<div class="card block-panel" data-house-panel="${b.key}"><h3>${esc(t(b.label))}</h3>${body(b.key)}</div>`).join("");
    return `
      <div class="card detail-frame">
        <div class="wiz-open-row">
          ${this._healthButton()}
          ${this._hass?.user?.is_admin ? `
          ${this._allEntryIds().length ? `<button type="button" class="btn-pill" data-wiz="edit">${btnIcon("edit")}${t("Apparaat wijzigen")}</button>` : ""}
          <button type="button" class="btn-pill primary" data-wiz="open">${btnIcon("add")}${t("Apparaat toevoegen")}</button>` : ""}</div>
        ${this._houseBasis()}
        <div class="card blocks-frame"><div class="block-buttons">${buttons}</div>${panels}</div>
      </div>`;
  }
  // Wat een Huis-tab nodig heeft zodra hij open gaat (knop, onthouden keuze of een klik op
  // een kaart): instellingen voor Instellingen/Elektrische verwarming, de geschiedenis voor
  // Grafieken en de trends in CV en Tapwater.
  _houseBlockOpened(key) {
    if (key === "instellingen" || key === "elektrisch") this._ensureAllSettings();
    if (key === "energie") this._ensureGasToday();
    if (key === "grafieken" || key === "cv" || key === "tapwater") this._ensureHouseHistory();
  }
  // Klikgedrag (bouwplan stap 5, 2026-12-22): een kaart in het schema of een segment in de
  // huisbalk opent het bijbehorende paneel op Huis, en de pagina scrolt erheen. Vroeger
  // opende een klik op gas of tapwater meteen HA's eigen venster (nu een knop in het paneel),
  // en opende de ketelkaart per ongeluk de gasmeter.
  _openHouseTarget(target) {
    const MAP = {
      cv: { block: "cv", sel: '[data-house-panel="cv"]' },
      tapwater: { block: "tapwater", sel: '[data-house-panel="tapwater"]' },
      elektrisch: { block: "elektrisch", sel: '[data-house-panel="elektrisch"]' },
      gas: { block: "grafieken", sel: '.tchart[data-chart="huis-energie"]' },
      buiten: { block: "grafieken", sel: '.tchart[data-chart="huis-buiten"]' },
    };
    const m = MAP[target];
    if (!m) return;
    this._view = "house";
    this._openHouseBlocks.add(m.block);
    this._houseBlockOpened(m.block);
    this._savePrefs();
    this._render();
    const scroll = (tries) => {
      const el = this.shadowRoot.querySelector(m.sel) || this.shadowRoot.querySelector(`[data-house-panel="${m.block}"]`);
      if (el) (el.closest(".sensor-device") || el).scrollIntoView({ behavior: "smooth", block: "start" });
      // De grafiek verschijnt pas als de geschiedenis binnen is: kort opnieuw proberen.
      else if (tries > 0) setTimeout(() => scroll(tries - 1), 300);
    };
    requestAnimationFrame(() => scroll(10));
  }
  // Detailvenster (bouwplan V22, optie 3, 2026-12-23): een klik op een kaart in het CV-schema
  // of een segment in de huisbalk opent eerst dit venster - de belangrijkste cijfers, knoppen
  // naar Home Assistants eigen venster voor de gekoppelde entiteiten (SAT, thermostaat,
  // meters), en "Meer" naar het paneel op Huis. Vroeger sprong een klik meteen naar dat
  // paneel, en de gaskaart meteen naar de grafiek.
  _detailContent(target) {
    const h = this._house || {};
    const snap = h.energy_snapshot || {};
    const states = this._hass?.states || {};
    const rooms = this._rooms || [];
    const unit = (id, d) => states[id]?.attributes?.unit_of_measurement || d;
    const num = (v, dec, u = "") => (v == null || v === "" || !Number.isFinite(Number(v)) ? "–" : esc(fmt(Number(v), dec, u)));
    const row = (label, value) => `<div class="detail-row"><span>${esc(label)}</span><b>${value}</b></div>`;
    const stateNum = (id) => (id && states[id] ? Number(states[id].state) : null);
    const roomRow = (r, value) => `<div class="detail-row dlg-room" data-room="${esc(r.key)}" role="button" tabindex="0"><span>${esc(r.name)}</span><b>${value}</b></div>`;
    const normal = rooms.filter((r) => (r.devices || []).length); // alleen een radiator zonder kraan: niets te regelen
    const temps = (r) => `${num(r.current_temperature, 1, "°")} → ${num(r.target_temperature, 1, "°")}`;
    const stage = rooms.flatMap((r) => (r.devices || []).map((d) => ({ ...d, roomName: r.name }))).filter((d) => d.backend_kind === "stage" || d.backend_kind === "electric_setpoint")
      .map((d) => d.backend_kind === "electric_setpoint" ? { ...d, actual_power: d.heating_on ? "on" : "off" } : d);
    const STAND = { off: "Uit", on: "Aan", low: "Laag", medium: "Midden", high: "Hoog" };
    if (target === "cv") {
      const boiler = boilerSummary(h, states, rooms);
      const climates = boiler.thermostats;
      return {
        title: t("CV-ketel + regelaar"), more: "cv",
        rows: [
          row(t("Regelaar"), boiler.present ? esc(boiler.name ?? t("CV-ketel")) : t("geen ketel/regelaar gevonden")),
          row(t("Status"), boiler.on == null ? "–" : boiler.on ? t("Aan") : t("Uit")),
          row(t("Vraag"), boiler.demand > 0 ? `${Math.round(boiler.demand)}%`
            : boiler.heating != null ? (boiler.heating ? t("ja") : t("nee")) : boiler.demand != null ? "0%" : "–"),
          row(t("Aanvoerdoel"), num(boiler.target, 0, "°")),
          row(t("Modulatie"), num(boiler.modulation, 0, "%")),
          row(t("Aanvoer"), num(snap.supply_temp, 1, "°")),
          row(t("Retour"), num(snap.return_temp, 1, "°")),
          row(t("Gas (verwarmen)"), num(snap.gas_split?.gas_for_heating, 2, " m³/h")),
        ].join(""),
        info: [["SAT", h.sat_climate], ...climates.map((id) => [t("Thermostaat"), id]),
          [boilerModulation(h.boiler?.modulation, this._hass?.states, h.sat_climate).isMax ? t("Max. modulatie (instelling)") : t("Modulatie"), h.boiler?.modulation], [t("Aanvoer"), h.supply_temp_sensor], [t("Retour"), h.return_temp_sensor]],
      };
    }
    if (target === "gas") {
      return {
        title: t("Gasaansluiting"), more: "gas", moreLabel: t("Naar de gasgrafiek"),
        rows: h.gas_sensor ? [
          row(t("Gas nu"), num(snap.gas_rate, 2, " m³/h")),
          row(t("Gas (verwarmen)"), num(snap.gas_split?.gas_for_heating, 2, " m³/h")),
          row(t("Gas (tapwater)"), num(snap.gas_split?.gas_for_hot_water, 2, " m³/h")),
          snap.gas_leak_warning ? noticeBox(t("Gasmeter en ketel lopen uiteen"), [T`Gasmeter en ketel lopen al een tijd uiteen (verschil ${num(snap.gas_leak_warning.diff, 2, " m³/h")}): mogelijk een lek, of een ander toestel op de gasmeter.`], t("Klopt dat laatste, zet dan \"Gasmeter voedt ook andere toestellen aan\" bij Huis.")) : "",
        ].join("") : `<p class="sub">${t("Nog geen gasmeter gekoppeld - kies die bij Huis > Instellingen.")}</p>`,
        info: [],
      };
    }
    if (target === "tapwater") {
      return {
        title: t("Tapwater"), more: "tapwater",
        rows: h.hot_water_flow_sensor ? [
          row(t("Debiet nu"), num(snap.hot_water_flow, 1, " l/min")),
          row(t("Gas (tapwater)"), num(snap.gas_split?.gas_for_hot_water, 2, " m³/h")),
        ].join("") : `<p class="sub">${t("Nog geen tapwaterdebiet gekoppeld - kies dat bij Huis > Instellingen.")}</p>`,
        info: [[t("Tapwaterdebiet"), h.hot_water_flow_sensor], [t("Watermeter"), h.water_meter_sensor]],
      };
    }
    if (target === "elektrisch" || target === "p1") {
      const max = Number(h.max_power_watts) || 0;
      const on = stage.filter((d) => d.actual_power && d.actual_power !== "off");
      return {
        title: target === "p1" ? t("Elektra-aansluiting") : t("Elektrische verwarming"), more: "elektrisch",
        rows: [
          row(t("Hele huis (P1)"), h.p1_power_sensor ? num(snap.p1_power, 0, " W") : t("geen P1-meter")),
          row(t("Huismaximum"), max > 0 ? `${esc(Math.round(max))} W` : t("geen grens")),
          ...(Number(h.reserve_watts) > 0 ? [row(t("Reserve"), `${esc(Math.round(h.reserve_watts))} W`)] : []),
          row(t("Kachels aan"), stage.length ? `${on.length}/${stage.length}` : "–"),
          ...stage.map((d) => row(`${d.name ?? "–"} · ${d.roomName ?? ""}`, esc(t(STAND[d.actual_power] ?? d.actual_power ?? "–")))),
        ].join(""),
        info: [[t("Vermogen (P1)"), h.p1_power_sensor]],
      };
    }
    if (target === "buiten") {
      const entity = h.outdoor_weather || h.outdoor_sensor || null;
      return {
        title: t("Buiten"), more: "buiten", moreLabel: t("Naar de buitengrafiek"),
        rows: [
          row(t("Buitentemperatuur"), this._outdoorShort()),
          ...[this._outdoorWind()].filter(Boolean).map((w) => row(t("Wind"), w.text)
            + (w.effective ? row(t("VCC rekent met"), w.effective) + `<p class="sub">${esc(this._windReason(w))}</p>` : "")),
          row(t("Bron"), entity ? esc(states[entity]?.attributes?.friendly_name || entity) : t("geen bron")),
        ].join(""),
        info: [[t("Bron"), entity]],
      };
    }
    if (target === "doel") {
      return {
        title: t("Kamers op doel"),
        rows: `<p class="sub">${t("Nu → doel per ruimte. Klik op een ruimte om hem te openen.")}</p>${normal.map((r) => {
          const ok = r.current_temperature != null && r.target_temperature != null && Math.abs(r.current_temperature - r.target_temperature) <= 0.3;
          return roomRow(r, `${temps(r)} ${ok ? "✓" : ""}`);
        }).join("")}`,
        info: [],
      };
    }
    if (target === "verwarmt") {
      const heating = normal.filter((r) => this._roomCvOn(r) || this._roomElecOn(r));
      return {
        title: t("Verwarmt nu"),
        rows: heating.length
          ? `<p class="sub">${t("Klik op een ruimte om hem te openen.")}</p>${heating.map((r) => roomRow(r, `${temps(r)} · ${fmt(r.demand_percent, 0, "%")}`)).join("")}`
          : `<p class="sub">${t("Er wordt nu nergens verwarmd.")}</p>`,
        info: [],
      };
    }
    return null;
  }
  _detailPopup() {
    const c = this._detailContent(this._detail);
    if (!c) return "";
    const info = c.info.filter(([, id]) => id);
    return `<div class="vcc-dialog-backdrop">
        <div class="card vcc-dialog" role="dialog" aria-modal="true" aria-label="${esc(c.title)}">
          <div class="dlg-head"><h3>${esc(c.title)}</h3>
            <button type="button" class="chip" data-detail-close aria-label="${esc(t("Sluiten"))}">✕</button></div>
          <div class="dlg-body">${c.rows}</div>
          ${info.length ? this._moreInfoChips(info) : ""}
          ${c.more ? `<div class="dlg-foot"><button type="button" class="btn-pill" data-detail-more="${esc(c.more)}">${esc(c.moreLabel || t("Meer"))}</button></div>` : ""}
        </div>
      </div>`;
  }
  _openDetail(target, from) {
    this._detail = target;
    // Na sluiten gaat de focus terug naar wat het venster opende (huisbalk of knop).
    this._detailReturn = from ? (from.classList?.contains("hb-seg") ? `.hb-seg[data-house-open="${CSS.escape(target)}"]` : this._focusSelector(from)) : null;
    this._focusAfter = ".vcc-dialog [data-detail-close]";
    this._render();
  }
  _closeDetail() {
    const target = this._detail;
    this._detail = null;
    if (target && this._detailReturn) this._focusAfter = this._detailReturn;
    this._detailReturn = null;
    this._render();
  }
  // Gas vandaag (bouwplan stap 2: "het verschil van de meterstand sinds middernacht"): de
  // eerste meterstand van vandaag, één keer per dag uit HA's geschiedenis; de stand nu komt
  // live uit hass.states. Alleen voor een cumulatieve meter - een debietsensor heeft geen stand.
  // Wat Ctrl+Shift+R voor dit paneel doet: de eigen bestanden langs de cache ophalen en herladen.
  async _reloadFresh() {
    const own = performance.getEntriesByType("resource").map((r) => r.name).filter((n) => n.includes("/virtual_climate_controller_panel"));
    await Promise.all([...new Set(own)].map((url) => fetch(url, { cache: "reload" }).catch(() => {})));
    location.reload();
  }

  async _ensureGasToday() {
    const id = this._house?.gas_sensor;
    const st = id ? this._hass?.states?.[id] : null;
    if (!st || !gasIsMeter(st.attributes)) { this._gasDayBase = null; return; }
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    const day = midnight.toDateString();
    if (this._gasDayBase && this._gasDayBase.id === id && this._gasDayBase.day === day) return;
    this._gasDayBase = { id, day, value: null };
    try {
      const data = await this._hass.callWS({
        type: "history/history_during_period", start_time: midnight.toISOString(),
        end_time: new Date().toISOString(), entity_ids: [id],
        minimal_response: true, no_attributes: true, significant_changes_only: false,
      });
      const first = numericPoints(data[id] || [])[0];
      this._gasDayBase = { id, day, value: first ? first.v : null };
    } catch (_err) {
      this._gasDayBase = { id, day, value: null };
    }
    this._render();
  }
  // Huis-grafieken (bouwplan stap 4, 2026-12-22): de geschiedenis van de laatste 24 uur van
  // alles wat bij Huis → Instellingen gekoppeld is, plus VCC's eigen vraag per ruimte en
  // "Tapwater vandaag". Eén history-call voor alle reeksen samen (zelfde call als de
  // ruimte-grafieken), welke reeksen dat zijn staat in vcc-house-charts.js.
  async _ensureHouseHistory(force = false) {
    if (this._houseHistory && !force) return;
    const src = houseChartSources(this._house, this._rooms, this._hass?.entities, this._hass?.devices);
    const ids = sourceIds(src);
    const t1 = Date.now();
    const t0 = t1 - 24 * 3600 * 1000;
    if (!ids.length) { this._houseHistory = { src, ids, data: {}, t0, t1 }; this._render(); return; }
    this._houseHistory = { loading: true };
    try {
      const data = await this._hass.callWS({
        type: "history/history_during_period", start_time: new Date(t0).toISOString(),
        end_time: new Date(t1).toISOString(), entity_ids: ids,
        minimal_response: false, no_attributes: false, significant_changes_only: false,
      });
      this._houseHistory = { src, ids, data, t0, t1 };
    } catch (err) {
      this._houseHistory = { error: err?.message || String(err) };
    }
    this._render();
  }
}

Object.assign(VccPanelDev.prototype, wizardMethods, settingsMethods, healthMethods, chartsMethods, networkMethods, roomsMethods, houseMethods);
if (!customElements.get("vcc-panel-dev")) customElements.define("vcc-panel-dev", VccPanelDev);
