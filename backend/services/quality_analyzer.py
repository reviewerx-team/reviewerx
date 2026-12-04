import json
import re
import sys
from typing import Any
from radon.complexity import cc_visit
from radon.metrics import mi_visit
from services.runner import run_tool_on_code


def analyze_quality(language: str, code: str) -> dict[str, Any]:
    lines = code.splitlines()
    total_lines = len(lines)
    non_empty_lines = sum(1 for ln in lines if ln.strip())

    result: dict[str, Any] = {
        "language": language,
        "total_lines": total_lines,
        "code_lines": non_empty_lines,
        "maintainability_score": 85.0,
        "grade": "A",
        "complexity_items": [],
        "security_issues": [],
    }

    if language == "python":
        # 1. Radon Maintainability Index (0-100)
        try:
            mi_score = round(float(mi_visit(code, multi=True)), 1)
            result["maintainability_score"] = mi_score
            result["grade"] = "A" if mi_score >= 70 else ("B" if mi_score >= 45 else "C")
        except Exception:
            result["maintainability_score"] = 50.0
            result["grade"] = "B"

        # 2. Radon Cyclomatic Complexity per function/class
        try:
            blocks = cc_visit(code)
            result["complexity_items"] = [
                {
                    "name": b.name,
                    "line": b.lineno,
                    "complexity": b.complexity,
                    "risk": "Low" if b.complexity <= 5 else ("Moderate" if b.complexity <= 10 else "High"),
                }
                for b in blocks
            ]
        except Exception:
            pass

        # 3. Bandit Security Scan (via sys.executable so Smart App Control allows it)
        rc, stdout, _stderr = run_tool_on_code(
            code=code,
            filename="snippet.py",
            command_builder=lambda path: [sys.executable, "-m", "bandit", "-f", "json", "-q", path],
            timeout_seconds=8,
        )
        if rc >= 0 and stdout.strip():
            try:
                b_data = json.loads(stdout)
                for item in b_data.get("results", []):
                    result["security_issues"].append(
                        {
                            "test_id": item.get("test_id"),
                            "severity": item.get("issue_severity", "MEDIUM").lower(),
                            "line": item.get("line_number"),
                            "message": item.get("issue_text"),
                            "more_info": item.get("more_info"),
                        }
                    )
            except json.JSONDecodeError:
                pass
    else:
        # Universal structural quality estimate for JS, Java, and C++
        branches = len(re.findall(r"\b(if|else if|for|while|switch|case|catch)\b", code))
        score = max(30.0, round(100.0 - branches * 3.5 - max(0, non_empty_lines - 40) * 0.4, 1))
        result["maintainability_score"] = score
        result["grade"] = "A" if score >= 75 else ("B" if score >= 50 else "C")
        result["complexity_items"] = [
            {
                "name": f"{language.upper()} snippet control flow",
                "line": 1,
                "complexity": branches + 1,
                "risk": "Low" if branches <= 4 else ("Moderate" if branches <= 9 else "High"),
            }
        ]

    return result