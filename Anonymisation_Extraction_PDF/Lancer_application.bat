@echo off
rem ======================================================================
rem  Lanceur local - Anonymisation & Extraction PDF
rem  Ouvre index.html dans un profil Edge/Chrome DEDIE avec l'option
rem  --allow-file-access-from-files, necessaire a l'OCR (Tesseract.js) en
rem  file:// (Web Worker + lecture des fichiers de langue). Aucun serveur.
rem  Le profil dedie isole cette option de votre navigation habituelle.
rem ======================================================================
setlocal
set "APPDIR=%~dp0"
set "APPURL=file:///%APPDIR:\=/%index.html"
set "PROFIL=%LOCALAPPDATA%\AnonExtract\profil-navigateur"
set "NAV="
for %%P in (
  "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
  "%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe"
) do if not defined NAV if exist %%P set "NAV=%%~P"
if not defined NAV (
  echo Microsoft Edge ou Google Chrome est introuvable sur ce poste.
  pause
  exit /b 1
)
start "" "%NAV%" --user-data-dir="%PROFIL%" --allow-file-access-from-files --no-first-run --no-default-browser-check --app="%APPURL%"
endlocal
