DOMAIN = "virtual_climate_controller"
CONF_HEATER_ENTITY = "heater_entity"
CONF_BACKEND_TYPE = "backend_type"
BACKEND_STAGE = "stage"  # fan-mode stages (e.g. Eurom): the only backend before 0.10.0
BACKEND_SETPOINT = "setpoint"  # Heat/Off + target temperature (e.g. a CV thermostat)
BACKEND_CV_ZONE = "cv_zone"  # one or more radiator valves in a room, same target, no master/slave
CONF_ZONE_ENTITIES = "zone_entities"  # every valve entity in a CV zone (CONF_HEATER_ENTITY holds the first)
DEFAULTS = {"medium": 2.0, "high": 3.0, "hysteresis": 0.5, "delay": 60.0, "max_overshoot": 1.0, "feedback_delay": 2.0, "manual_expiry": 120.0, "intervention": 0.0, "heater_limit": 30.0,
            "kp": 30.0, "ki": 10.0, "lead_low": 0.0, "lead_medium": 0.0, "lead_high": 0.0, "lag_minutes": 22.0,
            "power_low": 40.0, "power_medium": 60.0,
            "lead_cap": 1.0, "lead_fade_after": 90.0,
            "anticipation_max": 2.0,  # setpoint/cv_zone only: safety ceiling on the setpoint boost, see controller.py's _anticipation_boost
            "room_priority": 0.0,  # fase 4c: lower goes first; equal (the default, 0 for everyone) is a no-op, see room.py's allocate()
            "house_priority": 0.0,  # fase 4d: same idea, one level up, across rooms sharing the boiler; see house.py's allocate()
            # Huis-energie stap 3 (zie docs/design/cv-ketelsturing-opentherm.md's Beslissing 10):
            # 0.0 means "not set" - no house/room power cap applies to this heater, the same
            # safe-until-configured default as House.max_power_watts/Room.max_power_watts.
            "power_high_watts": 0.0,  # this heater's own Watt on High (Alutherm 2000: 2000 W)
            "room_max_power_watts": 0.0}  # this room's own group/fuse limit in Watt; 0 = no limit
TUNING = ("kp", "ki", "lead_low", "lead_medium", "lead_high", "lag_minutes", "power_low", "power_medium", "lead_cap", "lead_fade_after", "anticipation_max", "room_priority", "house_priority", "power_high_watts", "room_max_power_watts")
CONF_ROOM_SENSORS = "room_sensors"
CONF_OUTDOOR_WEATHER = "outdoor_weather"
CONF_OUTDOOR_SENSOR = "outdoor_sensor"
MEASURE_INTERVAL = 30  # seconds between lead updates
FLICKER_SECONDS = 60  # a step of the Eurom reading must hold this long for the room estimate
SENSOR_GRACE_SECONDS = 300  # room sensors may be unavailable this long before a warning

OLD_LEAD_DEFAULTS = {"lead_low": 2.3, "lead_medium": 3.5, "lead_high": 5.9}  # pre-0.8.1 factory defaults, migrated once to 0.0
