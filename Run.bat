@echo off
setlocal
set "PORT=8765"
set "EGO_EXE=C:\Program Files\Citro Labs\ego lite\Application\ego.exe"

echo [ELDO] Starting Personal AI Assistant & Mobile Web Workbench on port %PORT%...
start "ELDO Mobile Workbench" cmd /k node "%~dp0bin\eldo.mjs" webui --port %PORT% --host 0.0.0.0
timeout /t 2 /nobreak >nul

if exist "%EGO_EXE%" (
  start "" "%EGO_EXE%" "http://127.0.0.1:%PORT%"
) else (
  start "" "http://127.0.0.1:%PORT%"
)
