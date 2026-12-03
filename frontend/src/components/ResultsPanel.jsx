import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";

export default function ResultsPanel({ result, error, loading, onSelectLine }) {
  const hasErrors = result && result.error_count > 0;
  const hasWarnings = result && !hasErrors && result.warning_count > 0;
  const isClean = result && result.total_findings === 0;

  return (
    <div className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/90 overflow-hidden h-[560px]">
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900">
        <span className="text-sm font-semibold text-slate-200">Review Results</span>
        {result && (
          <span className="text-xs font-medium text-emerald-400">Analysis complete</span>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {error && (
          <div className="p-3 rounded-lg border border-red-500/40 bg-red-950/40 text-red-200 text-sm">
            {error}
          </div>
        )}

        {!result && !error && !loading && (
          <div className="h-full flex items-center justify-center text-center text-slate-500 text-sm px-6">
            Select a language, paste or edit code on the left, and click{" "}
            <strong className="text-slate-300 mx-1">Review Code</strong> to run static analysis.
          </div>
        )}

        {loading && (
          <div className="h-full flex items-center justify-center text-slate-400 text-sm">
            Running deterministic analyzers...
          </div>
        )}

        {result && (
          <>
            <div
              className={`p-3.5 rounded-lg border text-sm ${
                hasErrors
                  ? "border-red-500/40 bg-red-950/30 text-red-100"
                  : hasWarnings
                  ? "border-amber-500/40 bg-amber-950/30 text-amber-100"
                  : "border-emerald-500/40 bg-emerald-950/30 text-emerald-100"
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                {hasErrors && <AlertCircle className="w-4 h-4 text-red-400" />}
                {hasWarnings && <AlertTriangle className="w-4 h-4 text-amber-400" />}
                {isClean && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                <span>
                  {result.language.toUpperCase()}: {result.error_count} error(s),{" "}
                  {result.warning_count} warning(s), {result.total_findings} finding(s)
                </span>
              </div>
              <p className="text-xs text-slate-300/80 mt-1.5">{result.disclaimer}</p>
            </div>

            {result.findings.map((f, idx) => (
              <div
                key={idx}
                onClick={() => f.line && onSelectLine(f.line)}
                className={`p-3.5 rounded-lg border border-slate-800 bg-slate-950/70 space-y-2 transition ${
                  f.line ? "cursor-pointer hover:border-blue-500/60" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[11px] font-bold uppercase px-2 py-0.5 rounded ${
                        f.severity === "error"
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

                <p className="text-sm text-slate-100 font-medium">{f.message}</p>

                {f.suggestion && (
                  <div className="p-2.5 rounded-md bg-slate-900 border border-slate-800 text-xs text-slate-300">
                    <span className="font-semibold text-slate-200 block mb-0.5">Suggestion</span>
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