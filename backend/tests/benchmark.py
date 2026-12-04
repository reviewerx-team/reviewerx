import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from analyzers.router import run_analyzer

CASES = [
    # Python (buggy + clean)
    ("python", True, "def add(a, b):\n    return a + b:\n"),
    ("python", True, "import os\ndef f(x):\n    return x + y\n"),
    ("python", False, "def add(a, b):\n    return a + b\n"),
    ("python", False, "nums = [1, 2, 3]\nprint(sum(nums))\n"),
    # JavaScript (buggy + clean)
    ("javascript", True, "function greet(name {\n  console.log(name);\n}\n"),
    ("javascript", True, "const x = ;\n"),
    ("javascript", False, "function greet(name) {\n  console.log(name);\n}\n"),
    ("javascript", False, "const total = [1, 2, 3].reduce((a, b) => a + b, 0);\n"),
    # Java (buggy + clean)
    ("java", True, 'public class Main { public static void main(String[] a) { System.out.println("Hi") } }\n'),
    ("java", True, "public class Main { public static void main(String[] a) { int x = \"text\"; } }\n"),
    ("java", False, 'public class Main { public static void main(String[] a) { System.out.println("Hi"); } }\n'),
    ("java", False, "public class Calc { public static int add(int a, int b) { return a + b; } }\n"),
    # C++ (buggy + clean)
    ("cpp", True, '#include <iostream>\nint main() { std::cout << "Hi" return 0; }\n'),
    ("cpp", True, "int main() { int x = \"bad\"; return 0; }\n"),
    ("cpp", False, '#include <iostream>\nint main() { std::cout << "Hi"; return 0; }\n'),
    ("cpp", False, "int add(int a, int b) { return a + b; }\nint main() { return add(1, 2); }\n"),
]


def main():
    stats = {}
    for lang, expect_issue, code in CASES:
        start = time.perf_counter()
        findings = run_analyzer(lang, code)
        elapsed_ms = (time.perf_counter() - start) * 1000

        # Skip if compiler isn't installed locally
        if any(f.category == "analyzer_unavailable" for f in findings):
            stats.setdefault(lang, {"skipped": True})
            continue

        s = stats.setdefault(lang, {"tp": 0, "fn": 0, "fp": 0, "tn": 0, "times": []})
        has_issue = len(findings) > 0
        s["times"].append(elapsed_ms)
        if expect_issue and has_issue:
            s["tp"] += 1
        elif expect_issue and not has_issue:
            s["fn"] += 1
        elif not expect_issue and has_issue:
            s["fp"] += 1
        else:
            s["tn"] += 1

    print("\n| Language | Detection Rate | False Positives | Avg Latency (ms) |")
    print("| :--- | :--- | :--- | :--- |")
    for lang, s in stats.items():
        if s.get("skipped"):
            print(f"| {lang.upper()} | Skipped (compiler not installed) | — | — |")
            continue
        det = (s["tp"] / max(1, s["tp"] + s["fn"])) * 100
        fpr = (s["fp"] / max(1, s["fp"] + s["tn"])) * 100
        avg_ms = sum(s["times"]) / len(s["times"])
        print(f"| {lang.upper()} | {det:.1f}% ({s['tp']}/{s['tp']+s['fn']}) | {fpr:.1f}% ({s['fp']}/{s['fp']+s['tn']}) | {avg_ms:.1f} ms |")


if __name__ == "__main__":
    main()