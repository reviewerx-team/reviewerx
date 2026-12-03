import { useEffect, useRef } from "react";
import Editor from "@monaco-editor/react";
import { Play, Loader2, Trash2 } from "lucide-react";

const LANGUAGES = [
    { id: "python", label: "Python" },
    { id: "javascript", label: "JavaScript" },
    { id: "java", label: "Java" },
    { id: "cpp", label: "C++" },
];

export default function CodeEditor({
    language,
    onLanguageChange,
    code,
    onCodeChange,
    findings,
    jumpTarget,
    loading,
    onReview,
}) {
    const editorRef = useRef(null);
    const monacoRef = useRef(null);

    function handleMount(editor, monaco) {
        editorRef.current = editor;
        monacoRef.current = monaco;
    }

    // Draw inline red/amber squiggly underlines inside Monaco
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

    // Jump cursor to line when user clicks a finding card
    useEffect(() => {
        if (!jumpTarget?.line || !editorRef.current) return;
        editorRef.current.revealLineInCenter(jumpTarget.line);
        editorRef.current.setPosition({ lineNumber: jumpTarget.line, column: 1 });
        editorRef.current.focus();
    }, [jumpTarget]);

    const lineCount = code ? code.split("\n").length : 0;

    return (
        <div className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/90 overflow-hidden h-[560px]">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900">
                <span className="text-sm font-semibold text-slate-200">Code Editor</span>
                <div className="flex items-center gap-2">
                    <select
                        value={language}
                        onChange={(e) => onLanguageChange(e.target.value)}
                        className="bg-slate-800 text-slate-100 text-sm rounded-lg px-3 py-1.5 border border-slate-700 focus:outline-none focus:border-blue-500"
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
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition"
                    >
                        <Trash2 className="w-4 h-4" />
                    </button>
                </div>
            </div>

            <div className="flex-1">
                <Editor
                    height="100%"
                    language={language}
                    value={code}
                    theme="vs-dark"
                    onChange={(val) => onCodeChange(val ?? "")}
                    onMount={handleMount}
                    options={{
                        minimap: { enabled: false },
                        fontSize: 14,
                        lineNumbers: "on",
                        scrollBeyondLastLine: false,
                        automaticLayout: true,
                        padding: { top: 12 },
                    }}
                />
            </div>

            <div className="flex items-center justify-between px-4 py-3 border-t border-slate-800 bg-slate-900">
                <span className="text-xs text-slate-400">
                    {lineCount} lines · {language}
                </span>
                <button
                    onClick={onReview}
                    disabled={loading || !code.trim()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-medium transition cursor-pointer"
                >
                    {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                    {loading ? "Analyzing..." : "Review Code"}
                </button>
            </div>
        </div>
    );
}