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
import LoadingState from "./LoadingState";

export default function HistoryView({ user, onOpenAuth, onLoadReview }) {
    const [historyState, setHistoryState] = useState(null);
    const [errorState, setErrorState] = useState(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [fetchedKey, setFetchedKey] = useState("");

    const userId = user?.id || "";
    const requestKey = userId ? `${userId}:${reloadKey}` : "";
    const loading = Boolean(userId) && fetchedKey !== requestKey;
    const history = userId && historyState?.userId === userId ? historyState.data : null;
    const error = userId && errorState?.userId === userId ? errorState.message : "";

    useEffect(() => {
        if (!userId) return;
        let cancelled = false;
        const currentKey = `${userId}:${reloadKey}`;

        fetchHistory()
            .then((data) => {
                if (cancelled) return;
                setHistoryState({ userId, data });
                setErrorState(null);
            })
            .catch((err) => {
                if (cancelled) return;
                setErrorState({ userId, message: err.message });
            })
            .finally(() => {
                if (!cancelled) setFetchedKey(currentKey);
            });

        return () => {
            cancelled = true;
        };
    }, [userId, reloadKey]);

    function load() {
        setReloadKey((k) => k + 1);
    }

    function formatDate(iso) {
        if (!iso) return "";
        const d = new Date(iso);
        return Number.isNaN(d.getTime()) ? "" : d.toLocaleString();
    }

    function previewFirstLine(src) {
        const line = String(src || "")
            .split("\n")
            .find((l) => l.trim());
        return line || "(empty snippet)";
    }

    if (!user) {
        return (
            <div className="p-8 rounded-2xl rx-panel text-center max-w-md mx-auto mt-10 space-y-4 rx-fade-up">
                <div className="w-12 h-12 rounded-2xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center mx-auto">
                    <Lock className="w-6 h-6 text-cyan-400" />
                </div>
                <h2 className="font-display text-lg font-bold text-slate-100">Private Review History</h2>
                <p className="text-sm text-slate-400">
                    Sign in to save your code reviews privately to your own account and track your debugging progress over time.
                </p>
                <button
                    onClick={onOpenAuth}
                    className="px-4 py-2 rounded-xl rx-btn-primary text-white text-sm font-medium cursor-pointer"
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
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm text-slate-400">
                    <Database className="w-4 h-4 text-emerald-400" />
                    <span>
                        Private history for <strong className="text-slate-100">{user.email}</strong>
                    </span>
                </div>
                <button
                    onClick={load}
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-700/80 bg-[#0f172a] hover:bg-slate-800 hover:border-cyan-500/40 text-slate-200 text-xs font-medium transition cursor-pointer disabled:opacity-50"
                >
                    {loading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                    ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Refresh
                </button>
            </div>

            {error && (
                <div className="p-3.5 rounded-xl border border-rose-500/40 bg-rose-950/35 text-rose-200 text-sm rx-fade-up">
                    {error}
                </div>
            )}

            {loading && !history && (
                <div className="rx-panel rounded-2xl min-h-[280px] flex items-center justify-center">
                    <LoadingState variant="history" />
                </div>
            )}

            {loading && history && (
                <LoadingState variant="history" compact subtitle="Syncing latest reviews..." />
            )}

            {history && (
                <>
                    {/* Summary KPI Row */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="p-4 rounded-2xl rx-panel rx-card-hover rx-fade-up rx-stagger-1">
                            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Your Reviews</div>
                            <div className="font-display text-2xl font-bold text-slate-100 mt-1">
                                {history.stats.total_reviews}
                            </div>
                        </div>
                        <div className="p-4 rounded-2xl rx-panel rx-card-hover rx-fade-up rx-stagger-2">
                            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Errors Caught</div>
                            <div className="font-display text-2xl font-bold text-rose-400 mt-1">
                                {history.stats.total_errors}
                            </div>
                        </div>
                        <div className="p-4 rounded-2xl rx-panel rx-card-hover rx-fade-up rx-stagger-3">
                            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Warnings Caught</div>
                            <div className="font-display text-2xl font-bold text-amber-400 mt-1">
                                {history.stats.total_warnings}
                            </div>
                        </div>
                        <div className="p-4 rounded-2xl rx-panel rx-card-hover rx-fade-up rx-stagger-4">
                            <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Most Reviewed</div>
                            <div className="font-display text-2xl font-bold text-cyan-400 mt-1 uppercase">{topLang}</div>
                        </div>
                    </div>

                    {/* Mistake Analytics Charts */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {/* Top Recurring Mistakes */}
                        <div className="p-5 rounded-2xl rx-panel space-y-3 rx-fade-up">
                            <div className="flex items-center gap-2 font-display text-sm font-semibold text-slate-100">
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
                                                <div className="h-2 rounded-full bg-[#09111f] overflow-hidden border border-slate-800/60">
                                                    <div
                                                        className={`h-full rounded-full transition-all duration-500 ${m.severity === "error" ? "bg-gradient-to-r from-rose-600 to-rose-400" : "bg-gradient-to-r from-amber-500 to-amber-300"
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
                        <div className="p-5 rounded-2xl rx-panel space-y-3 rx-fade-up">
                            <div className="flex items-center gap-2 font-display text-sm font-semibold text-slate-100">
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
                                        const scoreVal = Number(pt.score) || 0;
                                        const barHeight = Math.max(12, Math.min(100, scoreVal));
                                        return (
                                            <div
                                                key={idx}
                                                className="flex-1 flex flex-col items-center justify-end h-full gap-1"
                                                title={`${pt.language.toUpperCase()} · Quality ${Math.round(scoreVal)} · ${pt.errors} error(s)`}
                                            >
                                                <span className="text-[10px] font-mono text-slate-300">
                                                    {Math.round(scoreVal)}
                                                </span>
                                                <div className="w-full max-w-[36px] bg-[#09111f] border border-slate-800/60 rounded-t-lg h-24 flex items-end overflow-hidden">
                                                    <div
                                                        className={`w-full rounded-t-md transition-all duration-500 ${scoreVal >= 75
                                                                ? "bg-gradient-to-t from-emerald-600 to-emerald-400"
                                                                : scoreVal >= 50
                                                                    ? "bg-gradient-to-t from-amber-500 to-amber-300"
                                                                    : "bg-gradient-to-t from-rose-600 to-rose-400"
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
                            <div className="p-6 rounded-2xl rx-panel text-sm text-slate-400">
                                No saved reviews under your account yet—run a review in the Code Review tab!
                            </div>
                        ) : (
                            history.reviews.map((rev, idx) => {
                                const formattedDate = formatDate(rev.created_at);
                                return (
                                    <div
                                        key={rev.id}
                                        className={`p-4 rounded-2xl rx-panel rx-card-hover rx-fade-up flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                                            idx < 4 ? `rx-stagger-${idx + 1}` : ""
                                        }`}
                                    >
                                        <div className="space-y-1.5 min-w-0">
                                            <div className="flex flex-wrap items-center gap-2 text-xs">
                                                <span className="font-mono font-bold uppercase px-2 py-0.5 rounded-full border border-blue-500/30 bg-blue-500/15 text-blue-300">
                                                    {rev.language}
                                                </span>
                                                <span className="font-mono text-rose-300">{rev.error_count} error(s)</span>
                                                <span className="font-mono text-amber-300">{rev.warn_count} warning(s)</span>
                                                {rev.quality_score != null && (
                                                    <span className="font-mono text-emerald-300">
                                                        Quality: {Math.round(Number(rev.quality_score))}
                                                    </span>
                                                )}
                                                {formattedDate && (
                                                    <span className="text-slate-500">{formattedDate}</span>
                                                )}
                                            </div>
                                            <pre className="text-xs font-mono text-slate-300 truncate max-w-2xl">
                                                {previewFirstLine(rev.source_code)}
                                            </pre>
                                        </div>

                                        <button
                                            onClick={() => onLoadReview(rev.language, rev.source_code)}
                                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl rx-btn-primary text-white text-xs font-medium shrink-0 cursor-pointer"
                                        >
                                            Open in Editor <ArrowUpRight className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </>
            )}
        </div>
    );
}