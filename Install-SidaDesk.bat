@echo off
setlocal EnableExtensions
title SidaDesk - Quick Chrome Installer (v2.3)
color 0B

set "SRC=%~dp0"
set "TARGET=%LOCALAPPDATA%\SidaDesk"

echo ============================================================
echo   SidaDesk (Sida Workspace) - Quick Chrome Installer
echo   Developer: Mohammadrasoul Mohammadi (mohammadimr6156)
echo ============================================================
echo.

if not exist "%SRC%manifest.json" (
    color 0C
    echo [ERROR] manifest.json was not found next to this script!
    echo Please extract the full ZIP archive first, then run Install-SidaDesk.bat.
    echo.
    pause
    exit /b 1
)

echo [1/3] Installing/Updating SidaDesk files to:
echo       %TARGET%
echo.

if not exist "%TARGET%" mkdir "%TARGET%"
if not exist "%TARGET%\icons" mkdir "%TARGET%\icons"

for %%F in (
    manifest.json
    background.js
    popup.html
    styles.css
    popup.js
    manage-ui.js
    audit-ui.js
    teacher-ui.js
    score-engine.js
    score-bridge.js
    unit-bridge.js
    file-parser.js
    selectors.js
    scanner.js
    write-guard.js
    content.js
    LICENSE
    PRIVACY.md
) do (
    if exist "%SRC%%%F" copy /Y "%SRC%%%F" "%TARGET%\%%F" >nul
)

if exist "%SRC%icons\icon16.png" copy /Y "%SRC%icons\icon16.png" "%TARGET%\icons\icon16.png" >nul
if exist "%SRC%icons\icon48.png" copy /Y "%SRC%icons\icon48.png" "%TARGET%\icons\icon48.png" >nul
if exist "%SRC%icons\icon128.png" copy /Y "%SRC%icons\icon128.png" "%TARGET%\icons\icon128.png" >nul

echo [2/3] Copying installation folder path to your clipboard...
powershell -NoProfile -Command "Set-Clipboard -Value '%TARGET%'" >nul 2>&1
if errorlevel 1 (
    echo %TARGET%| clip >nul 2>&1
)

echo [3/3] Opening Google Chrome Extensions page...
set "CHROME_BIN="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME_BIN=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_BIN if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME_BIN=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not defined CHROME_BIN if exist "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe" set "CHROME_BIN=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"

if defined CHROME_BIN (
    start "" "%CHROME_BIN%" "chrome://extensions"
) else (
    start "" chrome "chrome://extensions" >nul 2>&1
)

echo.
echo ============================================================
echo   DONE! Final 3 quick steps in Google Chrome:
echo ============================================================
echo   1. Turn ON "Developer mode" (top-right corner).
echo   2. Click "Load unpacked" (top-left).
echo   3. Press Ctrl + V in the folder address bar, press Enter,
echo      and click "Select Folder".
echo.
echo   (If updating an existing SidaDesk install, simply click
echo    the Reload button on SidaDesk inside chrome://extensions!)
echo.
echo   Installed Path: %TARGET%
echo   Safe to delete your Downloads folder afterwards!
echo ============================================================
echo.
pause
