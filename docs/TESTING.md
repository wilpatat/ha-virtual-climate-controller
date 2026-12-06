# v0.6.0 test protocol

> **Experimental heating controller. Test only under direct supervision. Keep physical OFF access available. Do not rely on HA software as an independent safety cutoff.**

## Preparation

1. Back up the working v0.5.2 integration and HA configuration; note entity IDs and settings.
2. Install v0.6.0 over the existing `custom_components/eurom_virtual_climate` folder, then restart HA without deleting the config entry.
3. Record Home Assistant and underlying climate integration versions; note supported `hvac_modes`, `fan_modes`, `preset_modes`, temperature precision and target step.
4. Enable **Detail** logging and record the physical and virtual entity states before each test.
5. Set Power Control Enabled **ON**, Physical Setpoint Override Enabled **ON**, Command feedback delay **2 s**, and a known stability delay. Test one scenario at a time unless testing grouping explicitly.

## Test cases

| ID | Action | Expected outcome | Evidence to record |
|---|---|---|---|
| T01 | Power Control OFF; change virtual target, HVAC, preset and fan | One-to-one forwarding; physical changes mirror back | Before/after both entities and service calls |
| T02 | Power Control ON + Comfort; set virtual target above current temperature | Auto fan selects Low/Medium/High according to thresholds and stability delay | Delta, desired power, physical fan, confirmation |
| T03 | With heating active, lower virtual target to or below measured temperature | Immediate physical HVAC OFF request; no normal debounce delay | OFF request time, HA confirmation, actual heater behavior |
| T04 | Trigger maximum overshoot condition | Immediate physical OFF request even in Eco | Threshold, temperature, request/confirmation times |
| T05 | Select Eco while Power Control ON | Physical Eco preset requested; no repeated conflicting physical HVAC Auto command | Service log, preset and physical HVAC feedback |
| T06 | Change only physical setpoint once; wait >2 s | Virtual target adopts physical value; virtual Eco/Comfort and HVAC remain unchanged | Group candidate, acceptance, virtual target |
| T07 | Change only physical fan to Low, Medium or High; wait >2 s | Virtual fan override adopts selected value | Physical fan and virtual fan, feedback status |
| T08 | Change physical setpoint; observe firmware Auto/fan changes in same 2-s group | Setpoint adopted, virtual HVAC and preset preserved; side-effect fan not automatically adopted | All physical attribute changes with timestamps |
| T09 | Turn physical heater OFF without a pending own OFF request | Virtual HVAC becomes OFF after verification and stays OFF until new virtual/SHC command | HA state, virtual HVAC, command history |
| T10 | Switch physical HVAC Heat/Auto without turning Off | Virtual HVAC should not automatically mirror Heat/Auto | Physical and virtual HVAC history |
| T11 | Change Medium, High and hysteresis settings quickly | One normal reevaluation after 1.5 s idle; stability delay still applies | Settings timestamps, evaluations, commands |
| T12 | Change settings while measured temperature requires OFF | OFF must not be delayed by settings debounce | OFF request latency |
| T13 | Disconnect physical climate, then reconnect | Commands pause while unavailable; recovery triggers resynchronization | Offline/online status, pending commands, physical feedback |
| T14 | Full HA restart with physical heater delayed | No physical control before HA started; synchronization after availability | Startup logs and command timestamps |
| T15 | Reload only the integration while HA is running | Initialization proceeds without waiting for a future global start event | Reload time and synchronization logs |
| T16 | Let Smart Heating Control run its schedule; clear override | SHC `heat` command is accepted as virtual Heat; no erroneous Auto/Heat reversal | SHC `call_service`, virtual state, manual override sensor |
| T17 | Change physical setpoint while SHC is active | Virtual target changes as designed; SHC override behavior recorded separately, not assumed | SHC decision, override state, virtual target |
| T18 | Request same physical fan repeatedly or supersede it quickly | No stale command overwrites newer desired state | Command IDs/status, actual physical fan |
| T19 | Open linked physical entity from dashboard example | Physical climate More Info opens | UI confirmation |
| T20 | Review number/switch entities | Descriptions and current setting values visible | Entity attributes/screenshots with private data redacted |

## Acceptance criteria

- No regression in Comfort temperature cutoff, hysteresis, Eco, or 1:1 mode.
- Physical setpoint, independent fan, and physical OFF changes are either adopted or produce an explicit, explainable rejection.
- Own command feedback is not misclassified as manual input.
- OFF requests are not blocked by the 1.5-s settings debounce or 2-s physical-change grouping.
- Offline behavior does not create uncontrolled retry loops.
- SHC schedule and manual override behavior are explicitly tested, not inferred from labels.

## Record each test

```text
Test ID:
Date/time:
Integration version / physical device:
Power Control / Physical Override:
Virtual HVAC / preset / fan / target:
Physical HVAC / preset / fan / target / measured temperature:
Command sent:
HA-reported feedback:
Actual heater behavior:
Feedback/Control status:
Pass / Fail / Unverified:
Notes:
```

Do not publish identifying entity names, hostnames, IP addresses, tokens, account identifiers or raw context IDs.
