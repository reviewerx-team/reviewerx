"""Optional tree-sitter AST parser for JavaScript, Java, and C++.

Falls back gracefully when tree-sitter grammars are unavailable in an environment.
"""
import re
from typing import Any, Optional

try:
    from tree_sitter import Language, Node, Parser
    import tree_sitter_javascript as tsjs
    import tree_sitter_java as tsjava
    import tree_sitter_cpp as tscpp

    _LANGUAGES: dict[str, Language] = {
        "javascript": Language(tsjs.language()),
        "java": Language(tsjava.language()),
        "cpp": Language(tscpp.language()),
    }
    HAS_TREE_SITTER = True
except Exception:
    Language = Any  # type: ignore[misc,assignment]
    Node = Any  # type: ignore[misc,assignment]
    Parser = None  # type: ignore[misc,assignment]
    _LANGUAGES = {}
    HAS_TREE_SITTER = False

ORM_BASES = {"Base", "Model", "DeclarativeBase", "SQLModel", "Document", "Entity", "Schema"}
IO_SOURCE_NAMES = {
    "input", "raw_input", "read", "readline", "readlines", "urlopen", "get",
    "Scanner", "cin", "scanf", "prompt", "getParameter",
}
IO_SINK_NAMES = {
    "print", "write", "writelines", "execute", "executemany", "executeQuery",
    "query", "system", "popen", "eval", "exec", "log", "println", "printf", "cout",
}
TRIVIAL_NUMBERS = {0, 1, -1, 2, 10, 100}

FUNC_NODE_TYPES = {
    "function_declaration",
    "function_expression",
    "arrow_function",
    "method_definition",
    "method_declaration",
    "constructor_declaration",
    "function_definition",
}
CLASS_NODE_TYPES = {
    "class_declaration",
    "class_expression",
    "class_specifier",
    "struct_specifier",
}
LOOP_NODE_TYPES = {
    "for_statement",
    "for_in_statement",
    "enhanced_for_statement",
    "while_statement",
    "do_statement",
    "for_range_loop",
}
BRANCH_NODE_TYPES = {"if_statement", "switch_statement", "conditional_expression"}
TRY_NODE_TYPES = {"try_statement"}
CATCH_NODE_TYPES = {"catch_clause"}
TERMINATOR_TYPES = {"return_statement", "throw_statement", "break_statement", "continue_statement"}


def is_tree_sitter_available() -> bool:
    return HAS_TREE_SITTER


def supported_ast_languages() -> list[str]:
    return ["python", *sorted(_LANGUAGES.keys())]


def _safe_label(text: str, max_len: int = 44) -> str:
    cleaned = str(text or "").replace("\r", " ").replace("\n", " ")
    for ch in ('"', "`", "<", ">", "[", "]", "{", "}", "|", ";", "\\"):
        cleaned = cleaned.replace(ch, " ")
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if len(cleaned) > max_len:
        cleaned = cleaned[: max_len - 1].rstrip() + "…"
    return cleaned or "step"


def _node_text(node: Node, source_bytes: bytes) -> str:
    return source_bytes[node.start_byte : node.end_byte].decode("utf-8", errors="replace")


def _walk(node: Node):
    stack = [node]
    while stack:
        cur = stack.pop()
        yield cur
        children = cur.children
        if children:
            stack.extend(reversed(children))


def parse_tree(language: str, code: str) -> tuple[Optional[Any], bytes]:
    if not HAS_TREE_SITTER or language not in _LANGUAGES:
        return None, b""
    source_bytes = code.encode("utf-8", errors="replace")
    parser = Parser(_LANGUAGES[language])
    tree = parser.parse(source_bytes)
    return tree, source_bytes


def _extract_error_node(root: Node) -> Optional[str]:
    if not root.has_error:
        return None
    for n in _walk(root):
        if n.type == "ERROR" or n.is_missing:
            return f"Line {n.start_point[0] + 1}: Syntax error near token"
    return "Syntax error detected by tree-sitter parser"


def _extract_func_name(node: Node, source_bytes: bytes) -> Optional[str]:
    name_node = node.child_by_field_name("name")
    if name_node is not None:
        return _node_text(name_node, source_bytes).strip()
    # C++ declarator: function_declarator -> declarator -> identifier / qualified_identifier
    decl = node.child_by_field_name("declarator")
    while decl is not None:
        if decl.type in ("identifier", "field_identifier", "qualified_identifier"):
            txt = _node_text(decl, source_bytes).strip()
            return txt.split("::")[-1] if "::" in txt else txt
        inner = decl.child_by_field_name("declarator")
        if inner is not None:
            decl = inner
        else:
            break
    # JS arrow function / function expression assigned to variable: const fn = () => {}
    if node.parent and node.parent.type == "variable_declarator":
        vname = node.parent.child_by_field_name("name")
        if vname is not None:
            return _node_text(vname, source_bytes).strip()
    return None


def _extract_params(node: Node, source_bytes: bytes) -> list[str]:
    params_node = node.child_by_field_name("parameters")
    if params_node is None:
        decl = node.child_by_field_name("declarator")
        while decl is not None and params_node is None:
            params_node = decl.child_by_field_name("parameters")
            decl = decl.child_by_field_name("declarator")
    if params_node is None:
        return []
    out: list[str] = []
    for child in params_node.named_children:
        if child.type == "identifier":
            out.append(_node_text(child, source_bytes).strip())
        elif child.type in ("formal_parameter", "parameter_declaration", "required_parameter"):
            pname = child.child_by_field_name("name") or child.child_by_field_name("declarator")
            if pname is not None:
                raw = _node_text(pname, source_bytes).strip().lstrip("*&")
                raw = re.sub(r"\[.*\]$", "", raw).strip()
                if raw:
                    out.append(raw)
        elif child.type == "assignment_pattern":
            left = child.child_by_field_name("left")
            if left is not None:
                out.append(_node_text(left, source_bytes).strip())
    return [p for p in out if p][:10]


def _call_target_name(call_node: Node, source_bytes: bytes) -> Optional[str]:
    fn = call_node.child_by_field_name("function") or call_node.child_by_field_name("name")
    if fn is None:
        return None
    if fn.type == "identifier":
        return _node_text(fn, source_bytes).strip()
    if fn.type in ("member_expression", "field_expression", "qualified_identifier"):
        prop = fn.child_by_field_name("property") or fn.child_by_field_name("field") or fn.child_by_field_name("name")
        if prop is not None:
            return _node_text(prop, source_bytes).strip()
        return _node_text(fn, source_bytes).strip().split(".")[-1].split("::")[-1]
    return _node_text(fn, source_bytes).strip()[:32]


def _call_full_name(call_node: Node, source_bytes: bytes) -> str:
    fn = call_node.child_by_field_name("function") or call_node.child_by_field_name("name")
    if fn is None:
        obj = call_node.child_by_field_name("object")
        if obj:
            return _node_text(obj, source_bytes).strip()
        return ""
    return _node_text(fn, source_bytes).strip()


def _max_loop_depth(scope: Node, source_bytes: bytes) -> tuple[int, bool]:
    max_d = 0
    any_log = False

    def rec(cur: Node, depth: int) -> None:
        nonlocal max_d, any_log
        for child in cur.named_children:
            if child.type in FUNC_NODE_TYPES and cur is not scope:
                continue
            if child.type in LOOP_NODE_TYPES:
                nd = depth + 1
                max_d = max(max_d, nd)
                txt = _node_text(child, source_bytes)
                if re.search(r"(/=\s*2|>>=\s*1|\*=\s*2|<<=\s*1)", txt):
                    any_log = True
                rec(child, nd)
            else:
                rec(child, depth)

    rec(scope, 0)
    return max_d, any_log


def _max_nesting_depth(scope: Node) -> int:
    max_d = 0
    nesting_types = LOOP_NODE_TYPES | BRANCH_NODE_TYPES | TRY_NODE_TYPES

    def rec(cur: Node, depth: int) -> None:
        nonlocal max_d
        for child in cur.named_children:
            if child.type in FUNC_NODE_TYPES and cur is not scope:
                continue
            if child.type in nesting_types:
                # Don't double-count `else if` chains
                is_else_if = cur.type == "else_clause" and child.type == "if_statement"
                nd = depth if is_else_if else depth + 1
                max_d = max(max_d, nd)
                rec(child, nd)
            else:
                rec(child, depth)

    rec(scope, 0)
    return max_d


def _format_big_o(rank: int) -> str:
    return {
        0: "O(1)",
        1: "O(log n)",
        2: "O(n)",
        3: "O(n log n)",
        4: "O(n^2)",
        5: "O(n^3)",
        6: "O(2^n)",
    }.get(min(6, max(0, rank)), "O(n^k)")


def extract_clike_model_ast(language: str, code: str) -> Optional[dict[str, Any]]:
    """Build DiagramStudio-compatible structural model using tree-sitter."""
    tree, source_bytes = parse_tree(language, code)
    if tree is None:
        return None
    root = tree.root_node
    parse_err = _extract_error_node(root)

    imports: list[str] = []
    classes: list[dict[str, Any]] = []
    functions: list[dict[str, Any]] = []
    loops: list[dict[str, Any]] = []
    branches: list[dict[str, Any]] = []
    steps: list[dict[str, Any]] = []
    io_sources: list[str] = []
    io_sinks: list[str] = []
    data_stores: list[str] = []
    top_calls: list[str] = []

    for n in _walk(root):
        line = n.start_point[0] + 1
        if n.type in ("import_statement", "import_declaration", "preproc_include"):
            txt = _node_text(n, source_bytes)
            if m := re.search(r'["<]([^">]+)[">]', txt):
                imports.append(m.group(1).split("/")[-1])
            elif m := re.search(r"\bimport\s+([A-Za-z0-9_.*]+)", txt):
                imports.append(m.group(1).split(".")[-1])
        elif n.type in ("call_expression", "method_invocation"):
            tname = _call_target_name(n, source_bytes)
            if tname == "require":
                args_txt = _node_text(n, source_bytes)
                if m := re.search(r"""["']([^"']+)["']""", args_txt):
                    imports.append(m.group(1).split("/")[-1])
            if tname:
                if tname in IO_SOURCE_NAMES and tname not in io_sources:
                    io_sources.append(tname)
                if tname in IO_SINK_NAMES and tname not in io_sinks:
                    io_sinks.append(tname)
        elif n.type in ("variable_declarator", "local_variable_declaration"):
            name_node = n.child_by_field_name("name")
            if name_node:
                data_stores.append(_node_text(name_node, source_bytes).strip())
        elif n.type in CLASS_NODE_TYPES:
            cname_node = n.child_by_field_name("name")
            if cname_node:
                cname = _node_text(cname_node, source_bytes).strip()
                txt = _node_text(n, source_bytes)[:120]
                bases = []
                if bm := re.search(r"\b(?:extends|implements|:)\s*([A-Za-z0-9_,\s<>]+)", txt):
                    bases = [
                        b.strip().replace("public ", "").replace("private ", "").strip()
                        for b in bm.group(1).split(",")
                        if b.strip()
                    ]
                methods = []
                fields = []
                body = n.child_by_field_name("body")
                if body:
                    for ch in body.named_children:
                        if ch.type in FUNC_NODE_TYPES:
                            mname = _extract_func_name(ch, source_bytes)
                            if mname:
                                methods.append(f"{mname}()")
                        elif ch.type in ("field_declaration", "public_field_definition"):
                            fn = ch.child_by_field_name("declarator") or ch.child_by_field_name("property")
                            if fn:
                                fields.append(_node_text(fn, source_bytes).split("=")[0].strip()[:24])
                is_orm = any(any(tok in b for tok in ORM_BASES) for b in bases)
                classes.append({
                    "name": cname,
                    "bases": bases[:3],
                    "fields": list(dict.fromkeys(fields))[:10],
                    "methods": list(dict.fromkeys(methods))[:10],
                    "line": line,
                    "is_orm": is_orm,
                })
        elif n.type in FUNC_NODE_TYPES:
            fname = _extract_func_name(n, source_bytes)
            if fname:
                args = _extract_params(n, source_bytes)
                calls: list[str] = []
                returns = 0
                has_try = False
                for sub in _walk(n):
                    if sub.type == "return_statement":
                        returns += 1
                    elif sub.type in TRY_NODE_TYPES:
                        has_try = True
                    elif sub.type in ("call_expression", "method_invocation"):
                        cn = _call_target_name(sub, source_bytes)
                        if cn and cn not in calls:
                            calls.append(cn)
                functions.append({
                    "name": fname,
                    "args": args[:6],
                    "line": line,
                    "calls": calls[:10],
                    "returns": returns,
                    "has_try": has_try,
                })

    # Loop nesting & branches
    def walk_loops(node: Node, depth: int = 0) -> None:
        for ch in node.named_children:
            if ch.type in LOOP_NODE_TYPES:
                nd = depth + 1
                line = ch.start_point[0] + 1
                kind = "while" if "while" in ch.type else ("do-while" if "do_" in ch.type else "for")
                cond_node = ch.child_by_field_name("condition")
                init_node = ch.child_by_field_name("initializer")
                upd_node = ch.child_by_field_name("increment") or ch.child_by_field_name("update")
                if len(loops) < 8:
                    loops.append({
                        "kind": kind,
                        "line": line,
                        "init": _safe_label(_node_text(init_node, source_bytes), 26) if init_node else "before loop",
                        "condition": _safe_label(_node_text(cond_node, source_bytes).strip("()"), 30) if cond_node else "loop condition",
                        "update": _safe_label(_node_text(upd_node, source_bytes), 26) if upd_node else "state update in body",
                        "depth": nd,
                        "body_hint": "loop body",
                    })
                walk_loops(ch, nd)
            elif ch.type == "if_statement":
                cond_node = ch.child_by_field_name("condition")
                if len(branches) < 10:
                    branches.append({
                        "line": ch.start_point[0] + 1,
                        "cond": _safe_label(_node_text(cond_node, source_bytes).strip("()"), 34) if cond_node else "condition",
                    })
                walk_loops(ch, depth)
            else:
                walk_loops(ch, depth)

    walk_loops(root, 0)

    # Top-level procedural steps
    def walk_steps(node: Node, depth: int = 0) -> None:
        if len(steps) >= 28 or depth > 3:
            return
        for ch in node.named_children:
            if len(steps) >= 28:
                break
            if ch.type in ("import_statement", "import_declaration", "preproc_include", "comment"):
                continue
            line = ch.start_point[0] + 1
            if ch.type in FUNC_NODE_TYPES:
                fname = _extract_func_name(ch, source_bytes) or "fn"
                steps.append({"kind": "action", "label": _safe_label(f"fn {fname}()"), "line": line})
                body = ch.child_by_field_name("body")
                if body:
                    walk_steps(body, depth + 1)
            elif ch.type in CLASS_NODE_TYPES:
                cname = ch.child_by_field_name("name")
                steps.append({"kind": "action", "label": _safe_label(f"class {_node_text(cname, source_bytes) if cname else ''}"), "line": line})
                body = ch.child_by_field_name("body")
                if body:
                    walk_steps(body, depth + 1)
            elif ch.type == "if_statement":
                cond = ch.child_by_field_name("condition")
                steps.append({"kind": "branch", "label": _safe_label(f"if {_node_text(cond, source_bytes) if cond else ''}"), "line": line})
                conseq = ch.child_by_field_name("consequence")
                if conseq:
                    walk_steps(conseq, depth + 1)
            elif ch.type in LOOP_NODE_TYPES:
                cond = ch.child_by_field_name("condition")
                lbl = "while" if "while" in ch.type else "for"
                steps.append({"kind": "loop", "label": _safe_label(f"{lbl} {_node_text(cond, source_bytes) if cond else ''}"), "line": line})
                body = ch.child_by_field_name("body")
                if body:
                    walk_steps(body, depth + 1)
            elif ch.type == "return_statement":
                steps.append({"kind": "return", "label": _safe_label(_node_text(ch, source_bytes), 40), "line": line})
            elif ch.type in TRY_NODE_TYPES:
                steps.append({"kind": "try", "label": "try block", "line": line})
                body = ch.child_by_field_name("body")
                if body:
                    walk_steps(body, depth + 1)
            elif ch.type in ("expression_statement", "lexical_declaration", "variable_declaration", "declaration", "local_variable_declaration"):
                steps.append({"kind": "action", "label": _safe_label(_node_text(ch, source_bytes), 40), "line": line})
                if depth == 0:
                    for sub in _walk(ch):
                        if sub.type in ("call_expression", "method_invocation"):
                            cn = _call_target_name(sub, source_bytes)
                            if cn and cn not in top_calls:
                                top_calls.append(cn)

    walk_steps(root, 0)

    # SQL CREATE TABLE entity scan still helpful for DB files
    er_entities: list[dict[str, Any]] = []
    for m in re.finditer(
        r"\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`\"']?([A-Za-z_]\w*)[`\"']?\s*\(([^;)]{1,800})\)",
        code,
        flags=re.IGNORECASE | re.DOTALL,
    ):
        ename = re.sub(r"[^A-Za-z0-9_]", "_", m.group(1)).upper()[:30]
        efields = []
        for col in m.group(2).split(","):
            parts = col.strip().split()
            if len(parts) >= 2 and parts[0].upper() not in ("PRIMARY", "FOREIGN", "UNIQUE", "CONSTRAINT", "CHECK", "KEY"):
                efields.append((re.sub(r"[^A-Za-z0-9_]", "_", parts[1]).lower()[:20], re.sub(r"[^A-Za-z0-9_]", "_", parts[0])[:24]))
        if efields:
            er_entities.append({"name": ename, "fields": efields[:10]})

    return {
        "language": language,
        "analysis_basis": "tree-sitter-ast",
        "parse_ok": parse_err is None,
        "parse_error": parse_err,
        "line_count": len(code.splitlines()),
        "imports": list(dict.fromkeys(imports))[:12],
        "functions": functions[:25],
        "classes": classes[:15],
        "loops": loops,
        "branches": branches,
        "io_sources": io_sources[:8],
        "io_sinks": io_sinks[:8],
        "data_stores": list(dict.fromkeys(data_stores))[:8],
        "er_entities": er_entities,
        "top_calls": top_calls[:12],
        "steps": steps[:28],
    }


def analyze_clike_complexity_ast(language: str, code: str) -> Optional[dict[str, Any]]:
    """Compute per-function and overall Big-O complexity using tree-sitter."""
    tree, source_bytes = parse_tree(language, code)
    if tree is None:
        return None
    root = tree.root_node
    parse_err = _extract_error_node(root)
    if parse_err:
        return {
            "analysis_basis": "tree-sitter-ast",
            "parse_ok": False,
            "parse_error": parse_err,
            "overall_time": "N/A",
            "overall_space": "N/A",
            "functions": [],
            "disclaimer": "Fix syntax errors to calculate tree-sitter AST Big-O estimates.",
        }

    def eval_scope(name: str, line: int, scope: Node, fn_name: Optional[str]) -> dict[str, Any]:
        depth, has_log = _max_loop_depth(scope, source_bytes)
        scope_txt = _node_text(scope, source_bytes)
        has_sort = bool(re.search(r"\b(Arrays\.sort|Collections\.sort|std::sort|\.sort\s*\()", scope_txt))
        has_alloc = bool(re.search(r"(\.push\s*\(|\.add\s*\(|push_back\s*\(|new\s+Array|new\s+HashMap|ArrayList|std::vector)", scope_txt))
        self_calls = 0
        if fn_name and fn_name != "main":
            for sub in _walk(scope):
                if sub.type in ("call_expression", "method_invocation"):
                    if _call_target_name(sub, source_bytes) == fn_name:
                        self_calls += 1

        time_rank = 0
        space_rank = 0
        notes: list[str] = []
        recursive = self_calls > 0
        if recursive:
            if self_calls >= 2:
                time_rank = max(time_rank, 6)
                space_rank = max(space_rank, 2)
                notes.append(f"Branching recursion ({self_calls} self-calls) detected")
            else:
                is_dc = has_log or bool(re.search(r"/\s*2", scope_txt))
                time_rank = max(time_rank, 1 if is_dc else 2)
                space_rank = max(space_rank, 1 if is_dc else 2)
                notes.append("Single divide-and-conquer recursive call" if is_dc else "Linear recursion stack detected")

        if depth >= 3:
            time_rank = max(time_rank, 5)
            notes.append(f"Loop nesting depth {depth} detected")
        elif depth == 2:
            time_rank = max(time_rank, 3 if has_log else 4)
            notes.append("Nested loop with logarithmic step" if has_log else "Nested loop depth 2 detected")
        elif depth == 1:
            time_rank = max(time_rank, 1 if has_log else 2)
            notes.append("Single logarithmic loop detected" if has_log else "Single linear loop detected")

        if has_sort:
            time_rank = max(time_rank, 4 if depth >= 1 and not has_log else 3)
            notes.append("Sorting call detected (O(n log n))")
        if has_alloc and depth >= 1:
            space_rank = max(space_rank, 4 if depth >= 2 else 2)
            notes.append("Dynamic container allocation alongside loop")

        suggestion = None
        if time_rank >= 6:
            suggestion = "Consider memoization or dynamic programming to avoid exponential recursion."
        elif time_rank >= 4:
            suggestion = "Consider hash-map lookup, sorting + two pointers, or hoisting invariant work outside inner loops."

        return {
            "name": name,
            "line": line,
            "time": _format_big_o(time_rank),
            "space": _format_big_o(space_rank),
            "time_rank": time_rank,
            "space_rank": space_rank,
            "loop_depth": depth,
            "recursive": recursive,
            "notes": notes or ["Constant-time statements detected"],
            "suggestion": suggestion,
        }

    items: list[dict[str, Any]] = []
    for n in _walk(root):
        if n.type in FUNC_NODE_TYPES:
            fname = _extract_func_name(n, source_bytes)
            if fname:
                items.append(eval_scope(f"{fname}()", n.start_point[0] + 1, n, fname))

    if not items:
        items.append(eval_scope(f"{language.upper()} module", 1, root, None))

    items.sort(key=lambda x: x["line"])
    max_t = max(i["time_rank"] for i in items)
    max_s = max(i["space_rank"] for i in items)
    for i in items:
        i.pop("time_rank", None)
        i.pop("space_rank", None)

    return {
        "analysis_basis": "tree-sitter-ast",
        "parse_ok": True,
        "parse_error": None,
        "overall_time": _format_big_o(max_t),
        "overall_space": _format_big_o(max_s),
        "functions": items[:20],
        "disclaimer": (
            f"Derived from tree-sitter {language.upper()} AST loop nesting, recursion, and sort calls; "
            "actual runtime depends on input shape."
        ),
    }


def detect_clike_smells_ast(language: str, code: str) -> Optional[list[dict[str, Any]]]:
    """Detect structural code smells via tree-sitter AST (no comment false positives)."""
    tree, source_bytes = parse_tree(language, code)
    if tree is None:
        return None
    root = tree.root_node
    smells: list[dict[str, Any]] = []
    magic_hits: list[Any] = []

    for n in _walk(root):
        line = n.start_point[0] + 1
        if n.type in FUNC_NODE_TYPES:
            fname = _extract_func_name(n, source_bytes) or "anonymous"
            loc = n.end_point[0] - n.start_point[0] + 1
            branches = sum(1 for sub in _walk(n) if sub.type in (BRANCH_NODE_TYPES | LOOP_NODE_TYPES | CATCH_NODE_TYPES))
            if loc > 50 or branches > 10:
                smells.append({
                    "type": "god_function",
                    "severity": "high",
                    "line": line,
                    "message": f"Function '{fname}()' spans {loc} lines with {branches} control branches.",
                    "suggestion": "Split into smaller single-responsibility helper functions.",
                })
            nest = _max_nesting_depth(n)
            if nest > 3:
                smells.append({
                    "type": "deep_nesting",
                    "severity": "medium",
                    "line": line,
                    "message": f"Function '{fname}()' has AST nesting depth {nest} (> 3).",
                    "suggestion": "Use early returns (guard clauses) or extract nested blocks.",
                })
        elif n.type in CATCH_NODE_TYPES:
            body = n.child_by_field_name("body")
            if body is not None and not [c for c in body.named_children if c.type != "comment"]:
                smells.append({
                    "type": "empty_catch",
                    "severity": "medium",
                    "line": line,
                    "message": "Empty catch block silently swallows runtime exceptions.",
                    "suggestion": "Log, rethrow, or explicitly handle the caught exception.",
                })
        elif n.type in ("number", "decimal_integer_literal", "decimal_floating_point_literal", "number_literal"):
            raw = _node_text(n, source_bytes).rstrip("lLfFuU")
            try:
                val = float(raw) if "." in raw else int(raw)
                if val not in TRIVIAL_NUMBERS:
                    magic_hits.append(val)
            except ValueError:
                pass

    if len(magic_hits) >= 3:
        uniq = ", ".join(str(v) for v in list(dict.fromkeys(magic_hits))[:4])
        smells.append({
            "type": "magic_numbers",
            "severity": "low",
            "line": 1,
            "message": f"Hardcoded numeric literals found ({uniq}).",
            "suggestion": "Replace unexplained literals with named constants.",
        })

    return smells[:10]


def analyze_js_ast_findings(code: str) -> list[dict[str, Any]]:
    """High-precision tree-sitter AST lint rules for JavaScript (low false positives)."""
    tree, source_bytes = parse_tree("javascript", code)
    if tree is None:
        return []
    root = tree.root_node
    if root.has_error:
        return []

    findings: list[dict[str, Any]] = []
    seen: set[tuple[str, int]] = set()

    def add(rule_code: str, category: str, severity: str, line: int, msg: str, evidence: str, suggestion: str) -> None:
        key = (rule_code, line)
        if key in seen:
            return
        seen.add(key)
        findings.append({
            "code": rule_code,
            "category": category,
            "severity": severity,
            "line": line,
            "message": msg,
            "evidence": evidence[:200],
            "suggestion": suggestion,
        })

    for n in _walk(root):
        line = n.start_point[0] + 1
        if n.type == "catch_clause":
            body = n.child_by_field_name("body")
            if body is not None and not [c for c in body.named_children if c.type != "comment"]:
                add(
                    "JS_EMPTY_CATCH",
                    "code_smell",
                    "warning",
                    line,
                    "Empty catch block silently swallows errors.",
                    _node_text(n, source_bytes)[:120],
                    "Log, rethrow, or handle the caught error explicitly.",
                )
        elif n.type == "debugger_statement":
            add(
                "JS_DEBUGGER",
                "style_warning",
                "warning",
                line,
                "Leftover 'debugger' statement pauses execution in DevTools.",
                "debugger;",
                "Remove the debugger statement before committing.",
            )
        elif n.type == "call_expression":
            fn = n.child_by_field_name("function")
            if fn and _node_text(fn, source_bytes).strip() == "eval":
                add(
                    "JS_EVAL",
                    "security",
                    "warning",
                    line,
                    "Avoid eval() — executes arbitrary JavaScript strings.",
                    _node_text(n, source_bytes)[:120],
                    "Use JSON.parse() or a safe structured lookup instead of eval().",
                )
        elif n.type == "new_expression":
            ctor = n.child_by_field_name("constructor")
            if ctor and _node_text(ctor, source_bytes).strip() == "Function":
                add(
                    "JS_NEW_FUNCTION",
                    "security",
                    "warning",
                    line,
                    "Avoid new Function() — equivalent to eval() code injection risk.",
                    _node_text(n, source_bytes)[:120],
                    "Refactor dynamic code generation into standard functions or data tables.",
                )
        elif n.type == "statement_block":
            children = [c for c in n.named_children if c.type != "comment"]
            for idx, stmt in enumerate(children[:-1]):
                if stmt.type in TERMINATOR_TYPES:
                    nxt = children[idx + 1]
                    # Skip function declarations hoisted in JS
                    if nxt.type == "function_declaration":
                        continue
                    add(
                        "JS_UNREACHABLE",
                        "logic_warning",
                        "warning",
                        nxt.start_point[0] + 1,
                        f"Unreachable code detected after '{stmt.type.replace('_statement', '')}'.",
                        _node_text(nxt, source_bytes)[:120],
                        "Remove dead statements or check branch conditions.",
                    )
                    break

    return findings[:15]
