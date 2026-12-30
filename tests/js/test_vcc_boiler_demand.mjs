// A house with a boiler and electric heaters, without valves or CV thermostat: the boiler has demand too.
// Run with: node tests/js/test_vcc_boiler_demand.mjs
import assert from "node:assert/strict";

const { boilerHeatPoints, boilerSummary, houseChartSeries, houseChartSources } = await import("../../custom_components/virtual_climate_controller/frontend/vcc-house-charts.js");

const row = (s, lu, a = {}) => ({ s, lu, a });
assert.deepEqual(boilerHeatPoints([row("off", 1), row("on", 2), row("unavailable", 3)]).map((p) => p.v), [0, 100]);
// Flame while making hot water is not heating demand.
assert.deepEqual(boilerHeatPoints([], [row("on", 1), row("off", 5)], [row("off", 0), row("on", 2), row("off", 3)]).map((p) => p.v), [100, 0, 100, 0]);
assert.deepEqual(boilerHeatPoints([], [], [], [row("heat", 1, { hvac_action: "heating" }), row("heat", 2, { hvac_action: "idle" })]).map((p) => p.v), [100, 0]);

const house = { boiler: { ch_active: "binary_sensor.ch" } };
const rooms = [{ key: "a", devices: [{ backend_kind: "stage" }], demand_percent: 100 }];
const summary = boilerSummary(house, { "binary_sensor.ch": { state: "on" } }, rooms);
assert.equal(summary.heating, true);
assert.equal(summary.demand, null, "an electric room is not boiler demand");
const src = houseChartSources(house, rooms, {}, {});
assert.equal(src.ch, "binary_sensor.ch");
assert.deepEqual(houseChartSeries({ "binary_sensor.ch": [row("on", 1)] }, src).cv.map((p) => p.v), [100]);
// SAT following the thermostat is idle and then reports its minimum as setpoint: no flow target.
const sat = (action) => boilerSummary({ sat_climate: "climate.sat" },
  { "climate.sat": { state: "heat", attributes: { hvac_action: action, setpoint: 10 } } }, rooms).target;
assert.equal(sat("idle"), null);
assert.equal(sat("heating"), 10);
assert.equal(sat(undefined), 10);
console.log("ok - ketelvraag zonder kranen");
