import json
import os
import secrets
import string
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


def _gen_join_code(length: int = 8) -> str:
    alphabet = string.ascii_uppercase + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(length))


def create_classroom_in_db(name: str, owner_id: str) -> Optional[dict[str, Any]]:
    try:
        join_code = _gen_join_code(8)
        with engine.begin() as conn:
            row = conn.execute(
                text(
                    """
                    INSERT INTO classrooms (name, join_code, owner_id)
                    VALUES (:name, :join_code, :owner_id)
                    RETURNING id, name, join_code, owner_id, created_at
                    """
                ),
                {"name": name.strip(), "join_code": join_code, "owner_id": owner_id},
            ).fetchone()
            if not row:
                return None
            cid = str(row[0])
            conn.execute(
                text(
                    """
                    INSERT INTO classroom_members (classroom_id, user_id, role)
                    VALUES (:cid, :uid, 'owner')
                    ON CONFLICT (classroom_id, user_id) DO NOTHING
                    """
                ),
                {"cid": cid, "uid": owner_id},
            )
            return {
                "id": cid,
                "name": row[1],
                "join_code": row[2],
                "role": "owner",
                "member_count": 1,
                "submission_count": 0,
                "created_at": row[4].isoformat() if row[4] else None,
            }
    except Exception as exc:
        print(f"[DB Create Classroom Warning] {exc}")
        return None


def list_classrooms_for_user(user_id: str) -> list[dict[str, Any]]:
    try:
        with engine.connect() as conn:
            rows = conn.execute(
                text(
                    """
                    SELECT
                      c.id,
                      c.name,
                      c.join_code,
                      m.role,
                      c.created_at,
                      (SELECT COUNT(*) FROM classroom_members cm WHERE cm.classroom_id = c.id) AS member_count,
                      (SELECT COUNT(*) FROM classroom_submissions cs WHERE cs.classroom_id = c.id) AS sub_count
                    FROM classrooms c
                    JOIN classroom_members m ON m.classroom_id = c.id
                    WHERE m.user_id = :user_id
                    ORDER BY c.created_at DESC
                    """
                ),
                {"user_id": user_id},
            ).fetchall()
            return [
                {
                    "id": str(r[0]),
                    "name": r[1],
                    "join_code": r[2],
                    "role": r[3],
                    "created_at": r[4].isoformat() if r[4] else None,
                    "member_count": int(r[5] or 0),
                    "submission_count": int(r[6] or 0),
                }
                for r in rows
            ]
    except Exception as exc:
        print(f"[DB List Classrooms Warning] {exc}")
        return []


def join_classroom_by_code(join_code: str, user_id: str) -> Optional[dict[str, Any]]:
    code = join_code.strip().upper()
    try:
        with engine.begin() as conn:
            room = conn.execute(
                text("SELECT id, name, join_code, created_at FROM classrooms WHERE join_code = :code"),
                {"code": code},
            ).fetchone()
            if not room:
                return None
            cid = str(room[0])
            conn.execute(
                text(
                    """
                    INSERT INTO classroom_members (classroom_id, user_id, role)
                    VALUES (:cid, :uid, 'member')
                    ON CONFLICT (classroom_id, user_id) DO NOTHING
                    """
                ),
                {"cid": cid, "uid": user_id},
            )
            return {
                "id": cid,
                "name": room[1],
                "join_code": room[2],
                "created_at": room[3].isoformat() if room[3] else None,
            }
    except Exception as exc:
        print(f"[DB Join Classroom Warning] {exc}")
        return None


def record_classroom_submission(
    *,
    classroom_id: str,
    user_id: str,
    language: str,
    error_count: int,
    warn_count: int,
    quality_score: float,
    grade: str,
    categories: list[dict[str, str]],
) -> Optional[dict[str, Any]]:
    try:
        with engine.begin() as conn:
            member = conn.execute(
                text("SELECT 1 FROM classroom_members WHERE classroom_id = :cid AND user_id = :uid"),
                {"cid": classroom_id, "uid": user_id},
            ).fetchone()
            if not member:
                return None
            row = conn.execute(
                text(
                    """
                    INSERT INTO classroom_submissions
                      (classroom_id, user_id, language, error_count, warn_count, quality_score, grade, categories_json)
                    VALUES
                      (:cid, :uid, :lang, :err, :warn, :score, :grade, CAST(:cats AS jsonb))
                    RETURNING id, created_at
                    """
                ),
                {
                    "cid": classroom_id,
                    "uid": user_id,
                    "lang": language,
                    "err": error_count,
                    "warn": warn_count,
                    "score": quality_score,
                    "grade": grade,
                    "cats": json.dumps(categories),
                },
            ).fetchone()
            return {
                "id": str(row[0]) if row else None,
                "classroom_id": classroom_id,
                "language": language,
                "error_count": error_count,
                "warn_count": warn_count,
                "quality_score": quality_score,
                "grade": grade,
                "categories": categories,
                "created_at": row[1].isoformat() if row and row[1] else None,
            }
    except Exception as exc:
        print(f"[DB Classroom Submit Warning] {exc}")
        return None


def get_classroom_heatmap_data(classroom_id: str, user_id: str) -> Optional[tuple[dict[str, Any], list[dict[str, Any]]]]:
    try:
        with engine.connect() as conn:
            meta = conn.execute(
                text(
                    """
                    SELECT c.id, c.name, c.join_code, m.role,
                      (SELECT COUNT(*) FROM classroom_members cm WHERE cm.classroom_id = c.id) AS member_count
                    FROM classrooms c
                    JOIN classroom_members m ON m.classroom_id = c.id
                    WHERE c.id = :cid AND m.user_id = :uid
                    """
                ),
                {"cid": classroom_id, "uid": user_id},
            ).fetchone()
            if not meta:
                return None
            rows = conn.execute(
                text(
                    """
                    SELECT user_id, language, error_count, warn_count, quality_score, grade, categories_json, created_at
                    FROM classroom_submissions
                    WHERE classroom_id = :cid
                    ORDER BY created_at DESC
                    LIMIT 500
                    """
                ),
                {"cid": classroom_id},
            ).fetchall()
            classroom_meta = {
                "id": str(meta[0]),
                "name": meta[1],
                "join_code": meta[2],
                "role": meta[3],
                "member_count": int(meta[4] or 0),
            }
            subs = [
                {
                    "user_id": str(r[0]),
                    "language": r[1],
                    "error_count": int(r[2] or 0),
                    "warn_count": int(r[3] or 0),
                    "quality_score": float(r[4] or 0.0),
                    "grade": r[5],
                    "categories": r[6] if isinstance(r[6], list) else (json.loads(r[6]) if r[6] else []),
                    "created_at": r[7].isoformat() if r[7] else None,
                }
                for r in rows
            ]
            return classroom_meta, subs
    except Exception as exc:
        print(f"[DB Classroom Heatmap Warning] {exc}")
        return None