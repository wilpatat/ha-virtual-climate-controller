"""Two-node room model for simulator tests.

Fitted on Home Assistant history of the Eurom (2026-11-27 to 2026-12-07):
the Eurom's own sensor sits in the warm air stream and runs ahead of the room
by about 2.3 / 3.5 / 5.9 °C on Low / Medium / High, with a lag of about
22 minutes. Its reading is whole degrees. The room node was poorly identified
in that fit, so its parameters are chosen so that continuous Low holds about
18 °C (as observed for 81 minutes on 2026-12-07); use the simulator for
behaviour (cycling, restarts, fallbacks), not for exact degrees.
"""
from dataclasses import dataclass, field

FRACTION = {"off": 0.0, "low": 0.4, "medium": 0.6, "high": 1.0}


@dataclass
class Room:
    room: float = 15.0
    outdoor: float = 8.0
    sensor_gain: float = 16.07      # °C/h on the sensor node at High
    sensor_coupling: float = 2.74   # 1/h, lag of about 22 minutes
    room_gain: float = 2.5          # °C/h on the room at High (2 kW in a small room)
    room_loss: float = 0.1          # 1/h towards outdoor (Low holds 18 °C at 8 °C outside)
    extra_heat: float = 0.0         # °C/h, e.g. central heating
    sensor: float = field(default=None)

    def __post_init__(self):
        if self.sensor is None:
            self.sensor = self.room

    @property
    def reading(self) -> int:
        """What the Eurom reports: whole degrees."""
        return int(round(self.sensor))

    def step(self, seconds: float, stage: str) -> None:
        hours = seconds / 3600
        frac = FRACTION.get(stage, 0.0)
        d_sensor = self.sensor_gain * frac - self.sensor_coupling * (self.sensor - self.room)
        d_room = self.room_gain * frac + self.extra_heat - self.room_loss * (self.room - self.outdoor)
        self.sensor += d_sensor * hours
        self.room += d_room * hours
