@echo off
setlocal
set "S=%~dp0solio_resume.py"
if not exist "%S%" for /d %%D in ("%~dp0*") do if exist "%%D\solio_resume.py" set "S=%%D\solio_resume.py"
if not exist "%S%" (
  echo Extract the whole recovery folder first.
  pause
  exit /b 1
)
if "%~1"=="" (
  python -X utf8 -B "%S%" recover
) else (
  python -X utf8 -B "%S%" recover --source "%~f1"
)
pause
