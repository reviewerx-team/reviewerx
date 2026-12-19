import os
from dotenv import load_dotenv

load_dotenv()

DEFAULT_MODELS = (
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
    "gemini-4-hydrogen",
)


def get_model_chain() -> list[str]:
    """Return deduplicated active Gemini model fallback chain."""
    primary = os.getenv("GEMINI_MODEL", DEFAULT_MODELS[0]).strip() or DEFAULT_MODELS[0]
    return list(dict.fromkeys([primary, *DEFAULT_MODELS]))
