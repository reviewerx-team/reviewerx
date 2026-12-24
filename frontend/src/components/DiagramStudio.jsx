import { GitBranch, Repeat, Layers } from "lucide-react";

const DETERMINISTIC_VIEWS = [
  "Program Flowchart",
  "Control Flow Graph (CFG)",
  "Loop Mapping Diagram",
  "Function Calling Map",
  "UML Class Diagram",
];

const HYBRID_VIEWS = [
  "Sequence Diagram",
  "Data Flow Diagram (DFD)",
  "Activity Diagram",
  "Entity Relationship (ER) Diagram",
  "Architecture Diagram",
];

export default function DiagramStudio({ language, code }) {
  const lineCount = code ? code.split("\n").length : 0;

  return (
    <div className="space-y-5">
      <div className="p-5 rounded-xl border border-blue-500/30 bg-blue-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-blue-300 font-semibold text-sm">
            <GitBranch className="w-4 h-4" />
            <span>Phase 2B — Smart 10-Diagram Selector &amp; Loop Tracer</span>
          </div>
          <p className="text-xs text-slate-300 max-w-2xl">
            AST-grounded Mermaid diagram generation with eligibility detection, zoom/pan, SVG/PNG
            export, and a client-side Pyodide WebAssembly Loop Tracer synced to Monaco Editor.
          </p>
        </div>
        <div className="text-xs font-mono px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 shrink-0">
          Active: {language.toUpperCase()} · {lineCount} lines
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-xl border border-slate-800 bg-slate-900/90 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Layers className="w-4 h-4 text-emerald-400" />
            <span>5 Deterministic AST Views</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {DETERMINISTIC_VIEWS.map((name) => (
              <div
                key={name}
                className="px-3 py-2 rounded-lg border border-slate-800 bg-slate-950/70 text-xs text-slate-300"
              >
                {name}
              </div>
            ))}
          </div>
        </div>

        <div className="p-5 rounded-xl border border-slate-800 bg-slate-900/90 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <GitBranch className="w-4 h-4 text-indigo-400" />
            <span>5 Hybrid Grounded Views</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {HYBRID_VIEWS.map((name) => (
              <div
                key={name}
                className="px-3 py-2 rounded-lg border border-slate-800 bg-slate-950/70 text-xs text-slate-300"
              >
                {name}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="p-5 rounded-xl border border-slate-800 bg-slate-900/70 flex items-start gap-3">
        <Repeat className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs text-slate-400">
          <div className="text-sm font-semibold text-slate-200">
            Interactive Loop &amp; Variable State Tracer (Coming Next in Phase 2B)
          </div>
          <p>
            Python loop tracing will run inside a disposable browser Web Worker (Pyodide WASM)
            capped at 500 steps and 3 seconds — zero untrusted code runs on Render.
          </p>
        </div>
      </div>
    </div>
  );
}
