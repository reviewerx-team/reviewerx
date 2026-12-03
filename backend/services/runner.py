import subprocess
import tempfile
from pathlib import Path
from typing import Sequence


def run_tool_on_code(
    code: str,
    filename: str,
    command_builder,
    timeout_seconds: int = 5,
) -> tuple[int, str, str]:
    """Write code to an isolated temp directory, run a command safely, and clean up."""
    with tempfile.TemporaryDirectory(prefix="reviewerx_") as tmp_dir:
        file_path = Path(tmp_dir) / filename
        file_path.write_text(code, encoding="utf-8")

        cmd: Sequence[str] = command_builder(str(file_path))
        try:
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=timeout_seconds,
                shell=False,
            )
            return proc.returncode, proc.stdout, proc.stderr
        except subprocess.TimeoutExpired:
            return -1, "", f"Analyzer timed out after {timeout_seconds} seconds."
        except FileNotFoundError:
            return -2, "", f"Required tool not found: {cmd[0]}"