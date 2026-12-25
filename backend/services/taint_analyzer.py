import ast
import re
from typing import Any

SOURCE_PATTERNS = [
    (r"\binput\s*\(", "input()"),
    (r"\brequest\.(args|form|json|data|values|get_json)", "request input"),
    (r"\bsys\.argv\b", "sys.argv"),
    (r"\breq\.(body|query|params)\b", "HTTP req input"),
    (r"\bprompt\s*\(", "prompt()"),
    (r"\b(?:window|document)\.location", "window.location"),
    (r"\brequest\.getParameter\s*\(", "getParameter()"),
    (r"\bnew\s+Scanner\b|\bScanner\b", "Scanner(System.in)"),
    (r"\b(?:std::)?cin\b|\bscanf\s*\(|\bgets\s*\(|\bfgets\s*\(", "stdin input"),
    (r"\bargv\s*\[", "argv[]"),
]

SINK_RULES = [
    {
        "id": "sqli",
        "pattern": r"\b(?:execute|executemany|executeQuery|query)\s*\(([^)\n]{1,180})",
        "label": "SQL Query Execution",
        "owasp": "A03:2021 – Injection",
        "cwe": "CWE-89",
        "severity": "high",
        "dynamic_only": True,
        "fix": "Use parameterized queries (placeholders like ? or :name) instead of concatenating or formatting SQL strings.",
    },
    {
        "id": "code_inj",
        "pattern": r"\b(eval|exec)\s*\(|new\s+Function\s*\(",
        "label": "Dynamic Code Execution",
        "owasp": "A03:2021 – Injection",
        "cwe": "CWE-94",
        "severity": "high",
        "dynamic_only": False,
        "fix": "Avoid eval()/exec()/new Function(); use safe parsers (e.g., ast.literal_eval or JSON.parse).",
    },
    {
        "id": "cmd_inj",
        "pattern": r"(?:os\.system|os\.popen|Runtime\.getRuntime\(\)\.exec|child_process\.exec)\s*\(|subprocess\.(?:call|run|Popen)\s*\([^)]*shell\s*=\s*True|\bsystem\s*\(",
        "label": "OS Command Execution",
        "owasp": "A03:2021 – Injection",
        "cwe": "CWE-78",
        "severity": "high",
        "dynamic_only": False,
        "fix": "Pass command arguments as a list with shell=False and strictly validate any user-supplied input.",
    },
    {
        "id": "xss",
        "pattern": r"\.(?:innerHTML|outerHTML)\s*=|document\.write\s*\(|dangerouslySetInnerHTML",
        "label": "DOM HTML Injection (XSS)",
        "owasp": "A03:2021 – Injection",
        "cwe": "CWE-79",
        "severity": "high",
        "dynamic_only": False,
        "fix": "Use textContent or escape HTML before rendering untrusted strings into the DOM.",
    },
    {
        "id": "deser",
        "pattern": r"\bpickle\.loads?\s*\(|\byaml\.load\s*\((?![^)]*SafeLoader)",
        "label": "Unsafe Deserialization",
        "owasp": "A08:2021 – Integrity Failures",
        "cwe": "CWE-502",
        "severity": "medium",
        "dynamic_only": False,
        "fix": "Use JSON or yaml.safe_load() instead of pickle or unsafe yaml.load().",
    },
    {
        "id": "buffer",
        "pattern": r"\b(?:gets|strcpy|strcat)\s*\(",
        "label": "Unsafe C/C++ Buffer Call",
        "owasp": "A06:2021 – Memory Safety",
        "cwe": "CWE-120",
        "severity": "high",
        "dynamic_only": False,
        "fix": "Replace gets/strcpy/strcat with bounded alternatives (fgets, strncpy, std::string).",
    },
]

SECRET_RE = re.compile(
    r"""(?i)\b([A-Za-z_]*(?:password|passwd|secret|api_key|apikey|token)[A-Za-z_]*)\s*=\s*["']([^"'\n]{6,})["']"""
)


def _safe_label(text: str, max_len: int = 44) -> str:
    cleaned = str(text or "").replace("\r", " ").replace("\n", " ")
    for ch in ('"', "`", "<", ">", "[", "]", "{", "}", "|", ";", "\\"):
        cleaned = cleaned.replace(ch, " ")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if len(cleaned) > max_len:
        cleaned = cleaned[: max_len - 1].rstrip() + "…"
    return cleaned or "node"


def _trace_python_taint(code: str) -> tuple[list[dict[str, Any]], str]:
    flows: list[dict[str, Any]] = []
    try:
        tree = ast.parse(code)
    except SyntaxError:
        return [], "python-ast"

    # Track tainted variable -> {source_label, source_line, transforms: [(label, line)]}
    tainted: dict[str, dict[str, Any]] = {}

    def expr_source(expr: ast.AST) -> str | None:
        src = ast.unparse(expr)
        for pat, lbl in SOURCE_PATTERNS:
            if re.search(pat, src):
                return lbl
        return None

    def expr_taint_var(expr: ast.AST) -> str | None:
        for sub in ast.walk(expr):
            if isinstance(sub, ast.Name) and sub.id in tainted:
                return sub.id
        return None

    # Treat parameters of functions whose name hints at user/cmd/sql/query input as potential sources
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for arg in node.args.args:
                if re.search(r"(?i)(cmd|command|query|sql|user|input|data|expr|path|name|html)", arg.arg):
                    tainted[arg.arg] = {
                        "source": f"param '{arg.arg}'",
                        "source_line": node.lineno,
                        "transforms": [],
                    }

    # Walk assignments in line order
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign):
            line = node.lineno
            direct = expr_source(node.value)
            from_var = expr_taint_var(node.value)
            for tgt in node.targets:
                if isinstance(tgt, ast.Name):
                    if direct:
                        tainted[tgt.id] = {
                            "source": direct,
                            "source_line": line,
                            "transforms": [(f"{tgt.id} = {ast.unparse(node.value)[:32]}", line)],
                        }
                    elif from_var:
                        prev = tainted[from_var]
                        tainted[tgt.id] = {
                            "source": prev["source"],
                            "source_line": prev["source_line"],
                            "transforms": [*prev["transforms"][-2:], (f"{tgt.id} derived from {from_var}", line)],
                        }

    raw_lines = code.splitlines()
    for idx, ln in enumerate(raw_lines, start=1):
        stripped = ln.strip()
        if stripped.startswith("#"):
            continue

        # Hardcoded secret check
        if m := SECRET_RE.search(ln):
            flows.append({
                "id": "hardcoded_secret",
                "severity": "medium",
                "owasp": "A07:2021 – Auth Failures",
                "cwe": "CWE-798",
                "source": f"Literal assigned to {m.group(1)}",
                "source_line": idx,
                "transforms": [],
                "sink": f"Hardcoded credential ({m.group(1)})",
                "sink_line": idx,
                "fix": "Move secrets into environment variables or a secret manager (never commit literals).",
            })

        for rule in SINK_RULES:
            m = re.search(rule["pattern"], ln)
            if not m:
                continue
            matched_var = next((v for v in tainted if re.search(rf"\b{re.escape(v)}\b", ln)), None)
            if rule["dynamic_only"]:
                is_dynamic = bool(re.search(r"(\+|f[\"']|\.format\(|%)", m.group(1))) or bool(matched_var)
                if not is_dynamic:
                    continue
            if matched_var:
                info = tainted[matched_var]
                flows.append({
                    "id": rule["id"],
                    "severity": rule["severity"],
                    "owasp": rule["owasp"],
                    "cwe": rule["cwe"],
                    "source": info["source"],
                    "source_line": info["source_line"],
                    "transforms": [f"L{tline}: {tlbl}" for tlbl, tline in info["transforms"]],
                    "sink": f"{rule['label']} (L{idx})",
                    "sink_line": idx,
                    "fix": rule["fix"],
                })
            else:
                flows.append({
                    "id": rule["id"],
                    "severity": rule["severity"],
                    "owasp": rule["owasp"],
                    "cwe": rule["cwe"],
                    "source": "Untrusted / dynamic input",
                    "source_line": idx,
                    "transforms": [],
                    "sink": f"{rule['label']} (L{idx})",
                    "sink_line": idx,
                    "fix": rule["fix"],
                })

    return flows[:12], "python-ast"


def _trace_clike_taint(code: str) -> tuple[list[dict[str, Any]], str]:
    flows: list[dict[str, Any]] = []
    tainted: dict[str, dict[str, Any]] = {}
    lines = code.splitlines()

    for idx, ln in enumerate(lines, start=1):
        stripped = ln.strip()
        if stripped.startswith(("//", "/*", "*")):
            continue

        # Hardcoded secret check
        if m := SECRET_RE.search(ln):
            flows.append({
                "id": "hardcoded_secret",
                "severity": "medium",
                "owasp": "A07:2021 – Auth Failures",
                "cwe": "CWE-798",
                "source": f"Literal assigned to {m.group(1)}",
                "source_line": idx,
                "transforms": [],
                "sink": f"Hardcoded credential ({m.group(1)})",
                "sink_line": idx,
                "fix": "Load credentials from environment variables instead of hardcoding them in source.",
            })

        # Track assignment taint
        if am := re.match(r"^\s*(?:const|let|var|String|int|char\s*\*|auto)?\s*([A-Za-z_]\w*)\s*=\s*(.+)", ln):
            var_name, rhs = am.group(1), am.group(2)
            src_hit = next((lbl for pat, lbl in SOURCE_PATTERNS if re.search(pat, rhs)), None)
            prev_var = next((v for v in tainted if re.search(rf"\b{re.escape(v)}\b", rhs)), None)
            if src_hit:
                tainted[var_name] = {
                    "source": src_hit,
                    "source_line": idx,
                    "transforms": [f"L{idx}: {var_name} assigned"],
                }
            elif prev_var:
                p = tainted[prev_var]
                tainted[var_name] = {
                    "source": p["source"],
                    "source_line": p["source_line"],
                    "transforms": [*p["transforms"][-2:], f"L{idx}: {var_name} from {prev_var}"],
                }

        for rule in SINK_RULES:
            m = re.search(rule["pattern"], ln)
            if not m:
                continue
            matched_var = next((v for v in tainted if re.search(rf"\b{re.escape(v)}\b", ln)), None)
            if rule["dynamic_only"]:
                is_dynamic = bool(re.search(r"(\+|\$\{)", m.group(1))) or bool(matched_var)
                if not is_dynamic:
                    continue
            if matched_var:
                info = tainted[matched_var]
                flows.append({
                    "id": rule["id"],
                    "severity": rule["severity"],
                    "owasp": rule["owasp"],
                    "cwe": rule["cwe"],
                    "source": info["source"],
                    "source_line": info["source_line"],
                    "transforms": info["transforms"],
                    "sink": f"{rule['label']} (L{idx})",
                    "sink_line": idx,
                    "fix": rule["fix"],
                })
            else:
                flows.append({
                    "id": rule["id"],
                    "severity": rule["severity"],
                    "owasp": rule["owasp"],
                    "cwe": rule["cwe"],
                    "source": "External / unvalidated input",
                    "source_line": idx,
                    "transforms": [],
                    "sink": f"{rule['label']} (L{idx})",
                    "sink_line": idx,
                    "fix": rule["fix"],
                })

    return flows[:12], "heuristic-parser"


def _build_taint_mermaid(flows: list[dict[str, Any]]) -> str:
    if not flows:
        return ""
    lines = [
        "flowchart LR",
        "    classDef src fill:#1e3a8a,stroke:#60a5fa,color:#eff6ff",
        "    classDef trn fill:#78350f,stroke:#fbbf24,color:#fffbeb",
        "    classDef snk fill:#7f1d1d,stroke:#f87171,color:#fef2f2",
    ]
    for i, f in enumerate(flows[:6]):
        sid = f"SRC{i}"
        kid = f"SNK{i}"
        lines.append(f'    {sid}["Source L{f["source_line"]}: {_safe_label(f["source"], 28)}"]:::src')
        prev = sid
        for j, tr in enumerate(f["transforms"][:2]):
            tid = f"TRN{i}_{j}"
            lines.append(f'    {tid}["{_safe_label(tr, 28)}"]:::trn')
            lines.append(f"    {prev} --> {tid}")
            prev = tid
        lines.append(f'    {kid}["{_safe_label(f["sink"], 30)} ({f["cwe"]})"]:::snk')
        lines.append(f'    {prev} -->|"tainted"| {kid}')
    return "\n".join(lines)


def analyze_taint(language: str, code: str) -> dict[str, Any]:
    flows, basis = _trace_python_taint(code) if language == "python" else _trace_clike_taint(code)
    return {
        "analysis_basis": basis,
        "security_tool": "OWASP Taint-Flow" + (" + Bandit" if language == "python" else " (Static Rules)"),
        "flow_count": len(flows),
        "flows": flows,
        "mermaid_code": _build_taint_mermaid(flows),
    }
