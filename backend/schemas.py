from typing import Literal, Optional
from pydantic import BaseModel, Field

Language = Literal["python", "javascript", "java", "cpp"]
Severity = Literal["error", "warning", "info"]


class ReviewRequest(BaseModel):
    language: Language
    code: str = Field(..., min_length=1, max_length=50000)


class Finding(BaseModel):
    language: Language
    tool: str
    code: Optional[str] = None
    category: str
    severity: Severity
    message: str
    line: Optional[int] = None
    column: Optional[int] = None
    evidence: Optional[str] = None
    explanation: Optional[str] = None
    suggestion: Optional[str] = None


class ReviewResponse(BaseModel):
    language: Language
    error_count: int
    warning_count: int
    total_findings: int
    findings: list[Finding]
    disclaimer: str = (
        "Findings are based on parser, compiler, or static-analysis evidence. "
        "A clean result does not prove logical correctness."
    )