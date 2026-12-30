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
    user_id: Optional[str] = None,
) -> Optional[str]:
    """Insert a review + its findings for the signed-in user."""
    if not user_id:
        return None

    try:
        with engine.begin() as conn:
            row = conn.execute(
                text(
                    """
                    INSERT INTO reviews (user_id, language, source_code, error_count, warn_count, quality_score)
                    VALUES (:user_id, :language, :source_code, :error_count, :warn_count, :quality_score)
                    RETURNING id
                    """
                ),
                {
                    "user_id": user_id,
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


def get_review_history(
    user_id: Optional[str],
    limit: int = 25,
    offset: int = 0,
    language: Optional[str] = None,
    query: Optional[str] = None,
) -> dict[str, Any]:
    """Fetch recent reviews (with optional filter/search/pagination), stats, top mistakes, and quality trend."""
    empty = {
        "stats": {"total_reviews": 0, "total_errors": 0, "total_warnings": 0, "by_language": {}},
        "top_mistakes": [],
        "quality_trend": [],
        "reviews": [],
        "total_matching": 0,
        "has_more": False,
    }
    if not user_id:
        return empty

    where_clauses = ["user_id = :user_id"]
    params: dict[str, Any] = {"user_id": user_id, "limit": limit, "offset": offset}
    if language:
        where_clauses.append("language = :language")
        params["language"] = language
    if query and query.strip():
        where_clauses.append("source_code ILIKE :q")
        params["q"] = f"%{query.strip()}%"
    where_sql = " AND ".join(where_clauses)

    try:
        with engine.connect() as conn:
            total_matching_row = conn.execute(
                text(f"SELECT COUNT(*) FROM reviews WHERE {where_sql}"),
                params,
            ).fetchone()
            total_matching = int(total_matching_row[0]) if total_matching_row else 0

            rows = conn.execute(
                text(
                    f"""
                    SELECT id, language, source_code, error_count, warn_count, quality_score, created_at
                    FROM reviews
                    WHERE {where_sql}
                    ORDER BY created_at DESC
                    LIMIT :limit OFFSET :offset
                    """
                ),
                params,
            ).fetchall()

            stats = conn.execute(
                text(
                    """
                    SELECT
                      COUNT(*) AS total_reviews,
                      COALESCE(SUM(error_count), 0) AS total_errors,
                      COALESCE(SUM(warn_count), 0) AS total_warnings
                    FROM reviews
                    WHERE user_id = :user_id
                    """
                ),
                {"user_id": user_id},
            ).fetchone()

            lang_rows = conn.execute(
                text(
                    """
                    SELECT language, COUNT(*) AS count
                    FROM reviews
                    WHERE user_id = :user_id
                    GROUP BY language
                    ORDER BY count DESC
                    """
                ),
                {"user_id": user_id},
            ).fetchall()

            mistake_rows = conn.execute(
                text(
                    """
                    SELECT f.tool, f.severity, f.message, COUNT(*) AS count
                    FROM findings f
                    JOIN reviews r ON f.review_id = r.id
                    WHERE r.user_id = :user_id
                    GROUP BY f.tool, f.severity, f.message
                    ORDER BY count DESC
                    LIMIT 5
                    """
                ),
                {"user_id": user_id},
            ).fetchall()

            reviews_list = [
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
            ]

            # Oldest -> newest for the last 10 matching reviews shown
            trend = [
                {
                    "label": f"#{idx + 1}",
                    "language": rev["language"],
                    "score": float(rev["quality_score"]) if rev["quality_score"] is not None else 0.0,
                    "errors": rev["error_count"],
                }
                for idx, rev in enumerate(reversed(reviews_list[:10]))
            ]

            return {
                "stats": {
                    "total_reviews": int(stats[0]) if stats else 0,
                    "total_errors": int(stats[1]) if stats else 0,
                    "total_warnings": int(stats[2]) if stats else 0,
                    "by_language": {r[0]: int(r[1]) for r in lang_rows},
                },
                "top_mistakes": [
                    {
                        "tool": m[0],
                        "severity": m[1],
                        "message": m[2],
                        "count": int(m[3]),
                    }
                    for m in mistake_rows
                ],
                "quality_trend": trend,
                "reviews": reviews_list,
                "total_matching": total_matching,
                "has_more": (offset + len(reviews_list)) < total_matching,
            }
    except Exception as exc:
        print(f"[DB History Warning] {exc}")
        return empty


def delete_review_from_db(review_id: str, user_id: str) -> bool:
    """Delete a review (and its findings) owned by user_id."""
    try:
        with engine.begin() as conn:
            owned = conn.execute(
                text("SELECT 1 FROM reviews WHERE id = :review_id AND user_id = :user_id"),
                {"review_id": review_id, "user_id": user_id},
            ).fetchone()
            if not owned:
                return False
            conn.execute(
                text("DELETE FROM findings WHERE review_id = :review_id"),
                {"review_id": review_id},
            )
            conn.execute(
                text("DELETE FROM reviews WHERE id = :review_id AND user_id = :user_id"),
                {"review_id": review_id, "user_id": user_id},
            )
            return True
    except Exception as exc:
        print(f"[DB Delete Warning] {exc}")
        return False


def mark_review_findings_verified(review_id: str, user_id: str) -> bool:
    """Mark findings as verified for a review owned by user_id."""
    try:
        with engine.begin() as conn:
            owned = conn.execute(
                text("SELECT 1 FROM reviews WHERE id = :review_id AND user_id = :user_id"),
                {"review_id": review_id, "user_id": user_id},
            ).fetchone()
            if not owned:
                return False
            conn.execute(
                text("UPDATE findings SET is_verified = true WHERE review_id = :review_id"),
                {"review_id": review_id},
            )
            return True
    except Exception as exc:
        print(f"[DB Verify Mark Warning] {exc}")
        return False