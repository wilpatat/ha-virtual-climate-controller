# Upgrading from `eurom_virtual_climate`

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

Versions up to and including 0.8.1 used the domain `eurom_virtual_climate`. From 0.9.0 the domain is `virtual_climate_controller`; Home Assistant cannot rename a config entry's domain in place, so each heater needs a fresh config entry, and its entity IDs change. To upgrade:

1. On the old version, export every heater's settings and learned data (**Instellingen** on the room's page, *Backup downloaden*) and save the files somewhere safe.
2. Update the integration (HACS or manual copy) to this version and restart Home Assistant.
3. Remove each old `eurom_virtual_climate` heater under **Settings → Devices & services** (the integration itself may already be gone if you installed over the old folder).
4. Add the integration again for each heater (**Settings → Devices & services → Add integration → Virtual Climate Controller**) with the same heater entity and sensors.
5. Under the new heater's **Instellingen**, *Backup herstellen*, upload the matching export from step 1.

Because each entity gets a new unique ID, Home Assistant may give it a new entity ID too (for example with a `_2` suffix) if the old one still exists when the new one is created. Check every entity ID after step 4 and update any automation, dashboard or script that refers to the old ones.

