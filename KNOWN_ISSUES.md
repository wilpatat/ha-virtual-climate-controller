# Known issues and limitations (alpha)

Last reviewed for v0.6.3. Items marked *unverified in 0.6.0* have not been re-tested since that version unless stated otherwise.

**Status terms:** *Observed* means reported during developer testing of an earlier version; *Open / unverified in 0.6.0* means the new implementation has not yet been validated on hardware. Suspected causes are not confirmed facts.

| ID | Status | Evidence / limitation | Next validation |
|---|---|---|---|
| KI-01 | Open / unverified in 0.6.0 | In v0.5.1 physical setpoint changes appeared as `External candidate` but the virtual setpoint did not update reliably. v0.6.0 groups physical changes. | Set physical target once, wait >2 s, check virtual target and group acceptance. |
| KI-02 | Open / unverified in 0.6.0 | Physical Low/Medium/High changes were visible in HA but not consistently adopted by the virtual fan. | Test independent fan changes and simultaneous setpoint + fan changes separately. |
| KI-03 | Open | Smart Heating Control can identify virtual changes as manual overrides. SHC's **schedule Auto** and the climate entity's HVAC `heat` are different concepts; observed SHC calls explicitly used `heat` after clearing an override. | Trace SHC `call_service`, virtual `state_changed`, override state and source context. |
| KI-04 | Open / unverified in 0.6.0 | Earlier startup synchronization began before HA finished startup. v0.6.0 waits for HA startup and physical availability, but its startup behavior is untested on hardware. | Full HA restart, integration reload, delayed physical availability, reconnect. |
| KI-05 | Open | One earlier test showed repeated OFF requests every 10 s, with HA-reported OFF after 20 attempts. Whether the heater actually continued heating is unknown. | Log sent requests, HA feedback and observed heater power separately. |
| KI-06 | Open | Setting physical temperature on the tested Eurom can move its operating mode to Auto. Fan/preset commands may also change mode as firmware side effects. | Record grouped physical temperature, HVAC, fan and preset transitions. |
| KI-07 | Design limitation | Custom power mode does not write the physical setpoint, so the physical thermostat setpoint is not an independent fallback cutoff. | Keep independent device thermal protection and supervised testing. |
| KI-08 | Compatibility limitation | Custom power assumes `low`, `medium`, `high` fan modes; Eco assumes an `eco` preset. | Validate supported attributes and real behavior on each new device. |
| KI-09 | Open | Grouping a setpoint and fan change treats the fan as a possible side effect. Two intentional actions inside one grouping window may therefore not both be adopted. | Test rapid sequential manual adjustments and document ambiguity. |
| KI-10 | Open | `hvac_action`/fan status may not prove actual heat production; SHC learning may depend on reported heating activity. | Compare HA `hvac_action`, physical HVAC, and measured electrical heating activity if available. |
| KI-11 | UX limitation | The integration exposes the linked physical entity, but does not provide an embedded native navigation button inside the standard climate dialog. | Use the dashboard button documented in the README. |
| KI-12 | Open | Normal settings reevaluation is debounced, but all combinations of setting changes and pending manual-change groups are not yet hardware-tested. | Exercise simultaneous setting edits, physical overrides and immediate OFF. |

## Previously observed working behavior

- Basic one-to-one virtual wrapper in early testing.
- Comfort temperature cutoff at/above virtual target in v0.4.4 testing.
- Physical OFF/ON takeover in some v0.5.1 tests.
- Medium fan request and HA feedback confirmation in a later developer test.

These observations do not establish full v0.6.0 compatibility or hardware safety.

## Reporting problems

Include integration version, Home Assistant version, physical integration/device, physical entity attributes (`hvac_modes`, `fan_modes`, `preset_modes`, `target_temp_step`), Power Control and Physical Override switch states, exact timestamps, and redacted logs.

Separate **command requested**, **service sent**, **HA-reported state**, and **independently observed hardware behavior**. Never publish IPs, account IDs, keys, context IDs, tokens or private screenshots.
