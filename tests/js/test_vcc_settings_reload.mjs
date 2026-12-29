// Saving a room or device setting on the Huis page must not leave the fields empty (28 Dec 2026).
import assert from "node:assert/strict";
import { settingsMethods } from "../../custom_components/virtual_climate_controller/frontend/panel/settings.js";

const rooms = [{ key: "bed", devices: [{ entry_id: "a" }, { entry_id: "b" }] }, { key: "hall", devices: [{ entry_id: "c" }] }];
let max = 3000;
const missing = [];
const panel = {
  ...settingsMethods,
  _rooms: rooms,
  _selected: "hall", // the edited room is not the open one
  _deviceStates: {},
  _deviceSettings: { a: { specs: [max] }, b: { specs: [max] }, c: { specs: [max] } },
  _render() { for (const id of ["a", "b", "c"]) if (!this._deviceSettings[id]) missing.push(id); },
  async _refetchRooms() { this._render(); },
  async _ensureDeviceStates() {},
  async _ensureDeviceSettings() {},
  _hass: { async callWS(msg) { if (msg.type.endsWith("set_room_setting") || msg.type.endsWith("set_value")) max = msg.value; return { specs: [max] }; } },
};

await panel._setRoomSetting("bed", "room_max_power_watts", 3680);
assert.deepEqual(panel._deviceSettings.a.specs, [3680]);
assert.deepEqual(panel._deviceSettings.b.specs, [3680]);
await panel._setValue("a", "room_priority", 2);
assert.deepEqual(panel._deviceSettings.a.specs, [2]);
assert.deepEqual(missing, []);
console.log("ok");
