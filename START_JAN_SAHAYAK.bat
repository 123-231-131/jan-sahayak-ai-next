@echo off
title Jan-Sahayak Launcher
echo Starting Jan-Sahayak Backend (FastAPI :8000)...
start "Jan-Sahayak Backend" cmd /k "cd /d %~dp0backend && .venv\Scripts\activate && uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"

echo Starting Jan-Sahayak Frontend (Vite :5173)...
start "Jan-Sahayak Frontend" cmd /k "cd /d %~dp0frontend && npm run dev"

echo.
echo Open http://localhost:5173 in your browser once Vite reports ready.
echo (Keep both terminal windows open.)
