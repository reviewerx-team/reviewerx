import { useEffect, useState } from "react";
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
    skeletons: 3,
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
      setStageState((prev) => ({
        variant,
        idx: prev.variant === variant ? (prev.idx + 1) % preset.stages.length : 1,
      }));
    }, 1500);
    return () => clearInterval(id);
  }, [variant, preset.stages.length]);

  const activeStage = subtitle || preset.stages[stageIdx];

  if (compact) {
    return (
      <div
        className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-cyan-500/25 bg-[#09111f]/90 ${className}`}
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
      className={`flex flex-col items-center justify-center text-center px-6 py-8 space-y-5 rx-fade-up ${className}`}
      role="status"
      aria-live="polite"
    >
      <div className="relative flex items-center justify-center">
        <div className="absolute w-24 h-24 rounded-full bg-blue-600/20 blur-2xl pointer-events-none" />
        <div className="absolute w-16 h-16 rounded-full bg-emerald-500/15 blur-xl pointer-events-none" />
        <BrandLogo size={56} variant="tile" animated />
      </div>

      <div className="space-y-2 max-w-sm w-full">
        <span className="inline-block font-mono text-[10px] tracking-widest uppercase px-2.5 py-0.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
          {preset.badge}
        </span>
        <h3 className="font-display text-lg font-bold text-slate-100 tracking-tight">
          {preset.title}
        </h3>
        <p key={activeStage} className="text-xs text-slate-400 rx-fade-up min-h-[18px]">
          {activeStage}
        </p>
        <div className="rx-progress-bar h-1.5 w-full rounded-full mt-2" />
      </div>

      {preset.skeletons > 0 && (
        <div className="w-full max-w-md space-y-2.5 pt-1">
          {Array.from({ length: preset.skeletons }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-slate-800/80 bg-[#09111f]/70 p-3 space-y-2 text-left"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="rx-skeleton h-3.5 w-24 rounded-md" />
                <div className="rx-skeleton h-3 w-12 rounded-md" />
              </div>
              <div className="rx-skeleton h-3 w-4/5 rounded-md" />
              <div className="rx-skeleton h-2.5 w-3/5 rounded-md" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
