# Developer documentation

This is reference documentation for developers and advanced users: which module does what, and
how the pieces fit together. For what VCC does today as a user, read the [project
README](../../README.md) first — this set does not repeat it, only goes deeper.

It describes the code on `develop`. For planned or future work, see
../ROADMAP.md. For the automated tests and the hardware checklist, see
[../TESTING.md](../TESTING.md).

## Pages

1. [Architecture and the control chain](architecture.md) — the modules involved in one decision,
   from a sensor state change to a command on the heater, and how they are wired together.
2. [Operating modes](modes.md) — 1:1 passthrough, Band control, Eurom Eco and Learning control:
   what each one is in code terms, and how `Controller.evaluate()` picks between them.
3. [Measuring and lead estimation](measuring.md) — `LeadEstimator`, `LeadLearner` and
   `LeadSafetyNet`: how VCC turns a heater's own, too-warm reading into a room estimate.
4. [Learning the room](learning.md) — `Learner`, `Advisor` and `Executor`: how VCC learns how
   much power the room needs and carries it out in 30-minute blocks.
5. [The sidebar panel and entities](panel.md) — the websocket API behind the VCC panel, and the
   Home Assistant entities each heater exposes.
6. [Configuration and settings](settings.md) — every setting, what it does, which module reads
   it, and its default.
7. [The dashboard builder](dashboard-builder.md) — how `generate_dashboard` turns a heater's
   entities into a Lovelace dashboard.
8. [Export and restore](backup.md) — what a backup contains, how it is validated, and how a
   restore is applied.
9. [Troubleshooting for developers](troubleshooting.md) — where to look in the code for the
   symptoms in the README's troubleshooting section, and how to reproduce them with a test.

## Diagram conventions

Diagrams in this set use [Mermaid](https://mermaid.js.org/), which GitHub renders inline; no
extra tooling is needed to read them. Screenshots referenced here live under
[../images/](../images/), are the same ones used in the main README, and show only mock data from the local test Home Assistant.
