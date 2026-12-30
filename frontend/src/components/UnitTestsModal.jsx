import { useEffect, useRef, useState } from "react";
import {
    X,
    Copy,
    Check,
    FlaskConical,
    Loader2,
    Download,
    Play,
    CheckCircle2,
    AlertTriangle,
    XCircle,
} from "lucide-react";
import { runUnitTestsApi } from "../api/client";
import LoadingState from "./LoadingState";

const EXEC_TIMEOUT_MS = 5000;
const JS_EXEC_TIMEOUT_MS = 3000;
const LOAD_TIMEOUT_MS = 30000;

function runInJsWorker(sourceCode, testCode) {
    return new Promise((resolve, reject) => {
        const worker = new Worker("/jsTestRunner.worker.js");
        const timer = setTimeout(() => {
            worker.terminate();
            reject(new Error("JavaScript test execution timed out after 3s. Worker terminated safely."));
        }, JS_EXEC_TIMEOUT_MS);

        worker.onmessage = (e) => {
            clearTimeout(timer);
            worker.terminate();
            const msg = e.data || {};
            if (msg.type === "result") resolve(msg.data);
            else reject(new Error(msg.message || "JS test runner error."));
        };

        worker.onerror = (e) => {
            clearTimeout(timer);
            worker.terminate();
            reject(new Error(e.message || "JavaScript worker crashed."));
        };

        worker.postMessage({ sourceCode, testCode });
    });
}

function runInPyodide(workerRef, sourceCode, testCode, onStatus) {
    return new Promise((resolve, reject) => {
        if (!workerRef.current) {
            workerRef.current = new Worker("/pyodideTestRunner.worker.js");
        }
        const worker = workerRef.current;
        let execTimer = null;
        let loadTimer = setTimeout(() => {
            worker.terminate();
            workerRef.current = null;
            reject(new Error("Timed out downloading Python WASM runtime from CDN."));
        }, LOAD_TIMEOUT_MS);

        const cleanup = () => {
            if (loadTimer) clearTimeout(loadTimer);
            if (execTimer) clearTimeout(execTimer);
            loadTimer = null;
            execTimer = null;
        };

        worker.onmessage = (e) => {
            const msg = e.data || {};
            if (msg.type === "status") {
                onStatus(msg.message || "Running...");
                if (String(msg.message).startsWith("Running tests")) {
                    if (loadTimer) {
                        clearTimeout(loadTimer);
                        loadTimer = null;
                    }
                    execTimer = setTimeout(() => {
                        worker.terminate();
                        workerRef.current = null;
                        reject(new Error("Test execution timed out after 5s. Worker terminated safely."));
                    }, EXEC_TIMEOUT_MS);
                }
            } else if (msg.type === "result") {
                cleanup();
                resolve(msg.data);
            } else if (msg.type === "error") {
                cleanup();
                reject(new Error(msg.message || "Test runner error."));
            }
        };

        worker.onerror = (e) => {
            cleanup();
            worker.terminate();
            workerRef.current = null;
            reject(new Error(e.message || "Pyodide worker crashed."));
        };

        worker.postMessage({ sourceCode, testCode });
    });
}

export default function UnitTestsModal({
    language,
    code,
    previousCode,
    serverTestRunnerEnabled,
    data,
    loading,
    error,
    onClose,
}) {
    const workerRef = useRef(null);
    const [copied, setCopied] = useState(false);
    const [running, setRunning] = useState(false);
    const [runStatus, setRunStatus] = useState("");
    const [runError, setRunError] = useState("");
    const [afterResult, setAfterResult] = useState(null);
    const [beforeResult, setBeforeResult] = useState(null);
    const [serverNotice, setServerNotice] = useState("");

    useEffect(() => {
        const onKey = (e) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => {
            window.removeEventListener("keydown", onKey);
            if (workerRef.current) {
                workerRef.current.terminate();
                workerRef.current = null;
            }
        };
    }, [onClose]);

    function handleCopy() {
        if (!data?.test_code) return;
        navigator.clipboard.writeText(data.test_code);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
    }

    function handleDownload() {
        if (!data?.test_code) return;
        const filename = data.suggested_filename || "unit_tests.txt";
        const blob = new Blob([data.test_code], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }

    async function handleRunTests() {
        if (!data?.test_code) return;
        setRunning(true);
        setRunError("");
        setServerNotice("");
        setBeforeResult(null);
        setAfterResult(null);

        try {
            if (language === "python") {
                if (previousCode && previousCode !== code) {
                    setRunStatus("Running tests against Before (original) code...");
                    const bRes = await runInPyodide(workerRef, previousCode, data.test_code, setRunStatus);
                    setBeforeResult(bRes);
                }
                setRunStatus("Running tests against current code...");
                const aRes = await runInPyodide(workerRef, code, data.test_code, setRunStatus);
                setAfterResult(aRes);
            } else if (language === "javascript") {
                if (previousCode && previousCode !== code) {
                    setRunStatus("Running JS tests against Before (original) code...");
                    const bRes = await runInJsWorker(previousCode, data.test_code);
                    setBeforeResult(bRes);
                }
                setRunStatus("Running JS tests in disposable Web Worker...");
                const aRes = await runInJsWorker(code, data.test_code);
                setAfterResult(aRes);
            } else {
                const res = await runUnitTestsApi(language, code, data.test_code);
                if (!res.enabled) {
                    setServerNotice(res.message);
                } else {
                    setAfterResult(res);
                    if (previousCode && previousCode !== code) {
                        const bRes = await runUnitTestsApi(language, previousCode, data.test_code);
                        if (bRes.enabled) setBeforeResult(bRes);
                    }
                }
            }
        } catch (err) {
            setRunError(err.message);
        } finally {
            setRunning(false);
            setRunStatus("");
        }
    }

    const canRun =
        Boolean(data?.test_code) &&
        (language === "python" || language === "javascript" || serverTestRunnerEnabled);

    return (
        <div
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#050811]/80 backdrop-blur-sm p-4 rx-backdrop-in"
        >
            <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl rx-panel overflow-hidden rx-modal-in">
                <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 border-b border-slate-800/80 bg-[#080d1a]/75">
                    <div className="flex flex-wrap items-center gap-2">
                        <FlaskConical className="w-5 h-5 text-emerald-400" />
                        <h2 className="font-display text-base font-bold text-slate-100">Edge-Case Unit Tests</h2>
                        {data?.framework && (
                            <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/15 text-emerald-300">
                                {data.framework}
                            </span>
                        )}
                        {data && !loading && (
                            <span
                                className={`inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                                    data.syntax_valid
                                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                        : "bg-amber-500/15 text-amber-200 border-amber-500/30"
                                }`}
                            >
                                {data.syntax_valid ? (
                                    <CheckCircle2 className="w-3 h-3" />
                                ) : (
                                    <AlertTriangle className="w-3 h-3" />
                                )}
                                {data.syntax_valid ? "Syntax Verified" : `${data.syntax_issues} Syntax Issue(s)`}
                            </span>
                        )}
                    </div>
                    <button
                        onClick={onClose}
                        aria-label="Close modal"
                        className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition cursor-pointer"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                    {loading && <LoadingState variant="tests" className="py-10" />}

                    {error && (
                        <div className="p-3.5 rounded-xl bg-rose-950/35 border border-rose-500/40 text-rose-200 text-sm rx-fade-up">
                            {error}
                        </div>
                    )}

                    {data && !loading && (
                        <div className="space-y-4 rx-fade-up">
                            {data.edge_cases?.length > 0 && (
                                <div className="p-4 rounded-xl bg-[#09111f] border border-slate-800/90">
                                    <h3 className="text-[11px] font-mono font-semibold uppercase tracking-wider text-cyan-300 mb-2">
                                        Scenarios Covered
                                    </h3>
                                    <ul className="space-y-1 text-sm text-slate-200 list-disc list-inside">
                                        {data.edge_cases.map((item, idx) => (
                                            <li key={idx}>{item}</li>
                                        ))}
                                    </ul>
                                </div>
                            )}

                            {/* Live Test Execution Toolbar */}
                            <div className="p-3.5 rounded-xl border border-slate-800/90 bg-[#09111f] flex flex-wrap items-center justify-between gap-2">
                                <div className="text-xs text-slate-300">
                                    {language === "python"
                                        ? "Runs safely inside your browser (Pyodide WASM · 5s cap)"
                                        : language === "javascript"
                                            ? "Runs safely inside a disposable browser Web Worker (Jest/assert shim · 3s cap)"
                                            : serverTestRunnerEnabled
                                                ? "Runs inside isolated server runner (5s cap)"
                                                : "Server execution is disabled on public Render (browser runner supports Python & JavaScript)."}
                                </div>
                                <button
                                    onClick={handleRunTests}
                                    disabled={running || !canRun}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl rx-btn-emerald disabled:opacity-40 text-white text-xs font-medium cursor-pointer"
                                >
                                    {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                                    {running ? "Running..." : previousCode ? "Run Before vs. After" : "Run Tests"}
                                </button>
                            </div>

                            {runStatus && (
                                <LoadingState variant="tests" compact subtitle={runStatus} />
                            )}

                            {runError && (
                                <div className="p-3.5 rounded-xl bg-rose-950/35 border border-rose-500/40 text-rose-200 text-xs">
                                    {runError}
                                </div>
                            )}

                            {serverNotice && (
                                <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/35 text-amber-200 text-xs">
                                    {serverNotice}
                                </div>
                            )}

                            {(beforeResult || afterResult) && (
                                <div className="space-y-3 rx-fade-up">
                                    <div className="flex flex-wrap gap-2">
                                        {beforeResult && (
                                            <span
                                                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-semibold border ${
                                                    beforeResult.failed === 0
                                                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                                                        : "bg-rose-500/15 text-rose-300 border-rose-500/35"
                                                }`}
                                            >
                                                Before Fix: {beforeResult.passed} passed, {beforeResult.failed} failed ({beforeResult.duration_ms} ms)
                                            </span>
                                        )}
                                        {afterResult && (
                                            <span
                                                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-semibold border ${
                                                    afterResult.failed === 0
                                                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                                                        : "bg-rose-500/15 text-rose-300 border-rose-500/35"
                                                }`}
                                            >
                                                {beforeResult ? "After Fix" : "Result"}: {afterResult.passed} passed, {afterResult.failed} failed ({afterResult.duration_ms} ms)
                                            </span>
                                        )}
                                    </div>

                                    {afterResult?.tests?.length > 0 && (
                                        <div className="rounded-xl border border-slate-800/90 bg-[#09111f] divide-y divide-slate-800/60">
                                            {afterResult.tests.map((t, i) => (
                                                <div key={i} className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs">
                                                    <div className="flex items-center gap-2 font-mono text-slate-200">
                                                        {t.status === "passed" ? (
                                                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                                        ) : (
                                                            <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                                        )}
                                                        <span>{t.name}</span>
                                                    </div>
                                                    {t.error && (
                                                        <span className="text-[11px] font-mono text-rose-300 break-all">
                                                            {t.error}
                                                        </span>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            <div>
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                    <h3 className="text-[11px] font-mono font-semibold uppercase tracking-wider text-slate-400">
                                        Generated Test Code
                                    </h3>
                                    <div className="flex items-center gap-2">
                                        <button
                                            onClick={handleDownload}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0f172a] border border-slate-800 hover:border-cyan-500/40 text-slate-200 text-xs font-medium transition cursor-pointer"
                                        >
                                            <Download className="w-3.5 h-3.5" />
                                            {data.suggested_filename || "Download"}
                                        </button>
                                        <button
                                            onClick={handleCopy}
                                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#0f172a] border border-slate-800 hover:border-cyan-500/40 text-slate-200 text-xs font-medium transition cursor-pointer"
                                        >
                                            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                                            {copied ? "Copied!" : "Copy Code"}
                                        </button>
                                    </div>
                                </div>
                                <pre className="p-4 rounded-xl bg-[#050811] border border-slate-800/90 text-xs font-mono text-emerald-200 overflow-x-auto whitespace-pre">
                                    {data.test_code}
                                </pre>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
