// Pure tests for the radiators without a valve (V37, 24-12).
// Run with: node tests/js/test_vcc_radiator_zonder_kraan.mjs
import assert from "node:assert/strict";
import { noValveRadiators } from "../../custom_components/virtual_climate_controller/frontend/vcc-regelpad.js";

assert.deepEqual(noValveRadiators({ settings: { radiators_no_valve: ["Erker", "Hal radiator"] } }), ["Erker", "Hal radiator"]);
assert.deepEqual(noValveRadiators({ settings: {} }), []);
assert.deepEqual(noValveRadiators({ settings: { radiators_no_valve: "Erker" } }), [], "a string is not a list");
assert.deepEqual(noValveRadiators({ settings: { radiators_no_valve: ["", "Erker", 3] } }), ["Erker"]);
assert.deepEqual(noValveRadiators(undefined), []);
assert.deepEqual(noValveRadiators(null), []);
assert.deepEqual(noValveRadiators({ key: "hal", settings: { radiators_no_valve: ["Erker"] } }, { hal: ["Hal radiator", "Erker"] }), ["Erker", "Hal radiator"], "own and house list, no duplicates");
assert.deepEqual(noValveRadiators(undefined, { hal: ["Hal radiator"] }, "hal"), ["Hal radiator"], "an HA room without a VCC device");
assert.deepEqual(noValveRadiators(undefined, { hal: ["Hal radiator"] }), [], "without a key nothing is shared");
console.log("ok - radiators zonder kraan: alleen opgeslagen namen");
