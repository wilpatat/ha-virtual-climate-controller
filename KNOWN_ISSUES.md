# Known issues (v0.5.2)

This list distinguishes observed behavior from suspected causes. **Experimental alpha.**

| ID | Status | Observation | What is not yet known |
|---|---|---|---|
| KI-01 | Open | Physical/app setpoint changes produce `External candidate temperature=...`, but the virtual setpoint did not update in v0.5.1. v0.5.2 adds explicit verification outcomes. | Whether v0.5.2 resolves the live-device behavior. |
| KI-02 | Open | Physical fan Low/Medium/High changes appear in HA history but are not consistently adopted as virtual fan overrides. | Whether debounce, firmware side effects or command tracking suppresses them. |
| KI-03 | Open | Smart Heating Control may show a manual override after a virtual change. Logs show SHC sends `climate.set_hvac_mode: heat` after clearing an override; that is not itself a mapping error. | Whether internally published setpoint/HVAC changes are recognized by SHC as manual and how to distinguish them reliably. |
| KI-04 | Open | On startup, virtual and physical modes/setpoints can differ; controller logs `Physical heater available: resynchronizing`. | Whether startup timing and competing initialization affect reconciliation. |
| KI-05 | Open | Physical HVAC reported `heat` for many 10-second OFF retries, with an OFF confirmation after 20 requests in one test. | Whether this reflects hardware behavior, integration feedback delay or competing commands. |
| KI-06 | Open | Physical fan/preset/setpoint operations can change the physical HVAC mode (Auto/Heat), making command verification difficult. | Exact valid mode combinations for different devices. |
| KI-07 | Design limitation | With custom power enabled, physical setpoint is not synchronized because sending it caused the Eurom to switch to Auto. | Independent thermal protection must be provided by hardware. |
| KI-08 | Compatibility limitation | Power-control and Eco features assume specific `fan_modes` and `preset_modes`. | Other device compatibility has not been tested. |

## Confirmed working in the developer's tests

- Basic virtual-to-physical mirroring in early versions.
- Custom Comfort cutoff when measured temperature reaches/exceeds virtual setpoint, as reported in v0.4.4 testing.
- Physical Off/On takeover in some v0.5.1 manual tests.
- Syntax and limited simulated tests for v0.5.2 feedback logic.

These are **not** comprehensive hardware acceptance tests.

## Reporting an issue

Include: version, device integration, entity attributes (redacted), virtual mode/preset/fan, Power Control setting, expected and actual result, precise timeline, and sanitized logs. Please say whether a result is a sent command, HA-reported status, or directly observed hardware state.
