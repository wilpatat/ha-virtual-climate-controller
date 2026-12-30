// Stap 6 (opsplitsing van vcc-panel-dev.js): de methoden van het onderwerp 'wizard'.
// Geen logica-wijziging: ze worden in vcc-panel-dev.js op VccPanelDev.prototype gezet.
import { DOMAIN, T, btnIcon, esc, interventionTable, noticeBox, num, t } from "./common.js";
import { KINDS, buildBackup, canKeepLearned, candidateEntities, editSteps, fittingKinds, keptSensors, roomOf, roomPowerNotice, roomSensorChoices, templateClass, templatesFromFile, wizardProblem, wizardSteps } from "../vcc-wizard.js";

import { noValveRadiators } from "../vcc-regelpad.js";

export const wizardMethods = {

  // ---- Wizard "Apparaat toevoegen" (bouwplan stap 6a, akkoord 2026-12-22) ------------------
  // Korte uitleg, geen lange teksten (afspraak met de eigenaar): bovenaan één zin, per stap
  // hooguit één regel. De pure logica staat in vcc-wizard.js. Aanmaken gaat via de gewone
  // config flow van VCC (HA's eigen REST-route, net als Instellingen > Integraties), daarna
  // ruimte (panel/set_area) en het sjabloon (panel/import_settings).
  _wizardSteps(w) {
    return w.mode === "edit" ? editSteps(w.kind) : wizardSteps(w.kind);
  },

  // Apparaat wijzigen: dezelfde wizard, met de huidige waarden van het gekozen apparaat.
  _wizardOpenEdit() {
    this._wizardOpen();
    Object.assign(this._wizard, { mode: "edit", entryId: "", origAreaId: "", name: "", confirmDelete: false, confirmRadiator: false });
    this._render();
  },

  // De huidige waarden van een apparaat in de wizard zetten (uit zijn eigen export, dezelfde
  // bron als een backup, zodat wat je ziet ook is wat er bewaard wordt).
  async _wizardLoadDevice(w, entryId) {
    Object.assign(w, { entryId, template: null, confirmDelete: false, confirmRadiator: false, error: null });
    if (!entryId) return;
    const rows = (this._rooms || []).flatMap((r) => (r.devices || []).map((d) => ({ ...d, roomKey: r.key })));
    const mine = rows.filter((d) => d.entry_id === entryId);
    const device = mine[0];
    if (!device) return;
    w.kind = device.backend_kind;
    w.sources = w.kind === "cv_zone" ? mine.map((d) => String(d.key || "").split(":")[1]).filter(Boolean) : [device.source];
    w.areaId = w.origAreaId = device.roomKey || "";
    w.name = device.name;
    w.floorHeating = w.origFloorHeating = !!device.floor_heating;
    try {
      w.template = (await this._hass.callWS({ type: `${DOMAIN}/panel/export_settings`, entry_id: entryId })).backup;
    } catch (err) { w.error = err?.message || String(err); return; }
    const s = { ...(w.template?.settings || {}), ...roomOf(w.template) };
    const pick = (key, fallback) => (s[key] !== undefined && s[key] !== null ? s[key] : fallback);
    w.target = pick("target", 20);
    w.strategy = pick("strategy", "learning");
    w.intervention = pick("intervention", 0);
    // 0 betekent "niet ingesteld": in de wizard is dat een leeg, verplicht veld.
    w.power_high_watts = Number(s.power_high_watts) > 0 ? s.power_high_watts : "";
    w.room_max_power_watts = Number(s.room_max_power_watts) > 0 ? s.room_max_power_watts : "";
    w.power_low = pick("power_low", "");
    w.power_medium = pick("power_medium", "");
    w.house_priority = pick("house_priority", 0);
    w.room_priority = pick("room_priority", 0);
    w.sensors = (roomOf(w.template).room_sensors || []).map((x) => x.entity_id);
    w.own = this._wizardValues(w);
    w.opened = this._wizardValues(w);
  },

  _wizardValues(w) {
    const keys = ["target", "strategy", "intervention", "power_high_watts", "room_max_power_watts", "power_low", "power_medium", "house_priority", "room_priority", "sensors"];
    return JSON.parse(JSON.stringify(Object.fromEntries(keys.map((k) => [k, w[k] ?? ""]))));
  },

  // Bij wijzigen naar een andere ruimte tonen de ruimtevelden wat die ruimte heeft, niet de oude;
  // alleen wat je daarna zelf verandert wordt daar opgeslagen.
  _wizardTakeRoom(w) {
    const moved = w.areaId !== w.origAreaId;
    const values = JSON.parse(JSON.stringify(w.own || {}));
    const settings = moved ? this._wizardRoomSettings(w) : null;
    if (settings) {
      for (const key of ["strategy", "intervention", "house_priority"]) if (settings[key] != null) values[key] = settings[key];
      values.sensors = (settings.room_sensors || []).map((x) => x.entity_id);
      values.room_max_power_watts = this._wizardRoomLimit(w) || "";
    }
    const room = moved && this._wizardRoomOthers(w).length ? this._wizardRoom(w) : null;
    if (room?.target_temperature != null) values.target = room.target_temperature;
    Object.assign(w, values);
    w.opened = this._wizardValues(w);
  },

  // Wat het apparaat zelf als doel aankan (bv. 8 tot 25 °C), binnen de 5 tot 30 van de wizard.
  _wizardTargetRange(w) {
    const states = this._hass?.states || {};
    const limits = (key) => (w.sources || []).map((id) => Number(states[id]?.attributes?.[key])).filter(Number.isFinite);
    return [Math.max(5, ...limits("min_temp")), Math.min(30, ...limits("max_temp"))];
  },

  // Kamersensoren die een andere ruimte al gebruikt.
  _wizardUsedSensors(w) {
    const sameRoom = new Set(this._wizardRoomOthers(w).map((d) => d.entry_id));
    return this._allEntryIds().filter((id) => id !== w.entryId && !sameRoom.has(id))
      .flatMap((id) => (this._deviceSettings[id]?.room_sensors || []).map((x) => x.entity_id));
  },

  // Het getypte doel geldt voor de hele ruimte (zo staat het bij het veld): zet het via de VCC-thermostaat.
  async _wizardRoomTarget(entryId, target) {
    const device = (this._rooms || []).flatMap((r) => r.devices || []).find((d) => d.entry_id === entryId);
    if (!device?.climate_entity_id || target === "" || !Number.isFinite(Number(target))) return;
    // Kan dit apparaat dat doel niet aan (bv. vorstbeveiliging op een kraan die bij 8 °C begint), dan houdt de ruimte het.
    const limits = this._hass.states?.[device.climate_entity_id]?.attributes || {};
    if (Number(target) < Number(limits.min_temp ?? -Infinity) || Number(target) > Number(limits.max_temp ?? Infinity)) return;
    await this._hass.callService("climate", "set_temperature", { entity_id: device.climate_entity_id, temperature: Number(target) });
  },

  _wizardOpen() {
    this._wizard = { step: 0, kind: "stage", sources: [], areaId: "", newArea: "", start: "default", copyEntry: "",
      fileTemplates: null, fileIndex: 0, keepLearned: false, startOn: true, sensors: [], showAll: false, floorHeating: false,
      power_high_watts: "", power_low: "", power_medium: "", room_max_power_watts: "", house_max: "", house_reserve: "", house_priority: 0, room_priority: 0,
      target: 20, strategy: "learning", intervention: 0, zoneName: "", linkRoom: null, linkRadiator: null, busy: null, error: null, done: null };
    this._ensureAllSettings().then(() => this._render());
    this._render();
  },

  // De sensor die de wizard voor een radiator zonder kraan voorstelt of die is gekozen: eerst de eigen keuze,
  // dan wat de ruimte al had, dan de temperatuursensor die Home Assistant bij de ruimte heeft.
  _wizardRadiatorSensor(w) {
    if (w.radiatorSensorArea === w.areaId) return w.radiatorSensor || "";
    const area = (this._areas || []).find((a) => a.area_id === w.areaId);
    return this._house?.radiator_sensors?.[w.areaId] || area?.temperature_entity_id || "";
  },

  // Alle ruimtes waar een radiator zonder kraan kan hangen: HA-ruimtes met een VCC-ruimte of een opgeslagen radiator.
  _noValveKeys() {
    return [...new Set([...(this._rooms || []).map((r) => r.key), ...Object.keys(this._house?.radiators_no_valve || {})])];
  },

  // Eén plek voor de radiatoren zonder kraan van een HA-ruimte, ook als die geen VCC-apparaat heeft.
  async _setHouseRadiators(areaId, names) {
    await this._hass.callWS({ type: `${DOMAIN}/panel/set_house`, radiators_no_valve: { [areaId]: names } });
    this._house = { ...(this._house || {}), radiators_no_valve: { ...(this._house?.radiators_no_valve || {}), [areaId]: names } };
  },

  _wizardAreaName(w) {
    if (w.areaId === "__new__") return w.newArea.trim() || null;
    return (this._areas || []).find((a) => a.area_id === w.areaId)?.name || null;
  },

  _wizardTemplateFromFile(w) {
    return w.start === "file" && w.fileTemplates?.length ? w.fileTemplates[w.fileIndex]?.backup : null;
  },

  // Kraan koppelen (V37, 24-12, eigenaar: naamveld in de wizard): opent de wizard als CV-kraan,
  // met de naam van de radiator al ingevuld en de ruimte gekozen.
  // Radiator zonder kraan -> CV-thermostaat (eigenaar 2026-12-26: via de wizard). De naam van de radiator
  // wordt de apparaatnaam; bij het toevoegen verdwijnt de naam uit de ruimte (zelfde weg als Kraan koppelen).
  _wizardOpenConvert(name, roomKey) {
    this._wizardOpen();
    Object.assign(this._wizard, { kind: "setpoint", deviceName: name, areaId: roomKey, linkRoom: roomKey, linkRadiator: name });
    this._view = "house";
    this._render();
  },

  // CV-thermostaat -> radiator zonder kraan. De radiator komt eerst in de ruimte (met de naam van het
  // apparaat), daarna verdwijnt het apparaat uit VCC. Lukt dat niet, dan gaat de radiator weer uit de lijst.
  async _wizardToRadiator() {
    const w = this._wizard;
    const name = String(w.name || "").trim();
    const areaId = w.origAreaId || w.areaId;
    w.error = null;
    if (!areaId) { w.error = t("Dit apparaat hoort bij geen ruimte; een radiator zonder kraan hoort in een ruimte."); this._render(); return; }
    const before = [...((this._house?.radiators_no_valve || {})[areaId] || [])];
    const room = (this._rooms || []).find((r) => r.key === areaId);
    const next = [...noValveRadiators(room, this._house?.radiators_no_valve, areaId)];
    if (name && !next.includes(name)) next.push(name);
    w.busy = t("Omzetten…");
    this._render();
    try {
      await this._setHouseRadiators(areaId, next);
      try {
        await this._hass.callApi("DELETE", `config/config_entries/entry/${w.entryId}`);
      } catch (err) {
        await this._setHouseRadiators(areaId, before).catch(() => {});
        throw err;
      }
      delete this._deviceSettings[w.entryId];
      delete this._deviceStates[w.entryId];
      await this._wizardWaitForRooms((rooms) => !rooms.some((r) => (r.devices || []).some((d) => d.entry_id === w.entryId)));
      w.busy = null;
      w.done = { name, removed: true, radiator: true };
    } catch (err) {
      w.busy = null;
      w.error = err?.body?.message || err?.message || String(err);
    }
    this._render();
  },

  _linkRadiator(name, roomKey) {
    this._wizardOpen();
    Object.assign(this._wizard, { kind: "cv_zone", zoneName: name, areaId: roomKey, linkRoom: roomKey, linkRadiator: name });
    // De wizard staat in de Huis-weergave (zie _housePage/_wizardView): daar opent hij.
    this._view = "house";
    this._render();
  },

  async _wizardField(el) {
    const w = this._wizard;
    if (!w) return;
    const name = el.dataset.wizField;
    const num = (v) => (v === "" ? "" : Number(v));
    // Getypte velden houdt de input-handler al bij (waarde, knop, reden). Hier niet opnieuw
    // tekenen: dat zou bij het verlaten van het veld de volgende klik (een ander veld, of
    // Volgende) laten verdwijnen.
    if (el.type === "number" || el.type === "text") { w[name] = el.type === "number" ? num(el.value) : el.value; return; }
    if (name === "entryId") { w.busy = t("Laden…"); this._render(); await this._wizardLoadDevice(w, el.value); w.busy = null; this._render(); return; }
    if (name === "kind") {
      w.kind = el.value; w.sources = [];
      // Een radiator zonder kraan die CV-thermostaat wordt, houdt zijn naam.
      if (w.kind === "setpoint" && w.linkRadiator && !w.deviceName) w.deviceName = w.linkRadiator;
    }
    else if (name === "radiatorSensor") { w.radiatorSensor = el.value; w.radiatorSensorArea = w.areaId; }
    else if (name === "source") w.sources = el.value ? [el.value] : [];
    else if (name === "zone") w.sources = el.checked ? [...new Set([...w.sources, el.value])] : w.sources.filter((x) => x !== el.value);
    else if (name === "sensor") w.sensors = el.checked ? [...new Set([...w.sensors, el.value])] : w.sensors.filter((x) => x !== el.value);
    else if (name === "floorHeating") w.floorHeating = el.checked;
    else if (name === "showAll" || name === "keepLearned" || name === "startOn") w[name] = el.checked;
    else if (name === "fileIndex") w.fileIndex = Number(el.value) || 0;
    else if (name === "file") {
      try {
        w.fileTemplates = el.files?.[0] ? templatesFromFile(JSON.parse(await el.files[0].text())) : null;
        w.fileIndex = 0;
        w.error = w.fileTemplates && !w.fileTemplates.length ? t("Dit bestand is geen VCC-backup.") : null;
      } catch (err) { w.fileTemplates = []; w.error = t("Dit bestand is geen VCC-backup."); }
    } else if (["power_high_watts", "power_low", "power_medium", "room_max_power_watts", "house_max", "house_reserve", "house_priority", "room_priority", "target", "intervention"].includes(name)) w[name] = num(el.value);
    else w[name] = el.value;
    if (name === "areaId" && w.entryId && w.own) this._wizardTakeRoom(w);
    if (name !== "file") w.error = null;
    this._render();
  },

  // Mag de volgende stap? Zo niet: de reden, kort. De regels zelf staan (getest) in
  // vcc-wizard.js's wizardProblem: wat niet kan, laat de wizard niet toe (de eigenaar,
  // 2026-12-23), geen waarschuwing achteraf.
  _wizardBlocked(w, step) {
    const copyDevice = (this._rooms || []).flatMap((r) => r.devices || []).find((d) => d.entry_id === w.copyEntry);
    const template = w.start === "copy" ? (w.copyEntry ? { heater_entity: copyDevice?.source } : null) : this._wizardTemplateFromFile(w);
    const problem = wizardProblem(step, w, {
      states: this._hass?.states, entities: this._hass?.entities, devices: this._hass?.devices,
      areaNames: (this._areas || []).map((a) => a.name),
      houseMax: Number(this._house?.max_power_watts) || 0,
      houseReserve: Number(this._house?.reserve_watts) || 0,
      roomKeys: (this._rooms || []).map((r) => r.key),
      noValveByRoom: Object.fromEntries(this._noValveKeys().map((key) => [key, noValveRadiators((this._rooms || []).find((r) => r.key === key), this._house?.radiators_no_valve, key)])),
      targetRange: this._wizardTargetRange(w),
      targetKept: w.entryId ? w.opened?.target : (this._wizardRoomOthers(w).length ? this._wizardRoom(w)?.target_temperature : undefined),
      templateClass: template ? templateClass(template, this._hass?.states, w.start === "copy" ? copyDevice?.backend_kind : null) : null,
    });
    if (!problem) return null;
    const [text, ...vals] = problem;
    let k = 0;
    return t(text).replace(/\{\}/g, () => String(vals[k++] ?? ""));
  },

  async _wizardAction(action, el = null) {
    if (action === "open") { this._wizardOpen(); return; }
    if (action === "edit") { this._wizardOpenEdit(); return; }
    const w = this._wizard;
    if (!w) return;
    const steps = this._wizardSteps(w);
    if (action === "cancel") { this._wizard = null; this._render(); return; }
    if (action === "back") { w.step = Math.max(0, w.step - 1); w.error = null; this._render(); return; }
    if (action === "again") { if (w.mode === "edit") this._wizardOpenEdit(); else this._wizardOpen(); return; }
    if (action === "askdelete") { w.confirmDelete = true; this._render(); return; }
    if (action === "nodelete") { w.confirmDelete = false; this._render(); return; }
    if (action === "backup") { await this._exportBackup(w.entryId); w.backupDone = true; this._render(); return; }
    if (action === "delete") { await this._wizardDelete(); return; }
    if (action === "askradiator") { w.confirmRadiator = true; this._render(); return; }
    if (action === "noradiator") { w.confirmRadiator = false; this._render(); return; }
    if (action === "toradiator") { await this._wizardToRadiator(); return; }
    if (action === "askind") { w.kind = el?.dataset.kind || w.kind; w.sources = el?.dataset.source ? [el.dataset.source] : []; w.error = null; this._render(); return; }
    if (action === "goto") {
      await this._refetchRooms();
      // Een radiator zonder kraan is geen apparaat: dan telt de ruimte waar hij in staat.
      const room = (this._rooms || []).find((r) => (w.done?.areaId ? r.key === w.done.areaId
        : (r.devices || []).some((d) => d.entry_id === w.done?.entryId)));
      this._wizard = null;
      if (room) { this._view = "rooms"; this._selected = room.key; this._savePrefs(); }
      this._render();
      return;
    }
    if (action === "next") {
      const blocked = this._wizardBlocked(w, steps[w.step]);
      if (blocked) { w.error = blocked; this._render(); return; }
      if (steps[w.step] === "beginpunt") await this._wizardLoadTemplate(w);
      w.step = Math.min(steps.length - 1, w.step + 1);
      w.error = null;
      this._render();
      return;
    }
    if (action === "finish") {
      const blocked = steps.map((x) => this._wizardBlocked(w, x)).find(Boolean);
      if (blocked) { w.error = blocked; this._render(); return; }
      if (w.mode === "edit") await this._wizardSave();
      else await this._wizardFinish();
    }
  },

  // Apparaat wijzigen, opslaan: ruimte (als die anders is), dan de instellingen via dezelfde
  // weg als een backup terugzetten, met het eigen geleerde erin (het is hetzelfde apparaat).
  async _wizardSave() {
    const w = this._wizard;
    const say = (text) => { w.busy = text; this._render(); };
    try {
      const entryId = w.entryId;
      let areaId = w.areaId;
      if (areaId !== w.origAreaId) {
        say(t("In de ruimte zetten…"));
        if (areaId === "__new__") areaId = (await this._hass.callWS({ type: "config/area_registry/create", name: w.newArea.trim() })).area_id;
        await this._hass.callWS({ type: `${DOMAIN}/panel/set_area`, entry_id: entryId, area_id: areaId });
      }
      if (!!w.floorHeating !== !!w.origFloorHeating) {
        await this._hass.callWS({ type: `${DOMAIN}/panel/set_floor_heating`, entry_id: entryId, floor_heating: !!w.floorHeating });
      }
      say(t("Instellingen opslaan…"));
      // De ruimte-instellingen die de wizard niet toont (Doorleren) houden de waarde van de
      // ruimte waar het apparaat nu in komt.
      const roomNow = areaId !== w.origAreaId ? this._wizardRoomSettings(w) : null;
      // Wijzigen raakt de modus van het apparaat niet: startOn geldt alleen bij een nieuw apparaat.
      // Bovenop hoe het apparaat nu is (niet hoe het bij openen was) alleen wat je hier veranderde.
      const now = (await this._hass.callWS({ type: `${DOMAIN}/panel/export_settings`, entry_id: entryId })).backup;
      const current = this._wizardValues(w);
      const moved = areaId !== w.origAreaId;
      // Een lege ruimte kan nog oude instellingen bewaren die je hier niet ziet: daar geldt wat je ziet.
      const emptyRoom = moved && !roomNow;
      const roomWide = ["target", "strategy", "intervention", "room_max_power_watts", "house_priority", "sensors"];
      const changed = (key) => (emptyRoom && roomWide.includes(key)) || JSON.stringify(current[key]) !== JSON.stringify(w.opened?.[key]);
      const only = (key, value = w[key]) => (changed(key) ? value : undefined);
      const electric = w.kind === "stage" || w.kind === "electric_setpoint";
      const backup = buildBackup(now, { ...w, source: now.heater_entity, name: null, startOn: undefined,
        target: moved && roomNow ? w.target : only("target"), strategy: only("strategy"), intervention: only("intervention"),
        power_low: only("power_low"), power_medium: only("power_medium"),
        power_high_watts: electric ? only("power_high_watts", w.power_high_watts === "" ? 0 : w.power_high_watts) : undefined,
        room_max_power_watts: w.kind === "stage" ? only("room_max_power_watts", w.room_max_power_watts === "" ? 0 : w.room_max_power_watts) : undefined,
        house_priority: electric ? only("house_priority", Number(w.house_priority) || 0) : undefined,
        room_priority: only("room_priority", Number(w.room_priority) || 0),
        sensorList: changed("sensors") ? keptSensors(w.sensors, [...(roomOf(roomNow ? { room: roomNow } : now).room_sensors || []), ...(emptyRoom ? roomOf(w.template).room_sensors || [] : [])])
          : (roomOf(roomNow ? { room: roomNow } : now).room_sensors || []),
        moved, keepLearned: true }, roomNow);
      await this._hass.callWS({ type: `${DOMAIN}/panel/import_settings`, entry_id: entryId, backup });
      await this._wizardApplyHouseMax(w);
      delete this._deviceSettings[entryId];
      delete this._deviceStates[entryId];
      await this._wizardWaitForRooms((rooms) => rooms.some((r) => r.key === areaId && (r.devices || []).some((d) => d.entry_id === entryId)));
      if (changed("target")) await this._wizardRoomTarget(entryId, w.target);
      w.busy = null;
      w.done = { entryId, name: w.name, area: this._wizardAreaName(w), edited: true };
    } catch (err) {
      w.busy = null;
      w.error = err?.body?.message || err?.message || String(err);
    }
    this._render();
  },

  // Uit VCC verwijderen: het integratie-item weg, zoals onder Instellingen > Integraties. Het
  // apparaat zelf blijft in Home Assistant; VCC ruimt zijn eigen opslag op (__init__.py).
  async _wizardDelete() {
    const w = this._wizard;
    w.busy = t("Verwijderen…");
    this._render();
    try {
      await this._hass.callApi("DELETE", `config/config_entries/entry/${w.entryId}`);
      delete this._deviceSettings[w.entryId];
      delete this._deviceStates[w.entryId];
      await this._wizardWaitForRooms((rooms) => !rooms.some((r) => (r.devices || []).some((d) => d.entry_id === w.entryId)));
      w.busy = null;
      w.done = { name: w.name, removed: true };
    } catch (err) {
      w.busy = null;
      w.error = err?.body?.message || err?.message || String(err);
    }
    this._render();
  },

  async _wizardWaitForRooms(ok) {
    for (let i = 0; i < 20; i += 1) {
      await this._refetchRooms();
      if (ok(this._rooms || [])) return;
      await new Promise((r) => setTimeout(r, 500));
    }
  },

  // House-prioriteit en het ruimte-maximum gaan met de backup naar de ruimte zelf (één
  // opslagplek, room_settings.py). Hier alleen nog het huismaximum, als dat nog niet was ingesteld.
  async _wizardApplyHouseMax(w) {
    if (w.kind !== "stage" && w.kind !== "electric_setpoint") return;
    if (!(Number(this._house?.max_power_watts) > 0) && Number(w.house_max) > 0) {
      await this._setHouse("max_power_watts", Number(w.house_max));
      if (Number(w.house_reserve) > 0) await this._setHouse("reserve_watts", Number(w.house_reserve));
    }
  },

  // De instellingen die de gekozen ruimte nu al heeft (room_settings.py), als daar al andere
  // apparaten staan; anders null (een nieuwe ruimte begint met wat de wizard kiest).
  _wizardRoomSettings(w) {
    if (!this._wizardRoomOthers(w).length) return null;
    return this._wizardRoom(w)?.settings || null;
  },

  // Na de stap Beginpunt: de waarden van het sjabloon worden de startwaarden van de
  // volgende stappen, zodat je ziet wat er wordt overgenomen en het nog kunt aanpassen.
  async _wizardLoadTemplate(w) {
    w.template = null;
    try {
      if (w.start === "copy") w.template = (await this._hass.callWS({ type: `${DOMAIN}/panel/export_settings`, entry_id: w.copyEntry })).backup;
      else if (w.start === "file") w.template = this._wizardTemplateFromFile(w);
    } catch (err) { w.error = err?.message || String(err); }
    const s = { ...(w.template?.settings || {}), ...roomOf(w.template) };
    const pick = (key, fallback) => (s[key] !== undefined && s[key] !== null ? s[key] : fallback);
    w.target = pick("target", 20);
    w.strategy = pick("strategy", "learning");
    w.intervention = w.template ? pick("intervention", 0) : 0;
    for (const key of ["power_high_watts", "power_low", "power_medium"]) w[key] = pick(key, "");
    // Het ruimte-maximum hoort bij een ruimte, niet bij een apparaat: alleen overnemen als het
    // sjabloon uit dezelfde ruimte komt.
    const templateRoom = w.start === "copy"
      ? (this._rooms || []).find((r) => (r.devices || []).some((d) => d.entry_id === w.copyEntry))?.name
      : w.template?.area_name;
    w.room_max_power_watts = templateRoom && templateRoom === this._wizardAreaName(w) ? pick("room_max_power_watts", "") : "";
    const roomLimit = this._wizardRoomLimit(w);
    if (roomLimit) w.room_max_power_watts = roomLimit;
    w.house_priority = pick("house_priority", 0);
    w.room_priority = pick("room_priority", 0);
    // Wat voor de hele ruimte geldt, komt van de ruimte zelf als daar al apparaten staan: het
    // doel (de ruimte deelt één doel) en de House-prioriteit (de ruimte schakelt als geheel terug).
    const room = this._wizardRoom(w);
    if (this._wizardRoomOthers(w).length && room?.target_temperature != null) w.target = room.target_temperature;
    if (this._wizardRoomStageIds(w).length && room?.house_priority != null) w.house_priority = room.house_priority;
    // De werkwijze, de interventiefactor en de kamersensoren zijn ook van de ruimte: staan
    // daar al apparaten, dan begint de wizard met wat de ruimte nu heeft.
    const roomNow = this._wizardRoomSettings(w);
    if (roomNow) {
      if (roomNow.strategy) w.strategy = roomNow.strategy;
      if (roomNow.intervention != null) w.intervention = roomNow.intervention;
    }
    w.sensors = (roomNow?.room_sensors || []).map((x) => x.entity_id);
    if (!roomNow && w.start === "file" && w.template?.heater_entity === w.sources[0]) {
      const used = new Set(this._wizardUsedSensors(w));
      w.sensors = (roomOf(w.template).room_sensors || []).map((x) => x.entity_id).filter((id) => this._hass?.states?.[id] && !used.has(id));
    }
    // Een back-up kent alle kranen van de zone en het vloer-icoon: neem die mee bij hetzelfde apparaat.
    if (w.start === "file" && w.template) {
      if (w.kind === "cv_zone" && w.sources.length === 1 && w.template.heater_entity === w.sources[0]) {
        const used = new Set((this._rooms || []).flatMap((r) => r.devices || []).map((d) => String(d.key || "").split(":")[1] || d.source));
        const free = (id) => id !== w.sources[0] && this._hass?.states?.[id] && !used.has(id);
        w.sources = [w.sources[0], ...(w.template.zone_entities || []).filter(free)];
      }
      if (w.template.floor_heating) w.floorHeating = true;
    }
    if (!canKeepLearned(w.template, w.sources[0], this._wizardAreaName(w))) w.keepLearned = false;
  },

  _wizardRoom(w) {
    return (this._rooms || []).find((r) => r.key === w.areaId) || null;
  },

  // De ANDERE apparaten in de gekozen ruimte (bij wijzigen telt het apparaat zelf niet mee).
  _wizardRoomOthers(w) {
    return (this._wizardRoom(w)?.devices || []).filter((d) => !w.entryId || d.entry_id !== w.entryId);
  },

  // De elektrische kachels die al in de gekozen ruimte staan (entry_ids).
  _wizardRoomStageIds(w) {
    return [...new Set(this._wizardRoomOthers(w).filter((d) => d.backend_kind === "stage" && d.entry_id).map((d) => d.entry_id))];
  },

  // De namen van wat er al in de gekozen ruimte staat, voor "overgenomen van ..." in de uitleg.
  _wizardRoomNames(w, stageOnly = false) {
    return [...new Set(this._wizardRoomOthers(w).filter((d) => !stageOnly || d.backend_kind === "stage").map((d) => d.name))].join(", ");
  },

  // Het ruimte-maximum dat de gekozen ruimte al heeft (van zijn elektrische kachels), of null.
  _wizardRoomLimit(w) {
    const ids = this._wizardRoomStageIds(w);
    return ids.map((id) => Number(this._deviceSettings[id]?.specs?.find((x) => x.key === "room_max_power_watts")?.value) || 0).find((v) => v > 0) || null;
  },

  async _wizardFinish() {
    const w = this._wizard;
    const say = (text) => { w.busy = text; this._render(); };
    // Wat deze poging al aanmaakte: gaat er daarna iets mis, dan gaat dat weer weg, zodat
    // er geen half ingesteld apparaat blijft staan en opnieuw proberen gewoon werkt (anders
    // zegt de volgende poging "Dit apparaat wordt al door VCC geregeld").
    let entryId = null;
    let newAreaId = null;
    w.error = null;  // de melding van een vorige, mislukte poging
    try {
      if (w.kind === "radiator") {
        // Een radiator zonder kraan: geen apparaat in HA of VCC, alleen de naam in de ruimte.
        say(t("Radiator toevoegen…"));
        const name = String(w.zoneName || "").trim();
        let areaId = w.areaId;
        if (areaId === "__new__") {
          areaId = (await this._hass.callWS({ type: "config/area_registry/create", name: w.newArea.trim() })).area_id;
          newAreaId = areaId;
        }
        const room = (this._rooms || []).find((r) => r.key === areaId);
        await this._setHouseRadiators(areaId, [...noValveRadiators(room, this._house?.radiators_no_valve, areaId), name]);
        const sensor = this._wizardRadiatorSensor(w);
        if (sensor) {
          await this._hass.callWS({ type: `${DOMAIN}/panel/set_house`, radiator_sensors: { [areaId]: sensor } });
          this._house = { ...(this._house || {}), radiator_sensors: { ...(this._house?.radiator_sensors || {}), [areaId]: sensor } };
        }
        this._areas = (await this._hass.callWS({ type: "config/area_registry/list" })) || this._areas;
        // Meteen de ruimtelijst verversen: een ruimte met alleen deze radiator staat er anders nog niet in.
        await this._refetchRooms();
        w.busy = null;
        w.done = { name, area: this._wizardAreaName({ ...w, areaId }), areaId, noValve: true };
        this._render();
        return;
      }
      say(t("Apparaat aanmaken…"));
      const flowUrl = "config/config_entries/flow";
      const flow = await this._hass.callApi("POST", flowUrl, { handler: DOMAIN, show_advanced_options: false });
      await this._hass.callApi("POST", `${flowUrl}/${flow.flow_id}`, { backend_type: w.kind });
      // De naam uit het veld; leeg = de naam die Home Assistant aan de entity geeft.
      const haName = this._hass?.states?.[w.sources[0]]?.attributes?.friendly_name || "";
      // Elektrische thermostaat: de VCC-naam krijgt een eigen voorvoegsel, zodat hij niet botst met het
      // fysieke apparaat in Home Assistant (dezelfde naam gaf een entiteit met een achtervoegsel "_2").
      const typed = (w.deviceName || "").trim();
      const electricName = w.kind === "electric_setpoint" && (!typed || typed === haName) && haName ? `VCC ${haName}` : "";
      const deviceName = electricName || typed || haName;
      const done = await this._hass.callApi("POST", `${flowUrl}/${flow.flow_id}`,
        w.kind === "cv_zone" ? { zone_entities: w.sources, name: deviceName, floor_heating: !!w.floorHeating } : { heater_entity: w.sources[0], name: deviceName, floor_heating: !!w.floorHeating });
      if (done.type !== "create_entry") {
        throw new Error(done.reason === "already_configured" ? t("Dit apparaat wordt al door VCC geregeld.") : (done.reason || t("Aanmaken mislukt.")));
      }
      entryId = done.result?.entry_id || null;
      // Wachten tot VCC het nieuwe apparaat heeft opgestart.
      for (let i = 0; i < 40; i += 1) {
        try { await this._hass.callWS({ type: `${DOMAIN}/panel/settings`, entry_id: entryId }); break; }
        catch (err) { await new Promise((r) => setTimeout(r, 500)); }
      }
      say(t("In de ruimte zetten…"));
      let areaId = w.areaId;
      if (areaId === "__new__") {
        areaId = (await this._hass.callWS({ type: "config/area_registry/create", name: w.newArea.trim() })).area_id;
        newAreaId = areaId;
      }
      await this._hass.callWS({ type: `${DOMAIN}/panel/set_area`, entry_id: entryId, area_id: areaId });
      say(t("Instellingen toepassen…"));
      const template = w.template || (await this._hass.callWS({ type: `${DOMAIN}/panel/export_settings`, entry_id: entryId })).backup;
      // Leeg bij Vermogen op Hoog of het ruimte-maximum betekent "niet ingesteld" (0), niet
      // "neem het sjabloon over".
      // De ruimte-instellingen (prioriteit, ruimte-maximum, werkwijze, kamersensoren) gaan in het
      // ruimteblok van de backup naar de ruimte zelf; wat de wizard niet toont (Doorleren) houdt
      // de waarde die de ruimte al had.
      const roomNow = this._wizardRoomSettings(w);
      const sameDevice = w.start === "file" && template.heater_entity === w.sources[0];
      const others = this._wizardRoomOthers(w).length;
      const roomTarget = this._wizardRoom(w)?.target_temperature;
      const backup = buildBackup(template, { ...w, source: w.sources[0], name: null, isNew: true,
        power_high_watts: w.kind === "stage" || w.kind === "electric_setpoint" ? (w.power_high_watts === "" ? 0 : w.power_high_watts) : undefined,
        room_max_power_watts: w.kind === "stage" ? (w.room_max_power_watts === "" ? 0 : w.room_max_power_watts) : undefined,
        house_priority: w.kind === "stage" || w.kind === "electric_setpoint" ? Number(w.house_priority) || 0 : undefined,
        room_priority: Number(w.room_priority) || 0,
        sensorList: keptSensors(w.sensors, (roomNow || (sameDevice ? roomOf(template) : null))?.room_sensors),
        keepLearned: w.keepLearned && canKeepLearned(template, w.sources[0], this._wizardAreaName(w)) }, roomNow);
      await this._hass.callWS({ type: `${DOMAIN}/panel/import_settings`, entry_id: entryId, backup });
      await this._wizardApplyHouseMax(w);
      this._areas = (await this._hass.callWS({ type: "config/area_registry/list" })) || this._areas;
      // Het terugzetten herstart het apparaat: wachten tot het weer in de ruimtelijst staat,
      // anders opent "Naar de ruimte" een lijst van vóór de herstart.
      for (let i = 0; i < 20; i += 1) {
        await this._refetchRooms();
        if ((this._rooms || []).some((r) => (r.devices || []).some((d) => d.entry_id === entryId))) break;
        await new Promise((r) => setTimeout(r, 500));
      }
      if (others && Number(w.target) !== Number(roomTarget)) await this._wizardRoomTarget(entryId, w.target);
      w.busy = null;
      // Kraan koppelen (V37): de radiator zonder kraan verdwijnt uit de lijst van de ruimte.
      if (w.linkRadiator && w.linkRoom) {
        const linked = (this._rooms || []).find((r) => r.key === w.linkRoom);
        const shared = (this._house?.radiators_no_valve || {})[w.linkRoom] || [];
        if (shared.includes(w.linkRadiator)) await this._setHouseRadiators(w.linkRoom, shared.filter((n) => n !== w.linkRadiator));
        const own = linked?.settings?.radiators_no_valve || [];
        if (own.includes(w.linkRadiator)) await this._setRoomSetting(w.linkRoom, "radiators_no_valve", own.filter((n) => n !== w.linkRadiator));
      }
      w.done = { entryId, name: done.title || done.result?.title || w.sources[0], area: this._wizardAreaName(w) };
    } catch (err) {
      w.error = err?.body?.message || err?.message || String(err);
      if (entryId) {
        say(t("Ongedaan maken…"));
        try {
          await this._hass.callApi("DELETE", `config/config_entries/entry/${entryId}`);
          if (newAreaId) await this._hass.callWS({ type: "config/area_registry/delete", area_id: newAreaId }).catch(() => {});
          w.error = T`${w.error} Het apparaat is niet toegevoegd; wat al was aangemaakt is weer weg, dus opnieuw proberen kan.`;
        } catch (undoErr) {
          w.error = T`${w.error} Het half toegevoegde apparaat kon niet worden weggehaald: verwijder het bij Instellingen > Apparaten en diensten > Virtual Climate Controller.`;
        }
        await this._refetchRooms().catch(() => {});
      }
      w.busy = null;
    }
    this._render();
  },

  _wizardView() {
    const w = this._wizard;
    const states = this._hass?.states || {};
    const name = (id) => esc(states[id]?.attributes?.friendly_name || id);
    const steps = this._wizardSteps(w);
    const step = steps[w.step];
    const edit = w.mode === "edit";
    const STEP_NAMES = { kiezen: "Apparaat", apparaat: "Apparaat", ruimte: "Ruimte", beginpunt: "Beginpunt", vermogen: "Vermogen",
      temperatuur: "Temperatuur", regeling: "Regeling", controle: "Controle" };
    // Dezelfde namen als elders in het paneel (_deviceKindLabel), niet een eigen variant.
    const KIND_NAMES = { stage: "Elektrische kachel (standen)", setpoint: "CV-thermostaat", electric_setpoint: "Elektrische thermostaat (vloerverwarming)", cv_zone: "Radiatorkraan (één of meer)", radiator: "Radiator zonder kraan (alleen naam)" };
    // Eén zin per soort, zodat de keuze ook zonder kennis van de termen duidelijk is.
    const KIND_HINTS = { stage: "Een kachel met standen (laag, midden, hoog), zoals een Eurom.", setpoint: "Een thermostaat met alleen aan/uit en een doeltemperatuur.", electric_setpoint: "Een elektrische vloerverwarming met een eigen thermostaat.", cv_zone: "Een slimme radiatorkraan. VCC geeft hem de doeltemperatuur.", radiator: "Een radiator zonder kraan: VCC stuurt hem niet aan." };
    const head = edit
      ? `<h3>${t("Apparaat wijzigen")}</h3>
      <p class="sub">${t("Pas een apparaat aan dat VCC al regelt, of haal het uit VCC.")}</p>`
      : `<h3>${t("Apparaat toevoegen")}</h3>
      <p class="sub">${t("Voegt een kachel of kraan toe aan een ruimte en stelt hem in één keer goed in.")}</p>`;
    if (w.busy) return `<div class="card detail-frame"><div class="card">${head}<p>${esc(w.busy)}</p></div></div>`;
    if (w.done) {
      const area = w.done.area ? ` - ${esc(w.done.area)}` : "";
      const message = w.done.radiator ? T`Omgezet naar radiator zonder kraan: ${esc(w.done.name)}.` : w.done.removed ? T`Verwijderd uit VCC: ${esc(w.done.name)}.`
        : w.done.edited ? T`Opgeslagen: ${esc(w.done.name)}${area}.` : T`Toegevoegd: ${esc(w.done.name)}${area}.`;
      return `<div class="card detail-frame"><div class="card">${head}
        <p>${message}</p>
        ${w.done.removed || w.done.edited || w.done.radiator || w.done.noValve ? "" : `<p class="sub">${t("Laat je schema of Smart Heating Control voortaan de VCC-thermostaat sturen, niet het apparaat zelf.")}</p>`}
        <div class="wiz-buttons">
          ${w.done.removed ? "" : `<button type="button" class="btn-pill" data-wiz="cancel">${t("Sluiten")}</button>`}
          <button type="button" class="btn-pill" data-wiz="${w.done.removed ? "cancel" : "again"}">${w.done.removed ? t("Sluiten") : edit ? t("Nog een wijzigen") : t("Nog een toevoegen")}</button>
          ${w.done.removed ? "" : `<button type="button" class="btn-pill primary" data-wiz="goto">${t("Naar de ruimte")}</button>`}
        </div></div></div>`;
    }
    const radio = (field, value, label, note = "") => `<label class="wiz-choice"><input type="radio" name="wiz-${field}" data-wiz-field="${field}" value="${esc(value)}" ${w[field] === value ? "checked" : ""}> <span class="wiz-choice-text"><span>${label}</span>${note ? `<span class="muted">${note}</span>` : ""}</span></label>`;
    const check = (field, value, label, checked) => `<label class="wiz-choice"><input type="checkbox" data-wiz-field="${field}" value="${esc(value)}" ${checked ? "checked" : ""}> <span>${label}</span></label>`;
    const numberField = (key, label, unit, min, max, stepSize, placeholder = "", hint = "") => `<div class="card wfield"><div class="wlabel"><b>${label}</b></div>
        ${hint ? `<p class="sub">${hint}</p>` : ""}
        <input type="number" data-wiz-field="${key}" min="${min}" max="${max}" step="${stepSize}" value="${esc(w[key])}" placeholder="${esc(placeholder)}"> <span class="muted">${unit}</span></div>`;
    // Wat VCC al regelt: de bron van elk apparaat, en bij een CV-zone elke kraan (die staat
    // achter de ":" in de sleutel van zijn rij, zie panel_data.py's _device_rows).
    const usedSources = (this._rooms || []).flatMap((r) => (r.devices || []).flatMap((d) => [d.source, String(d.key || "").split(":")[1]])).filter(Boolean);
    let line = "";
    let body = "";
    if (step === "kiezen" && w.confirmDelete) {
      const room = this._wizardRoom(w);
      const others = this._wizardRoomOthers(w);
      return `<div class="card detail-frame"><div class="card wiz-body">${head}
        <div class="card wfield wiz-danger"><div class="wlabel"><b>${T`${esc(w.name)} uit VCC verwijderen?`}</b></div>
          <p>${t("VCC stopt met regelen en wist de instellingen, het geleerde en het regelpad van dit apparaat. Het apparaat zelf blijft in Home Assistant.")}</p>
          <p><b>${t("Het blijft in de stand waarin het nu staat. Zet een kachel eerst uit als hij niet meer moet verwarmen.")}</b></p>
          ${others.length ? `<p class="sub">${T`Wat ${esc(room?.name || "")} samen heeft geleerd blijft bewaard voor ${esc(this._wizardRoomNames(w))}.`}</p>` : ""}
          <p><b>${t("Dit is niet terug te draaien.")}</b> ${t("Download eerst een backup als je het later wilt terugzetten.")}</p>
          <div class="wiz-buttons">
            <button type="button" class="btn-pill" data-wiz="backup">${btnIcon("download")}${w.backupDone ? t("Backup gedownload ✓") : t("Backup downloaden")}</button>
          </div></div>
        ${w.error ? `<p class="wiz-error">${esc(w.error)}</p>` : ""}
        <div class="wiz-buttons">
          <button type="button" class="btn-pill" data-wiz="nodelete">${t("Niet verwijderen")}</button>
          <button type="button" class="btn-pill danger" data-wiz="delete">${btnIcon("trash")}${t("Ja, verwijderen")}</button>
        </div></div></div>`;
    }
    if (step === "kiezen" && w.confirmRadiator) {
      return `<div class="card detail-frame"><div class="card wiz-body">${head}
        <div class="card wfield wiz-danger"><div class="wlabel"><b>${T`${esc(w.name)} omzetten naar een radiator zonder kraan?`}</b></div>
          <p>${t("VCC stopt met regelen en wist de instellingen, het geleerde en het regelpad van dit apparaat. In de ruimte blijft een radiator zonder kraan met deze naam staan.")}</p>
          <p><b>${t("Dit is niet terug te draaien.")}</b> ${t("Download eerst een backup als je het later wilt terugzetten.")}</p>
          <div class="wiz-buttons">
            <button type="button" class="btn-pill" data-wiz="backup">${btnIcon("download")}${w.backupDone ? t("Backup gedownload ✓") : t("Backup downloaden")}</button>
          </div></div>
        ${w.error ? `<p class="wiz-error">${esc(w.error)}</p>` : ""}
        <div class="wiz-buttons">
          <button type="button" class="btn-pill" data-wiz="noradiator">${t("Niet omzetten")}</button>
          <button type="button" class="btn-pill danger" data-wiz="toradiator">${btnIcon("trash")}${t("Ja, omzetten")}</button>
        </div></div></div>`;
    }
    // Huismaximum en reserve: bij elke elektrische soort (kachel en thermostaat).
    const houseFields = () => {
      const max = Number(this._house?.max_power_watts) || 0;
      return max > 0
          ? `<div class="card wfield"><div class="wlabel"><b>${t("Huismaximum")}</b></div><p class="sub">${t("Al ingesteld; wijzigen kan bij Huis > Instellingen.")}</p><b>${esc(max)} W</b>${Number(this._house?.reserve_watts) > 0 ? `<p class="sub">${t("Reserve")}: ${esc(this._house.reserve_watts)} W</p>` : ""}</div>`
          : numberField("house_max", `${t("Huismaximum")} *`, "W", 0, 50000, 100, "", t("Wat de hele huisaansluiting mag leveren. Bijvoorbeeld 3 × 25 A × 230 V = 17250 W."))
            + numberField("house_reserve", t("Reserve"), "W", 0, 50000, 100, "0", t("Zoveel houdt VCC vrij onder het huismaximum, voor pieken van bijvoorbeeld een waterkoker of wasmachine. Leeg: geen reserve."));
    };
    if (step === "kiezen") {
      line = t("Kies het apparaat. Daarna loop je dezelfde stappen door als bij toevoegen, met de huidige waarden al ingevuld.");
      const byEntry = new Map();
      for (const r of this._rooms || []) {
        for (const d of r.devices || []) {
          if (!d.entry_id) continue;
          const seen = byEntry.get(d.entry_id);
          if (seen) seen.name = `${seen.name}, ${d.name}`;  // een zone met meer kranen
          else byEntry.set(d.entry_id, { ...d, room: r.name });
        }
      }
      const devices = [...byEntry.values()].sort((a, b) => `${a.room} ${a.name}`.localeCompare(`${b.room} ${b.name}`));
      body = `<div class="grid wfields">
        <div class="card wfield"><div class="wlabel"><b>${t("Apparaat")}</b></div>
          <select data-wiz-field="entryId"><option value="">${t("Kies…")}</option>${devices.map((d) => `<option value="${esc(d.entry_id)}" ${w.entryId === d.entry_id ? "selected" : ""}>${esc(d.name)} (${esc(d.room)})</option>`).join("")}</select>
          ${w.entryId ? `<p class="sub">${esc(t(KIND_NAMES[w.kind]))} · ${w.sources.map(name).join(", ")}</p>` : ""}</div>
        ${w.entryId && w.kind !== "radiator" ? `<div class="card wfield"><div class="wlabel"><b>${t("Vloerverwarming")}</b></div>
          <p class="sub">${t("Alleen een icoon met warmtestralen op de apparaatkaart. Geen invloed op de regeling.")}</p>
          <div class="wiz-list">${check("floorHeating", "1", t("Vloerverwarming (icoon met warmtestralen)"), w.floorHeating)}</div></div>` : ""}
        ${w.entryId ? `<div class="card wfield"><div class="wlabel"><b>${t("Verwijderen")}</b></div>
          <p class="sub">${t("Haalt het apparaat uit VCC. Het apparaat zelf blijft in Home Assistant.")}</p>
          <button type="button" class="btn-pill danger" data-wiz="askdelete">${btnIcon("trash")}${t("Uit VCC verwijderen…")}</button></div>` : ""}
        ${w.entryId && w.kind === "setpoint" ? `<div class="card wfield"><div class="wlabel"><b>${t("Omzetten naar radiator zonder kraan")}</b></div>
          <p class="sub">${t("Maakt er een radiator zonder kraan van in dezelfde ruimte. Het apparaat verdwijnt uit VCC, net als bij verwijderen.")}</p>
          <button type="button" class="btn-pill danger" data-wiz="askradiator">${t("Omzetten naar radiator zonder kraan…")}</button></div>` : ""}</div>`;
    } else if (step === "apparaat") {
      line = w.kind === "radiator"
        ? t("Een radiator zonder kraan: VCC stuurt hem niet aan en toont hem alleen in het CV-netwerk. Geef hem een naam; daarna kies je de ruimte.")
        : t("Kies het soort apparaat en welk Home Assistant-apparaat VCC gaat regelen. Alleen wat bij de soort past staat erbij.");
      const { suggested, others } = w.kind === "radiator" ? { suggested: [], others: [] } : candidateEntities(w.kind, states, this._hass?.entities, usedSources);
      const list = suggested;
      // Naam van het apparaat (buffer 3): leeg = de naam uit Home Assistant. Een radiator zonder kraan heeft zijn eigen veld.
      const deviceNameField = w.kind === "radiator" ? "" : `<div class="wlabel"><b>${t("Naam")}</b></div><input type="text" data-wiz-field="deviceName" value="${esc(w.deviceName || "")}" placeholder="${w.kind === "electric_setpoint" ? t("Leeg = VCC + de naam uit Home Assistant") : t("Leeg = de naam uit Home Assistant")}">`;
      const picker = w.kind === "radiator" ? "" : w.kind === "cv_zone"
        ? `<div class="wiz-list">${list.map((id) => check("zone", id, name(id), w.sources.includes(id))).join("") || `<p class="sub">${t("Geen vrij apparaat van dit soort gevonden.")}</p>`}</div>`
        : `<select data-wiz-field="source"><option value="">${t("Kies…")}</option>${list.map((id) => `<option value="${esc(id)}" ${w.sources[0] === id ? "selected" : ""}>${name(id)}</option>`).join("")}</select>
           ${list.length ? "" : `<p class="sub">${t("Geen vrij apparaat van dit soort gevonden.")}</p>`}`;
      // Kraan koppelen (buffer 24-12, eigenaar: "dat was verhuist naar de wizard"): de radiatoren zonder kraan
      // die al in VCC staan, elk met de knop om er de kraan bij te koppelen (opent de wizard als CV-kraan).
      const linkable = this._noValveKeys().flatMap((key) => {
        const room = (this._rooms || []).find((r) => r.key === key);
        const roomName = room?.name || (this._areas || []).find((a) => a.area_id === key)?.name || key;
        return noValveRadiators(room, this._house?.radiators_no_valve, key).map((n) => ({ n, key, room: roomName }));
      });
      const linkCard = linkable.length
        ? `<div class="card wfield"><div class="wlabel"><b>${t("Radiator zonder kraan koppelen")}</b></div>
            <p class="sub">${t("Deze radiators staan al in VCC, maar zonder kraan. Klik bij de radiator op \"Kraan koppelen\"; de wizard opent dan als Radiatorkraan. Zit er een CV-thermostaat op, kies dan daarna bij Soort CV-thermostaat.")}</p>
            ${linkable.map((x) => `<div><button type="button" class="chip chip-action" data-radiator-link="${esc(x.n)}" data-room-key="${esc(x.key)}">${T`Kraan koppelen: ${esc(x.n)}`}</button> <span class="sub">${esc(x.room)}</span></div>`).join("")}</div>`
        : "";
      const convertNotice = w.linkRadiator && w.kind === "setpoint"
        ? `<div class="card wfield"><p>${T`Deze radiator zonder kraan (${esc(w.linkRadiator)}) wordt een CV-thermostaat. Zodra het apparaat is toegevoegd, verdwijnt de naam uit de ruimte.`}</p></div>`
        : "";
      body = `<div class="grid wfields">${convertNotice}${linkCard}
        <div class="card wfield"><div class="wlabel"><b>${t("Soort")}</b></div>${[...KINDS, "radiator"].map((k) => radio("kind", k, t(KIND_NAMES[k]), t(KIND_HINTS[k]))).join("")}</div>
        <div class="card wfield"><div class="wlabel"><b>${w.kind === "cv_zone" ? t("Kranen") : w.kind === "radiator" ? t("Radiator") : t("Apparaat")}</b></div>${picker}${deviceNameField}${w.kind === "radiator" ? "" : `<div class="wiz-list">${check("floorHeating", "1", t("Vloerverwarming (icoon met warmtestralen)"), w.floorHeating)}</div><p class="sub">${t("Verandert alleen het icoon in het paneel; de regeling blijft hetzelfde.")}</p>`}${w.kind === "radiator" ? `<div class="wlabel"><b>${t("Naam van de radiator")}</b></div><input type="text" data-wiz-field="zoneName" value="${esc(w.zoneName || "")}" placeholder="${t("Bijvoorbeeld: Erker")}"><p class="sub">${t("Zo heet de radiator in VCC. Hij krijgt geen kraan.")}</p>` : w.kind === "cv_zone" ? `<div class="wlabel" style="margin-top:10px"><b>${t("Naam")}</b></div><input type="text" data-wiz-field="zoneName" value="${esc(w.zoneName || "")}" placeholder="${t("Bijvoorbeeld: Erker")}"><p class="sub">${t("Zo heet de kraan in VCC. Leeg laten geeft de naam van de HA-entiteit.")}</p>` : ""}
        ${others.length ? `<details class="wiz-other"><summary class="sub">${t("Past niet bij deze soort")} (${others.length})</summary>${others.slice(0, 6).map((id) => `<div class="wiz-other-row"><span>${name(id)}</span>
          ${fittingKinds(states[id]).map((k) => `<button type="button" class="btn-pill" data-wiz="askind" data-kind="${k}" data-source="${esc(id)}">${T`Toevoegen als ${esc(t(KIND_NAMES[k]))}`}</button>`).join("")
            || `<span class="muted">${t("niet te regelen door VCC")}</span>`}</div>`).join("")}</details>` : ""}</div>${
          w.kind === "cv_zone" || w.kind === "setpoint" ? `<div class="card wfield wiz-chain"><div class="wlabel"><b>${t("Zo hangt het aan elkaar")}</b></div>
            <p class="sub">${t("VCC regelt de thermostaat of de kraan, niet de ketel. Daarvoor heb je een ketelthermostaat of SAT nodig.")}</p>
            <p class="sub">${t("Gebruik je SAT? Koppel dan de thermostaat of VCC-ruimte in de instellingen van SAT. Volgt SAT de thermostaat al, dan is er niets meer te doen. Een kraan zonder iets dat de ketel laat branden verwarmt niets.")}</p>
            <p class="sub">${t("De SAT-regeling kies je bij Huis → Instellingen; VCC gebruikt die alleen om te tonen.")}</p></div>` : ""}</div>`;
    } else if (step === "ruimte") {
      line = w.kind === "radiator" ? t("Kies de ruimte waar deze radiator hangt, of maak een nieuwe ruimte.") : t("Apparaten in dezelfde ruimte leren samen.");
      const areas = [...(this._areas || [])].sort((a, b) => a.name.localeCompare(b.name));
      const others = this._wizardRoomOthers(w);
      body = `<div class="card wfield"><div class="wlabel"><b>${t("Ruimte")}</b></div>
        <select data-wiz-field="areaId"><option value="">${t("Kies…")}</option>${areas.map((a) => `<option value="${esc(a.area_id)}" ${w.areaId === a.area_id ? "selected" : ""}>${esc(a.name)}</option>`).join("")}
          <option value="__new__" ${w.areaId === "__new__" ? "selected" : ""}>${t("Nieuwe ruimte…")}</option></select>
        ${w.areaId === "__new__" ? `<input type="text" data-wiz-field="newArea" value="${esc(w.newArea)}" placeholder="${t("Naam van de ruimte")}">` : ""}
        ${others.length ? `<p class="sub">${T`Hier staat al: ${esc([...new Set(others.map((d) => d.name))].join(", "))}.`}</p>` : ""}
        ${w.areaId === "__new__" ? `<p class="sub">${t("Een nieuwe ruimte wordt ook in Home Assistant aangemaakt.")}</p>` : ""}</div>`;
      // Zonder kraan valt er niets te regelen, maar met een sensor zie je wel de temperatuur en de historie.
      if (w.kind === "radiator" && w.areaId && !this._wizardRoomOthers(w).length) {
        const chosen = this._wizardRadiatorSensor(w);
        const { inRoom, others: rest } = roomSensorChoices(w.areaId === "__new__" ? null : w.areaId, states, this._hass?.entities, this._hass?.devices, []);
        const list = [...inRoom, ...rest].filter((id) => id.startsWith("sensor."));
        body += `<div class="card wfield"><div class="wlabel"><b>${t("Kamersensor")}</b></div>
          <select data-wiz-field="radiatorSensor"><option value="">${t("Geen sensor")}</option>${list.map((id) => `<option value="${esc(id)}" ${id === chosen ? "selected" : ""}>${esc(name(id))}</option>`).join("")}</select>
          <p class="sub">${t("Niet verplicht. Met een sensor zie je de temperatuur en de historie van deze ruimte.")}</p></div>`;
      }
    } else if (step === "beginpunt") {
      line = t("Neem instellingen over van een apparaat dat al goed loopt, of begin met de standaard.");
      const devices = (this._rooms || []).flatMap((r) => (r.devices || []).map((d) => ({ ...d, room: r.name })));
      // Alleen apparaten van hetzelfde soort: een kachel met standen en een CV-apparaat hebben
      // andere instellingen.
      const sameClass = (d) => (d.backend_kind === "stage") === (w.kind === "stage");
      const unique = [...new Map(devices.filter(sameClass).map((d) => [d.entry_id, d])).values()];
      const fileTemplate = this._wizardTemplateFromFile(w);
      const keep = canKeepLearned(fileTemplate, w.sources[0], this._wizardAreaName(w));
      body = `<div class="card wfield"><div class="wlabel"><b>${t("Beginpunt")}</b></div>
        ${radio("start", "default", t("Standaard"), t("veilig begin, VCC leert eerst mee"))}
        ${radio("start", "copy", t("Kopie van een apparaat"), t("zelfde soort apparaat werkt het best"))}
        ${w.start === "copy" ? `<select data-wiz-field="copyEntry"><option value="">${t("Kies…")}</option>${unique.map((d) => `<option value="${esc(d.entry_id)}" ${w.copyEntry === d.entry_id ? "selected" : ""}>${esc(d.name)} (${esc(d.room)})</option>`).join("")}</select>` : ""}
        ${radio("start", "file", t("Uit een backupbestand"), t("een backup van één apparaat of van het hele systeem"))}
        ${w.start === "file" ? `<input type="file" accept="application/json" data-wiz-field="file">
          ${w.fileTemplates?.length > 1 ? `<select data-wiz-field="fileIndex">${w.fileTemplates.map((x, i) => `<option value="${i}" ${w.fileIndex === i ? "selected" : ""}>${esc(x.label)}</option>`).join("")}</select>` : ""}
          ${w.fileTemplates?.length === 1 ? `<p class="sub">${esc(w.fileTemplates[0].label)}</p>` : ""}
          ${keep ? check("keepLearned", "1", t("Geleerde waarden meenemen (zelfde apparaat, zelfde ruimte)"), w.keepLearned) : ""}` : ""}</div>`;
    } else if (step === "vermogen" && w.kind === "electric_setpoint") {
      line = t("Verplicht: het vermogen telt mee in de huisgrens, net als een kachel. VCC meet het niet zelf.");
      body = `<div class="grid wfields">
        ${numberField("power_high_watts", `${t("Vast vermogen als hij aan staat (geen standen)")} *`, "W", 0, 5000, 50, "", t("Wat de vloerverwarming trekt als hij aan staat (typeplaatje of de meterkast). Hij kent geen standen: aan is altijd dit vermogen. Hiermee telt hij mee in het huismaximum."))}
        ${numberField("house_priority", t("Huis-prioriteit"), "", 0, 9, 1, "", t("Volgorde waarin dit apparaat uitgaat als de huisaansluiting vol raakt: een lager nummer houdt zijn vermogen het langst."))}
        ${houseFields()}</div>`;
    } else if (step === "vermogen") {
      line = t("Verplicht: hiermee voorkomt VCC dat een groep of de huisaansluiting overbelast raakt. Kijk op het typeplaatje van de kachel en in de meterkast.");
      const houseMax = Number(this._house?.max_power_watts) || 0;
      const roomLimit = this._wizardRoomLimit(w);
      body = `<div class="grid wfields">
        ${numberField("power_high_watts", `${t("Vermogen op Hoog")} *`, "W", 0, 5000, 50, "", t("Wat de kachel op de hoogste stand trekt (typeplaatje), maximaal 5000 W."))}
        ${numberField("room_max_power_watts", `${t("Maximum van de ruimte")} *`, "W", 0, 10000, 100, "",
          roomLimit ? T`Overgenomen van de ruimte (${esc(this._wizardRoomNames(w, true))}). Een wijziging geldt voor alle kachels hier.` : t("Wat de groep of zekering van deze ruimte mag leveren, voor alle kachels samen. Bijvoorbeeld 16 A × 230 V = 3680 W."))}
        ${houseFields()}
        ${numberField("power_low", t("Laag, deel van Hoog"), "%", 5, 95, 1, "40", t("Leeg laten = 40%."))}
        ${numberField("power_medium", t("Midden, deel van Hoog"), "%", 5, 95, 1, "60", t("Leeg laten = 60%."))}</div>`;
      const sum = roomPowerNotice(w, this._wizardRoomStageIds(w).map((id) => ({
        name: this._wizardRoomOthers(w).find((d) => d.entry_id === id)?.name || id,
        watts: Number(this._deviceSettings[id]?.specs?.find((x) => x.key === "power_high_watts")?.value) || 0,
      })));
      if (sum) {
        body += noticeBox(t("Ruimte-maximum wordt overschreden"), [T`Samen met ${esc(sum.others.map((o) => `${o.name} (${o.watts} W)`).join(", "))} komt deze ruimte op ${esc(sum.total)} W, boven het maximum van ${esc(sum.room)} W. Dat mag: willen ze tegelijk, dan verdeelt de Ruimteprioriteit het vermogen en blijft de groep onder het maximum.`], t("Waar: Ruimte-maximum vermogen (W) in de ruimte-instellingen."));
      }
    } else if (step === "temperatuur") {
      line = t("Een kamersensor maakt de regeling nauwkeuriger. Zonder sensor gebruikt VCC de meting van het apparaat. Alleen sensoren in deze ruimte (of zonder ruimte) zijn te kiezen.");
      // Een sensor van een apparaat in dezelfde ruimte mag ook (de ruimte heeft één lijst, V13/V23).
      const used = this._wizardUsedSensors(w);
      const { inRoom, others } = roomSensorChoices(w.areaId === "__new__" ? null : w.areaId, states, this._hass?.entities, this._hass?.devices, used);
      const list = [...new Set([...(w.showAll ? [...inRoom, ...others] : inRoom), ...w.sensors.filter((id) => states[id])])];
      body = `<div class="card wfield"><div class="wlabel"><b>${t("Kamersensoren")}</b></div><div class="wiz-list">${list.map((id) => check("sensor", id, `${name(id)} <span class="muted">${esc(states[id]?.state ?? "")}${esc(states[id]?.attributes?.unit_of_measurement ?? "")}</span>`, w.sensors.includes(id))).join("")
          || `<p class="sub">${t("Geen temperatuursensor in deze ruimte gevonden.")}</p>`}</div>
        ${others.length ? check("showAll", "1", t("Toon ook sensoren zonder ruimte"), w.showAll) : ""}</div>`;
    } else if (step === "regeling") {
      line = edit ? t("Hoe VCC dit apparaat regelt. Een hogere ingrijpfactor laat het geleerde meer meesturen.")
        : t("Begin veilig: op 0% regelt VCC met vaste drempels en leert op de achtergrond. Het geleerde stuurt nog niet mee.");
      body = `<div class="grid wfields">
        ${numberField("target", t("Doeltemperatuur"), "°C", ...this._wizardTargetRange(w), 0.5, "", this._wizardRoomOthers(w).length
          ? T`Overgenomen van de ruimte (${esc(this._wizardRoomNames(w))}). Een wijziging geldt voor de hele ruimte.`
          : t("Geldt voor de hele ruimte."))}
        <div class="card wfield"><div class="wlabel"><b>${t("Werkwijze")}</b></div>
          <p class="sub">${t("Lerend kijkt vooruit op basis van wat de ruimte nodig had; de band schakelt op vaste drempels.")}</p>
          <select data-wiz-field="strategy">
            <option value="learning" ${w.strategy === "learning" ? "selected" : ""}>${t("Lerende regeling")} (${t("aanbevolen")})</option>
            <option value="band" ${w.strategy === "band" ? "selected" : ""}>${t("Bandregeling")}</option></select></div>
        ${numberField("intervention", t("Ingrijpfactor"), "%", 0, 100, 5, "", t("Hoeveel het lerend advies meetelt. Verhoog dit pas als VCC een paar dagen heeft meegekeken.") + interventionTable(w.intervention))}
        ${w.kind === "stage" ? numberField("house_priority", t("Huisprioriteit"), "", 0, 9, 1, "", this._wizardRoomStageIds(w).length
          ? T`Overgenomen van de ruimte (${esc(this._wizardRoomNames(w, true))}). Een wijziging geldt voor alle kachels hier.`
          : t("Volgorde waarin kachels terugschakelen als de huisaansluiting vol raakt: een lager nummer houdt zijn vermogen het langst.")) : ""}
        ${this._wizardRoomOthers(w).length ? numberField("room_priority", t("Ruimteprioriteit"), "", 0, 9, 1, "",
          T`Volgorde tussen de apparaten in deze ruimte (nu: ${esc(this._wizardRoomNames(w))}): een lager nummer levert eerst.`) : ""}
        ${edit ? "" : `<div class="card wfield"><div class="wiz-list">${check("startOn", "1", t("Direct aanzetten (verwarmen naar het doel)"), w.startOn)}</div>
          <p class="sub">${t("Uit laat het apparaat staan tot je het aanzet; VCC toont dat dan als waarschuwing op de apparaatkaart.")}</p></div>`}</div>`;
    } else if (step === "controle" && w.kind === "radiator") {
      line = t("Klopt alles? Dan zet VCC de radiator in de ruimte.");
      const row = (label, value) => `<div class="detail-row"><span>${label}</span><b>${value}</b></div>`;
      body = `<div class="card wfield"><div class="wlabel"><b>${t("Samenvatting")}</b></div>
        ${row(t("Soort"), esc(t(KIND_NAMES.radiator)))}
        ${row(t("Naam"), esc(String(w.zoneName || "").trim()))}
        ${row(t("Ruimte"), esc(this._wizardAreaName(w) || ""))}
        ${this._wizardRadiatorSensor(w) ? row(t("Kamersensor"), esc(states[this._wizardRadiatorSensor(w)]?.attributes?.friendly_name || this._wizardRadiatorSensor(w))) : ""}</div>`;
    } else if (step === "controle") {
      line = edit ? t("Klopt alles? Dan slaat VCC de wijzigingen op.") : t("Klopt alles? Dan voegt VCC het apparaat toe.");
      const startLabel = w.start === "copy"
        ? T`Kopie van ${esc(((this._rooms || []).flatMap((r) => r.devices || []).find((d) => d.entry_id === w.copyEntry))?.name || "")}`
        : w.start === "file" ? T`Backup: ${esc(this._wizardTemplateFromFile(w) ? w.fileTemplates[w.fileIndex].label : "")}` : t("Standaard");
      const row = (label, value) => `<div class="detail-row"><span>${label}</span><b>${value}</b></div>`;
      body = `<div class="card wfield"><div class="wlabel"><b>${t("Samenvatting")}</b></div>
        ${row(t("Soort"), esc(t(KIND_NAMES[w.kind])))}
        ${row(w.kind === "cv_zone" ? t("Kranen") : t("Apparaat"), w.sources.map(name).join(", "))}
        ${row(t("Ruimte"), esc(this._wizardAreaName(w) || ""))}
        ${edit ? "" : row(t("Beginpunt"), startLabel)}
        ${w.keepLearned ? row(t("Geleerde waarden"), t("meenemen")) : ""}
        ${edit ? "" : row(t("Direct aanzetten"), w.startOn ? t("Aan") : t("Uit"))}
        ${w.kind === "stage" || w.kind === "electric_setpoint" ? row(t("Vermogen op Hoog"), `${esc(w.power_high_watts)} W`) : ""}
        ${w.kind === "stage" ? row(t("Maximum van de ruimte"), `${esc(w.room_max_power_watts)} W`) : ""}
        ${w.kind === "stage" || w.kind === "electric_setpoint" ? row(t("Huismaximum"), `${esc(Number(this._house?.max_power_watts) || w.house_max)} W`) : ""}
        ${(w.kind === "stage" || w.kind === "electric_setpoint") && Number(this._house?.max_power_watts ? this._house?.reserve_watts : w.house_reserve) > 0 ? row(t("Reserve"), `${esc(Number(this._house?.max_power_watts ? this._house.reserve_watts : w.house_reserve))} W`) : ""}
        ${row(t("Kamersensoren"), w.sensors.length ? w.sensors.map(name).join(", ") : t("geen - meting van het apparaat"))}
        ${row(t("Doeltemperatuur"), `${esc(w.target)} °C`)}
        ${row(t("Werkwijze"), esc(t(w.strategy === "band" ? "Bandregeling" : "Lerende regeling")))}
        ${row(t("Ingrijpfactor"), `${esc(w.intervention)}%`)}
        ${w.kind === "stage" ? row(t("Huisprioriteit"), esc(w.house_priority)) : ""}
        ${this._wizardRoomOthers(w).length ? row(t("Ruimteprioriteit"), esc(w.room_priority)) : ""}</div>`;
    }
    const pills = steps.map((x, i) => `<span class="wiz-step${i === w.step ? " active" : i < w.step ? " done" : ""}">${i + 1}. ${t(STEP_NAMES[x])}</span>`).join("");
    const last = w.step === steps.length - 1;
    const blocked = last ? steps.map((x) => this._wizardBlocked(w, x)).find(Boolean) : this._wizardBlocked(w, step);
    return `<div class="card detail-frame"><div class="card wiz-body">${head}
        <div class="wiz-steps">${pills}</div>
        <p class="sub wiz-line">${line}</p>
        ${body}
        ${w.error ? `<p class="wiz-error">${esc(w.error)}</p>` : ""}
        ${blocked && blocked !== w.error ? `<p class="sub wiz-why">${esc(blocked)}</p>` : ""}
        <div class="wiz-buttons">
          <button type="button" class="btn-pill" data-wiz="cancel">${t("Annuleren")}</button>
          ${w.step > 0 ? `<button type="button" class="btn-pill" data-wiz="back">${t("Terug")}</button>` : ""}
          <button type="button" class="btn-pill primary" data-wiz="${last ? "finish" : "next"}" ${blocked ? "disabled" : ""}>${last ? (edit ? t("Opslaan") : t("Toevoegen")) : t("Volgende")}</button>
        </div></div></div>`;
  },

};
