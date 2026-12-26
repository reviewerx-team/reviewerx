import { useEffect, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import { Play, Loader2, Trash2, Upload } from "lucide-react";

const LANGUAGES = [
    { id: "python", label: "Python" },
    { id: "javascript", label: "JavaScript" },
    { id: "java", label: "Java" },
    { id: "cpp", label: "C++" },
];

const EXT_TO_LANG = {
    py: "python",
    js: "javascript",
    mjs: "javascript",
    jsx: "javascript",
    java: "java",
    cpp: "cpp",
    cc: "cpp",
    cxx: "cpp",
    h: "cpp",
    hpp: "cpp",
};

export default function CodeEditor({
    language,
    onLanguageChange,
    code,
    onCodeChange,
    onFileUpload,
    fileName,
    findings,
    jumpTarget,
    loading,
    onReview,
}) {
    const editorRef = useRef(null);
    const monacoRef = useRef(null);
    const fileInputRef = useRef(null);
    const [dragging, setDragging] = useState(false);

    function handleMount(editor, monaco) {
        editorRef.current = editor;
        monacoRef.current = monaco;
    }

    function processFile(file) {
        if (!file) return;
        const ext = file.name.split(".").pop()?.toLowerCase() || "";
        const detectedLang = EXT_TO_LANG[ext] || language;
        const reader = new FileReader();
        reader.onload = (e) => {
            const content = String(e.target?.result ?? "");
            onFileUpload(detectedLang, content, file.name);
        };
        reader.readAsText(file);
    }

    function handleDrop(e) {
        e.preventDefault();
        setDragging(false);
        const file = e.dataTransfer?.files?.[0];
        processFile(file);
    }

    useEffect(() => {
        if (!editorRef.current || !monacoRef.current) return;
        const model = editorRef.current.getModel();
        if (!model) return;

        const monaco = monacoRef.current;
        const markers = (findings || [])
            .filter((f) => f.line && f.line > 0)
            .map((f) => ({
                startLineNumber: f.line,
                endLineNumber: f.line,
                startColumn: f.column || 1,
                endColumn: model.getLineMaxColumn(Math.min(f.line, model.getLineCount())),
                message: `[${f.tool}] ${f.message}`,
                severity:
                    f.severity === "error"
                        ? monaco.MarkerSeverity.Error
                        : f.severity === "warning"
                            ? monaco.MarkerSeverity.Warning
                            : monaco.MarkerSeverity.Info,
            }));

        monaco.editor.setModelMarkers(model, "reviewerx", markers);
    }, [findings, code]);

    useEffect(() => {
        if (!jumpTarget?.line || !editorRef.current) return;
        const model = editorRef.current.getModel();
        const maxLine = model ? model.getLineCount() : jumpTarget.line;
        const targetLine = Math.max(1, Math.min(jumpTarget.line, maxLine));
        editorRef.current.revealLineInCenter(targetLine);
        editorRef.current.setPosition({ lineNumber: targetLine, column: 1 });
        editorRef.current.focus();
    }, [jumpTarget]);

    const lineCount = code ? code.split("\n").length : 0;

    return (
        <div
            onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            className={`rx-panel relative flex flex-col rounded-2xl overflow-hidden h-[380px] sm:h-[460px] lg:h-[560px] transition ${dragging ? "!border-cyan-400 ring-2 ring-cyan-500/40" : ""
                }`}
        >
            {dragging && (
                <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#050811]/90 backdrop-blur-sm pointer-events-none rx-fade-up">
                    <div className="text-center space-y-2">
                        <Upload className="w-9 h-9 text-cyan-400 mx-auto" />
                        <p className="text-sm font-display font-semibold text-cyan-200">
                            Drop .py, .js, .java, or .cpp file to review
                        </p>
                    </div>
                </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-3 border-b border-slate-800/80 bg-[#0b1120]/90">
                <div className="flex items-center gap-2 min-w-0">
                    <span className="font-display text-sm font-semibold text-slate-100">Code Editor</span>
                    {fileName && (
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 truncate max-w-[120px] sm:max-w-[160px]">
                            {fileName}
                        </span>
                    )}
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2">
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".py,.js,.mjs,.jsx,.java,.cpp,.cc,.cxx,.h,.hpp"
                        onChange={(e) => {
                            processFile(e.target.files?.[0]);
                            e.target.value = "";
                        }}
                        className="hidden"
                    />
                    <button
                        onClick={() => fileInputRef.current?.click()}
                        title="Upload source file"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition cursor-pointer"
                    >
                        <Upload className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Upload</span>
                    </button>

                    <select
                        value={language}
                        onChange={(e) => onLanguageChange(e.target.value)}
                        className="bg-slate-800 text-slate-100 text-xs sm:text-sm rounded-lg px-2.5 sm:px-3 py-1.5 border border-slate-700 focus:outline-none focus:border-blue-500"
                    >
                        {LANGUAGES.map((lang) => (
                            <option key={lang.id} value={lang.id}>
                                {lang.label}
                            </option>
                        ))}
                    </select>

                    <button
                        onClick={() => onCodeChange("")}
                        title="Clear editor"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition cursor-pointer"
                    >
                        <Trash2 className="w-4 h-4" />
                    </button>
                </div>
            </div>

            <div className="flex-1 min-h-0 bg-[#09111f]">
                <Editor
                    height="100%"
                    language={language}
                    value={code}
                    theme="vs-dark"
                    onChange={(val) => onCodeChange(val ?? "")}
                    onMount={handleMount}
                    options={{
                        minimap: { enabled: false },
                        fontSize: 13,
                        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                        lineNumbers: "on",
                        scrollBeyondLastLine: false,
                        automaticLayout: true,
                        wordWrap: "on",
                        padding: { top: 12 },
                    }}
                />
            </div>

            {loading && <div className="rx-scan-bar h-[2px] w-full bg-slate-800" />}

            <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-3 border-t border-slate-800/80 bg-[#0b1120]/90">
                <span className="text-xs font-mono text-slate-400 truncate">
                    {lineCount} lines · {language}
                    <span className="hidden sm:inline font-sans"> · Drag &amp; drop supported</span>
                </span>
                <button
                    onClick={onReview}
                    disabled={loading || !code.trim()}
                    className="rx-btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-xl disabled:opacity-50 text-white text-xs sm:text-sm font-semibold shrink-0 cursor-pointer"
                >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                    {loading ? "Analyzing..." : "Review Code"}
                </button>
            </div>
        </div>
    );
}