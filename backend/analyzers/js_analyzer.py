import re
from schemas import Finding
from services.ast_parser import analyze_js_ast_findings
from services.runner import run_tool_on_code


def analyze_javascript(code: str) -> list[Finding]:
    findings: list[Finding] = []

    returncode, _stdout, stderr = run_tool_on_code(
        code=code,
        filename="snippet.js",
        command_builder=lambda path: ["node", "--check", path],
    )

    if returncode == 0:
        for issue in analyze_js_ast_findings(code):
            findings.append(
                Finding(
                    language="javascript",
                    tool="tree-sitter",
                    code=issue["code"],
                    category=issue["category"],
                    severity=issue["severity"],
                    message=issue["message"],
                    line=issue["line"],
                    evidence=issue["evidence"],
                    suggestion=issue["suggestion"],
                )
            )
        return findings

    if returncode < 0:
        findings.append(
            Finding(
                language="javascript",
                tool="node",
                category="analyzer_unavailable" if returncode == -2 else "analyzer_error",
                severity="info",
                message=stderr.strip() or "Node.js analyzer could not run.",
            )
        )
        return findings

    # Extract line number (handles Windows C:\ paths cleanly by matching snippet.js:<line>)
    line_match = re.search(r"snippet\.js:(\d+)", stderr)
    line_no = int(line_match.group(1)) if line_match else None

    # Extract the SyntaxError message
    err_match = re.search(r"(SyntaxError: .+)", stderr)
    message = err_match.group(1).strip() if err_match else "JavaScript syntax error"

    findings.append(
        Finding(
            language="javascript",
            tool="node",
            code="JS_SYNTAX",
            category="syntax_error",
            severity="error",
            message=message,
            line=line_no,
            evidence=stderr.strip()[:400],
            suggestion="Check brackets, parentheses, quotes, and variable declarations near this line.",
        )
    )
    return findings