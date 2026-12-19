# ReviewerX Workspace Rules

## Mandatory Change, Release & Verification Workflow

For **every** future code change or enhancement in this repository, complete these steps in order before finishing:

1. **Implement with production compatibility:**
   - Keep backend code compatible with Docker's Python `3.11` and `fastapi==0.115.12` (note local `backend\venv` may run newer versions).
   - Never commit `.env` files, credentials, or secrets.

2. **Test before committing:**
   - Frontend changes: run `npm --prefix frontend run lint` and `npm --prefix frontend run build`.
   - Backend changes: run `backend\venv\Scripts\python.exe -m py_compile` on modified files and run targeted verification checks (plus `backend\tests\benchmark.py` when touching analyzers or runner). If Windows Application Control blocks `sqlalchemy._row_cy`, stub `database` in test scripts when `database.py` is unchanged.

3. **Review, commit, and push to `main`:**
   - Run `git diff` / `git status -s` to inspect changes, then commit and push to `origin main` (`https://github.com/reviewerx-team/reviewerx.git`), which auto-deploys both Vercel and Render.

4. **Probe both live deployments to confirm the new build is serving:**
   - Frontend: check `https://reviewerx.vercel.app` (confirm the active `/assets/index-*.js` bundle hash updated when frontend changed, and still targets `https://reviewerx.onrender.com`).
   - Backend: check `https://reviewerx.onrender.com/health` (`200 OK`, `database_connected: true`, CORS header allowing `https://reviewerx.vercel.app`), plus a targeted smoke test covering the changed backend behavior. Allow 1–3 minutes for Render Docker rebuilds when backend files changed.
