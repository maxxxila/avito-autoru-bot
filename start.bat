@echo off
chcp 65001 >nul
cd /d "%~dp0"

if not exist .venv (
  echo Создаю окружение Python...
  python -m venv .venv || (echo Не нашёл Python. Установи его с python.org с галочкой "Add to PATH". & pause & exit /b 1)
)

if not exist .env (
  copy .env.example .env >nul
  echo Создал файл .env. Впиши в него BOT_TOKEN, сохрани и запусти start.bat снова.
  notepad .env
  pause
  exit /b 0
)

:run
if exist .git (
  echo Проверяю обновления...
  git pull --ff-only || echo Не получилось обновиться, запускаю текущую версию.
)
.venv\Scripts\python -m pip install -q -r requirements.txt
echo Бот запущен. Чтобы остановить, закрой это окно.
.venv\Scripts\python bot.py
if %errorlevel%==42 (
  echo Перезапускаю после обновления...
  goto run
)
pause
