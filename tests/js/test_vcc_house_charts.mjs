// Pure, DOM-free tests for the house chart helpers (custom_components/.../frontend/vcc-house-charts.js).
// Run with: node tests/js/test_vcc_house_charts.mjs. All entity ids here are made up.
import assert from "node:assert/strict";
import {
  numericPoints, meterRatePoints, gasIsMeter, roomDemandSensors, hotWaterTodayEntity,
  houseChartSources, sourceIds, houseChartSeries,
} from "../../custom_components/virtual_climate_controller/frontend/vcc-house-charts.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const row = (sec, s, a) => ({ lu: sec, s, ...(a ? { a } : {}) });

test("numericPoints drops unknown/unavailable instead of drawing them as 0", () => {
  const pts = numericPoints([row(0, "5"), row(60, "unavailable"), row(120, "unknown"), row(180, "6.5")]);
  assert.deepEqual(pts, [{ t: 0, v: 5 }, { t: 180000, v: 6.5 }]);
});

test("meterRatePoints turns a cumulative meter into m3/h steps", () => {
  // 0.1 m3 in 10 min = 0.6 m3/h, then nothing for 10 min
  const pts = meterRatePoints([{ t: 0, v: 100 }, { t: 600000, v: 100.1 }, { t: 1200000, v: 100.1 }]);
  assert.deepEqual(pts, [{ t: 0, v: 0.6 }, { t: 600000, v: 0 }, { t: 1200000, v: 0 }]);
});

test("meterRatePoints never goes negative on a meter reset, and skips too-short intervals", () => {
  const pts = meterRatePoints([{ t: 0, v: 100 }, { t: 10000, v: 100.5 }, { t: 600000, v: 100.1 }, { t: 1200000, v: 50 }, { t: 1800000, v: 50.2 }]);
  assert.ok(pts.every((p) => p.v >= 0));
  // the 10 s step is merged into the next interval: (100.1-100)/600 s
  assert.equal(pts[0].v, 0.6);
  // after the reset to 50, the next rate is from 50: 0.2 m3 in 10 min = 1.2 m3/h
  assert.ok(pts.some((p) => p.t === 1200000 && p.v === 1.2));
});

test("gasIsMeter tells a meter stand from a rate", () => {
  assert.equal(gasIsMeter({ unit_of_measurement: "m³", state_class: "total_increasing" }), true);
  assert.equal(gasIsMeter({ unit_of_measurement: "m³/h", state_class: "measurement" }), false);
  assert.equal(gasIsMeter({}), false);
});

const ENTITIES = {
  "sensor.a_requested_power_percent": { entity_id: "sensor.a_requested_power_percent", platform: "virtual_climate_controller", device_id: "dA" },
  "sensor.b_requested_power_percent": { entity_id: "sensor.b_requested_power_percent", platform: "virtual_climate_controller", device_id: "dB" },
  "sensor.house_tapwater_vandaag": { entity_id: "sensor.house_tapwater_vandaag", platform: "virtual_climate_controller", device_id: "dH" },
  "sensor.someone_else_requested_power_percent": { entity_id: "sensor.someone_else_requested_power_percent", platform: "other", device_id: "dX" },
};
const DEVICES = {
  dA: { config_entries: ["eA"] },
  dB: { config_entries: ["eB"] },
  dH: { config_entries: ["eA"], identifiers: [["virtual_climate_controller", "house"]] },
  dX: { config_entries: ["eC"] },
};
const ROOMS = [
  { key: "kamer1", name: "Kamer 1", devices: [{ entry_id: "eA" }] },
  { key: "kamer2", name: "Kamer 2", devices: [{ entry_id: "eZ" }, { entry_id: "eB" }] },
  { key: "kamer3", name: "Kamer 3", devices: [{ entry_id: "eC" }] },
];

test("roomDemandSensors finds each room's demand sensor through its device, not its name", () => {
  assert.deepEqual(roomDemandSensors(ROOMS, ENTITIES, DEVICES), [
    { room: "kamer1", name: "Kamer 1", entity_id: "sensor.a_requested_power_percent" },
    { room: "kamer2", name: "Kamer 2", entity_id: "sensor.b_requested_power_percent" },
  ]);
});

test("hotWaterTodayEntity is the VCC house device's sensor", () => {
  assert.equal(hotWaterTodayEntity(ENTITIES, DEVICES), "sensor.house_tapwater_vandaag");
  assert.equal(hotWaterTodayEntity({}, {}), null);
});

test("nothing coupled gives only VCC's own series to fetch", () => {
  const src = houseChartSources({}, [], {}, {});
  assert.deepEqual(sourceIds(src), []);
});

test("the weather goes first for outdoor, the outdoor sensor is the fallback", () => {
  const src = houseChartSources({ outdoor_weather: "weather.w", outdoor_sensor: "sensor.o" }, [], {}, {});
  const withWeather = houseChartSeries({ "weather.w": [row(0, "cloudy", { temperature: 4 })], "sensor.o": [row(0, "9")] }, src);
  assert.deepEqual(withWeather.outdoor, [{ t: 0, v: 4 }]);
  const noWeather = houseChartSeries({ "weather.w": [row(0, "cloudy", {})], "sensor.o": [row(0, "9")] }, src);
  assert.deepEqual(noWeather.outdoor, [{ t: 0, v: 9 }]);
});

test("a cumulative gas meter becomes a rate, a rate sensor stays as it is", () => {
  const src = houseChartSources({ gas_sensor: "sensor.g" }, [], {}, {});
  const meter = { unit_of_measurement: "m³", state_class: "total_increasing" };
  const asMeter = houseChartSeries({ "sensor.g": [row(0, "10", meter), row(600, "10.1", meter)] }, src);
  assert.equal(asMeter.gas[0].v, 0.6);
  const rate = { unit_of_measurement: "m³/h" };
  const asRate = houseChartSeries({ "sensor.g": [row(0, "0.4", rate)] }, src);
  assert.deepEqual(asRate.gas, [{ t: 0, v: 0.4 }]);
});

test("SAT's boiler setpoint comes from its attribute", () => {
  const src = houseChartSources({ sat_climate: "climate.sat" }, [], {}, {});
  const ser = houseChartSeries({ "climate.sat": [row(0, "heat", { setpoint: 48 }), row(60, "heat", { setpoint: null })] }, src);
  assert.deepEqual(ser.satSetpoint, [{ t: 0, v: 48 }]);
});

console.log(`\n${passed} tests passed`);
