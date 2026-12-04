import json
import os
import urllib.request
from typing import Optional
from fastapi import Header


def get_optional_user_id(authorization: Optional[str] = Header(default=None)) -> Optional[str]:
    """Verify Supabase Bearer token and return the user's UUID, or None for guests."""
    if not authorization or not authorization.startswith("Bearer "):
        return None

    supabase_url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    supabase_key = os.getenv("SUPABASE_ANON_KEY", "").strip()
    if not supabase_url or not supabase_key:
        return None

    token = authorization.split(" ", 1)[1].strip()
    req = urllib.request.Request(
        f"{supabase_url}/auth/v1/user",
        headers={
            "Authorization": f"Bearer {token}",
            "apikey": supabase_key,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return data.get("id")
    except Exception:
        return None