import { useState } from "react";
import { X, Copy, Check, FlaskConical, Loader2 } from "lucide-react";

export default function UnitTestsModal({ data, loading, error, onClose }) {
    const [copied, setCopied] = useState(false);

    function handleCopy() {
        if (!data?.test_code) return;
        navigator.clipboard.writeText(data.test_code);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-xl border border-slate-800 bg-slate-900 overflow-hidden">
                <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
                    <div className="flex items-center gap-2">
                        <FlaskConical className="w-5 h-5 text-emerald-400" />
                        <h2 className="text-base font-bold text-slate-100">Edge-Case Unit Tests</h2>
                        {data?.framework && (
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                                {data.framework}
                            </span>
                        )}
                    </div>
                    <button onClick={onClose} className="text-slate-400 hover:text-slate-200 cursor-pointer">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                    {loading && (
                        <div className="py-12 flex items-center justify-center gap-2 text-slate-400 text-sm">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Generating edge-case unit tests...</span>
                        </div>
                    )}

                    {error && (
                        <div className="p-3 rounded-lg bg-red-950/50 border border-red-500/40 text-red-200 text-sm">
                            {error}
                        </div>
                    )}

                    {data && !loading && (
                        <>
                            {data.edge_cases?.length > 0 && (
                                <div>
                                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                                        Scenarios Covered
                                    </h3>
                                    <ul className="space-y-1.5 text-sm text-slate-200 list-disc list-inside">
                                        {data.edge_cases.map((item, idx) => (
                                            <li key={idx}>{item}</li>
                                        ))}
                                    </ul>
                                </div>
                            )}

                            <div>
                                <div className="flex items-center justify-between mb-2">
                                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                                        Generated Test Code
                                    </h3>
                                    <button
                                        onClick={handleCopy}
                                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition cursor-pointer"
                                    >
                                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                                        {copied ? "Copied!" : "Copy Code"}
                                    </button>
                                </div>
                                <pre className="p-4 rounded-lg bg-slate-950 border border-slate-800 text-xs font-mono text-emerald-200 overflow-x-auto whitespace-pre">
                                    {data.test_code}
                                </pre>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}