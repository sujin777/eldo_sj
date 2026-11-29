@echo off
setlocal
set "PORT=8765"
set "EGO_EXE=C:\Program Files\Citro Labs\ego lite\Application\ego.exe"
set "PROTO=http"
set "EXTRA_ARGS="

if /I "%~1"=="--https" (
  set "PROTO=https"
  set "EXTRA_ARGS=--https"
)
if /I "%~1"=="--tailscale" (
  set "EXTRA_ARGS=--tailscale"
)

echo [ELDO] Starting Personal AI Assistant, Voice Guard & Mobile Web Workbench (%PROTO%://127.0.0.1:%PORT% %EXTRA_ARGS%)...
start "ELDO Mobile Workbench" cmd /k node "%~dp0bin\eldo.mjs" webui --port %PORT% --host 0.0.0.0 %EXTRA_ARGS%
timeout /t 2 /nobreak >nul

if exist "%EGO_EXE%" (
  start "" "%EGO_EXE%" "%PROTO%://127.0.0.1:%PORT%"
) else (
  start "" "%PROTO%://127.0.0.1:%PORT%"
)
