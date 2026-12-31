import ast
import io
import json
import os
import posixpath
import re
import time
import urllib.parse
import urllib.request
import zipfile
from typing import Any
from analyzers.router import run_analyzer
from services.ast_parser import supported_ast_languages
from services.smell_detector import analyze_smells, compute_composite_grade
from services.taint_analyzer import analyze_taint, extract_file_taint_profile

EXT_TO_LANG = {
    ".py": "python",
    ".js": "javascript",
    ".mjs": "javascript",
    ".jsx": "javascript",
    ".java": "java",
    ".cpp": "cpp",
    ".cc": "cpp",
    ".cxx": "cpp",
    ".h": "cpp",
    ".hpp": "cpp",
}

SKIP_DIRS = {
    "node_modules", "venv", ".venv", ".git", "dist", "build",
    "__pycache__", "target", ".next", "coverage", ".idea", ".vscode",
}

MAX_FILES = 50
MAX_UNCOMPRESSED_BYTES = 5 * 1024 * 1024  # 5 MB
MAX_SINGLE_FILE_BYTES = 200 * 1024        # 200 KB
MAX_CONTENT_PREVIEW = 25_000              # 25 KB per file in JSON response
MAX_TOTAL_PREVIEW = 400_000               # 400 KB total preview payload
MAX_ZIP_DOWNLOAD_BYTES = 10 * 1024 * 1024 # 10 MB
TIME_BUDGET_S = 25.0

ALLOWED_GITHUB_HOSTS = {"api.github.com", "codeload.github.com", "raw.githubusercontent.com"}

GITHUB_REPO_RE = re.compile(
    r"^https?://(?:www\.)?github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?(?:/tree/([A-Za-z0-9_./-]+))?/?$"
)
GITHUB_PR_RE = re.compile(
    r"^https?://(?:www\.)?github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)/pull/(\d+)/?$"
)


def _validate_github_url(url: str) -> str:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" or parsed.hostname not in ALLOWED_GITHUB_HOSTS:
        raise ValueError(f"Blocked outbound host: {parsed.hostname or 'invalid'}")
    return url


def _safe_rel_path(name: str) -> str | None:
    """Normalize archive path and reject zip-slip / absolute / drive paths."""
    raw = name.replace("\\", "/")
    if raw.startswith("/") or re.match(r"^[A-Za-z]:", raw):
        return None
    norm = posixpath.normpath(raw)
    if norm in ("", ".") or norm.startswith("../") or "/../" in norm or norm == "..":
        return None
    parts = norm.split("/")
    if any(p in SKIP_DIRS for p in parts[:-1]):
        return None
    if norm.lower().endswith(".min.js"):
        return None
    return norm


def _detect_lang(path: str) -> str | None:
    _, ext = posixpath.splitext(path.lower())
    return EXT_TO_LANG.get(ext)


def _safe_id(path: str, idx: int) -> str:
    base = re.sub(r"[^A-Za-z0-9_]", "_", path)
    return f"M{idx}_{base[:24]}"


def _safe_label(text: str, max_len: int = 34) -> str:
    cleaned = text.replace('"', " ").replace("[", " ").replace("]", " ").replace("<", " ").replace(">", " ").replace("|", " ")
    return cleaned if len(cleaned) <= max_len else "…" + cleaned[-(max_len - 1):]


def _extract_python_imports(path: str, code: str, all_paths: set[str]) -> list[str]:
    targets: list[str] = []
    cur_dir = posixpath.dirname(path)
    try:
        tree = ast.parse(code)
    except SyntaxError:
        return []

    def try_resolve(parts: list[str], base_dir: str) -> str | None:
        rel = "/".join(parts)
        candidates = [
            posixpath.normpath(posixpath.join(base_dir, f"{rel}.py")) if base_dir else f"{rel}.py",
            posixpath.normpath(posixpath.join(base_dir, rel, "__init__.py")) if base_dir else f"{rel}/__init__.py",
            f"{rel}.py",
            f"{rel}/__init__.py",
        ]
        for c in candidates:
            if c in all_paths and c != path:
                return c
        # Basename fallback for flat imports (e.g. from schemas import ...)
        last = f"{parts[-1]}.py"
        for p in all_paths:
            if p != path and posixpath.basename(p) == last:
                return p
        return None

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                hit = try_resolve(alias.name.split("."), cur_dir)
                if hit:
                    targets.append(hit)
        elif isinstance(node, ast.ImportFrom):
            base = cur_dir
            for _ in range(max(0, node.level - 1)):
                base = posixpath.dirname(base)
            if node.module:
                hit = try_resolve(node.module.split("."), base)
                if hit:
                    targets.append(hit)
            for alias in node.names:
                sub_parts = (node.module.split(".") if node.module else []) + [alias.name]
                hit = try_resolve(sub_parts, base)
                if hit:
                    targets.append(hit)
    return list(dict.fromkeys(targets))


def _extract_clike_imports(path: str, language: str, code: str, all_paths: set[str]) -> list[str]:
    targets: list[str] = []
    cur_dir = posixpath.dirname(path)
    if language == "javascript":
        specs = re.findall(r"""(?:from|require\s*\()\s*["'](\.[^"']+)["']""", code)
        for sp in specs:
            joined = posixpath.normpath(posixpath.join(cur_dir, sp)) if cur_dir else posixpath.normpath(sp)
            for c in (joined, f"{joined}.js", f"{joined}.jsx", f"{joined}.mjs", f"{joined}/index.js"):
                if c in all_paths and c != path:
                    targets.append(c)
                    break
    elif language == "java":
        for m in re.findall(r"^\s*import\s+([A-Za-z0-9_.]+)\s*;", code, flags=re.MULTILINE):
            cls = m.split(".")[-1] + ".java"
            for p in all_paths:
                if p != path and posixpath.basename(p) == cls:
                    targets.append(p)
                    break
    elif language == "cpp":
        for inc in re.findall(r'^\s*#include\s*"([^"]+)"', code, flags=re.MULTILINE):
            joined = posixpath.normpath(posixpath.join(cur_dir, inc)) if cur_dir else posixpath.normpath(inc)
            if joined in all_paths and joined != path:
                targets.append(joined)
            else:
                bn = posixpath.basename(inc)
                for p in all_paths:
                    if p != path and posixpath.basename(p) == bn:
                        targets.append(p)
                        break
    return list(dict.fromkeys(targets))


def _find_cycles(adj: dict[str, list[str]]) -> list[list[str]]:
    """3-color DFS cycle detection (returns deduplicated cycle lists)."""
    color: dict[str, int] = {k: 0 for k in adj}  # 0=white, 1=gray, 2=black
    stack: list[str] = []
    cycles: list[list[str]] = []
    seen_keys: set[tuple[str, ...]] = set()

    def dfs(u: str) -> None:
        color[u] = 1
        stack.append(u)
        for v in adj.get(u, []):
            if v not in color:
                continue
            if color[v] == 1:
                idx = stack.index(v)
                cyc = stack[idx:] + [v]
                ring = cyc[:-1]
                # Canonical rotation for deduplication
                rotations = [tuple(ring[i:] + ring[:i]) for i in range(len(ring))]
                canon = min(rotations)
                if canon not in seen_keys:
                    seen_keys.add(canon)
                    cycles.append(cyc)
            elif color[v] == 0:
                dfs(v)
        stack.pop()
        color[u] = 2

    for node in sorted(adj):
        if color[node] == 0:
            dfs(node)
    return cycles[:15]


def _build_dependency_mermaid(
    paths: list[str],
    edges: list[dict[str, str]],
    cycles: list[list[str]],
) -> str:
    if not paths:
        return ""
    cycle_edges: set[tuple[str, str]] = set()
    for cyc in cycles:
        for i in range(len(cyc) - 1):
            cycle_edges.add((cyc[i], cyc[i + 1]))

    id_map = {p: _safe_id(p, idx) for idx, p in enumerate(paths[:25])}
    lines = [
        "flowchart LR",
        "    classDef ok fill:#0f172a,stroke:#475569,color:#e2e8f0",
        "    classDef cyc fill:#7f1d1d,stroke:#f87171,color:#fef2f2",
    ]
    cycle_nodes = {n for c in cycles for n in c}
    for p, nid in id_map.items():
        cls = "cyc" if p in cycle_nodes else "ok"
        lines.append(f'    {nid}["{_safe_label(p)}"]:::{cls}')

    for e in edges[:40]:
        u, v = e["from"], e["to"]
        if u not in id_map or v not in id_map:
            continue
        if (u, v) in cycle_edges:
            lines.append(f'    {id_map[u]} -.->|"cycle"| {id_map[v]}')
        else:
            lines.append(f"    {id_map[u]} --> {id_map[v]}")
    return "\n".join(lines)


def _trace_cross_file_taint(
    adj: dict[str, list[str]],
    profiles: dict[str, dict[str, Any]],
) -> list[dict[str, Any]]:
    """Trace untrusted values flowing across imported module boundaries."""
    cross_flows: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str, str, int]] = set()

    for caller_path, callees in adj.items():
        caller_prof = profiles.get(caller_path) or {}
        outgoing = caller_prof.get("outgoing_calls") or []
        for call in outgoing:
            callee_name = call["callee_name"]
            arg_idx = call["arg_index"]
            for target_path in callees:
                target_prof = profiles.get(target_path) or {}
                for sink in target_prof.get("exposed_sinks") or []:
                    if sink["func_name"] != callee_name:
                        continue
                    # Match positional arg index or accept matching param when arg list shape is clear
                    if sink["param_index"] != arg_idx:
                        continue
                    key = (caller_path, target_path, callee_name, sink["cwe"], sink["sink_line"])
                    if key in seen:
                        continue
                    seen.add(key)
                    cross_flows.append({
                        "id": sink["sink_id"],
                        "confidence": call["confidence"],
                        "severity": sink["severity"],
                        "owasp": sink["owasp"],
                        "cwe": sink["cwe"],
                        "source_file": caller_path,
                        "source_func": call["caller_func"],
                        "source": call["source"],
                        "source_line": call["source_line"],
                        "call_line": call["call_line"],
                        "sink_file": target_path,
                        "sink_func": sink["func_name"],
                        "sink_param": sink["param_name"],
                        "sink_label": sink["sink_label"],
                        "sink_line": sink["sink_line"],
                        "fix": sink["fix"],
                    })
                    if len(cross_flows) >= 15:
                        return cross_flows
    return cross_flows


def _build_cross_taint_mermaid(cross_flows: list[dict[str, Any]]) -> str:
    if not cross_flows:
        return ""
    lines = [
        "flowchart LR",
        "    classDef src fill:#1e3a8a,stroke:#60a5fa,color:#eff6ff",
        "    classDef snk fill:#7f1d1d,stroke:#f87171,color:#fef2f2",
    ]
    for i, fl in enumerate(cross_flows[:8]):
        sid = f"XSRC{i}"
        kid = f"XSNK{i}"
        src_lbl = _safe_label(f"{fl['source_file']}:{fl['source_line']} ({fl['source']})", 36)
        snk_lbl = _safe_label(f"{fl['sink_file']}:{fl['sink_line']} {fl['sink_func']} ({fl['cwe']})", 42)
        param_lbl = _safe_label(str(fl["sink_param"]), 18)
        lines.append(f'    {sid}["{src_lbl}"]:::src')
        lines.append(f'    {kid}["{snk_lbl}"]:::snk')
        lines.append(f'    {sid} -->|"arg to {param_lbl}"| {kid}')
    return "\n".join(lines)


def _analyze_file_map(
    source_kind: str,
    name: str,
    files: dict[str, str],
    skipped_count: int = 0,
    pre_truncated: bool = False,
    pre_reason: str | None = None,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    truncated = pre_truncated
    truncated_reason = pre_reason

    all_paths = set(files.keys())
    adj: dict[str, list[str]] = {}
    taint_profiles: dict[str, dict[str, Any]] = {}
    edges: list[dict[str, str]] = []
    file_results: list[dict[str, Any]] = []
    all_smells: list[dict[str, Any]] = []

    total_errors = 0
    total_warnings = 0
    total_smells = 0
    total_taint = 0
    sec_high = sec_med = sec_low = 0
    preview_bytes = 0

    for path in sorted(files.keys()):
        if time.perf_counter() - t0 > TIME_BUDGET_S:
            truncated = True
            truncated_reason = f"Stopped after {int(TIME_BUDGET_S)}s analysis budget."
            break
        code = files[path]
        lang = _detect_lang(path)
        if not lang:
            continue

        # Imports for dependency schematic
        imports = (
            _extract_python_imports(path, code, all_paths)
            if lang == "python"
            else _extract_clike_imports(path, lang, code, all_paths)
        )
        adj[path] = imports
        for tgt in imports:
            edges.append({"from": path, "to": tgt})

        # Static diagnostics + smells + taint + cross-file profile
        findings = run_analyzer(lang, code)
        errs = sum(1 for f in findings if f.severity == "error")
        warns = sum(1 for f in findings if f.severity == "warning")
        smell_res = analyze_smells(lang, code)
        taint_res = analyze_taint(lang, code)
        taint_profiles[path] = extract_file_taint_profile(lang, code)

        f_high = sum(1 for fl in taint_res["flows"] if fl["severity"] == "high")
        f_med = sum(1 for fl in taint_res["flows"] if fl["severity"] == "medium")
        f_low = sum(1 for fl in taint_res["flows"] if fl["severity"] == "low")
        f_grade = compute_composite_grade(
            maintainability_score=85.0,
            error_count=errs,
            warning_count=warns,
            security_high=f_high,
            security_medium=f_med,
            security_low=f_low,
            smells=smell_res["smells"],
        )

        total_errors += errs
        total_warnings += warns
        total_smells += smell_res["smell_count"]
        total_taint += taint_res["flow_count"]
        sec_high += f_high
        sec_med += f_med
        sec_low += f_low
        all_smells.extend(smell_res["smells"])

        content_preview = None
        if preview_bytes < MAX_TOTAL_PREVIEW:
            sliced = code[:MAX_CONTENT_PREVIEW]
            content_preview = sliced
            preview_bytes += len(sliced)

        file_results.append({
            "path": path,
            "language": lang,
            "lines": len(code.splitlines()),
            "error_count": errs,
            "warning_count": warns,
            "smell_count": smell_res["smell_count"],
            "taint_count": taint_res["flow_count"],
            "score": f_grade["score"],
            "grade": f_grade["grade"],
            "findings": [f.model_dump() for f in findings[:25]],
            "smells": smell_res["smells"][:6],
            "content": content_preview,
        })

    cycles = _find_cycles(adj)
    cross_file_taint = _trace_cross_file_taint(adj, taint_profiles)
    cross_high = sum(1 for fl in cross_file_taint if fl["severity"] == "high")
    # Include circular imports as smell penalty at repo level
    cycle_smells = [
        {"type": "circular_import", "severity": "high", "line": 1, "message": f"Circular import: {' -> '.join(c)}"}
        for c in cycles
    ]
    avg_score_penalty = (total_errors / max(1, len(file_results)))
    repo_grade = compute_composite_grade(
        maintainability_score=max(40.0, 90.0 - avg_score_penalty * 5.0),
        error_count=total_errors,
        warning_count=total_warnings,
        security_high=sec_high + cross_high,
        security_medium=sec_med,
        security_low=sec_low,
        smells=[*all_smells[:6], *cycle_smells],
    )

    file_results.sort(key=lambda x: (-x["error_count"], -x["taint_count"], -x["smell_count"], x["path"]))
    dep_mermaid = _build_dependency_mermaid(sorted(adj.keys()), edges, cycles)
    cross_taint_mermaid = _build_cross_taint_mermaid(cross_file_taint)

    return {
        "source": source_kind,
        "name": name,
        "file_count": len(file_results),
        "skipped_count": skipped_count,
        "truncated": truncated,
        "truncated_reason": truncated_reason,
        "total_errors": total_errors,
        "total_warnings": total_warnings,
        "total_smells": total_smells,
        "total_taint_flows": total_taint,
        "cross_file_taint": cross_file_taint,
        "cross_file_taint_mermaid": cross_taint_mermaid,
        "ast_engines": supported_ast_languages(),
        "circular_imports": cycles,
        "dependency_edges": edges[:80],
        "dependency_mermaid": dep_mermaid,
        "composite_grade": repo_grade,
        "files": file_results,
    }


def _extract_zip_bytes(zip_bytes: bytes, strip_top_folder: bool = False) -> tuple[dict[str, str], int, bool, str | None]:
    files: dict[str, str] = {}
    skipped = 0
    total_uncompressed = 0
    truncated = False
    reason = None

    try:
        zf = zipfile.ZipFile(io.BytesIO(zip_bytes), "r")
    except zipfile.BadZipFile as exc:
        raise ValueError(f"Invalid .zip archive: {exc}") from exc

    with zf:
        for info in zf.infolist():
            if info.is_dir():
                continue
            # Reject symlinks
            if (info.external_attr >> 16) & 0o170000 == 0o120000:
                skipped += 1
                continue
            raw_name = info.filename
            if strip_top_folder and "/" in raw_name:
                raw_name = raw_name.split("/", 1)[1]
            safe_path = _safe_rel_path(raw_name)
            if not safe_path or not _detect_lang(safe_path):
                skipped += 1
                continue
            if len(files) >= MAX_FILES:
                truncated = True
                reason = f"Capped at {MAX_FILES} supported source files."
                break
            if info.file_size > MAX_SINGLE_FILE_BYTES:
                skipped += 1
                continue

            with zf.open(info, "r") as fh:
                data = fh.read(MAX_SINGLE_FILE_BYTES + 1)
            if len(data) > MAX_SINGLE_FILE_BYTES:
                skipped += 1
                continue
            total_uncompressed += len(data)
            if total_uncompressed > MAX_UNCOMPRESSED_BYTES:
                truncated = True
                reason = "Reached 5 MB uncompressed archive safety limit."
                break
            if b"\x00" in data:
                skipped += 1
                continue
            files[safe_path] = data.decode("utf-8", errors="replace")

    return files, skipped, truncated, reason


def analyze_zip_archive(filename: str, zip_bytes: bytes) -> dict[str, Any]:
    if len(zip_bytes) > MAX_ZIP_DOWNLOAD_BYTES:
        raise ValueError("ZIP file exceeds 10 MB upload limit.")
    files, skipped, truncated, reason = _extract_zip_bytes(zip_bytes, strip_top_folder=False)
    if not files:
        raise ValueError("No supported source files (.py, .js, .java, .cpp) found in archive.")
    return _analyze_file_map("zip", filename or "upload.zip", files, skipped, truncated, reason)


def _github_get(url: str, *, accept: str = "application/vnd.github+json", max_bytes: int = MAX_ZIP_DOWNLOAD_BYTES) -> bytes:
    _validate_github_url(url)
    headers = {"User-Agent": "ReviewerX-Phase2", "Accept": accept}
    token = os.getenv("GITHUB_TOKEN", "").strip()
    if token and urllib.parse.urlparse(url).hostname == "api.github.com":
        headers["Authorization"] = f"Bearer {token}"

    class _SafeRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, hdrs, newurl):
            _validate_github_url(newurl)
            return super().redirect_request(req, fp, code, msg, hdrs, newurl)

    opener = urllib.request.build_opener(_SafeRedirect)
    req = urllib.request.Request(url, headers=headers)
    with opener.open(req, timeout=15) as resp:
        data = resp.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise ValueError("GitHub response exceeded safety size limit.")
    return data


def analyze_github_url(url: str) -> dict[str, Any]:
    clean_url = url.strip()
    if pr_m := GITHUB_PR_RE.match(clean_url):
        owner, repo, pr_num = pr_m.group(1), pr_m.group(2), pr_m.group(3)
        if ".." in owner or ".." in repo:
            raise ValueError("Invalid GitHub repository path segment.")
        api_url = f"https://api.github.com/repos/{owner}/{repo}/pulls/{pr_num}/files?per_page=50"
        pr_files = json.loads(_github_get(api_url).decode("utf-8"))
        files: dict[str, str] = {}
        skipped = 0
        total_bytes = 0
        for item in pr_files:
            if item.get("status") == "removed":
                skipped += 1
                continue
            safe_path = _safe_rel_path(item.get("filename", ""))
            raw_url = item.get("raw_url", "")
            if not safe_path or not _detect_lang(safe_path) or not raw_url:
                skipped += 1
                continue
            if len(files) >= MAX_FILES:
                break
            try:
                content = _github_get(raw_url, accept="text/plain", max_bytes=MAX_SINGLE_FILE_BYTES)
            except Exception:
                skipped += 1
                continue
            total_bytes += len(content)
            if total_bytes > MAX_UNCOMPRESSED_BYTES or b"\x00" in content:
                skipped += 1
                continue
            files[safe_path] = content.decode("utf-8", errors="replace")
        if not files:
            raise ValueError("No supported source files found in this pull request.")
        return _analyze_file_map("github_pr", f"{owner}/{repo}#{pr_num}", files, skipped)

    if repo_m := GITHUB_REPO_RE.match(clean_url):
        owner, repo, branch = repo_m.group(1), repo_m.group(2), repo_m.group(3)
        if ".." in owner or ".." in repo or (branch and ".." in branch.split("/")):
            raise ValueError("Invalid GitHub repository path segment.")
        if not branch:
            meta = json.loads(_github_get(f"https://api.github.com/repos/{owner}/{repo}").decode("utf-8"))
            branch = meta.get("default_branch", "main")
        zip_url = f"https://codeload.github.com/{owner}/{repo}/zip/{urllib.parse.quote(branch, safe='/')}"
        zip_bytes = _github_get(zip_url, accept="application/zip", max_bytes=MAX_ZIP_DOWNLOAD_BYTES)
        files, skipped, truncated, reason = _extract_zip_bytes(zip_bytes, strip_top_folder=True)
        if not files:
            raise ValueError("No supported source files (.py, .js, .java, .cpp) found in repository.")
        return _analyze_file_map("github_repo", f"{owner}/{repo}@{branch}", files, skipped, truncated, reason)

    raise ValueError(
        "Enter a public GitHub repository URL (https://github.com/owner/repo) "
        "or pull request URL (https://github.com/owner/repo/pull/123)."
    )
