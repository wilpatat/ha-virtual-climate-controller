# Testing

Virtual Climate Controller is tested in two ways: automated tests that run on every pull request, and a short hardware checklist for changes that affect how the heater is controlled.

> **Experimental heating controller.** Test on hardware only under direct supervision, keep the physical Off button within reach, and do not rely on Home Assistant as a safety cutoff.

## Automated tests

The tests use [`pytest-homeassistant-custom-component`](https://github.com/MatthewFlamm/pytest-homeassistant-custom-component), which runs a real Home Assistant core in memory. No heater or Home Assistant installation is needed.

```bash
python3.13 -m venv .venv && . .venv/bin/activate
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

`tests/conftest.py` contains a fake Eurom that behaves like the real device: no setpoint without firmware Auto, fan off together with HVAC off, Medium and High switch it on, and optionally late state reports.

GitHub Actions (`.github/workflows/tests.yml`) runs pytest, hassfest and the HACS validation on every push and pull request.

## Hardware status for 0.8.0

Tested on the developer's Eurom with Smart Heating Control, under supervision.

- **Passed:** H01, H02, H03 (band control, Off at target, restart after Off), H04 (overshoot Off, in Band control), H07 (manual power), H08 to H10 (stage, setpoint and Off changed on the Eurom outside hand control), H18 and H21 (hand control on the Eurom: stage, on/off and setpoint), H19 (Auto after a manual stage), H20 (fan button in Auto) and H22 (Smart Heating Control and the dashboard: Off/Auto only, fan buttons, targets, safety Off).
- **Partly:** H05 (Eurom Eco): on 0.8.0 the Eco preset was sent without a setpoint, but it ran only about 30 seconds. H04 is not yet checked in Eurom Eco.
- **To re-check on 0.8.0:** H21 with the dial turned slowly to the room temperature. 0.8.0b9 changed this case: VCC waits until the dial has been still for 10 seconds instead of answering each firmware Auto with Off.
- **Not yet tested on hardware:** H06 (1:1 passthrough), H11 (restart and reload), H12 (a full day with Smart Heating Control), H13 (room sensors and outdoor source), H14 to H16 (learning control over several days and above 0 %), H17 (sidebar page as a non-admin user), and H23 and H24 (the control panel and sensors from the page, new in 0.8.0).
- **Sidebar page:** checked in a browser against simulated data (all tabs, desktop and phone width, the control panel, zoom and the custom period). The page in a real Home Assistant is covered by H13, H17, H23 and H24.

## Hardware checklist

Run the items that relate to the change. Set the logging level to **Detail** first and write down the time of each step.

| ID | Action | Expected | Status |
|---|---|---|---|
| H01 | Thermostat Auto, target 2 °C or more above the room, Band control | Eurom starts on the stage that matches the difference (Low, Medium from 2 °C, High from 3 °C) after the stability delay. | Passed (0.8.0b8) |
| H02 | Let the room reach the target | VCC requests HVAC Off at the target; the Eurom reports Off. | Passed (0.8.0b8) |
| H03 | Let the room cool below the target after H02 | Heating restarts by itself (no stall). | Passed (0.8.0b8) |
| H04 | Raise the room above target plus maximum overshoot while heating | Immediate Off, also in Eurom Eco. | Passed (0.8.0b8, Band control); Eurom Eco not yet |
| H05 | Operating mode Eurom Eco | Eurom gets the Eco preset; no physical setpoint is sent. | Partly (0.8.0): Eco sent without setpoint, ran only about 30 s |
| H06 | Operating mode 1:1 passthrough | Target and Off/Auto (as Heat) are forwarded to the Eurom. | Not yet tested |
| H07 | Manual power Medium | Eurom runs Medium and returns to Automatic after the expiry time. | Passed (0.8.0b8) |
| H08 | Change the stage on the Eurom or in its app | Adopted as Manual power; shown in the Regelpad (Handbediening) and in the *last_change_source* attribute of Control status. | Passed (0.8.0b7, b8) |
| H09 | Change the setpoint on the Eurom or in its app (Physical Setpoint Override on) | Virtual target follows; Operating mode is unchanged. | Passed (0.8.0b8) |
| H10 | Switch the Eurom off on the device | Virtual thermostat goes Off and stays Off until it is turned on again. | Passed (0.8.0b7) |
| H11 | Restart Home Assistant, and separately reload only the integration | No commands before Home Assistant has started and the Eurom is available; then normal control. | Not yet tested |
| H12 | Run the Smart Heating Control schedule for a day | SHC only sets Auto and a target; no manual override is reported because of VCC. The SHC-koppeling tab shows no warnings. | Not yet tested |
| H13 | Add room sensors and an outdoor source in Configure | Thermostat shows the room temperature; Sensoren tab lists every sensor as used. | Not yet tested |
| H14 | Learning control at intervention factor 0 % for a few days | Heater is switched as in Band control; Learning status and the Leren tab show learned bands. | Not yet tested |
| H15 | Raise the intervention factor step by step (for example 25, 50 %) | Stages follow the block plan; no off-on flapping within 5 minutes; room stays near target. | Not yet tested |
| H16 | Let the heater reading reach the Maximum heater reading in learning control | Immediate Off. | Not yet tested |
| H18 | Change the stage on the Eurom, switch it off and on again on the device | VCC sends nothing and follows the device (the mode unchanged or Off, the stage as fan mode, *hand_control_until* set); after the Manual power and hand control duration, or when Auto is chosen on the card, VCC regulates again. | Passed (0.8.0b7, b8) |
| H19 | Choose Auto on the thermostat card after a manual stage | Fan back to Auto, hand control ended, VCC chooses the stage. | Passed (0.8.0b6) |
| H20 | In Auto, press a fan button (Low/Medium/High) on the card | The mode stays Auto; the Eurom runs that stage and VCC switches it on and off around the target. | Passed (0.8.0b8) |
| H21 | During hand control, change the setpoint on the Eurom and wait 15 s | Hand control ends, the target follows the Eurom, VCC chooses the stage again and overrides the Eurom's Auto. | Passed (0.8.0b7, b8); re-check on 0.8.0 with the dial turned slowly to room temperature (fix in b9) |
| H22 | Let Smart Heating Control switch the thermostat on, and press "automatisch" in SHC | The card only shows Uit and Automatisch; SHC sends Auto, never Heat. Stage, setpoint and on/off on the Eurom still start or end hand control as in H18 and H21. | Passed (0.8.0b8) |
| H17 | Open the VCC sidebar page as a non-admin user | All tabs visible, nothing can be changed. | Not yet tested |
| H23 | In the VCC page, open the heater fold and use the control panel: Off/Auto, target ± 0.5, operating mode, a manual stage | Same effect as on the thermostat card and the select entities; each change appears in the Regelpad. | Not yet tested |
| H24 | On the Sensoren tab add a room sensor, then restart Home Assistant | The sensor is still in the list and in Configure, and is used for the room temperature. | Not yet tested |

For each test, record: the version, the Operating mode and Manual power, what VCC requested, what Home Assistant reported for the Eurom, what the heater actually did, and pass, fail or unverified.

Report a failure as a [GitHub issue](https://github.com/wilpatat/ha-virtual-climate-controller/issues) with the bug report template. Do not publish entity names that identify you, hostnames, IP addresses, tokens or context IDs.
