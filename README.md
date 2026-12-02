# Kraven

AI-powered internship and job discovery, matching, application tracking, and Excel export platform built with **Next.js 15**, **React 19**, **TypeScript**, and **SQLite (`node:sqlite`)**.

## Features

- **Discover (`/discover`)** — Search internships and full-time roles across ATS & open job boards (Greenhouse, Lever, Ashby, Remotive, Arbeitnow, and Firecrawl v2) with a platform-wide **Internships | Jobs Only** mode switch.
- **Bulk Tracker & Excel Export (`/tracker`)** — Save filtered listings in bulk, track application stages, and export formatted `.xlsx` (ExcelJS) and CSV sheets with direct clickable apply links.
- **AI Fit & Career Tools (`/assistant`, `/interview`, `/roadmap`)** — Score role fit against your profile, run ATS/resume/cover-letter reviews, practice mock interviews, and generate skill roadmaps (`Groq → OpenRouter → Gemini` fallback chain).
- **Profile & Resume Parsing (`/profile`)** — Upload PDF/DOCX/TXT/MD resumes and store target domains, regions, and work modes.

## Quick Start

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Configure environment variables**

   Copy `.env.example` to `.env.local` and fill in your keys:

   ```bash
   cp .env.example .env.local
   ```

   Key variables in `.env.example`:
   - `APP_SECRET` — 64-char random hex secret for sessions & encrypted API keys
   - `DATABASE_PATH` — SQLite database path (default: `./data/internops.db`)
   - `FIRECRAWL_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `GEMINI_API_KEY`
   - `AI_PROVIDER_ORDER` — Provider fallback order (default: `groq,openrouter,gemini`)

3. **Run the development server**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

## Scripts

- `npm run dev` — Start Next.js dev server (Turbopack)
- `npm run build` — Build production bundle
- `npm start` — Run production server
- `npm test` — Run test suite (`vitest run`)
