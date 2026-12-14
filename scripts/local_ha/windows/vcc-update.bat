@echo off
rem Pulls the latest develop branch inside WSL and reruns the local test HA
rem setup (keeps the existing config and users). Double-click to run.
echo Bijwerken naar de laatste develop-branch...
wsl bash -lc "cd ~/ha-virtual-climate-controller && git pull origin develop && scripts/local_ha/setup_local_ha.sh"
if %errorlevel% neq 0 (
    echo.
    echo Er ging iets mis. Zie de foutmelding hierboven.
) else (
    echo.
    echo Klaar. Start de test-HA met vcc-start.bat.
)
pause
