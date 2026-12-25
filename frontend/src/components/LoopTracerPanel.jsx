import { useEffect, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ChevronsLeft,
  ChevronsRight,
  Loader2,
  AlertTriangle,
  Repeat,
  Terminal,
} from "lucide-react";

const LOOP_DEMO = `nums = [4, 2, 7, 1, 5]
total = 0
max_val = nums[0]

for i, val in enumerate(nums):
    total += val
    if val > max_val:
        max_val = val
    print(f"pass {i}: val={val}, total={total}, max={max_val}")

print("Done:", total, max_val)
`;

const TRACE_TIMEOUT_MS = 3000;
const PYODIDE_LOAD_TIMEOUT_MS = 30000;

export default function LoopTracerPanel({ language, code, onLoadLoopDemo }) {
  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const decorationsRef = useRef(null);
  const workerRef = useRef(null);
  const timeoutRef = useRef(null);
  const loadTimeoutRef = useRef(null);

  const [traceData, setTraceData] = useState(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(400);
  const [running, setRunning] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState("");

  const isPython = language === "python";
  const steps = traceData?.steps || [];
  const currentStep = steps[stepIdx] || null;

  function clearTimers() {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (loadTimeoutRef.current) {
      clearTimeout(loadTimeoutRef.current);
      loadTimeoutRef.current = null;
    }
  }

  function stopWorker() {
    clearTimers();
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
  }

  useEffect(() => {
    return () => stopWorker();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Playback loop
  useEffect(() => {
    if (!playing || steps.length === 0) return;
    if (stepIdx >= steps.length - 1) {
      const id = setTimeout(() => setPlaying(false), 0);
      return () => clearTimeout(id);
    }
    const id = setTimeout(() => {
      setStepIdx((prev) => Math.min(steps.length - 1, prev + 1));
    }, speedMs);
    return () => clearTimeout(id);
  }, [playing, stepIdx, steps.length, speedMs]);

  // Sync active line highlight inside Monaco Editor
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    if (!editor || !monaco) return;

    const line = currentStep?.line;
    if (!line || line < 1) {
      if (decorationsRef.current) decorationsRef.current.clear();
      return;
    }

    const model = editor.getModel();
    const safeLine = model ? Math.min(line, model.getLineCount()) : line;
    const newDecorations = [
      {
        range: new monaco.Range(safeLine, 1, safeLine, 1),
        options: {
          isWholeLine: true,
          className: "reviewerx-trace-line",
          glyphMarginClassName: "reviewerx-trace-glyph",
        },
      },
    ];
    if (!decorationsRef.current) {
      decorationsRef.current = editor.createDecorationsCollection(newDecorations);
    } else {
      decorationsRef.current.set(newDecorations);
    }
    editor.revealLineInCenter(safeLine);
  }, [currentStep]);

  function runTrace() {
    if (!isPython || !code.trim()) return;
    setPlaying(false);
    setRunning(true);
    setError("");
    setTraceData(null);
    setStepIdx(0);
    setStatusMsg("Starting browser Python WASM worker...");

    if (!workerRef.current) {
      workerRef.current = new Worker("/pyodideTracer.worker.js");
    }
    const worker = workerRef.current;

    const startExecTimeout = () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => {
        stopWorker();
        setRunning(false);
        setStatusMsg("");
        setError("Trace stopped after 3s timeout (possible infinite loop). Worker terminated safely.");
      }, TRACE_TIMEOUT_MS);
    };

    // Separate longer timeout for initial Pyodide CDN download (only on first run)
    loadTimeoutRef.current = setTimeout(() => {
      stopWorker();
      setRunning(false);
      setStatusMsg("");
      setError("Timed out downloading Python WASM runtime from CDN. Check your connection and retry.");
    }, PYODIDE_LOAD_TIMEOUT_MS);

    worker.onmessage = (e) => {
      const msg = e.data || {};
      if (msg.type === "status") {
        setStatusMsg(msg.message || "Tracing...");
        if (String(msg.message).startsWith("Tracing execution")) {
          if (loadTimeoutRef.current) {
            clearTimeout(loadTimeoutRef.current);
            loadTimeoutRef.current = null;
          }
          startExecTimeout();
        }
      } else if (msg.type === "result") {
        clearTimers();
        setTraceData(msg.data);
        setStepIdx(0);
        setRunning(false);
        setStatusMsg("");
      } else if (msg.type === "error") {
        clearTimers();
        setError(msg.message || "Loop tracer failed.");
        setRunning(false);
        setStatusMsg("");
      }
    };

    worker.onerror = (e) => {
      stopWorker();
      setError(e.message || "Web Worker crashed while tracing.");
      setRunning(false);
      setStatusMsg("");
    };

    worker.postMessage({ code, maxSteps: 500 });
  }

  return (
    <div className="space-y-4">
      {!isPython && (
        <div className="p-4 rounded-xl border border-amber-500/40 bg-amber-950/30 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-100">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              The browser Pyodide WASM Loop Tracer executes <strong>Python</strong> code safely
              client-side (zero server execution). Load the Python demo to try it.
            </span>
          </div>
          <button
            onClick={() => onLoadLoopDemo(LOOP_DEMO)}
            className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-100 font-medium transition cursor-pointer"
          >
            Load Python Loop Demo
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-slate-800 bg-slate-900/90">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <Repeat className="w-4 h-4 text-blue-400" />
          <span className="font-semibold text-slate-100">Interactive Loop &amp; State Tracer</span>
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            Browser WASM · 500-step / 3s cap
          </span>
        </div>

        <div className="flex items-center gap-2">
          {isPython && (
            <button
              onClick={() => onLoadLoopDemo(LOOP_DEMO)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition cursor-pointer"
            >
              Load Loop Demo
            </button>
          )}
          <button
            onClick={runTrace}
            disabled={!isPython || running || !code.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium transition cursor-pointer"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {running ? "Tracing..." : "Run Trace"}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-2.5 rounded-lg border border-blue-500/30 bg-blue-950/30 text-xs text-blue-200 flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>{statusMsg}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg border border-red-500/40 bg-red-950/40 text-xs text-red-200">
          {error}
        </div>
      )}

      {traceData?.error && (
        <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-950/30 text-xs text-amber-100">
          Runtime stopped with error: <span className="font-mono">{traceData.error}</span>
        </div>
      )}

      {traceData?.truncated && (
        <div className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-950/30 text-xs text-amber-200">
          Trace capped at 500 execution steps to keep your browser responsive.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Line-Synced Monaco View */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/90 overflow-hidden h-[420px] flex flex-col">
          <div className="px-3 py-2 border-b border-slate-800 bg-slate-900 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-200">Source Code (Line-Synced)</span>
            {currentStep && (
              <span className="font-mono text-amber-300">
                Line {currentStep.line} · {currentStep.event} · {currentStep.func}
              </span>
            )}
          </div>
          <div className="flex-1 min-h-0">
            <Editor
              height="100%"
              language={language}
              value={code}
              theme="vs-dark"
              onMount={(editor, monaco) => {
                editorRef.current = editor;
                monacoRef.current = monaco;
              }}
              options={{
                readOnly: true,
                minimap: { enabled: false },
                fontSize: 13,
                lineNumbers: "on",
                scrollBeyondLastLine: false,
                automaticLayout: true,
              }}
            />
          </div>
        </div>

        {/* Variable State & Playback Panel */}
        <div className="rounded-xl border border-slate-800 bg-slate-900/90 h-[420px] flex flex-col overflow-hidden">
          <div className="px-3 py-2 border-b border-slate-800 bg-slate-900 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-200">Variable State</span>
            <span className="font-mono text-slate-400">
              {steps.length > 0 ? `Step ${stepIdx + 1} / ${steps.length}` : "No trace yet"}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {!currentStep ? (
              <div className="h-full flex items-center justify-center text-center text-xs text-slate-500 px-6">
                Click <strong className="text-slate-300 mx-1">Run Trace</strong> to step through
                loop iterations and watch variable mutations live inside your browser.
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-slate-400 border-b border-slate-800">
                        <th className="py-1.5 pr-3 font-medium">Variable</th>
                        <th className="py-1.5 font-medium">Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.keys(currentStep.vars).length === 0 ? (
                        <tr>
                          <td colSpan={2} className="py-3 text-slate-500 italic">
                            No local variables assigned at this step yet.
                          </td>
                        </tr>
                      ) : (
                        Object.entries(currentStep.vars).map(([k, v]) => {
                          const isChanged = currentStep.changed?.includes(k);
                          return (
                            <tr
                              key={k}
                              className={`border-b border-slate-800/60 ${
                                isChanged ? "bg-emerald-500/10" : ""
                              }`}
                            >
                              <td className="py-1.5 pr-3 font-mono text-blue-300 whitespace-nowrap">
                                {k}
                                {isChanged && (
                                  <span className="ml-1.5 text-[10px] px-1 rounded bg-emerald-500/20 text-emerald-300">
                                    updated
                                  </span>
                                )}
                              </td>
                              <td className="py-1.5 font-mono text-slate-200 break-all">{v}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="rounded-lg border border-slate-800 bg-slate-950 p-2.5 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                    <Terminal className="w-3 h-3" />
                    <span>Captured Output (stdout)</span>
                  </div>
                  <pre className="text-[11px] font-mono text-emerald-200 whitespace-pre-wrap max-h-28 overflow-y-auto">
                    {currentStep.stdout || "(no output yet)"}
                  </pre>
                </div>
              </>
            )}
          </div>

          {steps.length > 0 && (
            <div className="p-3 border-t border-slate-800 bg-slate-900 space-y-2">
              <input
                type="range"
                min={0}
                max={steps.length - 1}
                value={stepIdx}
                onChange={(e) => {
                  setPlaying(false);
                  setStepIdx(Number(e.target.value));
                }}
                className="w-full accent-blue-500 cursor-pointer"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => { setPlaying(false); setStepIdx(0); }}
                    title="First step"
                    className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  >
                    <ChevronsLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => { setPlaying(false); setStepIdx((i) => Math.max(0, i - 1)); }}
                    title="Previous step"
                    className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => {
                      if (stepIdx >= steps.length - 1) setStepIdx(0);
                      setPlaying((p) => !p);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
                  >
                    {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {playing ? "Pause" : "Play"}
                  </button>
                  <button
                    onClick={() => { setPlaying(false); setStepIdx((i) => Math.min(steps.length - 1, i + 1)); }}
                    title="Next step"
                    className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => { setPlaying(false); setStepIdx(steps.length - 1); }}
                    title="Last step"
                    className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  >
                    <ChevronsRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <select
                  value={speedMs}
                  onChange={(e) => setSpeedMs(Number(e.target.value))}
                  className="bg-slate-800 border border-slate-700 rounded-md px-2 py-1 text-[11px] text-slate-200"
                >
                  <option value={800}>Slow (0.8s)</option>
                  <option value={400}>Normal (0.4s)</option>
                  <option value={150}>Fast (0.15s)</option>
                </select>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
