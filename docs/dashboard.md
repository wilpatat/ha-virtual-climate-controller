# A dashboard from standard cards

VCC does not ship a dashboard card of its own. A custom card is JavaScript that has to keep up with every Home Assistant frontend release; standard cards are kept working by Home Assistant itself, and Smart Heating Control uses them too. VCC provides:

- the **Situation** sensor per heater: a fixed key as its state (`heating`, `at_target`, `too_warm`, `waiting`, `manual`, `hand_control`, `off`, `eco`, `passthrough`, `starting`, `unavailable`, shown translated) and the attributes `explanation` (the reason in plain words, Dutch or English after your Home Assistant language), `stage`, `too_cold` and `image`;
- a **house picture** per situation, served at `/virtual_climate_controller_panel/huis/<name>.svg` (`heating`, `at_target`, `cooling`, `off`, `unavailable`);
- the action **`virtual_climate_controller.generate_dashboard`**, which returns a complete dashboard in YAML with your own entity ids filled in.

## Making the dashboard

1. *Developer tools → Actions*, pick **Virtual Climate Controller: Make dashboard**, choose the style and press *Perform action*.
2. Copy the text under `yaml:` from the response.
3. *Settings → Dashboards → Add dashboard → New dashboard from scratch*, open it, *Edit dashboard → ⋮ → Raw configuration editor*, paste and save.

Run it again after adding a heater or moving one to another area: the views follow the areas of the VCC devices (or of the heater when the VCC device has none).

![Huis view](images/dashboard-huis.png)

| View | Cards |
|---|---|
| **Huis** | Markdown with heaters on, the average and the coldest room and a table of all rooms with their situation; the outdoor temperature; a tile per room with the target (tap to open the room); a 24-hour history of all rooms. |
| **Per room** | The house picture (picture elements card) with the room temperature, the situation and outside; the thermostat with Off/Auto and the manual stage; tiles for the room, what the heater reads, how much too warm it reads and outside; the reason; a 6-hour history. |

![One room, dark theme](images/dashboard-donker.png)

### Mushroom style

`style: mushroom` replaces the thermostat and the tiles with [Mushroom](https://github.com/piitaya/lovelace-mushroom) cards: chips at the top, a Mushroom climate card per room and a Mushroom template card with the reason. The house picture and the history stay standard cards. Install Mushroom from HACS (Frontend) first.

## Dependencies and checks

| Needs | Version | Checked by |
|---|---|---|
| Home Assistant | 2024.10.0 or newer (heading card, tile `state_content`, card features) | `hacs.json` (HACS refuses older), and a repair issue *Home Assistant is too old for the VCC dashboard* at startup for manual installs |
| Mushroom (only for `style: mushroom`) | 5.0.0 or newer, written against 5.5.0 | The action looks for a Mushroom dashboard resource; when it is missing it warns in the response and raises the repair issue *Mushroom cards are missing*, which clears itself the next time Mushroom is found |

The versions live in `custom_components/virtual_climate_controller/dashboard_dependencies.json`; a test keeps the Home Assistant version equal to `hacs.json`.

In CI:

- **Tests** (every push and PR): pytest on the pinned Home Assistant, hassfest and the HACS check.
- **Compatibility** (weekly, `.github/workflows/compat.yml`): the tests on the newest Home Assistant release, and a comparison of the newest Mushroom release with `mushroom_checked`. Either one opens an issue when something needs a look.
- **Dependabot** (weekly): updates the GitHub actions and the pinned test package, which moves the Home Assistant version the tests run against. Each update is a PR that runs the tests.
