@echo off
rem Starts the local test HA inside WSL, in this window. Ctrl-C here (or
rem closing this window) stops it. Double-click to run.
echo Lokale test-HA starten op http://localhost:8123 ...
echo (Ctrl-C of dit venster sluiten stopt hem weer.)
echo.
wsl bash -lc "cd ~/ha-virtual-climate-controller && scripts/local_ha/start_local_ha.sh"
pause
