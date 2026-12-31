# GitHub App / PR Auto-Review Webhook Guide

ReviewerX exposes `POST /api/webhooks/github` to automatically review GitHub Pull Requests (`opened`, `synchronize`, `reopened`) using static analyzers, tree-sitter AST checks, DFS circular-import detection, and cross-file taint tracing.

## Environment Variables (Render / Backend)
| Variable | Required | Description |
| :--- | :--- | :--- |
| `GITHUB_WEBHOOK_SECRET` | Yes | Shared secret configured in your GitHub webhook settings. Requests without a valid `X-Hub-Signature-256` HMAC-SHA256 signature return `401`. If unset, the endpoint safely returns `503`. |
| `GITHUB_TOKEN` | Optional | Fine-grained PAT / GitHub App installation token (`pull_requests: write`, `issues: write`) to automatically post the Markdown review comment back to `api.github.com/repos/{owner}/{repo}/issues/{pr}/comments`. Without it, the endpoint still returns the full JSON report + `markdown_comment` payload. |

## Setup Steps
1. Generate a strong secret (`openssl rand -hex 32`) and add it to Render as `GITHUB_WEBHOOK_SECRET`.
2. In your GitHub repository or GitHub App: **Settings → Webhooks → Add webhook**:
   - **Payload URL:** `https://reviewerx.onrender.com/api/webhooks/github`
   - **Content type:** `application/json`
   - **Secret:** `<GITHUB_WEBHOOK_SECRET>`
   - **Events:** select **Pull requests**
3. GitHub sends a `ping` event — verify HTTP `200` `{"status": "pong"}`.
4. Open or update a Pull Request — ReviewerX scans the PR's changed files and posts the Markdown summary (if `GITHUB_TOKEN` is configured).
