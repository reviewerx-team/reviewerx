"""GitHub App / Webhook PR Auto-Review handler with HMAC-SHA256 verification."""
import hashlib
import hmac
import json
import os
import re
import urllib.parse
import urllib.request
from typing import Any

OWNER_REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")


def is_webhook_configured() -> bool:
    return bool(os.getenv("GITHUB_WEBHOOK_SECRET", "").strip())


def verify_github_signature(raw_body: bytes, signature_header: str | None, secret: str) -> bool:
    """Constant-time HMAC-SHA256 check against X-Hub-Signature-256."""
    if not secret or not signature_header:
        return False
    if not signature_header.startswith("sha256="):
        return False
    expected = "sha256=" + hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature_header.strip())


def format_pr_review_markdown(report: dict[str, Any]) -> str:
    grade = report.get("composite_grade", {})
    cycles = report.get("circular_imports", [])
    xtaint = report.get("cross_file_taint", [])
    lines = [
        f"## ReviewerX Auto-Review — `{report.get('name', 'Pull Request')}`",
        f"- **Composite Grade:** **{grade.get('grade', '?')}** ({grade.get('score', 0)}/100)",
        f"- **Files Analyzed:** {report.get('file_count', 0)} ({report.get('skipped_count', 0)} skipped)",
        (
            f"- **Findings:** {report.get('total_errors', 0)} error(s), "
            f"{report.get('total_warnings', 0)} warning(s), "
            f"{report.get('total_smells', 0)} smell(s), "
            f"{report.get('total_taint_flows', 0)} taint flow(s)"
        ),
        f"- **Circular Imports:** {len(cycles)} | **Cross-File Taint:** {len(xtaint)}",
    ]
    if cycles:
        lines.extend(["", "### Circular Imports", *[f"- `{ ' -> '.join(c) }`" for c in cycles[:5]]])
    if xtaint:
        lines.extend([
            "",
            "### Cross-File Taint Flows",
            *[
                f"- **{fl['cwe']}** `{fl['source_file']}:{fl['source_line']}` → `{fl['sink_file']}:{fl['sink_line']}` (`{fl['sink_func']}()`)"
                for fl in xtaint[:5]
            ],
        ])
    files = report.get("files", [])
    if files:
        lines.extend([
            "",
            "| File | Lang | Err | Warn | Smells | Taint | Grade |",
            "| :--- | :--- | :---: | :---: | :---: | :---: | :---: |",
            *[
                f"| `{f['path']}` | {f['language'].upper()} | {f['error_count']} | {f['warning_count']} | {f['smell_count']} | {f['taint_count']} | **{f['grade']}** ({f['score']}) |"
                for f in files[:25]
            ],
        ])
    lines.extend(["", "_Generated deterministically by ReviewerX (AST + compilers + OWASP taint-flow)._"])
    return "\n".join(lines)


def post_github_pr_comment(full_name: str, pr_number: int, markdown_body: str) -> tuple[bool, str]:
    """Optionally post review Markdown strictly to api.github.com when GITHUB_TOKEN is set."""
    token = os.getenv("GITHUB_TOKEN", "").strip()
    if not token:
        return False, "GITHUB_TOKEN not set; review summary returned without posting comment."
    if not OWNER_REPO_RE.match(full_name) or ".." in full_name or pr_number <= 0:
        return False, "Invalid repository or pull request identifier."

    url = f"https://api.github.com/repos/{full_name}/issues/{pr_number}/comments"
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or parsed.hostname != "api.github.com":
        return False, "Blocked outbound host."

    payload = json.dumps({"body": markdown_body}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=payload,
        method="POST",
        headers={
            "Authorization": f"Bearer {token}",
            "Accept": "application/vnd.github+json",
            "Content-Type": "application/json",
            "User-Agent": "ReviewerX-PR-Webhook",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            return 200 <= resp.status < 300, f"Posted PR comment (HTTP {resp.status})."
    except Exception as exc:
        return False, f"Failed to post PR comment: {exc}"
