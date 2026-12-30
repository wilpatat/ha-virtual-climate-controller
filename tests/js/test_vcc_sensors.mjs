// Pure, DOM-free tests for rankEntities (custom_components/.../frontend/vcc-sensors.js).
// Run with: node tests/js/test_vcc_sensors.mjs (no framework, same as test_vcc_pipes.mjs).
// All entity ids here are made up.
import assert from "node:assert/strict";
import { rankEntities, fitsField, SENSOR_FIELDS } from "../../custom_components/virtual_climate_controller/frontend/vcc-sensors.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const temp = (name) => ({ state: "20", attributes: { device_class: "temperature", unit_of_measurement: "°C", friendly_name: name } });
const STATES = {
  "sensor.demo_gw_return_water_temperature": temp("Demo gateway retour"),
  "sensor.demo_gw_boiler_flow_water_temperature": temp("Demo gateway aanvoer"),
  "sensor.woonkamer_temperatuur": temp("Woonkamer"),
  "sensor.kale_graden": { state: "5", attributes: { unit_of_measurement: "°C", friendly_name: "Zonder klasse" } },
  "sensor.meter_power": { state: "900", attributes: { device_class: "power", friendly_name: "Meter vermogen" } },
  "weather.zonder_temp": { state: "cloudy", attributes: { friendly_name: "A zonder temp" } },
  "weather.met_temp": { state: "cloudy", attributes: { friendly_name: "B met temp", temperature: 6 } },
};
const ENTITIES = {
  "sensor.demo_gw_return_water_temperature": { platform: "opentherm_gw", translation_key: "return_water_temperature" },
  "sensor.demo_gw_boiler_flow_water_temperature": { platform: "opentherm_gw", translation_key: "central_heating_temperature_n" },
  "sensor.meter_power": { platform: "dsmr" },
};

test("the integration's own key puts the right sensor on top, not the entity_id", () => {
  const r = rankEntities("return_temp_sensor", STATES, ENTITIES);
  assert.equal(r.suggested[0], "sensor.demo_gw_return_water_temperature");
  assert.ok(r.fitting.includes("sensor.woonkamer_temperatuur"));
});

test("a renamed entity is still found through the registry key", () => {
  const states = { "sensor.iets_heel_anders": temp("Iets anders") };
  const entities = { "sensor.iets_heel_anders": { platform: "opentherm_gw", translation_key: "return_water_temperature" } };
  assert.deepEqual(rankEntities("return_temp_sensor", states, entities).suggested, ["sensor.iets_heel_anders"]);
});

test("without a registry the name fragment still ranks it", () => {
  const r = rankEntities("supply_temp_sensor", STATES, undefined);
  assert.deepEqual(r.suggested, ["sensor.demo_gw_boiler_flow_water_temperature"]);
});

test("a sensor without the right device_class is only under 'others'", () => {
  const r = rankEntities("outdoor_sensor", STATES, ENTITIES);
  assert.ok(!r.suggested.includes("sensor.kale_graden") && !r.fitting.includes("sensor.kale_graden"));
  assert.ok(r.others.includes("sensor.kale_graden"));
  assert.ok(r.others.includes("sensor.meter_power"));
});

test("a power field never offers temperature sensors by default", () => {
  const r = rankEntities("p1_power_sensor", STATES, ENTITIES);
  assert.deepEqual([...r.suggested, ...r.fitting], ["sensor.meter_power"]);
});

test("the right integration alone is a tie-breaker, not a suggestion", () => {
  const states = { "sensor.b_pid": temp("B pid"), "sensor.a_kamer": temp("A kamer") };
  const entities = { "sensor.b_pid": { platform: "sat" } };
  const r = rankEntities("supply_temp_sensor", states, entities);
  assert.deepEqual(r.suggested, []);
  assert.deepEqual(r.fitting, ["sensor.b_pid", "sensor.a_kamer"]);
});

test("VCC's own entities are never offered", () => {
  const states = { "sensor.vcc_outdoor_temperature": temp("VCC Outdoor temperature") };
  const entities = { "sensor.vcc_outdoor_temperature": { platform: "virtual_climate_controller" } };
  const r = rankEntities("outdoor_sensor", states, entities);
  assert.deepEqual([...r.suggested, ...r.fitting, ...r.others], []);
});

test("a weather entity that gives a temperature is preferred", () => {
  const r = rankEntities("outdoor_weather", STATES, ENTITIES);
  assert.deepEqual(r.suggested, ["weather.met_temp"]);
  assert.deepEqual(r.fitting, ["weather.zonder_temp"]);
});

test("every field has a domain, and unknown fields throw", () => {
  for (const [k, rule] of Object.entries(SENSOR_FIELDS)) assert.ok(rule.domain, k);
  assert.throws(() => rankEntities("nope", STATES, ENTITIES));
});

test("modulation fits on its unit, since opentherm_gw gives it no device_class", () => {
  const states = {
    "sensor.demo_ketel_relative_modulation_level": { state: "40", attributes: { unit_of_measurement: "%", friendly_name: "Mod" } },
    "sensor.vochtigheid": { state: "55", attributes: { device_class: "humidity", unit_of_measurement: "%", friendly_name: "Vocht" } },
    "sensor.zonder_procent": { state: "3", attributes: { friendly_name: "Iets" } },
  };
  const entities = { "sensor.demo_ketel_relative_modulation_level": { platform: "opentherm_gw", translation_key: "relative_mod_level" } };
  const r = rankEntities("boiler_modulation", states, entities);
  assert.deepEqual(r.suggested, ["sensor.demo_ketel_relative_modulation_level"]);
  assert.deepEqual(r.fitting, ["sensor.vochtigheid"]);
  assert.deepEqual(r.others, ["sensor.zonder_procent"]);
});

test("boiler binary sensors only offer binary_sensors with the right class", () => {
  const states = {
    "binary_sensor.demo_ketel_flame": { state: "on", attributes: { device_class: "heat", friendly_name: "Vlam" } },
    "binary_sensor.deur": { state: "off", attributes: { device_class: "door", friendly_name: "Deur" } },
    "sensor.demo_ketel_flame_iets": temp("Geen binary"),
  };
  const r = rankEntities("boiler_flame", states, {});
  assert.deepEqual(r.suggested, ["binary_sensor.demo_ketel_flame"]);
  assert.deepEqual(r.others, ["binary_sensor.deur"]);
});

test("the SAT climate is recognised by its own attributes, not its name", () => {
  const states = {
    "climate.huis": { state: "heat", attributes: { heating_curve: 30, room_errors: {}, friendly_name: "Huis" } },
    "climate.kraan": { state: "heat", attributes: { friendly_name: "Kraan" } },
  };
  const r = rankEntities("sat_climate", states, {});
  assert.deepEqual(r.suggested, ["climate.huis"]);
  assert.deepEqual(r.fitting, ["climate.kraan"]);
});

console.log(`\n${passed} passed`);

test("a SAT gas sensor on the hot-water field is not a flow: the unit must be litres", () => {
  const states = {
    "sensor.sat_dhw_gas_consumption": { state: "1.2", attributes: { device_class: "volume_flow_rate", unit_of_measurement: "m\u00b3/h", friendly_name: "SAT DHW Gas Consumption" } },
    "sensor.tapwater_debiet": { state: "4.1", attributes: { device_class: "volume_flow_rate", unit_of_measurement: "L/min", friendly_name: "Tapwater debiet" } },
  };
  const entities = { "sensor.sat_dhw_gas_consumption": { platform: "sat" } };
  const r = rankEntities("hot_water_flow_sensor", states, entities);
  assert.ok(!r.suggested.includes("sensor.sat_dhw_gas_consumption"));
  assert.ok(!r.fitting.includes("sensor.sat_dhw_gas_consumption"));
  assert.ok(r.others.includes("sensor.sat_dhw_gas_consumption"));
  assert.ok(r.fitting.includes("sensor.tapwater_debiet") || r.suggested.includes("sensor.tapwater_debiet"));
});

test("fitsField decides for one entity what the picker may show, and never VCC's own", () => {
  const ent = (id, attrs) => ({ entity_id: id, attributes: attrs });
  assert.equal(fitsField("p1_power_sensor", ent("sensor.x", { device_class: "power" }), {}), true);
  assert.equal(fitsField("p1_power_sensor", ent("sensor.x", { device_class: "temperature" }), {}), false);
  assert.equal(fitsField("p1_power_sensor", ent("weather.x", { device_class: "power" }), {}), false);
  assert.equal(fitsField("p1_power_sensor", ent("sensor.own", { device_class: "power" }), { "sensor.own": { platform: "virtual_climate_controller" } }), false);
  assert.equal(fitsField("boiler_modulation", ent("sensor.m", { unit_of_measurement: "%" }), {}), true);
});

test("a max setting, a dead sensor and a running total without class are ranked right", () => {
  const pct = (name, state = "40") => ({ state, attributes: { unit_of_measurement: "%", friendly_name: name } });
  const r = rankEntities("boiler_modulation", {
    "sensor.demo_max_relative_modulation_setting": pct("Max Relative Modulation Setting"),
    "sensor.demo_relative_modulation_level": pct("Relative Modulation Level"),
  }, {});
  assert.deepEqual(r.suggested, ["sensor.demo_relative_modulation_level"]);
  assert.deepEqual(r.fitting, ["sensor.demo_max_relative_modulation_setting"]);

  const problem = (name, state) => ({ state, attributes: { device_class: "problem", friendly_name: name } });
  const f = rankEntities("boiler_fault", {
    "binary_sensor.demo_a_fault": problem("A fault", "unavailable"),
    "binary_sensor.demo_b_fault": problem("B fault", "off"),
  }, {});
  assert.deepEqual(f.suggested, ["binary_sensor.demo_b_fault"]);
  assert.deepEqual(f.fitting, ["binary_sensor.demo_a_fault"]);

  const states = {
    "sensor.demo_total_burner_hours": { state: "1200", attributes: { friendly_name: "Total Burner Hours" } },
    "sensor.demo_counter": { state: "5", attributes: { friendly_name: "Counter" } },
    "sensor.demo_burner_hours_text": { state: "5", attributes: { device_class: "power", friendly_name: "Burner hours" } },
  };
  const b = rankEntities("boiler_burner_hours", states, {});
  assert.deepEqual(b.suggested, ["sensor.demo_total_burner_hours"]);
  assert.deepEqual(b.others.sort(), ["sensor.demo_burner_hours_text", "sensor.demo_counter"]);
  assert.equal(fitsField("boiler_burner_hours", { entity_id: "sensor.demo_total_burner_hours", attributes: states["sensor.demo_total_burner_hours"].attributes }, {}), true);
});

// Regressie: Huis → Instellingen vraagt deze velden; zonder regel gooit rankEntities en laadt de pagina niet.
test("the house boiler settings fields for gas exist", () => {
  for (const field of ["boiler_gas_ch", "boiler_gas_dhw"]) {
    assert.doesNotThrow(() => rankEntities(field, {}, {}));
    assert.ok(SENSOR_FIELDS[field], field);
  }
  assert.equal(fitsField("boiler_gas_ch", { entity_id: "sensor.g", attributes: { unit_of_measurement: "m³/h" } }, {}), true);
  assert.equal(fitsField("boiler_gas_dhw", { entity_id: "sensor.g", attributes: { unit_of_measurement: "L/min" } }, {}), false);
});
