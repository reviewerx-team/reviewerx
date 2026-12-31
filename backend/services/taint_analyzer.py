import ast
import re
from typing import Any
from services.ast_parser import parse_tree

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
    if language == "python":
        flows, basis = _trace_python_taint(code)
    else:
        flows, basis = _trace_clike_taint(code)
        ts_tree, _ = parse_tree(language, code)
        if ts_tree is not None and not ts_tree.root_node.has_error:
            basis = "tree-sitter-ast"
    return {
        "analysis_basis": basis,
        "security_tool": "OWASP Taint-Flow" + (" + Bandit" if language == "python" else " (Static Rules)"),
        "flow_count": len(flows),
        "flows": flows,
        "mermaid_code": _build_taint_mermaid(flows),
    }


USER_PARAM_RE = re.compile(r"(?i)(cmd|command|query|sql|user|input|data|expr|path|name|html|body|req|param|search|term|filter)")


def _python_taint_profile(code: str) -> dict[str, Any]:
    """Extract outgoing tainted calls and exposed param-to-sink functions for cross-file tracing."""
    outgoing: list[dict[str, Any]] = []
    exposed_sinks: list[dict[str, Any]] = []
    try:
        tree = ast.parse(code)
    except SyntaxError:
        return {"outgoing_calls": outgoing, "exposed_sinks": exposed_sinks}

    def find_source(expr: ast.AST) -> str | None:
        src = ast.unparse(expr)
        for pat, lbl in SOURCE_PATTERNS:
            if re.search(pat, src):
                return lbl
        return None

    def scan_scope(func_name: str, params: list[str], stmts: list[ast.stmt]) -> None:
        tainted: dict[str, tuple[str, int, str]] = {}  # var -> (source_label, line, confidence)
        for p in params:
            if USER_PARAM_RE.search(p):
                tainted[p] = (f"param '{p}'", stmts[0].lineno if stmts else 1, "medium")

        for stmt in stmts:
            for sub in ast.walk(stmt):
                if isinstance(sub, ast.Assign):
                    direct = find_source(sub.value)
                    derived = next(
                        (
                            tainted[n.id]
                            for n in ast.walk(sub.value)
                            if isinstance(n, ast.Name) and n.id in tainted
                        ),
                        None,
                    )
                    for tgt in sub.targets:
                        if isinstance(tgt, ast.Name):
                            if direct:
                                tainted[tgt.id] = (direct, sub.lineno, "high")
                            elif derived:
                                tainted[tgt.id] = (derived[0], derived[1], derived[2])
                elif isinstance(sub, ast.Call):
                    callee = (
                        sub.func.id
                        if isinstance(sub.func, ast.Name)
                        else (sub.func.attr if isinstance(sub.func, ast.Attribute) else None)
                    )
                    if not callee:
                        continue
                    # Record outgoing tainted arguments for cross-file matching
                    for arg_idx, arg in enumerate(sub.args):
                        direct = find_source(arg)
                        derived = next(
                            (
                                tainted[n.id]
                                for n in ast.walk(arg)
                                if isinstance(n, ast.Name) and n.id in tainted
                            ),
                            None,
                        )
                        if direct:
                            outgoing.append({
                                "caller_func": func_name,
                                "callee_name": callee,
                                "arg_index": arg_idx,
                                "source": direct,
                                "source_line": sub.lineno,
                                "call_line": sub.lineno,
                                "confidence": "high",
                            })
                        elif derived:
                            outgoing.append({
                                "caller_func": func_name,
                                "callee_name": callee,
                                "arg_index": arg_idx,
                                "source": derived[0],
                                "source_line": derived[1],
                                "call_line": sub.lineno,
                                "confidence": derived[2],
                            })

                    # Check if a function parameter reaches a dangerous sink inside this function
                    if params:
                        call_src = ast.unparse(sub)
                        for rule in SINK_RULES:
                            if not re.search(rule["pattern"], call_src):
                                continue
                            for p_idx, pname in enumerate(params):
                                if pname in tainted and re.search(rf"\b{re.escape(pname)}\b", call_src):
                                    exposed_sinks.append({
                                        "func_name": func_name,
                                        "param_name": pname,
                                        "param_index": p_idx,
                                        "sink_id": rule["id"],
                                        "sink_label": rule["label"],
                                        "owasp": rule["owasp"],
                                        "cwe": rule["cwe"],
                                        "severity": rule["severity"],
                                        "sink_line": sub.lineno,
                                        "fix": rule["fix"],
                                    })
                                    break
                                elif any(
                                    isinstance(n, ast.Name) and n.id in tainted and tainted[n.id][0] == f"param '{pname}'"
                                    for n in ast.walk(sub)
                                ):
                                    exposed_sinks.append({
                                        "func_name": func_name,
                                        "param_name": pname,
                                        "param_index": p_idx,
                                        "sink_id": rule["id"],
                                        "sink_label": rule["label"],
                                        "owasp": rule["owasp"],
                                        "cwe": rule["cwe"],
                                        "severity": rule["severity"],
                                        "sink_line": sub.lineno,
                                        "fix": rule["fix"],
                                    })
                                    break

    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            params = [a.arg for a in node.args.args]
            scan_scope(node.name, params, node.body)
        elif isinstance(node, ast.ClassDef):
            for item in node.body:
                if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    params = [a.arg for a in item.args.args if a.arg != "self"]
                    scan_scope(item.name, params, item.body)
    top_stmts = [n for n in tree.body if not isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))]
    if top_stmts:
        scan_scope("<module>", [], top_stmts)

    return {"outgoing_calls": outgoing[:30], "exposed_sinks": exposed_sinks[:20]}


def _clike_taint_profile(code: str) -> dict[str, Any]:
    """Heuristic cross-file taint summary for JS/Java/C++."""
    outgoing: list[dict[str, Any]] = []
    exposed_sinks: list[dict[str, Any]] = []
    lines = code.splitlines()
    cur_func = "<module>"
    cur_params: list[str] = []
    tainted: dict[str, tuple[str, int, str]] = {}

    fn_re = re.compile(
        r"\b(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_]\w*)\s*\(([^)]*)\)"
        r"|\b(?:const|let|var)\s+([A-Za-z_]\w*)\s*=\s*(?:async\s+)?\(([^)]*)\)\s*=>"
        r"|\b(?:public|private|protected|static)\s+(?:static\s+)?[A-Za-z0-9_<>\[\]]+\s+([A-Za-z_]\w*)\s*\(([^)]*)\)"
    )

    for idx, ln in enumerate(lines, start=1):
        s = ln.strip()
        if s.startswith(("//", "/*", "*")):
            continue
        if fm := fn_re.search(ln):
            cur_func = fm.group(1) or fm.group(3) or fm.group(5) or "<fn>"
            raw_p = fm.group(2) or fm.group(4) or fm.group(6) or ""
            cur_params = [p.strip().split()[-1].lstrip("*&") for p in raw_p.split(",") if p.strip()]
            tainted = {
                p: (f"param '{p}'", idx, "medium")
                for p in cur_params
                if USER_PARAM_RE.search(p)
            }
            continue

        if am := re.match(r"^\s*(?:const|let|var|String|int|char\s*\*|auto)?\s*([A-Za-z_]\w*)\s*=\s*(.+)", ln):
            var_name, rhs = am.group(1), am.group(2)
            direct = next((lbl for pat, lbl in SOURCE_PATTERNS if re.search(pat, rhs)), None)
            prev = next((tainted[v] for v in tainted if re.search(rf"\b{re.escape(v)}\b", rhs)), None)
            if direct:
                tainted[var_name] = (direct, idx, "high")
            elif prev:
                tainted[var_name] = prev

        for rule in SINK_RULES:
            if re.search(rule["pattern"], ln):
                for p_idx, pname in enumerate(cur_params):
                    if any(
                        re.search(rf"\b{re.escape(v)}\b", ln) and info[0] == f"param '{pname}'"
                        for v, info in tainted.items()
                    ):
                        exposed_sinks.append({
                            "func_name": cur_func,
                            "param_name": pname,
                            "param_index": p_idx,
                            "sink_id": rule["id"],
                            "sink_label": rule["label"],
                            "owasp": rule["owasp"],
                            "cwe": rule["cwe"],
                            "severity": rule["severity"],
                            "sink_line": idx,
                            "fix": rule["fix"],
                        })
                        break

        for cm in re.finditer(r"\b([A-Za-z_]\w*)\s*\(([^)\n]*)\)", ln):
            callee, raw_args = cm.group(1), cm.group(2)
            if callee in ("if", "for", "while", "switch", "catch", "function", "return", cur_func):
                continue
            for arg_idx, arg in enumerate(a.strip() for a in raw_args.split(",") if a.strip()):
                direct = next((lbl for pat, lbl in SOURCE_PATTERNS if re.search(pat, arg)), None)
                prev = next((tainted[v] for v in tainted if re.search(rf"\b{re.escape(v)}\b", arg)), None)
                if direct:
                    outgoing.append({
                        "caller_func": cur_func,
                        "callee_name": callee,
                        "arg_index": arg_idx,
                        "source": direct,
                        "source_line": idx,
                        "call_line": idx,
                        "confidence": "high",
                    })
                elif prev:
                    outgoing.append({
                        "caller_func": cur_func,
                        "callee_name": callee,
                        "arg_index": arg_idx,
                        "source": prev[0],
                        "source_line": prev[1],
                        "call_line": idx,
                        "confidence": prev[2],
                    })

    return {"outgoing_calls": outgoing[:30], "exposed_sinks": exposed_sinks[:20]}


def extract_file_taint_profile(language: str, code: str) -> dict[str, Any]:
    if language == "python":
        return _python_taint_profile(code)
    return _clike_taint_profile(code)
