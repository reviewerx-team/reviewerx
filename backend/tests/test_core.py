"""Core unit tests for ReviewerX backend (stdlib unittest; zero external test deps)."""
import io
import json
import os
import re
import sys
import types
import unittest
import zipfile
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_DIR = BACKEND_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))

# Stub database module when SQLAlchemy binary wheels are unavailable in local CI/sandbox
if "database" not in sys.modules:
    fake_db = types.ModuleType("database")
    fake_db.check_db_connection = lambda: (True, "Test Mock")
    fake_db.get_review_history = lambda user_id=None, limit=25, offset=0, language=None, query=None: {
        "stats": {"total_reviews": 1 if user_id else 0, "total_errors": 0, "total_warnings": 0, "by_language": {"python": 1} if user_id else {}},
        "top_mistakes": [],
        "quality_trend": [],
        "reviews": [{"id": "00000000-0000-0000-0000-000000000001"}] if user_id else [],
        "total_matching": 1 if user_id else 0,
        "has_more": False,
    }
    fake_db.save_review_to_db = lambda **kwargs: "00000000-0000-0000-0000-000000000001"
    fake_db.delete_review_from_db = lambda review_id, user_id: review_id == "00000000-0000-0000-0000-000000000001"
    fake_db.mark_review_findings_verified = lambda review_id, user_id: True
    fake_db.create_classroom_in_db = lambda name, owner_id: {"id": "00000000-0000-0000-0000-000000000010", "name": name, "join_code": "ABCD1234", "role": "owner", "member_count": 1, "submission_count": 0}
    fake_db.list_classrooms_for_user = lambda user_id: []
    fake_db.join_classroom_by_code = lambda code, user_id: {"id": "00000000-0000-0000-0000-000000000010", "name": "Demo", "join_code": code} if code == "ABCD1234" else None
    fake_db.record_classroom_submission = lambda **kwargs: {"id": "sub-1", **kwargs}
    fake_db.get_classroom_heatmap_data = lambda cid, uid: None
    sys.modules["database"] = fake_db

import asyncio
import hashlib
import hmac
from fastapi import HTTPException
from pydantic import ValidationError
import main
import schemas
from services.ast_parser import (
    analyze_clike_complexity_ast,
    analyze_js_ast_findings,
    detect_clike_smells_ast,
    is_tree_sitter_available,
)
from services.classroom_service import aggregate_classroom_heatmap, classify_findings_to_categories
from services.complexity_analyzer import analyze_complexity
from services.diagram_engine import generate_diagrams
from services.github_webhook import format_pr_review_markdown, verify_github_signature
from services.llm_provider import _build_gemini_client
from services.rate_limiter import SlidingWindowRateLimiter
from services.repo_analyzer import analyze_github_url, analyze_zip_archive
from services.smell_detector import analyze_smells, compute_composite_grade
from services.taint_analyzer import analyze_taint
from services.test_runner import run_unit_tests


def _zip_bytes(entries):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, content in entries:
            zf.writestr(name, content)
    return buf.getvalue()


class ReviewerXCoreTests(unittest.TestCase):
    def test_schemas_reject_whitespace(self):
        for cls, kwargs in [
            (schemas.CodeRequest, {"language": "python", "code": "   \n\t"}),
            (schemas.VerifyRequest, {"language": "python", "original_code": " ", "fixed_code": "x=1"}),
            (schemas.AskRequest, {"language": "python", "code": "x=1", "question": "  "}),
            (schemas.RunTestsRequest, {"language": "python", "source_code": "x=1", "test_code": "  "}),
            (schemas.RepoGitHubRequest, {"url": "          "}),
        ]:
            with self.assertRaises(ValidationError):
                cls(**kwargs)

    def test_rate_limiter(self):
        lim = SlidingWindowRateLimiter(max_requests=2, window_seconds=60)
        self.assertEqual(lim.check("ip1")[0], True)
        self.assertEqual(lim.check("ip1")[0], True)
        allowed, retry = lim.check("ip1")
        self.assertFalse(allowed)
        self.assertGreaterEqual(retry, 1)
        self.assertEqual(lim.check("ip2")[0], True)

    def test_verify_fix_paths(self):
        clean = main.verify_fix(schemas.VerifyRequest(language="python", original_code="def a(x):\n    return x\n", fixed_code="def a(x):\n    return x\n"), user_id=None)
        self.assertTrue(clean.verified)
        self.assertEqual(clean.resolved_count, 0)

        fixed = main.verify_fix(schemas.VerifyRequest(language="python", original_code="def a(x):\n    return y\n", fixed_code="def a(x):\n    return x\n"), user_id=None)
        self.assertTrue(fixed.verified)
        self.assertGreaterEqual(fixed.resolved_count, 1)

        broken = main.verify_fix(schemas.VerifyRequest(language="python", original_code="def a(x):\n    return y\n", fixed_code="def a(x):\n    return z\n"), user_id=None)
        self.assertFalse(broken.verified)

    def test_history_auth_and_delete(self):
        prev_url, prev_key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_ANON_KEY")
        orig_verify = main.verify_bearer_token
        try:
            os.environ["SUPABASE_URL"] = ""
            os.environ["SUPABASE_ANON_KEY"] = ""
            with self.assertRaises(HTTPException) as ctx:
                main.list_history(limit=25, offset=0, language=None, q=None, authorization="Bearer x")
            self.assertEqual(ctx.exception.status_code, 503)

            os.environ["SUPABASE_URL"] = "https://example.supabase.co"
            os.environ["SUPABASE_ANON_KEY"] = "key"
            main.verify_bearer_token = lambda _auth: "user-1"
            res = main.list_history(limit=25, offset=0, language="python", q="def", authorization="Bearer good")
            self.assertEqual(res["total_matching"], 1)

            with self.assertRaises(HTTPException) as bad_uuid:
                main.remove_history_item("not-a-uuid", authorization="Bearer good")
            self.assertEqual(bad_uuid.exception.status_code, 400)

            deleted = main.remove_history_item("00000000-0000-0000-0000-000000000001", authorization="Bearer good")
            self.assertTrue(deleted["deleted"])

            with self.assertRaises(HTTPException) as missing:
                main.remove_history_item("00000000-0000-0000-0000-000000000099", authorization="Bearer good")
            self.assertEqual(missing.exception.status_code, 404)
        finally:
            main.verify_bearer_token = orig_verify
            if prev_url is None:
                os.environ.pop("SUPABASE_URL", None)
            else:
                os.environ["SUPABASE_URL"] = prev_url
            if prev_key is None:
                os.environ.pop("SUPABASE_ANON_KEY", None)
            else:
                os.environ["SUPABASE_ANON_KEY"] = prev_key

    def test_complexity_taint_smells_grade(self):
        code = (
            "def find_pairs(items):\n"
            "    out = []\n"
            "    for i in range(len(items)):\n"
            "        for j in range(len(items)):\n"
            "            out.append((items[i], items[j]))\n"
            "    return out\n"
            "def q(conn, user_name):\n"
            "    sql = \"SELECT * FROM u WHERE name='\" + user_name + \"'\"\n"
            "    return conn.cursor().execute(sql)\n"
        )
        comp = analyze_complexity("python", code)
        self.assertEqual(comp["overall_time"], "O(n^2)")
        taint = analyze_taint("python", code)
        self.assertGreaterEqual(taint["flow_count"], 1)
        smells = analyze_smells("javascript", "function f(){ try{}catch(e){} }")
        self.assertGreaterEqual(smells["smell_count"], 1)
        grade = compute_composite_grade(
            maintainability_score=80,
            error_count=1,
            warning_count=2,
            security_high=1,
            security_medium=0,
            security_low=0,
            smells=smells["smells"],
        )
        self.assertIn(grade["grade"], ("A", "B", "C", "D", "F"))

    def test_diagrams_ten_views(self):
        res = generate_diagrams("python", "class A:\n    def run(self, xs):\n        for x in xs:\n            print(x)\n")
        self.assertEqual(len(res["eligibility"]), 10)
        self.assertTrue(bool(res["mermaid_code"]))

    def test_repo_analyzer_cycle_and_security(self):
        zb = _zip_bytes([
            ("app.py", "from utils import h\ndef m(): return h()\n"),
            ("utils.py", "from app import m\ndef h(): return 1\n"),
            ("../evil.py", "x=1\n"),
            ("node_modules/skip.js", "eval(1)\n"),
        ])
        report = analyze_zip_archive("demo.zip", zb)
        self.assertEqual(report["file_count"], 2)
        self.assertEqual(len(report["circular_imports"]), 1)

        for bad_url in [
            "http://169.254.169.254/latest/meta-data/",
            "https://evil.com/a/b",
            "https://github.com/owner/..",
            "https://github.com/owner/repo/tree/main/../x",
        ]:
            with self.assertRaises(ValueError):
                analyze_github_url(bad_url)

    def test_server_test_runner_disabled_by_default(self):
        prev = os.environ.pop("ENABLE_SERVER_TEST_RUNNER", None)
        try:
            res = run_unit_tests("python", "x=1", "assert x==1")
            self.assertFalse(res["enabled"])
        finally:
            if prev is not None:
                os.environ["ENABLE_SERVER_TEST_RUNNER"] = prev

    def test_gemini_client_timeout_builder(self):
        client = _build_gemini_client("dummy-key")
        self.assertIsNotNone(client)

    def test_pyodide_harness_discovers_classes(self):
        worker_js = (REPO_DIR / "frontend" / "public" / "pyodideTestRunner.worker.js").read_text(encoding="utf-8")
        m = re.search(r"const TEST_HARNESS = `([\s\S]*?)`;", worker_js)
        self.assertIsNotNone(m)
        ns = {}
        exec(m.group(1).replace("\\\\", "\\"), ns, ns)
        tests = (
            "import unittest\n"
            "def test_fn(): assert 1+1==2\n"
            "class TestSuite:\n"
            "    def test_m(self): assert add(2,3)==5\n"
            "class TestUT(unittest.TestCase):\n"
            "    def test_u(self): self.assertEqual(add(1,4),5)\n"
        )
        out = json.loads(ns["_run_reviewerx_tests"]("def add(a,b): return a+b\n", tests, 4000))
        self.assertEqual(out["passed"], 3)
        self.assertEqual(out["failed"], 0)

    def test_tree_sitter_ast_parsing_and_js_lint(self):
        self.assertTrue(is_tree_sitter_available())
        js_buggy = "function bad(x) {\n  try { eval(x); } catch (e) {}\n  return 1;\n  debugger;\n}\n"
        js_issues = analyze_js_ast_findings(js_buggy)
        codes = {i["code"] for i in js_issues}
        self.assertIn("JS_EMPTY_CATCH", codes)
        self.assertIn("JS_EVAL", codes)
        self.assertIn("JS_UNREACHABLE", codes)

        js_clean = "const double = (n) => n * 2;\nconsole.log(double(4));\n"
        self.assertEqual(analyze_js_ast_findings(js_clean), [])

        java_nested = (
            "public class Demo {\n"
            "  public static int pairs(int n) {\n"
            "    int s = 0;\n"
            "    for (int i = 0; i < n; i++) {\n"
            "      for (int j = 0; j < n; j++) s++;\n"
            "    }\n"
            "    return s;\n"
            "  }\n"
            "}\n"
        )
        comp = analyze_clike_complexity_ast("java", java_nested)
        self.assertIsNotNone(comp)
        self.assertEqual(comp["analysis_basis"], "tree-sitter-ast")
        self.assertEqual(comp["overall_time"], "O(n^2)")

        cpp_smell = "int f() { try { return 1; } catch (...) {} }\n"
        smells = detect_clike_smells_ast("cpp", cpp_smell)
        self.assertIsNotNone(smells)
        self.assertTrue(any(s["type"] == "empty_catch" for s in smells))

    def test_cross_file_taint_tracing(self):
        zb = _zip_bytes([
            (
                "routes.py",
                "from flask import request\nfrom db import find_user\n\ndef search(conn):\n    name = request.args.get('name')\n    return find_user(conn, name)\n",
            ),
            (
                "db.py",
                "def find_user(conn, user_name):\n    sql = \"SELECT * FROM users WHERE name='\" + user_name + \"'\"\n    return conn.cursor().execute(sql)\n",
            ),
        ])
        report = analyze_zip_archive("taint_demo.zip", zb)
        self.assertGreaterEqual(len(report["cross_file_taint"]), 1)
        fl = report["cross_file_taint"][0]
        self.assertEqual(fl["source_file"], "routes.py")
        self.assertEqual(fl["sink_file"], "db.py")
        self.assertEqual(fl["cwe"], "CWE-89")
        self.assertEqual(fl["confidence"], "high")
        self.assertTrue(bool(report["cross_file_taint_mermaid"]))

    def test_github_webhook_hmac_and_endpoints(self):
        body = b'{"zen":"keep it clean"}'
        secret = "top-secret-test-key"
        good_sig = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
        self.assertTrue(verify_github_signature(body, good_sig, secret))
        self.assertFalse(verify_github_signature(body, "sha256=deadbeef", secret))
        self.assertFalse(verify_github_signature(body, None, secret))

        class _DummyReq:
            async def body(self):
                return body

        prev = os.environ.pop("GITHUB_WEBHOOK_SECRET", None)
        try:
            with self.assertRaises(HTTPException) as ctx503:
                asyncio.run(main.github_pr_webhook(_DummyReq(), x_hub_signature_256=good_sig, x_github_event="ping"))
            self.assertEqual(ctx503.exception.status_code, 503)

            os.environ["GITHUB_WEBHOOK_SECRET"] = secret
            with self.assertRaises(HTTPException) as ctx401:
                asyncio.run(main.github_pr_webhook(_DummyReq(), x_hub_signature_256="sha256=bad", x_github_event="ping"))
            self.assertEqual(ctx401.exception.status_code, 401)

            pong = asyncio.run(main.github_pr_webhook(_DummyReq(), x_hub_signature_256=good_sig, x_github_event="ping"))
            self.assertEqual(pong["status"], "pong")
        finally:
            if prev is None:
                os.environ.pop("GITHUB_WEBHOOK_SECRET", None)
            else:
                os.environ["GITHUB_WEBHOOK_SECRET"] = prev

        md = format_pr_review_markdown({
            "name": "org/repo#1",
            "file_count": 1,
            "skipped_count": 0,
            "total_errors": 0,
            "total_warnings": 1,
            "total_smells": 0,
            "total_taint_flows": 0,
            "circular_imports": [],
            "cross_file_taint": [],
            "composite_grade": {"grade": "B", "score": 88.0},
            "files": [],
        })
        self.assertIn("Composite Grade", md)

    def test_classroom_heatmap_aggregation(self):
        fake_findings = [
            schemas.Finding(language="python", tool="ruff", category="syntax_error", severity="error", message="SyntaxError: bad"),
            schemas.Finding(language="python", tool="ruff", category="undefined_name", severity="error", message="undefined name x"),
        ]
        cats = classify_findings_to_categories(
            fake_findings,
            taint_flows=[{"cwe": "CWE-89", "sink": "SQL"}],
            smells=[{"type": "empty_except", "message": "silent except"}],
        )
        self.assertEqual(len(cats), 4)
        hm = aggregate_classroom_heatmap(
            {"id": "c1", "name": "Lab", "join_code": "XYZ12345", "role": "owner", "member_count": 2},
            [
                {"user_id": "u1", "language": "python", "error_count": 2, "warn_count": 0, "quality_score": 68.0, "grade": "C", "categories": cats},
                {"user_id": "u2", "language": "java", "error_count": 0, "warn_count": 1, "quality_score": 94.0, "grade": "A", "categories": [{"category": "style_warning", "message": "style note"}]},
            ],
        )
        self.assertEqual(hm["summary"]["total_submissions"], 2)
        self.assertEqual(hm["summary"]["active_students"], 2)
        self.assertEqual(hm["summary"]["avg_score"], 81.0)
        self.assertEqual(hm["grade_distribution"]["A"], 1)
        self.assertEqual(hm["grade_distribution"]["C"], 1)
        self.assertGreaterEqual(hm["max_cell"], 1)

        with self.assertRaises(HTTPException) as ctx401:
            main.list_classrooms(authorization=None)
        self.assertEqual(ctx401.exception.status_code, 401)


if __name__ == "__main__":
    unittest.main()
