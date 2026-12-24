@echo off
rem Stops a local test HA that was started in the background (for example by
rem an earlier automated session). If you started it with vcc-start.bat,
rem just close that window or press Ctrl-C there instead. Double-click to run.
echo Lokale test-HA stoppen...
wsl bash -lc "pkill -f 'homeassistant --config' ; sleep 1 ; if pgrep -f 'homeassistant --config' >/dev/null; then echo Nog actief, probeer het nog eens.; else echo Gestopt.; fi"
pause
