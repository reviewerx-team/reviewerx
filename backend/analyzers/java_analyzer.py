import re
from schemas import Finding
from services.runner import run_tool_on_code


def _extract_public_class_name(code: str) -> str:
    """Extract the public class name while ignoring comments and string literals."""
    stripped = re.sub(
        r'/\*.*?\*/|//[^\n]*|"(?:\\.|[^"\\\n])*"',
        " ",
        code,
        flags=re.DOTALL,
    )
    match = re.search(r"\bpublic\s+class\s+([A-Za-z_]\w*)", stripped)
    return f"{match.group(1)}.java" if match else "Main.java"


def analyze_java(code: str) -> list[Finding]:
    findings: list[Finding] = []

    # Match Java's rule: public class Foo must live in Foo.java
    filename = _extract_public_class_name(code)

    returncode, _stdout, stderr = run_tool_on_code(
        code=code,
        filename=filename,
        command_builder=lambda path: ["javac", "-Xlint:all", path],
        timeout_seconds=10,
    )

    if returncode < 0:
        findings.append(
            Finding(
                language="java",
                tool="javac",
                category="analyzer_unavailable" if returncode == -2 else "analyzer_error",
                severity="info",
                message=stderr.strip() or "Java compiler (javac) is not available.",
            )
        )
        return findings

    pattern = re.compile(rf"{re.escape(filename)}:(\d+):\s*(error|warning):\s*(.+)")
    for line in stderr.splitlines():
        match = pattern.search(line)
        if match:
            line_no = int(match.group(1))
            sev = "error" if match.group(2) == "error" else "warning"
            msg = match.group(3).strip()
            findings.append(
                Finding(
                    language="java",
                    tool="javac",
                    code="JAVAC_" + sev.upper(),
                    category="compilation_error" if sev == "error" else "compiler_warning",
                    severity=sev,
                    message=msg,
                    line=line_no,
                    evidence=line.strip(),
                    suggestion="Review semicolons, variable types, and class/method braces near this line.",
                )
            )

    return findings