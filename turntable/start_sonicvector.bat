@echo off
REM  Starts Sonic Vector (or does nothing if it is running) and opens it.
REM  The turntable and mixer are served by the app itself on port 5001.
set "APP_DIR=%~dp0.."
set "PYW=%APP_DIR%\.venv\Scripts\pythonw.exe"
if not exist "%PYW%" set "PYW=pythonw"
start "" "%PYW%" "%APP_DIR%\tools\launch_app.pyw"
exit /b 0
