import { CheckCircle2, Search, Sparkles, Wrench, ShieldCheck } from "lucide-react";

const STAGES = [
  { id: "detect", num: "01", label: "Detect", icon: Search },
  { id: "explain", num: "02", label: "Explain", icon: Sparkles },
  { id: "fix", num: "03", label: "Fix", icon: Wrench },
  { id: "verify", num: "04", label: "Verify", icon: ShieldCheck },
];

export default function PipelineStepper({
  loading,
  verifying,
  useAi,
  result,
  verifyResult,
}) {
  const hasResult = Boolean(result) && !loading;
  const isClean = hasResult && result.total_findings === 0;
  const isVerified = Boolean(verifyResult?.verified) && !verifying;

  function getStatus(stageId) {
    if (stageId === "detect") {
      if (loading) return { state: "active", note: "Scanning..." };
      if (hasResult) {
        return {
          state: "done",
          note: isClean ? "Clean" : `${result.total_findings} found`,
        };
      }
      return { state: "ready", note: "Ready" };
    }

    if (stageId === "explain") {
      if (loading && useAi) return { state: "active", note: "Grounding..." };
      if (hasResult && result.ai_enabled) return { state: "done", note: "Grounded" };
      if (hasResult && !result.ai_enabled) return { state: "muted", note: "Static only" };
      return { state: "pending", note: useAi ? "AI ready" : "Off" };
    }

    if (stageId === "fix") {
      if (verifying) return { state: "done", note: "Applied" };
      if (isVerified) return { state: "done", note: "Applied" };
      if (hasResult && result.fixed_code) return { state: "active", note: "Preview ready" };
      if (isClean) return { state: "done", note: "Not needed" };
      return { state: "pending", note: "Waiting" };
    }

    if (stageId === "verify") {
      if (verifying) return { state: "active", note: "Re-checking..." };
      if (isVerified) return { state: "verified", note: "Verified" };
      if (verifyResult && !verifyResult.verified) return { state: "warn", note: "Needs review" };
      if (isClean) return { state: "verified", note: "0 issues" };
      return { state: "pending", note: "Pending" };
    }

    return { state: "pending", note: "" };
  }

  return (
    <div
      className="rx-panel rounded-2xl px-3 py-2.5 sm:px-4 mb-4 flex items-center justify-between gap-2 overflow-x-auto"
      aria-label="ReviewerX verification pipeline"
    >
      {STAGES.map((stage, idx) => {
        const { state, note } = getStatus(stage.id);
        const Icon = state === "done" || state === "verified" ? CheckCircle2 : stage.icon;

        const pillStyles =
          state === "verified"
            ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-200 shadow-[0_0_16px_-8px_rgba(16,185,129,0.8)]"
            : state === "done"
              ? "border-cyan-500/35 bg-cyan-500/10 text-cyan-100"
              : state === "active"
                ? "border-blue-400/60 bg-blue-600/20 text-white shadow-[0_0_18px_-8px_rgba(34,211,238,0.85)]"
                : state === "warn"
                  ? "border-amber-500/45 bg-amber-500/15 text-amber-200"
                  : state === "ready"
                    ? "border-slate-700/90 bg-[#09111f] text-slate-200"
                    : "border-slate-800/80 bg-[#09111f]/55 text-slate-500";

        const lineActive =
          state === "active" ||
          (idx === 0 && hasResult) ||
          (idx === 1 && hasResult && result.ai_enabled) ||
          (idx === 2 && (verifying || isVerified));

        const lineVerified =
          (idx === 0 && hasResult) ||
          (idx === 1 && hasResult && (result.fixed_code || isClean)) ||
          (idx === 2 && isVerified);

        return (
          <div key={stage.id} className="flex items-center flex-1 min-w-[116px] sm:min-w-0">
            <div
              className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border transition-all duration-300 shrink-0 ${pillStyles}`}
            >
              <Icon
                className={`w-3.5 h-3.5 shrink-0 ${
                  state === "active"
                    ? "text-cyan-300 animate-pulse"
                    : state === "verified"
                      ? "text-emerald-400"
                      : state === "done"
                        ? "text-cyan-400"
                        : state === "warn"
                          ? "text-amber-400"
                          : "text-slate-500"
                }`}
              />
              <div className="leading-none">
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[9px] opacity-65">{stage.num}</span>
                  <span className="font-display text-xs font-semibold">{stage.label}</span>
                </div>
                <div className="font-mono text-[9px] opacity-75 mt-0.5">{note}</div>
              </div>
            </div>

            {idx < STAGES.length - 1 && (
              <div className="flex-1 mx-2 hidden sm:block min-w-[16px]">
                {lineVerified ? (
                  <div className="rx-flow-line-emerald rounded-full" />
                ) : lineActive ? (
                  <div className="rx-flow-line rounded-full" />
                ) : (
                  <div className="h-[1.5px] bg-slate-800/90 rounded-full" />
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
