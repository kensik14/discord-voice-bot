@echo off
chcp 65001 >nul
rem ============================================================
rem  Быстрый запуск на Windows: локальный TTS (Silero) + бот.
rem  Укажите путь к папке silero_openai_tts ниже.
rem  Если используете облачный TTS (OpenAI/ElevenLabs) — оставьте SILERO_DIR пустым.
rem ============================================================
set "SILERO_DIR="

if not exist "%~dp0dist\index.js" (
  echo Сначала выполните: npm install  и  npm run build
  pause
  exit /b 1
)

if not "%SILERO_DIR%"=="" (
  start "Silero TTS" cmd /k "cd /d "%SILERO_DIR%" && .venv\Scripts\uvicorn app.main:app --host 127.0.0.1 --port 8000"
  echo Жду запуска TTS-сервера...
  timeout /t 10 /nobreak >nul
)

cd /d "%~dp0"
npm start
pause
