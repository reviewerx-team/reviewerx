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


def answer_bug_question(
    language: str,
    code: str,
    findings: list[dict[str, Any]],
    question: str,
    mode: str = "beginner",
    history: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        return {"success": False, "answer": "", "error": "GEMINI_API_KEY is not configured."}

    tone = (
        "Answer clearly and encouragingly for a beginner student in 2-4 concise sentences."
        if mode == "beginner"
        else "Answer concisely and technically for an experienced developer in 2-4 sentences."
    )

    recent_chat = "\n".join(
        f"{m.get('role', 'user').upper()}: {m.get('text', '')}"
        for m in (history or [])[-6:]
    )

    prompt = f"""You are ReviewerX, an evidence-first debugging mentor.
Language: {language}
Style: {tone}
Rules: Stay grounded in the source code and static findings below. Never invent fake line numbers. Keep answers focused and practical.

--- SOURCE CODE ---
{code}
--- STATIC FINDINGS ---
{json.dumps(findings, indent=2)}
--- RECENT CHAT ---
{recent_chat}
--- USER QUESTION ---
{question}
"""

    client = genai.Client(api_key=api_key)

    for model_name in dict.fromkeys(MODEL_CHAIN):
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(temperature=0.3),
            )
            return {"success": True, "answer": (response.text or "").strip(), "error": None}
        except Exception as exc:
            print(f"[Bug Chat Warning - {model_name}] {exc}")

    return {
        "success": False,
        "answer": "",
        "error": "AI models are temporarily busy. Please try again in a moment.",
    }