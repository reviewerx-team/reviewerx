import importlib.util
import shutil
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from database import check_db_connection

app = FastAPI(title="ReviewerX API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
def health_check():
    db_ok, db_info = check_db_connection()
    return {
        "status": "ready",
        "database_connected": db_ok,
        "database": db_info,
        "tools": {
            "python": True,
            "ruff": importlib.util.find_spec("ruff") is not None,
            "node": shutil.which("node") is not None,
            "javac": shutil.which("javac") is not None,
            "g++": shutil.which("g++") is not None,
        },
    }