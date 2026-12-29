// Stap 6 (opsplitsing van vcc-panel-dev.js): de methoden van het onderwerp 'settings'.
// Geen logica-wijziging: ze worden in vcc-panel-dev.js op VccPanelDev.prototype gezet.
import { DESC_NL, DEVICE_MODE_NAMES, DOMAIN, GENERAL_CV_KEYS, GENERAL_STAGE_KEYS, HEATER_KEYS, MANUAL_POWERS, MANUAL_POWER_LABEL, MODE_HELP, MODE_NAMES, MODE_WHO, NAME_NL, noticeBox, NOT_GENERAL_KEYS, ROOM_KEYS, STAGE_ONLY_KEYS, T, btnIcon, esc, fmt, interventionTable, num, t, powerLimitText, LOC } from "./common.js";
import { deviceInfluence, fewPeriods, interventionRelevant } from "../vcc-regelpad.js";
import { rankEntities } from "../vcc-sensors.js";
import { roomSensorChoices } from "../vcc-wizard.js";

export const settingsMethods = {

  // Stap F: huis-brede buitenbron, dezelfde admin-only schrijfweg als vcc-panel.js's
  // _houseOutdoorBlock (panel/set_house) - herlaadt alle entries, dus bewust niet live
  // bevestigd in de test (dat duurt te lang voor een screenshot-check); wel de websocket-
  // call zelf gecontroleerd via de netwerktab.
  async _setHouse(key, value) {
    try {
      this._house = await this._hass.callWS({ type: `${DOMAIN}/panel/set_house`, [key]: value || null });
      this._health = undefined; // de gezondheidscheck opnieuw laden bij de volgende weergave
      this._render();
    } catch (err) {
      this._error = err?.message || String(err);
      this._render();
    }
  },

  // Stap D: dezelfde schrijfweg als vcc-panel.js's _settingsTab (panel/set_value,
  // admin-only, met de grenzen uit number.SPECS - hier als SETTING_SPECS gekopieerd
  // voor de paar velden die deze stap nodig heeft, niet de volledige lijst).
  async _setValue(entryId, key, value) {
    try {
      await this._hass.callWS({ type: `${DOMAIN}/panel/set_value`, entry_id: entryId, key, value });
      this._health = undefined;
      delete this._deviceStates[entryId];
      await Promise.all([this._refetchRooms(), this._reloadSettings([entryId])]);
      await Promise.all([this._ensureDeviceStates(), this._ensureDeviceSettings()]);
      this._render();
    } catch (err) {
      this._error = err?.message || String(err);
      this._render();
    }
  },

  // Huis-pagina: alle entry_ids over alle ruimtes heen (niet alleen de geselecteerde
  // ruimte), voor de gedeelde "algemeen"-instellingen hieronder.
  _allEntryIds() {
    return [...new Set((this._rooms || []).flatMap((r) => (r.devices || []).map((d) => d.entry_id)).filter(Boolean))];
  },

  async _ensureAllSettings() {
    const missing = this._claim("settings", this._allEntryIds().filter((id) => !this._deviceSettings[id]));
    if (!missing.length) return;
    await Promise.all(missing.map(async (entryId) => {
      try {
        this._deviceSettings[entryId] = await this._hass.callWS({ type: `${DOMAIN}/panel/settings`, entry_id: entryId });
      } catch (err) {
        this._deviceSettings[entryId] = { error: err?.message || String(err) };
      }
    }));
    this._release("settings", missing);
    this._render();
  },

  // Na een wijziging: de nieuwe instellingen ophalen en over de oude heen zetten. Eerst weggooien
  // liet velden leeg, en blijvend voor een ruimte die niet openstaat (de lijst op de Huis-pagina).
  async _reloadSettings(entryIds) {
    await Promise.all(entryIds.map(async (entryId) => {
      try {
        this._deviceSettings[entryId] = await this._hass.callWS({ type: `${DOMAIN}/panel/settings`, entry_id: entryId });
      } catch (err) {
        this._deviceSettings[entryId] = { error: err?.message || String(err) };
      }
    }));
  },

  // House-prioriteit en ruimte-maximum: ruimte-instellingen (room_settings.py), dus één
  // schrijfactie naar de ruimte zelf, niet naar elk apparaat.
  async _setHousePriority(roomKey, value) {
    await this._setRoomSetting(roomKey, "house_priority", value);
  },

  async _setRoomMaxPower(roomKey, value) {
    await this._setRoomSetting(roomKey, "room_max_power_watts", value);
  },

  // Na een wijziging van een ruimte-instelling: de bewaarde gegevens van ELK apparaat van die
  // ruimte zijn verouderd, niet alleen die van het apparaat waar je het wijzigde.
  _forgetRoom(entryId) {
    const room = (this._rooms || []).find((r) => (r.devices || []).some((d) => d.entry_id === entryId));
    const ids = new Set([entryId, ...(room?.devices || []).map((d) => d.entry_id).filter(Boolean)]);
    ids.forEach((id) => { delete this._deviceStates[id]; delete this._deviceSettings[id]; });
  },

  // Een "algemene" instelling (niet HEATER_KEYS) geldt voor alle kachels tegelijk - zelfde
  // keuze als vcc-panel.js's _saveGeneral: schrijf hem naar elke entry_id, één voor één.
  // De entry_ids waar een algemene instelling voor geldt (zie GENERAL_STAGE_KEYS/_CV_KEYS).
  _generalEntryIds(key) {
    const kinds = new Map();
    for (const d of (this._rooms || []).flatMap((r) => r.devices || [])) if (d.entry_id) kinds.set(d.entry_id, d.backend_kind);
    return this._allEntryIds().filter((id) => (GENERAL_STAGE_KEYS.includes(key) ? kinds.get(id) === "stage"
      : GENERAL_CV_KEYS.includes(key) ? kinds.get(id) !== "stage" : true));
  },

  async _setGeneralValue(key, value) {
    const entryIds = this._generalEntryIds(key);
    try {
      await Promise.all(entryIds.map((id) => this._hass.callWS({ type: `${DOMAIN}/panel/set_value`, entry_id: id, key, value })));
      entryIds.forEach((id) => { delete this._deviceStates[id]; delete this._deviceSettings[id]; });
      await Promise.all([this._refetchRooms(), this._ensureAllSettings()]);
    } catch (err) {
      this._error = err?.message || String(err);
      this._render();
    }
  },

  // Instellingen: panel/settings geeft de volledige number.SPECS-lijst terug (met min/max/
  // eenheid/omschrijving), zelfde lazy-per-entry_id-aanpak als _ensureDeviceStates hierboven.
  async _ensureDeviceSettings() {
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const entryIds = [...new Set((room?.devices || []).map((d) => d.entry_id).filter(Boolean))];
    const missing = this._claim("settings", entryIds.filter((id) => !this._deviceSettings[id]));
    if (!missing.length) return;
    await Promise.all(missing.map(async (entryId) => {
      try {
        this._deviceSettings[entryId] = await this._hass.callWS({ type: `${DOMAIN}/panel/settings`, entry_id: entryId });
      } catch (err) {
        this._deviceSettings[entryId] = { error: err?.message || String(err) };
      }
    }));
    this._release("settings", missing);
    this._render();
  },

  // Bedieningsblok: de HA-zijde (hvac/handmatige stand) gaat via climate.set_hvac_mode/
  // set_fan_mode op het apparaat's eigen virtuele climate-entiteit, exact zoals vcc-panel.js's
  // eigen _climate() helper; werkwijze/doorleren gaan via de bestaande panel/set_operating_mode
  // en panel/set_keep_learning (admin-only), ook dezelfde route als het oude paneel.
  _deviceForEntry(entryId) {
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    return (room?.devices || []).find((d) => d.entry_id === entryId);
  },

  async _setHvac(entryId, mode) {
    const device = this._deviceForEntry(entryId);
    if (!device?.climate_entity_id) return;
    // Een CV-thermostaat of kraan kent alleen off en heat (climate.py); "Automatisch" betekent daar dat VCC kiest,
    // en dat stuurt VCC al. Alleen kachels (stage) hebben een echte auto-stand in Home Assistant.
    const hvacMode = mode === "auto" && device.backend_kind !== "stage" ? "heat" : mode;
    try {
      await this._hass.callService("climate", "set_hvac_mode", { entity_id: device.climate_entity_id, hvac_mode: hvacMode });
      delete this._deviceStates[entryId];
      await this._ensureDeviceStates();
    } catch (err) { this._error = err?.message || String(err); this._render(); }
  },

  async _setManualPower(entryId, power) {
    const device = this._deviceForEntry(entryId);
    if (!device?.climate_entity_id) return;
    try {
      if (device.backend_kind === "stage") await this._hass.callService("climate", "set_fan_mode", { entity_id: device.climate_entity_id, fan_mode: power });
      else await this._hass.callWS({ type: "virtual_climate_controller/panel/set_manual", entry_id: entryId, manual_power: power });
      delete this._deviceStates[entryId];
      await this._ensureDeviceStates();
    } catch (err) { this._error = err?.message || String(err); this._render(); }
  },

  // Wie dit apparaat regelt (VCC / Eco / 1-op-1). "VCC regelt" zet het apparaat terug op de
  // werkwijze van de ruimte (V26); elk apparaat van de ruimte opnieuw ophalen.
  async _setOperatingMode(entryId, mode) {
    if (mode === "vcc") {
      const room = (this._rooms || []).find((r) => (r.devices || []).some((d) => d.entry_id === entryId));
      mode = room?.settings?.strategy === "band" ? "band" : "learning";
    }
    try {
      await this._hass.callWS({ type: `${DOMAIN}/panel/set_operating_mode`, entry_id: entryId, operating_mode: mode });
      this._forgetRoom(entryId);
      await Promise.all([this._ensureDeviceStates(), this._ensureDeviceSettings()]);
    } catch (err) { this._error = err?.message || String(err); this._render(); }
  },

  // Data resetten (twaalfde ronde: "Resetten in Optimalisatie..." leidde nergens heen).
  // panel/reset_learning en panel/reset_calibration bestaan al als admin-only websocket-
  // commando's (panel_settings.py, letterlijke port van vcc-panel.js's eigen "Leerdata
  // wissen"/"Kalibratie wissen") - alleen nog nooit vanuit dit dev-paneel aangeroepen.
  // reset_learning wist self.learner.reset() - en room.py geeft elk apparaat in een
  // ruimte letterlijk hetzelfde Learner-object, dus dat IS al de ruimte-reset: één
  // entry_id in de ruimte aanroepen is genoeg, maar alle apparaatstates van die ruimte
  // moeten na afloop vernieuwd worden (ze tonen anders de oude periodes/kp/ki).
  // reset_calibration wist measurement.lead_learner, dat is wél per apparaat.
  async _resetLearning(room) {
    const entryIds = [...new Set((room.devices || []).map((d) => d.entry_id).filter(Boolean))];
    if (!entryIds.length) return;
    try {
      await this._hass.callWS({ type: `${DOMAIN}/panel/reset_learning`, entry_id: entryIds[0] });
      for (const id of entryIds) delete this._deviceStates[id];
      await this._ensureDeviceStates();
    } catch (err) { this._error = err?.message || String(err); }
    this._confirmResetLearning = null;
    this._render();
  },

  async _resetCalibration(entryId) {
    try {
      await this._hass.callWS({ type: `${DOMAIN}/panel/reset_calibration`, entry_id: entryId });
      delete this._deviceStates[entryId];
      await this._ensureDeviceStates();
    } catch (err) { this._error = err?.message || String(err); }
    this._confirmResetCalibration = null;
    this._render();
  },

  // Export/backup: zelfde bestanden en dezelfde websocket-commando's als vcc-panel.js's eigen
  // _export()/_exportBackup()/_importBackup() (panel/export_settings, panel/import_settings) -
  // de Regelpad-export laat de beslissingen-tijdlijn weg (die is bewust vervallen, zie
  // dashboard-pariteit.md), maar de huidige stand/beslissing en de instellingen-backup
  // (incl. geleerde waarden) blijven volledig, zoals de eigenaar heeft gevraagd.
  _downloadJson(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },

  // De export komt van de backend, die namen, gebruikers en ids eruit haalt: meteen te delen.
  async _exportRegelpad(entryId) {
    try {
      const res = await this._hass.callWS({ type: `${DOMAIN}/panel/export_capture`, entry_id: entryId });
      this._downloadJson(`vcc-meting-${new Date().toISOString().slice(0, 10)}.json`, res.capture);
    } catch (err) { this._error = err?.message || String(err); this._render(); }
  },

  async _exportBackup(entryId) {
    const device = this._deviceForEntry(entryId);
    try {
      const res = await this._hass.callWS({ type: `${DOMAIN}/panel/export_settings`, entry_id: entryId });
      this._downloadJson(`vcc-backup-${(device?.name || "apparaat").replace(/\W+/g, "_")}.json`, res.backup);
    } catch (err) { this._error = err?.message || String(err); this._render(); }
  },

  // Het hele systeem in één bestand (2026-12-22, op verzoek van de eigenaar): de huis-
  // instellingen plus de backup van elk apparaat, zie backup.py's export_system. Terugzetten
  // doet elk apparaat dat hier bestaat (zelfde kachel/kraan) en noemt de rest; die kan de
  // wizard straks uit hetzelfde bestand aanmaken.
  async _exportSystem() {
    try {
      const res = await this._hass.callWS({ type: `${DOMAIN}/panel/export_system` });
      this._downloadJson(`vcc-systeem-${new Date().toISOString().slice(0, 10)}.json`, res.backup);
    } catch (err) { this._error = err?.message || String(err); this._render(); }
  },

  async _importSystem(file) {
    try {
      const backup = JSON.parse(await file.text());
      this._systemImport = { busy: true };
      this._render();
      this._systemImport = await this._hass.callWS({ type: `${DOMAIN}/panel/import_system`, backup });
      this._deviceStates = {};
      this._deviceSettings = {};
      const [house] = await Promise.all([this._hass.callWS({ type: `${DOMAIN}/panel/house` }),
        this._refetchRooms(), this._ensureDeviceStates(), this._ensureDeviceSettings()]);
      this._house = house;
    } catch (err) { this._systemImport = null; this._error = err?.message || String(err); }
    this._render();
  },

  _systemBackupCard() {
    if (!this._hass?.user?.is_admin) return "";
    const r = this._systemImport;
    const result = !r ? ""
      : r.busy ? `<p class="sub">${t("Bezig met terugzetten…")}</p>`
      : `<p class="sub">${T`Teruggezet: ${esc(r.restored.length ? r.restored.join(", ") : t("niets"))}.`}</p>
         ${r.kept_room?.length ? `<p class="sub">${T`Instellingen en leerwaarden van de ruimte niet teruggezet bij: ${esc(r.kept_room.join(", "))}. Die hangen nu in een andere ruimte dan in het bestand.`}</p>` : ""}
         ${r.missing.length ? `<p class="sub">${T`Niet gevonden in deze installatie: ${esc(r.missing.map((m) => m.area_name ? `${m.name} (${m.area_name})` : m.name).join(", "))}.`}</p>` : ""}`;
    return `
      <div class="card">
        <h3>${t("Backup van het hele systeem")}</h3>
        <p class="sub">${t("Huis-instellingen en alle apparaten, met hun geleerde waarden, in één bestand.")}</p>
        <button type="button" class="btn-pill" data-export-system>${btnIcon("download")}${t("Alles downloaden")}</button>
        <button type="button" class="btn-pill" data-import-system>${btnIcon("upload")}${t("Alles terugzetten")}</button>
        <input type="file" accept="application/json" hidden data-system-file>
        ${result}
      </div>`;
  },

  // Een apparaatbackup draagt ook de ruimte-instellingen (room_settings.py). Deelt het apparaat
  // zijn ruimte met andere apparaten, dan vragen we of die van de ruimte mee overschreven worden.
  async _importBackup(entryId, file) {
    try {
      const backup = JSON.parse(await file.text());
      const room = (this._rooms || []).find((r) => (r.devices || []).some((d) => d.entry_id === entryId));
      const shared = new Set((room?.devices || []).map((d) => d.entry_id).filter(Boolean)).size > 1;
      const overwrite = !shared || window.confirm(T`Deze backup bevat ook de ruimte-instellingen (interventiefactor, werkwijze, Doorleren, prioriteit, ruimte-maximum, kamersensoren). Die gelden voor alle apparaten in ${room?.name || ""}. Ook die van de ruimte overschrijven? OK: ja. Annuleren: alleen dit apparaat.`);
      await this._hass.callWS({ type: `${DOMAIN}/panel/import_settings`, entry_id: entryId, backup, room: overwrite });
      this._forgetRoom(entryId);
      await Promise.all([this._refetchRooms(), this._ensureDeviceStates(), this._ensureDeviceSettings()]);
    } catch (err) { this._error = err?.message || String(err); this._render(); }
  },

  // Stap D: per apparaat (weer gegroepeerd op entry_id, dezelfde reden als bij Sensoren/
  // Regelpad - de twee kranen van één cv_zone delen één Controller, dus één instellingenset)
  // een gedeeld veld (room_priority, geldt voor elk type) en een type-eigen blok: vermogen
  // per stand voor stage, de boost-marge voor setpoint/cv_zone - alleen de velden die voor
  // dat type gelden, zoals de ontwerptabel "Apparaat-niveau per type" vastlegt. house_priority
  // hoort bij Stap F (huisniveau, CV-overzicht), niet hier. Waarden komen al uit panel/rooms
  // (room.devices, fase 4), dus geen extra panel/state nodig; schrijven gaat via
  // panel/set_value (admin-only, dezelfde weg als vcc-panel.js's _settingsTab).
  // Volledige instellingenlijst (afgesproken volgorde na de pariteitsinventaris): niet langer
  // een handgekozen subset (de oude Stap D), maar elk veld dat de backend zelf teruggeeft via
  // panel/settings (number.SPECS, met min/max/eenheid/omschrijving) - dus automatisch compleet
  // en nooit meer uit de pas met wat number.py aanbiedt. NAME_NL/DESC_NL zijn een letterlijke
  // port van vcc-panel.js's SPEC_NAMES/SPEC_DESC_NL (plus de drie velden die daar zelf nog geen
  // Nederlandse tekst voor hebben: room_priority/house_priority/anticipation_max, met dezelfde
  // bewoording als Stap D al gebruikte).
  _settingsBlock(room) {
    const devices = room.devices || [];
    if (!devices.length) return `<p class="block-body sub">${t("Geen apparaten in deze ruimte.")}</p>`;
    const admin = this._hass?.user?.is_admin;
    const byEntry = new Map();
    for (const d of devices) {
      if (!d.entry_id) continue;
      if (!byEntry.has(d.entry_id)) byEntry.set(d.entry_id, { names: [], kind: d.backend_kind });
      byEntry.get(d.entry_id).names.push(d.name);
    }
    return `<div class="block-body">
        ${admin ? "" : `<p class="sub">${t("Alleen een beheerder kan dit wijzigen.")}</p>`}
        ${this._roomSettingsCard(room, admin)}
        <div class="device-cols">${[...byEntry.entries()].map(([entryId, e]) => this._settingsForDevice(entryId, e.names.join(", "), e.kind)).join("")}</div>
      </div>`;
  },

  // Ruimte-maximum vermogen (groep/zekering): hoort bij de ruimte, niet bij één kachel
  // (de eigenaar, 2026-12-21: "je het een onderscheid tussen vermogen eurom kachel en
  // ruimte... de ruimte setting bij ruimte hoort"). Eén bewerkplek, geschreven naar elk
  // elektrisch apparaat (backend_kind "stage") in de ruimte tegelijk - zelfde patroon als
  // _setHousePriority hierboven, zodat Room.max_power_watts (dat nog altijd het eerste lid
  // leest) nooit een stil tweede, ongelijke waarde tegenkomt. Alleen zichtbaar met een
  // elektrische kachel in de ruimte: een thermostaatkraan/CV-zone heeft geen vermogen.
  // Ruimte-instellingen (bouwplan V23, 2026-12-23; V26): wat bij de ruimte hoort en niet bij
  // één apparaat - werkwijze, Doorleren, de ingrijpfactor, de House-prioriteit, het maximum
  // van de ruimte en de kamersensoren. Eén bewerkplek; de backend houdt elk apparaat in de ruimte gelijk
  // (room_settings.py), dus schrijven naar één apparaat is genoeg.
  _roomSettingsCard(room, admin) {
    const entryIds = [...new Set((room.devices || []).map((d) => d.entry_id).filter(Boolean))];
    const stageEntryIds = [...new Set((room.devices || []).filter((d) => d.backend_kind === "stage" && d.entry_id).map((d) => d.entry_id))];
    const specOf = (ids, key) => ids.map((id) => this._deviceSettings[id]?.specs?.find((x) => x.key === key)).find(Boolean);
    const input = (spec, attr) => admin
      ? `<input type="number" min="${spec.min}" max="${spec.max}" step="${spec.step}" value="${esc(spec.value ?? "")}" ${attr}>`
      : `<b>${esc(spec.value == null ? "–" : `${spec.value}${spec.unit}`)}</b>`;
    const fields = [];
    const rs = room.settings || {};
    const choice = (key, value, label, cls, pressed) => admin
      ? `<button type="button" class="chip${cls}" data-room-choice="${esc(room.key)}|${key}|${value}" aria-pressed="${pressed}">${esc(label)}</button>`
      : (pressed ? `<b>${esc(label)}</b>` : "");
    // V26: de werkwijze geldt voor de apparaten die op "VCC regelt" staan (Bediening).
    const strategy = rs.strategy === "band" ? "band" : "learning";
    fields.push(`<div class="card wfield"><div class="wlabel"><b>${t("Werkwijze")}</b></div>
        <p class="sub">${t("Hoe VCC de stand kiest, voor elk apparaat hier dat op \"VCC regelt\" staat (Bediening).")}</p>
        <div class="seg">${choice("strategy", "learning", t(MODE_NAMES.learning), "", strategy === "learning")}${choice("strategy", "band", t(MODE_NAMES.band), "", strategy === "band")}</div>
        <p class="sub">${esc(t(MODE_HELP[strategy]))}</p></div>`);
    const keep = rs.keep_learning !== false;
    fields.push(`<div class="card wfield"><div class="wlabel"><b>${t("Doorleren")}</b></div>
        <p class="sub">${t("Of de ruimte blijft leren. Uit bevriest wat ze geleerd heeft; VCC regelt gewoon door met wat er al is.")}</p>
        <div class="seg">${choice("keep_learning", "1", t("Aan"), " chip-good", keep)}${choice("keep_learning", "0", t("Uit, bevriezen"), " chip-off", !keep)}</div></div>`);
    const intervention = specOf(entryIds, "intervention");
    // V33 (eigenaar, 24-12): alleen tonen waar de factor echt iets doet (vcc-regelpad.js
    // interventionRelevant); bij een CV-kraan of thermostaat met een uitleg over de voorsprong,
    // bij een kachel met een uitleg over wanneer VCC de stand kiest.
    if (intervention && interventionRelevant(room)) {
      const hasCv = (room.devices || []).some((d) => d.backend_kind === "cv_zone" || d.backend_kind === "setpoint");
      const hasStage = (room.devices || []).some((d) => d.backend_kind === "stage");
      fields.push(`<div class="card wfield"><div class="wlabel"><b>${esc(t(NAME_NL.intervention))}</b></div>
          <p class="sub">${esc(t(DESC_NL.intervention ?? intervention.description ?? ""))} (${esc(intervention.min)}-${esc(intervention.max)} ${esc(intervention.unit)})</p>
          ${hasCv ? `<p class="sub">${t("Bij een CV-kraan of CV-thermostaat bepaalt de factor mee hoeveel voorsprong de ruimte krijgt. De maximale verhoging van het instelpunt stel je in bij Huis > Instellingen, onder Algemeen.")}</p>` : ""}
          ${hasStage ? `<p class="sub">${t("Bij een elektrische kachel werkt de factor alleen als VCC de stand kiest: lerende werkwijze, comfort en automatische stand.")}</p>` : ""}
          ${interventionTable(intervention.value)}
          ${input(intervention, `data-room-setting="${esc(room.key)}|intervention"`)}</div>`);
    }
    const prio = specOf(stageEntryIds, "house_priority");
    if (prio) {
      fields.push(`<div class="card wfield"><div class="wlabel"><b>${esc(t(NAME_NL.house_priority))}</b></div>
          <p class="sub">${t("Wijzigen bij Huis > Elektrische verwarming, waar de volgorde van alle ruimtes staat.")}</p>
          <b>${esc(prio.value ?? 0)}</b></div>`);
    }
    const max = specOf(stageEntryIds, "room_max_power_watts");
    if (max) {
      fields.push(`<div class="card wfield"><div class="wlabel"><b>${esc(t(NAME_NL.room_max_power_watts))}</b></div>
          <p class="sub">${esc(t(DESC_NL.room_max_power_watts))} (${esc(max.min)}-${esc(max.max)} ${esc(max.unit)})</p>
          ${Number(max.value) > 0 ? "" : noticeBox(t("Ruimte-maximum niet ingesteld"), [t("VCC bewaakt de groep van deze ruimte nu niet.")], t("Waar: hieronder, bij Ruimte-maximum vermogen (W)."))}
          ${input(max, `data-room-max-power="${esc(room.key)}"`)}</div>`);
    }
    const states = this._hass?.states || {};
    const sensors = entryIds.map((id) => this._deviceSettings[id]?.room_sensors || []).find((l) => l.length) || [];
    fields.push(`<div class="card wfield"><div class="wlabel"><b>${t("Kamersensoren")}</b></div>
        <p class="sub">${t("Eén lijst voor de hele ruimte. Toevoegen en verwijderen bij Sensoren.")}</p>
        <b>${sensors.length ? sensors.map((x) => esc(states[x.entity_id]?.attributes?.friendly_name || x.entity_id)).join(", ") : t("Geen: de meting van het apparaat telt.")}</b></div>`);
    // Radiatoren zonder kraan staan niet meer hier: die beheer je in de wizard (naamveld en Kraan koppelen).
    return `<div class="card settings-cat">
        <h4>${t("Ruimte-instellingen")}</h4>
        <p class="sub">${t("Gelden voor de hele ruimte: de ruimte bewaart ze één keer, voor elk apparaat hier.")}</p>
        <div class="wfields">${fields.join("")}</div>
      </div>`;
  },

  // Eén ruimte-instelling (room_settings.py) via panel/set_room_setting: de backend bewaart
  // hem één keer bij de ruimte. Elk apparaat van de ruimte bereikt dezelfde ruimte, ook een
  // apparaat zonder ruimte (dat is een ruimte op zich).
  async _setRoomSetting(roomKey, key, value) {
    const room = (this._rooms || []).find((r) => r.key === roomKey);
    const entryIds = [...new Set((room?.devices || []).map((d) => d.entry_id).filter(Boolean))];
    if (!entryIds.length) return;
    try {
      await this._hass.callWS({ type: `${DOMAIN}/panel/set_room_setting`, entry_id: entryIds[0], key, value });
      this._health = undefined;
      entryIds.forEach((id) => { delete this._deviceStates[id]; });
      await Promise.all([this._refetchRooms(), this._reloadSettings(entryIds)]);
      await Promise.all([this._ensureDeviceSettings(), this._ensureDeviceStates()]);
      this._render();
    } catch (err) {
      this._error = err?.message || String(err);
      this._render();
    }
  },

  _settingsForDevice(entryId, heading, kind = "stage") {
    const st = this._deviceSettings[entryId];
    if (!st) return `<div class="sensor-device"><h5>${esc(heading)}</h5><p class="sub">${t("Laden…")}</p></div>`;
    if (st.error) return `<div class="sensor-device"><h5>${esc(heading)}</h5><p class="sub">${T`Niet beschikbaar: ${esc(st.error)}`}</p></div>`;
    const admin = this._hass?.user?.is_admin;
    // Stroom: next to Power on High, show the Watt its own Low/Medium percentages
    // work out to - informational only, Low/Medium stay percentages (Vermogen above).
    const wattPerStage = (x) => {
      if (x.key !== "power_high_watts") return "";
      const high = Number(x.value);
      if (!high) return "";
      const lowSpec = (st.specs || []).find((y) => y.key === "power_low");
      const medSpec = (st.specs || []).find((y) => y.key === "power_medium");
      if (!lowSpec || !medSpec) return "";
      const low = Math.round((Number(lowSpec.value) / 100) * high);
      const med = Math.round((Number(medSpec.value) / 100) * high);
      return `<p class="sub">${T`Laag ${esc(low)} W · Midden ${esc(med)} W · Hoog ${esc(Math.round(high))} W`}</p>`;
    };
    const field = (x) => `<div class="card wfield"><div class="wlabel"><b>${esc(t(NAME_NL[x.key] ?? x.name))}</b></div>
        <p class="sub">${esc(t(DESC_NL[x.key] ?? x.description ?? ""))} (${esc(x.min)}-${esc(x.max)} ${esc(x.unit)})</p>
        ${wattPerStage(x)}
        ${x.key === "intervention" ? interventionTable(x.value) : ""}
        ${x.key === "power_high_watts" && !(Number(x.value) > 0) ? noticeBox(t("Vermogen op Hoog niet ingesteld"), [t("Deze kachel telt niet mee voor de ruimte- en huisgrens.")], t("Waar: hierboven, bij Vermogen op Hoog (W).")) : ""}
        ${admin
          ? `<input type="number" min="${x.min}" max="${x.max}" step="${x.step}" value="${esc(x.value ?? "")}" data-setting="${esc(entryId)}|${x.key}">`
          : `<b>${esc(x.value == null ? "–" : `${x.value}${x.unit}`)}</b>`}</div>`;
    // Op instructie van de eigenaar (2026-12-16): hier alleen tonen wat per apparaat
    // verschilt (HEATER_KEYS) en room_priority (geldt binnen deze ruimte tussen de
    // apparaten hier) - alles wat voor alle kachels tegelijk geldt staat alleen nog
    // op de Huis-tab (_houseSettingsPage), niet meer dubbel hier.
    // 2026-12-22, op verzoek van de eigenaar ("daar staan dingen tussen die er niet horen,
    // zoals 40% en 60%"): een CV-kraan of CV-thermostaat krijgt alleen wat zijn regeling ook
    // echt leest. Vermogen Low/Medium, vermogen op Hoog, de overmeting per stand, de
    // tijdsvertraging daarvan en het maximum op de kachelmeting horen alleen bij een
    // elektrische kachel met standen (controller.py: alleen in de stage-tak, en measuring.py
    // leert de overmeting per stand - een kraan heeft geen stand).
    // De ingrijpfactor hoort bij de ruimte (Ruimte-instellingen hierboven, bouwplan V23).
    const keys = (kind === "stage" ? HEATER_KEYS : HEATER_KEYS.filter((k) => !STAGE_ONLY_KEYS.includes(k))).filter((k) => !ROOM_KEYS.includes(k));
    // Ruimteprioriteit alleen als er in de ruimte meer dan één apparaat (regelaar) is: het is de
    // volgorde tussen apparaten in één ruimte (room.py's allocate), alleen staat hij zinloos
    // (de eigenaar, 2026-12-23).
    const room = (this._rooms || []).find((r) => r.key === this._selected);
    const specs = (st.specs || []).filter((x) => keys.includes(x.key) || (x.key === "room_priority" && this._roomHasSiblings(room)));
    // Per categorie gegroepeerd, elke categorie een eigen kader binnen de apparaatkaart - "kaders
    // in het kader" (2026-12-16, tiende ronde), i.p.v. één platte tabel met lege ruimte ernaast.
    const CATS = [
      { label: "Regeling", keys: ["intervention", "heater_limit", "room_priority"] },
      { label: "Vermogen", keys: ["power_low", "power_medium"] },
      { label: "Overmeting", keys: ["lead_low", "lead_medium", "lead_high", "lead_cap", "lead_fade_after"] },
      { label: "Timing", keys: ["lag_minutes"] },
      // Huis-energie stap 3 (zie docs/design/cv-ketelsturing-opentherm.md): eigen
      // kader, los van “Vermogen” (Low/Medium als percentage) - dit zijn Watt-grenzen,
      // 0 = niet ingesteld/geen grens, niet actief totdat de eigenaar een getal zet.
      { label: "Elektrische verwarming", keys: ["power_high_watts"] },
    ];
    const grouped = CATS.map((c) => ({ label: c.label, specs: specs.filter((x) => c.keys.includes(x.key)) }))
      .filter((c) => c.specs.length);
    const knownKeys = new Set(CATS.flatMap((c) => c.keys));
    const rest = specs.filter((x) => !knownKeys.has(x.key));
    if (rest.length) grouped.push({ label: "Overig", specs: rest });
    const catCards = grouped.map((c) => `<div class="card settings-cat">
        <h4>${esc(t(c.label))}</h4>
        <div class="wfields">${c.specs.map(field).join("")}</div>
      </div>`).join("");
    return `<div class="sensor-device">
        <h5>${esc(heading)}</h5>
        <p class="sub">${t("Instellingen die voor alle kachels gelden staan op de Huis-tab.")}</p>
        ${kind === "stage" ? "" : `<p class="sub">${t("Een CV-kraan of thermostaat heeft geen standen of eigen vermogen: alleen de instellingen die zijn regeling gebruikt staan hier.")}</p>`}
        ${catCards}
        <p class="sub">${t("Regelpad-export: de stand en de beslissingen van dit apparaat, zonder namen of ids, als bestand om te delen.")}</p>
        <button type="button" class="btn-pill" data-export-regelpad="${esc(entryId)}">${btnIcon("download")}${t("Regelpad exporteren")}</button>
        ${admin ? `
          <p class="sub">${t("Instellingen-backup: de instellingen en geleerde waarden van dit apparaat in één bestand.")}
            ${t("Herstellen vervangt de huidige instellingen en geleerde data door die uit het bestand.")}</p>
          <button type="button" class="btn-pill" data-export-backup="${esc(entryId)}">${btnIcon("download")}${t("Backup downloaden")}</button>
          <button type="button" class="btn-pill" data-import-backup="${esc(entryId)}">${btnIcon("upload")}${t("Backup herstellen")}</button>
          <input type="file" accept="application/json" hidden data-backup-file="${esc(entryId)}">`
          : `<p class="sub">${t("Instellingen en geleerde data herstellen uit een backup kan alleen een beheerder.")}</p>`}
      </div>`;
  },

  // Bedieningsblok (afgesproken volgorde na de pariteitsinventaris): thermostaat uit/automatisch,
  // werkwijze (wie kiest de stand), Doorleren aan/uit en de handmatige stand - per apparaat
  // (gegroepeerd op entry_id, zelfde patroon als Instellingen/Sensoren), met echte state uit
  // panel/state. Geen "Ruimte"-veld hier: dat zit al in HA's eigen Apparaten-pagina, en dit
  // dev-paneel groepeert toch al op ruimte.
  _controlBlock(room) {
    const devices = room.devices || [];
    if (!devices.length) return `<p class="block-body sub">${t("Geen apparaten in deze ruimte.")}</p>`;
    const byEntry = new Map();
    for (const d of devices) {
      if (!d.entry_id) continue;
      if (!byEntry.has(d.entry_id)) byEntry.set(d.entry_id, []);
      byEntry.get(d.entry_id).push(d.name);
    }
    const backendByEntry = new Map(devices.filter((d) => d.entry_id).map((d) => [d.entry_id, d.backend_kind]));
    return `<div class="block-body">
        <p class="sub">${t("Per apparaat: thermostaat aan of uit, wie de stand kiest (VCC of de kachel) en handmatig. Werkwijze en Doorleren gelden voor de hele ruimte (Instellingen > Ruimte-instellingen).")}</p>
        <div class="device-stack">${[...byEntry.entries()].map(([entryId, names]) => this._controlForDevice(entryId, names.join(", "), backendByEntry.get(entryId))).join("")}</div>
      </div>`;
  },

  // Volle breedte per apparaat, 2 kolommen intern (2026-12-16, elfde ronde: "elk apparaat
  // gebruikt 2 kolommen over de hele breedte, maakt het compacter" i.p.v. apparaten naast
  // elkaar) - links Thermostaat+Regeling, rechts Doorleren+Handmatige stand.
  // backendKind, 2026-12-21: de eigenaar merkte terecht op dat een thermostaatkraan (CV,
  // backend_kind "cv_zone") geen Laag/Midden/Hoog-vermogen heeft (dat bestaat alleen voor
  // backend_kind "stage", zie controller.py's output_percent/_power_capped_stage) - alleen
  // Uit/Automatisch blijven zinvol voor niet-stage apparaten (Uit werkt overal echt, zie
  // Controller._apply_off via self.fan == "off").
  _controlForDevice(entryId, heading, backendKind) {
    const state = this._deviceStates[entryId];
    if (!state) return `<div class="sensor-device"><h5>${esc(heading)}</h5><p class="sub">${t("Laden…")}</p></div>`;
    if (state.error) return `<div class="sensor-device"><h5>${esc(heading)}</h5><p class="sub">${T`Niet beschikbaar: ${esc(state.error)}`}</p></div>`;
    const admin = this._hass?.user?.is_admin;
    const dis = admin ? "" : "disabled";
    const facade = state.mode === "off" ? "off" : "auto";
    // V26: Lerend/Band is de werkwijze van de ruimte (Ruimte-instellingen); hier alleen wie
    // dit apparaat regelt - VCC (met die werkwijze), de kachel zelf (Eco) of 1-op-1.
    const modes = (state.operating_modes || Object.keys(MODE_NAMES));
    // Eco is de eigen Eco-stand van een kachel met standen; een kraan of CV-thermostaat heeft die niet.
    const deviceModes = ["vcc", "eco", "passthrough"].filter((m) => (m === "vcc" ? modes.includes("learning") || modes.includes("band")
      : m === "eco" ? backendKind === "stage" && modes.includes(m) : modes.includes(m)));
    const deviceMode = ["learning", "band"].includes(state.operating_mode) ? "vcc" : state.operating_mode;
    // Houdt de huis- of ruimtegrens deze kachel tegen (ook bij een handmatige stand), zeg dat dan hier.
    const limit = (this._rooms || []).flatMap((r) => r.devices || []).find((d) => d.entry_id === entryId)?.power_limit;
    // §12.13: een apparaat dat uit staat is een beperkte kaart (glas-look, oranje balk), zodat je het ziet.
    return `<div class="sensor-device${facade === "off" || limit ? " limited" : ""}">
        <h5>${esc(heading)}</h5>
        <div class="detail-cols">
          <div class="detail-col">
            <p class="sub">${t("Thermostaat")}</p>
            <div class="seg">
              <button type="button" class="chip chip-off" data-hvac="${esc(entryId)}|off" aria-pressed="${facade === "off"}" ${dis}>${t("Uit")}</button>
              <button type="button" class="chip" data-hvac="${esc(entryId)}|auto" aria-pressed="${facade === "auto"}" ${dis}>${t("Automatisch")}</button>
            </div>
            <p class="sub">${t("Regeling: wie kiest de stand?")}</p>
            <div class="seg">${deviceModes.map((m) => `<button type="button" class="chip" data-opmode="${esc(entryId)}|${esc(m)}"
              aria-pressed="${m === deviceMode}" ${dis}>${esc(t(DEVICE_MODE_NAMES[m]))}</button>`).join("")}</div>
            <p class="sub">${deviceMode === "vcc"
              ? T`VCC kiest de stand, met de werkwijze van de ruimte: ${esc(t(MODE_NAMES[state.operating_mode] ?? state.operating_mode))}. Die stel je in bij Instellingen > Ruimte-instellingen.`
              : backendKind !== "stage" && deviceMode === "passthrough" ? t("Het apparaat regelt zelf; VCC geeft alleen Uit/Aan en het doel 1-op-1 door.")
              : `${esc(t(MODE_WHO[state.operating_mode] ?? ""))} - ${esc(t(MODE_HELP[state.operating_mode] ?? ""))}`}</p>
          </div>
          <div class="detail-col">
            <p class="sub">${t("Handmatige stand")}</p>
            <div class="seg">${(backendKind === "stage" ? MANUAL_POWERS : ["auto", "off"]).map((p) => `<button type="button" class="chip${p === "off" ? " chip-off" : ""}" data-manual-power="${esc(entryId)}|${p}"
              aria-pressed="${(state.manual_power || "auto") === p}" ${backendKind !== "stage" && deviceMode === "passthrough" && p === "off" ? "disabled" : dis}>${esc(t(MANUAL_POWER_LABEL[p]))}</button>`).join("")}</div>
            ${limit ? `<p class="sub limit-note">${esc(powerLimitText(limit, MANUAL_POWER_LABEL))}</p>` : ""}
            <p class="sub">${backendKind !== "stage" && deviceMode === "passthrough" ? t("Bij 1-op-1 doorgeven beslist het apparaat zelf; de handmatige stand Uit kan dan niet.") : backendKind !== "stage" ? t("Automatisch laat VCC regelen. Uit is tijdelijk en loopt na de ingestelde tijd af.") : t("Automatisch laat VCC kiezen. Een vaste stand loopt na de ingestelde tijd af.")}</p>
          </div>
        </div>
      </div>`;
  },

  // Stap E (bewust beperkt, zelfde soort afweging als Stap B): de geleerde cijfers
  // (warmteverlies per buitentemperatuur, kp/ki) en hun uitleg uit vcc-panel.js's
  // _learningTab, met echte learner-data uit panel/state. De bijbehorende SVG-grafiek
  // (_lossChart) en de "wat zou ingrijpfactor X doen"-tabel laat ik nu weg: de tabel
  // hieronder draagt dezelfde cijfers al tekstueel, en de grafiek is een eigen,
  // kleinere vervolgstap zodra deze indeling is goedgekeurd - net als bij Stap B meld
  // ik deze keuze apart in plaats van hem onopgemerkt te laten.
  _learningBlock(room) {
    const devices = room.devices || [];
    if (!devices.length) return `<p class="block-body sub">${t("Geen apparaten in deze ruimte.")}</p>`;
    const byEntry = new Map();
    for (const d of devices) {
      if (!d.entry_id) continue;
      if (!byEntry.has(d.entry_id)) byEntry.set(d.entry_id, []);
      byEntry.get(d.entry_id).push(d.name);
    }
    const REASONS = { learned: t("geleerd"), collecting: t("verzamelt een rustige periode"), starting: t("start"),
      "other heat source": t("andere warmtebron"), "room not steady": t("kamer niet stabiel"), "too warm outside": t("te warm buiten"),
      "thermostat off": t("thermostaat uit"), "manual stage": t("handmatige stand"), "heater unavailable": t("kachel onbereikbaar"),
      "learning paused": t("doorleren staat uit"), "VCC does not choose the stage": t("VCC kiest de stand niet"),
      "hand control on the heater": t("handbediening op de kachel"), "room above target": t("kamer ruim boven het doel"),
      "other device in room heating": t("een ander apparaat in de ruimte verwarmt") };
    // Eén gedeelde Learner per ruimte (2026-12-16, tiende ronde correctie): room.py geeft
    // elk apparaat in dezelfde ruimte letterlijk hetzelfde Learner-object (zie Room.learner),
    // dus state.learner (periodes/verliesgetal/kp/ki) was tot nu toe per apparaat verdubbeld
    // in de UI terwijl het inhoudelijk altijd hetzelfde cijfer is. Nu één ruimteblok bovenaan
    // met die gedeelde cijfers (uit het eerste apparaat met geldige state - ze zijn identiek),
    // en per apparaat alleen wat wél kan verschillen: of doorleren voor dát ene apparaat aan
    // staat (state.learning_active/keep_learning is een eigenschap van de controller, niet
    // van de gedeelde Learner).
    const entries = [...byEntry.entries()];
    const roomState = entries.map(([id]) => this._deviceStates[id]).find((s) => s && !s.error && s.learner);
    const roomBlock = roomState ? this._learningRoomBlock(room, roomState, REASONS) : "";
    const admin = this._hass?.user?.is_admin;
    const perDevice = entries.map(([entryId, names]) => {
      const state = this._deviceStates[entryId];
      const heading = names.join(", ");
      if (!state) return `<div class="detail-row"><span>${esc(heading)}</span><b>${t("Laden…")}</b></div>`;
      if (state.error) return `<div class="detail-row"><span>${esc(heading)}</span><b>${T`Niet beschikbaar: ${esc(state.error)}`}</b></div>`;
      const calConfirming = this._confirmResetCalibration === entryId;
      // Standen en een eigen (te warm metende) sensor heeft alleen een kachel met standen.
      const isStage = devices.some((d) => d.entry_id === entryId && d.backend_kind === "stage");
      const inf = deviceInfluence(state.decision, state);
      const stageLabel = MANUAL_POWER_LABEL[inf.stage] ? t(MANUAL_POWER_LABEL[inf.stage]) : null; // een onbekende stand laten we weg
      const influence = inf.requested === null ? t("nog geen beslissing")
        : inf.reduced && stageLabel ? T`Vraagt ${fmt(inf.requested, 0, "%")} · krijgt na voorrang ${fmt(inf.allocated, 0, "%")} · stand ${stageLabel}`
        : inf.reduced ? T`Vraagt ${fmt(inf.requested, 0, "%")} · krijgt na voorrang ${fmt(inf.allocated, 0, "%")}`
        : stageLabel ? T`Vraagt ${fmt(inf.requested, 0, "%")} · stand ${stageLabel}`
        : T`Vraagt ${fmt(inf.requested, 0, "%")}`;
      return `<div class="detail-row"><span>${esc(heading)}</span><b>${state.learning_active ? (isStage ? t("stuurt mee bij het kiezen van de stand") : t("stuurt mee")) : t("kijkt nog alleen mee")}</b></div>
        <div class="detail-row"><span>${t("Invloed op de ruimte")}</span><b>${esc(influence)}</b></div>
        ${isStage ? this._calibrationRows(entryId, state) : ""}
        ${admin && isStage ? `<div class="detail-row"><span>${t("Kalibratie (te warm gemeten door de kachel)")}</span>
          <button type="button" class="chip chip-action danger" data-reset-calibration="${esc(entryId)}">${calConfirming ? t("Zeker weten? Klik nogmaals") : t("Kalibratie wissen")}</button></div>` : ""}`;
    }).join("");
    return `<div class="block-body">
        <p class="sub">${t("VCC leert per ruimte hoeveel vermogen nodig is bij elke buitentemperatuur, uit rustige halve uren. Bijstuurkracht werkt meteen, Trage correctie langzaam.")}</p>
        ${roomBlock}
        ${entries.length > 1 || admin || devices.some((d) => d.backend_kind === "stage") ? `<div class="card settings-cat"><h4>${t("Per apparaat")}</h4>${perDevice}</div>` : ""}
      </div>`;
  },

  // Te warm gemeten per stand, met de weg zonder vaste kamersensor (stond in het oude
  // paneel; was hier op de wisknop na verdwenen).
  _calibrationRows(entryId, state) {
    const learned = state.measurement?.lead_learned || {};
    const values = state.values || {};
    const sensor = state.measurement?.room_source === "sensor_group";
    const rows = ["low", "medium", "high"].map((stage) => {
      const x = learned[stage] || {};
      const count = x.samples ?? 0;
      const used = num(x.used ?? x.setting ?? values[`lead_${stage}`]);
      const max = num(x.maximum);
      const counts = max !== null && used !== null ? Math.min(used, max) : used;
      const done = x.calibrated ?? count >= 3;
      const when = x.at ? new Date(x.at).toLocaleDateString(LOC, { day: "numeric", month: "long" }) : null;
      const names = (x.sensors || []).map((e) => this._hass?.states?.[e]?.attributes?.friendly_name || e).join(", ");
      const note = done
        ? (when ? T`gekalibreerd op ${when}, ${count} metingen` : T`gekalibreerd, ${count} metingen`) + (names ? ` · ${T`met ${names}`}` : "")
        : sensor && count ? T`${count} van 3 metingen, nog startwaarde` : t("startwaarde");
      return `<div class="detail-row"><span>${T`Te warm op ${t(MANUAL_POWER_LABEL[stage])}`}</span><b>+${fmt(counts, 1, " °C")} · ${esc(note)}</b></div>`;
    }).join("");
    const fold = `cal|${entryId}`;
    return `${rows}<details class="cal-help" data-fold="${esc(fold)}" ${this._calOpen.has(fold) ? "open" : ""}><summary>${sensor ? t("Wat is een meting?") : t("Kalibreren zonder vaste kamersensor")}</summary>
      ${sensor ? "" : `<p class="sub">${t("Koppel tijdelijk een losse sensor (Sensoren, Kamersensoren), laat elke stand ongeveer een uur draaien en haal hem weer weg. Een gekalibreerde stand telt daarna volledig mee, niet alleen het maximum, en blijft bewaard. Beter nog is een vaste tweede sensor.")}</p>`}
      <p class="sub">${t("Als de kachel lang genoeg in dezelfde stand staat, ongeveer drie keer de naijltijd, is de meter in de kachel op temperatuur. Het verschil met de kamersensor op dat moment is één meting. Vanaf 3 metingen vertrouwt VCC het gemiddelde.")}</p></details>`;
  },

  _learningRoomBlock(room, state, REASONS) {
    const L = state.learner;
    if (!L) return `<p class="sub">${t("De lerende regelaar zit nog niet in deze versie.")}</p>`;
    const v = state.values || {};
    const sums = L.sums || {};
    const bands = Object.keys(sums).sort((a, b) => (a === "none" ? 1 : b === "none" ? -1 : Number(a) - Number(b)));
    const bandRows = bands.map((k) => {
      const [w, wq] = sums[k];
      const q = w > 0 ? wq / w : null;
      const label = k === "none" ? t("zonder buitentemperatuur") : T`${k} tot ${Number(k) + 2}°C buiten`;
      const value = k === "none" ? fmt(q, 0, "%") : `${fmt(q, 2)} %/°C`;
      return `<tr><td>${esc(label)}</td><td>${value}</td><td>${T`${fmt(w, 1)} periodes`}${fewPeriods(w) ? ` · <span class="sub">${t("weinig periodes")}</span>` : ""}</td></tr>`;
    }).join("");
    const admin = this._hass?.user?.is_admin;
    const confirming = this._confirmResetLearning === room.key;
    // Echte reset (twaalfde ronde, was een dode verwijzing): panel/reset_learning wist
    // het gedeelde Learner-object van de hele ruimte in één keer (room.py: alle apparaten
    // in een ruimte delen hetzelfde Learner-object) - geen browser-dialoog, bevestiging
    // hier in het paneel zelf, met wat precies verdwijnt en dat het niet terug te draaien
    // is. De kalibratie (per apparaat) blijft hierbuiten, zie _resetCalibration hieronder.
    const resetBlock = admin ? `<div class="reset-row">
        <p class="sub">${t("Wist alles wat deze ruimte geleerd heeft, niet de kalibratie per apparaat. Niet terug te draaien: download eerst een backup.")}</p>
        <button type="button" class="chip chip-action danger" data-reset-learning="${esc(room.key)}">${confirming ? t("Zeker weten? Klik nogmaals om te wissen") : t("Geleerde waarden wissen")}</button>
      </div>` : "";
    return `<div class="room-chart">
        <div class="card">
          <h4>${t("Geleerd per buitentemperatuur")}</h4>
          <p class="sub">${L.samples === 1 ? t("1 bruikbare periode geleerd") : T`${L.samples ?? 0} bruikbare periodes geleerd`} · ${esc(REASONS[L.last_reason] ?? L.last_reason ?? "–")}</p>
          <p class="sub">${t("kp (ingrijpfactor per °C tekort)")}: ${fmt(v.kp, 1, "%/°C")} · ${t("ki (trage correctie)")}: ${fmt(v.ki, 1, "%/°C/h")}</p>
          ${bandRows ? `<table class="sensor-table"><tr><th>${t("Buitentemperatuur")}</th><th>${t("Verliesgetal")}</th><th>${t("Periodes")}</th></tr>${bandRows}</table>`
            : `<p class="sub">${t("Nog niets geleerd; VCC gebruikt het startgetal.")}</p>`}
          ${this._skippedTable(L, REASONS)}
        </div>
        <div class="card">
          <h4>${t("Vermogen nodig per buitentemperatuur")}</h4>
          <div data-chart-box="loss-${esc(room.key)}">${this._lossChart(state, this._cw(`loss-${room.key}`))}</div>
        </div>
        ${resetBlock}
      </div>`;
  },

  // Overgeslagen periodes: poort van vcc-panel.js's eigen tabel - waarom een periode niet
  // meetelde voor het leren, aflopend op aantal. Alleen getoond als er iets te tonen is.
  _skippedTable(L, REASONS) {
    const rows = Object.entries(L.skipped || {}).sort((a, b) => b[1] - a[1])
      .map(([r, n]) => `<tr><td>${esc(REASONS[r] ?? r)}</td><td>${n}×</td></tr>`).join("");
    if (!rows) return "";
    return `<table class="sensor-table"><tr><th colspan="2">${t("Overgeslagen periodes")}</th></tr>${rows}</table>`;
  },

  // Stap C: per apparaat (gegroepeerd op entry_id, zodat de twee kranen van één cv_zone
  // samen één keer getoond worden) de sensorstatus, een eventuele kamersensor-override en
  // bestaande warnings - van panel/state, hetzelfde dat vcc-panel.js's this._state al gebruikt
  // (_sensorsTab daar). Alleen-lezen: bewerken van sensoren zit in Stap D (Instellingen).
  _sensorsBlock(room) {
    const devices = room.devices || [];
    if (!devices.length) return `<p class="block-body sub">${t("Geen apparaten in deze ruimte.")}</p>`;
    const byEntry = new Map();
    for (const d of devices) {
      if (!d.entry_id) continue;
      if (!byEntry.has(d.entry_id)) byEntry.set(d.entry_id, []);
      byEntry.get(d.entry_id).push(d.name);
    }
    const admin = this._hass?.user?.is_admin;
    return `<div class="block-body sensors-block">
        <p class="sub">${t("Welke sensoren VCC per apparaat gebruikt, met waarschuwingen. Zonder kamersensor schat VCC de kamer uit het apparaat.")}</p>
        <div class="device-stack">${[...byEntry.entries()].map(([entryId, names]) => this._sensorsForDevice(entryId, names.join(", "))).join("")}</div>
        ${admin ? `<div class="card settings-cat">
          <p class="sub">${t("Na Opslaan staan wijzigingen in de integratie-instellingen (dezelfde als via Configureren) en blijven ze bewaard na een herstart. De kachel herlaadt dan kort.")}</p>
          <button type="button" class="btn-pill" data-open-integration>${btnIcon("external")}${t("Integratie-instellingen openen")}</button>
        </div>` : ""}
      </div>`;
  },

  _sensorsForDevice(entryId, heading) {
    const state = this._deviceStates[entryId];
    if (!state) return `<div class="sensor-device"><h5>${esc(heading)}</h5><p class="sub">${t("Laden…")}</p></div>`;
    if (state.error) return `<div class="sensor-device"><h5>${esc(heading)}</h5><p class="sub">${T`Niet beschikbaar: ${esc(state.error)}`}</p></div>`;
    return `<div class="sensor-device"><h5>${esc(heading)}</h5>${this._sensorRows(state)}${this._hass?.user?.is_admin ? this._sensorEditor(entryId) : ""}</div>`;
  },

  // Stap 6c: kamersensoren toevoegen en verwijderen in het paneel, met dezelfde regels als de
  // wizard (roomSensorChoices: alleen temperatuursensoren uit deze ruimte of zonder ruimte,
  // geen buiten-/aanvoer-/retourtemperatuur, niet een die al bij een ander apparaat hoort).
  // Opslaan gaat via panel/set_room_setting (de lijst is van de ruimte, room_settings.py), dat
  // dubbele en gedeelde sensoren ook zelf weigert; meten gaat meteen verder met de nieuwe lijst.
  _sensorEditor(entryId) {
    const set = this._deviceSettings[entryId];
    const missing = this._allEntryIds().some((id) => !this._deviceSettings[id]);
    if (missing && !this._loadingAllSettings) {
      this._loadingAllSettings = true;
      this._ensureAllSettings().finally(() => { this._loadingAllSettings = false; });
    }
    if (!set || set.error) return "";
    const room = (this._rooms || []).find((r) => (r.devices || []).some((d) => d.entry_id === entryId));
    const states = this._hass?.states || {};
    // Een nog niet opgeslagen keuze (de wachtrij, zoals bij de rest van het paneel) toont al de nieuwe lijst.
    const staged = this._pending?.get(`data-room-sensors=${entryId}`);
    const mine = (staged ? staged.list : (set.room_sensors || [])).map((s) => s.entity_id);
    const sameRoom = new Set((room?.devices || []).map((d) => d.entry_id));
    const used = this._allEntryIds().filter((id) => id !== entryId && !sameRoom.has(id)).flatMap((id) => (this._deviceSettings[id]?.room_sensors || []).map((x) => x.entity_id));
    const { inRoom, others } = roomSensorChoices(room?.key ?? null, states, this._hass?.entities, this._hass?.devices, [...used, ...mine]);
    const name = (id) => esc(states[id]?.attributes?.friendly_name || id);
    const dis = this._sensorBusy ? "disabled" : "";
    const options = (ids) => ids.map((id) => `<option value="${esc(id)}">${name(id)}</option>`).join("");
    return `<div class="sensor-edit" data-room-sensors="${esc(entryId)}">
        ${mine.length ? `<div class="chip-row">${mine.map((id) => `<span class="chip sensor-chip">${name(id)}<button type="button" class="chip-x" ${dis}
            data-sensor-remove="${esc(entryId)}" data-sensor-id="${esc(id)}" aria-label="${esc(T`${states[id]?.attributes?.friendly_name || id} verwijderen`)}" title="${esc(t("Verwijderen"))}">×</button></span>`).join("")}</div>` : ""}
        ${inRoom.length || others.length ? `<div class="sensor-add">
          <select data-sensor-pick="${esc(entryId)}" aria-label="${esc(t("Kamersensor kiezen"))}" ${dis}>
            <option value="">${t("Kies een sensor…")}</option>
            ${inRoom.length ? `<optgroup label="${esc(t("In deze ruimte"))}">${options(inRoom)}</optgroup>` : ""}
            ${others.length ? `<optgroup label="${esc(t("Zonder ruimte"))}">${options(others)}</optgroup>` : ""}
          </select>
          <button type="button" class="btn-pill" data-sensor-add="${esc(entryId)}" ${dis}>${btnIcon("add")}${t("Sensor toevoegen")}</button></div>`
          : `<p class="sub">${t("Geen andere temperatuursensor in deze ruimte of zonder ruimte gevonden.")}</p>`}
        <p class="sub">${this._sensorBusy === entryId ? t("Opslaan…")
          : t("Alleen temperatuursensoren uit deze ruimte of zonder ruimte. De lijst geldt voor de hele ruimte.")}</p>
      </div>`;
  },

  // Een sensorwijziging eerst in de wachtrij (Opslaan/Negeren, zoals de rest van het paneel). De
  // lijst van de wachtrij bouwt verder op wat er al in staat, tot er opgeslagen of genegeerd wordt.
  _stageRoomSensors(entryId, change) {
    const sig = `data-room-sensors=${entryId}`;
    const before = this._pending.get(sig);
    const base = before ? before.list : (this._deviceSettings[entryId]?.room_sensors || []).map((s) => ({ ...s }));
    const entry = { attr: "data-room-sensors", value: entryId, raw: "", list: change(base) };
    entry.apply = () => this._changeRoomSensors(entryId, () => entry.list);
    this._pending.set(sig, entry);
    this._render();
  },

  async _changeRoomSensors(entryId, change) {
    const current = (this._deviceSettings[entryId]?.room_sensors || []).map((s) => ({ ...s }));
    this._sensorBusy = entryId;
    this._error = null;
    this._render();
    try {
      await this._hass.callWS({ type: `${DOMAIN}/panel/set_room_setting`, entry_id: entryId, key: "room_sensors", value: change(current) });
    } catch (err) {
      this._error = err?.message || String(err);
    }
    this._sensorBusy = null;
    this._health = undefined; // pas na het opslaan: de gezondheidscheck laadt dan het resultaat van na de wijziging
    this._forgetRoom(entryId);
    await Promise.all([this._refetchRooms(), this._ensureDeviceStates(), this._ensureDeviceSettings()]);
    this._render();
  },

  // Per-sensor meetwaarden + het gewogen/gebruikte resultaat, gedeeld door het Sensoren-
  // paneel en de Detailkaart-samenvatting (elfde ronde: "Beschikbaar/Niet beschikbaar"
  // zei niets, dit toont wat vcc-panel.js ook toont - naam, meetwaarde, correctie, telt
  // mee, status - plus de kamertemperatuur die VCC er zelf uit afleidt). Er bestaat geen
  // apart gewicht-per-sensor of afwijking-t.o.v.-gemiddelde-veld in panel/state (alleen
  // group_result.used/skipped) - dus niet verzonnen, alleen "telt mee: ja/nee" + status.
  _sensorRows(state) {
    const m = state.measurement || {};
    const sensors = state.room_sensors || [];
    const used = new Set(m.group_result?.used || []);
    const skipped = Object.fromEntries((m.group_result?.skipped || []).map((x) => (Array.isArray(x) ? x : [x, ""])));
    const SKIP = { "not included": t("telt niet mee"), "no value": t("geen waarde"), outlier: t("wijkt af, tijdelijk uitgesloten") };
    const rows = sensors.length ? sensors.map((s) => {
      const name = this._hass?.states?.[s.entity_id]?.attributes?.friendly_name || s.entity_id;
      const raw = Number(this._hass?.states?.[s.entity_id]?.state);
      const status = used.has(s.entity_id) ? t("gebruikt")
        : skipped[s.entity_id] !== undefined ? (SKIP[skipped[s.entity_id]] || skipped[s.entity_id] || t("niet gebruikt")) : "–";
      const corr = Number(s.correction) || 0;
      return `<tr><td>${esc(name)}</td><td>${Number.isFinite(raw) ? fmt(raw, 1, "°") : "–"}</td>
        <td>${corr ? fmt(corr, 1, "°") : "–"}</td><td>${s.include ? t("ja") : t("nee")}</td><td>${esc(status)}</td></tr>`;
    }).join("") : "";
    const warnings = (Array.isArray(m.warnings) ? m.warnings : []).map((w) => (typeof w === "string" ? { code: w } : w || {})).filter((w) => w.code);
    return `${sensors.length ? `<table class="sensor-table sensor-table-live"><tr><th>${t("Sensor")}</th><th>${t("Waarde")}</th><th>${t("Correctie")}</th><th>${t("Telt mee")}</th><th>${t("Status")}</th></tr>${rows}</table>`
        : `<p class="sub">${t("Geen kamersensoren; VCC schat de kamer uit de meting van de apparaten zelf.")}</p>`}
      <p class="sub">${sensors.length > 1 ? t("Gewogen kamertemperatuur") : t("Kamertemperatuur")}: ${fmt(m.room_temperature, 1, "°")} · ${t("buiten")}: ${fmt(m.outdoor_temperature, 1, "°")}${state.outdoor_entity ? ` (${esc(this._hass?.states?.[state.outdoor_entity]?.attributes?.friendly_name || state.outdoor_entity)})` : ""}</p>
      ${warnings.length ? this._warnBoxes(warnings) : ""}`;
  },

  // Een huisveld kiezen (de eigen lijst of de kiezer van HA): eerst "niet opgeslagen".
  _stageHouseField(el, field, raw) {
    el.value = raw; // de waarde uit de keuze zelf, ook als het veld hem nog niet had
    // De kiezer meldt ook bij sluiten zonder keuze (Escape) of bij dezelfde keuze: dan is er niets gewijzigd.
    if ((raw || "") === (el.dataset.current || "")) {
      if (this._pending.delete(`data-house-outdoor=${field}`)) this._render();
      return;
    }
    if (field.startsWith("boiler_")) this._stage(el, "data-house-outdoor", field, () => this._setHouse("boiler", { [field.slice(7)]: raw || null }));
    else this._stage(el, "data-house-outdoor", field, () => this._setHouse(field, raw));
  },

  // Paneel SAT (bouwplan stap 4, 2026-12-22): de huisbrede regeling van SAT, alleen lezen,
  // in dezelfde opzet als het Huis-basisoverzicht (twee blokken naast elkaar). Leest de
  // attributen van de gekoppelde SAT-climate; een attribuut dat (na een SAT-update) ontbreekt
  // geeft "–", nooit een fout. Ketel en SAT zijn bewust twee panelen (bouwplan stap 2).
  _satState() {
    const id = this._house?.sat_climate;
    const st = id ? this._hass?.states?.[id] : null;
    return st && !["unknown", "unavailable"].includes(st.state) ? st : null;
  },

  _satRows(pairs) {
    return pairs.map(([label, value]) => `<div class="detail-row"><span>${label}</span><b>${value}</b></div>`).join("");
  },

  // Stap F: de buitentemperatuur-bron hoort op huisniveau ingesteld te worden (panel/house
  // / panel/set_house), niet per apparaat - dit dev-paneel toont die bron sowieso al alleen
  // hier (Sensoren, Stap C, toont hem per apparaat alleen ter info, read-only), dus van
  // dubbel instellen was al geen sprake; dit voegt het ontbrekende stuk toe: ze ook kunnen
  // kiezen. Admin-only, dezelfde weg als vcc-panel.js's _houseOutdoorBlock.
  // Huis-pagina: wat eerder vaag bovenin "Ruimtes" stond (de buitenbron-keuze) en wat per
  // ruimte verspreid stond (house_priority) samen op één plek, plus de instellingen die
  // vcc-panel.js's wizard "Algemeen" noemt (alles buiten HEATER_KEYS) - geschreven naar
  // elke kachel tegelijk via _setGeneralValue, zelfde weg als die wizard's _saveGeneral.
  _houseSettingsPage() {
    const admin = this._hass?.user?.is_admin;
    // Wat voor huis is dit? Zonder apparaten (nieuw) of zolang er geladen wordt tonen we alles. Anders
    // alleen de blokken die erbij horen: elektrisch met elektrische kachels, ketel met kranen, een
    // CV-thermostaat of een gekoppelde ketel- of gassensor.
    const devices = (this._rooms || []).flatMap((r) => r.devices || []);
    const unknown = !this._rooms || !devices.length;
    const hasElectric = unknown || devices.some((d) => d.backend_kind === "stage" || d.backend_kind === "electric_setpoint");
    const hasBoiler = unknown || devices.some((d) => d.backend_kind === "cv_zone" || d.backend_kind === "setpoint")
      || !!(this._house?.gas_sensor || this._house?.sat_climate || Object.values(this._house?.boiler || {}).some(Boolean));
    // Alleen ruimtes met een elektrische kachel: house_priority is de terugschakelvolgorde van
    // elektrische kachels, voor een ruimte met alleen CV betekent het niets (de eigenaar,
    // 2026-12-23).
    const rooms = (this._rooms || []).filter((r) => r.house_priority_entry_id != null
      && (r.devices || []).some((d) => d.backend_kind === "stage" || d.backend_kind === "electric_setpoint"));
    // Twee kolommen (2026-12-16, achtste ronde): rijen i.p.v. een tabel, zodat ze net als
    // de rest van de Instellingen-pagina in .device-cols passen op brede schermen.
    const priorityRows = rooms.length
      ? `<div class="prio-grid">${rooms.map((r) => `<div class="prio-row"><span>${esc(r.name)}</span>
          ${admin
            ? `<input type="number" min="0" max="9" step="1" value="${esc(r.house_priority ?? 0)}" data-house-priority="${esc(r.key)}">`
            : `<b>${fmt(r.house_priority, 0)}</b>`}</div>`).join("")}</div>`
      : `<p class="sub">${this._rooms ? t("Geen ruimtes gevonden.") : t("Laden…")}</p>`;

    const entryIds = this._allEntryIds();
    const first = entryIds.map((id) => this._deviceSettings[id]).find((s) => s && s.specs);
    // room_priority en house_priority horen hier niet: die hebben al hun eigen, enige
    // bewerkplek (room_priority per apparaat in Instellingen, house_priority in de tabel
    // hierboven) - stonden ze hier ook, dan overschrijft deze "naar elke kachel"-knop ze
    // allemaal tegelijk, precies de dubbele-bewerkplek-fout die de eigenaar meldde
    // (2026-12-16). Eén instelling, één bewerkplek.
    const general = (first?.specs || []).filter((x) => !HEATER_KEYS.includes(x.key) && !NOT_GENERAL_KEYS.includes(x.key)
      && this._generalEntryIds(x.key).length)
      // De getoonde waarde komt van een apparaat waar de instelling voor geldt.
      .map((x) => ({ ...x, value: this._deviceSettings[this._generalEntryIds(x.key)[0]]?.specs?.find((y) => y.key === x.key)?.value ?? x.value }));
    const differs = (key) => {
      const ids = this._generalEntryIds(key);
      if (ids.length < 2) return "";
      const vals = ids.map((id) => this._deviceSettings[id]?.specs?.find((x) => x.key === key)?.value);
      if (new Set(vals).size < 2) return "";
      return `<span class="badge">${t("verschilt per kachel")}</span>`;
    };
    const field = (x) => `<div class="card wfield"><div class="wlabel"><b>${esc(t(NAME_NL[x.key] ?? x.name))}</b> ${differs(x.key)}</div>
        <p class="sub">${esc(t(DESC_NL[x.key] ?? x.description ?? ""))}</p>
        ${admin
          ? `<input type="number" data-general-setting="${esc(x.key)}" min="${x.min}" max="${x.max}" step="${x.step}" value="${esc(num(x.value) ?? x.value)}"> <span class="muted">${esc(x.unit)}</span>`
          : `<b>${fmt(x.value, String(x.step).includes(".") ? 1 : 0)}</b> <span class="muted">${esc(x.unit)}</span>`}</div>`;
    // Met alleen CV blijft de maximale verhoging over: die staat nergens anders.
    const shown = hasElectric ? general : general.filter((x) => GENERAL_CV_KEYS.includes(x.key));
    const showGeneral = hasElectric || (hasBoiler && shown.length > 0);
    const generalBlock = !entryIds.length
      ? ""
      : !first
        ? `<p class="sub">${t("Laden…")}</p>`
        : shown.length
          ? `<div class="grid wfields">${shown.map(field).join("")}</div>`
          : `<p class="sub">${t("Geen instellingen gevonden.")}</p>`;

    // Eigen kader per onderdeel (twaalfde ronde: "het bovenste deel staat nog los zonder
    // vakken"), zelfde opmaak als de ruimtepagina (.card h3 heeft al de kopstijl-lijn).
    return `${this._systemBackupCard()}
      <div class="card">
        <h3>${t("Buitentemperatuur")}</h3>
        <p class="sub">${t("Welke sensor of weerstation VCC voor het hele huis als buitentemperatuur gebruikt.")}</p>
        ${this._houseOutdoorPicker()}
      </div>
      <div class="card">
        <h3>${t("Huis-energiesensoren")}</h3>
        <p class="sub">${t("De P1-meter (huisverbruik) is nodig om de huisaansluiting goed te bewaken en voor de vermogentest. De andere sensoren zijn voor het ketelblok en de kleur van de CV-leidingen. Niets gekozen? Dan telt VCC alleen de kachels zelf.")}</p>
        ${this._houseEnergyPicker()}
      </div>
${!hasBoiler ? "" : `      <div class="card">
        <h3>${t("Ketel (OpenTherm Gateway)")}</h3>
        <p class="sub">${t("Voor het paneel Ketel op Huis. Alleen lezen: VCC stuurt de ketel niet.")}</p>
        ${this._houseBoilerPicker()}
      </div>
      <div class="card">
        <h3>${t("SAT-regeling")}</h3>
        <p class="sub">${t("Voor het paneel SAT op Huis en het SAT-deel van elke ruimte. Alleen lezen.")}</p>
        ${this._hass?.user?.is_admin
          ? `<div class="wfields"><div class="card wfield"><div class="wlabel"><b>${t("SAT-regeling")}</b></div>${this._entityPicker("sat_climate", this._house?.sat_climate)}</div></div>`
          : `<div class="detail-row"><span>${t("SAT-regeling")}</span><b>${esc(this._house?.sat_climate ? (this._hass?.states?.[this._house.sat_climate]?.attributes?.friendly_name || this._house.sat_climate) : "–")}</b></div>`}
      </div>
`}
${!this._rooms || rooms.length ? `      <div class="card">
        <h3>${t("Huisprioriteit per ruimte")}</h3>
        <p class="sub">${t("De volgorde van terugschakelen als de aansluiting vol raakt: een lager getal houdt zijn vermogen langer. Werkt met een huismaximum en Vermogen op Hoog. Deze volgorde geldt niet voor de CV-ketel: die verdeelt SAT.")}</p>
        <p class="sub">${t("Anders dan Ruimteprioriteit (bij Instellingen per apparaat): dat bepaalt de volgorde tussen apparaten binnen één ruimte, dit bepaalt de volgorde tussen ruimtes.")}</p>
        ${priorityRows}
      </div>` : ""}
${!showGeneral ? "" : `      <div class="card">
        <h3>${!hasElectric ? t("Algemeen (geldt voor alle CV-apparaten)") : t("Algemeen (geldt voor alle kachels)")}</h3>
        <p class="sub">${hasElectric && entryIds.length > 1 ? t("Een wijziging hier wordt naar elke kachel geschreven.") : ""}</p>
        ${generalBlock}
      </div>
`}
${!hasElectric ? "" : `      <div class="card">
        <h3>${t("Elektrische verwarming")}</h3>
        <p class="sub">${t("Wat de hele huisaansluiting mag leveren, in Watt. Bijvoorbeeld 3 × 25 A × 230 V = 17250 W. Leeg: VCC bewaakt de aansluiting niet.")}</p>
        <div class="wfields">
          <div class="card wfield"><div class="wlabel"><b>${t("Huismaximum")}</b></div>
            ${admin
              ? `<input type="number" min="0" max="100000" step="50" data-house-power value="${esc(this._house?.max_power_watts ?? "")}" placeholder="${t("geen grens")}"> <span class="muted">W</span>`
              : (this._house?.max_power_watts ? `<b>${esc(this._house.max_power_watts)}</b> <span class="muted">W</span>` : `<span class="muted">${t("geen grens")}</span>`)}</div>
          <div class="card wfield"><div class="wlabel"><b>${t("Reserve")}</b></div><p class="sub">${t("Zoveel houdt VCC vrij onder het huismaximum, voor pieken van bijvoorbeeld een waterkoker of wasmachine. Leeg: geen reserve.")}</p>
            ${admin
              ? `<input type="number" min="0" max="100000" step="50" data-house-reserve value="${esc(this._house?.reserve_watts ?? "")}" placeholder="0"> <span class="muted">W</span>`
              : `<b>${esc(this._house?.reserve_watts || 0)}</b> <span class="muted">W</span>`}</div>
        </div>
        <p class="sub">${t("Vermogen op Hoog per kachel en het ruimte-maximum (groep/zekering) staan bij elke kachel, bij Instellingen.")}</p>
      </div>`}
${!hasBoiler ? "" : `      <div class="card">
        <h3>${t("Gas")}</h3>
        <div class="wfields">
          <div class="card wfield"><div class="wlabel"><b>${t("Ketel-maximum gas")}</b></div>
            ${admin
              ? `<input type="number" min="0" step="0.1" data-house-gas-max value="${esc(this._house?.gas_max_m3h ?? "")}" placeholder="${t("niet ingesteld")}"> <span class="muted">m³/${t("uur")}</span>`
              : (this._house?.gas_max_m3h ? `<b>${esc(this._house.gas_max_m3h)}</b> <span class="muted">m³/${t("uur")}</span>` : `<span class="muted">${t("niet ingesteld")}</span>`)}</div>
          <div class="card wfield"><div class="wlabel"><b>${t("Gas per 100 liter warm water")}</b></div><p class="sub">${t("Hiermee splitst VCC de gasmeter in tapwater en verwarmen. Meten: verwarming uit, 100 liter warm water tappen en de meterstand ervoor en erna aftrekken. Leeg: niet splitsen.")}</p>
            ${admin
              ? `<input type="number" min="0" max="10" step="0.01" data-house-gas-liter value="${esc(this._house?.gas_per_liter_hot_water ? +(this._house.gas_per_liter_hot_water * 100).toFixed(3) : "")}" placeholder="${t("niet ingesteld")}"> <span class="muted">m³</span>`
              : (this._house?.gas_per_liter_hot_water ? `<b>${esc(+(this._house.gas_per_liter_hot_water * 100).toFixed(3))}</b> <span class="muted">m³</span>` : `<span class="muted">${t("niet ingesteld")}</span>`)}</div>
          <div class="card wfield"><div class="wlabel"><b>${t("Energie per m³ gas")}</b></div><p class="sub">${t("Om gas en stroom bij elkaar op te tellen. Standaard 9,8 (Nederlands aardgas); op je jaarafrekening staat de calorische waarde.")}</p>
            ${admin
              ? `<input type="number" min="5" max="30" step="0.01" data-house-gas-kwh value="${esc(this._house?.gas_kwh_per_m3 ?? 9.8)}"> <span class="muted">kWh</span>`
              : `<b>${esc(this._house?.gas_kwh_per_m3 ?? 9.8)}</b> <span class="muted">kWh</span>`}</div>
          <div class="card wfield"><div class="wlabel"><b>${t("Gasmeter voedt ook andere toestellen")}</b></div>
            ${admin
              ? `<label><input type="checkbox" data-house-gas-other ${this._house?.gas_other_appliances ? "checked" : ""}> ${t("Ja, bijvoorbeeld een gasfornuis")}</label>`
              : `<span class="muted">${this._house?.gas_other_appliances ? t("Ja") : t("Nee")}</span>`}</div>
        </div>
      </div>`}`;
  },

  // Bouwplan V4 (2026-12-22): elke sensorkeuze gebruikt dezelfde regels (vcc-sensors.js) -
  // alleen wat bij het veld past, het beste voorstel bovenaan, nooit een vaste entity-id, en
  // altijd "toon alle sensoren" voor een sensor zonder apparaatklasse. De huidige keuze staat
  // er altijd in, ook als die niet (meer) aan de regels voldoet.
  _entityPicker(field, current) {
    const states = this._hass?.states || {};
    const { suggested, fitting, others } = rankEntities(field, states, this._hass?.entities);
    const showAll = this._showAllSensors.has(field);
    const name = (e) => esc(states[e]?.attributes?.friendly_name || e);
    if (customElements.get("ha-entity-picker")) {
      // V36c (bouwplan, 2026-12-23, de eigenaar): de kiezer van HA zoekt en toont het bekende
      // uiterlijk, gefilterd op wat bij het veld past. Het beste voorstel staat erboven als knop,
      // en "toon alle sensoren" zet het filter uit. Is de kiezer er niet, dan de eigen lijst hieronder.
      const best = suggested[0] && suggested[0] !== current ? suggested[0] : null;
      return `<div class="entity-pick">
        ${best ? `<button type="button" class="btn-pill" data-pick-best="${esc(field)}|${esc(best)}">${t("Voorstel")}: ${name(best)}</button>` : ""}
        <ha-entity-picker data-house-outdoor="${esc(field)}" data-current="${esc(current || "")}"></ha-entity-picker>
        ${showAll ? "" : `<button type="button" class="btn-pill" data-pick-all="${esc(field)}">${t("Toon alle sensoren\u2026")}</button>`}
      </div>`;
    }
    const opts = (list) => list.map((e) => `<option value="${esc(e)}" ${e === current ? "selected" : ""}>${name(e)}</option>`).join("");
    const group = (label, list) => (list.length ? `<optgroup label="${esc(label)}">${opts(list)}</optgroup>` : "");
    const listed = new Set([...suggested, ...fitting, ...(showAll ? others : [])]);
    const extra = current && !listed.has(current) ? [current] : [];
    return `<select data-house-outdoor="${field}"><option value="">${t("Geen")}</option>`
      + group(t("Huidige keuze"), extra)
      + group(t("Voorstel"), suggested)
      + group(suggested.length ? t("Overige passende") : t("Passend"), fitting)
      + (showAll ? group(t("Alle andere"), others) : (others.length ? `<option value="__all__">${t("Toon alle sensoren\u2026")}</option>` : ""))
      + `</select>`;
  },

  _houseOutdoorPicker() {
    const admin = this._hass?.user?.is_admin;
    if (!admin) return "";
    return `<div class="wfields">
        <div class="card wfield"><div class="wlabel"><b>${t("Weerbron (eerst)")}</b></div>${this._entityPicker("outdoor_weather", this._house?.outdoor_weather)}</div>
        <div class="card wfield"><div class="wlabel"><b>${t("Buitensensor (anders)")}</b></div>${this._entityPicker("outdoor_sensor", this._house?.outdoor_sensor)}</div>
      </div>`;
  },

  // 2026-12-21, op verzoek van de eigenaar: de sensoren die "Huis-energie stap 1-2"
  // (house.py, energy_snapshot()) al kent, nu ook echt instelbaar in de UI - eerder was
  // er alleen het backend-model, geen scherm om ze te koppelen.
  _houseBoilerPicker() {
    const admin = this._hass?.user?.is_admin;
    const states = this._hass?.states || {};
    const boiler = this._house?.boiler || {};
    const fields = [
      ["flame", t("Vlam")], ["ch_active", t("Verwarmt CV")], ["dhw_active", t("Maakt tapwater")],
      ["fault", t("Storing")], ["modulation", t("Modulatie")], ["pressure", t("Waterdruk")],
      ["burner_hours", t("Branduren")],
      ["gas_ch", t("Gas voor CV (m³/h)")], ["gas_dhw", t("Gas voor tapwater (m³/h)")],
    ];
    if (!admin) {
      return fields.map(([key, label]) => `<div class="detail-row"><span>${label}</span><b>${esc(boiler[key] ? (states[boiler[key]]?.attributes?.friendly_name || boiler[key]) : "\u2013")}</b></div>`).join("");
    }
    return `<div class="wfields">${fields.map(([key, label]) =>
      `<div class="card wfield"><div class="wlabel"><b>${label}</b></div>${this._entityPicker(`boiler_${key}`, boiler[key])}</div>`).join("")}</div>`;
  },

  _houseEnergyPicker() {
    const admin = this._hass?.user?.is_admin;
    const states = this._hass?.states || {};
    const fields = [
      ["p1_power_sensor", t("Vermogen (P1)")],
      ["gas_sensor", t("Gas")],
      ["hot_water_flow_sensor", t("Tapwaterdebiet")],
      ["water_meter_sensor", t("Watermeter")],
      ["supply_temp_sensor", t("Aanvoertemperatuur")],
      ["return_temp_sensor", t("Retourtemperatuur")],
    ];
    if (!admin) {
      return fields.map(([key, label]) => {
        const id = this._house?.[key];
        return `<div class="detail-row"><span>${label}</span><b>${esc(id ? (states[id]?.attributes?.friendly_name || id) : "\u2013")}</b></div>`;
      }).join("");
    }
    return `<div class="wfields">${fields.map(([key, label]) =>
      `<div class="card wfield"><div class="wlabel"><b>${label}</b></div>${this._entityPicker(key, this._house?.[key])}</div>`).join("")}
      </div>
      <p class="sub">${t("Geen watermeter? Dan telt VCC het tapwater per dag zelf op uit het debiet (iets minder nauwkeurig).")}</p>`;
  },

};
