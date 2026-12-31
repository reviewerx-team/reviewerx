import ast
import re
from typing import Any, Optional
from services.ast_parser import extract_clike_model_ast
from services.llm_provider import generate_text

DIAGRAM_META: list[dict[str, str]] = [
    {"id": "flowchart", "label": "Program Flowchart", "mode": "ast", "header": "flowchart"},
    {"id": "cfg", "label": "Control Flow Graph (CFG)", "mode": "ast", "header": "flowchart"},
    {"id": "loop_map", "label": "Loop Mapping Diagram", "mode": "ast", "header": "flowchart"},
    {"id": "call_graph", "label": "Function Calling Map", "mode": "ast", "header": "flowchart"},
    {"id": "uml_class", "label": "UML Class Diagram", "mode": "ast", "header": "classDiagram"},
    {"id": "sequence", "label": "Sequence Diagram", "mode": "hybrid", "header": "sequenceDiagram"},
    {"id": "dfd", "label": "Data Flow Diagram (DFD)", "mode": "hybrid", "header": "flowchart"},
    {"id": "activity", "label": "Activity Diagram", "mode": "hybrid", "header": "stateDiagram-v2"},
    {"id": "er", "label": "Entity Relationship (ER) Diagram", "mode": "hybrid", "header": "erDiagram"},
    {"id": "architecture", "label": "Architecture Diagram", "mode": "hybrid", "header": "flowchart"},
]

META_BY_ID = {d["id"]: d for d in DIAGRAM_META}

ORM_BASES = {"Base", "Model", "DeclarativeBase", "SQLModel", "Document", "Entity", "Schema"}
IO_SOURCE_NAMES = {"input", "raw_input", "read", "readline", "readlines", "urlopen", "get", "Scanner", "cin", "scanf", "prompt"}
IO_SINK_NAMES = {"print", "write", "writelines", "execute", "executemany", "system", "popen", "eval", "exec", "log", "println", "printf", "cout"}


def _safe_label(text: str, max_len: int = 48) -> str:
    """Sanitize arbitrary source text for Mermaid node/edge labels."""
    cleaned = str(text or "").replace("\r", " ").replace("\n", " ")
    for ch in ('"', "`", "<", ">", "[", "]", "{", "}", "|", ";", "\\"):
        cleaned = cleaned.replace(ch, " ")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if len(cleaned) > max_len:
        cleaned = cleaned[: max_len - 1].rstrip() + "…"
    return cleaned or "step"


def _safe_id(raw: str, prefix: str = "N") -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_]", "_", str(raw or ""))
    if not cleaned or cleaned[0].isdigit():
        cleaned = f"{prefix}_{cleaned}"
    return cleaned[:40]


def _safe_er_token(raw: str, fallback: str = "value") -> str:
    cleaned = re.sub(r"[^A-Za-z0-9_]", "_", str(raw or "")).strip("_")
    return cleaned[:30] or fallback


def _empty_model(language: str, basis: str) -> dict[str, Any]:
    return {
        "language": language,
        "analysis_basis": basis,
        "parse_ok": True,
        "parse_error": None,
        "line_count": 0,
        "imports": [],
        "functions": [],      # {name, args, line, calls, returns, has_try}
        "classes": [],        # {name, bases, fields, methods, line, is_orm}
        "loops": [],          # {kind, line, init, condition, update, depth, body_hint}
        "branches": [],       # {line, cond}
        "io_sources": [],
        "io_sinks": [],
        "data_stores": [],
        "er_entities": [],    # {name, fields: [(type, name)]}
        "top_calls": [],
        "steps": [],          # {kind: start|action|branch|loop|return|try|raise, label, line}
    }


def _short_src(node: ast.AST, max_len: int = 44) -> str:
    try:
        return _safe_label(ast.unparse(node), max_len=max_len)
    except Exception:
        return _safe_label(type(node).__name__, max_len=max_len)


def _extract_sql_entities(code: str) -> list[dict[str, Any]]:
    entities: list[dict[str, Any]] = []
    for match in re.finditer(
        r"\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`\"']?([A-Za-z_]\w*)[`\"']?\s*\(([^;)]{1,800})\)",
        code,
        flags=re.IGNORECASE | re.DOTALL,
    ):
        name = _safe_er_token(match.group(1), "TABLE").upper()
        fields: list[tuple[str, str]] = []
        for raw_col in match.group(2).split(","):
            parts = raw_col.strip().split()
            if len(parts) >= 2 and parts[0].upper() not in ("PRIMARY", "FOREIGN", "UNIQUE", "CONSTRAINT", "CHECK", "KEY"):
                col_name = _safe_er_token(parts[0], "col")
                col_type = _safe_er_token(parts[1], "text").lower()
                fields.append((col_type, col_name))
        if fields:
            entities.append({"name": name, "fields": fields[:10]})
    return entities


def _extract_python_model(code: str) -> dict[str, Any]:
    model = _empty_model("python", "python-ast")
    model["line_count"] = len(code.splitlines())
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        model["parse_ok"] = False
        model["parse_error"] = f"Line {exc.lineno or '?'}: {exc.msg or 'Syntax error'}"
        return model

    def collect_calls(node: ast.AST) -> list[str]:
        found: list[str] = []
        for sub in ast.walk(node):
            if isinstance(sub, ast.Call):
                if isinstance(sub.func, ast.Name):
                    found.append(sub.func.id)
                elif isinstance(sub.func, ast.Attribute):
                    found.append(sub.func.attr)
        return list(dict.fromkeys(found))

    def walk_steps(stmts: list[ast.stmt], depth: int = 0) -> None:
        if len(model["steps"]) >= 28 or depth > 3:
            return
        for stmt in stmts:
            if len(model["steps"]) >= 28:
                break
            line = getattr(stmt, "lineno", None)
            if isinstance(stmt, (ast.Import, ast.ImportFrom)):
                continue
            elif isinstance(stmt, ast.FunctionDef) or isinstance(stmt, ast.AsyncFunctionDef):
                model["steps"].append({"kind": "action", "label": _safe_label(f"def {stmt.name}"), "line": line})
                walk_steps(stmt.body[:6], depth + 1)
            elif isinstance(stmt, ast.ClassDef):
                model["steps"].append({"kind": "action", "label": _safe_label(f"class {stmt.name}"), "line": line})
                walk_steps(stmt.body[:4], depth + 1)
            elif isinstance(stmt, ast.If):
                model["steps"].append({"kind": "branch", "label": _safe_label(f"if {_short_src(stmt.test, 32)}"), "line": line})
                walk_steps(stmt.body[:4], depth + 1)
                if stmt.orelse:
                    walk_steps(stmt.orelse[:3], depth + 1)
            elif isinstance(stmt, ast.For) or isinstance(stmt, ast.AsyncFor):
                model["steps"].append({"kind": "loop", "label": _safe_label(f"for {_short_src(stmt.target, 14)} in {_short_src(stmt.iter, 20)}"), "line": line})
                walk_steps(stmt.body[:4], depth + 1)
            elif isinstance(stmt, ast.While):
                model["steps"].append({"kind": "loop", "label": _safe_label(f"while {_short_src(stmt.test, 30)}"), "line": line})
                walk_steps(stmt.body[:4], depth + 1)
            elif isinstance(stmt, ast.Return):
                val = _short_src(stmt.value, 28) if stmt.value else "None"
                model["steps"].append({"kind": "return", "label": _safe_label(f"return {val}"), "line": line})
            elif isinstance(stmt, ast.Try):
                model["steps"].append({"kind": "try", "label": "try block", "line": line})
                walk_steps(stmt.body[:3], depth + 1)
                for h in stmt.handlers[:2]:
                    model["steps"].append({"kind": "branch", "label": _safe_label(f"except {_short_src(h.type, 20) if h.type else 'Exception'}"), "line": getattr(h, "lineno", line)})
            elif isinstance(stmt, ast.Raise):
                model["steps"].append({"kind": "raise", "label": _safe_label(f"raise {_short_src(stmt.exc, 24) if stmt.exc else ''}"), "line": line})
            elif isinstance(stmt, (ast.Assign, ast.AugAssign, ast.AnnAssign)):
                model["steps"].append({"kind": "action", "label": _short_src(stmt, 40), "line": line})
            elif isinstance(stmt, ast.Expr):
                model["steps"].append({"kind": "action", "label": _short_src(stmt.value, 40), "line": line})

    walk_steps(tree.body)

    # Imports
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                model["imports"].append(alias.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom) and node.module:
            model["imports"].append(node.module.split(".")[0])
    model["imports"] = list(dict.fromkeys(model["imports"]))[:12]

    # Functions
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            calls = collect_calls(node)
            returns = sum(1 for sub in ast.walk(node) if isinstance(sub, ast.Return))
            has_try = any(isinstance(sub, ast.Try) for sub in ast.walk(node))
            model["functions"].append({
                "name": node.name,
                "args": [a.arg for a in node.args.args],
                "line": node.lineno,
                "calls": calls,
                "returns": returns,
                "has_try": has_try,
            })

    # Classes & ORM models
    for node in ast.walk(tree):
        if isinstance(node, ast.ClassDef):
            bases = [_short_src(b, 24) for b in node.bases]
            methods: list[str] = []
            fields: list[str] = []
            er_fields: list[tuple[str, str]] = []
            for item in node.body:
                if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    methods.append(f"{item.name}()")
                    if item.name == "__init__":
                        for sub in ast.walk(item):
                            if isinstance(sub, ast.Assign):
                                for tgt in sub.targets:
                                    if isinstance(tgt, ast.Attribute) and isinstance(tgt.value, ast.Name) and tgt.value.id == "self":
                                        fields.append(tgt.attr)
                elif isinstance(item, ast.AnnAssign) and isinstance(item.target, ast.Name):
                    fname = item.target.id
                    ftype = _safe_er_token(_short_src(item.annotation, 18), "any")
                    fields.append(fname)
                    er_fields.append((ftype, _safe_er_token(fname)))
                elif isinstance(item, ast.Assign):
                    for tgt in item.targets:
                        if isinstance(tgt, ast.Name):
                            fields.append(tgt.id)
                            er_fields.append(("field", _safe_er_token(tgt.id)))
            is_orm = any(any(tok in b for tok in ORM_BASES) for b in bases) or any(
                "Column" in _short_src(sub, 40) or "Field" in _short_src(sub, 40)
                for item in node.body
                for sub in ([item.value] if isinstance(item, ast.Assign) else [])
            )
            model["classes"].append({
                "name": node.name,
                "bases": bases,
                "fields": list(dict.fromkeys(fields))[:10],
                "methods": methods[:10],
                "line": node.lineno,
                "is_orm": is_orm,
            })
            if is_orm and er_fields:
                model["er_entities"].append({
                    "name": _safe_er_token(node.name, "ENTITY").upper(),
                    "fields": er_fields[:10],
                })

    # Loops with nesting depth
    def walk_loops(node: ast.AST, depth: int = 0) -> None:
        for child in ast.iter_child_nodes(node):
            if isinstance(child, (ast.For, ast.AsyncFor)):
                next_depth = depth + 1
                body_hint = _short_src(child.body[0], 34) if child.body else "body"
                model["loops"].append({
                    "kind": "for",
                    "line": child.lineno,
                    "init": f"{_short_src(child.target, 16)} from {_short_src(child.iter, 20)}",
                    "condition": f"next item in {_short_src(child.iter, 24)}",
                    "update": f"advance {_short_src(child.target, 16)}",
                    "depth": next_depth,
                    "body_hint": body_hint,
                })
                walk_loops(child, next_depth)
            elif isinstance(child, ast.While):
                next_depth = depth + 1
                update_hint = "state update in body"
                for stmt in child.body:
                    if isinstance(stmt, ast.AugAssign):
                        update_hint = _short_src(stmt, 30)
                        break
                body_hint = _short_src(child.body[0], 34) if child.body else "body"
                model["loops"].append({
                    "kind": "while",
                    "line": child.lineno,
                    "init": "before loop entry",
                    "condition": _short_src(child.test, 34),
                    "update": update_hint,
                    "depth": next_depth,
                    "body_hint": body_hint,
                })
                walk_loops(child, next_depth)
            else:
                walk_loops(child, depth)

    walk_loops(tree, 0)
    model["loops"] = model["loops"][:8]

    # Branches
    for node in ast.walk(tree):
        if isinstance(node, ast.If):
            model["branches"].append({"line": node.lineno, "cond": _short_src(node.test, 34)})
    model["branches"] = model["branches"][:10]

    # Top-level calls & IO / data stores
    for stmt in tree.body:
        if not isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            model["top_calls"].extend(collect_calls(stmt))
    model["top_calls"] = list(dict.fromkeys(model["top_calls"]))[:12]

    all_calls = collect_calls(tree)
    model["io_sources"] = [c for c in all_calls if c in IO_SOURCE_NAMES]
    model["io_sinks"] = [c for c in all_calls if c in IO_SINK_NAMES]
    if any(isinstance(n, ast.Assign) for n in ast.walk(tree)):
        for n in ast.walk(tree):
            if isinstance(n, ast.Assign):
                for t in n.targets:
                    if isinstance(t, ast.Name):
                        model["data_stores"].append(t.id)
    model["data_stores"] = list(dict.fromkeys(model["data_stores"]))[:8]

    model["er_entities"].extend(_extract_sql_entities(code))
    return model


def _strip_clike_comments_and_strings(code: str) -> str:
    return re.sub(
        r'/\*.*?\*/|//[^\n]*|"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'',
        " ",
        code,
        flags=re.DOTALL,
    )


def _extract_clike_model(language: str, code: str) -> dict[str, Any]:
    model = _empty_model(language, "heuristic-parser")
    model["line_count"] = len(code.splitlines())
    clean = _strip_clike_comments_and_strings(code)
    raw_lines = code.splitlines()
    clean_lines = clean.splitlines()

    # Imports / includes
    for ln in raw_lines:
        if m := re.search(r'^\s*#include\s*[<"]([^>"]+)[>"]', ln):
            model["imports"].append(m.group(1))
        elif m := re.search(r'^\s*import\s+(?:.*?\s+from\s+)?["\']?([A-Za-z0-9_./-]+)', ln):
            model["imports"].append(m.group(1).split("/")[-1])
        elif m := re.search(r'require\(\s*["\']([^"\']+)["\']\s*\)', ln):
            model["imports"].append(m.group(1).split("/")[-1])
    model["imports"] = list(dict.fromkeys(model["imports"]))[:12]

    # Classes / structs
    class_pat = re.compile(r"\b(?:public\s+|export\s+|abstract\s+)?(class|struct)\s+([A-Za-z_]\w*)(?:\s*(?:extends|implements|:)\s*([A-Za-z0-9_,\s]+))?")
    for idx, ln in enumerate(clean_lines, start=1):
        if m := class_pat.search(ln):
            cname = m.group(2)
            raw_bases = m.group(3) or ""
            bases = [b.strip().replace("public", "").replace("private", "").strip() for b in raw_bases.split(",") if b.strip()]
            is_orm = any(any(tok in b for tok in ORM_BASES) for b in bases) or "@Entity" in raw_lines[max(0, idx - 2)]
            model["classes"].append({
                "name": cname,
                "bases": [b for b in bases if b],
                "fields": [],
                "methods": [],
                "line": idx,
                "is_orm": is_orm,
            })

    # Populate class shorthand methods for JS/Java/C++ (e.g. class Box { run() { ... } })
    fn_pats = [
        re.compile(r"\bfunction\s+([A-Za-z_]\w*)\s*\(([^)]*)\)"),
        re.compile(r"\b(?:const|let|var)\s+([A-Za-z_]\w*)\s*=\s*(?:async\s+)?\(([^)]*)\)\s*=>"),
        re.compile(r"\b(?:public|private|protected|static|async|int|void|double|float|bool|boolean|String|auto|char|long)\s+(?:static\s+)?([A-Za-z_]\w*)\s*\(([^)]*)\)\s*(?:\{|const\s*\{)?"),
    ]
    js_method_pat = re.compile(r"(?:^|[{;])\s*(?:async\s+|static\s+|get\s+|set\s+)?([A-Za-z_]\w*)\s*\(([^)]*)\)\s*\{")
    keywords_skip = {"if", "for", "while", "switch", "catch", "return", "new", "sizeof", "function", "class"}
    seen_fns: set[str] = set()
    for idx, ln in enumerate(clean_lines, start=1):
        matched = False
        for pat in fn_pats:
            if m := pat.search(ln):
                fname = m.group(1)
                if fname in keywords_skip or fname in seen_fns:
                    continue
                if language in ("java", "cpp") and "{" not in ln and ";" in ln:
                    continue
                seen_fns.add(fname)
                args = [a.strip().split()[-1].replace("*", "").replace("&", "") for a in m.group(2).split(",") if a.strip()]
                model["functions"].append({
                    "name": fname,
                    "args": args[:6],
                    "line": idx,
                    "calls": [],
                    "returns": 1 if "return" in clean else 0,
                    "has_try": "try" in clean,
                })
                if model["classes"]:
                    model["classes"][-1]["methods"].append(f"{fname}()")
                matched = True
                break
        if not matched and language == "javascript" and model["classes"]:
            for m in js_method_pat.finditer(ln):
                fname = m.group(1)
                if fname in keywords_skip or fname in seen_fns:
                    continue
                seen_fns.add(fname)
                args = [a.strip().split("=")[0].strip() for a in m.group(2).split(",") if a.strip()]
                model["functions"].append({
                    "name": fname,
                    "args": args[:6],
                    "line": idx,
                    "calls": [],
                    "returns": 1 if "return" in clean else 0,
                    "has_try": "try" in clean,
                })
                model["classes"][-1]["methods"].append(f"{fname}()")

    # Populate calls heuristically by scanning lines after each function declaration
    fn_names = [f["name"] for f in model["functions"]]
    for f in model["functions"]:
        start_idx = f["line"] - 1
        chunk = "\n".join(clean_lines[start_idx : min(len(clean_lines), start_idx + 25)])
        calls = [
            m.group(1)
            for m in re.finditer(r"\b([A-Za-z_]\w*)\s*\(", chunk)
            if m.group(1) not in keywords_skip and (m.group(1) in fn_names or m.group(1) in IO_SOURCE_NAMES or m.group(1) in IO_SINK_NAMES)
        ]
        # Avoid counting the declaration itself unless line appears twice
        f["calls"] = list(dict.fromkeys([c for c in calls if c != f["name"] or chunk.count(f"{c}(") > 1]))[:8]

    # Loops & branches with brace nesting depth
    depth = 0
    for idx, ln in enumerate(clean_lines, start=1):
        stripped = ln.strip()
        if m := re.search(r"\b(for|while)\s*\(([^)]*)\)", stripped):
            kind = m.group(1)
            header = _safe_label(m.group(2), 40)
            parts = [p.strip() for p in m.group(2).split(";")] if kind == "for" and ";" in m.group(2) else []
            model["loops"].append({
                "kind": kind,
                "line": idx,
                "init": _safe_label(parts[0], 26) if len(parts) == 3 else "before loop",
                "condition": _safe_label(parts[1], 28) if len(parts) == 3 else header,
                "update": _safe_label(parts[2], 26) if len(parts) == 3 else "state update in body",
                "depth": depth + 1,
                "body_hint": "loop body",
            })
            model["steps"].append({"kind": "loop", "label": _safe_label(f"{kind} ({header})"), "line": idx})
        elif m := re.search(r"\b(?:else\s+)?if\s*\(([^)]*)\)", stripped):
            model["branches"].append({"line": idx, "cond": _safe_label(m.group(1), 34)})
            model["steps"].append({"kind": "branch", "label": _safe_label(f"if {m.group(1)}"), "line": idx})
        elif re.match(r"\breturn\b", stripped):
            model["steps"].append({"kind": "return", "label": _safe_label(stripped, 40), "line": idx})
        elif stripped and not stripped.startswith(("}", "{", "import ", "#include", "package ")):
            if len(model["steps"]) < 24:
                model["steps"].append({"kind": "action", "label": _safe_label(stripped, 40), "line": idx})

        if re.search(r"\b(for|while|if|switch)\b", stripped):
            depth += max(0, stripped.count("{") - stripped.count("}"))
        else:
            depth = max(0, depth + stripped.count("{") - stripped.count("}"))

    model["loops"] = model["loops"][:8]
    model["branches"] = model["branches"][:10]
    model["steps"] = model["steps"][:28]

    for name in IO_SOURCE_NAMES:
        if re.search(rf"\b{re.escape(name)}\b", code):
            model["io_sources"].append(name)
    for name in IO_SINK_NAMES:
        if re.search(rf"\b{re.escape(name)}\b", code):
            model["io_sinks"].append(name)

    model["top_calls"] = [
        m.group(1)
        for m in re.finditer(r"\b([A-Za-z_]\w*)\s*\(", clean)
        if m.group(1) not in keywords_skip and (m.group(1) in fn_names or m.group(1) in IO_SINK_NAMES)
    ][:12]
    model["top_calls"] = list(dict.fromkeys(model["top_calls"]))
    model["data_stores"] = list(dict.fromkeys(re.findall(r"\b(?:let|const|var|int|double|String|auto)\s+([A-Za-z_]\w*)", clean)))[:8]
    model["er_entities"] = _extract_sql_entities(code)
    return model


def _build_eligibility(model: dict[str, Any]) -> list[dict[str, Any]]:
    parse_ok = model["parse_ok"]
    has_code = model["line_count"] > 0 and parse_ok
    has_loops = len(model["loops"]) > 0
    has_funcs = len(model["functions"]) > 0
    has_classes = len(model["classes"]) > 0
    has_calls = any(f["calls"] for f in model["functions"]) or len(model["top_calls"]) > 0
    has_er = len(model["er_entities"]) > 0
    has_arch = len(model["imports"]) > 0 or has_classes or len(model["functions"]) >= 2

    rules = {
        "flowchart": (has_code, "Ready from parsed statements." if has_code else (model["parse_error"] or "Fix syntax errors to build AST flowchart.")),
        "cfg": (has_code, "Basic blocks and branches mapped." if has_code else (model["parse_error"] or "Fix syntax errors to build CFG.")),
        "loop_map": (has_code and has_loops, f"{len(model['loops'])} loop(s) detected." if has_loops else "No loops (for/while) detected in this snippet."),
        "call_graph": (
            has_code and (has_funcs or has_calls),
            f"{len(model['functions'])} function(s) found."
            if has_funcs
            else (
                f"{len(model['top_calls'])} top-level call(s) found."
                if has_calls
                else "No function definitions or calls detected."
            ),
        ),
        "uml_class": (has_code and has_classes, f"{len(model['classes'])} class(es) detected." if has_classes else "No classes or structs detected — procedural snippet."),
        "sequence": (has_code and has_calls, "Call interactions detected." if has_calls else "No callable interactions detected."),
        "dfd": (has_code and (has_funcs or bool(model["io_sources"]) or bool(model["io_sinks"]) or bool(model["data_stores"])), "Inputs, transforms, and outputs detected." if has_code else "Fix syntax errors first."),
        "activity": (has_code, "State transitions mapped from control flow." if has_code else (model["parse_error"] or "Fix syntax errors first.")),
        "er": (has_code and has_er, f"{len(model['er_entities'])} table/ORM entity(ies) detected." if has_er else "No SQL CREATE TABLE or ORM models detected."),
        "architecture": (has_code and has_arch, "Imports, modules, and sinks layered." if has_arch else "Add imports, classes, or 2+ functions for an architecture view."),
    }

    items: list[dict[str, Any]] = []
    for meta in DIAGRAM_META:
        ok, reason = rules[meta["id"]]
        items.append({
            "id": meta["id"],
            "label": meta["label"],
            "mode": meta["mode"],
            "eligible": bool(ok),
            "reason": reason,
        })
    return items


def _render_flowchart(model: dict[str, Any]) -> str:
    lines = ["flowchart TD", '    START(["Start"])']
    prev = "START"
    steps = model["steps"][:18]
    if not steps:
        lines.append('    END(["End"])')
        lines.append("    START --> END")
        return "\n".join(lines)

    for idx, st in enumerate(steps):
        nid = f"S{idx}"
        lbl = _safe_label(st["label"], 42)
        if st["line"]:
            lbl = f"L{st['line']}: {lbl}"
        if st["kind"] == "branch":
            lines.append(f'    {nid}{{"{lbl}"}}')
        elif st["kind"] == "loop":
            lines.append(f'    {nid}{{"{lbl}"}}')
        elif st["kind"] == "return":
            lines.append(f'    {nid}(["{lbl}"])')
        else:
            lines.append(f'    {nid}["{lbl}"]')
        edge_lbl = ' -->|"next"| ' if st["kind"] == "loop" and prev != "START" else " --> "
        lines.append(f"    {prev}{edge_lbl}{nid}")
        prev = nid

    lines.append('    END(["End"])')
    lines.append(f"    {prev} --> END")
    return "\n".join(lines)


def _render_cfg(model: dict[str, Any]) -> str:
    lines = ["flowchart TD", '    ENTRY(["Entry Block B0"])']
    prev = "ENTRY"
    steps = model["steps"][:16]
    block_idx = 1
    for st in steps:
        bid = f"B{block_idx}"
        block_idx += 1
        lbl = _safe_label(st["label"], 36)
        if st["kind"] == "branch":
            lines.append(f'    {bid}{{"B{block_idx - 1}: {lbl}"}}')
            lines.append(f"    {prev} --> {bid}")
            alt = f"B{block_idx}"
            block_idx += 1
            lines.append(f'    {alt}["True branch L{st["line"] or "?"}"]')
            lines.append(f'    {bid} -->|"True"| {alt}')
            merge = f"B{block_idx}"
            block_idx += 1
            lines.append(f'    {merge}["Merge"]')
            lines.append(f"    {alt} --> {merge}")
            lines.append(f'    {bid} -->|"False"| {merge}')
            prev = merge
        elif st["kind"] == "loop":
            lines.append(f'    {bid}{{"Loop L{st["line"] or "?"}: {lbl}"}}')
            body = f"B{block_idx}"
            block_idx += 1
            lines.append(f'    {body}["Loop Body"]')
            lines.append(f"    {prev} --> {bid}")
            lines.append(f'    {bid} -->|"True"| {body}')
            lines.append(f'    {body} -->|"Back-edge"| {bid}')
            prev = bid
        else:
            lines.append(f'    {bid}["B{block_idx - 1}: {lbl}"]')
            lines.append(f"    {prev} --> {bid}")
            prev = bid
    lines.append('    EXIT(["Exit"])')
    lines.append(f'    {prev} -->|"Exit"| EXIT')
    return "\n".join(lines)


def _render_loop_map(model: dict[str, Any]) -> str:
    lines = ["flowchart TD"]
    if not model["loops"]:
        return 'flowchart TD\n    EMPTY["No loops detected"]'
    for idx, lp in enumerate(model["loops"]):
        p = f"LP{idx}"
        title = f"{lp['kind'].upper()} Loop L{lp['line']} (Depth {lp['depth']})"
        lines.append(f'    subgraph {p}_BOX["{_safe_label(title, 44)}"]')
        lines.append(f'        {p}_INIT["Init: {_safe_label(lp["init"], 34)}"]')
        lines.append(f'        {p}_COND{{"Cond: {_safe_label(lp["condition"], 32)}"}}')
        lines.append(f'        {p}_BODY["Body: {_safe_label(lp["body_hint"], 34)}"]')
        lines.append(f'        {p}_UPD["Update: {_safe_label(lp["update"], 34)}"]')
        lines.append(f'        {p}_EXIT(["Exit Loop"])')
        lines.append(f"        {p}_INIT --> {p}_COND")
        lines.append(f'        {p}_COND -->|"True"| {p}_BODY')
        lines.append(f"        {p}_BODY --> {p}_UPD")
        lines.append(f'        {p}_UPD -->|"Next Pass"| {p}_COND')
        lines.append(f'        {p}_COND -->|"False"| {p}_EXIT')
        lines.append("    end")
        if idx > 0:
            lines.append(f"    LP{idx - 1}_EXIT --> {p}_INIT")
    return "\n".join(lines)


def _render_call_graph(model: dict[str, Any]) -> str:
    lines = ["flowchart LR", '    ENTRY_MAIN(["Entry / Main"])']
    fn_names = {f["name"] for f in model["functions"]}
    for f in model["functions"]:
        fid = f"FN_{_safe_id(f['name'], 'F')}"
        lines.append(f'    {fid}["{_safe_label(f["name"])}() L{f["line"]}"]')
    edges: set[tuple[str, str]] = set()
    for tc in model["top_calls"]:
        if tc in fn_names:
            edges.add(("ENTRY_MAIN", f"FN_{_safe_id(tc, 'F')}"))
        else:
            ext = f"EXT_{_safe_id(tc, 'E')}"
            lines.append(f'    {ext}(["{_safe_label(tc)}()"])')
            edges.add(("ENTRY_MAIN", ext))
    for f in model["functions"]:
        src = f"FN_{_safe_id(f['name'], 'F')}"
        for callee in f["calls"][:8]:
            if callee in fn_names:
                edges.add((src, f"FN_{_safe_id(callee, 'F')}"))
            elif callee in IO_SOURCE_NAMES or callee in IO_SINK_NAMES:
                ext = f"EXT_{_safe_id(callee, 'E')}"
                lines.append(f'    {ext}(["{_safe_label(callee)}()"])')
                edges.add((src, ext))
    for src, dst in sorted(edges):
        if src == dst:
            lines.append(f'    {src} -->|"recursion"| {dst}')
        else:
            lines.append(f"    {src} --> {dst}")
    return "\n".join(dict.fromkeys(lines))


def _render_uml_class(model: dict[str, Any]) -> str:
    if not model["classes"]:
        return "classDiagram\n    class NoClassesFound"
    lines = ["classDiagram"]
    for c in model["classes"]:
        cid = _safe_id(c["name"], "C")
        lines.append(f"    class {cid} {{")
        for field in c["fields"][:8]:
            lines.append(f"        +{_safe_er_token(field, 'field')}")
        for meth in c["methods"][:8]:
            mname = _safe_er_token(meth.replace("()", ""), "method")
            lines.append(f"        +{mname}()")
        lines.append("    }")
        for base in c["bases"][:3]:
            bid = _safe_id(base, "B")
            lines.append(f"    {bid} <|-- {cid}")
    return "\n".join(lines)


def _render_sequence(model: dict[str, Any]) -> str:
    lines = ["sequenceDiagram", "    participant Main as Entry"]
    fn_names = {f["name"] for f in model["functions"]}
    participants = { "Main" }
    for f in model["functions"][:6]:
        pid = _safe_id(f["name"], "P")
        if pid not in participants:
            lines.append(f"    participant {pid} as {_safe_label(f['name'], 24)}")
            participants.add(pid)
    has_msg = False
    for tc in model["top_calls"][:6]:
        if tc in fn_names:
            lines.append(f"    Main->>{_safe_id(tc, 'P')}: {_safe_label(tc, 24)}()")
            has_msg = True
        else:
            lines.append(f"    Main->>Main: {_safe_label(tc, 24)}()")
            has_msg = True
    for f in model["functions"][:6]:
        src = _safe_id(f["name"], "P")
        for callee in f["calls"][:4]:
            if callee in fn_names:
                dst = _safe_id(callee, "P")
                lines.append(f"    {src}->>{dst}: call {_safe_label(callee, 22)}()")
                has_msg = True
        if f["returns"] > 0 and src in participants:
            lines.append(f"    {src}-->>Main: return value")
            has_msg = True
    if not has_msg:
        lines.append("    Main->>Main: execute snippet")
    return "\n".join(lines)


def _render_dfd(model: dict[str, Any]) -> str:
    lines = ["flowchart LR"]
    sources = model["io_sources"][:4] or ["Input Parameters"]
    procs = [f["name"] + "()" for f in model["functions"][:5]] or ["Process Logic"]
    stores = model["data_stores"][:4] or ["Working State"]
    sinks = model["io_sinks"][:4] or ["Return Output"]

    for i, s in enumerate(sources):
        lines.append(f'    SRC{i}["{_safe_label(s, 26)}"]')
    for i, p in enumerate(procs):
        lines.append(f'    PROC{i}(("{_safe_label(p, 24)}"))')
    for i, st in enumerate(stores):
        lines.append(f'    DB{i}[("{_safe_label(st, 22)}")]')
    for i, sk in enumerate(sinks):
        lines.append(f'    OUT{i}["{_safe_label(sk, 26)}"]')

    lines.append("    SRC0 --> PROC0")
    for i in range(1, len(sources)):
        lines.append(f"    SRC{i} --> PROC0")
    for i in range(len(procs) - 1):
        lines.append(f"    PROC{i} --> PROC{i + 1}")
    lines.append(f"    PROC0 --> DB0")
    for i in range(1, len(stores)):
        lines.append(f"    PROC{min(i, len(procs) - 1)} --> DB{i}")
    lines.append(f"    PROC{len(procs) - 1} --> OUT0")
    for i in range(1, len(sinks)):
        lines.append(f"    PROC{len(procs) - 1} --> OUT{i}")
    return "\n".join(lines)


def _render_activity(model: dict[str, Any]) -> str:
    lines = ["stateDiagram-v2"]
    steps = model["steps"][:14]
    if not steps:
        return "stateDiagram-v2\n    [*] --> Execute\n    Execute --> [*]"
    prev = "[*]"
    for idx, st in enumerate(steps):
        sid = f"A{idx}"
        lbl = _safe_label(st["label"], 36)
        lines.append(f'    state "{lbl}" as {sid}')
        if st["kind"] == "branch":
            lines.append(f"    {prev} --> {sid} : check")
        elif st["kind"] == "loop":
            lines.append(f"    {prev} --> {sid} : iterate")
        else:
            lines.append(f"    {prev} --> {sid}")
        prev = sid
    lines.append(f"    {prev} --> [*]")
    return "\n".join(lines)


def _render_er(model: dict[str, Any]) -> str:
    if not model["er_entities"]:
        return "erDiagram\n    NO_SCHEMA {\n        string status\n    }"
    lines = ["erDiagram"]
    names = [e["name"] for e in model["er_entities"][:6]]
    for ent in model["er_entities"][:6]:
        lines.append(f"    {ent['name']} {{")
        for ftype, fname in ent["fields"][:8]:
            lines.append(f"        {ftype} {fname}")
        lines.append("    }")
    for i in range(len(names) - 1):
        lines.append(f'    {names[i]} ||--o{{ {names[i + 1]} : references')
    return "\n".join(lines)


def _render_architecture(model: dict[str, Any]) -> str:
    lines = ["flowchart TB"]
    if model["imports"]:
        lines.append('    subgraph DEPS["Dependencies / Imports"]')
        for i, imp in enumerate(model["imports"][:6]):
            lines.append(f'        DEP{i}["{_safe_label(imp, 26)}"]')
        lines.append("    end")
    lines.append('    subgraph CORE["Application Logic"]')
    core_nodes: list[str] = []
    for i, c in enumerate(model["classes"][:4]):
        nid = f"CLS{i}"
        lines.append(f'        {nid}["Class {_safe_label(c["name"], 22)}"]')
        core_nodes.append(nid)
    for i, f in enumerate(model["functions"][:5]):
        nid = f"FN{i}"
        lines.append(f'        {nid}["{_safe_label(f["name"], 22)}()"]')
        core_nodes.append(nid)
    if not core_nodes:
        lines.append('        MAIN["Entry Module"]')
        core_nodes.append("MAIN")
    lines.append("    end")
    if model["io_sources"] or model["io_sinks"]:
        lines.append('    subgraph IO["External I/O & Runtime"]')
        io_items = list(dict.fromkeys(model["io_sources"] + model["io_sinks"]))[:5]
        for i, item in enumerate(io_items):
            lines.append(f'        IO{i}(["{_safe_label(item, 22)}"])')
        lines.append("    end")
        lines.append(f"    {core_nodes[0]} --> IO0")
    if model["imports"]:
        lines.append(f"    DEP0 --> {core_nodes[0]}")
    return "\n".join(lines)


RENDERERS = {
    "flowchart": _render_flowchart,
    "cfg": _render_cfg,
    "loop_map": _render_loop_map,
    "call_graph": _render_call_graph,
    "uml_class": _render_uml_class,
    "sequence": _render_sequence,
    "dfd": _render_dfd,
    "activity": _render_activity,
    "er": _render_er,
    "architecture": _render_architecture,
}


def _maybe_enhance_hybrid(
    diagram_id: str,
    draft: str,
    model: dict[str, Any],
    code: str,
    provider: Optional[str],
) -> tuple[str, bool, Optional[str]]:
    meta = META_BY_ID[diagram_id]
    if meta["mode"] != "hybrid":
        return draft, False, None

    expected_header = meta["header"]
    prompt = f"""You are ReviewerX, an evidence-first software diagram generator.
Refine the Mermaid {meta['label']} below so it clearly reflects the verified symbols and flow.

STRICT RULES:
1. Start the output directly with `{expected_header}` — NO markdown code fences, NO commentary.
2. Only use functions, classes, variables, and imports present in the source code and symbol summary.
3. Keep node labels concise and avoid quotes/brackets/HTML inside labels.

--- SYMBOL SUMMARY ---
imports: {model['imports']}
functions: {[f['name'] for f in model['functions']]}
classes: {[c['name'] for c in model['classes']]}
io_sources: {model['io_sources']}
io_sinks: {model['io_sinks']}

--- DRAFT MERMAID ---
{draft}

--- SOURCE CODE ---
{code[:6000]}
"""
    raw, model_used, _err = generate_text(
        prompt,
        json_mode=False,
        temperature=0.1,
        provider=provider,
    )
    if not raw:
        return draft, False, None

    cleaned = re.sub(r"^```(?:mermaid)?\s*|\s*```$", "", raw.strip(), flags=re.IGNORECASE).strip()
    if cleaned.startswith(expected_header):
        return cleaned, True, model_used
    return draft, False, None


def generate_diagrams(
    language: str,
    code: str,
    diagram_type: Optional[str] = None,
    use_ai: bool = False,
    provider: Optional[str] = None,
) -> dict[str, Any]:
    model = (
        _extract_python_model(code)
        if language == "python"
        else (extract_clike_model_ast(language, code) or _extract_clike_model(language, code))
    )
    eligibility = _build_eligibility(model)
    elig_map = {item["id"]: item for item in eligibility}

    selected = diagram_type if (diagram_type in META_BY_ID) else None
    if selected is None or not elig_map[selected]["eligible"]:
        first_ok = next((item["id"] for item in eligibility if item["eligible"]), "flowchart")
        selected = first_ok

    mermaid_code = ""
    ai_enhanced = False
    ai_model = None

    if model["parse_ok"] and elig_map[selected]["eligible"]:
        mermaid_code = RENDERERS[selected](model)
        if use_ai and META_BY_ID[selected]["mode"] == "hybrid":
            mermaid_code, ai_enhanced, ai_model = _maybe_enhance_hybrid(
                selected, mermaid_code, model, code, provider
            )

    return {
        "language": language,
        "analysis_basis": model["analysis_basis"],
        "parse_ok": model["parse_ok"],
        "parse_error": model["parse_error"],
        "selected": selected,
        "mermaid_code": mermaid_code,
        "ai_enhanced": ai_enhanced,
        "ai_model": ai_model,
        "eligibility": eligibility,
        "stats": {
            "functions": len(model["functions"]),
            "classes": len(model["classes"]),
            "loops": len(model["loops"]),
            "branches": len(model["branches"]),
            "imports": len(model["imports"]),
        },
    }
