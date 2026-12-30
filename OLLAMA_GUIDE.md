# ReviewerX — Local Offline Ollama Setup Guide

Use this optional setup for **offline campus labs or viva demos** without relying on cloud Gemini API quotas.

> **Security rule:** Never set `OLLAMA_BASE_URL` on public Render hosting. ReviewerX reads `OLLAMA_BASE_URL` exclusively from server environment variables (`llm_provider.py`) to prevent SSRF.

## Option A — Native Ollama (Windows PowerShell)

1. Install Ollama from https://ollama.com/download
2. Pull the recommended coding model:
   ```powershell
   ollama pull qwen2.5-coder:7b
   ```
3. Confirm Ollama is serving locally:
   ```powershell
   Invoke-RestMethod http://127.0.0.1:11434/api/tags
   ```
4. Add these lines to `backend/.env`:
   ```env
   LLM_PROVIDER=ollama
   OLLAMA_BASE_URL=http://127.0.0.1:11434
   OLLAMA_MODEL=qwen2.5-coder:7b
   ```
5. Start backend & frontend locally — the sidebar **Ollama** button unlocks automatically once `/health` reports `"ollama_configured": true`.

## Option B — Docker Compose

```powershell
cd backend
docker compose -f docker-compose.ollama.yml up -d
docker exec -it reviewerx-ollama ollama pull qwen2.5-coder:7b
```

Then add the same 3 env vars to `backend/.env` and run `uvicorn main:app --reload --port 8000`.
