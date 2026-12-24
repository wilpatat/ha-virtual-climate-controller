@echo off
rem Stops any running local test HA, then starts it again in this window.
rem Use after vcc-update.bat if HA was already running. Double-click to run.
echo Lokale test-HA herstarten...
wsl bash -lc "pkill -f 'homeassistant --config' ; sleep 1"
echo Starten op http://localhost:8123 ...
echo (Ctrl-C of dit venster sluiten stopt hem weer.)
echo.
wsl bash -lc "cd ~/ha-virtual-climate-controller && scripts/local_ha/start_local_ha.sh"
pause
