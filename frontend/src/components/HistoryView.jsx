import { useEffect, useState } from "react";
import {
    RefreshCw,
    ArrowUpRight,
    Loader2,
    Database,
    Lock,
    BarChart3,
    TrendingUp,
} from "lucide-react";
import { fetchHistory } from "../api/client";

export default function HistoryView({ user, onOpenAuth, onLoadReview }) {
    const [history, setHistory] = useState(null);
    const [error, setError] = useState("");
    const [reloadKey, setReloadKey] = useState(0);
    const [fetchedKey, setFetchedKey] = useState("");

    const requestKey = user ? `${user.id}:${reloadKey}` : "";
    const loading = Boolean(user) && fetchedKey !== requestKey;

    useEffect(() => {
        if (!user) return;
        let cancelled = false;
        const currentKey = `${user.id}:${reloadKey}`;

        fetchHistory()
            .then((data) => {
                if (cancelled) return;
                setHistory(data);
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
    }, [user, reloadKey]);

    function load() {
        setReloadKey((k) => k + 1);
    }

    if (!user) {
        return (
            <div className="p-8 rounded-xl border border-slate-800 bg-slate-900/80 text-center max-w-md mx-auto mt-10 space-y-3">
                <Lock className="w-8 h-8 text-blue-400 mx-auto" />
                <h2 className="text-lg font-semibold text-slate-100">Private Review History</h2>
                <p className="text-sm text-slate-400">
                    Sign in to save your code reviews privately to your own account and track your debugging progress over time.
                </p>
                <button
                    onClick={onOpenAuth}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition cursor-pointer"
                >
                    Sign In / Create Account
                </button>
            </div>
        );
    }

    const topLang = history?.stats?.by_language
        ? Object.keys(history.stats.by_language)[0] || "—"
        : "—";

    const maxMistakeCount = Math.max(
        1,
        ...(history?.top_mistakes?.map((m) => m.count) || [1])
    );

    return (
        <div className="space-y-5">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm text-slate-400">
                    <Database className="w-4 h-4 text-emerald-400" />
                    <span>
                        Private history for <strong className="text-slate-200">{user.email}</strong>
                    </span>
                </div>
                <button
                    onClick={load}
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition cursor-pointer"
                >
                    {loading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Refresh
                </button>
            </div>

            {error && (
                <div className="p-3 rounded-lg border border-red-500/40 bg-red-950/40 text-red-200 text-sm">
                    {error}
                </div>
            )}

            {history && (
                <>
                    {/* Summary KPI Row */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/90">
                            <div className="text-xs text-slate-400">Your Reviews</div>
                            <div className="text-2xl font-bold text-slate-100 mt-1">
                                {history.stats.total_reviews}
                            </div>
                        </div>
                        <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/90">
                            <div className="text-xs text-slate-400">Errors Caught</div>
                            <div className="text-2xl font-bold text-red-400 mt-1">
                                {history.stats.total_errors}
                            </div>
                        </div>
                        <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/90">
                            <div className="text-xs text-slate-400">Warnings Caught</div>
                            <div className="text-2xl font-bold text-amber-400 mt-1">
                                {history.stats.total_warnings}
                            </div>
                        </div>
                        <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/90">
                            <div className="text-xs text-slate-400">Most Reviewed</div>
                            <div className="text-2xl font-bold text-blue-400 mt-1 uppercase">{topLang}</div>
                        </div>
                    </div>

                    {/* Mistake Analytics Charts */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {/* Top Recurring Mistakes */}
                        <div className="p-5 rounded-xl border border-slate-800 bg-slate-900/90 space-y-3">
                            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                                <BarChart3 className="w-4 h-4 text-amber-400" />
                                <span>Top Recurring Mistakes</span>
                            </div>

                            {!history.top_mistakes || history.top_mistakes.length === 0 ? (
                                <p className="text-xs text-slate-400 py-6">
                                    Run a few reviews while signed in to see your recurring bug patterns here.
                                </p>
                            ) : (
                                <div className="space-y-3">
                                    {history.top_mistakes.map((m, idx) => {
                                        const pct = Math.round((m.count / maxMistakeCount) * 100);
                                        return (
                                            <div key={idx} className="space-y-1">
                                                <div className="flex items-center justify-between gap-2 text-xs">
                                                    <span className="text-slate-200 truncate" title={m.message}>
                                                        <span className="font-mono text-slate-400 mr-1.5">[{m.tool}]</span>
                                                        {m.message}
                                                    </span>
                                                    <span className="font-mono font-semibold text-slate-300 shrink-0">
                                                        {m.count}×
                                                    </span>
                                                </div>
                                                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                                                    <div
                                                        className={`h-full rounded-full ${m.severity === "error" ? "bg-red-500" : "bg-amber-400"
                                                            }`}
                                                        style={{ width: `${pct}%` }}
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        {/* Quality Score Trend */}
                        <div className="p-5 rounded-xl border border-slate-800 bg-slate-900/90 space-y-3">
                            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                                <TrendingUp className="w-4 h-4 text-emerald-400" />
                                <span>Quality Score Trend (Recent Reviews)</span>
                            </div>

                            {!history.quality_trend || history.quality_trend.length === 0 ? (
                                <p className="text-xs text-slate-400 py-6">
                                    Your maintainability scores across recent reviews will plot here automatically.
                                </p>
                            ) : (
                                <div className="flex items-end gap-2.5 h-36 pt-4">
                                    {history.quality_trend.map((pt, idx) => {
                                        const barHeight = Math.max(12, Math.min(100, pt.score));
                                        return (
                                            <div
                                                key={idx}
                                                className="flex-1 flex flex-col items-center justify-end h-full gap-1"
                                                title={`${pt.language.toUpperCase()} · Quality ${pt.score} · ${pt.errors} error(s)`}
                                            >
                                                <span className="text-[10px] font-mono text-slate-300">
                                                    {Math.round(pt.score)}
                                                </span>
                                                <div className="w-full max-w-[36px] bg-slate-800 rounded-t-md h-24 flex items-end overflow-hidden">
                                                    <div
                                                        className={`w-full rounded-t-md transition-all ${pt.score >= 75
                                                                ? "bg-emerald-500"
                                                                : pt.score >= 50
                                                                    ? "bg-amber-400"
                                                                    : "bg-red-500"
                                                            }`}
                                                        style={{ height: `${barHeight}%` }}
                                                    />
                                                </div>
                                                <span className="text-[10px] uppercase font-mono text-slate-400">
                                                    {pt.language.slice(0, 2)}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Recent Reviews List */}
                    <div className="space-y-3">
                        {history.reviews.length === 0 ? (
                            <div className="p-6 rounded-xl border border-slate-800 bg-slate-900/60 text-sm text-slate-400">
                                No saved reviews under your account yet—run a review in the Code Review tab!
                            </div>
                        ) : (
                            history.reviews.map((rev) => (
                                <div
                                    key={rev.id}
                                    className="p-4 rounded-xl border border-slate-800 bg-slate-900/90 flex flex-col md:flex-row md:items-center justify-between gap-4"
                                >
                                    <div className="space-y-1 min-w-0">
                                        <div className="flex flex-wrap items-center gap-2 text-xs">
                                            <span className="font-bold uppercase px-2 py-0.5 rounded bg-blue-500/20 text-blue-300">
                                                {rev.language}
                                            </span>
                                            <span className="text-red-300">{rev.error_count} error(s)</span>
                                            <span className="text-amber-300">{rev.warn_count} warning(s)</span>
                                            {rev.quality_score != null && (
                                                <span className="text-emerald-300">Quality: {rev.quality_score}</span>
                                            )}
                                            {rev.created_at && (
                                                <span className="text-slate-500">
                                                    {new Date(rev.created_at).toLocaleString()}
                                                </span>
                                            )}
                                        </div>
                                        <pre className="text-xs font-mono text-slate-300 truncate max-w-2xl">
                                            {rev.source_code.split("\n")[0]}
                                        </pre>
                                    </div>

                                    <button
                                        onClick={() => onLoadReview(rev.language, rev.source_code)}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition shrink-0 cursor-pointer"
                                    >
                                        Open in Editor <ArrowUpRight className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            ))
                        )}
                    </div>
                </>
            )}
        </div>
    );
}