# Virtual Climate Controller for Home Assistant

[![Release](https://img.shields.io/github/v/release/wilpatat/ha-virtual-climate-controller)](https://github.com/wilpatat/ha-virtual-climate-controller/releases/latest)

> **Experimental alpha. Not suitable as an unattended heating safety controller.** The current version and its changes are listed under [Releases](https://github.com/wilpatat/ha-virtual-climate-controller/releases) and in the [changelog](CHANGELOG.md).

A configurable virtual `climate` entity that wraps an existing Home Assistant climate entity. It can either mirror the underlying device or manage heating power using temperature difference, hysteresis and a stability delay. The first development and hardware experiments use a Eurom heater through Home Assistant; support for other climate devices has **not** been validated.

**Repository/project name:** Virtual Climate Controller  
**Current integration domain:** `eurom_virtual_climate` (kept for compatibility with existing installations). This is **not** a renamed integration and changing the folder/domain will break the existing config entry.

## What it does

- Select a physical climate entity from the integration setup UI. No device entity ID is hardcoded.
- Create a virtual climate entity that behaves like a plain heating thermostat: **Off** and **Heat**, a target temperature, the current temperature and `hvac_action`. Schedulers such as Smart Heating Control see nothing Eurom-specific.
- **Operating mode** (configuration select): **Learning control** (default) learns how much power the room needs and mixes that with band control by the *Intervention factor*; **Band control** calculates a Low/Medium/High stage; **Eurom Eco** requests the physical Eco preset and leaves power selection to the device; **1:1 passthrough** forwards the thermostat to the physical device, subject to the software overshoot guard.
- **Manual power** (configuration select): Automatic, or a fixed Low/Medium/High/Off stage that returns to Automatic after the *Manual power expiry* time (default 120 minutes).
- Configure Medium and High thresholds, hysteresis, stability delay, maximum overshoot and command feedback delay per heater.
- Log decisions and expose feedback/diagnostic entities, with Basis / Detail / Debug levels.
- Experimental detection of physical/app changes, including setpoint, fan mode and external Off.

## How power control works

In Band control, `delta = virtual target - current temperature`. Default thresholds are Medium at 2 °C, High at 3 °C, hysteresis 0.5 °C and stability delay 60 seconds. Manual power `auto` uses the calculated band; selecting Low/Medium/High overrides the chosen power, **not** the temperature cutoff. At/above the virtual target, the integration requests physical HVAC Off. An additional configurable overshoot threshold requests Off, including during Eco.

**Important Eurom finding:** `climate.set_temperature` on the tested heater can switch the physical device into automatic operation. In Band control and Eurom Eco, this integration intentionally **does not send a physical setpoint**. It sends fan-mode commands in Comfort, an Eco preset request in Eco, and HVAC Off when needed. Consequently, the physical thermostat setpoint is **not** a fallback safety limit for custom power control.

## Installation via HACS (recommended)

1. In Home Assistant open **HACS → ⋮ → Custom repositories**.
2. Add `https://github.com/wilpatat/ha-virtual-climate-controller` with type **Integration**.
3. Search for **Eurom Virtual Climate** in HACS, open it and choose **Download**. If you already installed it by hand, HACS takes over the existing `custom_components/eurom_virtual_climate` folder; the config entry and entity IDs are kept.
4. Restart Home Assistant.

New versions then appear under **Settings → Updates** and in HACS, with their version number and release notes.

## Installation (manual)

1. Back up your Home Assistant configuration and the existing integration folder.
2. Copy `custom_components/eurom_virtual_climate/` into `/config/custom_components/eurom_virtual_climate/`.
3. Restart Home Assistant.
4. Go to **Settings → Devices & services → Add integration**, search for **Eurom Virtual Climate**, and select the physical `climate` entity.
5. Inspect the device's virtual climate, settings, Operating mode and diagnostics.
6. Test under direct supervision. Begin with Operating mode **1:1 passthrough** and verify the physical device's supported modes before enabling Band control.

If upgrading an existing installation, **do not delete and re-add the integration**. Preserve its config entry and entity IDs.

## Open the linked physical thermostat

The integration exposes the linked physical climate entity as a diagnostic sensor. In a standard Home Assistant dashboard, add a button pointing to that entity (replace the example ID with your actual physical entity):

```yaml
type: button
name: Open physical climate
icon: mdi:open-in-new
entity: climate.example_heater
tap_action:
  action: more-info
```

This is a dashboard shortcut, not an embedded button in the native climate dialog.

## How learning control works

Learning control watches calm 30-minute periods with the heater running and learns how much power the room needs per °C between room and outdoor, separately per 2 °C outdoor band, with older data fading over a 7-day half-life. Periods with another heat source or missing values are skipped. Its advice is that base power plus a correction for the remaining shortfall and a slow integrator.

The **Intervention factor** (0–100 %, default 0 %) decides how much of that advice is used: 0 % behaves exactly like band control, 100 % uses only the learned advice. The requested percentage is carried out in 30-minute blocks between two adjacent stages (for example 20 minutes Medium and 10 minutes Low), with at least 5 minutes per stage.

With learning active, VCC also switches off when the room is the maximum overshoot above target, or when the Eurom reading reaches the **Maximum heater reading** (default 30 °C). The **Reset learned values** button discards what was learned. Diagnostic sensors show the band advice, learned advice, requested power percent (with every step of the calculation as attributes), the block plan and the learning status.

## Settings

| Setting | Default | Purpose |
|---|---:|---|
| Medium threshold | 2 °C | Medium power band |
| High threshold | 3 °C | High power band |
| Minimum temperature change | 0.5 °C | Hysteresis |
| Stability delay | 60 s | Required stable demand before changing power |
| Maximum overshoot | 1 °C | Software request for physical Off |
| Command feedback delay | 2 s | Delay before checking state feedback |
| Operating mode | Learning control | Learning control, Band control, Eurom Eco or 1:1 passthrough |
| Intervention factor | 0 % | Share of the learned advice in learning control |
| Maximum heater reading | 30 °C | Learning control switches off at or above this Eurom reading |
| Learning response to shortfall / slow correction | 30 %/°C, 10 %/°C/h | Tuning of the learned advice (disabled entities by default) |
| Heater lead on Low / Medium / High, lead lag | 2.3 / 3.5 / 5.9 °C, 22 min | Heater model for the room estimate (disabled entities by default) |
| Manual power | Automatic | Temporary fixed stage |
| Manual power expiry | 120 min | When a manual stage returns to Automatic (0 = never) |
| Physical Setpoint Override Enabled | ON for new configs | Experimental adoption of physical/app changes |
| Logging level | Basis | Basis / Detail / Debug |

## Measuring (Options)

Open **Settings → Devices & services → Eurom Virtual Climate → Configure**:

- **Room temperature sensors**: one or more sensors; per sensor *include*, *weight* and *correction* (°C). The thermostat shows their weighted average.
- Without room sensors VCC estimates the room as the Eurom reading minus the heater lead, which builds up while the Eurom heats.
- **Weather** and **Outdoor temperature sensor**: the weather entity is used first; the last value is kept for at most 3 hours.

Band control still uses the Eurom reading. Learning control uses the room and outdoor values.

## Device compatibility

This is a **generic wrapper design**, not a universal climate controller. Custom power control assumes the underlying entity reports usable temperature and supports `fan_mode` values `low`, `medium`, `high`; Eco additionally assumes a `preset_mode` of `eco`. Device firmware may change HVAC modes as a side effect of setting a fan mode or preset. Only the observed Eurom setup has been exercised by the developer; other brands and integrations need separate validation.

## Current limitations and known issues

See [KNOWN_ISSUES.md](KNOWN_ISSUES.md). Most importantly:

- v0.6.0 introduces grouped physical setpoint/fan change detection. Its reliability on the real device **has not yet been validated**.
- Smart Heating Control may treat virtual state changes as manual overrides; source attribution is not yet reliable.
- v0.6.0 waits for `homeassistant_started` (or detects that HA is already running) before initial reconciliation. This behavior still needs live restart/reload validation.
- Physical HVAC Off feedback has sometimes required many repeated requests (20 observed in one test). A successful service call is not proof that the heater has switched off.
- Eco/Comfort behavior and device mode side effects need further hardware testing.

## Safety

This is experimental software, **not an independent safety device**. If Home Assistant, the network, device integration, or heater fails, the controller may be unable to stop heating. Retain the heater's built-in thermal protection, avoid unattended operation during testing, and never rely on this integration as the sole temperature cutoff.

## Screenshots

Screenshots can be added to `docs/images/` after removing private hostnames, addresses, usernames, context IDs and other identifying details. The initial repository package intentionally includes no private Home Assistant screenshots.

## Development and feedback

Please include your Home Assistant version, underlying climate integration, supported `hvac_modes`, `fan_modes`, `preset_modes`, steps to reproduce and sanitized Basis/Detail logs in bug reports. Never post access tokens, public tunnel addresses, private IPs or personal identifiers.

See [CHANGELOG.md](CHANGELOG.md), [KNOWN_ISSUES.md](KNOWN_ISSUES.md) and the [v0.6.0 test protocol](docs/TESTING.md).

## License

MIT. See [LICENSE](LICENSE).
