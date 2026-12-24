import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  Wrench,
  Loader2,
  ShieldCheck,
  RotateCcw,
} from "lucide-react";

export default function ResultsPanel({
  result,
  verifyResult,
  originalCode,
  error,
  loading,
  verifying,
  canUndo,
  onRestoreOriginal,
  onSelectLine,
  onApplyAndVerify,
}) {
  const hasErrors = result && result.error_count > 0;
  const hasWarnings = result && !hasErrors && result.warning_count > 0;
  const isClean = result && result.total_findings === 0;

  return (
    <div className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/90 overflow-hidden min-h-[300px] lg:h-[560px]">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-3 border-b border-slate-800 bg-slate-900">
        <span className="text-sm font-semibold text-slate-200">Review Results</span>
        <div className="flex items-center gap-2">
          {result?.ai_enabled && (
            <span
              title={result.ai_model ? `Model: ${result.ai_model}` : "AI Explained"}
              className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"
            >
              <Sparkles className="w-3 h-3" />{" "}
              {result.ai_model?.startsWith("ollama/") ? "Local Ollama" : "AI Explained"}
            </span>
          )}
          {result && (
            <span className="text-xs font-medium text-emerald-400">Analysis complete</span>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
        {error && (
          <div className="p-3 rounded-lg border border-red-500/40 bg-red-950/40 text-red-200 text-sm">
            {error}
          </div>
        )}

        {verifyResult && (
          <div
            className={`p-3.5 rounded-lg border text-sm ${verifyResult.verified
                ? "border-emerald-500/50 bg-emerald-950/40 text-emerald-100"
                : "border-amber-500/50 bg-amber-950/40 text-amber-100"
              }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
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
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-600 bg-slate-900/80 hover:bg-slate-800 text-slate-200 text-[11px] font-medium transition cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Restore Original
                </button>
              )}
            </div>
            <p className="text-xs mt-1 text-slate-200">{verifyResult.summary}</p>
          </div>
        )}

        {!result && !error && !loading && (
          <div className="h-full min-h-[220px] flex items-center justify-center text-center text-slate-500 text-sm px-6">
            <p>
              Select a language, paste or upload code, and tap{" "}
              <strong className="text-slate-300">Review Code</strong> to run static analysis.
            </p>
          </div>
        )}

        {loading && (
          <div className="h-full min-h-[220px] flex items-center justify-center gap-2 text-slate-400 text-sm">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Running static analyzers &amp; AI explanation...</span>
          </div>
        )}

        {result && (
          <>
            <div
              className={`p-3.5 rounded-lg border text-sm ${hasErrors
                  ? "border-red-500/40 bg-red-950/30 text-red-100"
                  : hasWarnings
                    ? "border-amber-500/40 bg-amber-950/30 text-amber-100"
                    : "border-emerald-500/40 bg-emerald-950/30 text-emerald-100"
                }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                {hasErrors && <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />}
                {hasWarnings && <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />}
                {isClean && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                <span>
                  {result.language.toUpperCase()}: {result.error_count} error(s),{" "}
                  {result.warning_count} warning(s), {result.total_findings} finding(s)
                </span>
              </div>
              {result.ai_summary && (
                <p className="text-xs text-slate-200 mt-1.5">{result.ai_summary}</p>
              )}
              <p className="text-[11px] text-slate-400 mt-1.5">{result.disclaimer}</p>
            </div>

            {result.fixed_code && (
              <div className="p-3.5 rounded-lg border border-indigo-500/30 bg-indigo-950/20 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-300">
                    <Wrench className="w-3.5 h-3.5" />
                    <span>AI Suggested Fix (Preview)</span>
                  </div>
                  <button
                    onClick={() => onApplyAndVerify(result.fixed_code)}
                    disabled={verifying}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-medium transition cursor-pointer"
                  >
                    {verifying ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    )}
                    {verifying ? "Verifying..." : "Apply Fix & Re-Verify"}
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px] font-mono">
                  <div className="rounded-md bg-slate-950/90 border border-red-500/20 p-2 overflow-x-auto">
                    <div className="text-red-400 font-sans font-semibold mb-1">Before</div>
                    <pre className="text-slate-400 whitespace-pre">{originalCode}</pre>
                  </div>
                  <div className="rounded-md bg-slate-950/90 border border-emerald-500/30 p-2 overflow-x-auto">
                    <div className="text-emerald-400 font-sans font-semibold mb-1">Proposed Fix</div>
                    <pre className="text-emerald-200 whitespace-pre">{result.fixed_code}</pre>
                  </div>
                </div>
              </div>
            )}

            {result.findings.map((f, idx) => (
              <div
                key={idx}
                onClick={() => f.line && onSelectLine(f.line)}
                className={`p-3.5 rounded-lg border border-slate-800 bg-slate-950/70 space-y-2 transition ${f.line ? "cursor-pointer hover:border-blue-500/60" : ""
                  }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded ${f.severity === "error"
                          ? "bg-red-500/20 text-red-300"
                          : f.severity === "warning"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-sky-500/20 text-sky-300"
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
                    <span className="text-xs font-mono text-blue-400">
                      Line {f.line}
                      {f.column ? `:${f.column}` : ""}
                    </span>
                  )}
                </div>

                <p className="text-sm text-slate-100 font-medium break-words">{f.message}</p>

                {f.explanation && (
                  <div className="p-2.5 rounded-md bg-indigo-950/30 border border-indigo-500/25 text-xs text-indigo-100">
                    <span className="font-semibold text-indigo-300 block mb-0.5">
                      AI Explanation
                    </span>
                    {f.explanation}
                  </div>
                )}

                {f.suggestion && (
                  <div className="p-2.5 rounded-md bg-slate-900 border border-slate-800 text-xs text-slate-300">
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