import os
import threading
import time
from collections import defaultdict, deque
from fastapi import HTTPException, Request


class SlidingWindowRateLimiter:
    """Lightweight thread-safe in-memory rate limiter for single-instance deployments."""

    def __init__(self, max_requests: int, window_seconds: int) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str) -> tuple[bool, int]:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= self.max_requests:
                retry_after = max(1, int(self.window_seconds - (now - bucket[0])) + 1)
                return False, retry_after
            bucket.append(now)
            # Opportunistic cleanup when dict grows large
            if len(self._hits) > 2000:
                stale = [k for k, v in self._hits.items() if not v or v[-1] <= cutoff]
                for k in stale:
                    del self._hits[k]
            return True, 0


_AI_LIMITER = SlidingWindowRateLimiter(max_requests=25, window_seconds=60)
_HEAVY_LIMITER = SlidingWindowRateLimiter(max_requests=12, window_seconds=60)


def _client_key(request: Request, scope: str) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        ip = forwarded.split(",", 1)[0].strip()
    elif request.client:
        ip = request.client.host
    else:
        ip = "unknown"
    return f"{scope}:{ip}"


def _enforce(request: Request, limiter: SlidingWindowRateLimiter, scope: str) -> None:
    if os.getenv("RATE_LIMIT_ENABLED", "true").strip().lower() in ("0", "false", "no"):
        return
    allowed, retry_after = limiter.check(_client_key(request, scope))
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail=f"Rate limit exceeded for {scope}. Please retry in {retry_after}s.",
            headers={"Retry-After": str(retry_after)},
        )


def rate_limit_ai(request: Request) -> None:
    _enforce(request, _AI_LIMITER, "ai")


def rate_limit_heavy(request: Request) -> None:
    _enforce(request, _HEAVY_LIMITER, "repo")
