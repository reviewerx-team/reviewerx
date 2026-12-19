import re
import subprocess
import tempfile
from pathlib import Path
from typing import Sequence


def _strip_temp_dir(text: str, tmp_dir: str) -> str:
    """Remove temporary directory paths (including Windows 8.3 short paths) from tool output."""
    if not text:
        return text
    dir_name = Path(tmp_dir).name
    cleaned = text
    for candidate in (tmp_dir, str(Path(tmp_dir).resolve())):
        for variant in (candidate, candidate.replace("\\", "/")):
            cleaned = cleaned.replace(variant + "\\", "").replace(variant + "/", "").replace(variant, "")
    # Catch Windows 8.3 short paths or symlinked temp roots referencing the same dir name
    if dir_name:
        cleaned = re.sub(
            rf"(?:[A-Za-z]:[\\/]|/)[^\r\n\"']*?{re.escape(dir_name)}[\\/]+",
            "",
            cleaned,
        )
    return cleaned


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
                encoding="utf-8",
                errors="replace",
                timeout=timeout_seconds,
                shell=False,
            )
            return (
                proc.returncode,
                _strip_temp_dir(proc.stdout, tmp_dir),
                _strip_temp_dir(proc.stderr, tmp_dir),
            )
        except subprocess.TimeoutExpired:
            return -1, "", f"Analyzer timed out after {timeout_seconds} seconds."
        except FileNotFoundError:
            return -2, "", f"Required tool not found: {cmd[0]}"