import json
import os
from typing import Any
from dotenv import load_dotenv
from google import genai
from google.genai import types

load_dotenv()

MODEL_CHAIN = [
    os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite"),
    "gemini-3.8-flash",
    "gemini-4-hydrogen",
    "gemini-2.5-flash-lite",
]

FRAMEWORK_MAP = {
    "python": "pytest",
    "javascript": "Jest",
    "java": "JUnit 5",
    "cpp": "C++ assert",
}


def generate_unit_tests(language: str, code: str) -> dict[str, Any]:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    framework = FRAMEWORK_MAP.get(language, "standard unit tests")

    if not api_key:
        return {
            "success": False,
            "framework": framework,
            "edge_cases": [],
            "test_code": "",
            "error": "GEMINI_API_KEY is not configured.",
        }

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

    client = genai.Client(api_key=api_key)

    for model_name in dict.fromkeys(MODEL_CHAIN):
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.2,
                ),
            )
            data = json.loads(response.text)
            return {
                "success": True,
                "framework": data.get("framework", framework),
                "edge_cases": data.get("edge_cases", []),
                "test_code": data.get("test_code", ""),
                "error": None,
            }
        except Exception as exc:
            print(f"[Test Generator Warning - {model_name}] {exc}")

    return {
        "success": False,
        "framework": framework,
        "edge_cases": [],
        "test_code": "",
        "error": "All AI models are temporarily busy. Please try again in a moment.",
    }