import json
import os
from typing import Any
from dotenv import load_dotenv
from google import genai
from google.genai import types
from services.gemini_config import get_model_chain

load_dotenv()


def _local_fallback_answer(
    language: str,
    code: str,
    findings: list[dict[str, Any]],
    question: str,
    mode: str,
) -> str:
    """Grounded deterministic reply when Gemini is unavailable."""
    q = question.lower()
    line_count = len(code.splitlines())

    if findings:
        top = findings[0]
        loc = f"line {top['line']}" if top.get("line") else "the reported location"
        tool = top.get("tool") or "static analyzer"
        msg = top.get("message") or "an issue was reported"
        suggestion = top.get("suggestion") or "Check the syntax, types, and symbols near that line."

        if "edge" in q:
            return (
                f"[Offline fallback] First resolve the {len(findings)} reported static finding(s) "
                f"(starting at {loc}: {msg}). Once it compiles cleanly, test empty/zero inputs, "
                f"negative or boundary values, and unexpected types for your {language} logic."
            )
        if "clean" in q or "fast" in q or "refactor" in q or "improv" in q:
            return (
                f"[Offline fallback] Your {language} snippet is {line_count} line(s) with "
                f"{len(findings)} static finding(s). Start by fixing [{tool}] at {loc}: {msg}. "
                f"Hint: {suggestion}"
            )
        if mode == "developer":
            summary = "; ".join(
                f"{f.get('tool', 'tool')} L{f.get('line', '?')}: {f.get('message', '')}"
                for f in findings[:3]
            )
            return f"[Offline fallback] Active diagnostics ({len(findings)}): {summary}. Primary fix: {suggestion}"
        return (
            f"[Offline fallback] The {tool} check flagged {len(findings)} issue(s) in your {language} code. "
            f"The first one is on {loc}: {msg}. Suggested next step: {suggestion}"
        )

    if "edge" in q:
        return (
            f"[Offline fallback] No static findings are currently attached for this {line_count}-line "
            f"{language} snippet. A clean syntax/lint pass does not prove logic is correct—try testing "
            f"empty inputs, zero/negative numbers, boundary lengths, and invalid input types."
        )
    return (
        f"[Offline fallback] No static findings are currently reported in your {line_count}-line "
        f"{language} snippet. Run Review Code after edits to re-check syntax and lint rules, "
        f"or retry once the AI mentor service is reachable."
    )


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
        return {
            "success": True,
            "answer": _local_fallback_answer(language, code, findings, question, mode),
            "source": "local_fallback",
            "error": None,
        }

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

    for model_name in get_model_chain():
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(temperature=0.3),
            )
            text = (response.text or "").strip()
            if text:
                return {"success": True, "answer": text, "source": "gemini", "error": None}
        except Exception as exc:
            print(f"[Bug Chat Warning - {model_name}] {exc}")

    return {
        "success": True,
        "answer": _local_fallback_answer(language, code, findings, question, mode),
        "source": "local_fallback",
        "error": None,
    }