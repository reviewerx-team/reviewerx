# ReviewerX

**Evidence-first AI code review, visualization, and debugging studio** built around **`Detect → Explain → Fix → Verify`**.

Instead of asking an LLM to guess bugs from raw code, ReviewerX runs real parsers, compilers, and static/security analyzers first, then grounds AI explanations, diagrams, fixes, and unit tests strictly in verified diagnostics.

- **Live Frontend (Vercel):** https://reviewerx.vercel.app
- **Live Backend (Render Docker):** https://reviewerx.onrender.com/health
- **Repository:** https://github.com/reviewerx-team/reviewerx
- **Team:** Sindhu H K (`23SECD102`) & Sameeksha G Urs (`23SECD096`) · **Guide:** Ms. Rajeshwari K (Dept. of CS&D, MUSE, University of Mysore)

## Phase-I Core & Phase-II Pillars

- **Deterministic 4-Language Analysis:** Python (`python-ast` + Ruff), JavaScript (`node --check`), Java (`javac -Xlint:all`), and C++ (`g++ -Wall -Wextra -Wreturn-type -c -o /dev/null`).
- **Grounded Hybrid AI & Fix Loop:** Cloud **Google Gemini** (`gemini-3.5-flash-lite` → `gemini-3.8-flash` → `gemini-4-hydrogen`, `18s` per-call timeout + `ai_notice` fallback) + optional env-only local **Ollama** (`OLLAMA_BASE_URL`, see [OLLAMA_GUIDE.md](OLLAMA_GUIDE.md)), **Monaco `DiffEditor`** (side-by-side / inline + downloadable fix), `Apply Fix & Re-Verify`, **Restore Original** undo, and grounded offline mentor chat fallback.
- **Pillar 1 — Visual Comprehension:** Smart **10-Diagram Selector** (5 Deterministic AST + 5 Hybrid Grounded Mermaid views with eligibility badges, zoom/pan, SVG/PNG export) + **Interactive Loop & Variable State Tracer** running in a disposable **browser Pyodide WASM Web Worker** (500-step / 3s cap).
- **Pillar 2 — Deep Algorithmic, Security & Behavioral Verification:** Static **Big-O Time & Space Complexity** analyzer, **OWASP Security Taint-Flow Schematic** (`Source → Transform → Sink` + CWE mapping + Mermaid graph), **Bandit + Radon**, self-verified unit-test generator (with 1-shot syntax-repair retry & downloadable test files), and live **Before vs. After browser test runners** for **Python (Pyodide WASM)** & **JavaScript (disposable Web Worker)** — server-side runner disabled by default on public Render.
- **Pillar 3 — Project-Scale Intelligence:** Safe in-memory **`.zip` upload** & allowlisted **public GitHub Repo/PR analyzer** (≤50 files, ≤5 MB uncompressed, zip-slip/symlink/SSRF blocked), DFS **circular-import detection**, **Module Dependency Schematic**, **Copy PR Summary (.md)**, **Code Smell Detector**, Repo → Review handoff badge, and transparent **Composite A–F Quality Grade**.
- **Pillar 4 — Validation, Export, CI & Privacy:** Guest-first access + optional Supabase Auth/History CRUD (search, language filter, pagination, delete, `findings.is_verified` sync), **API rate limiting**, **GitHub Actions CI** (`unittest` + `ruff` + `eslint` + `vite build` + Node worker/export tests), **Prism X** Figma-aligned dark UI (`SplashScreen`, `PipelineStepper`, `ShortcutsModal ?`, `1–5` / `Ctrl+Enter` / `Esc`, toasts), enhanced **Markdown & HTML-escaped PDF export**, and a **60-snippet 4-language benchmark** with CSV export.

## Local Setup (Windows PowerShell)

### Backend
```powershell
cd backend
.\venv\Scripts\activate
python -m uvicorn main:app --reload --port 8000
```
`backend/.env` keys: `DATABASE_URL`, `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`. Optional: `ALLOWED_ORIGINS`, `GEMINI_MODEL`, `GEMINI_TIMEOUT_MS` (default `18000` ms), `LLM_PROVIDER` (`gemini`|`ollama`), `OLLAMA_BASE_URL`, `OLLAMA_MODEL`, `GITHUB_TOKEN`, `ENABLE_SERVER_TEST_RUNNER` (`false` by default).

### Frontend
```powershell
cd frontend
npm install
npm run dev
```
`frontend/.env` keys: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`. Optional: `VITE_API_BASE` (defaults to `http://127.0.0.1:8000`).

### Verification & Benchmark
```powershell
npm --prefix frontend run lint
npm --prefix frontend run build
cd backend
python tests/benchmark.py --export-csv results.csv
```

## API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/health` | Status, DB connectivity, `auth_configured`, provider flags, `server_test_runner_enabled`, tool availability |
| `POST` | `/api/review` | Deterministic analysis + optional grounded AI explanation/fix with `ai_notice` fallback (saves to DB when signed in) |
| `POST` | `/api/verify` | Deterministic re-check comparing original vs. patched code |
| `POST` | `/api/quality` | Bandit + Radon metrics (Python) or heuristic estimate (JS/Java/C++) |
| `POST` | `/api/analyze-deep` | Unified quality, Big-O complexity, OWASP taint-flow schematic, smells, and A–F grade |
| `POST` | `/api/diagrams` | 10-diagram eligibility metadata + Mermaid generation (optional hybrid AI refinement) |
| `POST` | `/api/analyze-repo` | Safe in-memory `.zip` multi-file analysis + DFS circular-import schematic |
| `POST` | `/api/analyze-repo/github` | Allowlisted public GitHub repo zipball / PR changed-files analysis |
| `POST` | `/api/generate-tests` | AI edge-case unit test generator with deterministic syntax check & 1-shot repair retry |
| `POST` | `/api/run-tests` | Resource-capped test runner (disabled on public Render; opt-in via `ENABLE_SERVER_TEST_RUNNER`) |
| `GET` | `/api/history` | Authenticated user's reviews (`limit`, `offset`, `language`, `q`), `top_mistakes`, and `quality_trend` |
| `DELETE` | `/api/history/{review_id}` | Owner-scoped review deletion (`401`/`400`/`404` safe checks) |
| `POST` | `/api/ask` | Contextual mentor chat with grounded deterministic offline fallback |

## Empirical Benchmark Results (60-Snippet Suite, Measured Dec 25, 2026)

Static analyzers + OWASP taint-flow engine across **60 labeled snippets** (8 buggy/security + 7 clean per language):

| Language | Detection Rate | False Positives | Tool Errors | Avg Latency | Environment |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Python** | 100.0% (8/8) | 0.0% (0/7) | 0 | 129.2 ms | Local Windows (`python-ast` + Ruff + Taint) |
| **JavaScript** | 100.0% (8/8) | 0.0% (0/7) | 0 | 79.0 ms | Local Windows (`node --check` + Taint) |
| **Java** | 100.0% (8/8) | 0.0% (0/7) | 0 | 637.3 ms | Local Windows (`javac -Xlint:all` + Taint) |
| **C++** | 100.0% (8/8) | 0.0% (0/7) | 0 | 1260.3 ms (2-req RTT) | Live Render Docker (`g++ -Wall -Wextra -Wreturn-type -c -o /dev/null` + Taint) |

**Overall:** **32/32 buggy & security snippets detected (100.0%)** · **0/28 clean snippets falsely flagged (0.0%)** · **0 tool errors**.

See [BLUEPRINT.md](BLUEPRINT.md) for architecture details and [VIVA_GUIDE.md](VIVA_GUIDE.md) for the live demo script and examiner Q&A.
