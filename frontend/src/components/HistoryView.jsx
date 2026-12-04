import { useEffect, useState } from "react";
import { RefreshCw, ArrowUpRight, Loader2, Database } from "lucide-react";
import { fetchHistory } from "../api/client";

export default function HistoryView({ onLoadReview }) {
    const [history, setHistory] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    async function load() {
        setLoading(true);
        setError("");
        try {
            const data = await fetchHistory();
            setHistory(data);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => {
        load();
    }, []);

    const topLang = history?.stats?.by_language
        ? Object.keys(history.stats.by_language)[0] || "—"
        : "—";

    return (
        <div className="space-y-5">
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm text-slate-400">
                    <Database className="w-4 h-4 text-emerald-400" />
                    <span>Stored in Supabase PostgreSQL</span>
                </div>
                <button
                    onClick={load}
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition cursor-pointer"
                >
                    {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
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
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/90">
                            <div className="text-xs text-slate-400">Total Reviews</div>
                            <div className="text-2xl font-bold text-slate-100 mt-1">
                                {history.stats.total_reviews}
                            </div>
                        </div>
                        <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/90">
                            <div className="text-xs text-slate-400">Total Errors Caught</div>
                            <div className="text-2xl font-bold text-red-400 mt-1">
                                {history.stats.total_errors}
                            </div>
                        </div>
                        <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/90">
                            <div className="text-xs text-slate-400">Total Warnings</div>
                            <div className="text-2xl font-bold text-amber-400 mt-1">
                                {history.stats.total_warnings}
                            </div>
                        </div>
                        <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/90">
                            <div className="text-xs text-slate-400">Most Reviewed</div>
                            <div className="text-2xl font-bold text-blue-400 mt-1 uppercase">{topLang}</div>
                        </div>
                    </div>

                    <div className="space-y-3">
                        {history.reviews.length === 0 ? (
                            <div className="p-6 rounded-xl border border-slate-800 bg-slate-900/60 text-sm text-slate-400">
                                No saved reviews yet—run a review in the Code Review tab first!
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