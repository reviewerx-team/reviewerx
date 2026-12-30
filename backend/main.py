import importlib.util
import os
import shutil
from typing import Optional
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Header, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from database import check_db_connection, get_review_history, save_review_to_db
from schemas import (
    AskRequest,
    CodeRequest,
    DiagramRequest,
    RepoGitHubRequest,
    ReviewRequest,
    ReviewResponse,
    RunTestsRequest,
    TestGenRequest,
    VerifyRequest,
    VerifyResponse,
)
from analyzers.router import run_analyzer
from services.ai_explainer import enrich_with_ai
from services.auth import get_optional_user_id, is_auth_configured, verify_bearer_token
from services.complexity_analyzer import analyze_complexity
from services.diagram_engine import generate_diagrams
from services.llm_provider import get_provider_status, is_gemini_configured, is_ollama_configured
from services.quality_analyzer import analyze_quality
from services.repo_analyzer import analyze_github_url, analyze_zip_archive
from services.smell_detector import analyze_smells, compute_composite_grade
from services.taint_analyzer import analyze_taint
from services.test_generator import generate_unit_tests
from services.test_runner import is_server_test_runner_enabled, run_unit_tests
from services.bug_chat import answer_bug_question

load_dotenv()

app = FastAPI(title="ReviewerX API", version="1.1.0")

ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check():
    db_ok, db_info = check_db_connection()
    provider_status = get_provider_status()
    return {
        "status": "ready",
        "database_connected": db_ok,
        "database": db_info,
        "auth_configured": is_auth_configured(),
        "ai_configured": is_gemini_configured() or is_ollama_configured(),
        "ollama_configured": is_ollama_configured(),
        "server_test_runner_enabled": is_server_test_runner_enabled(),
        "llm_provider": provider_status,
        "tools": {
            "python": True,
            "ruff": importlib.util.find_spec("ruff") is not None,
            "radon": importlib.util.find_spec("radon") is not None,
            "bandit": importlib.util.find_spec("bandit") is not None,
            "node": shutil.which("node") is not None,
            "javac": shutil.which("javac") is not None,
            "g++": shutil.which("g++") is not None,
        },
    }


@app.post("/api/review", response_model=ReviewResponse)
def review_code(
    request: ReviewRequest,
    user_id: Optional[str] = Depends(get_optional_user_id),
):
    findings = run_analyzer(request.language, request.code)
    ai_enabled = False
    ai_summary = None
    ai_model = None
    ai_notice = None
    fixed_code = None

    if request.use_ai and findings:
        findings, ai_enabled, ai_summary, fixed_code, ai_model = enrich_with_ai(
            language=request.language,
            code=request.code,
            findings=findings,
            mode=request.mode,
            provider=request.provider,
        )
        if not ai_enabled:
            ai_notice = (
                "AI explanations are temporarily unavailable — showing deterministic static diagnostics only."
            )

    error_count = sum(1 for f in findings if f.severity == "error")
    warning_count = sum(1 for f in findings if f.severity == "warning")

    if user_id:
        quality = analyze_quality(request.language, request.code)
        save_review_to_db(
            language=request.language,
            source_code=request.code,
            findings=findings,
            error_count=error_count,
            warn_count=warning_count,
            quality_score=quality["maintainability_score"],
            user_id=user_id,
        )

    return ReviewResponse(
        language=request.language,
        error_count=error_count,
        warning_count=warning_count,
        total_findings=len(findings),
        findings=findings,
        ai_enabled=ai_enabled,
        ai_summary=ai_summary,
        ai_model=ai_model,
        ai_notice=ai_notice,
        fixed_code=fixed_code,
    )


@app.post("/api/verify", response_model=VerifyResponse)
def verify_fix(request: VerifyRequest):
    original_findings = run_analyzer(request.language, request.original_code)
    new_findings = run_analyzer(request.language, request.fixed_code)

    orig_errors = sum(1 for f in original_findings if f.severity == "error")
    new_errors = sum(1 for f in new_findings if f.severity == "error")
    resolved = max(0, len(original_findings) - len(new_findings))

    if len(original_findings) == 0 and len(new_findings) == 0:
        verified = True
        summary = "No static findings were present before or after the change."
    elif len(new_findings) == 0:
        verified = True
        summary = f"Verified: all {len(original_findings)} static finding(s) resolved with 0 remaining issues."
    elif len(new_findings) < len(original_findings) and new_errors <= orig_errors:
        verified = True
        summary = f"Partially verified: {resolved} finding(s) resolved, {len(new_findings)} remaining."
    else:
        verified = False
        summary = f"Not resolved: {len(new_findings)} finding(s) still detected after applying the fix."

    return VerifyResponse(
        language=request.language,
        original_findings_count=len(original_findings),
        new_findings_count=len(new_findings),
        original_error_count=orig_errors,
        new_error_count=new_errors,
        resolved_count=resolved,
        verified=verified,
        summary=summary,
        findings=new_findings,
    )


@app.post("/api/quality")
def check_quality(request: CodeRequest):
    return analyze_quality(request.language, request.code)


@app.post("/api/analyze-deep")
def analyze_deep(request: CodeRequest):
    quality = analyze_quality(request.language, request.code)
    complexity = analyze_complexity(request.language, request.code)
    taint = analyze_taint(request.language, request.code)
    smell_res = analyze_smells(request.language, request.code)
    findings = run_analyzer(request.language, request.code)
    errs = sum(1 for f in findings if f.severity == "error")
    warns = sum(1 for f in findings if f.severity == "warning")
    sec_high = sum(1 for x in quality["security_issues"] if x["severity"] == "high") + sum(
        1 for x in taint["flows"] if x["severity"] == "high"
    )
    sec_med = sum(1 for x in quality["security_issues"] if x["severity"] == "medium") + sum(
        1 for x in taint["flows"] if x["severity"] == "medium"
    )
    sec_low = sum(1 for x in quality["security_issues"] if x["severity"] == "low") + sum(
        1 for x in taint["flows"] if x["severity"] == "low"
    )
    composite_grade = compute_composite_grade(
        maintainability_score=quality["maintainability_score"],
        error_count=errs,
        warning_count=warns,
        security_high=sec_high,
        security_medium=sec_med,
        security_low=sec_low,
        smells=smell_res["smells"],
    )
    return {
        "language": request.language,
        "quality": quality,
        "complexity": complexity,
        "taint": taint,
        "smells": smell_res,
        "composite_grade": composite_grade,
    }


@app.post("/api/analyze-repo")
async def analyze_repo_zip(file: UploadFile = File(...)):
    data = await file.read(10 * 1024 * 1024 + 1)
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="ZIP archive exceeds 10 MB upload limit.")
    try:
        return analyze_zip_archive(file.filename or "upload.zip", data)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/analyze-repo/github")
def analyze_repo_github(request: RepoGitHubRequest):
    try:
        return analyze_github_url(request.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Could not fetch GitHub repository: {exc}") from exc


@app.post("/api/run-tests")
def execute_unit_tests(request: RunTestsRequest):
    return run_unit_tests(request.language, request.source_code, request.test_code)


@app.get("/api/history")
def list_history(
    limit: int = Query(25, ge=1, le=100),
    authorization: Optional[str] = Header(default=None),
):
    if not authorization:
        return get_review_history(user_id=None, limit=limit)
    if not is_auth_configured():
        raise HTTPException(
            status_code=503,
            detail="Backend Supabase Auth verification is not configured (missing SUPABASE_URL or SUPABASE_ANON_KEY on Render).",
        )
    user_id = verify_bearer_token(authorization)
    if not user_id:
        raise HTTPException(
            status_code=401,
            detail="Your sign-in session could not be verified. Please sign out and sign in again.",
        )
    return get_review_history(user_id=user_id, limit=limit)


@app.post("/api/generate-tests")
def create_unit_tests(request: TestGenRequest):
    return generate_unit_tests(request.language, request.code, provider=request.provider)


@app.post("/api/diagrams")
def create_diagrams(request: DiagramRequest):
    return generate_diagrams(
        language=request.language,
        code=request.code,
        diagram_type=request.diagram_type,
        use_ai=request.use_ai,
        provider=request.provider,
    )


@app.post("/api/ask")
def ask_bug_mentor(request: AskRequest):
    return answer_bug_question(
        language=request.language,
        code=request.code,
        findings=request.findings,
        question=request.question,
        mode=request.mode,
        history=request.history,
        provider=request.provider,
    )