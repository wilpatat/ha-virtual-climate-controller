"""Looking back: what each room used in a chosen period, from Home Assistant's own statistics.

The panel's Energy tab asks for this; today it computes itself from the live values. History starts
when the sensors were first made: there is nothing older to show.
"""
from __future__ import annotations

from datetime import timedelta

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util

from .const import DOMAIN
from .core.energy import period_totals, room_kwh
from .house import async_get_house

WS_ENERGY_PERIOD = f"{DOMAIN}/panel/energy_period"


@websocket_api.websocket_command({
    vol.Required("type"): WS_ENERGY_PERIOD,
    vol.Required("start"): str,
    vol.Optional("end"): str,
    # The period to compare with starts here and is as long; without it the period just before.
    vol.Optional("compare_start"): str,
})
@websocket_api.async_response
async def ws_energy_period(hass, connection, msg):
    start = dt_util.parse_datetime(msg["start"])
    end = dt_util.parse_datetime(msg["end"]) if msg.get("end") else dt_util.utcnow()
    if start is None or end is None or end <= start:
        connection.send_error(msg["id"], "invalid_period", "The period needs a start before its end")
        return
    if "recorder" not in hass.config.components:
        connection.send_error(msg["id"], "no_history", "Home Assistant keeps no history")
        return
    start, end = dt_util.as_utc(start), dt_util.as_utc(end)
    before = dt_util.parse_datetime(msg["compare_start"]) if msg.get("compare_start") else None
    before = dt_util.as_utc(before) if before else start - (end - start)
    result = await period_use(hass, start, end)
    previous = await period_use(hass, before, before + (end - start))
    # Only compare when the sensors were there for the whole of the earlier period.
    whole = previous["since"] is not None and previous["since"] <= before.timestamp() + 3600
    result["previous_total_kwh"] = (previous["total_kwh"] or None) if whole else None
    per_m3 = (await async_get_house(hass)).gas_kwh_per_m3
    result["previous_rooms"] = {r["key"]: round(room_kwh(r["kwh"], r["m3"], per_m3), 3)
                                for r in previous["rooms"] if r["key"]} if whole else {}
    connection.send_result(msg["id"], result)


async def period_use(hass, start, end):
    from homeassistant.components.recorder import get_instance
    from homeassistant.components.recorder.statistics import statistics_during_period

    house = await async_get_house(hass)
    registry = er.async_get(hass)

    def entity(unique_id):
        return registry.async_get_entity_id("sensor", DOMAIN, unique_id)

    rooms = [(a.id, a.name, entity(f"{DOMAIN}_room_{a.id}_estimated_energy"), entity(f"{DOMAIN}_room_{a.id}_estimated_gas"))
             for a in ar.async_get(hass).async_list_areas()]
    house_kwh = entity(f"{DOMAIN}_house_estimated_energy")
    tap = entity(f"{DOMAIN}_house_gas_hot_water")
    ids = {i for _key, _name, kwh, gas in rooms for i in (kwh, gas)} | {house_kwh, tap, entity(f"{DOMAIN}_house_gas_heating")}
    ids.discard(None)
    own = set(ids)
    if house.gas_sensor:
        ids.add(house.gas_sensor)
    stats = {}
    if ids:
        # 5-minute figures are kept for about ten days, hourly ones for good.
        period = "5minute" if end - start <= timedelta(days=2) else "hour"
        stats = await get_instance(hass).async_add_executor_job(
            statistics_during_period, hass, start, end, ids, period, {"energy": "kWh", "volume": "m³"}, {"change"})

    # When VCC's own figures start. The meter only counts from there: older gas would have no hot water
    # taken off it and no rooms to go to.
    since = min((stats[i][0]["start"] for i in own if stats.get(i)), default=None)

    def used(entity_id, after=0):
        rows = [row for row in stats.get(entity_id) or [] if not after or row["start"] >= after]
        return sum(row.get("change") or 0 for row in rows) if rows else None

    result = [{"key": key, "name": name, "kwh": round(used(kwh) or 0, 3), "m3": round(used(gas) or 0, 3)}
              for key, name, kwh, gas in rooms if kwh or gas]
    total = used(house_kwh)
    loose = None if total is None else total - sum(r["kwh"] for r in result)
    if loose is not None and loose >= 0.05:  # heaters that are in no room
        result.append({"key": None, "name": None, "kwh": round(loose, 3), "m3": 0})
    meter, hot = None if since is None else used(house.gas_sensor, since), used(tap)
    rooms_used = [r for r in result if r["kwh"] or r["m3"]]
    return {"rooms": rooms_used,
            "since": since,
            "gas_meter_m3": None if meter is None else round(meter, 3),
            "tap_m3": round(hot or 0, 3),
            **period_totals(rooms_used, meter, hot or 0, house.gas_kwh_per_m3)}
