// Pure tests for the new-device wizard (custom_components/.../frontend/vcc-wizard.js).
// Run with: node tests/js/test_vcc_wizard.mjs. All entity ids here are made up.
import assert from "node:assert/strict";
import {
  wizardSteps, candidateEntities, roomSensorChoices, templatesFromFile, canKeepLearned, buildBackup,
} from "../../custom_components/virtual_climate_controller/frontend/vcc-wizard.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

test("wizardSteps: only a heater with stages gets the power step", () => {
  assert.deepEqual(wizardSteps("stage"), ["apparaat", "ruimte", "beginpunt", "vermogen", "temperatuur", "regeling", "controle"]);
  assert.ok(!wizardSteps("cv_zone").includes("vermogen"));
  assert.ok(!wizardSteps("setpoint").includes("vermogen"));
});

const states = {
  "climate.demo_heater": { attributes: { friendly_name: "Heater", fan_modes: ["low", "high"] } },
  "climate.demo_valve": { attributes: { friendly_name: "Valve" } },
  "climate.virtual_demo": { attributes: { friendly_name: "Virtual", fan_modes: ["low"] } },
  "climate.demo_used": { attributes: { friendly_name: "Used", fan_modes: ["low"] } },
  "climate.demo_sat": { attributes: { friendly_name: "SAT" } },
  "sensor.demo_room_t": { attributes: { device_class: "temperature", friendly_name: "Room T" } },
  "sensor.demo_hall_t": { attributes: { device_class: "temperature", friendly_name: "Hall T" } },
  "sensor.demo_humidity": { attributes: { device_class: "humidity" } },
  "sensor.vcc_estimate": { attributes: { device_class: "temperature" } },
  "sensor.demo_sat_pid": { attributes: { device_class: "temperature" } },
  "sensor.demo_room_target_temperature": { attributes: { device_class: "temperature" } },
};
const entities = {
  "climate.virtual_demo": { platform: "virtual_climate_controller" },
  "climate.demo_sat": { platform: "sat" },
  "sensor.vcc_estimate": { platform: "virtual_climate_controller" },
  "sensor.demo_sat_pid": { platform: "sat" },
  "sensor.demo_room_t": { device_id: "dev1" },
  "sensor.demo_hall_t": { area_id: "hal" },
};
const devices = { dev1: { area_id: "woonkamer" } };

test("candidateEntities: never VCC's own or an already used one; fan modes decide what fits", () => {
  const stage = candidateEntities("stage", states, entities, ["climate.demo_used"]);
  assert.deepEqual(stage.suggested, ["climate.demo_heater"]);
  assert.deepEqual(stage.others, ["climate.demo_valve"]);
  const zone = candidateEntities("cv_zone", states, entities, []);
  assert.deepEqual(zone.suggested, ["climate.demo_valve"]);
  assert.ok(zone.others.includes("climate.demo_used") && !zone.others.includes("climate.virtual_demo"));
  assert.ok(![...zone.suggested, ...zone.others].includes("climate.demo_sat"), "SAT is a controller, not a device");
});

test("roomSensorChoices: temperature sensors in the room (own or via device) first, used and VCC's own left out", () => {
  const c = roomSensorChoices("woonkamer", states, entities, devices, []);
  assert.deepEqual(c.inRoom, ["sensor.demo_room_t"]);
  assert.deepEqual(c.others, ["sensor.demo_hall_t"]);  // also leaves out SAT's sensors and target temperatures
  assert.deepEqual(roomSensorChoices("woonkamer", states, entities, devices, ["sensor.demo_room_t"]).inRoom, []);
  assert.deepEqual(roomSensorChoices(null, states, entities, devices, []).inRoom, []);
});

const single = { backup_major: 1, name: "Old heater", heater_entity: "climate.demo_heater",
  options: { room_sensors: [{ entity_id: "sensor.x" }] }, house: { outdoor_weather: "weather.x" },
  settings: { target: 19, strategy: "learning", intervention: 40, power_low: 40 }, learned: { samples: 12, sums: {} } };

test("templatesFromFile: a single backup, a system backup per device, anything else nothing", () => {
  assert.deepEqual(templatesFromFile(single).map((x) => x.label), ["Old heater"]);
  const system = { system_major: 1, devices: [{ ...single, area_name: "Hal" }, { name: "x" }] };
  assert.deepEqual(templatesFromFile(system).map((x) => x.label), ["Old heater (Hal)"]);
  assert.deepEqual(templatesFromFile({ foo: 1 }), []);
  assert.deepEqual(templatesFromFile(null), []);
});

test("canKeepLearned: only the same device, and in the same room when the template knows its room", () => {
  assert.equal(canKeepLearned(single, "climate.demo_heater", "Hal"), true);
  assert.equal(canKeepLearned(single, "climate.other", "Hal"), false);
  assert.equal(canKeepLearned({ ...single, area_name: "Hal" }, "climate.demo_heater", "Keuken"), false);
  assert.equal(canKeepLearned({ ...single, area_name: "Hal" }, "climate.demo_heater", "Hal"), true);
  assert.equal(canKeepLearned({ ...single, learned: null }, "climate.demo_heater", "Hal"), false);
});

test("buildBackup: wizard choices win, learned only with the tick, the house is never touched", () => {
  const b = buildBackup({ ...single, area_name: "Hal", backend_kind: "stage" }, {
    source: "climate.new_heater", sensors: ["sensor.demo_room_t"], target: 20, intervention: 0, power_high_watts: 2000,
    power_low: "", keepLearned: false });
  assert.equal(b.heater_entity, "climate.new_heater");
  assert.equal(b.house, null);
  assert.equal(b.learned, undefined);
  assert.equal(b.area_name, undefined);
  assert.deepEqual(b.options.room_sensors, [{ entity_id: "sensor.demo_room_t" }]);
  assert.equal(b.settings.target, 20);
  assert.equal(b.settings.intervention, 0);
  assert.equal(b.settings.power_high_watts, 2000);
  assert.equal(b.settings.power_low, 40, "an empty field keeps the template's value");
  assert.equal(b.settings.strategy, "learning");
  assert.equal(single.settings.target, 19, "the template itself is not changed");
  assert.deepEqual(buildBackup(single, { source: "climate.demo_heater", keepLearned: true }).learned, single.learned);
});

console.log(`\n${passed} tests passed`);
