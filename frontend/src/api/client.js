import { supabase } from "./supabase";

const API_BASE = import.meta.env.VITE_API_BASE || "http://127.0.0.1:8000";

async function getAuthHeaders() {
    const headers = { "Content-Type": "application/json" };
    if (supabase) {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (token) headers.Authorization = `Bearer ${token}`;
    }
    return headers;
}

export async function fetchHealth() {
    const res = await fetch(`${API_BASE}/health`);
    if (!res.ok) throw new Error("Backend health check failed");
    return res.json();
}

export async function submitCodeReview(
    language,
    code,
    mode = "beginner",
    useAi = true,
    provider = undefined
) {
    const body = { language, code, mode, use_ai: useAi };
    if (provider) body.provider = provider;
    const res = await fetch(`${API_BASE}/api/review`, {
        method: "POST",
        headers: await getAuthHeaders(),
        body: JSON.stringify(body),
    });

    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Review failed (${res.status})`);
    }
    return res.json();
}

export async function verifyCodeFix(language, originalCode, fixedCode, reviewId = null) {
    const body = {
        language,
        original_code: originalCode,
        fixed_code: fixedCode,
    };
    if (reviewId) body.review_id = reviewId;
    const res = await fetch(`${API_BASE}/api/verify`, {
        method: "POST",
        headers: await getAuthHeaders(),
        body: JSON.stringify(body),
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
        headers: await getAuthHeaders(),
        body: JSON.stringify({ language, code }),
    });

    if (!res.ok) throw new Error(`Quality check failed (${res.status})`);
    return res.json();
}

export async function fetchDeepAnalysis(language, code) {
    const res = await fetch(`${API_BASE}/api/analyze-deep`, {
        method: "POST",
        headers: await getAuthHeaders(),
        body: JSON.stringify({ language, code }),
    });

    if (!res.ok) throw new Error(`Deep analysis failed (${res.status})`);
    return res.json();
}

export async function runUnitTestsApi(language, sourceCode, testCode) {
    const res = await fetch(`${API_BASE}/api/run-tests`, {
        method: "POST",
        headers: await getAuthHeaders(),
        body: JSON.stringify({
            language,
            source_code: sourceCode,
            test_code: testCode,
        }),
    });

    if (!res.ok) throw new Error(`Test execution failed (${res.status})`);
    return res.json();
}

export async function analyzeRepoZip(file) {
    const form = new FormData();
    form.append("file", file);
    const headers = {};
    if (supabase) {
        const { data } = await supabase.auth.getSession();
        const token = data?.session?.access_token;
        if (token) headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(`${API_BASE}/api/analyze-repo`, {
        method: "POST",
        headers,
        body: form,
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `ZIP analysis failed (${res.status})`);
    }
    return res.json();
}

export async function analyzeRepoGitHub(url) {
    const res = await fetch(`${API_BASE}/api/analyze-repo/github`, {
        method: "POST",
        headers: await getAuthHeaders(),
        body: JSON.stringify({ url }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `GitHub analysis failed (${res.status})`);
    }
    return res.json();
}

export async function fetchHistory({ limit = 25, offset = 0, language = "", q = "" } = {}) {
    const params = new URLSearchParams();
    params.set("limit", String(limit));
    if (offset > 0) params.set("offset", String(offset));
    if (language) params.set("language", language);
    if (q.trim()) params.set("q", q.trim());
    const res = await fetch(`${API_BASE}/api/history?${params.toString()}`, {
        headers: await getAuthHeaders(),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Failed to load history (${res.status})`);
    }
    return res.json();
}

export async function deleteHistoryItem(reviewId) {
    const res = await fetch(`${API_BASE}/api/history/${encodeURIComponent(reviewId)}`, {
        method: "DELETE",
        headers: await getAuthHeaders(),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Failed to delete review (${res.status})`);
    }
    return res.json();
}

export async function generateUnitTests(language, code, provider = undefined) {
    const body = { language, code };
    if (provider) body.provider = provider;
    const res = await fetch(`${API_BASE}/api/generate-tests`, {
        method: "POST",
        headers: await getAuthHeaders(),
        body: JSON.stringify(body),
    });

    if (!res.ok) throw new Error(`Test generation failed (${res.status})`);
    return res.json();
}
export async function fetchDiagrams(
    language,
    code,
    diagramType = null,
    useAi = false,
    provider = undefined
) {
    const body = { language, code, use_ai: useAi };
    if (diagramType) body.diagram_type = diagramType;
    if (provider) body.provider = provider;
    const res = await fetch(`${API_BASE}/api/diagrams`, {
        method: "POST",
        headers: await getAuthHeaders(),
        body: JSON.stringify(body),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Diagram generation failed (${res.status})`);
    }
    return res.json();
}

export async function askReviewerX(
    language,
    code,
    findings,
    question,
    mode,
    history,
    provider = undefined
) {
    const body = {
        language,
        code,
        findings: findings || [],
        question,
        mode,
        history,
    };
    if (provider) body.provider = provider;
    const res = await fetch(`${API_BASE}/api/ask`, {
        method: "POST",
        headers: await getAuthHeaders(),
        body: JSON.stringify(body),
    });

    if (!res.ok) throw new Error(`Chat request failed (${res.status})`);
    return res.json();
}

export async function fetchClassrooms() {
    const res = await fetch(`${API_BASE}/api/classrooms`, {
        headers: await getAuthHeaders(),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Failed to load classrooms (${res.status})`);
    }
    return res.json();
}

export async function createClassroom(name) {
    const res = await fetch(`${API_BASE}/api/classrooms`, {
        method: "POST",
        headers: await getAuthHeaders(),
        body: JSON.stringify({ name }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Failed to create classroom (${res.status})`);
    }
    return res.json();
}

export async function joinClassroom(joinCode) {
    const res = await fetch(`${API_BASE}/api/classrooms/join`, {
        method: "POST",
        headers: await getAuthHeaders(),
        body: JSON.stringify({ join_code: joinCode }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Failed to join classroom (${res.status})`);
    }
    return res.json();
}

export async function submitToClassroom(classroomId, language, code) {
    const res = await fetch(`${API_BASE}/api/classrooms/${encodeURIComponent(classroomId)}/submit`, {
        method: "POST",
        headers: await getAuthHeaders(),
        body: JSON.stringify({ language, code }),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Failed to submit snippet (${res.status})`);
    }
    return res.json();
}

export async function fetchClassroomHeatmap(classroomId) {
    const res = await fetch(`${API_BASE}/api/classrooms/${encodeURIComponent(classroomId)}/heatmap`, {
        headers: await getAuthHeaders(),
    });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.detail || `Failed to load heatmap (${res.status})`);
    }
    return res.json();
}