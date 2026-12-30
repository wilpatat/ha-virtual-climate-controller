# Diagnostic entities

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

The VCC sidebar panel shows every detail of a decision. The device keeps only a few sensors, in its *Diagnostic* section, for dashboards, history graphs and automations. Entity names follow the Home Assistant language (Dutch or English); entity ids are the same in every language (`sensor.<device>_room_temperature`, also on a Dutch install):

| Sensor | Enabled | Notes |
|---|---|---|
| Room temperature | yes | Attributes: the source and, with a sensor group, which sensors were used or skipped. |
| Outdoor temperature | yes | Attributes: the source and its age. |
| Control status | yes | The state is in your Home Assistant language; use the attribute `status_en` (always English) in automations. Other attributes: the last decision reason, the last action, the command feedback and the last change source. |
| Requested power percent | yes | Attributes: every step of the calculation (the forecasts are not stored in the recorder). |
| Situation | yes | Not diagnostic. What the heater does in one word (Heating, At target, Too warm, …), with the reason in plain words in the attribute `explanation`, in your Home Assistant language. Used by the dashboard. |
| Heater lead | yes (new installs) | How much too warm the Eurom reads. Shown on the dashboard; existing installs keep their setting. |
| Hot water today (Tapwater vandaag) | yes | A house sensor (device *VCC Huis*, not a heater): litres of hot water today, from the water meter, or counted from the flow where there is no meter. |
| Band advice, Learned advice | no | Enable them under the device's entities if you want their history. |

The physical thermostat is not reachable from the standard climate dialog. To open it from a dashboard, add a button:

```yaml
type: button
name: Open heater
icon: mdi:open-in-new
entity: climate.your_heater
tap_action:
  action: more-info
```

The integration's icon and logo are in `custom_components/virtual_climate_controller/brand/`; Home Assistant 2026.3 and later shows them.

