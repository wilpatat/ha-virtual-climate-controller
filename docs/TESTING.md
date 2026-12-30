# Testing

Virtual Climate Controller is tested in three ways: automated tests that run on every pull request, a local test Home Assistant for the UI (the sidebar page, a dashboard, Settings), and a short hardware checklist for changes that affect how the heater is controlled.

> **Experimental heating controller.** Test on hardware only under direct supervision, keep the physical Off button within reach, and do not rely on Home Assistant as a safety cutoff.

## Automated tests

The tests use [`pytest-homeassistant`](https://github.com/home-assistant/core), the centrally managed testing package from Home Assistant core, which runs a real Home Assistant core in memory. No heater or Home Assistant installation is needed.

```bash
python3.14 -m venv .venv && . .venv/bin/activate
pip install -r requirements_test.txt
pytest
```

| Test file | What it covers |
|---|---|
| `tests/test_core_band.py` | The band adviser in `core/` (pure Python, no Home Assistant). |
| `tests/test_core_learn.py` | Learning core: learner, advice, mixing by the intervention factor, 30-minute blocks. |
| `tests/test_core_measure.py` | Measuring core: heater lead estimate, sensor group, held outdoor value. |
| `tests/test_measuring.py` | Room temperature, sensor group and outdoor temperature inside Home Assistant, including the Configure dialog. |
| `tests/test_learning_control.py` | Learning control in a closed loop with the simulated room. |
| `tests/test_panel.py` | Sidebar page registration, its websocket data, the decision log and forecasts kept for 7 days, and the link with Smart Heating Control. |
| `tests/test_panel_settings.py` | Sidebar settings: everyone reads, only admins change, every change is logged; sensor options from the page are stored on disk and survive a restart. |
| `tests/test_thermostat_contract.py` | What a scheduler such as Smart Heating Control sees: Off and Auto (SHC sends Auto), fan modes as Manual power, target, turn on/off; VCC never changes its own target or mode by itself. |
| `tests/test_operating_mode.py` | The Operating mode select, Manual power expiry, and migrating settings stored by 0.6.3. |
| `tests/test_restart_after_off.py` | Heating restarts after the controller's own OFF (the 0.6.3 stall). |
| `tests/test_late_feedback.py` | A late OFF report from the Eurom is not adopted as a manual change. |
| `tests/test_replay.py` | Real readings of 2026-12-07 (`tests/data/`) replayed through the controller; commands must match the recorded ones. |
| `tests/test_simulator.py` | Closed-loop scenarios with a room and sensor model (`tests/sim/room.py`): cold start, no stall, central heating. |
| `tests/test_reads_too_warm.py` | Without a room sensor: a Eurom that measures the room well reaches the target, the old full lead overheats it, the safety net, the known shortfall of a Eurom that really reads much too warm, and a wobbling reading. |
| `tests/test_house_simulation.py` | Two simulated houses (one room; three rooms with electric heaters only, built from the shape of real backups): a cold evening from 15 to 20 °C, with limits on the last hour's average, overshoot and switching. Shared helper: `tests/sim/house.py`. |
| `tests/test_house_power_simulation.py` | Three 2000 W heaters under a 3680 W house maximum, with ordered and equal House priorities: never above the limit, and the lowest number gets the most energy. |
| `tests/test_core_house_load.py`, `tests/test_p1_power_limit.py` | The P1-based limit: the rest of the house held for 5 minutes, stale readings, kW meters, no double counting of the heaters, the margin for stepping up, and a meter that reports late after a step down. |
| `tests/test_remove_entry.py` | Removing a device from VCC also removes its stored learned data, forecasts and control path. |
| `tests/test_core_weather.py` | Wind correction of the outdoor temperature (pure core): unit conversion, invalid wind ignored, no change below 2 m/s, linear above it. |
| `tests/test_core_energy_plan.py` | Hourly heat demand in kWh (pure core), the cheapest hours, the price and PV plan with its cost, and the SG Ready modes 1 to 4 with their reasons. |
| `tests/test_stress_generated.py` | Generated cases for the learning and the power rules: about 5000 seeded cases per run (seeds from 0; `VCC_STRESS_SEED_BASE` starts from another seed for new cases). Run it with `pytest tests/test_stress_generated.py`. |
| `tests/test_data_captures.py` | Smoke test for every kept capture in `tests/data/`: it parses, has a format and a note, every anomaly has a label and a reason, and the sanitized Regelpad export holds no entity IDs or personal fields. |
| `tests/test_js_modules.py` | Runs the panel's pure JS module tests (`tests/js/*.mjs`, 13 files: among others network pipes, sensor rules, wizard, house charts, colours, regelpad, electric, power balance, radiator without valve) with node, so CI runs them too. |

`tests/conftest.py` contains a fake Eurom that behaves like the real device: no setpoint without firmware Auto, fan off together with HVAC off, Medium and High switch it on, and optionally late state reports.

## Local test Home Assistant (the UI)

For a change to the sidebar page, a dashboard, or anything else that needs a
real browser, run it in a local, disposable Home Assistant instead of the
maintainer's own:

```bash
scripts/local_ha/setup_local_ha.sh   # once
scripts/local_ha/start_local_ha.sh   # every time
```

See [LOCAL_HA.md](LOCAL_HA.md) for what it sets up (a mock Eurom heater and
mock sensors, an admin and a non-admin user) and its limits (no multi-day
heat-up, which still needs the maintainer's own exports and hardware
checklist below).

GitHub Actions (`.github/workflows/tests.yml`) runs pytest, hassfest and the HACS validation on every push and pull request.

<a id="hardware-status-for-080"></a>

## Hardware status for 0.8.1

0.8.0 was tested on the developer's Eurom with Smart Heating Control, under supervision. 0.8.1 (betas b1 to b3) adds the room bar and plain-language page, the *reads too warm* maximum with its safety net, the room sensor watch, one sensor per room and calibration with a temporary sensor. None of that has run on hardware yet.

- **Passed on 0.8.0:** H01 to H04 (H04 in Band control and in Learning control at 100 %), H07 to H10, H18 to H22.
- **Partly:** H12. On 2026-12-08 the schedule of Smart Heating Control ran a whole day (targets and Off); whether SHC reported manual changes was not checked. That day also showed why 0.8.1 caps the *reads too warm* correction: the full lead kept the heater on for about ten hours.
- **Still relevant, not yet tested:** H21 slow dial (b9), and H25 to H28 below.
- **Phase F2 (raising the intervention factor) now has a real room sensor:** the Woonkamer HT, at sitting height and away from the heater, active since 15:03. H13 has passed: outdoor linked, no sensor warnings. H14, H15 and H29 no longer wait on a sensor; they wait on a multi-day run (H14, H15) and on calibration (H29). A short unlinked comparison on 2026-12-08 (see KNOWN_ISSUES KI-19) found the Eurom's own sensor fairly accurate for its own spot, and the room generally warmer than that spot while heating.
- **Optional, only if you use that mode:** H05 (Eurom Eco, ran only about 30 s on 0.8.0), and H06 (1:1 passthrough). Neither mode is used with Smart Heating Control. (H04 in Eurom Eco is covered by this same group; not separately tracked.)
- **Covered by automated tests, hardware check optional:** H16 (heater limit in Learning control, the same Off path as H04) and H28 (one sensor in two rooms needs a second heater).

## Hardware checklist

Run the items that relate to the change. Set the logging level to **Detail** first and write down the time of each step.

| ID | Action | Expected | Status |
|---|---|---|---|
| H01 | Thermostat Auto, target 2 °C or more above the room, Band control | Eurom starts on the stage that matches the difference (Low, Medium from 2 °C, High from 3 °C) after the stability delay. | Passed (0.8.0b8) |
| H02 | Let the room reach the target | VCC requests HVAC Off at the target; the Eurom reports Off. | Passed (0.8.0b8) |
| H03 | Let the room cool below the target after H02 | Heating restarts by itself (no stall). | Passed (0.8.0b8) |
| H04 | Raise the room above target plus maximum overshoot while heating | Immediate Off, also in Eurom Eco. | Passed (0.8.0b8, Band control; confirmed 2026-12-08 in Learning control at 100 %). Eurom Eco: optional, not tracked separately |
| H05 | Operating mode Eurom Eco | Eurom gets the Eco preset; no physical setpoint is sent. | Optional. Partly (0.8.0): Eco sent without setpoint, ran only about 30 s |
| H06 | Operating mode 1:1 passthrough | Target and Off/Auto (as Heat) are forwarded to the Eurom. | Optional, not yet tested |
| H07 | Manual power Medium | Eurom runs Medium and returns to Automatic after the expiry time. | Passed (0.8.0b8) |
| H08 | Change the stage on the Eurom or in its app | Adopted as Manual power; shown in the Regelpad (Handbediening) and in the *last_change_source* attribute of Control status. | Passed (0.8.0b7, b8) |
| H09 | Change the setpoint on the Eurom or in its app (Physical Setpoint Override on) | Virtual target follows; Operating mode is unchanged. | Passed (0.8.0b8) |
| H10 | Switch the Eurom off on the device | Virtual thermostat goes Off and stays Off until it is turned on again. | Passed (0.8.0b7) |
| H11 | Restart Home Assistant, and separately reload only the integration | No commands before Home Assistant has started and the Eurom is available; then normal control. | Passed (0.8.1) |
| H12 | Run the Smart Heating Control schedule for a day | SHC only sets Auto and a target; no manual override is reported because of VCC. The SHC-koppeling tab shows no warnings. | Partly (2026-12-08): a day ran; SHC override messages not yet checked |
| H13 | Add a second room sensor (at sitting height, away from the heater) and an outdoor source on the Sensoren tab | Thermostat shows the room temperature; Sensoren tab lists every sensor as used; no warning on the page. | Passed (0.8.1): Woonkamer HT at sitting height, away from the heater, active since 15:03; outdoor linked, no sensor warnings |
| H14 | Learning control at intervention factor 0 % for a few days, with a room sensor | Heater is switched as in Band control; Learning status and Optimalisatie on the room's page show learned bands. | Sensor in place; waits for a multi-day run |
| H15 | Raise the intervention factor step by step (for example 25, 50 %) | Stages follow the block plan; no off-on flapping within 5 minutes; room stays near target. | Waits for H14 |
| H16 | Let the heater reading reach the Maximum heater reading in learning control | Immediate Off. | Optional (same Off path as H04, automated tests) |
| H18 | Change the stage on the Eurom, switch it off and on again on the device | VCC sends nothing and follows the device (the mode unchanged or Off, the stage as fan mode, *hand_control_until* set); after the Manual power and hand control duration, or when Auto is chosen on the card, VCC regulates again. | Passed (0.8.0b7, b8) |
| H19 | Choose Auto on the thermostat card after a manual stage | Fan back to Auto, hand control ended, VCC chooses the stage. | Passed (0.8.0b6) |
| H20 | In Auto, press a fan button (Low/Medium/High) on the card | The mode stays Auto; the Eurom runs that stage and VCC switches it on and off around the target. | Passed (0.8.0b8) |
| H21 | During hand control, change the setpoint on the Eurom and wait 15 s | Hand control ends, the target follows the Eurom, VCC chooses the stage again and overrides the Eurom's Auto. | Passed (0.8.0b7, b8); re-check on 0.8.0 with the dial turned slowly to room temperature (fix in b9) |
| H22 | Let Smart Heating Control switch the thermostat on, and press "automatisch" in SHC | The card only shows Uit and Automatisch; SHC sends Auto, never Heat. Stage, setpoint and on/off on the Eurom still start or end hand control as in H18 and H21. | Passed (0.8.0b8) |
| H17 | Open the VCC sidebar page as a non-admin user | All tabs visible, nothing can be changed. | Passed (0.8.1): all tabs visible, Instellingen shows "view only, an admin can change it", nothing editable |
| H23 | In the VCC page, open the heater fold and use the control panel: Off/Auto, target ± 0.5, operating mode, a manual stage | Same effect as on the thermostat card and the select entities; each change appears in the Regelpad. | Passed (0.8.1): target +0.5 °C in Bediening showed up at once in Regelpad (requested %, stand) |
| H24 | On the Sensoren tab add a room sensor, then restart Home Assistant | The sensor is still in the list and in Configure, and is used for the room temperature. | Passed (0.8.1) |
| H25 | Without a room sensor, heat to a target 2 °C above the room (0.8.1) | The Eurom reading is the truth: *reads too warm* counts for at most 1 °C, so the heater stops when the Eurom reads about 1 °C above the target. No hours of heating while the Eurom already reads above the target. | Not yet tested |
| H26 | Safety net: set *Maximum reads too warm* to 3 °C and the safety net to 30 min, heat without a room sensor (0.8.1) | After 30 minutes in which the Eurom already reads the target, the correction fades out in 30 minutes (warning *safety net active* on the page); it returns only after 30 minutes off. Set both back afterwards. | Not yet tested |
| H27 | Make the room sensor unavailable (battery out or removed), wait 6 minutes, then bring it back (0.8.1) | VCC regulates on the Eurom at once; after 5 minutes a Repairs issue and a warning on the page; both clear when the sensor is back. | Not yet tested |
| H28 | Choose the room sensor of one VCC heater for a second VCC heater (0.8.1) | Refused on the Sensoren tab and in Configure: one sensor, one room. | Optional (needs two heaters; automated tests) |
| H29 | Calibrate: add a sensor for a while, let each stage run about an hour, then remove the sensor (0.8.1) | Optimalisatie → Per apparaat shows each stage calibrated with 3 or more measurements; after removing the sensor the calibration still counts, and *Geleerde waarden wissen* leaves it. | Sensor in place; waits for calibration |
| H30 | Dashboard: run *Make dashboard* and open the new dashboard (0.8.1) | A dashboard from standard cards with the Situation sensor and the house picture; nothing needs a custom card. | Passed (0.8.1): standard style, Huis view (table, room tile, 24h graph) and the heater view (house picture, thermostat) all rendered with standard cards only |

For each test, record: the version, the Operating mode and Manual power, what VCC requested, what Home Assistant reported for the Eurom, what the heater actually did, and pass, fail or unverified.

Report a failure as a [GitHub issue](https://github.com/wilpatat/ha-virtual-climate-controller/issues) with the bug report template. Do not publish entity names that identify you, hostnames, IP addresses, tokens or context IDs.
