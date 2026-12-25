@echo off
rem Starts Biathlon Manager and opens it in the browser.
title Biathlon Manager
set "GAME=%~dp0game"
set "DENO=%ProgramFiles%\RStudio\resources\app\bin\quarto\bin\tools\x86_64\deno.exe"
if not exist "%DENO%" set "DENO=deno.exe"
"%DENO%" run -A --no-lock --config "%GAME%\deno.json" "%GAME%\tools\serve.ts" --open
if errorlevel 1 (
  echo.
  echo   The game could not start. It needs Deno, which comes with RStudio.
  pause
)
