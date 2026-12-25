import { useEffect, useRef, useState } from "react";
import {
    ShieldAlert,
    ShieldCheck,
    Activity,
    RefreshCw,
    Loader2,
    Gauge,
    GitFork,
    Bug,
} from "lucide-react";
import { fetchDeepAnalysis } from "../api/client";

const SECURITY_DEMO = `import sqlite3
import subprocess

PASSWORD = "super_secret_123"

def run_user_cmd(cmd):
    eval(cmd)
    subprocess.call(cmd, shell=True)

def find_pairs(items):
    pairs = []
    for i in range(len(items)):
        for j in range(i + 1, len(items)):
            pairs.append((items[i], items[j]))
    return pairs

def lookup_user(conn, user_name):
    sql = "SELECT * FROM users WHERE name = '" + user_name + "'"
    cur = conn.cursor()
    return cur.execute(sql)
`;

let taintMermaidReady = null;
async function getTaintMermaid() {
    if (!taintMermaidReady) {
        taintMermaidReady = import("mermaid").then((mod) => {
            const m = mod.default;
            m.initialize({
                startOnLoad: false,
                theme: "dark",
                securityLevel: "strict",
                flowchart: { htmlLabels: false, curve: "basis" },
            });
            return m;
        });
    }
    return taintMermaidReady;
}

export default function QualityView({ language, code, onLoadSecurityDemo }) {
    const [deep, setDeep] = useState(null);
    const [error, setError] = useState("");
    const [reloadKey, setReloadKey] = useState(0);
    const [fetchedKey, setFetchedKey] = useState("");
    const [taintSvg, setTaintSvg] = useState("");
    const renderSeqRef = useRef(0);

    const isPython = language === "python";
    const hasCode = Boolean(code.trim());
    const requestKey = hasCode ? `${language}:${reloadKey}:${code}` : "";
    const loading = hasCode && fetchedKey !== requestKey;

    useEffect(() => {
        if (!hasCode) return;
        let cancelled = false;
        const currentKey = `${language}:${reloadKey}:${code}`;

        fetchDeepAnalysis(language, code)
            .then((res) => {
                if (cancelled) return;
                setDeep(res);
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

    const taintMermaid = deep?.taint?.mermaid_code || "";
    useEffect(() => {
        if (!taintMermaid) {
            const id = setTimeout(() => setTaintSvg(""), 0);
            return () => clearTimeout(id);
        }
        let cancelled = false;
        const seq = ++renderSeqRef.current;
        getTaintMermaid()
            .then((m) => m.render(`rx-taint-${seq}`, taintMermaid))
            .then(({ svg }) => {
                if (!cancelled) setTaintSvg(svg);
            })
            .catch(() => {
                if (!cancelled) setTaintSvg("");
            });
        return () => {
            cancelled = true;
        };
    }, [taintMermaid]);

    function runCheck() {
        setReloadKey((k) => k + 1);
    }

    const data = deep?.quality;
    const complexity = deep?.complexity;
    const taint = deep?.taint;
    const smellData = deep?.smells;
    const compGrade = deep?.composite_grade;

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-400">
                    Analyzing <strong className="text-slate-200">{language.toUpperCase()}</strong>{" "}
                    for maintainability, Big-O complexity, cyclomatic complexity, and OWASP taint flows.
                </p>
                <div className="flex items-center gap-2">
                    <button
                        onClick={() => onLoadSecurityDemo(SECURITY_DEMO)}
                        className="px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-950/30 hover:bg-amber-950/60 text-amber-200 text-xs font-medium transition cursor-pointer"
                    >
                        Load OWASP &amp; Big-O Demo
                    </button>
                    <button
                        onClick={runCheck}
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
                    {/* KPI Metric Row */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                        <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/90">
                            <div className="text-xs text-slate-400 mb-1">Composite Grade</div>
                            <div className="flex items-baseline gap-2">
                                <span
                                    className={`text-2xl font-bold px-2 py-0.5 rounded border ${
                                        (compGrade?.grade || data.grade) === "A"
                                            ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                                            : (compGrade?.grade || data.grade) === "B"
                                                ? "bg-blue-500/20 text-blue-300 border-blue-500/30"
                                                : (compGrade?.grade || data.grade) === "C"
                                                    ? "bg-amber-500/20 text-amber-300 border-amber-500/30"
                                                    : "bg-red-500/20 text-red-300 border-red-500/30"
                                    }`}
                                >
                                    {compGrade?.grade || data.grade}
                                </span>
                                <span className="text-xs font-mono text-slate-300">
                                    {compGrade?.score ?? data.maintainability_score}/100
                                </span>
                            </div>
                        </div>

                        <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/90">
                            <div className="text-xs text-slate-400 mb-1">Big-O Time / Space</div>
                            <div className="text-xl font-bold font-mono text-indigo-300">
                                {complexity?.overall_time || "—"} / {complexity?.overall_space || "—"}
                            </div>
                        </div>

                        <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/90">
                            <div className="text-xs text-slate-400 mb-1">OWASP Taint Flows</div>
                            <div
                                className={`text-2xl font-bold ${
                                    (taint?.flow_count || 0) > 0 ? "text-red-400" : "text-emerald-400"
                                }`}
                            >
                                {taint?.flow_count ?? 0}
                            </div>
                        </div>

                        <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/90">
                            <div className="text-xs text-slate-400 mb-1">
                                {isPython ? "Bandit Alerts" : "Bandit (Python Only)"}
                            </div>
                            <div
                                className={`text-2xl font-bold ${
                                    !isPython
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

                    {/* Big-O Complexity Breakdown */}
                    {complexity && (
                        <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-5 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                                    <Gauge className="w-4 h-4 text-indigo-400" />
                                    <span>Big-O Time &amp; Space Complexity</span>
                                </div>
                                <span className="text-[11px] font-mono text-slate-400">
                                    {complexity.analysis_basis === "python-ast" ? "Python AST" : "Heuristic Parser"}
                                </span>
                            </div>
                            <div className="space-y-2">
                                {complexity.functions.map((fn, idx) => (
                                    <div
                                        key={idx}
                                        className="p-3 rounded-lg bg-slate-950/70 border border-slate-800 space-y-1.5 text-xs"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <span className="font-mono font-semibold text-slate-100">{fn.name}</span>
                                                <span className="text-slate-500 ml-2">Line {fn.line}</span>
                                            </div>
                                            <div className="flex items-center gap-2 font-mono">
                                                <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-200">
                                                    Time: {fn.time}
                                                </span>
                                                <span className="px-2 py-0.5 rounded bg-sky-500/20 text-sky-200">
                                                    Space: {fn.space}
                                                </span>
                                            </div>
                                        </div>
                                        <p className="text-slate-400">{fn.notes.join(" · ")}</p>
                                        {fn.suggestion && (
                                            <p className="text-amber-200 text-[11px]">Tip: {fn.suggestion}</p>
                                        )}
                                    </div>
                                ))}
                            </div>
                            <p className="text-[11px] text-slate-500">{complexity.disclaimer}</p>
                        </div>
                    )}

                    {/* OWASP Taint-Flow Schematic */}
                    {taint && (
                        <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-5 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                                    <GitFork className="w-4 h-4 text-red-400" />
                                    <span>OWASP Security Taint-Flow Schematic</span>
                                </div>
                                <span className="text-[11px] font-mono text-slate-400">
                                    {taint.security_tool}
                                </span>
                            </div>

                            {taint.flows.length === 0 ? (
                                <p className="text-xs text-emerald-300">
                                    No tainted Source → Sink paths or hardcoded secrets detected.
                                </p>
                            ) : (
                                <>
                                    {taintSvg && (
                                        <div
                                            className="rx-mermaid-stage p-3 rounded-lg bg-[#0b1120] border border-slate-800 overflow-x-auto flex justify-center"
                                            dangerouslySetInnerHTML={{ __html: taintSvg }}
                                        />
                                    )}
                                    <div className="space-y-2">
                                        {taint.flows.map((f, idx) => (
                                            <div
                                                key={idx}
                                                className="p-3 rounded-lg bg-red-950/20 border border-red-500/30 text-xs space-y-1"
                                            >
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <span className="font-mono font-semibold text-red-300">
                                                        {f.owasp} · {f.cwe}
                                                    </span>
                                                    <span className="text-[11px] uppercase px-2 py-0.5 rounded bg-red-500/20 text-red-200">
                                                        {f.severity}
                                                    </span>
                                                </div>
                                                <p className="text-slate-200 font-mono text-[11px]">
                                                    {f.source} (L{f.source_line})
                                                    {f.transforms.length > 0 ? ` → ${f.transforms.join(" → ")}` : ""}
                                                    {` → ${f.sink}`}
                                                </p>
                                                <p className="text-slate-400">Fix: {f.fix}</p>
                                            </div>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    {/* Cyclomatic Complexity */}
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
                                                className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                                                    item.risk === "Low"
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

                    {/* Code Smells & Grade Breakdown */}
                    {smellData && (
                        <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-5 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                                    <Bug className="w-4 h-4 text-amber-400" />
                                    <span>Code Smells ({smellData.smell_count})</span>
                                </div>
                                {compGrade?.breakdown && (
                                    <span className="text-[11px] font-mono text-slate-400">
                                        Penalties — Err: -{compGrade.breakdown.error_penalty} · Warn: -{compGrade.breakdown.warning_penalty} · Sec: -{compGrade.breakdown.security_penalty} · Smell: -{compGrade.breakdown.smell_penalty}
                                    </span>
                                )}
                            </div>
                            {smellData.smells.length === 0 ? (
                                <p className="text-xs text-emerald-300">
                                    No structural code smells detected (deep nesting, God functions, duplicate blocks, magic numbers, empty catch).
                                </p>
                            ) : (
                                <div className="space-y-2">
                                    {smellData.smells.map((sm, idx) => (
                                        <div
                                            key={idx}
                                            className="p-3 rounded-lg bg-amber-950/20 border border-amber-500/30 text-xs space-y-1"
                                        >
                                            <div className="flex items-center justify-between">
                                                <span className="font-mono font-semibold text-amber-300 uppercase">
                                                    {sm.type.replaceAll("_", " ")} · {sm.severity}
                                                </span>
                                                <span className="font-mono text-blue-400">Line {sm.line}</span>
                                            </div>
                                            <p className="text-slate-200">{sm.message}</p>
                                            <p className="text-slate-400">Tip: {sm.suggestion}</p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Bandit Security Findings */}
                    <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-5">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200 mb-3">
                            {!isPython ? (
                                <ShieldCheck className="w-4 h-4 text-slate-400" />
                            ) : data.security_issues.length > 0 ? (
                                <ShieldAlert className="w-4 h-4 text-red-400" />
                            ) : (
                                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                            )}
                            <span>Bandit Static Security Findings</span>
                        </div>
                        {!isPython ? (
                            <p className="text-xs text-slate-400">
                                Bandit runs for Python only; OWASP Taint-Flow above covers {language.toUpperCase()}. Click{" "}
                                <strong className="text-amber-200">Load OWASP &amp; Big-O Demo</strong> to try both.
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
