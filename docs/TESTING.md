# Test protocol

**Use direct supervision and keep physical heater controls accessible.**

1. Record Home Assistant version and physical climate entity attributes (`hvac_modes`, `fan_modes`, `preset_modes`, `target_temp_step`). Redact identifying information.
2. Power Control OFF: verify one-to-one HVAC, fan, preset and setpoint changes both directions.
3. Power Control ON + Comfort: test virtual fan Auto and manual Low/Medium/High; observe physical feedback and temperature-based OFF.
4. Power Control ON + Eco: verify Eco request and absence of repeated competing HVAC Auto commands.
5. Change physical setpoint and wait longer than Command feedback delay. Record `External candidate`, verification outcome and virtual target.
6. Change physical fan independently. Record the virtual fan and command-feedback status.
7. Turn physical heater OFF. Verify whether virtual HVAC becomes OFF without unintended restart.
8. Restart HA, then test physical device temporarily unavailable and available again. Record synchronization timeline.
9. Test SHC schedule and override clearing. Capture service calls and virtual state changes, separating SHC commands from physical firmware feedback.

For each step report: **command sent**, **HA state reported**, and **actual device behavior** separately. Do not assume successful service execution proves the hardware acted.
