import { useEffect, useState } from "react";
import { ShieldAlert, ShieldCheck, Activity, RefreshCw, Loader2 } from "lucide-react";
import { fetchQuality } from "../api/client";

const SECURITY_DEMO =
    'import subprocess\n\nPASSWORD = "super_secret_123"\n\ndef run_user_cmd(cmd):\n    eval(cmd)\n    subprocess.call(cmd, shell=True)\n';

export default function QualityView({ language, code, onLoadSecurityDemo }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [reloadKey, setReloadKey] = useState(0);
    const [fetchedKey, setFetchedKey] = useState("");

    const isPython = language === "python";
    const hasCode = Boolean(code.trim());
    const requestKey = hasCode ? `${language}:${reloadKey}:${code}` : "";
    const loading = hasCode && fetchedKey !== requestKey;

    useEffect(() => {
        if (!hasCode) return;
        let cancelled = false;
        const currentKey = `${language}:${reloadKey}:${code}`;

        fetchQuality(language, code)
            .then((res) => {
                if (cancelled) return;
                setData(res);
                setError("");
            })
            .catch((err) => {
                if (cancelled) return;
                setError(err.message);
            })
            .finally(() => {
                if (!cancelled) setFetchedKey(currentKey);
            });

        return () => {
            cancelled = true;
        };
    }, [language, code, hasCode, reloadKey]);

    function runCheck() {
        setReloadKey((k) => k + 1);
    }

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-400">
                    Analyzing current <strong className="text-slate-200">{language.toUpperCase()}</strong>{" "}
                    snippet for maintainability, complexity, and security risks.
                </p>
                <div className="flex items-center gap-2">
                    <button
                        onClick={() => onLoadSecurityDemo(SECURITY_DEMO)}
                        className="px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-950/30 hover:bg-amber-950/60 text-amber-200 text-xs font-medium transition cursor-pointer"
                    >
                        Load Python Security Demo
                    </button>
                    <button
                        onClick={() => runCheck()}
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition cursor-pointer"
                    >
                        {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                        Refresh
                    </button>
                </div>
            </div>

            {error && (
                <div className="p-3 rounded-lg border border-red-500/40 bg-red-950/40 text-red-200 text-sm">
                    {error}
                </div>
            )}

            {data && (
                <>
                    {/* Metric Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="p-5 rounded-xl border border-slate-800 bg-slate-900/90">
                            <div className="text-xs text-slate-400 mb-1">Maintainability Score</div>
                            <div className="flex items-baseline gap-2">
                                <span className="text-3xl font-bold text-blue-400">
                                    {data.maintainability_score}
                                </span>
                                <span className="text-xs font-semibold px-2 py-0.5 rounded bg-blue-500/20 text-blue-300">
                                    Grade {data.grade}
                                </span>
                            </div>
                        </div>

                        <div className="p-5 rounded-xl border border-slate-800 bg-slate-900/90">
                            <div className="text-xs text-slate-400 mb-1">Code Size</div>
                            <div className="text-3xl font-bold text-slate-100">
                                {data.code_lines}{" "}
                                <span className="text-sm font-normal text-slate-400">/ {data.total_lines} lines</span>
                            </div>
                        </div>

                        <div className="p-5 rounded-xl border border-slate-800 bg-slate-900/90">
                            <div className="text-xs text-slate-400 mb-1">
                                {isPython ? "Security Alerts (Bandit)" : "Security Scan (Python Only)"}
                            </div>
                            <div
                                className={`text-3xl font-bold ${!isPython
                                        ? "text-slate-500"
                                        : data.security_issues.length > 0
                                            ? "text-red-400"
                                            : "text-emerald-400"
                                    }`}
                            >
                                {isPython ? data.security_issues.length : "N/A"}
                            </div>
                        </div>
                    </div>

                    {/* Complexity Table */}
                    <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-5">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200 mb-3">
                            <Activity className="w-4 h-4 text-blue-400" />
                            <span>Cyclomatic Complexity</span>
                        </div>
                        {data.complexity_items.length === 0 ? (
                            <p className="text-xs text-slate-400">
                                No functions or classes detected in this snippet yet.
                            </p>
                        ) : (
                            <div className="space-y-2">
                                {data.complexity_items.map((item, idx) => (
                                    <div
                                        key={idx}
                                        className="flex items-center justify-between p-3 rounded-lg bg-slate-950/70 border border-slate-800 text-sm"
                                    >
                                        <div>
                                            <span className="font-mono text-slate-100">{item.name}</span>
                                            <span className="text-xs text-slate-500 ml-2">Line {item.line}</span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <span className="text-xs font-mono text-slate-300">
                                                Score: {item.complexity}
                                            </span>
                                            <span
                                                className={`text-[11px] font-semibold px-2 py-0.5 rounded ${item.risk === "Low"
                                                        ? "bg-emerald-500/20 text-emerald-300"
                                                        : item.risk === "Moderate"
                                                            ? "bg-amber-500/20 text-amber-300"
                                                            : "bg-red-500/20 text-red-300"
                                                    }`}
                                            >
                                                {item.risk} Risk
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Security Alerts */}
                    <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-5">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200 mb-3">
                            {!isPython ? (
                                <ShieldCheck className="w-4 h-4 text-slate-400" />
                            ) : data.security_issues.length > 0 ? (
                                <ShieldAlert className="w-4 h-4 text-red-400" />
                            ) : (
                                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                            )}
                            <span>Security Findings</span>
                        </div>
                        {!isPython ? (
                            <p className="text-xs text-slate-400">
                                Bandit security scanning is supported for Python snippets only. Click{" "}
                                <strong className="text-amber-200">Load Python Security Demo</strong> to test it.
                            </p>
                        ) : data.security_issues.length === 0 ? (
                            <p className="text-xs text-emerald-300">
                                No Bandit security issues detected in this snippet.
                            </p>
                        ) : (
                            <div className="space-y-2">
                                {data.security_issues.map((sec, idx) => (
                                    <div
                                        key={idx}
                                        className="p-3 rounded-lg bg-red-950/25 border border-red-500/30 text-sm space-y-1"
                                    >
                                        <div className="flex items-center justify-between">
                                            <span className="text-xs font-mono font-semibold text-red-300">
                                                {sec.test_id} · {sec.severity.toUpperCase()}
                                            </span>
                                            <span className="text-xs font-mono text-blue-400">Line {sec.line}</span>
                                        </div>
                                        <p className="text-slate-200 text-xs">{sec.message}</p>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </>
            )}
        </div>
    );
}