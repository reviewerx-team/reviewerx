/* eslint-disable no-undef */
// Classic Web Worker — runs generated Python unit tests safely in browser Pyodide WASM.
const PYODIDE_BASE = "https://cdn.jsdelivr.net/pyodide/v0.27.5/full/";
const MAX_STDOUT = 4000;

let pyodidePromise = null;

async function ensurePyodide() {
  if (!pyodidePromise) {
    self.postMessage({ type: "status", message: "Loading Python WASM runtime (first run only)..." });
    importScripts(PYODIDE_BASE + "pyodide.js");
    pyodidePromise = loadPyodide({ indexURL: PYODIDE_BASE });
  }
  return pyodidePromise;
}

const TEST_HARNESS = `
import contextlib, io, inspect, json, math, re, sys, time, types, unittest

class _RaisesCtx:
    def __init__(self, expected):
        self.expected = expected
    def __enter__(self):
        return self
    def __exit__(self, exc_type, exc, tb):
        if exc_type is None:
            raise AssertionError(f"Expected {self.expected} to be raised, but nothing was raised.")
        return issubclass(exc_type, self.expected)

class _Approx:
    def __init__(self, val, rel=1e-6, abs_=1e-12):
        self.val = val
        self.rel = rel
        self.abs_ = abs_
    def __eq__(self, other):
        return math.isclose(float(other), float(self.val), rel_tol=self.rel, abs_tol=self.abs_)

class _Mark:
    @staticmethod
    def parametrize(argnames, argvalues):
        def _dec(fn):
            fn._rx_parametrize = (argnames, list(argvalues))
            return fn
        return _dec

def _install_pytest_shim():
    mod = types.ModuleType("pytest")
    mod.raises = lambda exc: _RaisesCtx(exc)
    mod.approx = lambda val, rel=1e-6, abs=1e-12: _Approx(val, rel=rel, abs_=abs)
    mod.mark = _Mark()
    sys.modules["pytest"] = mod

def _run_callable_case(display_name, fn, results, out_buf):
    param = getattr(fn, "_rx_parametrize", None)
    if param:
        _argnames, argvalues = param
        for idx, vals in enumerate(argvalues):
            case_name = f"{display_name}[{idx}]"
            try:
                with contextlib.redirect_stdout(out_buf):
                    if isinstance(vals, (tuple, list)):
                        fn(*vals)
                    else:
                        fn(vals)
                results.append({"name": case_name, "status": "passed", "error": None})
            except Exception as exc:
                results.append({"name": case_name, "status": "failed", "error": f"{type(exc).__name__}: {exc}"})
    else:
        sig = inspect.signature(fn)
        if len(sig.parameters) > 0:
            return
        try:
            with contextlib.redirect_stdout(out_buf):
                fn()
            results.append({"name": display_name, "status": "passed", "error": None})
        except Exception as exc:
            results.append({"name": display_name, "status": "failed", "error": f"{type(exc).__name__}: {exc}"})

def _run_reviewerx_tests(source_code, test_code, max_stdout=4000):
    t0 = time.perf_counter()
    out_buf = io.StringIO()
    results = []
    _install_pytest_shim()

    # Drop imports pointing to placeholder module names (solution/snippet/main) so tests use the live editor code
    cleaned_test_lines = []
    for ln in test_code.splitlines():
        if re.match(r"^\\s*(?:from\\s+(?:solution|snippet|module|source|code|app|your_module|target|main)\\s+import|import\\s+(?:solution|snippet|module|source|code|app|your_module|target|main)\\b)", ln):
            continue
        cleaned_test_lines.append(ln)
    cleaned_test = "\\n".join(cleaned_test_lines)

    ns = {"__name__": "__reviewerx_tests__"}
    try:
        with contextlib.redirect_stdout(out_buf):
            exec(compile(source_code, "<source_under_test>", "exec"), ns, ns)
            exec(compile(cleaned_test, "<generated_tests>", "exec"), ns, ns)
    except Exception as exc:
        return json.dumps({
            "passed": 0,
            "failed": 1,
            "duration_ms": round((time.perf_counter() - t0) * 1000, 1),
            "output": out_buf.getvalue()[:max_stdout],
            "tests": [{"name": "load_error", "status": "failed", "error": f"{type(exc).__name__}: {exc}"}],
        })

    for name, obj in list(ns.items()):
        if name.startswith("test_") and callable(obj) and not inspect.isclass(obj):
            _run_callable_case(name, obj, results, out_buf)
        elif name.startswith("Test") and inspect.isclass(obj):
            if issubclass(obj, unittest.TestCase):
                for mname in unittest.defaultTestLoader.getTestCaseNames(obj):
                    tc = obj(mname)
                    try:
                        with contextlib.redirect_stdout(out_buf):
                            tc.setUp()
                            try:
                                getattr(tc, mname)()
                            finally:
                                tc.tearDown()
                        results.append({"name": f"{name}.{mname}", "status": "passed", "error": None})
                    except Exception as exc:
                        results.append({"name": f"{name}.{mname}", "status": "failed", "error": f"{type(exc).__name__}: {exc}"})
            else:
                try:
                    inst = obj()
                except Exception as exc:
                    results.append({"name": f"{name}.__init__", "status": "failed", "error": f"{type(exc).__name__}: {exc}"})
                    continue
                for mname in dir(inst):
                    if not mname.startswith("test_"):
                        continue
                    method = getattr(inst, mname, None)
                    if callable(method):
                        _run_callable_case(f"{name}.{mname}", method, results, out_buf)

    passed = sum(1 for r in results if r["status"] == "passed")
    failed = sum(1 for r in results if r["status"] == "failed")
    return json.dumps({
        "passed": passed,
        "failed": failed,
        "duration_ms": round((time.perf_counter() - t0) * 1000, 1),
        "output": out_buf.getvalue()[:max_stdout],
        "tests": results,
    })
`;

self.onmessage = async (event) => {
  const { sourceCode, testCode } = event.data || {};
  try {
    const pyodide = await ensurePyodide();
    const combinedSrc = `${sourceCode || ""}\n${testCode || ""}`;
    if (/\bsqlite3\b/.test(combinedSrc)) {
      try {
        await pyodide.loadPackage("sqlite3");
      } catch {
        // Continue so Python surfaces a clear import error if package load fails
      }
    }
    self.postMessage({ type: "status", message: "Running tests in browser WASM..." });
    pyodide.globals.set("_rx_src", String(sourceCode || ""));
    pyodide.globals.set("_rx_test", String(testCode || ""));
    pyodide.globals.set("_rx_max_out", MAX_STDOUT);
    const raw = await pyodide.runPythonAsync(
      TEST_HARNESS + "\n_run_reviewerx_tests(_rx_src, _rx_test, _rx_max_out)"
    );
    self.postMessage({ type: "result", data: JSON.parse(raw) });
  } catch (err) {
    self.postMessage({ type: "error", message: String(err?.message || err) });
  }
};
