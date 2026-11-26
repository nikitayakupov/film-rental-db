@echo off
rem =========================================================================
rem  Film rental database - local web app (Vite + React + PGlite/PostgreSQL)
rem  Starts the dev server on http://127.0.0.1:5173/
rem =========================================================================
setlocal
set "APP=%~dp0"
set "PORTABLE=%APP%..\..\_tools\node"

if exist "%PORTABLE%\node.exe" (
    set "PATH=%PORTABLE%;%PATH%"
) else (
    where node >nul 2>nul
    if errorlevel 1 (
        echo [ERROR] Node.js not found.
        echo Install Node 20+ or put portable Node into _tools\node
        pause
        exit /b 1
    )
)

if not exist "%APP%node_modules" (
    echo [1/2] Installing dependencies...
    call npm install --no-fund --no-audit
    if errorlevel 1 (
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
)

echo [2/2] Starting dev server: http://127.0.0.1:5173/
start "" http://127.0.0.1:5173/
call npm run dev
