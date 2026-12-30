// Huis-grafieken (bouwplan stap 4, 2026-12-22): welke HA-reeksen de Huis-pagina in zijn
// paneel Grafieken toont, en hoe die uit history/history_during_period worden gelezen.
// Puur en zonder DOM, zodat het los te testen is (tests/js/test_vcc_house_charts.mjs),
// net als vcc-pipes.js en vcc-sensors.js. Geen eigen opslag: alles komt uit HA's eigen
// geschiedenis van sensoren die bij Huis → Instellingen gekoppeld zijn, of die VCC al maakt.

const DOMAIN = "virtual_climate_controller";
// Zelfde ondergrens als core/gas_rate.py: een bijna-nul interval (snelle poll, een HA-herstart
// die de laatste stand opnieuw meldt) zou een wild debiet geven - liever geen debiet dan een fout.
import { noValveRadiators } from "./vcc-regelpad.js";

export const MIN_RATE_INTERVAL_S = 30;

const tsOf = (r) => ((r.lu ?? r.lc) != null ? (r.lu ?? r.lc) * 1000 : Date.parse(r.last_updated || r.last_changed));
const attrsOf = (r) => r.a || r.attributes || {};
const stateOf = (r) => r.s ?? r.state;

// De gekoppelde modulatiesensor is ofwel wat de ketel nu doet, ofwel de max-instelling (bij de
// OpenTherm Gateway "max_rel_modulation_level_setting"). In het laatste geval is de huidige
// modulatie die van SAT. Zonder sensor is SAT de enige bron.
export function boilerModulation(sensorId, states, satId) {
  const value = (v) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  const sensor = sensorId ? states?.[sensorId] : null;
  const isMax = /(^|[_ .])max/i.test(`${sensorId || ""} ${sensor?.attributes?.friendly_name || ""}`);
  const sat = value(states?.[satId]?.attributes?.relative_modulation_value);
  const own = value(sensor?.state);
  return isMax ? { actual: sat, max: own, isMax } : { actual: sensorId ? own : sat, max: null, isMax };
}

// Getallenreeks uit een lijst history-regels; pick(row) kiest de waarde (standaard de state).
// Onbekend/unavailable/geen getal valt weg in plaats van als 0 getekend te worden.
export function numericPoints(rows, pick = stateOf) {
  return (rows || [])
    .map((r) => ({ t: tsOf(r), v: pick(r) }))
    .filter((p) => p.v !== null && p.v !== undefined && p.v !== "" && Number.isFinite(Number(p.v)) && Number.isFinite(p.t))
    .map((p) => ({ t: p.t, v: Number(p.v) }));
}

// m³/h uit een cumulatieve gasmeterstand: tussen twee opeenvolgende standen het verschil per
// uur, als trap vanaf de eerste stand. Zelfde regels als core/gas_rate.py: een te kort interval
// wordt samengenomen met het volgende, en een meter die terugloopt (reset, vervanging) geeft
// geen negatief debiet maar begint opnieuw.
export function meterRatePoints(points, minIntervalS = MIN_RATE_INTERVAL_S) {
  const out = [];
  let prev = null;
  for (const p of points) {
    if (!prev) { prev = p; continue; }
    if (p.v < prev.v) { prev = p; continue; }
    const seconds = (p.t - prev.t) / 1000;
    if (seconds < minIntervalS) continue;
    out.push({ t: prev.t, v: Math.round(((p.v - prev.v) / seconds) * 3600 * 10000) / 10000 });
    prev = p;
  }
  // Na de laatste stand: nog geen nieuwe stand betekent nog geen verbruik gemeten.
  if (prev && out.length) out.push({ t: prev.t, v: 0 });
  return out;
}

// Is een gassensor een meterstand (m³, total/total_increasing) of al een debiet (m³/h)?
// Zelfde onderscheid als House._gas_rate in house.py.
export function gasIsMeter(attrs) {
  const unit = String(attrs?.unit_of_measurement || "").toLowerCase().replace("³", "3");
  const sc = attrs?.state_class;
  if (unit.includes("/h")) return false;
  return sc === "total" || sc === "total_increasing" || unit === "m3";
}

// Per ruimte de sensor "Requested power percent" van haar eerste VCC-apparaat: die is gelijk
// aan room.demand_percent (de ruimte deelt één geleerd model, zie room.py), en heeft wél een
// HA-geschiedenis. Gevonden via het HA-apparaat van die sensor en zijn config entry, niet via
// de entity-id (die hangt af van de naam en kan hernoemd zijn).
export function roomDemandSensors(rooms, hassEntities, hassDevices) {
  const byEntry = {};
  for (const e of Object.values(hassEntities || {})) {
    if (e.platform !== DOMAIN || !/requested_power_percent/.test(e.entity_id)) continue;
    const dev = hassDevices?.[e.device_id];
    for (const entry of dev?.config_entries || []) byEntry[entry] ??= e.entity_id;
  }
  const out = [];
  for (const room of rooms || []) {
    const entry = (room.devices || []).map((d) => d.entry_id).find((id) => id && byEntry[id]);
    if (entry) out.push({ room: room.key, name: room.name ?? room.key, entity_id: byEntry[entry] });
  }
  return out;
}

// De eigen VCC-sensor "Tapwater vandaag": op het apparaat met identifier (DOMAIN, "house").
export function hotWaterTodayEntity(hassEntities, hassDevices) {
  for (const e of Object.values(hassEntities || {})) {
    if (e.platform !== DOMAIN) continue;
    const dev = hassDevices?.[e.device_id];
    if ((dev?.identifiers || []).some(([d, id]) => d === DOMAIN && id === "house") && /tapwater|hot_water/.test(e.entity_id)) return e.entity_id;
  }
  return null;
}

// Alle entity-id's die de Huis-grafieken nodig hebben, met waar elk voor dient. Alleen wat
// gekoppeld is; niets gekoppeld geeft een lege lijst en het paneel zegt dat.
// The boiler's own demand over time (0 or 100): a house without valves or CV thermostat in VCC
// has one too. Best source first: "heating the radiators", else flame without hot water, else SAT.
export function boilerHeatPoints(chRows, flameRows, dhwRows, satRows) {
  const onOff = (rows) => numericPoints(rows, (r) => (stateOf(r) === "on" ? 100 : stateOf(r) === "off" ? 0 : null));
  if (chRows?.length) return onOff(chRows);
  if (flameRows?.length) {
    const flame = onOff(flameRows), dhw = onOff(dhwRows);
    const last = (points, t) => points.reduce((v, p) => (p.t <= t ? p.v : v), 0);
    return [...new Set([...flame, ...dhw].map((p) => p.t))].sort((a, b) => a - b)
      .filter((t) => flame.length && t >= flame[0].t)
      .map((t) => ({ t, v: last(flame, t) && !last(dhw, t) ? 100 : 0 }));
  }
  return numericPoints(satRows, (r) => {
    const action = attrsOf(r).hvac_action;
    return action == null ? null : action === "heating" ? 100 : 0;
  });
}

export function houseChartSources(house, rooms, hassEntities, hassDevices) {
  const h = house || {};
  const b = h.boiler || {};
  return {
    weather: h.outdoor_weather || null,
    outdoor: h.outdoor_sensor || null,
    p1: h.p1_power_sensor || null,
    gas: h.gas_sensor || null,
    supply: h.supply_temp_sensor || null,
    ret: h.return_temp_sensor || null,
    modulation: b.modulation || null,
    ch: b.ch_active || null,
    flame: b.flame || null,
    dhw: b.dhw_active || null,
    sat: h.sat_climate || null,
    flow: h.hot_water_flow_sensor || null,
    today: hotWaterTodayEntity(hassEntities, hassDevices),
    demand: roomDemandSensors(rooms, hassEntities, hassDevices),
  };
}

export function sourceIds(src) {
  const ids = [src.weather, src.outdoor, src.p1, src.gas, src.supply, src.ret, src.modulation, src.ch, src.flame, src.dhw, src.sat, src.flow, src.today, ...src.demand.map((d) => d.entity_id)];
  return [...new Set(ids.filter(Boolean))];
}

// De reeksen zelf, uit de history-respons (data[entity_id] = regels).
export function houseChartSeries(data, src) {
  const rows = (id) => (id ? data[id] || [] : []);
  // Buiten: het weer gaat voor, de buitensensor is de reserve - dezelfde volgorde als
  // VCC zelf aanhoudt (measuring.py).
  let outdoor = numericPoints(rows(src.weather), (r) => attrsOf(r).temperature);
  if (!outdoor.length) outdoor = numericPoints(rows(src.outdoor));
  const gasRows = rows(src.gas);
  const gasAttrs = gasRows.length ? attrsOf(gasRows[gasRows.length - 1]) : {};
  const gasRaw = numericPoints(gasRows);
  return {
    outdoor,
    cv: boilerHeatPoints(rows(src.ch), rows(src.flame), rows(src.dhw), rows(src.sat)),
    demand: src.demand.map((d) => ({ ...d, points: numericPoints(rows(d.entity_id)) })),
    p1: numericPoints(rows(src.p1)),
    gas: gasIsMeter(gasAttrs) ? meterRatePoints(gasRaw) : gasRaw,
    supply: numericPoints(rows(src.supply)),
    ret: numericPoints(rows(src.ret)),
    modulation: numericPoints(rows(src.modulation)),
    satSetpoint: numericPoints(rows(src.sat), (r) => attrsOf(r).setpoint),
    flow: numericPoints(rows(src.flow)),
    today: numericPoints(rows(src.today)),
  };
}

// Welke soorten verwarming dit huis heeft, zodat het paneel alleen laat zien wat er is
// (2026-12-22, op verzoek van de eigenaar: zonder CV geen CV-onderdelen, zonder elektrische
// kachels geen elektrische). CV telt als er een CV-thermostaat of radiatorkraan in VCC zit,
// of als er ketelsensoren (SAT, aanvoer/retour, OpenTherm) gekoppeld zijn. Tapwater en gas
// tellen ook als hun eigen sensor gekoppeld is, los van de CV (een elektrische boiler, of een
// gasmeter voor het fornuis). De instellingen blijven altijd compleet, zodat je een CV of
// sensor later kunt toevoegen.
export function houseHeatKinds(house, rooms) {
  const h = house || {};
  const devices = (rooms || []).flatMap((r) => r.devices || []);
  const boiler = Boolean(h.sat_climate || h.supply_temp_sensor || h.return_temp_sensor
    || Object.values(h.boiler || {}).some(Boolean));
  const cv = boiler || (rooms || []).some((r) => r.backend_kind === "setpoint")
    || devices.some((d) => d.backend_kind === "setpoint" || d.backend_kind === "cv_zone")
    || (rooms || []).some((r) => noValveRadiators(r, h.radiators_no_valve).length > 0);
  const electric = devices.some((d) => d.backend_kind === "stage" || d.backend_kind === "electric_setpoint");
  return {
    cv,
    electric,
    hotWater: cv || Boolean(h.hot_water_flow_sensor || h.water_meter_sensor),
    gas: cv || Boolean(h.gas_sensor),
  };
}

// CV-netwerk (2026-12-23, de eigenaar bij het koppelen van OpenTherm): alleen ruimtes met
// een CV-kraan of CV-thermostaat horen in het CV-netwerk, niet een ruimte met alleen een
// elektrische kachel.
const CV_KINDS = ["cv_zone", "setpoint"];
// Een ruimte met alleen radiatoren zonder kraan hoort er ook in (eigenaar, 2026-12-28).
// The heat a room asks of the boiler. Without a valve or CV thermostat that is nothing: the
// room's demand then belongs to an electric heater. null: a CV room that has no figure yet.
export function cvDemand(room) {
  if (!(room?.devices || []).some((d) => CV_KINDS.includes(d.backend_kind))) return 0;
  const demand = room.demand_percent == null ? NaN : Number(room.demand_percent);
  return Number.isFinite(demand) ? Math.max(0, Math.min(100, demand)) : null;
}

// A radiator without valve is warm when the boiler heats the house, whatever its room asks.
// boiler: boilerSummary. Unknown boiler: it follows the valve demand of its own room.
export function noValveWarmth(room, boiler) {
  const own = cvDemand(room) || 0;
  if (boiler?.heating === false) return { on: false, fraction: 0 };
  if (boiler?.heating === true) return { on: true, fraction: own || boiler.demand || 100 };
  return { on: own > 0, fraction: own };
}

export function cvRooms(rooms, noValveMap) {
  return (rooms || []).filter((r) => (r.devices || []).some((d) => CV_KINDS.includes(d.backend_kind))
    || noValveRadiators(r, noValveMap).length > 0);
}

// De ketel hoort bij het huis (OpenTherm op huisniveau), niet bij een CV-thermostaat in VCC:
// wat er bij Huis -> Instellingen gekoppeld is (SAT, ketelvelden, gas, aanvoer, retour)
// bepaalt of hij er is en wat hij toont. Een CV-thermostaat zonder die velden telt ook (die
// vraagt de ketel om warmte), maar is daarmee niet de ketel zelf: hij blijft een gewone ruimte.
// Alleen echte waarden, null waar niets bekend is (het paneel toont dan "–").
export function boilerSummary(house, states, rooms) {
  const h = house || {};
  const st = states || {};
  const cv = cvRooms(rooms);
  const thermostats = cv.flatMap((r) => (r.devices || []).filter((d) => d.backend_kind === "setpoint"));
  const configured = Boolean(h.sat_climate || h.gas_sensor || h.supply_temp_sensor || h.return_temp_sensor
    || Object.values(h.boiler || {}).some(Boolean));
  const sat = h.sat_climate ? st[h.sat_climate] : null;
  const binary = (id) => {
    const s = id ? st[id] : null;
    return s && (s.state === "on" || s.state === "off") ? s.state === "on" : null;
  };
  let on = binary(h.boiler?.flame);
  if (on == null) on = binary(h.boiler?.ch_active);
  if (on == null && sat && sat.attributes?.hvac_action) on = sat.attributes.hvac_action === "heating";
  if (on == null && thermostats.some((d) => d.heating_on != null)) on = thermostats.some((d) => d.heating_on === true);
  const demands = cv.filter((r) => (r.devices || []).some((d) => CV_KINDS.includes(d.backend_kind)))
    .map(cvDemand).filter((n) => n != null);
  const demand = demands.length ? Math.max(...demands) : null;
  if (on == null && demand != null) on = demand > 0;
  // Is the boiler heating the radiators? The flame alone can also be hot tap water.
  let heating = binary(h.boiler?.ch_active);
  if (heating == null) heating = on === true && binary(h.boiler?.dhw_active) === true ? false : on;
  const setpoint = Number(sat?.attributes?.setpoint);
  const modulationNow = boilerModulation(house?.boiler?.modulation, states, house?.sat_climate).actual ?? sat?.attributes?.relative_modulation_value;
  const modulationRaw = Number(modulationNow);
  return {
    present: configured || thermostats.length > 0,
    name: sat?.attributes?.friendly_name || null,
    on,
    heating,
    // SAT's setpoint says nothing while SAT does not drive the boiler (it then reports its minimum).
    target: Number.isFinite(setpoint) && !(sat.attributes.hvac_action && sat.attributes.hvac_action !== "heating") ? setpoint : null,
    modulation: Number.isFinite(modulationRaw) ? modulationRaw : null,
    demand,
    thermostats: [...new Set(thermostats.map((d) => d.climate_entity_id).filter(Boolean))],
  };
}
