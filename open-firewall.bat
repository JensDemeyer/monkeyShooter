@echo off
rem Rechtsklik > "Als administrator uitvoeren".
rem Laat andere laptops op het LAN verbinden met poort 3000, maar alleen op een PRIVE-netwerk.
rem Let op: op een Public-netwerk negeert het beheerbeleid lokale regels. Zet het wifi-netwerk dan eerst op Prive.
netsh advfirewall firewall add rule name="Aapjes-aanval (3000)" dir=in action=allow protocol=TCP localport=3000 profile=private
pause
