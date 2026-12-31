"""Classroom / Team heatmap aggregation and category classification (pure logic, DB-agnostic)."""
from collections import Counter
from typing import Any

HEATMAP_LANGUAGES = ["python", "javascript", "java", "cpp"]
CATEGORY_ORDER = [
    "syntax_error",
    "undefined_name",
    "type_error",
    "security",
    "code_smell",
    "logic_warning",
    "style_warning",
]

CATEGORY_LABELS = {
    "syntax_error": "Syntax Error",
    "undefined_name": "Undefined / Scope",
    "type_error": "Type / Return",
    "security": "Security / OWASP",
    "code_smell": "Code Smell",
    "logic_warning": "Logic / Dead Code",
    "style_warning": "Style / Lint",
}


def classify_findings_to_categories(
    findings: list[Any],
    taint_flows: list[dict[str, Any]] | None = None,
    smells: list[dict[str, Any]] | None = None,
) -> list[dict[str, str]]:
    """Map analyzer findings, OWASP taint flows, and smells into normalized heatmap buckets."""
    items: list[dict[str, str]] = []
    for f in findings:
        cat = str(getattr(f, "category", None) or (f.get("category") if isinstance(f, dict) else "style_warning"))
        msg = str(getattr(f, "message", None) or (f.get("message") if isinstance(f, dict) else "")).lower()
        sev = str(getattr(f, "severity", None) or (f.get("severity") if isinstance(f, dict) else "warning"))
        if sev == "info":
            continue
        if "syntax" in cat or "syntax" in msg or "expected" in msg:
            bucket = "syntax_error"
        elif "undefined" in cat or "undeclared" in msg or "not defined" in msg or "cannot find symbol" in msg:
            bucket = "undefined_name"
        elif "type" in cat or "incompatible types" in msg or "return" in msg:
            bucket = "type_error"
        elif "security" in cat or "eval" in msg or "injection" in msg or "secret" in msg:
            bucket = "security"
        elif "smell" in cat or "empty catch" in msg or "unused" in msg:
            bucket = "code_smell"
        elif "logic" in cat or "unreachable" in msg:
            bucket = "logic_warning"
        else:
            bucket = "style_warning"
        items.append({"category": bucket, "label": CATEGORY_LABELS.get(bucket, bucket), "message": msg[:120]})

    for fl in (taint_flows or []):
        items.append({
            "category": "security",
            "label": CATEGORY_LABELS["security"],
            "message": f"{fl.get('cwe', 'OWASP')}: {fl.get('sink', 'unsafe sink')}"[:120],
        })
    for sm in (smells or []):
        items.append({
            "category": "code_smell",
            "label": CATEGORY_LABELS["code_smell"],
            "message": str(sm.get("message", sm.get("type", "smell")))[:120],
        })
    return items[:40]


def aggregate_classroom_heatmap(
    classroom_meta: dict[str, Any],
    submissions: list[dict[str, Any]],
) -> dict[str, Any]:
    """Build matrix (categories × languages), grade distribution, and top mistakes."""
    matrix: dict[str, dict[str, int]] = {
        cat: {lang: 0 for lang in HEATMAP_LANGUAGES} for cat in CATEGORY_ORDER
    }
    grade_dist: dict[str, int] = {"A": 0, "B": 0, "C": 0, "D": 0, "F": 0}
    by_language: Counter[str] = Counter()
    mistake_counts: Counter[tuple[str, str]] = Counter()
    score_sum = 0.0
    total_errors = 0
    total_warnings = 0
    unique_students: set[str] = set()
    max_cell = 0

    for sub in submissions:
        lang = str(sub.get("language", "python")).lower()
        if lang in HEATMAP_LANGUAGES:
            by_language[lang] += 1
        grade = str(sub.get("grade", "C")).upper()
        if grade in grade_dist:
            grade_dist[grade] += 1
        score_sum += float(sub.get("quality_score") or 0.0)
        total_errors += int(sub.get("error_count") or 0)
        total_warnings += int(sub.get("warn_count") or 0)
        if sub.get("user_id"):
            unique_students.add(str(sub["user_id"]))

        cats = sub.get("categories") or []
        for c in cats:
            bucket = c.get("category", "style_warning") if isinstance(c, dict) else str(c)
            if bucket not in matrix:
                bucket = "style_warning"
            if lang in HEATMAP_LANGUAGES:
                matrix[bucket][lang] += 1
                if matrix[bucket][lang] > max_cell:
                    max_cell = matrix[bucket][lang]
            msg = c.get("message", "") if isinstance(c, dict) else ""
            if msg:
                mistake_counts[(CATEGORY_LABELS.get(bucket, bucket), msg)] += 1

    count = len(submissions)
    avg_score = round(score_sum / count, 1) if count else 0.0

    rows = [
        {
            "category": cat,
            "label": CATEGORY_LABELS[cat],
            "counts": matrix[cat],
            "total": sum(matrix[cat].values()),
        }
        for cat in CATEGORY_ORDER
    ]

    top_mistakes = [
        {"category": cat_label, "message": msg, "count": cnt}
        for (cat_label, msg), cnt in mistake_counts.most_common(6)
    ]

    return {
        "classroom": classroom_meta,
        "summary": {
            "total_submissions": count,
            "active_students": len(unique_students),
            "total_errors": total_errors,
            "total_warnings": total_warnings,
            "avg_score": avg_score,
            "by_language": {lang: by_language.get(lang, 0) for lang in HEATMAP_LANGUAGES},
        },
        "languages": HEATMAP_LANGUAGES,
        "max_cell": max_cell,
        "heatmap_rows": rows,
        "grade_distribution": grade_dist,
        "top_mistakes": top_mistakes,
    }
