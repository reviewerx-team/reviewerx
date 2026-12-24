import json
from typing import Any, Optional
from services.llm_provider import generate_text

FRAMEWORK_MAP = {
    "python": "pytest",
    "javascript": "Jest",
    "java": "JUnit 5",
    "cpp": "C++ assert",
}


def generate_unit_tests(
    language: str,
    code: str,
    provider: Optional[str] = None,
) -> dict[str, Any]:
    framework = FRAMEWORK_MAP.get(language, "standard unit tests")

    prompt = f"""You are ReviewerX, a software testing assistant.
Language: {language}
Target test framework: {framework}

Generate 3 to 5 concise, high-value unit tests covering normal cases and tricky edge cases (zero, empty, negative, boundary values, or invalid inputs) for the source code below.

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
            "edge_cases": [],
            "test_code": "",
            "model_used": None,
            "error": err or "All AI models are temporarily busy. Please try again in a moment.",
        }

    try:
        data = json.loads(raw_text)
        return {
            "success": True,
            "framework": data.get("framework", framework),
            "edge_cases": data.get("edge_cases", []),
            "test_code": data.get("test_code", ""),
            "model_used": model_used,
            "error": None,
        }
    except Exception as exc:
        print(f"[Test Generator Parse Warning - {model_used}] {exc}")
        return {
            "success": False,
            "framework": framework,
            "edge_cases": [],
            "test_code": "",
            "model_used": model_used,
            "error": "AI returned malformed test output. Please try again.",
        }