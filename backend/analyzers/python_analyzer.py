import ast
import json
import sys
from schemas import Finding
from services.runner import run_tool_on_code


def analyze_python(code: str) -> list[Finding]:
    findings: list[Finding] = []

    # 1. Deterministic syntax check via Python AST
    try:
        ast.parse(code)
    except SyntaxError as exc:
        findings.append(
            Finding(
                language="python",
                tool="python-ast",
                code="SYNTAX",
                category="syntax_error",
                severity="error",
                message=exc.msg or "Invalid Python syntax",
                line=exc.lineno,
                column=exc.offset,
                evidence=(exc.text or "").strip() or None,
                suggestion="Check colons, indentation, quotes, and matching brackets near this line.",
            )
        )
        return findings

    # 2. Static linting via Ruff (JSON output)
    returncode, stdout, stderr = run_tool_on_code(
        code=code,
        filename="snippet.py",
        command_builder=lambda path: [
            sys.executable,
            "-m",
            "ruff",
            "check",
            "--output-format",
            "json",
            path,
        ],
    )

    if returncode < 0:
        findings.append(
            Finding(
                language="python",
                tool="ruff",
                category="analyzer_unavailable" if returncode == -2 else "analyzer_error",
                severity="info",
                message=stderr.strip() or "Ruff analyzer could not run.",
            )
        )
        return findings

    if stdout.strip():
        try:
            ruff_issues = json.loads(stdout)
            for issue in ruff_issues:
                rule_code = issue.get("code", "")
                loc = issue.get("location") or {}
                fix_info = issue.get("fix") or {}
                severity = "error" if rule_code.startswith("F82") else "warning"

                findings.append(
                    Finding(
                        language="python",
                        tool="ruff",
                        code=rule_code or None,
                        category="lint_issue",
                        severity=severity,
                        message=issue.get("message", "Lint issue detected"),
                        line=loc.get("row"),
                        column=loc.get("column"),
                        evidence=f"Ruff rule {rule_code}: {issue.get('message', '')}",
                        suggestion=fix_info.get("message"),
                    )
                )
        except json.JSONDecodeError:
            pass

    return findings