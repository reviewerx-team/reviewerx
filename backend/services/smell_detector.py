import ast
import re
from collections import Counter
from typing import Any
from services.ast_parser import detect_clike_smells_ast

TRIVIAL_NUMBERS = {0, 1, -1, 2, 10, 100}


def _find_duplicate_blocks(code: str, window: int = 4) -> list[dict[str, Any]]:
    """Find repeated non-trivial normalized line windows."""
    norm_lines: list[tuple[int, str]] = []
    for idx, raw in enumerate(code.splitlines(), start=1):
        s = raw.strip()
        if not s or s.startswith(("#", "//", "/*", "*", "import ", "from ", "#include")):
            continue
        if s in ("{", "}", "pass", "return", "else:", "try:", "finally:"):
            continue
        norm_lines.append((idx, re.sub(r"\s+", " ", s)))

    if len(norm_lines) < window * 2:
        return []

    seen: dict[tuple[str, ...], list[int]] = {}
    for i in range(len(norm_lines) - window + 1):
        key = tuple(line for _, line in norm_lines[i : i + window])
        seen.setdefault(key, []).append(norm_lines[i][0])

    smells: list[dict[str, Any]] = []
    reported_lines: set[int] = set()
    for _key, starts in seen.items():
        # Ensure occurrences do not overlap within the window
        unique_starts: list[int] = []
        for st in starts:
            if not unique_starts or st >= unique_starts[-1] + window:
                unique_starts.append(st)
        if len(unique_starts) >= 2 and unique_starts[0] not in reported_lines:
            reported_lines.add(unique_starts[0])
            smells.append({
                "type": "duplicate_code",
                "severity": "medium",
                "line": unique_starts[0],
                "message": f"Repeated {window}-line block detected at lines {', '.join(str(x) for x in unique_starts[:4])}.",
                "suggestion": "Extract repeated logic into a reusable helper function.",
            })
            if len(smells) >= 3:
                break
    return smells


def _detect_python_smells(code: str) -> list[dict[str, Any]]:
    smells: list[dict[str, Any]] = []
    try:
        tree = ast.parse(code)
    except SyntaxError:
        return _find_duplicate_blocks(code)

    # 1. God functions (long or too many branches) & deep nesting
    branch_types = (ast.If, ast.For, ast.AsyncFor, ast.While, ast.Try, ast.With, ast.ExceptHandler)

    def check_nesting(node: ast.AST, depth: int = 0) -> int:
        max_d = depth
        for child in ast.iter_child_nodes(node):
            if isinstance(child, (ast.If, ast.For, ast.AsyncFor, ast.While, ast.Try, ast.With)):
                # Avoid double-counting elif chains as nested depth
                is_elif = isinstance(node, ast.If) and child in node.orelse and isinstance(child, ast.If)
                nd = depth if is_elif else depth + 1
                max_d = max(max_d, check_nesting(child, nd))
            elif isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                continue
            else:
                max_d = max(max_d, check_nesting(child, depth))
        return max_d

    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            end_line = getattr(node, "end_lineno", node.lineno) or node.lineno
            loc = end_line - node.lineno + 1
            branches = sum(1 for sub in ast.walk(node) if isinstance(sub, branch_types))
            if loc > 50 or branches > 10:
                smells.append({
                    "type": "god_function",
                    "severity": "high",
                    "line": node.lineno,
                    "message": f"Function '{node.name}()' spans {loc} lines with {branches} control branches.",
                    "suggestion": "Split into smaller single-responsibility helper functions.",
                })
            nest = check_nesting(node, 0)
            if nest > 3:
                smells.append({
                    "type": "deep_nesting",
                    "severity": "medium",
                    "line": node.lineno,
                    "message": f"Function '{node.name}()' has nesting depth {nest} (> 3).",
                    "suggestion": "Use early returns (guard clauses) or extract nested blocks.",
                })
        elif isinstance(node, ast.ExceptHandler):
            if len(node.body) == 1 and isinstance(node.body[0], ast.Pass):
                smells.append({
                    "type": "empty_except",
                    "severity": "medium",
                    "line": node.lineno,
                    "message": "Silent 'except: pass' block hides runtime errors.",
                    "suggestion": "Catch specific exception types and log or handle the error explicitly.",
                })

    # Module-level deep nesting
    top_nest = check_nesting(tree, 0)
    if top_nest > 3:
        smells.append({
            "type": "deep_nesting",
            "severity": "medium",
            "line": 1,
            "message": f"Top-level code has nesting depth {top_nest} (> 3).",
            "suggestion": "Wrap logic in functions with early returns to reduce nesting.",
        })

    # 2. Magic numbers (skip uppercase constant assignments)
    const_nodes: set[int] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign):
            if all(isinstance(t, ast.Name) and t.id.isupper() for t in node.targets):
                for sub in ast.walk(node.value):
                    const_nodes.add(id(sub))

    magic_hits: list[tuple[int, Any]] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
            if id(node) in const_nodes or node.value in TRIVIAL_NUMBERS:
                continue
            magic_hits.append((getattr(node, "lineno", 1), node.value))

    if magic_hits:
        counts = Counter(val for _, val in magic_hits)
        first_line, sample_val = magic_hits[0]
        if len(magic_hits) >= 2 or any(c >= 2 for c in counts.values()):
            uniq = ", ".join(str(v) for v, _ in counts.most_common(4))
            smells.append({
                "type": "magic_numbers",
                "severity": "low",
                "line": first_line,
                "message": f"Hardcoded numeric literals found ({uniq}).",
                "suggestion": "Replace unexplained literals with named UPPER_CASE constants.",
            })

    smells.extend(_find_duplicate_blocks(code))
    return smells[:12]


def _detect_clike_smells(code: str) -> list[dict[str, Any]]:
    smells: list[dict[str, Any]] = []
    lines = code.splitlines()
    clean = re.sub(
        r'/\*.*?\*/|//[^\n]*|"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'',
        " ",
        code,
        flags=re.DOTALL,
    )
    clean_lines = clean.splitlines()

    # 1. Nesting depth & long functions
    brace_depth = 0
    max_depth = 0
    max_depth_line = 1
    for idx, ln in enumerate(clean_lines, start=1):
        if re.search(r"\b(if|for|while|switch|try)\b", ln):
            if brace_depth + 1 > max_depth:
                max_depth = brace_depth + 1
                max_depth_line = idx
        brace_depth += ln.count("{") - ln.count("}")
        brace_depth = max(0, brace_depth)
    if max_depth > 4:
        smells.append({
            "type": "deep_nesting",
            "severity": "medium",
            "line": max_depth_line,
            "message": f"Estimated block nesting depth {max_depth} (> 4 including scope).",
            "suggestion": "Use early returns or extract nested control blocks into helpers.",
        })

    # 2. Empty catch block
    if m := re.search(r"\bcatch\s*\([^)]*\)\s*\{\s*\}", clean):
        line_no = clean[: m.start()].count("\n") + 1
        smells.append({
            "type": "empty_catch",
            "severity": "medium",
            "line": line_no,
            "message": "Empty catch block silently swallows errors.",
            "suggestion": "Log, rethrow, or handle the caught exception explicitly.",
        })

    # 3. Long file / God snippet check
    non_empty = sum(1 for ln in lines if ln.strip())
    if non_empty > 80:
        smells.append({
            "type": "large_module",
            "severity": "low",
            "line": 1,
            "message": f"File contains {non_empty} non-empty lines; consider modularizing.",
            "suggestion": "Break large scripts into focused modules or helper functions.",
        })

    # 4. Magic numbers
    nums = [
        float(m.group(0)) if "." in m.group(0) else int(m.group(0))
        for m in re.finditer(r"(?<![A-Za-z0-9_])\d+(?:\.\d+)?(?![A-Za-z0-9_])", clean)
    ]
    non_trivial = [n for n in nums if n not in TRIVIAL_NUMBERS]
    if len(non_trivial) >= 3:
        uniq = ", ".join(str(v) for v, _ in Counter(non_trivial).most_common(4))
        smells.append({
            "type": "magic_numbers",
            "severity": "low",
            "line": 1,
            "message": f"Multiple hardcoded numeric literals found ({uniq}).",
            "suggestion": "Extract meaningful numbers into named constants.",
        })

    smells.extend(_find_duplicate_blocks(code))
    return smells[:12]


def analyze_smells(language: str, code: str) -> dict[str, Any]:
    if language == "python":
        smells = _detect_python_smells(code)
        basis = "python-ast"
    else:
        ast_smells = detect_clike_smells_ast(language, code)
        if ast_smells is not None:
            smells = [*ast_smells, *_find_duplicate_blocks(code)][:12]
            basis = "tree-sitter-ast"
        else:
            smells = _detect_clike_smells(code)
            basis = "heuristic-parser"
    return {
        "analysis_basis": basis,
        "smell_count": len(smells),
        "smells": smells,
    }


def compute_composite_grade(
    *,
    maintainability_score: float = 85.0,
    error_count: int = 0,
    warning_count: int = 0,
    security_high: int = 0,
    security_medium: int = 0,
    security_low: int = 0,
    smells: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Transparent composite A–F quality grade (0–100)."""
    smell_list = smells or []
    error_penalty = min(36.0, error_count * 12.0)
    warning_penalty = min(16.0, warning_count * 4.0)
    security_penalty = min(40.0, security_high * 15.0 + security_medium * 8.0 + security_low * 3.0)
    smell_penalty = min(
        24.0,
        sum(
            8.0 if s.get("severity") == "high" else (5.0 if s.get("severity") == "medium" else 2.0)
            for s in smell_list
        ),
    )
    maint_penalty = round(max(0.0, (70.0 - float(maintainability_score)) * 0.3), 1)
    maint_penalty = min(15.0, maint_penalty)

    score = round(
        max(0.0, min(100.0, 100.0 - error_penalty - warning_penalty - security_penalty - smell_penalty - maint_penalty)),
        1,
    )
    if score >= 90:
        grade = "A"
    elif score >= 75:
        grade = "B"
    elif score >= 60:
        grade = "C"
    elif score >= 45:
        grade = "D"
    else:
        grade = "F"

    return {
        "score": score,
        "grade": grade,
        "breakdown": {
            "base": 100.0,
            "error_penalty": error_penalty,
            "warning_penalty": warning_penalty,
            "security_penalty": security_penalty,
            "smell_penalty": smell_penalty,
            "maintainability_penalty": maint_penalty,
        },
    }
