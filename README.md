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

## AI Engineering Architecture & Benchmarks

1. **Hybrid Semantic Search + Cross-Encoder Reranking (`pgvector` HNSW + Postgres FTS + RRF)**
   - Postings and queries are embedded into `768`-dimensional vectors (`gemini-embedding-001` with offline semantic feature-hash fallback) indexed in Supabase **`pgvector`** (`HNSW`, `vector_cosine_ops`) alongside a generated Postgres **`tsvector` GIN** full-text index.
   - Stage 1 fuses lexical FTS ranks and dense vector similarity via **Reciprocal Rank Fusion (`RRF`, `k = 60`)** in SQL RPC `match_kraven_internships_hybrid`; Stage 2 applies **Cross-Encoder Reranking** (Jina v2 / Cohere v3.5 / HF `bge-reranker-v2-m3` / LLM listwise / cross-feature scorer) across the top candidates.
2. **Grounded RAG + Bounded Self-Critique Tailoring Agent**
   - Candidate profiles are chunked into typed evidence nodes (`[P1]` projects, `[E1]` experience, `[S1]` skills, `[ED1]` education, `[R1]` resume excerpts) inside `kraven_profile_chunks` (`vector(768)` HNSW).
   - A 5-step bounded state-machine agent (`extract_jd_rubric` → `retrieve_evidence` → `draft_grounded_document` → `verify_and_critique` → `revise_draft`) enforces inline `[ID]` citations and strips unsupported skills/metrics before returning drafts.
3. **Automated Offline & LLM-as-a-Judge Evaluation Harness (`backend/evals/`)**
   - Reproduce benchmarks offline:

```powershell
cd backend
.\.venv\Scripts\python.exe -m evals.run_evals --mode offline
```

### Observed Offline Benchmark Results (`backend/evals/reports/latest_report.md`)

- **Retrieval (`retrieval_benchmark.json`, 18 queries / 30 postings)** — **+4.2%** relative `NDCG@10` lift over keyword baseline:

| Retrieval Pipeline | NDCG@5 | NDCG@10 | MRR | Recall@10 | Avg Latency (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| A) Keyword Baseline | 0.9069 | 0.9140 | 0.9722 | 0.8991 | 0.10 |
| B) Hybrid Search (FTS + Vector RRF) | 0.9208 | 0.9475 | 1.0000 | 0.9676 | 6.77 |
| C) Hybrid + Cross-Encoder Rerank | **0.9333** | **0.9521** | **1.0000** | **0.9676** | 14.86 |

- **Skill Extraction & Eligibility Gate (`extraction_benchmark.json`, 12 labeled postings):** Skill Macro-F1 **`0.9638`** (Precision `0.9375`, Recall `1.0000`), Domain Macro-F1 `0.8611`, Eligibility Gate Accuracy **`100.0%`**.
- **Grounded RAG + Self-Critique Agent (`rag_faithfulness_benchmark.json`, 4 trap benchmarks):**

| Approach | Avg Faithfulness | Hallucination Rate | Citation Coverage | Claims Stripped |
| --- | ---: | ---: | ---: | ---: |
| Ungrounded Naive Draft (Baseline) | 3.5% | 100.0% | — | 0 |
| Grounded RAG + Self-Critique Agent | **100.0%** | **0.0%** | 75.0% | **19** |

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
