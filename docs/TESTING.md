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
| `tests/test_panel.py` | Sidebar page registration and its read-only websocket data. |
| `tests/test_panel_settings.py` | Sidebar settings: everyone reads, only admins change, every change is logged. |
| `tests/test_thermostat_contract.py` | What a scheduler such as Smart Heating Control sees: Off and Auto (SHC sends Auto), fan modes as Manual power, target, turn on/off; VCC never changes its own target or mode by itself. |
| `tests/test_operating_mode.py` | The Operating mode select, Manual power expiry, and migrating settings stored by 0.6.3. |
| `tests/test_restart_after_off.py` | Heating restarts after the controller's own OFF (the 0.6.3 stall). |
| `tests/test_late_feedback.py` | A late OFF report from the Eurom is not adopted as a manual change. |
| `tests/test_replay.py` | Real readings of 2026-12-07 (`tests/data/`) replayed through the controller; commands must match the recorded ones. |
| `tests/test_simulator.py` | Closed-loop scenarios with a room and sensor model (`tests/sim/room.py`): cold start, no stall, central heating. |

`tests/conftest.py` contains a fake Eurom that behaves like the real device: no setpoint without firmware Auto, fan off together with HVAC off, Medium and High switch it on, and optionally late state reports.

GitHub Actions (`.github/workflows/tests.yml`) runs pytest, hassfest and the HACS validation on every push and pull request.

## Hardware checklist

Run the items that relate to the change. Set the logging level to **Detail** first and write down the time of each step.

| ID | Action | Expected |
|---|---|---|
| H01 | Thermostat Auto, target 2 °C or more above the room, Band control | Eurom starts on the stage that matches the difference (Low, Medium from 2 °C, High from 3 °C) after the stability delay. |
| H02 | Let the room reach the target | VCC requests HVAC Off at the target; the Eurom reports Off. |
| H03 | Let the room cool below the target after H02 | Heating restarts by itself (no stall). |
| H04 | Raise the room above target plus maximum overshoot while heating | Immediate Off, also in Eurom Eco. |
| H05 | Operating mode Eurom Eco | Eurom gets the Eco preset; no physical setpoint is sent. |
| H06 | Operating mode 1:1 passthrough | Target and Off/Auto (as Heat) are forwarded to the Eurom. |
| H07 | Manual power Medium | Eurom runs Medium and returns to Automatic after the expiry time. |
| H08 | Change the stage on the Eurom or in its app | Adopted as Manual power; shown in *Last change source*. |
| H09 | Change the setpoint on the Eurom or in its app (Physical Setpoint Override on) | Virtual target follows; Operating mode is unchanged. |
| H10 | Switch the Eurom off on the device | Virtual thermostat goes Off and stays Off until it is turned on again. |
| H11 | Restart Home Assistant, and separately reload only the integration | No commands before Home Assistant has started and the Eurom is available; then normal control. |
| H12 | Run the Smart Heating Control schedule for a day | SHC only sets Auto and a target; no manual override is reported because of VCC. The SHC-koppeling tab shows no warnings. |
| H13 | Add room sensors and an outdoor source in Configure | Thermostat shows the room temperature; Sensoren tab lists every sensor as used. |
| H14 | Learning control at intervention factor 0 % for a few days | Heater is switched as in Band control; Learning status and the Leren tab show learned bands. |
| H15 | Raise the intervention factor step by step (for example 25, 50 %) | Stages follow the block plan; no off-on flapping within 5 minutes; room stays near target. |
| H16 | Let the heater reading reach the Maximum heater reading in learning control | Immediate Off. |
| H18 | Change the stage on the Eurom, switch it off and on again on the device | VCC sends nothing and follows the device (the mode unchanged or Off, the stage as fan mode, *hand_control_until* set); after the Manual power and hand control duration, or when Auto is chosen on the card, VCC regulates again. |
| H19 | Choose Auto on the thermostat card after a manual stage | Fan back to Auto, hand control ended, VCC chooses the stage. |
| H20 | In Auto, press a fan button (Low/Medium/High) on the card | The mode stays Auto; the Eurom runs that stage and VCC switches it on and off around the target. |
| H21 | During hand control, change the setpoint on the Eurom and wait 15 s | Hand control ends, the target follows the Eurom, VCC chooses the stage again and overrides the Eurom's Auto. |
| H22 | Let Smart Heating Control switch the thermostat on, and press "automatisch" in SHC | The card only shows Uit and Automatisch; SHC sends Auto, never Heat. Stage, setpoint and on/off on the Eurom still start or end hand control as in H18 and H21. |
| H17 | Open the VCC sidebar page as a non-admin user | All tabs visible, nothing can be changed. |

For each test, record: the version, the Operating mode and Manual power, what VCC requested, what Home Assistant reported for the Eurom, what the heater actually did, and pass, fail or unverified.

Report a failure as a [GitHub issue](https://github.com/wilpatat/ha-virtual-climate-controller/issues) with the bug report template. Do not publish entity names that identify you, hostnames, IP addresses, tokens or context IDs.
