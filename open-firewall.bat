@echo off
rem Laat andere laptops op hetzelfde wifi-netwerk met jouw game-server verbinden (poort 3000).
rem Rechtsklik op dit bestand en kies "Als administrator uitvoeren". Je hoeft dit maar een keer te doen.
rem Let op: de regel geldt alleen op een PRIVE-netwerk. Zet je wifi dus op "Prive" (Instellingen > Netwerk > Eigenschappen).
rem Weer weghalen kan met:  netsh advfirewall firewall delete rule name="Game-hub (3000)"

net session >nul 2>&1
if errorlevel 1 (
  echo.
  echo  Dit bestand moet als administrator draaien.
  echo  Rechtsklik erop en kies "Als administrator uitvoeren".
  echo.
  pause
  exit /b 1
)

netsh advfirewall firewall delete rule name="Game-hub (3000)" >nul 2>&1
netsh advfirewall firewall add rule name="Game-hub (3000)" dir=in action=allow protocol=TCP localport=3000 profile=private
if errorlevel 1 (
  echo.
  echo  Het is niet gelukt om de firewall aan te passen.
) else (
  echo.
  echo  Klaar! Andere laptops op hetzelfde wifi-netwerk kunnen nu verbinden.
)
echo.
pause
