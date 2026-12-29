// Pure tests for the new-device wizard (custom_components/.../frontend/vcc-wizard.js).
// Run with: node tests/js/test_vcc_wizard.mjs. All entity ids here are made up.
import assert from "node:assert/strict";
import {
  wizardSteps, candidateEntities, roomSensorChoices, templatesFromFile, canKeepLearned, buildBackup,
  deviceFits, wizardProblem, templateClass, editSteps, keptSensors, roomPowerNotice, roomOf,
  gatewayLeftOut,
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
  "climate.demo_heater": { state: "heat", attributes: { friendly_name: "Heater", fan_modes: ["low", "high"], temperature: 20 } },
  "climate.demo_valve": { state: "heat", attributes: { friendly_name: "Valve", temperature: 20 } },
  "climate.virtual_demo": { state: "heat", attributes: { friendly_name: "Virtual", fan_modes: ["low"] } },
  "climate.demo_used": { state: "heat", attributes: { friendly_name: "Used", fan_modes: ["low"] } },
  "climate.demo_sat": { attributes: { friendly_name: "SAT" } },
  "sensor.demo_room_t": { attributes: { device_class: "temperature", friendly_name: "Room T" } },
  "sensor.demo_hall_t": { attributes: { device_class: "temperature", friendly_name: "Hall T" } },
  "sensor.demo_humidity": { attributes: { device_class: "humidity" } },
  "sensor.vcc_estimate": { attributes: { device_class: "temperature" } },
  "sensor.demo_sat_pid": { attributes: { device_class: "temperature" } },
  "sensor.demo_room_target_temperature": { attributes: { device_class: "temperature" } },
  "sensor.demo_outdoor_t": { attributes: { device_class: "temperature" } },
  "sensor.demo_loose_t": { attributes: { device_class: "temperature" } },
  "sensor.demo_boiler_flow_water_temperature": { attributes: { device_class: "temperature" } },
  "sensor.demo_gw_return": { attributes: { device_class: "temperature" } },
};
const entities = {
  "climate.virtual_demo": { platform: "virtual_climate_controller" },
  "climate.demo_sat": { platform: "sat" },
  "sensor.vcc_estimate": { platform: "virtual_climate_controller" },
  "sensor.demo_sat_pid": { platform: "sat" },
  "sensor.demo_room_t": { device_id: "dev1" },
  "sensor.demo_hall_t": { area_id: "hal" },
  "climate.demo_valve": { area_id: "hal" },
  "sensor.demo_gw_return": { platform: "opentherm_gw", translation_key: "return_water_temperature" },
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
  // others: only sensors without a room (demo_hall_t is in another room: never choosable);
  // also leaves out SAT's sensors, target, outdoor, flow and return temperatures
  assert.deepEqual(c.others, ["sensor.demo_loose_t"]);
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
  // The room's settings travel in their own "room" block (room_settings.py), not in settings/options.
  assert.deepEqual(b.room.room_sensors, [{ entity_id: "sensor.demo_room_t" }]);
  assert.equal(b.options.room_sensors, undefined);
  assert.equal(b.settings.target, 20);
  assert.equal(b.room.intervention, 0);
  assert.equal(b.settings.intervention, undefined);
  assert.equal(b.settings.power_high_watts, 2000);
  assert.equal(b.settings.power_low, 40, "an empty field keeps the template's value");
  assert.equal(b.room.strategy, "learning", "an older template's room values move into the room block");
  assert.equal(single.settings.target, 19, "the template itself is not changed");
  assert.deepEqual(buildBackup(single, { source: "climate.demo_heater", keepLearned: true }).learned, single.learned);
});

test("buildBackup: what the room already has counts, the wizard's own choices on top", () => {
  const roomNow = { intervention: 60, strategy: "band", keep_learning: false, house_priority: 2,
    room_max_power_watts: 3000, room_sensors: [{ entity_id: "sensor.demo_room_t", weight: 2 }] };
  const b = buildBackup(single, { source: "climate.new_heater", intervention: 60, keepLearned: false,
    sensorList: [{ entity_id: "sensor.demo_room_t", weight: 2 }] }, roomNow);
  assert.equal(b.room.keep_learning, false, "a room value the wizard does not show stays the room's");
  assert.equal(b.room.strategy, "band");
  assert.deepEqual(b.room.room_sensors, [{ entity_id: "sensor.demo_room_t", weight: 2 }]);
});

test("roomOf: the room block, or an older backup's room values from settings and options", () => {
  assert.deepEqual(roomOf({ room: { intervention: 5 } }), { intervention: 5 });
  assert.deepEqual(roomOf(single), { strategy: "learning", intervention: 40, room_sensors: [{ entity_id: "sensor.x" }] });
  assert.deepEqual(roomOf(null), {});
});

test("deviceFits: a heater with stages is never a thermostat or valve, and the other way round", () => {
  const heater = { state: "heat", attributes: { fan_modes: ["low", "high"], temperature: 20, supported_features: 9 } };
  const valve = { state: "heat", attributes: { temperature: 20, supported_features: 1 } };
  assert.ok(deviceFits("stage", heater) && !deviceFits("setpoint", heater) && !deviceFits("cv_zone", heater));
  assert.ok(!deviceFits("stage", valve) && deviceFits("setpoint", valve) && deviceFits("cv_zone", valve));
  assert.ok(!deviceFits("cv_zone", { state: "unavailable", attributes: {} }), "nothing to check when unreachable");
  assert.ok(!deviceFits("setpoint", { state: "off", attributes: {} }), "no target temperature: not a thermostat");
});

const ctx = { states, entities, devices, areaNames: ["Hal", "Woonkamer"], houseMax: 0, templateClass: null };
const base = { kind: "stage", sources: ["climate.demo_heater"], areaId: "woonkamer", newArea: "", start: "default",
  power_high_watts: 2000, room_max_power_watts: 3680, house_max: 17250, power_low: "", power_medium: "",
  sensors: [], target: 20, intervention: 0, house_priority: 0, room_priority: 0 };
const problem = (step, w, c = ctx) => wizardProblem(step, { ...base, ...w }, c)?.[0] ?? null;

test("wizardProblem: what cannot be, cannot be chosen", () => {
  assert.equal(problem("apparaat", {}), null);
  assert.match(problem("apparaat", { kind: "setpoint" }), /past niet/);
  assert.match(problem("apparaat", { sources: [] }), /Kies eerst/);
  assert.equal(problem("ruimte", { kind: "cv_zone", sources: ["climate.demo_valve"], areaId: "hal" }), null);
  assert.match(problem("ruimte", { kind: "cv_zone", sources: ["climate.demo_valve"], areaId: "woonkamer" }), /andere ruimte/);
  assert.match(problem("ruimte", { areaId: "__new__", newArea: " hal " }), /bestaat al/);
  assert.match(problem("beginpunt", { start: "copy", copyEntry: "x" }, { ...ctx, templateClass: "cv" }), /ander soort/);
  assert.equal(problem("beginpunt", { start: "copy", copyEntry: "x" }, { ...ctx, templateClass: "stage" }), null);
  assert.match(problem("temperatuur", { sensors: ["sensor.demo_hall_t"] }), /meet niet/);
  assert.equal(problem("temperatuur", { sensors: ["sensor.demo_room_t", "sensor.demo_loose_t"] }), null);
  assert.match(problem("regeling", { target: 40 }), /doeltemperatuur/);
  assert.match(problem("regeling", { house_priority: 1.5 }), /prioriteit/);
});

test("wizardProblem: power is required and must add up", () => {
  assert.equal(problem("vermogen", {}), null);
  assert.match(problem("vermogen", { power_high_watts: "" }), /Hoog/);
  assert.match(problem("vermogen", { room_max_power_watts: "" }), /ruimte/);
  assert.match(problem("vermogen", { house_max: "" }), /huismaximum/);
  assert.equal(problem("vermogen", { house_max: "" }, { ...ctx, houseMax: 17250 }), null);
  assert.match(problem("vermogen", { room_max_power_watts: 9000, house_max: 5000 }), /niet hoger/);
  assert.match(problem("vermogen", { house_reserve: 17250 }), /reserve/i);
  assert.match(problem("vermogen", { house_reserve: 14000 }), /huismaximum/);
  assert.match(problem("vermogen", { house_max: "" }, { ...ctx, houseMax: 5000, houseReserve: 2000 }), /niet hoger/);
  assert.match(problem("vermogen", { power_low: 70, power_medium: 60 }), /kleiner/);
  assert.match(problem("vermogen", { power_high_watts: 3000, room_max_power_watts: 2000 }), /maximum van de ruimte/);
});

test("templateClass: known kind, else from the device itself", () => {
  assert.equal(templateClass({ backend_kind: "cv_zone" }, states), "cv");
  assert.equal(templateClass({ heater_entity: "climate.demo_heater" }, states), "stage");
  assert.equal(templateClass({ heater_entity: "climate.gone" }, states), null);
});

test("editSteps: the device and its kind are fixed, so no device or starting-point step", () => {
  assert.deepEqual(editSteps("stage"), ["kiezen", "ruimte", "vermogen", "temperatuur", "regeling", "controle"]);
  assert.deepEqual(editSteps("cv_zone"), ["kiezen", "ruimte", "temperatuur", "regeling", "controle"]);
});

test("wizardProblem kiezen: a device must be chosen and its settings loaded", () => {
  assert.match(wizardProblem("kiezen", { sources: [] }, {})[0], /Kies eerst/);
  assert.match(wizardProblem("kiezen", { entryId: "e1", sources: [] }, {})[0], /niet te laden/);
  assert.equal(wizardProblem("kiezen", { entryId: "e1", template: {}, sources: [] }, {}), null);
});

test("keptSensors: a sensor that stays keeps its own weight and correction", () => {
  const existing = [{ entity_id: "sensor.a", weight: 2, correction: -0.5, include: false }, { entity_id: "sensor.b" }];
  const out = keptSensors(["sensor.a", "sensor.c"], existing);
  assert.deepEqual(out, [{ entity_id: "sensor.a", weight: 2, correction: -0.5, include: false }, { entity_id: "sensor.c" }]);
  out[0].weight = 9;
  assert.equal(existing[0].weight, 2);  // a copy, the original is untouched
  assert.deepEqual(keptSensors([], existing), []);
});

test("roomPowerNotice: the room's heaters together over the room maximum is a notice, not a block", () => {
  const w = { power_high_watts: 2000, room_max_power_watts: 3680 };
  assert.equal(roomPowerNotice(w, []), null, "alone in the room: nothing to add up");
  assert.equal(roomPowerNotice(w, [{ name: "Demo kachel", watts: 1500 }]), null, "3500 W fits");
  const over = roomPowerNotice(w, [{ name: "Demo kachel", watts: 2000 }, { name: "Nog een", watts: 0 }]);
  assert.deepEqual(over, { total: 4000, room: 3680, others: [{ name: "Demo kachel", watts: 2000 }] },
    "a heater without power set does not count");
  assert.equal(roomPowerNotice({ power_high_watts: "", room_max_power_watts: 3680 }, [{ name: "x", watts: 3000 }]), null);
  assert.equal(wizardProblem("vermogen", { ...w, house_max: 17250, power_low: "", power_medium: "" }, {}), null,
    "the step itself stays open");
});

test("OpenTherm Gateway: the thermostat is a CV-thermostaat only, DHW control and room valves never", () => {
  const gwStates = {
    "climate.demo_gw_thermostat": { state: "heat", attributes: { friendly_name: "OpenTherm Gateway Thermostat", supported_features: 1, temperature: 20 } },
    "climate.demo_gw_dhw": { state: "heat", attributes: { friendly_name: "OpenTherm Gateway DHW Control", supported_features: 1, temperature: 55 } },
    "climate.demo_valve2": { state: "heat", attributes: { friendly_name: "Valve", supported_features: 1, temperature: 20 } },
  };
  const gwEntities = {
    "climate.demo_gw_thermostat": { platform: "opentherm_gw" },
    "climate.demo_gw_dhw": { platform: "opentherm_gw" },
  };
  assert.ok(gatewayLeftOut("cv_zone", "climate.demo_gw_thermostat", gwEntities, gwStates));
  assert.ok(gatewayLeftOut("stage", "climate.demo_gw_thermostat", gwEntities, gwStates));
  assert.equal(gatewayLeftOut("setpoint", "climate.demo_gw_thermostat", gwEntities, gwStates), false);
  assert.ok(gatewayLeftOut("setpoint", "climate.demo_gw_dhw", gwEntities, gwStates));
  assert.ok(gatewayLeftOut("cv_zone", "climate.demo_gw_dhw", gwEntities, gwStates));
  const zone = candidateEntities("cv_zone", gwStates, gwEntities, []);
  assert.ok(![...zone.suggested, ...zone.others].some((id) => id.startsWith("climate.demo_gw_")), "not offered as a valve");
  const sp = candidateEntities("setpoint", gwStates, gwEntities, []);
  assert.ok(sp.suggested.includes("climate.demo_gw_thermostat") && !sp.suggested.includes("climate.demo_gw_dhw"));
});

console.log(`\n${passed} tests passed`);


// Radiator zonder kraan in de wizard (V37, 24-12): alleen een naam en een ruimte.
test("wizardSteps radiator: only apparaat, ruimte and controle", () => {
  assert.deepEqual(wizardSteps("radiator"), ["apparaat", "ruimte", "controle"]);
});

test("wizardProblem radiator: the name is required; any HA room or a new named room works", () => {
  const rad = { kind: "radiator", zoneName: "", sources: [], areaId: "", roomKeys: ["woonkamer"], noValveByRoom: { woonkamer: ["Erker"] } };
  assert.equal(wizardProblem("apparaat", rad, {})?.[0], "Geef de naam van de radiator.");
  const named = { ...rad, zoneName: "Hal radiator" };
  assert.equal(wizardProblem("apparaat", named, {}), null, "no 'kies een apparaat' for a radiator");
  assert.equal(wizardProblem("ruimte", { ...named, areaId: "" }, {})?.[0], "Kies de ruimte waar deze radiator hangt.");
  assert.equal(wizardProblem("ruimte", { ...named, areaId: "hal" }, { roomKeys: ["woonkamer"] }), null, "an HA room without a VCC device is fine");
  assert.equal(wizardProblem("ruimte", { ...named, areaId: "__new__", newArea: " " }, {})?.[0], "Geef de naam van de nieuwe ruimte.");
  assert.equal(wizardProblem("ruimte", { ...named, areaId: "__new__", newArea: "Zolder" }, {}), null);
  assert.equal(wizardProblem("ruimte", { ...named, areaId: "woonkamer" }, { roomKeys: ["woonkamer"], noValveByRoom: { woonkamer: ["hal radiator"] } })?.[0],
    "{} staat al in deze ruimte.");
  assert.equal(wizardProblem("ruimte", { ...named, areaId: "woonkamer" }, { roomKeys: ["woonkamer"], noValveByRoom: { woonkamer: ["Erker"] } }), null);
});
