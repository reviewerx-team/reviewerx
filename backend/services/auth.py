import json
import os
import urllib.request
from typing import Optional
from fastapi import Header


def is_auth_configured() -> bool:
    """Return True when Supabase Auth verification env vars are configured."""
    return bool(
        os.getenv("SUPABASE_URL", "").strip()
        and os.getenv("SUPABASE_ANON_KEY", "").strip()
    )


def verify_bearer_token(authorization: Optional[str]) -> Optional[str]:
    """Verify a Supabase Bearer JWT via /auth/v1/user and return the user UUID."""
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return None

    supabase_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    supabase_key = os.getenv("SUPABASE_ANON_KEY", "").strip()
    if not supabase_url or not supabase_key:
        return None

    token = parts[1].strip()
    if not token:
        return None

    req = urllib.request.Request(
        f"{supabase_url}/auth/v1/user",
        headers={
            "Authorization": f"Bearer {token}",
            "apikey": supabase_key,
            "User-Agent": "ReviewerX-API/1.1",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return data.get("id")
    except Exception as exc:
        print(f"[Auth Warning] token verification failed: {type(exc).__name__}: {exc}")
        return None


def get_optional_user_id(authorization: Optional[str] = Header(default=None)) -> Optional[str]:
    """Verify Supabase Bearer token and return the user's UUID, or None for guests."""
    return verify_bearer_token(authorization)