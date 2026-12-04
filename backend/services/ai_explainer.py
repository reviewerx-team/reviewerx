import json
import os
from typing import Optional
from dotenv import load_dotenv
from google import genai
from google.genai import types
from schemas import ExplainMode, Finding, Language

load_dotenv()

MODEL_CHAIN = [
    os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite"),
    "gemini-3.8-flash",
    "gemini-4-hydrogen",
    "gemini-2.5-flash-lite",
]


def enrich_with_ai(
    language: Language,
    code: str,
    findings: list[Finding],
    mode: ExplainMode = "beginner",
) -> tuple[list[Finding], bool, Optional[str], Optional[str]]:
    """
    Adds grounded AI explanations + a minimal corrected code snippet.
    Returns: (updated_findings, ai_enabled, ai_summary, fixed_code)
    """
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or not findings:
        return findings, False, None, None

    tone = (
        "Explain simply for a beginner student: state why it happened in plain English "
        "and give a short learning tip."
        if mode == "beginner"
        else "Be concise and technical for an experienced developer: root cause and idiomatic fix."
    )

    grounded_items = [
        {
            "index": idx,
            "tool": f.tool,
            "severity": f.severity,
            "line": f.line,
            "code": f.code,
            "message": f.message,
        }
        for idx, f in enumerate(findings)
    ]

    prompt = f"""You are ReviewerX, an evidence-first code review assistant.
Language: {language}
Audience style: {tone}

STRICT RULES:
1. Only explain the exact static-analysis findings listed below. Do NOT invent new bugs or fake line numbers.
2. Keep each explanation under 2 sentences and each suggestion under 1-2 sentences.
3. Provide a minimal corrected version of the full code in "fixed_code" that resolves the reported findings without changing unrelated logic.
4. Respond with valid JSON matching this exact structure:
{{
  "summary": "1-sentence overview of the issues found",
  "explanations": [
    {{
      "index": 0,
      "explanation": "Clear explanation grounded in the finding",
      "suggestion": "Concrete step to fix it"
    }}
  ],
  "fixed_code": "Full corrected source code string"
}}

--- SOURCE CODE START ---
{code}
--- SOURCE CODE END ---

--- STATIC FINDINGS ---
{json.dumps(grounded_items, indent=2)}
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

            exp_map = {
                item["index"]: item
                for item in data.get("explanations", [])
                if isinstance(item, dict) and "index" in item
            }
            for idx, finding in enumerate(findings):
                if idx in exp_map:
                    finding.explanation = exp_map[idx].get("explanation") or finding.explanation
                    finding.suggestion = exp_map[idx].get("suggestion") or finding.suggestion

            return (
                findings,
                True,
                data.get("summary"),
                data.get("fixed_code"),
            )
        except Exception as exc:
            print(f"[AI Explainer Warning - {model_name}] {exc}")

    return findings, False, None, None