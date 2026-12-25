import { lazy, Suspense, useEffect, useState } from "react";
import {
  Code2,
  ShieldCheck,
  GitBranch,
  FolderGit2,
  History,
  Sparkles,
  Download,
  FileText,
  FlaskConical,
  LogIn,
  LogOut,
  User,
  Menu,
  X,
  Cpu,
} from "lucide-react";
import {
  fetchHealth,
  fetchDeepAnalysis,
  submitCodeReview,
  verifyCodeFix,
  generateUnitTests,
} from "./api/client";
import { supabase } from "./api/supabase";
import { downloadMarkdownReport, exportPdfReport } from "./utils/exportReport";
import CodeEditor from "./components/CodeEditor";
import ResultsPanel from "./components/ResultsPanel";
import QualityView from "./components/QualityView";
import HistoryView from "./components/HistoryView";
import AuthModal from "./components/AuthModal";
import UnitTestsModal from "./components/UnitTestsModal";
import BugChat from "./components/BugChat";

const DiagramStudio = lazy(() => import("./components/DiagramStudio"));
const RepoAnalyzerView = lazy(() => import("./components/RepoAnalyzerView"));

const SAMPLE_SNIPPETS = {
  python: "import os\n\ndef add(a, b):\n    x = 10\n    return a + c\n",
  javascript: "function greet(name {\n  console.log(name);\n}\n",
  java: 'public class Main {\n  public static void main(String[] args) {\n    System.out.println("Hello")\n  }\n}\n',
  cpp: '#include <iostream>\nint main() {\n    std::cout << "Hi"\n    return 0;\n}\n',
};

export default function App() {
  const [activeTab, setActiveTab] = useState("review");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [health, setHealth] = useState(null);
  const [user, setUser] = useState(null);
  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] = useState("signin");
  const [language, setLanguage] = useState("python");
  const [code, setCode] = useState(SAMPLE_SNIPPETS.python);
  const [fileName, setFileName] = useState("");
  const [mode, setMode] = useState("beginner");
  const [useAi, setUseAi] = useState(true);
  const [llmProvider, setLlmProvider] = useState("gemini");
  const [result, setResult] = useState(null);
  const [verifyResult, setVerifyResult] = useState(null);
  const [undoSnapshot, setUndoSnapshot] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [jumpTarget, setJumpTarget] = useState(null);
  const [chatResetKey, setChatResetKey] = useState(0);

  const [showTests, setShowTests] = useState(false);
  const [testData, setTestData] = useState(null);
  const [testLoading, setTestLoading] = useState(false);
  const [testError, setTestError] = useState("");
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    fetchHealth().then(setHealth).catch(() => setHealth(null));

    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setUser(data?.session?.user ?? null));
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (event === "PASSWORD_RECOVERY") {
        setAuthMode("reset");
        setShowAuth(true);
      }
    });
    return () => listener?.subscription?.unsubscribe();
  }, []);

  async function handleSignOut() {
    if (supabase) await supabase.auth.signOut();
    setMobileMenuOpen(false);
  }

  function switchTab(tab) {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  }

  function handleLanguageChange(newLang) {
    setLanguage(newLang);
    setCode(SAMPLE_SNIPPETS[newLang]);
    setFileName("");
    setResult(null);
    setVerifyResult(null);
    setUndoSnapshot(null);
    setError("");
    setChatResetKey((k) => k + 1);
  }

  function handleFileUpload(detectedLang, fileContent, uploadedName) {
    setLanguage(detectedLang);
    setCode(fileContent);
    setFileName(uploadedName);
    setResult(null);
    setVerifyResult(null);
    setUndoSnapshot(null);
    setError("");
    setChatResetKey((k) => k + 1);
  }

  async function handleReview() {
    setLoading(true);
    setError("");
    setVerifyResult(null);
    setUndoSnapshot(null);
    try {
      const data = await submitCodeReview(
        language,
        code,
        mode,
        useAi,
        activeProvider
      );
      setResult(data);
    } catch (err) {
      setError(err.message);
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  async function handleApplyAndVerify(fixedCode) {
    const previousCode = code;
    const previousResult = result;
    setVerifying(true);
    setError("");
    try {
      const verification = await verifyCodeFix(language, previousCode, fixedCode);
      setUndoSnapshot({ code: previousCode, result: previousResult });
      setCode(fixedCode);
      setVerifyResult(verification);
      setResult({
        language,
        error_count: verification.new_error_count,
        warning_count: verification.findings.filter((f) => f.severity === "warning").length,
        total_findings: verification.new_findings_count,
        findings: verification.findings,
        ai_enabled: false,
        ai_summary: null,
        fixed_code: null,
        disclaimer:
          "Findings are based on parser, compiler, or static-analysis evidence. A clean result does not prove logical correctness.",
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setVerifying(false);
    }
  }

  function handleRestoreOriginal() {
    if (!undoSnapshot) return;
    setCode(undoSnapshot.code);
    setResult(undoSnapshot.result);
    setVerifyResult(null);
    setUndoSnapshot(null);
  }

  async function handleExport(format) {
    if (!result || exporting) return;
    setExporting(true);
    let deep;
    try {
      deep = await fetchDeepAnalysis(language, code);
    } catch {
      deep = null;
    } finally {
      setExporting(false);
    }
    if (format === "md") {
      downloadMarkdownReport(result, code, deep);
    } else {
      exportPdfReport(result, code, deep);
    }
  }

  async function handleGenerateTests() {
    setShowTests(true);
    setTestLoading(true);
    setTestError("");
    setTestData(null);
    try {
      const res = await generateUnitTests(language, code, activeProvider);
      if (!res.success) throw new Error(res.error || "Could not generate tests.");
      setTestData(res);
    } catch (err) {
      setTestError(err.message);
    } finally {
      setTestLoading(false);
    }
  }

  const ollamaAvailable = Boolean(health?.ollama_configured);
  const activeProvider = llmProvider === "ollama" && ollamaAvailable ? "ollama" : "gemini";

  const sidebarContent = (
    <>
      <div>
        <div className="flex items-center justify-between px-2 mb-8">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-blue-400" />
            <div>
              <div className="font-bold text-base tracking-tight">ReviewerX</div>
              <div className="text-[11px] text-slate-400">Evidence-first code review</div>
            </div>
          </div>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="md:hidden p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="space-y-1">
          <button
            onClick={() => switchTab("review")}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition cursor-pointer ${activeTab === "review"
                ? "bg-blue-600/20 text-blue-300 border border-blue-500/30"
                : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
              }`}
          >
            <Code2 className="w-4 h-4" /> Code Review
          </button>
          <button
            onClick={() => switchTab("quality")}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition cursor-pointer ${activeTab === "quality"
                ? "bg-blue-600/20 text-blue-300 border border-blue-500/30"
                : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
              }`}
          >
            <ShieldCheck className="w-4 h-4" /> Code Quality
          </button>
          <button
            onClick={() => switchTab("diagrams")}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition cursor-pointer ${activeTab === "diagrams"
                ? "bg-blue-600/20 text-blue-300 border border-blue-500/30"
                : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
              }`}
          >
            <GitBranch className="w-4 h-4" /> Diagrams
          </button>
          <button
            onClick={() => switchTab("repo")}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition cursor-pointer ${activeTab === "repo"
                ? "bg-blue-600/20 text-blue-300 border border-blue-500/30"
                : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
              }`}
          >
            <FolderGit2 className="w-4 h-4" /> Repo Analyzer
          </button>
          <button
            onClick={() => switchTab("history")}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition cursor-pointer ${activeTab === "history"
                ? "bg-blue-600/20 text-blue-300 border border-blue-500/30"
                : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
              }`}
          >
            <History className="w-4 h-4" /> History
          </button>
        </nav>
      </div>

      <div className="space-y-2.5">
        {user ? (
          <div className="px-2.5 py-2.5 rounded-lg bg-slate-900/90 border border-slate-800 space-y-2">
            <div className="flex items-center gap-2 text-xs text-slate-200 truncate">
              <User className="w-3.5 h-3.5 text-blue-400 shrink-0" />
              <span className="truncate">{user.email}</span>
            </div>
            <button
              onClick={handleSignOut}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        ) : (
          <button
            onClick={() => {
              setMobileMenuOpen(false);
              setAuthMode("signin");
              setShowAuth(true);
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" /> Sign In (Save History)
          </button>
        )}

        <div className="px-2.5 py-2.5 rounded-lg bg-slate-900/90 border border-slate-800 space-y-2 text-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
            <Cpu className="w-3.5 h-3.5 text-indigo-400" />
            <span>AI Backend</span>
          </div>
          <div className="grid grid-cols-2 gap-1 rounded-md bg-slate-950 p-0.5 border border-slate-800 text-[11px]">
            <button
              onClick={() => setLlmProvider("gemini")}
              className={`px-2 py-1 rounded font-medium transition cursor-pointer ${activeProvider === "gemini"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
                }`}
            >
              Gemini
            </button>
            <button
              onClick={() => ollamaAvailable && setLlmProvider("ollama")}
              disabled={!ollamaAvailable}
              title={
                ollamaAvailable
                  ? `Use local Ollama (${health?.llm_provider?.ollama_model || "local"})`
                  : "Configure OLLAMA_BASE_URL on backend for offline lab mode"
              }
              className={`px-2 py-1 rounded font-medium transition ${activeProvider === "ollama"
                  ? "bg-emerald-600 text-white cursor-pointer"
                  : ollamaAvailable
                    ? "text-slate-400 hover:text-slate-200 cursor-pointer"
                    : "text-slate-600 cursor-not-allowed"
                }`}
            >
              Ollama
            </button>
          </div>
        </div>

        <div className="px-2 py-2.5 rounded-lg bg-slate-900/90 border border-slate-800 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${health ? "bg-emerald-400" : "bg-red-400"
                }`}
            />
            <span className="text-slate-300">
              {health ? "Analysis engine ready" : "Backend offline"}
            </span>
          </div>
          {health && (
            <div className="text-[11px] text-slate-400 mt-1 truncate">
              DB: {health.database}
            </div>
          )}
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#0b1120] text-slate-100">
      {showAuth && (
        <AuthModal
          initialMode={authMode}
          onClose={() => {
            setShowAuth(false);
            setAuthMode("signin");
          }}
        />
      )}
      {showTests && (
        <UnitTestsModal
          language={language}
          code={code}
          previousCode={undoSnapshot?.code || null}
          serverTestRunnerEnabled={Boolean(health?.server_test_runner_enabled)}
          data={testData}
          loading={testLoading}
          error={testError}
          onClose={() => setShowTests(false)}
        />
      )}

      {/* Mobile Top Navbar */}
      <div className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-950/95 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation"
            className="p-1.5 rounded-lg border border-slate-800 bg-slate-900 text-slate-200 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <Sparkles className="w-4 h-4 text-blue-400" />
          <span className="font-bold text-base tracking-tight">ReviewerX</span>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${health ? "bg-emerald-400" : "bg-red-400"}`}
            title={health ? "Analysis engine ready" : "Backend offline"}
          />
          {user ? (
            <button
              onClick={handleSignOut}
              className="px-2.5 py-1 rounded-md bg-slate-800 text-slate-200 text-xs font-medium cursor-pointer"
            >
              Sign Out
            </button>
          ) : (
            <button
              onClick={() => {
                setAuthMode("signin");
                setShowAuth(true);
              }}
              className="px-2.5 py-1 rounded-md bg-blue-600 text-white text-xs font-medium cursor-pointer"
            >
              Sign In
            </button>
          )}
        </div>
      </div>

      {/* Mobile Slide-Out Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-40 flex">
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-black/70"
          />
          <aside className="relative z-50 w-64 max-w-[80vw] h-full border-r border-slate-800 bg-slate-950 flex flex-col justify-between p-4">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex w-60 shrink-0 border-r border-slate-800/80 bg-slate-950/70 flex-col justify-between p-4">
        {sidebarContent}
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 overflow-y-auto">
        <header className="mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              {activeTab === "review"
                ? "Code Review Studio"
                : activeTab === "quality"
                  ? "Code Quality & Security"
                  : activeTab === "diagrams"
                    ? "Visual Diagram Studio"
                    : activeTab === "repo"
                      ? "Project & Repo Analyzer"
                      : "Review History"}
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Detect → Explain → Fix → Verify with evidence-backed diagnostics.
            </p>
          </div>

          {activeTab === "review" && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-xs">
                <button
                  onClick={() => setMode("beginner")}
                  className={`px-2.5 py-1.5 rounded-md font-medium transition cursor-pointer ${mode === "beginner"
                      ? "bg-blue-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                    }`}
                >
                  Beginner
                </button>
                <button
                  onClick={() => setMode("developer")}
                  className={`px-2.5 py-1.5 rounded-md font-medium transition cursor-pointer ${mode === "developer"
                      ? "bg-blue-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                    }`}
                >
                  Developer
                </button>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-300 bg-slate-900 border border-slate-800 px-2.5 py-1.5 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={useAi}
                  onChange={(e) => setUseAi(e.target.checked)}
                  className="accent-blue-500"
                />
                <span>AI</span>
              </label>

              <button
                onClick={handleGenerateTests}
                disabled={!code.trim()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-600/20 hover:bg-emerald-600/30 disabled:opacity-50 text-emerald-200 text-xs font-medium transition cursor-pointer"
              >
                <FlaskConical className="w-3.5 h-3.5" /> Tests
              </button>

              {result && (
                <>
                  <button
                    onClick={() => handleExport("md")}
                    disabled={exporting}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-100 text-xs font-medium transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> .MD
                  </button>
                  <button
                    onClick={() => handleExport("pdf")}
                    disabled={exporting}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-blue-500/40 bg-blue-600/20 hover:bg-blue-600/30 disabled:opacity-50 text-blue-200 text-xs font-medium transition cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" /> PDF
                  </button>
                </>
              )}
            </div>
          )}
        </header>

        {activeTab === "review" && (
          <>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
              <CodeEditor
                language={language}
                onLanguageChange={handleLanguageChange}
                code={code}
                onCodeChange={setCode}
                onFileUpload={handleFileUpload}
                fileName={fileName}
                findings={result?.findings}
                jumpTarget={jumpTarget}
                loading={loading}
                onReview={handleReview}
              />
              <ResultsPanel
                result={result}
                verifyResult={verifyResult}
                originalCode={code}
                error={error}
                loading={loading}
                verifying={verifying}
                canUndo={Boolean(undoSnapshot)}
                onRestoreOriginal={handleRestoreOriginal}
                onSelectLine={(line) => setJumpTarget({ line, ts: Date.now() })}
                onApplyAndVerify={handleApplyAndVerify}
              />
            </div>
            <BugChat
              language={language}
              code={code}
              findings={result?.findings}
              mode={mode}
              resetKey={chatResetKey}
              provider={activeProvider}
            />
          </>
        )}

        {activeTab === "quality" && (
          <QualityView
            language={language}
            code={code}
            onLoadSecurityDemo={(demoCode) => {
              setLanguage("python");
              setCode(demoCode);
              setFileName("security_demo.py");
            }}
          />
        )}

        {activeTab === "diagrams" && (
          <Suspense
            fallback={
              <div className="p-8 rounded-xl border border-slate-800 bg-slate-900/80 text-center text-xs text-slate-400">
                Loading Visual Diagram Studio...
              </div>
            }
          >
            <DiagramStudio
              language={language}
              code={code}
              provider={activeProvider}
              onLoadLoopDemo={(demoCode) => {
                setLanguage("python");
                setCode(demoCode);
                setFileName("loop_demo.py");
                setResult(null);
                setVerifyResult(null);
                setUndoSnapshot(null);
              }}
            />
          </Suspense>
        )}

        {activeTab === "repo" && (
          <Suspense
            fallback={
              <div className="p-8 rounded-xl border border-slate-800 bg-slate-900/80 text-center text-xs text-slate-400">
                Loading Repo Analyzer...
              </div>
            }
          >
            <RepoAnalyzerView
              onOpenFile={(lang, content, path, findings) => {
                setLanguage(lang);
                setCode(content);
                setFileName(path);
                setVerifyResult(null);
                setUndoSnapshot(null);
                setError("");
                setChatResetKey((k) => k + 1);
                setResult({
                  language: lang,
                  error_count: (findings || []).filter((f) => f.severity === "error").length,
                  warning_count: (findings || []).filter((f) => f.severity === "warning").length,
                  total_findings: (findings || []).length,
                  findings: findings || [],
                  ai_enabled: false,
                  ai_summary: null,
                  fixed_code: null,
                  disclaimer:
                    "Pre-loaded from Repo Analyzer static scan. Run Review Code for AI explanations and fixes.",
                });
                setActiveTab("review");
              }}
            />
          </Suspense>
        )}

        {activeTab === "history" && (
          <HistoryView
            user={user}
            onOpenAuth={() => {
              setAuthMode("signin");
              setShowAuth(true);
            }}
            onLoadReview={(savedLang, savedCode) => {
              setLanguage(savedLang);
              setCode(savedCode);
              setFileName("");
              setResult(null);
              setVerifyResult(null);
              setUndoSnapshot(null);
              setChatResetKey((k) => k + 1);
              setActiveTab("review");
            }}
          />
        )}
      </main>
    </div>
  );
}