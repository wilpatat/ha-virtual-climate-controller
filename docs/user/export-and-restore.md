# Export and restore

Back to the [README](../../README.md). This page is part of the user guide, see the [documentation index](../../README.md#documentation).

**The whole system** (admins, **Huis → Instellingen**): *Alles downloaden* saves the house settings and every device with its settings, sources and learned data in one file. *Alles terugzetten* restores every device from that file that exists here (the same heater or valve) and names the ones it could not place; the wizard can add those from the same file.

**One device**: an admin can export one heater's settings, room/outdoor sources and learned data as a single backup from **Instellingen** on the room's page, and restore it on the same or a re-added heater. Restoring validates the backup first (version, domain, and every value) and refuses it, unchanged, if anything fails that check; a valid restore reloads the heater. A backup made under the old `eurom_virtual_climate` domain is still accepted, which is what the domain rename below relies on. **Instellingen** also offers *Regelpad exporteren* (Export control path in English; the same diagnostic export used for bug reports) to everyone, not just admins.

Removing a device from VCC (in the wizard, or under Settings → Devices & services) also removes its stored learned data and control path. Download a backup first if you may want it back; the wizard offers that before it removes anything.

