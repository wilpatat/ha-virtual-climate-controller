"""Geschat verbruik per kachel (buffer V10, besloten 27-12): aan-tijd x vermogen, alleen als schatting.

Een kachel verbruikt, zolang hij op een stand staat, het vermogen van die stand (Vermogen op Hoog x het
percentage van de stand). Dit rekent dat op per dag en houdt de Wh bij. Het is een schatting: het
telt niet mee voor de huisgrens (die blijft op het ingestelde Vermogen op Hoog, dat is veiliger), en het
wordt alleen getoond met het woord "geschat".

Geen Home Assistant, geen tijd-bron: de aanroeper geeft de tijd in seconden (een oplopende klok) en de
lokale datum. Na een herstart van Home Assistant begint de telling op nul; consumption.py bewaart de dag en zet hem terug.
"""

# Pas als er zo lang is gemeten, is de schatting betrouwbaar genoeg om te tonen als "betrouwbaar".
RELIABLE_SECONDS = 3600.0


class EnergyEstimate:
    def __init__(self):
        self._last_time = None
        self._last_watts = 0.0
        self._day = None
        self.wh_today = 0.0
        self.observed_seconds = 0.0

    def update(self, now, watts, day):
        """Verreken het vermogen dat tot nu gold (`_last_watts`) over de tijd sinds de vorige aanroep, en
        zet het nieuwe vermogen `watts` vanaf `now`. `now` is seconden op een oplopende klok, `day` de
        lokale datum. Bij een nieuwe dag begint de telling opnieuw."""
        if self._day != day:
            self._day = day
            self.wh_today = 0.0
            self.observed_seconds = 0.0
            self._last_time = None
        if self._last_time is not None and now > self._last_time:
            elapsed = now - self._last_time
            self.wh_today += self._last_watts * elapsed / 3600.0
            self.observed_seconds += elapsed
        self._last_time = now
        self._last_watts = max(0.0, float(watts or 0.0))

    def state(self):
        """Today's count, to keep over a restart; None before the first update."""
        return None if self._day is None else [self._day.isoformat(), self.wh_today, self.observed_seconds]

    def restore(self, state, day):
        """Take up a kept count of today, unless this one already counted more."""
        if state and state[0] == day.isoformat() and (self._day != day or self.wh_today < state[1]):
            self._day, self.wh_today, self.observed_seconds = day, float(state[1]), float(state[2])

    @property
    def reliable(self):
        return self.observed_seconds >= RELIABLE_SECONDS
