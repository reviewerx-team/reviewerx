import argparse
import csv
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from analyzers.router import run_analyzer
from services.taint_analyzer import analyze_taint

# 60 labeled snippets: 15 per language (8 buggy/security + 7 clean)
CASES = [
    # Python (8 buggy/security + 7 clean)
    ("python", True, "def add(a, b):\n    return a + b:\n"),
    ("python", True, "import os\ndef f(x):\n    return x + y\n"),
    ("python", True, 'print("hello"\n'),
    ("python", True, "def broken():\nreturn 1\n"),
    ("python", True, "def f():\n    temp = 42\n    return 1\n"),
    ("python", True, "try:\n    value = 1\nexcept:\n    pass\n"),
    ("python", True, 'def run(cmd):\n    eval(cmd)\n'),
    ("python", True, 'PASSWORD = "super_secret_123"\n'),
    ("python", False, "def add(a, b):\n    return a + b\n"),
    ("python", False, "nums = [1, 2, 3]\nprint(sum(nums))\n"),
    ("python", False, "class Counter:\n    def __init__(self):\n        self.value = 0\n\n    def inc(self):\n        self.value += 1\n"),
    ("python", False, "def factorial(n):\n    if n <= 1:\n        return 1\n    return n * factorial(n - 1)\n"),
    ("python", False, "items = [i * 2 for i in range(5) if i % 2 == 0]\nprint(items)\n"),
    ("python", False, 'def greet(name: str) -> str:\n    return f"Hello, {name}!"\n'),
    ("python", False, "def is_even(n: int) -> bool:\n    return n % 2 == 0\n"),
    # JavaScript (8 buggy/security + 7 clean)
    ("javascript", True, "function greet(name {\n  console.log(name);\n}\n"),
    ("javascript", True, "const x = ;\n"),
    ("javascript", True, 'const s = "hello;\n'),
    ("javascript", True, "let a = 1;\nlet a = 2;\n"),
    ("javascript", True, "function test() {\n  return 1;\n"),
    ("javascript", True, "const obj = { a: 1 b: 2 };\n"),
    ("javascript", True, "const q = req.query.name;\nel.innerHTML = q;\n"),
    ("javascript", True, 'const api_key = "sk_live_987654321";\n'),
    ("javascript", False, "function greet(name) {\n  console.log(name);\n}\n"),
    ("javascript", False, "const total = [1, 2, 3].reduce((a, b) => a + b, 0);\n"),
    ("javascript", False, "class Point {\n  constructor(x, y) {\n    this.x = x;\n    this.y = y;\n  }\n}\n"),
    ("javascript", False, "async function fetchData(url) {\n  return await Promise.resolve(url);\n}\n"),
    ("javascript", False, 'const user = { name: "Ada", scores: [10, 20] };\nconst [first] = user.scores;\n'),
    ("javascript", False, '// comment with brace {\nconst msg = "ok";\n'),
    ("javascript", False, "const double = (n) => n * 2;\nconsole.log(double(4));\n"),
    # Java (8 buggy/security + 7 clean)
    ("java", True, 'public class Main { public static void main(String[] a) { System.out.println("Hi") } }\n'),
    ("java", True, 'public class Main { public static void main(String[] a) { int x = "text"; } }\n'),
    ("java", True, "public class Main { public static int f() { return unknownVar; } }\n"),
    ("java", True, "public class Main { public static int f(int x) { if (x > 0) return x; } }\n"),
    ("java", True, "public class Main { public static void main(String[] a) { int x = 1; }\n"),
    ("java", True, "// public class Fake\npublic class Real { public static int f() { return 1 } }\n"),
    ("java", True, 'public class Sec { public static void run(String cmd) throws Exception { Runtime.getRuntime().exec(cmd); } }\n'),
    ("java", True, 'public class Auth { String password = "hardcoded_password"; }\n'),
    ("java", False, 'public class Main { public static void main(String[] a) { System.out.println("Hi"); } }\n'),
    ("java", False, "public class Calc { public static int add(int a, int b) { return a + b; } }\n"),
    ("java", False, "public class Loop { public static int sum(int n) { int s = 0; for (int i = 0; i < n; i++) s += i; return s; } }\n"),
    ("java", False, "// public class Ignored\npublic class Real { public int get() { return 42; } }\n"),
    ("java", False, "public class Box { private int v; public Box(int v) { this.v = v; } public int get() { return v; } }\n"),
    ("java", False, "public class StrUtil { public static boolean isEmpty(String s) { return s == null || s.isEmpty(); } }\n"),
    ("java", False, "public class Pair { public final int a; public final int b; public Pair(int a, int b) { this.a = a; this.b = b; } }\n"),
    # C++ (8 buggy/security + 7 clean)
    ("cpp", True, '#include <iostream>\nint main() { std::cout << "Hi" return 0; }\n'),
    ("cpp", True, 'int main() { int x = "bad"; return 0; }\n'),
    ("cpp", True, "int main() { return undeclared_var; }\n"),
    ("cpp", True, "int main() { int unused_val = 5; return 0; }\n"),
    ("cpp", True, "int main() { int x = 1;\n"),
    ("cpp", True, "int f(int x) { if (x > 0) return x; }\nint main() { return f(1); }\n"),
    ("cpp", True, "#include <cstdio>\nint main() { char b[8]; gets(b); return 0; }\n"),
    ("cpp", True, '#include <cstdlib>\nint main() { system("ls"); return 0; }\n'),
    ("cpp", False, '#include <iostream>\nint main() { std::cout << "Hi"; return 0; }\n'),
    ("cpp", False, "int add(int a, int b) { return a + b; }\nint main() { return add(1, 2); }\n"),
    ("cpp", False, "#include <vector>\nint main() { std::vector<int> v = {1, 2, 3}; return static_cast<int>(v.size()); }\n"),
    ("cpp", False, "struct Point { int x; int y; };\nint main() { Point p{1, 2}; return p.x + p.y; }\n"),
    ("cpp", False, "int fact(int n) { return (n <= 1) ? 1 : n * fact(n - 1); }\nint main() { return fact(4); }\n"),
    ("cpp", False, "int main() { int sum = 0; for (int i = 0; i < 5; ++i) sum += i; return sum; }\n"),
    ("cpp", False, "int max2(int a, int b) { return a > b ? a : b; }\nint main() { return max2(3, 7); }\n"),
]


def main():
    parser = argparse.ArgumentParser(description="ReviewerX 60-snippet multi-language benchmark")
    parser.add_argument("--export-csv", help="Optional path to export benchmark results as CSV")
    args = parser.parse_args()

    stats = {}
    for lang, expect_issue, code in CASES:
        start = time.perf_counter()
        findings = run_analyzer(lang, code)
        taint = analyze_taint(lang, code)
        elapsed_ms = (time.perf_counter() - start) * 1000

        # Skip language if the required compiler/runtime is not installed locally
        if any(f.category == "analyzer_unavailable" for f in findings):
            stats.setdefault(lang, {"skipped": True})
            continue

        s = stats.setdefault(lang, {"tp": 0, "fn": 0, "fp": 0, "tn": 0, "err": 0, "times": []})
        if s.get("skipped"):
            continue

        if any(f.category == "analyzer_error" for f in findings):
            s["err"] += 1
            continue

        has_issue = any(f.severity in ("error", "warning") for f in findings) or taint["flow_count"] > 0
        s["times"].append(elapsed_ms)
        if expect_issue and has_issue:
            s["tp"] += 1
        elif expect_issue and not has_issue:
            s["fn"] += 1
        elif not expect_issue and has_issue:
            s["fp"] += 1
        else:
            s["tn"] += 1

    print(f"\nBenchmark suite: {len(CASES)} snippets (static analyzers + OWASP taint-flow)")
    print("\n| Language | Detection Rate | False Positives | Tool Errors | Avg Latency (ms) |")
    print("| :--- | :--- | :--- | :--- | :--- |")
    rows = []
    for lang, s in stats.items():
        if s.get("skipped"):
            print(f"| {lang.upper()} | Skipped (compiler not installed) | — | — | — |")
            rows.append([lang.upper(), "skipped", "", "", "", s.get("err", 0), ""])
            continue
        buggy_total = s["tp"] + s["fn"]
        clean_total = s["fp"] + s["tn"]
        det = (s["tp"] / buggy_total) * 100 if buggy_total else 0.0
        fpr = (s["fp"] / clean_total) * 100 if clean_total else 0.0
        avg_ms = (sum(s["times"]) / len(s["times"])) if s["times"] else 0.0
        det_str = f"{det:.1f}% ({s['tp']}/{buggy_total})" if buggy_total else "N/A"
        fpr_str = f"{fpr:.1f}% ({s['fp']}/{clean_total})" if clean_total else "N/A"
        avg_str = f"{avg_ms:.1f} ms" if s["times"] else "—"
        print(f"| {lang.upper()} | {det_str} | {fpr_str} | {s['err']} | {avg_str} |")
        rows.append([lang.upper(), f"{det:.1f}", f"{s['tp']}/{buggy_total}", f"{fpr:.1f}", f"{s['fp']}/{clean_total}", s["err"], f"{avg_ms:.1f}"])

    if args.export_csv:
        out_path = Path(args.export_csv)
        with out_path.open("w", newline="", encoding="utf-8") as fh:
            writer = csv.writer(fh)
            writer.writerow(["language", "detection_pct", "detection_ratio", "fpr_pct", "fpr_ratio", "tool_errors", "avg_latency_ms"])
            writer.writerows(rows)
        print(f"\nExported CSV to {out_path}")


if __name__ == "__main__":
    main()
