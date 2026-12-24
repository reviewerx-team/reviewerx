import os
import re
from schemas import Finding
from services.runner import run_tool_on_code


def analyze_cpp(code: str) -> list[Finding]:
    findings: list[Finding] = []

    returncode, _stdout, stderr = run_tool_on_code(
        code=code,
        filename="snippet.cpp",
        command_builder=lambda path: [
            "g++",
            "-Wall",
            "-Wextra",
            "-Wreturn-type",
            "-c",
            "-o",
            os.devnull,
            path,
        ],
        timeout_seconds=10,
    )

    if returncode < 0:
        is_missing = returncode == -2
        findings.append(
            Finding(
                language="cpp",
                tool="g++",
                category="analyzer_unavailable" if is_missing else "analyzer_error",
                severity="info",
                message=(
                    "g++ compiler is not installed on this machine yet. Install MinGW/MSYS2 or run via Docker to enable C++ checks."
                    if is_missing
                    else (stderr.strip() or "C++ analyzer failed to complete.")
                ),
                evidence=stderr.strip() or None,
            )
        )
        return findings

    pattern = re.compile(r"snippet\.cpp:(\d+)(?::(\d+))?:\s*(fatal error|error|warning):\s*(.+)")
    for line in stderr.splitlines():
        match = pattern.search(line)
        if match:
            line_no = int(match.group(1))
            col_no = int(match.group(2)) if match.group(2) else None
            raw_sev = match.group(3)
            sev = "warning" if raw_sev == "warning" else "error"
            msg = match.group(4).strip()
            findings.append(
                Finding(
                    language="cpp",
                    tool="g++",
                    code="CPP_" + sev.upper(),
                    category="compilation_error" if sev == "error" else "compiler_warning",
                    severity=sev,
                    message=msg,
                    line=line_no,
                    column=col_no,
                    evidence=line.strip(),
                    suggestion="Check missing semicolons, #include headers, and variable types near this line.",
                )
            )

    return findings