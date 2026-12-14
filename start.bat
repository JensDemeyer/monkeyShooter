@echo off
chcp 65001 >nul
rem Dubbelklik op dit bestand om de game-server te starten.
cd /d "%~dp0"
title Game-server (sluit dit venster om te stoppen)

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js is nog niet geinstalleerd op deze laptop.
  echo  1. Ga naar https://nodejs.org en klik op de groene knop met "LTS".
  echo  2. Installeer het programma, klik steeds op Volgende.
  echo  3. Dubbelklik daarna opnieuw op start.bat.
  echo.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Eerste keer: de benodigde onderdelen worden gedownload...
  call npm install
  if errorlevel 1 (
    echo.
    echo  Het downloaden is mislukt. Controleer je internetverbinding en probeer opnieuw.
    echo.
    pause
    exit /b 1
  )
)

node server.js

echo.
echo  De server is gestopt. Dubbelklik opnieuw op start.bat om hem weer te starten.
echo.
pause
