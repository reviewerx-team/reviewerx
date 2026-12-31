from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, field_validator

Language = Literal["python", "javascript", "java", "cpp"]
Severity = Literal["error", "warning", "info"]
ExplainMode = Literal["beginner", "developer"]
LLMProvider = Literal["gemini", "ollama"]
DiagramType = Literal[
    "flowchart",
    "cfg",
    "loop_map",
    "call_graph",
    "uml_class",
    "sequence",
    "dfd",
    "activity",
    "er",
    "architecture",
]


class CodeRequest(BaseModel):
    language: Language
    code: str = Field(..., min_length=1, max_length=50000)

    @field_validator("code")
    @classmethod
    def _non_blank_code(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Code cannot be empty or whitespace only.")
        return v


class DiagramRequest(CodeRequest):
    diagram_type: Optional[DiagramType] = None
    use_ai: bool = False
    provider: Optional[LLMProvider] = None


class TestGenRequest(CodeRequest):
    provider: Optional[LLMProvider] = None


class RunTestsRequest(BaseModel):
    language: Language
    source_code: str = Field(..., min_length=1, max_length=50000)
    test_code: str = Field(..., min_length=1, max_length=50000)

    @field_validator("source_code", "test_code")
    @classmethod
    def _non_blank_test_fields(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Field cannot be empty or whitespace only.")
        return v


class RepoGitHubRequest(BaseModel):
    url: str = Field(..., min_length=10, max_length=500)

    @field_validator("url")
    @classmethod
    def _non_blank_url(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("GitHub URL cannot be blank.")
        return cleaned


class ReviewRequest(CodeRequest):
    mode: ExplainMode = "beginner"
    use_ai: bool = True
    provider: Optional[LLMProvider] = None


class AskRequest(BaseModel):
    language: Language
    code: str = Field(..., min_length=1, max_length=50000)
    findings: list[dict[str, Any]] = []
    question: str = Field(..., min_length=1, max_length=1000)
    mode: ExplainMode = "beginner"
    history: list[dict[str, str]] = []
    provider: Optional[LLMProvider] = None

    @field_validator("code", "question")
    @classmethod
    def _non_blank_ask_fields(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Field cannot be empty or whitespace only.")
        return v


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
    ai_enabled: bool = False
    ai_summary: Optional[str] = None
    ai_model: Optional[str] = None
    ai_notice: Optional[str] = None
    fixed_code: Optional[str] = None
    review_id: Optional[str] = None
    disclaimer: str = (
        "Findings are based on parser, compiler, or static-analysis evidence. "
        "AI explanations are guidance only and do not prove logical correctness."
    )


class VerifyRequest(BaseModel):
    language: Language
    original_code: str = Field(..., min_length=1, max_length=50000)
    fixed_code: str = Field(..., min_length=1, max_length=50000)
    review_id: Optional[str] = None

    @field_validator("original_code", "fixed_code")
    @classmethod
    def _non_blank_verify_fields(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("Field cannot be empty or whitespace only.")
        return v


class VerifyResponse(BaseModel):
    language: Language
    original_findings_count: int
    new_findings_count: int
    original_error_count: int
    new_error_count: int
    resolved_count: int
    verified: bool
    summary: str
    findings: list[Finding]


class ClassroomCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)

    @field_validator("name")
    @classmethod
    def _non_blank_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Classroom name must be at least 2 characters.")
        return cleaned


class ClassroomJoinRequest(BaseModel):
    join_code: str = Field(..., min_length=4, max_length=16)

    @field_validator("join_code")
    @classmethod
    def _non_blank_code(cls, v: str) -> str:
        cleaned = v.strip().upper()
        if len(cleaned) < 4:
            raise ValueError("Join code is too short.")
        return cleaned