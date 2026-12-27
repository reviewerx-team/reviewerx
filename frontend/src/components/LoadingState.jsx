import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import BrandLogo from "./BrandLogo";

const PRESETS = {
  review: {
    title: "Analyzing Source Code",
    badge: "EVIDENCE-FIRST PIPELINE",
    stages: [
      "Parsing syntax & AST structure...",
      "Running compiler & static linter...",
      "Grounding AI explanations in diagnostics...",
      "Preparing minimal verified fix...",
    ],
    skeletons: 2,
  },
  verify: {
    title: "Verifying Patch",
    badge: "DETERMINISTIC RE-CHECK",
    stages: [
      "Re-running compiler on patched code...",
      "Comparing before & after diagnostic counts...",
    ],
    skeletons: 0,
  },
  tests: {
    title: "Generating Unit Tests",
    badge: "EDGE-CASE SYNTHESIS",
    stages: [
      "Mapping boundary & edge-case inputs...",
      "Synthesizing framework unit tests...",
      "Running deterministic syntax verification...",
      "Checking self-repair fallback if needed...",
    ],
    skeletons: 2,
  },
  diagrams: {
    title: "Building Visual Schematic",
    badge: "AST → MERMAID ENGINE",
    stages: [
      "Extracting symbols, loops & call edges...",
      "Evaluating 10-diagram eligibility...",
      "Rendering crisp vector SVG diagram...",
    ],
    skeletons: 0,
  },
  quality: {
    title: "Running Deep Code Audit",
    badge: "BIG-O • OWASP • SMELLS",
    stages: [
      "Estimating Big-O time & space complexity...",
      "Tracing OWASP Source → Sink taint flows...",
      "Scanning Bandit, Radon & code smells...",
      "Computing composite A–F grade...",
    ],
    skeletons: 2,
  },
  repo: {
    title: "Scanning Project Repository",
    badge: "MULTI-FILE ANALYZER",
    stages: [
      "Inspecting source files safely in memory...",
      "Resolving cross-file import graph...",
      "Running 3-color DFS cycle detection...",
      "Calculating project composite grade...",
    ],
    skeletons: 2,
  },
  tracer: {
    title: "Tracing Execution in WASM",
    badge: "PYODIDE SANDBOX",
    stages: [
      "Loading browser Python WASM runtime...",
      "Instrumenting loop frames & variable snapshots...",
    ],
    skeletons: 0,
  },
  history: {
    title: "Loading Review History",
    badge: "PRIVATE WORKSPACE",
    stages: [
      "Syncing saved code reviews...",
      "Computing recurring mistake analytics...",
      "Building quality score trend...",
    ],
    skeletons: 2,
  },
  splash: {
    title: "ReviewerX",
    badge: "SHIP VERIFIED CODE",
    stages: [
      "Initializing Prism X Studio...",
      "Connecting to analysis engine...",
    ],
    skeletons: 0,
  },
};

export default function LoadingState({
  variant = "review",
  subtitle = "",
  compact = false,
  className = "",
}) {
  const preset = PRESETS[variant] || PRESETS.review;
  const [stageState, setStageState] = useState({ variant, idx: 0 });
  const stageIdx = stageState.variant === variant ? stageState.idx : 0;

  useEffect(() => {
    if (preset.stages.length <= 1) return;
    const id = setInterval(() => {
      setStageState((prev) => {
        const cur = prev.variant === variant ? prev.idx : 0;
        const next = Math.min(cur + 1, preset.stages.length - 1);
        return { variant, idx: next };
      });
    }, 1150);
    return () => clearInterval(id);
  }, [variant, preset.stages.length]);

  const activeStage = subtitle || preset.stages[stageIdx];

  if (compact) {
    return (
      <div
        className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-cyan-500/30 bg-[#09111f]/90 backdrop-blur-sm shadow-[0_8px_24px_-16px_rgba(34,211,238,0.5)] ${className}`}
      >
        <BrandLogo size={24} variant="tile" animated />
        <div className="flex-1 min-w-0">
          <div className="text-xs font-medium text-slate-100 truncate">{activeStage}</div>
          <div className="rx-progress-bar h-1 rounded-full mt-1.5" />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col items-center justify-center text-center px-5 py-7 space-y-5 rx-fade-up ${className}`}
      role="status"
      aria-live="polite"
    >
      {/* Orbital scanner ring around Prism X */}
      <div className="relative flex items-center justify-center w-24 h-24">
        <div className="absolute w-24 h-24 rounded-full bg-blue-600/20 blur-2xl pointer-events-none" />
        <div className="absolute w-16 h-16 rounded-full bg-emerald-500/20 blur-xl pointer-events-none" />
        <svg
          className="absolute inset-0 w-24 h-24 rx-orbit-cw pointer-events-none"
          viewBox="0 0 96 96"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="48"
            cy="48"
            r="42"
            stroke="rgba(34,211,238,0.22)"
            strokeWidth="1.3"
            strokeDasharray="5 6"
          />
          <path
            d="M48 6 A42 42 0 0 1 90 48"
            stroke="#22D3EE"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
        <svg
          className="absolute inset-1.5 w-[84px] h-[84px] rx-orbit-ccw pointer-events-none"
          viewBox="0 0 84 84"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M42 78 A36 36 0 0 1 6 42"
            stroke="#10B981"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
        <BrandLogo size={52} variant="tile" animated />
      </div>

      <div className="space-y-2 max-w-sm w-full">
        <span className="inline-block font-mono text-[10px] tracking-[0.18em] uppercase px-2.5 py-0.5 rounded-full border border-cyan-500/35 bg-cyan-500/10 text-cyan-300">
          {preset.badge}
        </span>
        <h3 className="font-display text-lg font-bold text-slate-100 tracking-tight">
          {preset.title}
        </h3>
        <div className="rx-progress-bar h-1.5 w-full rounded-full mt-1" />
      </div>

      {/* Live Multi-Step Vertical Timeline */}
      {preset.stages.length > 0 && (
        <div className="w-full max-w-sm rounded-xl border border-slate-800/90 bg-[#080d1a]/80 p-3 space-y-2 text-left">
          {preset.stages.map((label, idx) => {
            const done = idx < stageIdx;
            const active = idx === stageIdx;
            return (
              <div
                key={label}
                className={`flex items-center gap-2.5 text-[11px] transition-all duration-300 ${
                  done
                    ? "text-emerald-300/90"
                    : active
                      ? "text-slate-100 font-medium"
                      : "text-slate-500"
                }`}
              >
                {done ? (
                  <span className="w-4 h-4 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0 rx-pop-in">
                    <Check className="w-2.5 h-2.5 text-emerald-300" />
                  </span>
                ) : active ? (
                  <span className="w-4 h-4 rounded-full bg-cyan-500/20 border border-cyan-400/70 flex items-center justify-center shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 animate-ping" />
                  </span>
                ) : (
                  <span className="w-4 h-4 rounded-full border border-slate-800 bg-slate-900/70 shrink-0" />
                )}
                <span className="truncate">{subtitle && active ? subtitle : label}</span>
              </div>
            );
          })}
        </div>
      )}

      {preset.skeletons > 0 && (
        <div className="w-full max-w-md space-y-2 pt-0.5">
          {Array.from({ length: preset.skeletons }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-slate-800/75 bg-[#09111f]/65 p-3 space-y-2 text-left"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="rx-skeleton h-3 w-24 rounded-md" />
                <div className="rx-skeleton h-2.5 w-12 rounded-md" />
              </div>
              <div className="rx-skeleton h-2.5 w-4/5 rounded-md" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
