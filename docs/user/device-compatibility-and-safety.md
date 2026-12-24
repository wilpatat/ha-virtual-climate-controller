# Device compatibility and safety

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

VCC is written as a generic wrapper, but power control assumes a heater entity that reports a temperature and offers `fan_mode` values `low`, `medium` and `high`; Eurom Eco assumes a preset `eco`. Heater firmware may change its mode as a side effect of a stage or preset command. Only the developer's Eurom has been tested; other heaters need their own careful test.

This is experimental software, **not a safety device**. If Home Assistant, the network, the heater's integration or its cloud fails, VCC may be unable to switch the heater off, and the heater's own setpoint is not a fallback (see [Using VCC day to day](using-vcc-day-to-day.md#using-vcc-day-to-day)). Keep the heater's built-in thermal protection, do not run it unattended while testing, and never rely on this integration as the only temperature cutoff.

