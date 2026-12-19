# ReviewerX

**Evidence-first AI code review and debugging studio** built around the loop **`Detect → Explain → Fix → Verify`**.

Instead of asking an LLM to guess bugs from raw code, ReviewerX runs real parsers, compilers, and static analyzers in an isolated temporary directory first, then grounds Google Gemini explanations and minimal fixes strictly in those verified diagnostics.

- **Live Frontend (Vercel):** https://reviewerx.vercel.app
- **Live Backend (Render Docker):** https://reviewerx.onrender.com/health
- **Repository:** https://github.com/reviewerx-team/reviewerx

## Key Features

- **Multi-language deterministic analysis:** Python (`ast` + Ruff), JavaScript (`node --check`), Java (`javac -Xlint:all`), and C++ (`g++ -Wall -Wextra -fsyntax-only`).
- **Grounded AI explanations & fix loop:** Beginner/Developer tone toggle, side-by-side Before / Proposed Fix preview, `Apply Fix & Re-Verify` via `POST /api/verify`, and one-click **Restore Original**.
- **Code Quality & Security tab:** Radon maintainability/complexity + Bandit security scanning for Python; regex-based structural complexity estimate for JavaScript, Java, and C++.
- **Developer productivity tools:** Drag-and-drop file upload with extension detection, inline Monaco markers & click-to-jump (clamped to file length), edge-case unit test generator (`pytest`, Jest, JUnit 5, C++ `assert`), contextual **Ask ReviewerX Mentor** chat (with deterministic offline fallback), and Markdown / HTML-escaped printable PDF export.
- **Guest-first + optional Supabase Auth:** Core review, quality, test generation, and mentor chat work without signing in. Signed-in users get private review history, recurring mistake analytics, quality trend charts, and password recovery.

## Tech Stack

- **Frontend:** React 19, Vite 8, Tailwind CSS v4, `@monaco-editor/react`, `lucide-react`, `@supabase/supabase-js`
- **Backend:** FastAPI (`fastapi==0.115.12` in Docker on Python `3.11-slim`), Uvicorn, Pydantic, SQLAlchemy, `psycopg[binary]`
- **Analyzers:** Python `ast` + Ruff, Node.js, OpenJDK (`javac`), GNU `g++`, Bandit, Radon
- **AI:** Google Gemini via `google-genai` (`gemini-3.5-flash-lite` → `gemini-3.8-flash` → `gemini-4-hydrogen`)
- **Database & Auth:** Supabase PostgreSQL + Supabase Auth

## Local Setup (Windows PowerShell)

### Backend
```powershell
cd backend
.\venv\Scripts\activate
python -m uvicorn main:app --reload --port 8000
```
Required `backend/.env` keys: `DATABASE_URL`, `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` (optional: `ALLOWED_ORIGINS`, `GEMINI_MODEL`).

### Frontend
```powershell
cd frontend
npm install
npm run dev
```
Required `frontend/.env` keys: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (optional: `VITE_API_BASE`, defaults to `http://127.0.0.1:8000`).

### Tests & Benchmarks
```powershell
npm --prefix frontend run lint
npm --prefix frontend run build
cd backend
python tests/benchmark.py
```

## API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Health status, DB connectivity, AI configuration, and available tool binaries |
| `POST` | `/api/review` | Deterministic analysis + optional grounded AI explanation/fix (saves to DB only when authenticated) |
| `POST` | `/api/verify` | Re-runs deterministic analysis on patched code to verify whether findings dropped |
| `POST` | `/api/quality` | Bandit + Radon metrics for Python; structural estimate for JS/Java/C++ |
| `GET` | `/api/history` | Authenticated user's reviews (`limit` 1–100), `top_mistakes`, and `quality_trend` |
| `POST` | `/api/generate-tests` | AI edge-case unit test generation tailored to the selected language |
| `POST` | `/api/ask` | Contextual mentor chat grounded in code and findings, with offline local fallback |

## Benchmark Results (48-Snippet Suite, Measured Dec 19, 2026)

| Language | Detection Rate | False Positives | Tool Errors | Avg Latency | Environment |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Python** | 100.0% (6/6) | 0.0% (0/6) | 0 | 141.8 ms | Local Windows (`ast` + Ruff) |
| **JavaScript** | 100.0% (6/6) | 0.0% (0/6) | 0 | 95.4 ms | Local Windows (`node --check`) |
| **Java** | 100.0% (6/6) | 0.0% (0/6) | 0 | 852.6 ms | Local Windows (`javac -Xlint:all`) |
| **C++** | 83.3% (5/6) | 0.0% (0/6) | 0 | 739.1 ms (HTTP RTT) | Live Render Docker (`g++ -Wall -Wextra -fsyntax-only`) |

Overall across all 48 snippets: **23/24 buggy snippets detected (95.8%)** and **0/24 false positives (0.0%)**. The single C++ miss is `int f(int x) { if (x > 0) return x; }`, because `-fsyntax-only` skips GCC's `-Wreturn-type` control-flow check.

See [BLUEPRINT.md](BLUEPRINT.md) for full architecture, schema details, and academic documentation notes.
