# Troubleshooting

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

- **Start with the sidebar panel, not the logs.** The room's **Regelpad** shows what VCC measured and decided, and why; *Regelpad exporteren* under **Instellingen** saves the last 7 days of decisions as a JSON file for a bug report. Names and ids are removed from that file, so you can attach it as it is.
- **The heater does not react.** Check the room's **Regelpad** first: a recent manual change on the device (hand control), or a scheduler command, can be holding the stage.
- **The room temperature looks wrong.** Check **Sensoren** on the room's page: a sensor shown as not *used* has dropped out (unavailable, or claimed by another VCC heater). Without a room sensor, see *Maximum reads too warm* and *Calibrate* under [Room and outdoor temperature](learning-control.md#room-and-outdoor-temperature).
- **A heater stays on a lower stage than expected.** Look for "Teruggeschakeld" on its card or in **Elektrische verwarming**: the room or house maximum is reached. See [House power limit](house-power-limit.md#house-power-limit).
- **Learning control looks like it is doing nothing.** At 0 % intervention factor it behaves exactly like band control by design; raise it gradually once the advice under **Optimalisatie** looks sensible.
- **A dashboard action fails or looks outdated.** Re-run **Virtual Climate Controller: Make dashboard** after adding a heater or moving one between areas; see [docs/dashboard.md](../dashboard.md) for the Home Assistant and Mushroom versions it needs.
- Still stuck? See [Feedback and contributing](../../README.md#feedback-and-contributing) and the [known issues](../../KNOWN_ISSUES.md).

