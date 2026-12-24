// Configures Virtual Climate Controller on the local test Home Assistant:
// adds the integration for the mock heater (stage backend), the mock CV
// thermostat (setpoint backend) and one cv_zone entry per room (cv_zone
// backend, see docs/design/cv-ketelsturing-opentherm.md), and hooks up the
// mock outdoor sensor to every entry (plus the living room's mock room
// sensor to the Eurom's stage entry). Also lays out the mock house into
// areas (one per room) and assigns every mock entity to its room. See
// docs/LOCAL_HA.md. Needs Node with Playwright's Chromium (already present
// in Claude's cloud sessions; elsewhere: npm install playwright).
const { chromium } = require('playwright');

const BASE_URL = process.env.LOCAL_HA_URL || 'http://localhost:8123';
const USERNAME = process.env.LOCAL_HA_USER || 'admin';
const PASSWORD = process.env.LOCAL_HA_PASSWORD || 'localtest123';
const HEATER_ENTITY = 'climate.mock_eurom_kachel';
const SETPOINT_ENTITY = 'climate.mock_cv_thermostaat';
const P1_SENSOR = 'sensor.mock_p1_gesimuleerd';
const MAX_POWER_WATTS = 22000;
// De kamersensoren van de testomgeving (sensor.mock_ruimtesensor_*, template.yaml). Elke Eurom krijgt de
// sensor van zijn eigen ruimte; Slaapkamer 1 telt twee sensoren mee (gewicht 1 en 2). Eén sensor hoort bij
// één kachel: de optiestap weigert een sensor die al bij een andere kachel hoort.
const sensor = (key) => `sensor.mock_ruimtesensor_${key}`;
const ROOM_SENSORS = {
  'climate.mock_eurom_kachel': [[sensor('bijkeuken_kachel'), 1]],
  'climate.mock_eurom_bijkeuken_1': [[sensor('bijkeuken_1'), 1]],
  'climate.mock_eurom_keuken_1': [[sensor('keuken_1'), 1]],
  'climate.mock_eurom_keuken_2': [[sensor('keuken_2'), 1]],
  'climate.mock_eurom_hal_1': [[sensor('hal_1'), 1]],
  'climate.mock_eurom_hal_2': [[sensor('hal_2'), 1]],
  'climate.mock_eurom_logeerkamer_1': [[sensor('logeerkamer_1'), 1]],
  'climate.mock_eurom_logeerkamer_2': [[sensor('logeerkamer_2'), 1]],
  'climate.mock_eurom_douche_1': [[sensor('douche_1'), 1]],
  'climate.mock_eurom_douche_2': [[sensor('douche_2'), 1]],
  'climate.mock_eurom_overloop_1': [[sensor('overloop_1'), 1]],
  'climate.mock_eurom_overloop_2': [[sensor('overloop_2'), 1]],
  'climate.mock_eurom_zolder_1': [[sensor('zolder_1'), 1]],
  'climate.mock_eurom_slaapkamer_1': [[sensor('slaapkamer_1_a'), 1], [sensor('slaapkamer_1_b'), 2]],
  'climate.mock_eurom_slaapkamer_2': [[sensor('slaapkamer_2'), 1]],
  'climate.mock_eurom_slaapkamer_3': [[sensor('slaapkamer_3'), 1]],
};
const OUTDOOR_SENSOR = 'sensor.mock_outdoor_sensor';

// One cv_zone entry per room with a radiator valve (IKEA-TRV mock profile),
// plus the room's dedicated sensors, if any (only the living room has a
// real room sensor, a mock Tado-style sensor; every other valve reports its
// own temperature, like a real TRV). The utility room also has the Eurom
// (its own stage entry, not a zone) alongside its valve.
const ROOMS = {
  Woonkamer: { valves: ['climate.mock_kraan_woonkamer_1', 'climate.mock_kraan_woonkamer_2'] },
  Keuken: { valves: ['climate.mock_kraan_keuken'] },
  Bijkeuken: { valves: ['climate.mock_kraan_bijkeuken'], heater: HEATER_ENTITY },
  Hal: { valves: ['climate.mock_kraan_hal'] },
  Logeerkamer: { valves: ['climate.mock_kraan_logeerkamer'] },
  Douche: { valves: ['climate.mock_kraan_douche'] },
  Slaapkamer: { valves: ['climate.mock_kraan_slaapkamer'] },
};

// Extra Euroms (buffer, 24-12): vaste verdeling, zodat elke testrun dezelfde situatie heeft.
// Geen in de Woonkamer. Elke kachel krijgt een eigen stage-entry en de area van zijn ruimte.
const EXTRA_EUROMS = {
  Keuken: ['climate.mock_eurom_keuken_1', 'climate.mock_eurom_keuken_2'],
  Hal: ['climate.mock_eurom_hal_1', 'climate.mock_eurom_hal_2'],
  Logeerkamer: ['climate.mock_eurom_logeerkamer_1', 'climate.mock_eurom_logeerkamer_2'],
  Douche: ['climate.mock_eurom_douche_1', 'climate.mock_eurom_douche_2'],
  Bijkeuken: ['climate.mock_eurom_bijkeuken_1'],
  Overloop: ['climate.mock_eurom_overloop_1', 'climate.mock_eurom_overloop_2'],
  Zolder: ['climate.mock_eurom_zolder_1'],
  Slaapkamer: ['climate.mock_eurom_slaapkamer_1', 'climate.mock_eurom_slaapkamer_2', 'climate.mock_eurom_slaapkamer_3'],
};

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.fill('input[name=username]', USERNAME);
  await page.fill('input[name=password]', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(2500);

  const result = await page.evaluate(
    async ({ HEATER_ENTITY, SETPOINT_ENTITY, OUTDOOR_SENSOR, ROOMS, EXTRA_EUROMS, ROOM_SENSORS, P1_SENSOR, MAX_POWER_WATTS }) => {
      const hass = document.querySelector('home-assistant').hass;
      const existing = await hass.callApi('GET', 'config/config_entries/entry');
      const vccEntries = existing.filter((e) => e.domain === 'virtual_climate_controller');

      // The config flow now has two steps (0.10.0+): backend_type, then
      // heater_entity (stage/setpoint) or zone_entities (cv_zone, 0.11.0+).
      // See docs/design/cv-ketelsturing-opentherm.md, PR3 and PR6.
      async function createEntry(backendType, heaterEntity) {
        const flow = await hass.callApi('POST', 'config/config_entries/flow', {
          handler: 'virtual_climate_controller',
        });
        const afterBackend = await hass.callApi(
          'POST', `config/config_entries/flow/${flow.flow_id}`,
          { backend_type: backendType },
        );
        const created = await hass.callApi(
          'POST', `config/config_entries/flow/${afterBackend.flow_id}`,
          { heater_entity: heaterEntity },
        );
        if (created.type !== 'create_entry') {
          throw new Error(`Unexpected config flow result: ${JSON.stringify(created)}`);
        }
        return created.result;
      }

      async function createZoneEntry(zoneEntities) {
        const flow = await hass.callApi('POST', 'config/config_entries/flow', {
          handler: 'virtual_climate_controller',
        });
        const afterBackend = await hass.callApi(
          'POST', `config/config_entries/flow/${flow.flow_id}`,
          { backend_type: 'cv_zone' },
        );
        const created = await hass.callApi(
          'POST', `config/config_entries/flow/${afterBackend.flow_id}`,
          { zone_entities: zoneEntities },
        );
        if (created.type !== 'create_entry') {
          throw new Error(`Unexpected config flow result: ${JSON.stringify(created)}`);
        }
        return created.result;
      }

      let stageEntry = vccEntries.find((e) => e.title.includes('Eurom'));
      if (!stageEntry) {
        stageEntry = await createEntry('stage', HEATER_ENTITY);
      }
      let setpointEntry = vccEntries.find((e) => e.title.includes('Cv') && !e.title.includes('zone'));
      if (!setpointEntry) {
        setpointEntry = await createEntry('setpoint', SETPOINT_ENTITY);
      }

      const zoneEntries = {};
      for (const [room, { valves }] of Object.entries(ROOMS)) {
        const uniqueId = valves.slice().sort().join('+');
        let zoneEntry = vccEntries.find((e) => e.unique_id === uniqueId);
        if (!zoneEntry) {
          // unique_id isn't in the config_entries/entry listing; match by the
          // first valve's entry title instead, so a rerun doesn't duplicate it.
          const firstValveSlug = valves[0].split('.', 2)[1];
          zoneEntry = vccEntries.find(
            (e) => e.title.toLowerCase().includes(firstValveSlug.replace(/_/g, ' ')) && e.title.includes('zone'),
          );
        }
        if (!zoneEntry) {
          zoneEntry = await createZoneEntry(valves);
        }
        zoneEntries[room] = zoneEntry;
      }

      // Elke VCC-entry krijgt de buitensensor. Een Eurom krijgt daarnaast de kamersensor(en) van zijn eigen
      // ruimte (ROOM_SENSORS). De optiestap vraagt per sensor om include, gewicht en correctie.
      async function setRoomSensors(entry, sensors, extra = {}) {
        const optFlow = await hass.callApi(
          'POST', 'config/config_entries/options/flow', { handler: entry.entry_id },
        );
        const list = sensors || [];
        const step1 = await hass.callApi(
          'POST', `config/config_entries/options/flow/${optFlow.flow_id}`,
          { room_sensors: list.map(([id]) => id), ...extra },
        );
        if (step1.type === 'create_entry' || list.length === 0) {
          return step1;
        }
        const payload = {};
        for (const [id, weight] of list) {
          payload[`${id} include`] = true;
          payload[`${id} weight`] = weight;
          payload[`${id} correction`] = 0.0;
        }
        return await hass.callApi(
          'POST', `config/config_entries/options/flow/${step1.flow_id}`, payload,
        );
      }

      async function setOutdoorSensor(entry) {
        return await setRoomSensors(entry, [], { outdoor_sensor: OUTDOOR_SENSOR });
      }

      const stageOptions = await setRoomSensors(
        stageEntry, ROOM_SENSORS[HEATER_ENTITY], { outdoor_sensor: OUTDOOR_SENSOR },
      );
      const setpointOptions = await setOutdoorSensor(setpointEntry);

      // Huis: de gesimuleerde P1-meter en de huisgrens (zie de buffer, 24-12). Het huis luistert
      // daarna naar sensor.mock_p1_gesimuleerd, niet naar de oude sensor.p1_meter_power.
      await hass.connection.sendMessagePromise({
        type: 'virtual_climate_controller/panel/set_house',
        max_power_watts: MAX_POWER_WATTS,
        p1_power_sensor: P1_SENSOR,
      });

      // Extra Euroms: een eigen stage-entry per kachel, met de titel uit de friendly name (zoals de wizard).
      for (const heaters of Object.values(EXTRA_EUROMS)) {
        for (const heater of heaters) {
          const wanted = heater.split('.', 2)[1].replace(/_/g, ' ');
          let extraEntry = vccEntries.find((e) => e.title.toLowerCase() === wanted);
          if (!extraEntry) {
            extraEntry = await createEntry('stage', heater);
          }
          // Elke kachel krijgt de kamersensor(en) van zijn eigen ruimte (ROOM_SENSORS).
          await setRoomSensors(extraEntry, ROOM_SENSORS[heater]);
        }
      }
      const zoneOptions = {};
      for (const [room, entry] of Object.entries(zoneEntries)) {
        zoneOptions[room] = await setOutdoorSensor(entry);
      }

      // Lay out the mock house: one area per room, with every valve (and the
      // Eurom, for the utility room) assigned to its own room.
      const existingAreas = await hass.connection.sendMessagePromise({ type: 'config/area_registry/list' });
      const areaIdByName = {};
      for (const area of existingAreas) {
        areaIdByName[area.name] = area.area_id;
      }
      // Ook de ruimtes die alleen een extra Eurom krijgen (Overloop, Zolder) moeten een area hebben.
      for (const room of [...new Set([...Object.keys(ROOMS), ...Object.keys(EXTRA_EUROMS)])]) {
        if (!areaIdByName[room]) {
          const created = await hass.connection.sendMessagePromise({
            type: 'config/area_registry/create', name: room,
          });
          areaIdByName[room] = created.area_id;
        }
      }

      for (const [room, { valves, heater }] of Object.entries(ROOMS)) {
        const entities = heater ? [...valves, heater] : valves;
        for (const entityId of entities) {
          await hass.connection.sendMessagePromise({
            type: 'config/entity_registry/update', entity_id: entityId, area_id: areaIdByName[room],
          });
        }
      }

      for (const [room, heaters] of Object.entries(EXTRA_EUROMS)) {
        for (const entityId of heaters) {
          await hass.connection.sendMessagePromise({
            type: 'config/entity_registry/update', entity_id: entityId, area_id: areaIdByName[room],
          });
        }
      }

      return {
        stageEntry, setpointEntry, zoneEntries, areas: areaIdByName,
        options_result: { stage: stageOptions, setpoint: setpointOptions, zones: zoneOptions },
      };
    },
    { HEATER_ENTITY, SETPOINT_ENTITY, OUTDOOR_SENSOR, ROOMS, EXTRA_EUROMS, ROOM_SENSORS, P1_SENSOR, MAX_POWER_WATTS },
  );

  console.log(JSON.stringify(result, null, 2));
  await browser.close();
})();
