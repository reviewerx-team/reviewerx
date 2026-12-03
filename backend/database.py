import os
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