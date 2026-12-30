import json
import os
import urllib.parse
import urllib.request
from typing import Any, Optional
from dotenv import load_dotenv
from google import genai
from google.genai import types
from services.gemini_config import get_model_chain

load_dotenv()

VALID_PROVIDERS = ("gemini", "ollama")
DEFAULT_OLLAMA_MODEL = "qwen2.5-coder:7b"


def get_gemini_api_key() -> str:
    return os.getenv("GEMINI_API_KEY", "").strip()


def get_ollama_base_url() -> str:
    """Return env-configured Ollama base URL (never from user input to prevent SSRF)."""
    raw = os.getenv("OLLAMA_BASE_URL", "").strip().rstrip("/")
    if not raw:
        return ""
    parsed = urllib.parse.urlparse(raw)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return ""
    return raw


def get_ollama_model() -> str:
    return os.getenv("OLLAMA_MODEL", DEFAULT_OLLAMA_MODEL).strip() or DEFAULT_OLLAMA_MODEL


def is_gemini_configured() -> bool:
    return bool(get_gemini_api_key())


def is_ollama_configured() -> bool:
    return bool(get_ollama_base_url())


def get_default_provider() -> str:
    raw = os.getenv("LLM_PROVIDER", "gemini").strip().lower()
    if raw == "ollama" and is_ollama_configured():
        return "ollama"
    return "gemini"


def get_provider_status() -> dict[str, Any]:
    """Safe status summary for /health (does not expose private URLs or keys)."""
    return {
        "default": get_default_provider(),
        "gemini_configured": is_gemini_configured(),
        "ollama_configured": is_ollama_configured(),
        "ollama_model": get_ollama_model() if is_ollama_configured() else None,
    }


def resolve_provider(requested: Optional[str] = None) -> tuple[str, Optional[str]]:
    """Resolve effective provider name, returning (provider, error_message)."""
    chosen = (requested or get_default_provider()).strip().lower()
    if chosen not in VALID_PROVIDERS:
        return "gemini", f"Unsupported LLM provider: {chosen}"
    if chosen == "ollama" and not is_ollama_configured():
        return "ollama", "Local Ollama is not configured on this server (OLLAMA_BASE_URL is unset)."
    if chosen == "gemini" and not is_gemini_configured():
        return "gemini", "GEMINI_API_KEY is not configured."
    return chosen, None


def _build_gemini_client(api_key: str) -> genai.Client:
    try:
        timeout_ms = max(3000, min(60000, int(os.getenv("GEMINI_TIMEOUT_MS", "18000"))))
    except ValueError:
        timeout_ms = 18000
    try:
        return genai.Client(api_key=api_key, http_options=types.HttpOptions(timeout=timeout_ms))
    except TypeError:
        return genai.Client(api_key=api_key)


def _generate_with_gemini(
    prompt: str,
    json_mode: bool,
    temperature: float,
) -> tuple[Optional[str], Optional[str], Optional[str]]:
    api_key = get_gemini_api_key()
    if not api_key:
        return None, None, "GEMINI_API_KEY is not configured."

    client = _build_gemini_client(api_key)
    config_kwargs: dict[str, Any] = {"temperature": temperature}
    if json_mode:
        config_kwargs["response_mime_type"] = "application/json"

    last_error = "All AI models are temporarily busy. Please try again in a moment."
    for model_name in get_model_chain():
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(**config_kwargs),
            )
            text = (response.text or "").strip()
            if text:
                return text, model_name, None
        except Exception as exc:
            print(f"[LLM Provider Gemini Warning - {model_name}] {exc}")
            last_error = "All AI models are temporarily busy. Please try again in a moment."

    return None, None, last_error


def _generate_with_ollama(
    prompt: str,
    json_mode: bool,
    temperature: float,
    timeout_seconds: int = 45,
) -> tuple[Optional[str], Optional[str], Optional[str]]:
    base_url = get_ollama_base_url()
    if not base_url:
        return None, None, "Local Ollama is not configured on this server (OLLAMA_BASE_URL is unset)."

    model_name = get_ollama_model()
    payload: dict[str, Any] = {
        "model": model_name,
        "prompt": prompt,
        "stream": False,
        "options": {"temperature": temperature},
    }
    if json_mode:
        payload["format"] = "json"

    req = urllib.request.Request(
        f"{base_url}/api/generate",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            text = (data.get("response") or "").strip()
            if text:
                return text, f"ollama/{model_name}", None
            return None, None, "Ollama returned an empty response."
    except Exception as exc:
        print(f"[LLM Provider Ollama Warning - {model_name}] {exc}")
        return None, None, f"Could not reach local Ollama model '{model_name}'."


def generate_text(
    prompt: str,
    *,
    json_mode: bool = False,
    temperature: float = 0.2,
    provider: Optional[str] = None,
) -> tuple[Optional[str], Optional[str], Optional[str]]:
    """Generate text via configured provider. Returns (text, model_used, error_message)."""
    resolved, err = resolve_provider(provider)
    if err:
        return None, None, err
    if resolved == "ollama":
        return _generate_with_ollama(prompt, json_mode=json_mode, temperature=temperature)
    return _generate_with_gemini(prompt, json_mode=json_mode, temperature=temperature)
