import { useState } from "react";
import { DiffEditor } from "@monaco-editor/react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  Wrench,
  Loader2,
  ShieldCheck,
  RotateCcw,
  Columns2,
  AlignLeft,
  Download,
} from "lucide-react";
import BrandLogo from "./BrandLogo";
import LoadingState from "./LoadingState";

const EXT_MAP = { python: "py", javascript: "js", java: "java", cpp: "cpp" };

export default function ResultsPanel({
  result,
  verifyResult,
  repoContext,
  originalCode,
  error,
  loading,
  verifying,
  canUndo,
  onRestoreOriginal,
  onOpenQuality,
  onSelectLine,
  onApplyAndVerify,
}) {
  const [sideBySide, setSideBySide] = useState(true);
  const hasErrors = result && result.error_count > 0;
  const hasWarnings = result && !hasErrors && result.warning_count > 0;
  const isClean = result && result.total_findings === 0;

  function handleDownloadFix() {
    if (!result?.fixed_code) return;
    const ext = EXT_MAP[result.language] || "txt";
    const blob = new Blob([result.fixed_code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reviewerx-fixed.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleMouseMove(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - rect.top}px`);
  }

  return (
    <div
      onMouseMove={handleMouseMove}
      className="rx-panel rx-spotlight flex flex-col rounded-2xl overflow-hidden min-h-[320px] lg:h-[560px]"
    >
      <div className="relative z-[1] flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-3 border-b border-slate-800/80 bg-[#0b1120]/90">
        <span className="font-display text-sm font-semibold text-slate-100">Review Results</span>
        <div className="flex items-center gap-2">
          {result?.ai_enabled && (
            <span
              title={result.ai_model ? `Model: ${result.ai_model}` : "AI Explained"}
              className="rx-pop-in inline-flex items-center gap-1 font-mono uppercase text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/35"
            >
              <Sparkles className="w-3 h-3" />{" "}
              {result.ai_model?.startsWith("ollama/") ? "Local Ollama" : "AI Explained"}
            </span>
          )}
          {result?.ai_notice && !loading && (
          <div className="rx-fade-up p-3 rounded-xl border border-amber-500/35 bg-amber-950/25 text-amber-200 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>{result.ai_notice}</span>
          </div>
        )}

        {repoContext && !loading && (
          <div className="rx-fade-up p-3.5 rounded-xl border border-cyan-500/35 bg-cyan-950/25 text-cyan-100 text-xs flex flex-wrap items-center justify-between gap-2.5">
            <div className="space-y-0.5">
              <div className="font-display font-semibold text-cyan-200">
                Loaded from Repo Analyzer · Grade {repoContext.grade} ({repoContext.score}/100)
              </div>
              <div className="text-slate-300 font-mono text-[11px]">
                {repoContext.taintCount} OWASP taint flow(s) · {repoContext.smellCount} code smell(s)
              </div>
            </div>
            {onOpenQuality && (
              <button
                type="button"
                onClick={onOpenQuality}
                className="px-3 py-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-100 text-[11px] font-medium transition cursor-pointer"
              >
                Inspect in Code Quality →
              </button>
            )}
          </div>
        )}

        {result && !loading && (
            <span className="rx-pop-in font-mono uppercase text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
              AST Verified
            </span>
          )}
        </div>
      </div>

      <div className="relative z-[1] flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
        {error && (
          <div className="p-3.5 rounded-xl border border-rose-500/40 bg-rose-950/35 text-rose-200 text-xs rx-fade-up">
            {error}
          </div>
        )}

        {verifying && <LoadingState variant="verify" compact />}

        {verifyResult && !verifying && (
          <div
            className={`rx-fade-up p-3.5 rounded-xl border text-sm space-y-1 ${
              verifyResult.verified
                ? "rx-celebrate border-emerald-500/45 bg-emerald-950/30 text-emerald-100"
                : "border-amber-500/45 bg-amber-950/30 text-amber-100"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-display font-semibold">
                {verifyResult.verified ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                )}
                <span>Fix Verification</span>
              </div>
              {canUndo && onRestoreOriginal && (
                <button
                  onClick={onRestoreOriginal}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-600/80 bg-[#09111f] hover:bg-slate-800 text-slate-200 text-[11px] font-medium transition cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Restore Original
                </button>
              )}
            </div>
            <p className="text-xs text-slate-200">{verifyResult.summary}</p>
          </div>
        )}

        {!result && !error && !loading && (
          <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center gap-4 px-6">
            <div className="relative flex items-center justify-center">
              <div className="absolute w-24 h-24 rounded-full bg-blue-600/15 blur-2xl pointer-events-none" />
              <div className="absolute w-14 h-14 rounded-full bg-cyan-500/15 blur-xl pointer-events-none" />
              <BrandLogo size={54} variant="tile" animated className="rx-pop-in relative z-[1]" />
            </div>
            <div className="space-y-1.5 max-w-xs">
              <div className="font-display text-sm font-semibold text-slate-100">
                Ready for Evidence-First Review
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Select a language, paste or drop a file, and click{" "}
                <strong className="text-cyan-300">Review Code</strong> (or press{" "}
                <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800/90 border border-slate-700 text-slate-300">
                  Ctrl+Enter
                </kbd>
                ) to run real compiler &amp; AST diagnostics.
              </p>
            </div>
          </div>
        )}

        {loading && <LoadingState variant="review" className="min-h-[340px]" />}

        {result?.ai_notice && !loading && (
          <div className="rx-fade-up p-3 rounded-xl border border-amber-500/35 bg-amber-950/25 text-amber-200 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>{result.ai_notice}</span>
          </div>
        )}

        {repoContext && !loading && (
          <div className="rx-fade-up p-3.5 rounded-xl border border-cyan-500/35 bg-cyan-950/25 text-cyan-100 text-xs flex flex-wrap items-center justify-between gap-2.5">
            <div className="space-y-0.5">
              <div className="font-display font-semibold text-cyan-200">
                Loaded from Repo Analyzer · Grade {repoContext.grade} ({repoContext.score}/100)
              </div>
              <div className="text-slate-300 font-mono text-[11px]">
                {repoContext.taintCount} OWASP taint flow(s) · {repoContext.smellCount} code smell(s)
              </div>
            </div>
            {onOpenQuality && (
              <button
                type="button"
                onClick={onOpenQuality}
                className="px-3 py-1.5 rounded-lg border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-100 text-[11px] font-medium transition cursor-pointer"
              >
                Inspect in Code Quality →
              </button>
            )}
          </div>
        )}

        {result && !loading && (
          <>
            <div
              className={`rx-fade-up p-3.5 rounded-xl border text-sm ${
                hasErrors
                  ? "border-rose-500/40 bg-rose-950/25 text-rose-100"
                  : hasWarnings
                    ? "border-amber-500/40 bg-amber-950/25 text-amber-100"
                    : "rx-celebrate border-emerald-500/40 bg-emerald-950/25 text-emerald-100"
              }`}
            >
              <div className="flex items-center gap-2 font-display font-semibold">
                {hasErrors && <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
                {hasWarnings && <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />}
                {isClean && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                <span>
                  {result.language.toUpperCase()}: {result.error_count} error(s),{" "}
                  {result.warning_count} warning(s), {result.total_findings} finding(s)
                </span>
              </div>
              {result.ai_summary && (
                <p className="text-xs text-slate-200 mt-1.5 leading-relaxed">{result.ai_summary}</p>
              )}
              <p className="text-[11px] text-slate-400 mt-1.5">{result.disclaimer}</p>
            </div>

            {result.fixed_code && (
              <div className="rx-fade-up rx-stagger-1 p-3.5 rounded-xl border border-indigo-500/35 bg-indigo-950/20 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-display font-semibold text-indigo-300">
                    <Wrench className="w-3.5 h-3.5" />
                    <span>AI Suggested Fix (Diff Viewer)</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSideBySide((s) => !s)}
                      title={sideBySide ? "Switch to inline diff" : "Switch to side-by-side diff"}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-700/80 bg-[#09111f] hover:border-cyan-500/40 text-slate-200 text-[11px] transition cursor-pointer"
                    >
                      {sideBySide ? <AlignLeft className="w-3 h-3" /> : <Columns2 className="w-3 h-3" />}
                      {sideBySide ? "Inline" : "Split"}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadFix}
                      title="Download fixed file"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-700/80 bg-[#09111f] hover:border-cyan-500/40 text-slate-200 text-[11px] transition cursor-pointer"
                    >
                      <Download className="w-3 h-3" /> Fix
                    </button>
                    <button
                      onClick={() => onApplyAndVerify(result.fixed_code)}
                      disabled={verifying}
                      className="rx-btn-emerald inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                    >
                      {verifying ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      )}
                      {verifying ? "Verifying..." : "Apply Fix & Re-Verify"}
                    </button>
                  </div>
                </div>

                <div className="h-[220px] rounded-xl overflow-hidden border border-slate-800/90 bg-[#09111f]">
                  <DiffEditor
                    height="100%"
                    language={result.language}
                    original={originalCode}
                    modified={result.fixed_code}
                    theme="vs-dark"
                    options={{
                      readOnly: true,
                      renderSideBySide: sideBySide,
                      minimap: { enabled: false },
                      fontSize: 12,
                      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                      scrollBeyondLastLine: false,
                      automaticLayout: true,
                      wordWrap: "on",
                    }}
                  />
                </div>
              </div>
            )}

            {result.findings.map((f, idx) => (
              <div
                key={idx}
                onClick={() => f.line && onSelectLine(f.line)}
                style={{ animationDelay: `${Math.min(idx, 5) * 45}ms` }}
                className={`rx-fade-up rx-card-hover p-3.5 rounded-xl border border-slate-800/90 bg-[#09111f]/90 space-y-2 ${
                  f.line ? "cursor-pointer" : ""
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                        f.severity === "error"
                          ? "bg-rose-500/15 text-rose-300 border-rose-500/35"
                          : f.severity === "warning"
                            ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
                            : "bg-cyan-500/15 text-cyan-300 border-cyan-500/35"
                      }`}
                    >
                      {f.severity}
                    </span>
                    <span className="text-xs font-mono text-slate-400">
                      {f.tool}
                      {f.code ? ` · ${f.code}` : ""}
                    </span>
                  </div>
                  {f.line && (
                    <span className="text-xs font-mono font-medium text-cyan-400">
                      Line {f.line}
                      {f.column ? `:${f.column}` : ""}
                    </span>
                  )}
                </div>

                <p className="text-sm text-slate-100 font-medium break-words">{f.message}</p>

                {f.explanation && (
                  <div className="p-2.5 rounded-lg bg-indigo-950/30 border border-indigo-500/25 text-xs text-indigo-100 leading-relaxed">
                    <span className="font-semibold text-indigo-300 block mb-0.5">
                      AI Explanation
                    </span>
                    {f.explanation}
                  </div>
                )}

                {f.suggestion && (
                  <div className="p-2.5 rounded-lg bg-[#0b1120] border border-slate-800 text-xs text-slate-300 leading-relaxed">
                    <span className="font-semibold text-slate-200 block mb-0.5">
                      Suggested Fix
                    </span>
                    {f.suggestion}
                  </div>
                )}
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
