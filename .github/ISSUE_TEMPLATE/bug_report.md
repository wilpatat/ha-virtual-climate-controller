---
name: Bug report
about: Report a reproducible issue with Virtual Climate Controller
title: "[BUG] "
labels: bug
assignees: ""
---

**Integration version** (Settings → Devices & services → Virtual Climate Controller):
**Home Assistant version:**
**Physical climate integration / device:**
**Supported `hvac_modes`, `fan_modes`, `preset_modes` of the physical entity:**
**Operating mode** (Learning control / Band control / Eurom Eco / 1:1 passthrough) and **Intervention factor**:
**Room sensors / outdoor source configured:** yes / no
**Manual power** (Automatic / Low / Medium / High / Off):
**Physical Setpoint Override Enabled:** on / off
**Scheduler in use** (for example Smart Heating Control, an automation, none):

**Steps to reproduce:**
1.
2.
3.

**Expected behavior:**

**Observed behavior:**

**Timeline** (local times):
- What VCC requested:
- Service call sent to the physical entity:
- State Home Assistant reported for the physical entity:
- What the heater actually did:

**Diagnostics and logs:**
If you can, add a JSON export from the Regelpad tab of the VCC sidebar page. Otherwise set the logging level to Detail, reproduce the problem and paste the relevant lines. The *Control status*, *Last decision reason* and *Command feedback status* sensors help too.

Please remove hostnames, IP addresses, account identifiers, access tokens and context IDs.
