# ReviewerX — Phase-II Viva Demo Script & Examiner Q&A Guide

**Live Frontend:** https://reviewerx.vercel.app  
**Live Backend:** https://reviewerx.onrender.com/health  
**Team:** Sindhu H K (`23SECD102`) & Sameeksha G Urs (`23SECD096`) · **Guide:** Ms. Rajeshwari K

---

## 1. Pre-Demo Checklist (5 Minutes Before Presenting)

1. Open `https://reviewerx.onrender.com/health` in a browser tab so Render's free tier wakes up and confirms:
   - `"database_connected": true`
   - `"auth_configured": true`
   - `"ai_configured": true`
   - All 7 tools `true` (`python`, `ruff`, `radon`, `bandit`, `node`, `javac`, `g++`).
2. Open `https://reviewerx.vercel.app`, notice the **Prism X** `SplashScreen` (click the top-left **ReviewerX** logo anytime to replay it!), and verify the sidebar shows the green dot **`● Analysis engine ready`**.
3. Sign in with your demo account beforehand so the **History** tab & analytics charts already have saved reviews (guest runs intentionally do not write to Supabase).
4. Optional offline backup: if presenting on a local laptop with Ollama installed, set `OLLAMA_BASE_URL=http://127.0.0.1:11434` and `OLLAMA_MODEL=qwen2.5-coder:7b` in `backend/.env` so the sidebar **Ollama** toggle unlocks.

---

## 2. 6-Minute Live Demonstration Flow

1. **Minute 0:00–1:00 — Evidence-First Core (`Detect → Explain → Fix → Verify`)**
   - On **Code Review**, run the default Python snippet.
   - Click a finding card to jump directly in Monaco, toggle **Beginner ↔ Developer**, inspect the **Before / Proposed Fix** preview, click **Apply Fix & Re-Verify**, and point out **Restore Original** undo.
   - Switch to **C++** or **Java** briefly to prove real Dockerized compilers (`g++ -Wreturn-type` and `javac -Xlint:all`) ground the diagnostics.
2. **Minute 1:00–2:15 — Pillar 1: 10-Diagram Selector & Pyodide Loop Tracer**
   - Open **Diagrams** tab. Show how **UML Class** and **ER Diagram** automatically display **`N/A`** on procedural code while **Flowchart**, **CFG**, **DFD**, **Activity**, etc. show **`Ready`**.
   - Switch to **Loop Tracer** → click **Load Loop Demo** → **Run Trace**. Step through iterations showing live variable `updated` badges, captured `stdout`, and line-synced Monaco highlights *(note: runs 100% in browser WebAssembly — zero server execution)*.
   - Switch back to **10-Diagram Selector** and click **Loop Mapping Diagram** (`FOR Loop L5`, `Init → Cond → Body → Update → Exit Loop`), then demonstrate **Zoom**, **Raw Mermaid**, and **SVG / PNG export**.
3. **Minute 2:15–3:30 — Pillar 2: Big-O, OWASP Taint-Flow & Unit-Test Runner**
   - Open **Code Quality** → click **Load OWASP & Big-O Demo**.
   - Highlight **Composite Grade**, **Big-O Time / Space** (`find_pairs()` = `O(n²) / O(n²)` + optimization tip), the rendered **OWASP Security Taint-Flow Mermaid Schematic** (`CWE-798`, `CWE-94`, `CWE-78`, `CWE-89`), **Code Smells**, and **Bandit** alerts.
   - Switch back to **Code Review** → click **Tests** to show `Syntax Verified` badge (or honest issue count if malformed), `test_snippet.py` download button, and **Run Tests** inside browser Pyodide WASM.
4. **Minute 3:30–4:30 — Pillar 3: Repo Analyzer & Circular-Import Schematic**
   - Open **Repo Analyzer** → click **Try Sample Project (Circular Import)**.
   - Show **`3` files analyzed**, **`1` Circular Import (`app.py → utils.py → app.py`)**, the red dashed **Module Dependency Schematic**, and **Composite Grade `C (63/100)`**.
   - Click **Open** on `db.py` to jump straight back into **Code Review Studio** showing the Repo Analyzer context card (**Grade**, **OWASP taint flow count**, **Code Smells**, and **Inspect in Code Quality →** button).
5. **Minute 4:30–5:30 — SaaS Depth, Export & Mentor Chat**
   - Click **Ask ReviewerX Mentor** with one quick prompt.
   - Click **PDF** or **.MD** to export the report containing **Composite Grade**, **Big-O**, **OWASP Taint Flows**, **Code Smells**, findings, and code.
   - Briefly show the signed-in **History** tab (`Top Recurring Mistakes` + `Quality Score Trend`).
6. **Minute 5:30–6:00 — Pillar 4: 60-Snippet Benchmark Summary**
   - Cite the measured **60-snippet** benchmark: **`32/32 (100.0%)` detection**, **`0/28 (0.0%)` false positives**, `0` tool errors across Python (`129.2 ms`), JS (`79.0 ms`), Java (`637.3 ms`), and live Render Docker C++ (`-Wreturn-type`).

---

## 3. Likely Examiner Questions & Crisp Answers

- **Q: How is ReviewerX different from pasting code into ChatGPT/Gemini?**  
  *A:* Traditional LLM review guesses line numbers and bugs from raw text. ReviewerX runs deterministic parsers/compilers first (`ast`, Ruff, `node`, `javac`, `g++`, Bandit, Radon), grounds AI strictly in verified diagnostics, and deterministically re-verifies every proposed fix via `POST /api/verify`.

- **Q: Why run the Loop Tracer and Python unit tests in Pyodide WebAssembly instead of on your Render backend?**  
  *A:* Executing arbitrary untrusted code inside a shared 512 MB Docker container creates severe RCE, DoS, and secret-exposure risks. Pyodide WebAssembly isolates execution inside a disposable browser Web Worker with a hard `500`-step / `3s` (tracer) or `5s` (tests) terminate timeout — zero untrusted code touches Render. Server-side `POST /api/run-tests` exists for isolated local Docker only (`ENABLE_SERVER_TEST_RUNNER=true`).

- **Q: How did you fix C++ missing-return detection?**  
  *A:* Initially `g++ -Wall -Wextra -fsyntax-only` skipped GCC's `-Wreturn-type` control-flow check (`5/6 = 83.3%`). Switching to `g++ -Wall -Wextra -Wreturn-type -c -o /dev/null` leaves zero object files on disk while running the control-flow check, bringing C++ detection to **`100%`** (`8/8` on the 60-snippet suite).

- **Q: How do you prevent security vulnerabilities in ZIP uploads and GitHub imports?**  
  *A:* ZIPs are processed purely in memory (never `extractall()`), capped at ≤50 files / ≤5 MB uncompressed / ≤200 KB per file, and block zip-slip (`..`, absolute/drive paths), symlinks, and binary null-byte files. GitHub imports validate URLs with strict regexes and enforce an HTTPS outbound allowlist (`api.github.com`, `codeload.github.com`, `raw.githubusercontent.com`) including redirect checks to prevent SSRF.

- **Q: How does circular-import detection work?**  
  *A:* `repo_analyzer.py` resolves cross-file imports across all 4 languages into a directed adjacency graph, then runs 3-color DFS (`WHITE/GRAY/BLACK`) to extract and canonically deduplicate exact cycle paths, highlighting cycle nodes and edges in red dashed lines inside the Mermaid dependency schematic.

- **Q: Why does the UI show `Python AST` vs `Heuristic Parser`?**  
  *A:* Python's stdlib `ast` module only parses Python. For JavaScript, Java, and C++, diagrams, Big-O, smells, and taint flows use comment-/string-safe heuristic parsers, and we disclose that explicitly in the UI and report for technical honesty.

- **Q: What happens if the Gemini API is down or has no internet during a campus lab demo?**  
  *A:* Three layers protect the demo: (1) sequential multi-model fallback across `gemini-3.5-flash-lite` → `gemini-3.8-flash` → `gemini-4-hydrogen`, (2) optional env-configured local **Ollama** via `llm_provider.py`, and (3) deterministic static results plus the grounded offline fallback in `bug_chat.py`.

- **Q: What is the Composite A–F Grade formula?**  
  *A:* Deterministic, starting at `100` minus capped penalties: static errors (`-12` each, max `-36`), warnings (`-4`, max `-16`), security/taint (`-15`/`-8`/`-3`, max `-40`), code smells (`-8`/`-5`/`-2`, max `-24`), and maintainability below `70` (max `-15`). Mapped to `A` (≥90), `B` (≥75), `C` (≥60), `D` (≥45), `F` (<45).
