@echo off
rem Runs the local test HA setup from scratch inside WSL. Safe to rerun; it
rem reuses what already exists. Use this the first time, or after deleting
rem .local_ha. Double-click to run.
echo Lokale test-HA installeren/bijwerken...
wsl bash -lc "cd ~/ha-virtual-climate-controller && scripts/local_ha/setup_local_ha.sh"
if %errorlevel% neq 0 (
    echo.
    echo Er ging iets mis. Zie de foutmelding hierboven.
) else (
    echo.
    echo Klaar. Start de test-HA met vcc-start.bat.
)
pause
