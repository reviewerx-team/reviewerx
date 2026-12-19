# ReviewerX — Complete Project Blueprint & Architecture

**Project Type:** College Major Project (Full-Stack Evidence-First AI Code Review & Debugging SaaS)  
**Core Workflow:** `Detect → Explain → Fix → Verify`  
**Repository:** `https://github.com/reviewerx-team/reviewerx.git` (`main` branch)  
**Live Frontend:** `https://reviewerx.vercel.app`  
**Live Backend:** `https://reviewerx.onrender.com`  
**Last Synced With Codebase:** December 19, 2026

---

## 1. Project Overview & Problem Statement

Traditional AI code-review tools send raw source code directly to an LLM and ask it to "find bugs," which often leads to hallucinated line numbers, fabricated syntax errors, or unverified patches.

**ReviewerX** uses an **evidence-first architecture**:

1. **Detect (Deterministic First):** Submissions are parsed/compiled in an isolated temporary directory using real language tools—never guessed by an LLM.
2. **Explain (Grounded AI):** Google Gemini receives only verified diagnostics, line/column numbers, and source context, tailored to **Beginner** or **Developer** tone.
3. **Fix (Minimal & Inspectable):** AI proposes a minimal fix shown in a **Before / Proposed Fix** preview rather than silently overwriting user code.
4. **Verify (Deterministic Re-Check):** **Apply Fix & Re-Verify** sends original and patched code to `POST /api/verify` and re-runs the deterministic analyzer to confirm whether findings dropped. A **Restore Original** button reverts to the exact prior code and results snapshot.

### Design Philosophy
- **Guest-First Access:** Code Review, Code Quality, Unit Test Generation, and Mentor Chat work immediately without an account. Signing in via Supabase Email/Password unlocks private per-user Review History, Mistake Analytics, and Quality Trend charts.
- **Multi-Language Parity:** Supports **Python**, **JavaScript**, **Java**, and **C++** behind a unified `Finding` schema and Dockerized toolchain.

---

## 2. System Architecture & Technology Stack

### Request Flow
1. **Editor Layer (Vercel — React + Monaco):** Users paste code or drag-and-drop source files with extension-based auto language detection.
2. **API & Auth Layer (Render Docker — FastAPI):** Validates request models (`CodeRequest`, `ReviewRequest`, `VerifyRequest`, `AskRequest`), optionally verifies Supabase Bearer JWTs via `/auth/v1/user`, and dispatches to the language router.
3. **Isolated Deterministic Engine (`services/runner.py`):** Writes code to a per-request `tempfile.TemporaryDirectory(prefix="reviewerx_")`, runs subprocesses with `shell=False`, `encoding="utf-8"`, `errors="replace"`, and strict timeouts, strips temporary directory paths (including Windows 8.3 short paths) from `stdout`/`stderr`, and deletes the temp directory immediately.
4. **Grounded AI Layer (`google-genai`):** Centralized in `services/gemini_config.py` with sequential fallback across `gemini-3.5-flash-lite` → `gemini-3.8-flash` → `gemini-4-hydrogen`.
   - `services/ai_explainer.py`: falls back honestly to deterministic static findings (`ai_enabled: false`) if Gemini fails or `GEMINI_API_KEY` is missing.
   - `services/test_generator.py`: returns `success: false` with a clear error message if Gemini is unavailable.
   - `services/bug_chat.py`: provides a grounded deterministic offline fallback (`source: "local_fallback"`) referencing active findings and snippet stats when Gemini is unavailable.
5. **Persistence Layer (Supabase PostgreSQL):** Uses parameterized SQLAlchemy queries scoped by `user_id` for authenticated users only.

### Technology Stack

| Layer | Technology / Tool | Role |
| :--- | :--- | :--- |
| **Frontend** | React 19, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`) | Dark-mode responsive studio UI and mobile slide-out drawer |
| **Editor & Icons** | `@monaco-editor/react`, `lucide-react` | Syntax highlighting, inline diagnostic markers, clamped click-to-jump |
| **Backend API** | FastAPI (`fastapi==0.115.12` in Docker), Uvicorn, Pydantic | REST API, schema validation, CORS |
| **Python Analyzer** | Python `ast` (`tool="python-ast"`) + Ruff (`sys.executable -m ruff`) | Syntax, unused imports/variables, lint diagnostics |
| **JavaScript Analyzer** | Node.js (`node --check`) | Syntax validation |
| **Java Analyzer** | OpenJDK (`javac -Xlint:all`) | Compilation/lint checks with comment- and string-safe `public class` extraction |
| **C++ Analyzer** | GNU `g++` (`g++ -Wall -Wextra -fsyntax-only`) | Syntax and compiler warnings (bundled in Render Docker) |
| **Code Quality** | Bandit + Radon (Python); regex branch heuristic (JS/Java/C++) | Maintainability score, cyclomatic complexity, Python security audit |
| **AI Engine** | Google Gemini (`google-genai`) | Explanations, fixes, unit tests, contextual mentor chat |
| **Database & Auth** | Supabase PostgreSQL + Supabase Auth (`@supabase/supabase-js`) | Authenticated review history, email/password auth, password recovery |
| **Hosting** | Docker (`python:3.11-slim`), Render, Vercel | Cloud deployment with all 4 compilers bundled |

> Note: Local `backend\venv` runs Python `3.14.0` with `fastapi 0.165.1`, while production Docker uses `python:3.11-slim` with `fastapi==0.115.12` pinned for `google-genai` / OpenTelemetry compatibility.

---

## 3. Repository Structure

### Root
- `AGENTS.md` — Always-on workspace rule enforcing `implement → test → commit & push → probe live deployments`.
- `README.md` — Quick overview, setup instructions, API summary, and benchmark table.
- `BLUEPRINT.md` — This architecture and project reference document.

### Backend (`backend/`)
- `main.py` — FastAPI entry point, CORS (`ALLOWED_ORIGINS`), and REST routes.
- `schemas.py` — `CodeRequest`, `ReviewRequest`, `AskRequest`, `Finding`, `ReviewResponse`, `VerifyRequest`, `VerifyResponse`.
- `database.py` — SQLAlchemy engine, `save_review_to_db`, and `get_review_history` (`top_mistakes`, `quality_trend`).
- `requirements.txt` — Python dependencies (`fastapi==0.115.12` pinned).
- `Dockerfile` — `python:3.11-slim` image installing `nodejs`, `default-jdk-headless`, `g++`, and pip dependencies.
- `analyzers/router.py` — Dispatches to language analyzers.
- `analyzers/python_analyzer.py` — `python-ast` + Ruff JSON parser; distinguishes timeout (`analyzer_error`) vs missing tool (`analyzer_unavailable`).
- `analyzers/js_analyzer.py` — `node --check` parser; distinguishes timeout vs missing tool.
- `analyzers/java_analyzer.py` — Comment-/string-safe `public class` name extraction + `javac -Xlint:all`; distinguishes timeout vs missing tool.
- `analyzers/cpp_analyzer.py` — `g++ -Wall -Wextra -fsyntax-only`; distinguishes timeout vs missing tool.
- `services/runner.py` — Safe subprocess wrapper (`shell=False`, UTF-8 decoding, temp-path stripping, timeout handling).
- `services/gemini_config.py` — Shared active Gemini model fallback chain (respects `GEMINI_MODEL` env override).
- `services/ai_explainer.py` — Grounded explanation and minimal fix generator.
- `services/quality_analyzer.py` — Bandit + Radon for Python; structural branch heuristic for JS/Java/C++.
- `services/auth.py` — Optional Supabase Bearer JWT verification against `/auth/v1/user`.
- `services/test_generator.py` — Edge-case unit test generator (`pytest`, Jest, JUnit 5, C++ `assert`).
- `services/bug_chat.py` — Contextual mentor chat with grounded deterministic offline fallback.
- `tests/benchmark.py` — 48-snippet multi-language benchmark suite (skips missing compilers, counts tool errors separately).

### Frontend (`frontend/`)
- `vite.config.js`, `index.html`, `eslint.config.js`, `public/favicon.svg`, `src/index.css`, `src/main.jsx`
- `src/App.jsx` — App shell, tab routing, Beginner/Developer toggle, undo snapshot for **Restore Original**, mobile drawer, Supabase auth + `PASSWORD_RECOVERY` listener.
- `src/api/client.js` — Centralized `fetch` client reading `VITE_API_BASE` and attaching Bearer tokens when signed in.
- `src/api/supabase.js` — Supabase JS client from `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`.
- `src/utils/exportReport.js` — Markdown export (dynamic tilde fence) and HTML-escaped printable PDF export.
- `src/components/CodeEditor.jsx` — Monaco Editor with inline markers, clamped click-to-jump, drag-and-drop file upload.
- `src/components/ResultsPanel.jsx` — Summary banner, finding cards, Before / Proposed Fix preview, `Apply Fix & Re-Verify`, status-matched verification icon, and **Restore Original**.
- `src/components/QualityView.jsx` — Maintainability, cyclomatic complexity, and Bandit security panel (explicitly marked Python-only for non-Python languages).
- `src/components/HistoryView.jsx` — Private signed-in review history, `top_mistakes`, and `quality_trend` charts.
- `src/components/AuthModal.jsx` — Sign In, Sign Up, Forgot Password, and Update Password flows.
- `src/components/UnitTestsModal.jsx` — Generated edge-case unit tests with copy button.
- `src/components/BugChat.jsx` — Contextual mentor chat with quick prompts; resets when switching language, uploading a file, or loading a history item.

---

## 4. API Specification & Actual Database Behavior

### REST API Endpoints

| Method | Endpoint | Behavior |
| :--- | :--- | :--- |
| `GET` | `/health` | Returns `status`, `database_connected`, `database`, `ai_configured`, and tool availability map |
| `POST` | `/api/review` | Runs analyzer + optional Gemini enrichment. Computes `quality_score` and inserts into DB **only when authenticated** (`user_id` present) |
| `POST` | `/api/verify` | Re-runs analyzer on original and patched code (`0 → 0` returns `verified: true` with neutral clean message) |
| `POST` | `/api/quality` | Accepts `CodeRequest`; runs Bandit + Radon for Python, regex heuristic for JS/Java/C++ |
| `GET` | `/api/history` | Accepts `limit` (`1–100`, default `25`); returns authenticated user's history, `top_mistakes`, and `quality_trend` |
| `POST` | `/api/generate-tests` | Accepts `CodeRequest`; generates framework-specific edge-case unit tests |
| `POST` | `/api/ask` | Accepts `AskRequest` (validated `Language` and `ExplainMode`); answers via Gemini or deterministic local fallback |

### Supabase Persistence Details (`backend/database.py`)
- **`reviews`:** Inserts `user_id`, `language`, `source_code`, `error_count`, `warn_count`, `quality_score` (`id` returned, `created_at` server-generated). **Guest reviews are not saved** (`save_review_to_db` returns `None` when `not user_id`).
- **`findings`:** Inserts `review_id`, `tool`, `severity`, `line_number`, `message`, `evidence`, `ai_explain`, `ai_fix_code`.
  - Note: `ai_fix_code` currently stores per-finding prose `f.suggestion`, not the full proposed `fixed_code`.
  - Note: `is_verified` is not written or updated by `save_review_to_db` or `POST /api/verify`.
- **API vs DB field names:** `schemas.py` `Finding` uses `line`, `column`, `explanation`, `suggestion`, `code`, `category` (not DB column names `line_number`, `ai_explain`, `ai_fix_code`).

---

## 5. Completed Development Milestones

| Phase | Scope | Commit | Status |
| :--- | :--- | :--- | :--- |
| **Phase 0** | FastAPI, React+Vite, Supabase connection | `1424573` | Completed |
| **Phase 1–2** | Python (`python-ast` + Ruff), JS, Java, C++ analyzers & router | `e1ec348`, `f18f4d1` | Completed |
| **Phase 3** | React + Tailwind v4 + Monaco studio UI | `4fd9760` | Completed |
| **Phase 4** | Grounded Gemini AI & Fix-Verify loop | `5ccaf3b` | Completed |
| **Phase 5** | History, Bandit/Radon quality tab, Markdown export | `e3ed0c6` | Completed |
| **Phase 6** | Dockerfile (4 compilers), benchmark suite, `fastapi==0.115.12` pin | `cef0dfe`, `2cffb1c` | Completed |
| **Phase 7.1–7.7** | Auth, file upload & PDF export, unit test generator, analytics charts, mentor chat, mobile UI, password recovery | `55bb418`–`8226db3` | Completed |
| **Phase 8 (Polish)** | Shared `gemini_config.py`, `bug_chat.py` offline fallback, `runner.py` path stripping & UTF-8, schema/API hardening, ESLint 0-error fix, Restore Original undo, 48-snippet benchmark, starter asset cleanup, `AGENTS.md`, `README.md`, `BLUEPRINT.md` | `1fe52cb`, `fb786ef`+ | Completed |

---

## 6. Live Services & Required Environment Variables

- **Frontend (Vercel):** `https://reviewerx.vercel.app` (Root: `frontend`)
- **Backend (Render Docker):** `https://reviewerx.onrender.com` (Root: `backend`, Branch: `main`)
- **Supabase:** `https://cnpojptpwjmufsgvgery.supabase.co` *(never append `/rest/v1/`)*

### Render (Backend)
`DATABASE_URL`, `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `ALLOWED_ORIGINS` (`https://reviewerx.vercel.app`, no trailing slash). Optional: `GEMINI_MODEL`.

### Vercel (Frontend)
`VITE_API_BASE` (`https://reviewerx.onrender.com`, no trailing slash; redeploy required after changes), `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.

---

## 7. Key Engineering Challenges & Resolutions

| Issue | Root Cause | Resolution |
| :--- | :--- | :--- |
| Windows 11 blocked `pip.exe`, `ruff.exe`, `sqlalchemy._row_cy` | Smart App Control / Application Control blocks unsigned binaries | Standardized on `python -m <module>` / `sys.executable -m ruff`; stub `database` in local test scripts when `database.py` is unchanged |
| Render `500` (`TypeError: get_logger()`) | `google-genai` pulled an older `opentelemetry-api` incompatible with FastAPI 0.165+ | Pinned `fastapi==0.115.12` in `backend/requirements.txt` |
| Gemini `503 UNAVAILABLE` spikes | Single-model calls failed under load | Centralized sequential fallback in `services/gemini_config.py` |
| `gemini-2.5-flash-lite` `404 NOT_FOUND` | Model retired | Removed from `services/gemini_config.py` |
| Temp paths leaked in JS/Java/C++ `evidence` | Raw compiler `stderr` included temp directory paths (including Windows 8.3 short paths) | Stripped centrally in `services/runner.py` |
| `benchmark.py` inflated Java TP/FP on timeout | `analyzer_error` was counted as `has_issue = True` | Separated `analyzer_unavailable` (skipped) vs `analyzer_error` (counted separately) across all 4 analyzers |
| ESLint `react-hooks/set-state-in-effect` failures | Synchronous `setLoading(true)` inside `useEffect` | Switched `HistoryView.jsx` and `QualityView.jsx` to derived loading keys + cancellation guards |

---

## 8. Empirical Benchmark Results (48-Snippet Suite, Measured Dec 19, 2026)

| Language | Detection Rate | False Positives | Tool Errors | Avg Latency | Environment |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Python** | 100.0% (6/6) | 0.0% (0/6) | 0 | 141.8 ms | Local Windows (`python-ast` + Ruff) |
| **JavaScript** | 100.0% (6/6) | 0.0% (0/6) | 0 | 95.4 ms | Local Windows (`node --check`) |
| **Java** | 100.0% (6/6) | 0.0% (0/6) | 0 | 852.6 ms | Local Windows (`javac -Xlint:all`) |
| **C++** | 83.3% (5/6) | 0.0% (0/6) | 0 | 739.1 ms (HTTP RTT) | Live Render Docker (`g++ -Wall -Wextra -fsyntax-only`) |

- **Overall:** 23/24 buggy snippets detected (**95.8%**), 0/24 clean snippets falsely flagged (**0.0%**).
- **Documented C++ limitation:** `int f(int x) { if (x > 0) return x; }` was missed because `g++ -fsyntax-only` skips GCC's `-Wreturn-type` control-flow check.

---

## 9. Remaining Academic Tasks & Viva Demo Notes

### External Synopsis / Report Fixes (Outside This Repo)
- **`syn-1`:** Fix header mismatch (`21CDP47` on Page 1 Abstract vs `21CDP67` on Pages 2–14).
- **`syn-2`:** Add a **Duration / Weeks** column to Section 4.1 Timeline table and fix the split heading.
- **`syn-3`:** Update Block Diagram so **Hosted AI API** follows **Diagnostic Processing**.
- **`syn-4`:** Add Hossain et al. (2022) to References, fix Ref 1 / Ref 8 author formatting, replace `"Research paper."` placeholders with real DOIs/URLs.
- **`syn-5`:** Fix `"ExplanationsIntegration"`, double periods (`"examined.."`, `"tasks.."`), and add `"Relevance to ReviewerX"` for Papers 1, 3, and 4.
- Ensure synopsis claims match actual implementation (guest reviews not persisted; offline fallback implemented in `bug_chat.py` only; C++ `-fsyntax-only` trade-off noted).

### Viva Demo Checklist (5 Minutes)
1. Ping `https://reviewerx.onrender.com/health` 5 minutes early to wake Render Free tier and confirm `database_connected: true`.
2. Sign in beforehand with pre-seeded history items so the **History** tab and analytics charts are populated (guest runs do not save).
3. Demo **Detect → Explain → Fix → Verify** (plus **Restore Original**), switch to Java/C++, run the **Code Quality** Python Security Demo (Bandit + Radon), generate **Unit Tests**, ask **ReviewerX Mentor**, and export **PDF / Markdown**.
