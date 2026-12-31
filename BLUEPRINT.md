# ReviewerX — Complete Project Blueprint & Architecture (Phase-I + Phase-II)

**Project:** ReviewerX: Code Reviewer and Debugging Tool (Dept. of CS&D, MUSE, University of Mysore)  
**Team:** Sindhu H K (`23SECD102`) & Sameeksha G Urs (`23SECD096`) · **Guide:** Ms. Rajeshwari K  
**Repository:** `https://github.com/reviewerx-team/reviewerx.git`  
**Live Frontend:** `https://reviewerx.vercel.app`  
**Live Backend:** `https://reviewerx.onrender.com`  
**Last Synced With Codebase:** December 30, 2026 (P0 Hardening & Prism X UI)

---

## 1. Architecture Overview

ReviewerX follows an **evidence-first** pipeline (`Detect → Explain → Fix → Verify`) extended across the 4 approved Phase-II pillars:

1. **Pillar 1 — Visual Comprehension & Smart Diagram Engine:** `services/diagram_engine.py` (`POST /api/diagrams`), lazy-loaded `DiagramStudio.jsx` (10 Mermaid views, eligibility badges, zoom/pan, SVG/PNG export), and `LoopTracerPanel.jsx` + `public/pyodideTracer.worker.js` (browser Pyodide WASM loop tracer, 500-step / 3s cap).
2. **Pillar 2 — Deep Algorithmic, Security & Behavioral Verification:** `services/complexity_analyzer.py` (Big-O time/space), `services/taint_analyzer.py` (OWASP `Source → Transform → Sink` + CWE + Mermaid), `services/test_generator.py` (deterministic syntax check + 1-shot repair retry), `public/pyodideTestRunner.worker.js` (browser WASM Before/After runner with `pytest` shim + lazy `sqlite3`), and gated `services/test_runner.py` (`ENABLE_SERVER_TEST_RUNNER=false` on public Render).
3. **Pillar 3 — Project-Scale Engineering & Code Quality Intelligence:** `services/repo_analyzer.py` (`POST /api/analyze-repo` `.zip` + `POST /api/analyze-repo/github`), 3-color DFS circular-import detection, Mermaid dependency schematic, and `services/smell_detector.py` (code smells + transparent composite A–F grade).
4. **Pillar 4 — Production Hardening, Privacy & Empirical Validation:** `services/llm_provider.py` (Gemini Cloud fallback chain + env-only local Ollama), `services/runner.py` (UTF-8, `shell=False`, temp-path scrubbing), C++ `-Wreturn-type` fix, enhanced PDF/MD export (`exportReport.js`), and the **60-snippet 4-language benchmark** (`backend/tests/benchmark.py`).

### Honest Technical Notes
- **Python vs. JS/Java/C++ parsing:** Python uses stdlib `ast` (`python-ast`); JS/Java/C++ diagrams, Big-O, smells, and taint flows use comment-/string-safe heuristic parsers (`heuristic-parser`).
- **Execution safety:** Public Render **never** executes untrusted user code or AI-generated unit tests. Both Python loop tracing and Python unit-test execution run inside disposable **client-side Pyodide `v0.27.5` WebAssembly Web Workers**. Server-side `POST /api/run-tests` is opt-in via `ENABLE_SERVER_TEST_RUNNER=true` for isolated local Docker only (strips all secrets from env, uses POSIX `rlimit`, skips `RLIMIT_AS` on Node V8 / JVM).
- **Database persistence:** Authenticated reviews save `user_id`, `language`, `source_code`, `error_count`, `warn_count`, `quality_score` to `reviews`, and findings to `findings` (`ai_fix_code` stores per-finding `f.suggestion` prose; `is_verified` is not written). Guest reviews are intentionally non-persistent (and `/api/review` skips `analyze_quality` for guests).
- **Local vs. Docker runtime:** Local `backend\venv` runs Python `3.14` / `fastapi 0.165.1`; production Render Docker runs `python:3.11-slim` / `fastapi==0.115.12` + `nodejs` + `default-jdk-headless` + `g++` + `python-multipart`.
- **AI fallbacks:** `bug_chat.py` includes a deterministic grounded offline fallback (`source: "local_fallback"`); `ai_explainer.py` falls back cleanly to static diagnostics (`ai_enabled: false`); `test_generator.py` runs a 1-shot syntax-repair retry and surfaces `syntax_valid` / `syntax_issues` honestly.

---

## 2. File Map

### Root
- `AGENTS.md` — Workspace workflow rule (implement → test → commit/push → probe live deployments).
- `README.md` — Project overview, setup, API table, and 60-snippet benchmark.
- `BLUEPRINT.md` — Full architecture and engineering reference.
- `VIVA_GUIDE.md` — 6-minute live demo script and examiner Q&A cheat-sheet.

### Backend (`backend/`)
- `main.py`, `schemas.py`, `database.py`, `requirements.txt`, `Dockerfile`
- `analyzers/`: `router.py`, `python_analyzer.py`, `js_analyzer.py`, `java_analyzer.py`, `cpp_analyzer.py`
- `services/`: `runner.py`, `auth.py`, `gemini_config.py`, `llm_provider.py`, `ai_explainer.py`, `quality_analyzer.py`, `diagram_engine.py`, `complexity_analyzer.py`, `taint_analyzer.py`, `smell_detector.py`, `repo_analyzer.py`, `test_generator.py`, `test_runner.py`, `bug_chat.py`
- `tests/benchmark.py` — 60-snippet 4-language benchmark with `--export-csv`.

### Frontend (`frontend/`)
- `public/`: `favicon.svg` (Prism X), `pyodideTracer.worker.js`, `pyodideTestRunner.worker.js` (`def test_*`, `class Test*:`, and `unittest.TestCase` discovery)
- `src/`: `App.jsx`, `main.jsx`, `index.css`, `api/client.js`, `api/supabase.js`, `utils/exportReport.js`
- `src/components/`: `BrandLogo.jsx`, `LoadingState.jsx`, `SplashScreen.jsx`, `PipelineStepper.jsx`, `CodeEditor.jsx`, `ResultsPanel.jsx`, `QualityView.jsx`, `DiagramStudio.jsx` (lazy), `LoopTracerPanel.jsx`, `RepoAnalyzerView.jsx` (lazy), `UnitTestsModal.jsx`, `HistoryView.jsx`, `BugChat.jsx`, `AuthModal.jsx`

---

## 3. Security & Free-Tier Guardrails

- **Subprocess isolation (`runner.py`):** `TemporaryDirectory(prefix="reviewerx_")`, `shell=False`, `encoding="utf-8"`, `errors="replace"`, strict timeouts, Windows 8.3 & POSIX temp-path stripping.
- **ZIP ingestion (`repo_analyzer.py`):** Pure in-memory `zipfile.ZipFile` (no `extractall()`), ≤50 files, ≤5 MB uncompressed, ≤200 KB/file, ≤10 MB upload, zip-slip (`..`/abs/drive) & symlink & null-byte binary rejection, `node_modules`/`venv`/`.git`/`dist`/`build` skipped, `25s` analysis budget.
- **GitHub import SSRF defense (`repo_analyzer.py`):** Regex-restricted URL parsing + explicit `".."` segment rejection + outbound redirect-checked allowlist (`api.github.com`, `codeload.github.com`, `raw.githubusercontent.com` only, HTTPS only).
- **Input & Auth hardening (`schemas.py`, `auth.py`, `main.py`):** Rejects blank/whitespace-only inputs with `HTTP 422`; `/health` reports `auth_configured`; `GET /api/history` returns explicit `503`/`401` on misconfigured or invalid Bearer tokens instead of silent empty results; `llm_provider.py` enforces per-call `GEMINI_TIMEOUT_MS` (`18000` ms default) and surfaces `ai_notice` on fallback.
- **Ollama SSRF defense (`llm_provider.py`):** `OLLAMA_BASE_URL` read exclusively from server env vars (HTTP/HTTPS only); UI toggle enabled only when `/health` advertises `ollama_configured: true`.
- **Mermaid XSS & export safety:** `securityLevel: "strict"`, `htmlLabels: false` (prevents tainted canvas on SVG→PNG export), strict label sanitization.
- **Report export safety (`exportReport.js`):** HTML-escapes `& < > " '` in printable PDF HTML and uses dynamic tilde fences for Markdown.

---

## 4. Empirical Benchmark (60-Snippet Suite, Measured Dec 25, 2026)

Includes syntax/compile/lint issues + OWASP taint/security flaws (8 buggy + 7 clean per language):

| Language | Detection Rate | False Positives | Tool Errors | Avg Latency | Environment |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Python** | 100.0% (8/8) | 0.0% (0/7) | 0 | 129.2 ms | Local Windows (`python-ast` + Ruff + Taint) |
| **JavaScript** | 100.0% (8/8) | 0.0% (0/7) | 0 | 79.0 ms | Local Windows (`node --check` + Taint) |
| **Java** | 100.0% (8/8) | 0.0% (0/7) | 0 | 637.3 ms | Local Windows (`javac -Xlint:all` + Taint) |
| **C++** | 100.0% (8/8) | 0.0% (0/7) | 0 | 1260.3 ms (2-req RTT) | Live Render Docker (`g++ -Wall -Wextra -Wreturn-type -c -o /dev/null` + Taint) |

- **Overall:** **32/32 (100.0%) detection**, **0/28 (0.0%) false positives**, **0 tool errors**.
- **Phase-I → Phase-II C++ gain:** Switching from `-fsyntax-only` to `-Wreturn-type -c -o /dev/null` closed the missing-return gap (`5/6 = 83.3%` → `8/8 = 100.0%` including security checks).

---

## 5. Completed Milestone History

| Milestone | Commit | Summary |
| :--- | :--- | :--- |
| **Phase 0–7.7 (Phase-I Report)** | `1424573` → `8226db3` | Core 4-language analyzers, Monaco UI, Gemini fix-verify loop, Auth, PDF/MD export, Unit Tests, History charts, Bug Chat, Mobile UI, Password Recovery |
| **Phase-I Polish** | `1fe52cb`, `fb786ef`, `ca32e6d` | Shared `gemini_config.py`, `bug_chat.py` offline fallback, `runner.py` sanitization, ESLint 0-errors, `Restore Original`, `AGENTS.md`, docs sync |
| **Phase 2A** | `325c7c8` | C++ `-Wreturn-type` fix (`5/6 → 6/6`), `llm_provider.py` (Gemini + Ollama), AI Backend toggle |
| **Phase 2B** | `5104d0f` | Smart 10-Diagram Selector (`diagram_engine.py`), Mermaid Studio (`SVG`/`PNG`, zoom/pan), Pyodide WASM Loop Tracer |
| **Phase 2C** | `4badffb` | Big-O analyzer, OWASP Taint-Flow schematic, `/api/analyze-deep`, Pyodide test runner + Before/After badges, syntax check + 1-shot repair retry |
| **Phase 2D** | `33845d6` | Multi-file `.zip` & public GitHub repo/PR analyzer, DFS circular-import schematic, code smells & composite A–F grade |
| **Phase 2E** | `a09a174` | 60-snippet 4-language benchmark (`32/32`, `0/28` FP) with CSV export, enhanced PDF/MD export, `README.md`, `BLUEPRINT.md`, `VIVA_GUIDE.md` |
| **Prism X Brand & UI Redesign** | `5e14171`, `a0ffcc0` | Prism X logo & favicon, Figma dark design tokens, living aurora backdrop, replayable `SplashScreen`, orbital `LoadingState`, live `PipelineStepper`, editor laser scan, spotlight cards, `Ctrl+Enter` shortcut |
| **Auth, History & Full QA Fixes** | `f46de01`, `f5a6bd0`, `659c2a7` | `emailRedirectTo` + resend confirmation UX, `auth_configured` + explicit `401`/`503`, cross-user History cache isolation, Pyodide `Test*` + `unittest.TestCase` discovery, `422` whitespace validation, `javac` `20s` timeout, GitHub `..` guard |
| **P0 Polish & Hardening** | `1040401` | Compatible version bounds in `requirements.txt`, Gemini per-call `GEMINI_TIMEOUT_MS` (`18s`) + `ai_notice` banner, Repo → Review handoff card with Grade/OWASP/Smells & `Inspect in Code Quality →` CTA, synced docs |
| **P1 Engineering Hardening** | `516997f` | Sliding-window rate limiter (`services/rate_limiter.py`), History search/filter/pagination + `DELETE /api/history/{id}` + `findings.is_verified` sync, Vite vendor chunking (`571 kB → 110 kB`), `backend/tests/test_core.py`, `frontend/tests/exportReport.test.mjs`, `.github/workflows/ci.yml` |
| **P2 Features & UX Upgrades** | `e812975`, `1a88aa6` | Monaco `DiffEditor` (split/inline + download fix), disposable browser **JS Web Worker test runner** (`jsTestRunner.worker.js`), Copy PR Summary (`.md`), `ShortcutsModal` (`?`, `1–5`, `Esc`), toast notifications replacing `alert()`, `OLLAMA_GUIDE.md` + `docker-compose.ollama.yml` |
| **Phase-III Long-Term Suite** | *(current)* | **Full Light-Paper Theme**, **tree-sitter AST parsing** (`JS`/`Java`/`C++` + JS AST lint rules with graceful heuristic fallback), **Cross-File Taint Tracing** (`routes.py → db.py`), **GitHub App PR Webhook** (`POST /api/webhooks/github` HMAC-SHA256), **VS Code Extension** (`vscode-extension/`), and **Classroom / Team Heatmaps** (`classrooms` + `classroom_members` + `classroom_submissions` Supabase migration & `ClassroomView.jsx`) |
