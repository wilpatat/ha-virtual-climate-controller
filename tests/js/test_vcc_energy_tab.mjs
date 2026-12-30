// The Energy tab and the room's energy block show only what the house has: gas, electricity or both.
// Run with: node tests/js/test_vcc_energy_tab.mjs
import assert from "node:assert/strict";
const { houseMethods } = await import("../../custom_components/virtual_climate_controller/frontend/panel/house.js");

const panel = (rooms, house = {}) => Object.assign(Object.create(houseMethods), {
  _rooms: rooms, _house: house, _hass: { states: {} },
  _powerHeaters: () => [], _ensureGasToday: () => {}, _ensureEnergyYesterday: () => {},
});
const heater = { backend_kind: "stage", name: "Kachel", power_high_watts: 1500, energy_wh_today: 2000, energy_hours: 3 };
const valve = { backend_kind: "cv_zone", name: "Kraan", gas_today_m3: 0.5 };
const room = (key, ...devices) => ({ key, name: key, devices });

const electric = [room("zolder", heater)];
for (const html of [panel(electric)._houseEnergyPanel(), panel(electric)._roomEnergyPanel(electric[0])]) {
  assert.ok(!/gas|m³/i.test(html), "a house without gas mentions gas");
  assert.ok(html.includes("2,00 kWh"));
}

const gas = [room("hal", valve)];
for (const html of [panel(gas, { gas_sensor: "sensor.gas" })._houseEnergyPanel(), panel(gas, { gas_sensor: "sensor.gas" })._roomEnergyPanel(gas[0])]) {
  assert.ok(!/stroom|--vcc-power/i.test(html), "a house without electric heating mentions electricity");
  assert.ok(html.includes("0,50 m³"));
}
assert.ok(panel(gas)._houseEnergyPanel().includes("Koppel een gasmeter"), "CV without a gas meter says what is missing");

const mixed = [room("zolder", heater), room("hal", valve)];
assert.ok(panel(mixed, { gas_sensor: "sensor.gas" })._houseEnergyPanel().includes("--vcc-power"));
assert.ok(!panel(mixed, { gas_sensor: "sensor.gas" })._roomEnergyPanel(mixed[0]).includes("--vcc-gas"), "a room with one kind has no share line");
assert.ok(panel(mixed)._roomEnergyPanel(room("leeg")).includes("Hier is geen verwarming"));
const own = panel(gas, { gas_sensor: "sensor.gas", gas_kwh_per_m3: 11.5 })._roomEnergyPanel(gas[0]);
assert.ok(own.includes("5,75 kWh"), "the house's own energy per m3 counts");
const many = room("zaal", ...Array.from({ length: 9 }, (_, i) => ({ ...valve, name: `Kraan ${i}` })));
assert.ok(panel([many], { gas_sensor: "sensor.gas" })._roomEnergyPanel(many).includes("Nog 4 apparaten"));
const compare = panel(mixed, { gas_sensor: "sensor.gas" });
compare._energyYesterday = { rooms: { zolder: 1 } };
const shown = compare._roomEnergyPanel(mixed[0]);
assert.ok(shown.includes("Vergelijk") && shown.includes("Gemiddelde ruimte") && shown.includes("+100%"), "the room compares");
assert.ok(compare._roomEnergyPanel(mixed[1]).includes("nog geen gegevens"));
const open = panel([many], { gas_sensor: "sensor.gas" });
open._energyOpen = new Set(["devices"]);
const all = open._roomEnergyPanel(many);
assert.ok(!all.includes("Nog 4 apparaten") && all.includes("Kraan 8") && all.includes("Minder tonen"), "opened: everything, no merged row");
console.log("ok - energie: alleen wat het huis heeft");
