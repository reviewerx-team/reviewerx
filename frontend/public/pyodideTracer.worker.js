/* eslint-disable no-undef */
// Classic Web Worker — loads Pyodide lazily from CDN only when tracing is triggered.
// All untrusted Python execution happens strictly in the user's browser WASM sandbox.
const PYODIDE_BASE = "https://cdn.jsdelivr.net/pyodide/v0.27.5/full/";
const MAX_STEPS = 500;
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

const TRACE_HARNESS = `
import sys, io, json, contextlib, traceback, types

def _run_reviewerx_trace(source_code, max_steps=500, max_stdout=4000):
    steps = []
    truncated = False
    prev_vars = {}
    out_buf = io.StringIO()
    error_msg = None

    def _safe_repr(val):
        try:
            r = repr(val)
        except Exception:
            r = "<unrepresentable>"
        return r if len(r) <= 120 else r[:117] + "..."

    def _snapshot(frame_locals):
        snap = {}
        changed = []
        for k, v in frame_locals.items():
            if k.startswith("__") and k.endswith("__"):
                continue
            if isinstance(v, (types.ModuleType, types.FunctionType, types.BuiltinFunctionType, type)):
                continue
            if len(snap) >= 20:
                break
            rv = _safe_repr(v)
            snap[k] = rv
            if prev_vars.get(k) != rv:
                changed.append(k)
        return snap, changed

    def _tracer(frame, event, arg):
        nonlocal truncated, prev_vars
        if frame.f_code.co_filename != "<tracer_user_code>":
            return _tracer
        if event not in ("line", "return"):
            return _tracer
        if len(steps) >= max_steps:
            truncated = True
            raise RuntimeError("__REVIEWERX_STEP_LIMIT__")
        snap, changed = _snapshot(frame.f_locals)
        steps.append({
            "step": len(steps) + 1,
            "line": frame.f_lineno,
            "event": event,
            "func": frame.f_code.co_name,
            "vars": snap,
            "changed": changed,
            "stdout": out_buf.getvalue()[:max_stdout],
        })
        prev_vars = snap
        return _tracer

    ns = {"__name__": "__main__"}
    try:
        compiled = compile(source_code, "<tracer_user_code>", "exec")
        with contextlib.redirect_stdout(out_buf):
            sys.settrace(_tracer)
            try:
                exec(compiled, ns, ns)
            finally:
                sys.settrace(None)
    except RuntimeError as exc:
        if str(exc) != "__REVIEWERX_STEP_LIMIT__":
            error_msg = f"{type(exc).__name__}: {exc}"
    except Exception as exc:
        tb = traceback.extract_tb(exc.__traceback__)
        user_frames = [f for f in tb if f.filename == "<tracer_user_code>"]
        loc = f" (line {user_frames[-1].lineno})" if user_frames else ""
        error_msg = f"{type(exc).__name__}{loc}: {exc}"

    return json.dumps({
        "steps": steps,
        "truncated": truncated,
        "stdout": out_buf.getvalue()[:max_stdout],
        "error": error_msg,
    })
`;

self.onmessage = async (event) => {
  const { code, maxSteps = MAX_STEPS } = event.data || {};
  try {
    const pyodide = await ensurePyodide();
    self.postMessage({ type: "status", message: "Tracing execution..." });
    pyodide.globals.set("_rx_user_code", String(code || ""));
    pyodide.globals.set("_rx_max_steps", Math.min(MAX_STEPS, Math.max(10, Number(maxSteps) || MAX_STEPS)));
    pyodide.globals.set("_rx_max_stdout", MAX_STDOUT);
    const raw = await pyodide.runPythonAsync(
      TRACE_HARNESS + "\n_run_reviewerx_trace(_rx_user_code, _rx_max_steps, _rx_max_stdout)"
    );
    self.postMessage({ type: "result", data: JSON.parse(raw) });
  } catch (err) {
    self.postMessage({ type: "error", message: String(err?.message || err) });
  }
};
