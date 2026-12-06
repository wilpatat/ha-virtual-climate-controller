# Changelog

This is a concise development history based on the experimental iterations. No stable release has been made.

## 0.5.2 - Feedback diagnostics
- Explicit accepted/rejected/error outcomes for physical-change candidates.
- Improved debounce timer handling and verification logging.

## 0.5.1 - HVAC mapping guard
- Prevent physical `heat`/`auto` transitions from being interpreted as virtual HVAC mode changes in custom power control.

## 0.5.0 - Physical change monitor
- Introduced per-property command feedback and candidate external-change detection.
- Added feedback delay and physical override controls.

## 0.4.4 - OFF feedback and temperature step
- OFF requests, HA state confirmation and bounded retry interval.
- Virtual temperature step and limits sourced from physical entity attributes.

## 0.4.3 - Reduced physical commands
- Stopped physical setpoint writes in custom power mode after observing Auto-mode side effects.

## 0.4.2 - Power Control Enabled
- Added switch between one-to-one mirror and custom power control.

## 0.4.1 - Startup and overshoot
- Initial reconciliation and overshoot cutoff, later refined.

## 0.4.0 - Fan override and logging
- Added virtual fan Auto/Off/Low/Medium/High and Basis/Detail/Debug.

## 0.3.0 - Eco and Comfort
- Added virtual HVAC Auto/Heat and Eco passthrough.

## 0.2.0 - Power bands
- Added thresholds, hysteresis, stability delay and diagnostics.

## 0.1.0 - Virtual wrapper
- Initial one-to-one climate wrapper.
