import json
from typing import Any, Optional
from analyzers.router import run_analyzer
from services.llm_provider import generate_text

FRAMEWORK_MAP = {
    "python": "pytest",
    "javascript": "Jest",
    "java": "JUnit 5",
    "cpp": "C++ assert",
}

FILENAME_MAP = {
    "python": "test_snippet.py",
    "javascript": "snippet.test.js",
    "java": "SnippetTest.java",
    "cpp": "snippet_test.cpp",
}


def _check_test_syntax(language: str, test_code: str) -> tuple[bool, int, list[str]]:
    if not test_code.strip():
        return False, 0, []
    findings = run_analyzer(language, test_code)
    err_findings = [
        f for f in findings if f.category in ("syntax_error", "compilation_error")
    ]
    msgs = [f"Line {f.line or '?'}: {f.message}" for f in err_findings[:5]]
    return len(err_findings) == 0, len(err_findings), msgs


def generate_unit_tests(
    language: str,
    code: str,
    provider: Optional[str] = None,
) -> dict[str, Any]:
    framework = FRAMEWORK_MAP.get(language, "standard unit tests")
    suggested_filename = FILENAME_MAP.get(language, "tests.txt")

    prompt = f"""You are ReviewerX, a software testing assistant.
Language: {language}
Target test framework: {framework}

Generate 3 to 5 concise, high-value unit tests covering normal cases and tricky edge cases (zero, empty, negative, boundary values, or invalid inputs) for the source code below.
Ensure every test function definition and line is 100% valid {language} syntax.

Respond ONLY with valid JSON matching this exact structure:
{{
  "framework": "{framework}",
  "edge_cases": [
    "Short 1-line description of test case 1",
    "Short 1-line description of test case 2"
  ],
  "test_code": "Complete runnable unit test code string"
}}

--- SOURCE CODE START ---
{code}
--- SOURCE CODE END ---
"""

    raw_text, model_used, err = generate_text(
        prompt,
        json_mode=True,
        temperature=0.2,
        provider=provider,
    )
    if not raw_text:
        return {
            "success": False,
            "framework": framework,
            "suggested_filename": suggested_filename,
            "edge_cases": [],
            "test_code": "",
            "syntax_valid": False,
            "syntax_issues": 0,
            "model_used": None,
            "error": err or "All AI models are temporarily busy. Please try again in a moment.",
        }

    try:
        data = json.loads(raw_text)
        test_code = data.get("test_code", "")
        syntax_valid, syntax_issues, err_msgs = _check_test_syntax(language, test_code)

        # Single bounded deterministic repair retry when generated tests fail syntax check
        if not syntax_valid and err_msgs:
            repair_prompt = f"""Fix ONLY the syntax/compilation errors below in the {language} unit test code.
Preserve all test logic and respond ONLY with valid JSON:
{{"framework": "{data.get('framework', framework)}", "edge_cases": {json.dumps(data.get('edge_cases', []))}, "test_code": "Fixed complete test code"}}

--- ERRORS ---
{chr(10).join(err_msgs)}

--- TEST CODE ---
{test_code}
"""
            repaired_raw, repaired_model, _r_err = generate_text(
                repair_prompt,
                json_mode=True,
                temperature=0.1,
                provider=provider,
            )
            if repaired_raw:
                try:
                    repaired = json.loads(repaired_raw)
                    cand_code = repaired.get("test_code", "")
                    cand_ok, cand_issues, _ = _check_test_syntax(language, cand_code)
                    if cand_issues <= syntax_issues and cand_code.strip():
                        data = repaired
                        test_code = cand_code
                        syntax_valid, syntax_issues = cand_ok, cand_issues
                        model_used = repaired_model or model_used
                except Exception:
                    pass

        return {
            "success": True,
            "framework": data.get("framework", framework),
            "suggested_filename": suggested_filename,
            "edge_cases": data.get("edge_cases", []),
            "test_code": test_code,
            "syntax_valid": syntax_valid,
            "syntax_issues": syntax_issues,
            "model_used": model_used,
            "error": None,
        }
    except Exception as exc:
        print(f"[Test Generator Parse Warning - {model_used}] {exc}")
        return {
            "success": False,
            "framework": framework,
            "suggested_filename": suggested_filename,
            "edge_cases": [],
            "test_code": "",
            "syntax_valid": False,
            "syntax_issues": 0,
            "model_used": model_used,
            "error": "AI returned malformed test output. Please try again.",
        }