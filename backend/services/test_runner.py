import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from typing import Any


def is_server_test_runner_enabled() -> bool:
    """Explicit opt-in flag so untrusted code never runs on shared public Render."""
    return os.getenv("ENABLE_SERVER_TEST_RUNNER", "false").strip().lower() in ("1", "true", "yes")


def _safe_env() -> dict[str, str]:
    """Strip all secrets (GEMINI_API_KEY, DATABASE_URL, SUPABASE_*) from subprocess env."""
    keep = ("PATH", "PATHEXT", "SYSTEMROOT", "HOME", "TMPDIR", "TEMP", "TMP", "LANG")
    return {k: os.environ[k] for k in keep if k in os.environ}


def _make_limits_preexec(apply_address_space: bool = False):
    if os.name != "posix":
        return None
    import resource

    def _apply() -> None:
        resource.setrlimit(resource.RLIMIT_CPU, (3, 3))
        resource.setrlimit(resource.RLIMIT_FSIZE, (2 * 1024 * 1024, 2 * 1024 * 1024))
        try:
            resource.setrlimit(resource.RLIMIT_NPROC, (32, 32))
        except Exception:
            pass
        if apply_address_space:
            # Never apply RLIMIT_AS to JVM/Node V8 (they reserve >256MB virtual memory at startup)
            try:
                limit_bytes = 256 * 1024 * 1024
                resource.setrlimit(resource.RLIMIT_AS, (limit_bytes, limit_bytes))
            except Exception:
                pass

    return _apply


def run_unit_tests(language: str, source_code: str, test_code: str) -> dict[str, Any]:
    if not is_server_test_runner_enabled():
        return {
            "enabled": False,
            "mode": "browser_pyodide" if language == "python" else "disabled",
            "passed": 0,
            "failed": 0,
            "duration_ms": 0.0,
            "output": "",
            "tests": [],
            "message": (
                "Server-side test execution is disabled on this public host for safety. "
                "Python tests run directly in your browser Pyodide WASM worker; set "
                "ENABLE_SERVER_TEST_RUNNER=true only inside an isolated local Docker container."
            ),
        }

    t0 = time.perf_counter()
    timeout_s = 5
    env = _safe_env()

    with tempfile.TemporaryDirectory(prefix="reviewerx_test_") as tmp_dir:
        root = Path(tmp_dir)
        try:
            if language == "python":
                (root / "solution.py").write_text(source_code, encoding="utf-8")
                (root / "test_solution.py").write_text(test_code, encoding="utf-8")
                cmd = [sys.executable, "-m", "pytest", "-q", "test_solution.py"]
                preexec = _make_limits_preexec(apply_address_space=True)
            elif language == "javascript":
                if not shutil.which("node"):
                    return {"enabled": True, "mode": "server", "passed": 0, "failed": 0, "duration_ms": 0.0, "output": "", "tests": [], "message": "Node.js is not installed."}
                (root / "solution.js").write_text(source_code, encoding="utf-8")
                (root / "test_solution.js").write_text(test_code, encoding="utf-8")
                cmd = ["node", "--test", "test_solution.js"]
                preexec = _make_limits_preexec(apply_address_space=False)
            elif language == "cpp":
                if not shutil.which("g++"):
                    return {"enabled": True, "mode": "server", "passed": 0, "failed": 0, "duration_ms": 0.0, "output": "", "tests": [], "message": "g++ is not installed."}
                src = root / "test_main.cpp"
                bin_path = root / "test_bin"
                src.write_text(f"{source_code}\n\n{test_code}\n", encoding="utf-8")
                comp = subprocess.run(
                    ["g++", "-std=c++17", "-O0", str(src), "-o", str(bin_path)],
                    capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout_s, shell=False, env=env, cwd=tmp_dir,
                )
                if comp.returncode != 0:
                    return {
                        "enabled": True, "mode": "server", "passed": 0, "failed": 1,
                        "duration_ms": round((time.perf_counter() - t0) * 1000, 1),
                        "output": comp.stderr[:3000], "tests": [{"name": "compile", "status": "failed"}],
                        "message": "C++ test compilation failed.",
                    }
                cmd = [str(bin_path)]
                preexec = _make_limits_preexec(apply_address_space=True)
            else:
                return {
                    "enabled": True, "mode": "server", "passed": 0, "failed": 0, "duration_ms": 0.0,
                    "output": "", "tests": [],
                    "message": "Server-side Java JUnit execution requires JUnit 5 JAR inside an isolated container.",
                }

            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=timeout_s,
                shell=False,
                env=env,
                cwd=tmp_dir,
                preexec_fn=preexec,
            )
            combined = (proc.stdout + "\n" + proc.stderr).strip()[:4000]
            passed = failed = 0
            if m := re.search(r"(\d+)\s+passed", combined):
                passed = int(m.group(1))
            if m := re.search(r"(\d+)\s+failed", combined):
                failed = int(m.group(1))
            if passed == 0 and failed == 0:
                passed = 1 if proc.returncode == 0 else 0
                failed = 0 if proc.returncode == 0 else 1

            return {
                "enabled": True,
                "mode": "server",
                "passed": passed,
                "failed": failed,
                "duration_ms": round((time.perf_counter() - t0) * 1000, 1),
                "output": combined,
                "tests": [],
                "message": "Tests executed successfully." if failed == 0 else "One or more tests failed.",
            }
        except subprocess.TimeoutExpired:
            return {
                "enabled": True, "mode": "server", "passed": 0, "failed": 1,
                "duration_ms": round((time.perf_counter() - t0) * 1000, 1),
                "output": f"Execution timed out after {timeout_s}s.",
                "tests": [{"name": "timeout", "status": "failed"}],
                "message": f"Execution stopped after {timeout_s}s timeout.",
            }
