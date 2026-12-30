/*
 * Browser version of run_scenarios.py for the big local test setup (9 rooms).
 *
 * run_scenarios.py needs a long-lived access token. This file uses the admin
 * session that is already open in the browser instead (no token is created).
 *
 * Use: open http://localhost:8123 (logged in as admin), open the JavaScript
 * console or the javascript tool, paste this whole file, then run one scenario
 * per call, e.g.  await vccScenario("koud_huis")
 * Each call sets the sliders, waits SETTLE_SECONDS and returns a table.
 *
 * Rooms whose zone climate is missing fall back to their VCC kraan climate.
 * Only test entities (mock_*, virtual_mock_*) are touched.
 */
(() => {
  // Measured 2026-12-27: the zone's room estimate follows a changed valve reading
  // only after roughly 100 s (the valve already read 14 at t=0, the estimate
  // still showed 19 at t=90 s and 14 at t=105 s). 20 s read the old state.
  const SETTLE_SECONDS = 120;

  const ROOMS = {
    woonkamer: { device: "climate.virtual_mock_kraan_woonkamer_1_zone", sliders: ["input_number.mock_room_temp_woonkamer_1", "input_number.mock_room_temp_woonkamer_2"] },
    keuken: { device: "climate.virtual_mock_kraan_keuken_zone", sliders: ["input_number.mock_room_temp_keuken"] },
    bijkeuken: { device: "climate.virtual_mock_kraan_bijkeuken_zone", sliders: ["input_number.mock_room_temp_bijkeuken"] },
    hal: { device: "climate.virtual_mock_kraan_hal_zone", sliders: ["input_number.mock_room_temp_hal"] },
    logeerkamer: { device: "climate.virtual_mock_kraan_logeerkamer_zone", sliders: ["input_number.mock_room_temp_logeerkamer"] },
    douche: { device: "climate.virtual_mock_kraan_douche_zone", sliders: ["input_number.mock_room_temp_douche"] },
    slaapkamer: { device: "climate.virtual_mock_kraan_slaapkamer_zone", sliders: ["input_number.mock_room_temp_slaapkamer"] },
    overloop: { device: "climate.mock_kraan_extra_overloop_1", sliders: ["input_number.mock_room_temp_overloop"] },
    zolder: { device: "climate.mock_kraan_extra_zolder_1", sliders: ["input_number.mock_room_temp_zolder"] },
  };
  const OUTDOOR = "input_number.mock_outdoor_temp";
  const SAT = "climate.huis";
  const SAT_STATUS = "sensor.huis_device_status";

  const ALL = Object.keys(ROOMS);
  const SCENARIOS = {
    koud_huis: { outdoor: 2.0, rooms: Object.fromEntries(ALL.map(r => [r, 14.0])) },
    een_koude_kamer: {
      outdoor: 9.0,
      rooms: { woonkamer: 25.0, keuken: 18.0, bijkeuken: 20.2, hal: 18.0, logeerkamer: 19.2,
               douche: 18.0, slaapkamer: 10.0, overloop: 18.0, zolder: 17.0 },
    },
    bijna_op_doel: { outdoor: 14.0, rooms: Object.fromEntries(ALL.map(r => [r, 17.5])) },
    vorst_buiten: { outdoor: -5.0, rooms: {} },
  };

  const hass = () => document.querySelector("home-assistant")?.hass;
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  async function setSlider(entityId, value) {
    await hass().callService("input_number", "set_value", { value }, { entity_id: entityId });
  }

  // The zone's room estimate is a sensor group: the extra room sensors
  // (input_number.mock_sensor_extra_<room>_<n>) sit at 19 °C by default and do not
  // follow mock_room_temp_<room>. A scenario must drive them too, or the room
  // reads the same whatever the scenario sets.
  function slidersFor(name) {
    const extra = Object.keys(hass().states).filter(e => new RegExp("^input_number\\.mock_sensor_extra_" + name + "_\\d+$").test(e));
    return ROOMS[name].sliders.concat(extra);
  }

  function readRoom(name) {
    const cfg = ROOMS[name];
    const st = hass().states[cfg.device];
    if (!st) return { room: name, current: "-", target: "-", action: "missing" };
    const a = st.attributes;
    return { room: name, current: a.current_temperature ?? "-", target: a.temperature ?? "-", action: a.hvac_action ?? st.state };
  }

  window.vccScenario = async function (name) {
    const spec = SCENARIOS[name];
    if (!spec) throw new Error("Unknown scenario: " + name + " (" + Object.keys(SCENARIOS).join(", ") + ")");
    if (spec.outdoor !== null && spec.outdoor !== undefined) await setSlider(OUTDOOR, spec.outdoor);
    for (const [room, value] of Object.entries(spec.rooms)) {
      for (const slider of slidersFor(room)) await setSlider(slider, value);
    }
    await sleep(SETTLE_SECONDS * 1000);
    const rows = ALL.map(readRoom);
    const sat = hass().states[SAT];
    const satRow = {
      setpoint: sat?.attributes?.requested_setpoint ?? null,
      action: sat?.attributes?.hvac_action ?? null,
      device_status: hass().states[SAT_STATUS]?.state ?? null,
    };
    console.table(rows);
    console.log("SAT:", JSON.stringify(satRow));
    return { scenario: name, rooms: rows, sat: satRow };
  };
  window.vccScenarioNames = Object.keys(SCENARIOS);
  return "vccScenario ready: " + Object.keys(SCENARIOS).join(", ");
})();
