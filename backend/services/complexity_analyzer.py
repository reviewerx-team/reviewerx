import ast
import re
from typing import Any
from services.ast_parser import analyze_clike_complexity_ast


def _has_log_update_py(node: ast.AST) -> bool:
    """Detect halving/doubling loop progress (e.g., n //= 2, i *= 2, n >>= 1)."""
    for sub in ast.walk(node):
        if isinstance(sub, ast.AugAssign) and isinstance(
            sub.op, (ast.FloorDiv, ast.Div, ast.Mult, ast.RShift, ast.LShift)
        ):
            if isinstance(sub.value, ast.Constant) and isinstance(sub.value.value, (int, float)):
                if sub.value.value >= 2:
                    return True
        elif isinstance(sub, ast.Assign) and isinstance(sub.value, ast.BinOp):
            if isinstance(sub.value.op, (ast.FloorDiv, ast.Div, ast.Mult, ast.RShift, ast.LShift)):
                if isinstance(sub.value.right, ast.Constant) and isinstance(sub.value.right.value, (int, float)):
                    if sub.value.right.value >= 2:
                        return True
    return False


def _has_sort_call_py(node: ast.AST) -> bool:
    for sub in ast.walk(node):
        if isinstance(sub, ast.Call):
            if isinstance(sub.func, ast.Name) and sub.func.id == "sorted":
                return True
            if isinstance(sub.func, ast.Attribute) and sub.func.attr == "sort":
                return True
    return False


def _loop_depth_py(node: ast.AST) -> tuple[int, bool]:
    """Return (max_nested_loop_depth, has_log_loop)."""
    max_depth = 0
    any_log = False

    def walk(cur: ast.AST, depth: int) -> None:
        nonlocal max_depth, any_log
        for child in ast.iter_child_nodes(cur):
            if isinstance(child, (ast.For, ast.AsyncFor, ast.While)):
                next_depth = depth + 1
                max_depth = max(max_depth, next_depth)
                if isinstance(child, ast.While) and _has_log_update_py(child):
                    any_log = True
                walk(child, next_depth)
            elif isinstance(child, (ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp)):
                next_depth = depth + len(child.generators)
                max_depth = max(max_depth, next_depth)
                walk(child, next_depth)
            elif isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and cur is not node:
                # Don't conflate nested helper functions with parent loop depth
                continue
            else:
                walk(child, depth)

    walk(node, 0)
    return max_depth, any_log


def _has_growth_in_loop_py(node: ast.AST) -> bool:
    growth_attrs = {"append", "extend", "insert", "add", "update"}
    for sub in ast.walk(node):
        if isinstance(sub, (ast.For, ast.AsyncFor, ast.While)):
            for inner in ast.walk(sub):
                if isinstance(inner, ast.Call) and isinstance(inner.func, ast.Attribute):
                    if inner.func.attr in growth_attrs:
                        return True
        if isinstance(sub, (ast.ListComp, ast.SetComp, ast.DictComp)):
            return True
    return False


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


def _estimate_py_scope(name: str, line: int, node: ast.AST, fn_name: str | None) -> dict[str, Any]:
    depth, has_log = _loop_depth_py(node)
    has_sort = _has_sort_call_py(node)
    self_calls = 0
    if fn_name:
        for sub in ast.walk(node):
            if isinstance(sub, ast.Call) and isinstance(sub.func, ast.Name) and sub.func.id == fn_name:
                self_calls += 1

    recursive = self_calls > 0
    notes: list[str] = []
    time_rank = 0
    space_rank = 0

    if recursive:
        if self_calls >= 2:
            time_rank = max(time_rank, 6)
            space_rank = max(space_rank, 2)
            notes.append(f"Branching recursion ({self_calls} self-calls) detected")
        elif _has_log_update_py(node) or re.search(r"//\s*2", ast.unparse(node)):
            time_rank = max(time_rank, 1)
            space_rank = max(space_rank, 1)
            notes.append("Single divide-and-conquer recursive call detected")
        else:
            time_rank = max(time_rank, 2)
            space_rank = max(space_rank, 2)
            notes.append("Linear recursion stack detected")

    if depth >= 3:
        time_rank = max(time_rank, 5)
        notes.append(f"Loop nesting depth {depth} detected")
    elif depth == 2:
        time_rank = max(time_rank, 3 if has_log else 4)
        notes.append("Nested loop with logarithmic step detected" if has_log else "Nested loop depth 2 detected")
    elif depth == 1:
        time_rank = max(time_rank, 1 if has_log else 2)
        notes.append("Single logarithmic loop detected" if has_log else "Single linear loop detected")

    if has_sort:
        if depth >= 1 and not has_log:
            time_rank = max(time_rank, 4)
            notes.append("Sorting call inside function/loop scope")
        else:
            time_rank = max(time_rank, 3)
            notes.append("Built-in sorting call (O(n log n))")

    if _has_growth_in_loop_py(node):
        space_rank = max(space_rank, 4 if depth >= 2 else 2)
        notes.append("Dynamic container allocation inside loop/comprehension")

    suggestion = None
    if time_rank >= 6:
        suggestion = "Consider memoization (functools.lru_cache) or bottom-up dynamic programming to avoid exponential recomputation."
    elif time_rank >= 4:
        suggestion = "Consider a hash map/set lookup, sorting + two pointers, or moving invariant work outside inner loops."
    elif has_sort and depth >= 1:
        suggestion = "Verify whether sorting can run once outside the loop."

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


def _analyze_python_complexity(code: str) -> dict[str, Any]:
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return {
            "analysis_basis": "python-ast",
            "parse_ok": False,
            "parse_error": f"Line {exc.lineno or '?'}: {exc.msg or 'Syntax error'}",
            "overall_time": "N/A",
            "overall_space": "N/A",
            "functions": [],
            "disclaimer": "Fix syntax errors to calculate static Big-O estimates.",
        }

    items: list[dict[str, Any]] = []
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            items.append(_estimate_py_scope(f"{node.name}()", node.lineno, node, node.name))

    # Include top-level module loops/sorts when present or when no functions exist
    top_only = ast.Module(
        body=[s for s in tree.body if not isinstance(s, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))],
        type_ignores=[],
    )
    top_item = _estimate_py_scope("<module>", 1, top_only, None)
    if not items or top_item["time_rank"] > 0 or top_item["space_rank"] > 0:
        items.append(top_item)

    items.sort(key=lambda x: x["line"])
    max_time = max(i["time_rank"] for i in items)
    max_space = max(i["space_rank"] for i in items)
    for i in items:
        i.pop("time_rank", None)
        i.pop("space_rank", None)

    return {
        "analysis_basis": "python-ast",
        "parse_ok": True,
        "parse_error": None,
        "overall_time": _format_big_o(max_time),
        "overall_space": _format_big_o(max_space),
        "functions": items,
        "disclaimer": (
            "Asymptotic estimates are derived statically from AST loop depth, recursion structure, "
            "and sorting calls; actual runtime depends on input shape."
        ),
    }


def _strip_comments_and_strings(code: str) -> str:
    return re.sub(
        r'/\*.*?\*/|//[^\n]*|"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'',
        " ",
        code,
        flags=re.DOTALL,
    )


def _analyze_clike_complexity(language: str, code: str) -> dict[str, Any]:
    clean = _strip_comments_and_strings(code)
    lines = clean.splitlines()

    brace_depth = 0
    loop_depths: list[int] = []
    max_loop_depth = 0
    has_log = bool(re.search(r"(/=\s*2|>>=\s*1|\*=\s*2|<<=\s*1)", clean))
    has_sort = bool(re.search(r"\b(Arrays\.sort|Collections\.sort|std::sort|\.sort\s*\()", clean))
    has_alloc = bool(re.search(r"(\.push\s*\(|\.add\s*\(|push_back\s*\(|new\s+Array|new\s+HashMap|ArrayList|std::vector)", clean))

    for ln in lines:
        s = ln.strip()
        if re.search(r"\b(for|while)\s*\(", s):
            cur = len(loop_depths) + 1
            max_loop_depth = max(max_loop_depth, cur)
            if "{" in s:
                loop_depths.append(brace_depth)
        brace_depth += s.count("{") - s.count("}")
        while loop_depths and brace_depth <= loop_depths[-1]:
            loop_depths.pop()

    # Check direct recursion in named functions
    fn_names = re.findall(
        r"\b(?:function|def|public|private|protected|static|int|void|double|float|bool|boolean|auto|long)\s+(?:static\s+)?([A-Za-z_]\w*)\s*\(",
        clean,
    )
    skip = {"if", "for", "while", "switch", "catch", "main"}
    recursive_fn = None
    self_call_count = 0
    for name in dict.fromkeys(fn_names):
        if name in skip:
            continue
        occurrences = len(re.findall(rf"\b{re.escape(name)}\s*\(", clean))
        if occurrences >= 2:
            recursive_fn = name
            self_call_count = occurrences - 1
            if self_call_count >= 2:
                break

    time_rank = 0
    space_rank = 0
    notes: list[str] = []

    if recursive_fn:
        if self_call_count >= 2:
            time_rank = max(time_rank, 6)
            space_rank = max(space_rank, 2)
            notes.append(f"Possible branching recursion in {recursive_fn}()")
        else:
            time_rank = max(time_rank, 1 if has_log else 2)
            space_rank = max(space_rank, 1 if has_log else 2)
            notes.append(f"Possible recursion in {recursive_fn}()")

    if max_loop_depth >= 3:
        time_rank = max(time_rank, 5)
        notes.append(f"Estimated loop nesting depth {max_loop_depth}")
    elif max_loop_depth == 2:
        time_rank = max(time_rank, 3 if has_log else 4)
        notes.append("Estimated nested loop depth 2")
    elif max_loop_depth == 1:
        time_rank = max(time_rank, 1 if has_log else 2)
        notes.append("Logarithmic loop step detected" if has_log else "Single loop detected")

    if has_sort:
        time_rank = max(time_rank, 4 if max_loop_depth >= 2 else 3)
        notes.append("Sorting call detected (O(n log n))")

    if has_alloc and max_loop_depth >= 1:
        space_rank = max(space_rank, 4 if max_loop_depth >= 2 else 2)
        notes.append("Dynamic collection usage alongside loop")

    suggestion = None
    if time_rank >= 6:
        suggestion = "Consider memoization or dynamic programming to reduce exponential recursion."
    elif time_rank >= 4:
        suggestion = "Review nested loops for hash-based lookup or two-pointer optimizations."

    return {
        "analysis_basis": "heuristic-parser",
        "parse_ok": True,
        "parse_error": None,
        "overall_time": _format_big_o(time_rank),
        "overall_space": _format_big_o(space_rank),
        "functions": [
            {
                "name": f"{language.upper()} snippet",
                "line": 1,
                "time": _format_big_o(time_rank),
                "space": _format_big_o(space_rank),
                "loop_depth": max_loop_depth,
                "recursive": bool(recursive_fn),
                "notes": notes or ["Constant-time statements detected"],
                "suggestion": suggestion,
            }
        ],
        "disclaimer": (
            "Heuristic static estimate for "
            f"{language.upper()} based on loop nesting, recursion, and sort patterns; not a formal proof."
        ),
    }


def analyze_complexity(language: str, code: str) -> dict[str, Any]:
    if language == "python":
        return _analyze_python_complexity(code)
    ast_result = analyze_clike_complexity_ast(language, code)
    if ast_result is not None:
        return ast_result
    return _analyze_clike_complexity(language, code)
