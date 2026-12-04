import os
from typing import Any, Optional
from dotenv import load_dotenv
from sqlalchemy import create_engine, text

load_dotenv()

raw_url = os.getenv("DATABASE_URL", "sqlite:///./reviewerx_local.db")
DATABASE_URL = raw_url.replace("postgres://", "postgresql://", 1)

engine = create_engine(DATABASE_URL, pool_pre_ping=True)


def check_db_connection() -> tuple[bool, str]:
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        db_type = "Supabase PostgreSQL" if "supabase" in DATABASE_URL else "SQLite Fallback"
        return True, db_type
    except Exception as e:
        return False, str(e)


def save_review_to_db(
    language: str,
    source_code: str,
    findings: list[Any],
    error_count: int,
    warn_count: int,
    quality_score: Optional[float] = None,
) -> Optional[str]:
    """Insert a review + its findings into Supabase PostgreSQL. Returns review UUID."""
    try:
        with engine.begin() as conn:
            row = conn.execute(
                text(
                    """
                    INSERT INTO reviews (language, source_code, error_count, warn_count, quality_score)
                    VALUES (:language, :source_code, :error_count, :warn_count, :quality_score)
                    RETURNING id
                    """
                ),
                {
                    "language": language,
                    "source_code": source_code,
                    "error_count": error_count,
                    "warn_count": warn_count,
                    "quality_score": quality_score,
                },
            ).fetchone()

            review_id = str(row[0]) if row else None
            if review_id and findings:
                for f in findings:
                    conn.execute(
                        text(
                            """
                            INSERT INTO findings
                              (review_id, tool, severity, line_number, message, evidence, ai_explain, ai_fix_code)
                            VALUES
                              (:review_id, :tool, :severity, :line_number, :message, :evidence, :ai_explain, :ai_fix_code)
                            """
                        ),
                        {
                            "review_id": review_id,
                            "tool": f.tool,
                            "severity": f.severity,
                            "line_number": f.line,
                            "message": f.message,
                            "evidence": f.evidence,
                            "ai_explain": f.explanation,
                            "ai_fix_code": f.suggestion,
                        },
                    )
            return review_id
    except Exception as exc:
        print(f"[DB Save Warning] {exc}")
        return None


def get_review_history(limit: int = 25) -> dict[str, Any]:
    """Fetch recent reviews and aggregate counts from Supabase."""
    try:
        with engine.connect() as conn:
            rows = conn.execute(
                text(
                    """
                    SELECT id, language, source_code, error_count, warn_count, quality_score, created_at
                    FROM reviews
                    ORDER BY created_at DESC
                    LIMIT :limit
                    """
                ),
                {"limit": limit},
            ).fetchall()

            stats = conn.execute(
                text(
                    """
                    SELECT
                      COUNT(*) AS total_reviews,
                      COALESCE(SUM(error_count), 0) AS total_errors,
                      COALESCE(SUM(warn_count), 0) AS total_warnings
                    FROM reviews
                    """
                )
            ).fetchone()

            lang_rows = conn.execute(
                text(
                    """
                    SELECT language, COUNT(*) AS count
                    FROM reviews
                    GROUP BY language
                    ORDER BY count DESC
                    """
                )
            ).fetchall()

            return {
                "stats": {
                    "total_reviews": int(stats[0]) if stats else 0,
                    "total_errors": int(stats[1]) if stats else 0,
                    "total_warnings": int(stats[2]) if stats else 0,
                    "by_language": {r[0]: int(r[1]) for r in lang_rows},
                },
                "reviews": [
                    {
                        "id": str(r[0]),
                        "language": r[1],
                        "source_code": r[2],
                        "error_count": r[3],
                        "warn_count": r[4],
                        "quality_score": r[5],
                        "created_at": r[6].isoformat() if r[6] else None,
                    }
                    for r in rows
                ],
            }
    except Exception as exc:
        print(f"[DB History Warning] {exc}")
        return {"stats": {"total_reviews": 0, "total_errors": 0, "total_warnings": 0, "by_language": {}}, "reviews": []}