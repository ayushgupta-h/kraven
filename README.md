# Kraven (InternOps)

AI-powered internship and job discovery, matching, application tracking, and Excel export platform built with a **React + TypeScript (Vite)** frontend, a **Python (FastAPI)** backend, and **Supabase** Auth + Postgres (RLS).

## Architecture

- `frontend/` — Vite + React 19 + TypeScript + Tailwind CSS + Framer Motion + Lenis + Supabase Auth (`@supabase/supabase-js` Email/Password & Google OAuth). Deployed on **Vercel** (`kraven-theta.vercel.app`).
- `backend/` — Python 3.13 + FastAPI REST API (`app/main.py`) with 12 routers, Supabase PostgREST RLS client, AES-256-GCM key vault, ATS/open job crawlers, posting guard, 4-pillar match evaluator, resume/cover-letter studio, mock interview simulator, skill roadmap, and `.xlsx`/CSV exporters. Deployed on **Render** (`kraven-qb43.onrender.com`).

## Features

- **Discover (`/discover`)** — Search internships and full-time roles across ATS & open job boards (Greenhouse, Lever, Ashby, Remotive, Arbeitnow, and Firecrawl) with a platform-wide **Internships | Jobs Only** mode switch.
- **Bulk Tracker & Excel Export (`/tracker`)** — Save filtered listings in bulk, track application stages, audit follow-up cadences, and export formatted `.xlsx` and CSV sheets with direct apply links.
- **AI Fit & Career Tools (`/assistant`, `/interview`, `/roadmap`)** — Score role fit against your profile, run ATS/resume/cover-letter reviews, practice mock interviews, and generate skill roadmaps (`Groq -> OpenRouter -> Gemini` fallback chain).
- **Profile & Resume Parsing (`/profile`)** — Upload PDF/DOCX/TXT/MD resumes and manage target domains, regions, and work modes.

## Local Development

### 1. Backend (Python FastAPI)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
copy .env.example .env
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Run backend tests:

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

### 2. Frontend (React + TypeScript + Vite)

```powershell
cd frontend
npm install
copy .env.example .env
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api/*` requests to `http://127.0.0.1:8000` in development.
