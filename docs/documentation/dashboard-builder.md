[← Developer documentation index](README.md)

# The dashboard builder

Implemented in `dashboard.py`. For what the result looks like and which Home Assistant/Mushroom
versions it needs, see the README's [dashboard section](../user/dashboard-from-standard-cards.md#a-dashboard-from-standard-cards)
and [docs/dashboard.md](../dashboard.md) — this page is how it's built, not what it produces.

```mermaid
flowchart TD
    Svc["Service call:\nvirtual_climate_controller.generate_dashboard\n(style: standard | mushroom)"] --> Async["async_generate()"]
    Async --> Check["async_check_versions() /\nasync_resource_loaded()"]
    Check -->|HA or Mushroom too old/missing| Issue["Repair issue\nISSUE_HA_OLD / ISSUE_MUSHROOM"]
    Async --> Entities["heater_entities()\n(entity/device/area registries)"]
    Entities --> Build["build()"]
    Build --> House["_house_view()\n(heaters on, averages, coldest room,\nroom table, 24h history)"]
    Build --> Room["_heater_view() per room\n(house picture, thermostat, readings,\nplain-language reason, power gauges, 6h history)"]
    House --> Dump["dump()\n(YAML serialization)"]
    Room --> Dump
    Dump --> Resp["Service response: yaml"]
```

- **`heater_entities()`** collects, for every VCC heater, its entities and area from the entity,
  device and area registries — this is why re-running the service after adding a heater or
  moving one between areas is needed (see the README's troubleshooting section): the generated
  dashboard is a snapshot, not something that updates itself.
- **`build()`** assembles one **House** view (`_house_view()`) and one view per room
  (`_heater_view()`), using the house picture per situation (`_picture`) and the same cards
  Smart Heating Control uses, so the dashboard looks consistent with it.
- **`async_check_versions()`/`async_resource_loaded()`** check the installed Home Assistant
  version and, for the Mushroom style, that the Mushroom Lovelace resource is actually loaded,
  against `dashboard_dependencies.json`. Either check failing raises a Home Assistant repair
  issue (`ISSUE_HA_OLD`, `ISSUE_MUSHROOM`) instead of generating a dashboard that would silently
  not render.
- **`dump()`** serialises the built views to YAML with a custom string representer (so the
  output pastes cleanly into Home Assistant's raw configuration editor — see `CHANGELOG.md`'s
  0.9.1 entry for the bug this exact behaviour fixed) and the service returns that YAML as its
  response, for the user to copy into a dashboard.

![House view: all heaters, the coldest room and the 24-hour history](../images/dashboard-huis.png)

![One room: the house picture, the thermostat and why it is heating](../images/dashboard-ruimte.png)
