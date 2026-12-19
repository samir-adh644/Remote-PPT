@echo off
echo Adding Windows Firewall inbound rule for RemotePPT (TCP Port 3000 on Private and Public networks)...
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo Requesting Administrator permission...
    powershell -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b
)
netsh advfirewall firewall delete rule name="RemotePPT Port 3000" >nul 2>&1
netsh advfirewall firewall add rule name="RemotePPT Port 3000" dir=in action=allow protocol=TCP localport=3000 profile=any
if %errorlevel% equ 0 (
    echo.
    echo [OK] Firewall rule added! Your mobile phone can now connect to port 3000 over Hotspot without internet.
) else (
    echo.
    echo [ERROR] Could not add firewall rule.
)
pause
