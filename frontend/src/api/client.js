const API_BASE = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8000";

export async function fetchHealth() {
    const res = await fetch(`${API_BASE}/health`);
    if (!res.ok) throw new Error("Backend health check failed");
    return res.json();
}

export async function submitCodeReview(language, code, mode = "beginner", useAi = true) {
    const res = await fetch(`${API_BASE}/api/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language, code, mode, use_ai: useAi }),
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Review failed (${res.status})`);
    }
    return res.json();
}

export async function verifyCodeFix(language, originalCode, fixedCode) {
    const res = await fetch(`${API_BASE}/api/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            language,
            original_code: originalCode,
            fixed_code: fixedCode,
        }),
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Verification failed (${res.status})`);
    }
    return res.json();
}

export async function fetchQuality(language, code) {
    const res = await fetch(`${API_BASE}/api/quality`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language, code }),
    });

    if (!res.ok) throw new Error(`Quality check failed (${res.status})`);
    return res.json();
}

export async function fetchHistory() {
    const res = await fetch(`${API_BASE}/api/history`);
    if (!res.ok) throw new Error(`Failed to load history (${res.status})`);
    return res.json();
}