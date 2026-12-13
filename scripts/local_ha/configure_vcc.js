// Configures Virtual Climate Controller on the local test Home Assistant:
// adds the integration for the mock heater (stage backend), the mock CV
// thermostat (setpoint backend) and a CV zone of two mock valves (cv_zone
// backend, see docs/design/cv-ketelsturing-opentherm.md), plus the stage
// entry's room/outdoor sensors. See docs/LOCAL_HA.md. Needs Node with
// Playwright's Chromium (already present in Claude's cloud sessions;
// elsewhere: npm install playwright).
const { chromium } = require('playwright');

const BASE_URL = process.env.LOCAL_HA_URL || 'http://localhost:8123';
const USERNAME = process.env.LOCAL_HA_USER || 'admin';
const PASSWORD = process.env.LOCAL_HA_PASSWORD || 'localtest123';
const HEATER_ENTITY = 'climate.mock_eurom_kachel';
const SETPOINT_ENTITY = 'climate.mock_cv_thermostaat';
const ZONE_ENTITIES = ['climate.mock_kraan_woonkamer_1', 'climate.mock_kraan_woonkamer_2'];
const ROOM_SENSOR = 'sensor.mock_room_sensor';
const OUTDOOR_SENSOR = 'sensor.mock_outdoor_sensor';

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.fill('input[name=username]', USERNAME);
  await page.fill('input[name=password]', PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(2500);

  const result = await page.evaluate(
    async ({ HEATER_ENTITY, SETPOINT_ENTITY, ZONE_ENTITIES, ROOM_SENSOR, OUTDOOR_SENSOR }) => {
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
      let zoneEntry = vccEntries.find((e) => e.title.includes('zone'));
      if (!zoneEntry) {
        zoneEntry = await createZoneEntry(ZONE_ENTITIES);
      }

      const optFlow = await hass.callApi(
        'POST', 'config/config_entries/options/flow', { handler: stageEntry.entry_id },
      );
      const step1 = await hass.callApi(
        'POST', `config/config_entries/options/flow/${optFlow.flow_id}`,
        { room_sensors: [ROOM_SENSOR], outdoor_sensor: OUTDOOR_SENSOR },
      );
      let final = step1;
      if (step1.type !== 'create_entry') {
        final = await hass.callApi(
          'POST', `config/config_entries/options/flow/${step1.flow_id}`,
          {
            [`${ROOM_SENSOR} include`]: true,
            [`${ROOM_SENSOR} weight`]: 1.0,
            [`${ROOM_SENSOR} correction`]: 0.0,
          },
        );
      }
      return { stageEntry, setpointEntry, zoneEntry, options_result: final };
    },
    { HEATER_ENTITY, SETPOINT_ENTITY, ZONE_ENTITIES, ROOM_SENSOR, OUTDOOR_SENSOR },
  );

  console.log(JSON.stringify(result, null, 2));
  await browser.close();
})();
