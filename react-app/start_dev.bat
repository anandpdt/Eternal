@echo off
echo ==============================
echo  ETERNAL INVENTORY - DEV MODE
echo ==============================
echo.

REM Change directory to react-app folder of this project
cd /d %~dp0

echo.
echo Installing dependencies...
call npm install

echo.
echo Building Tailwind CSS...
call npx tailwindcss -i ./src/index.css -o ./src/tailwind.output.css --minify

echo.
echo Starting React development server...
call npm start

pause
