import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  Code2,
  ShieldCheck,
  GitBranch,
  FolderGit2,
  Users,
  History,
  Download,
  FileText,
  FlaskConical,
  LogIn,
  LogOut,
  User,
  Menu,
  X,
  Cpu,
  Keyboard,
  Sun,
  Moon,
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
import BrandLogo from "./components/BrandLogo";
import LoadingState from "./components/LoadingState";
import SplashScreen from "./components/SplashScreen";
import PipelineStepper from "./components/PipelineStepper";
import CodeEditor from "./components/CodeEditor";
import ResultsPanel from "./components/ResultsPanel";
import QualityView from "./components/QualityView";
import HistoryView from "./components/HistoryView";
import AuthModal from "./components/AuthModal";
import UnitTestsModal from "./components/UnitTestsModal";
import ShortcutsModal from "./components/ShortcutsModal";
import BugChat from "./components/BugChat";

const DiagramStudio = lazy(() => import("./components/DiagramStudio"));
const RepoAnalyzerView = lazy(() => import("./components/RepoAnalyzerView"));
const ClassroomView = lazy(() => import("./components/ClassroomView"));

const SAMPLE_SNIPPETS = {
  python: "import os\n\ndef add(a, b):\n    x = 10\n    return a + c\n",
  javascript: "function greet(name {\n  console.log(name);\n}\n",
  java: 'public class Main {\n  public static void main(String[] args) {\n    System.out.println("Hello")\n  }\n}\n',
  cpp: '#include <iostream>\nint main() {\n    std::cout << "Hi"\n    return 0;\n}\n',
};

const NAV_ITEMS = [
  { id: "review", label: "Code Review", icon: Code2 },
  { id: "quality", label: "Code Quality", icon: ShieldCheck },
  { id: "diagrams", label: "Diagrams", icon: GitBranch },
  { id: "repo", label: "Repo Analyzer", icon: FolderGit2 },
  { id: "classroom", label: "Classroom", icon: Users },
  { id: "history", label: "History", icon: History },
];

export default function App() {
  const [activeTab, setActiveTab] = useState("review");
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("rx-theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
  const isLight = theme === "light";
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [health, setHealth] = useState(null);
  const [healthChecked, setHealthChecked] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [user, setUser] = useState(null);
  const [showAuth, setShowAuth] = useState(() =>
    typeof window !== "undefined" &&
    (window.location.hash.includes("type=recovery") ||
      window.location.search.includes("type=recovery"))
  );
  const [authMode, setAuthMode] = useState(() =>
    typeof window !== "undefined" &&
    (window.location.hash.includes("type=recovery") ||
      window.location.search.includes("type=recovery"))
      ? "reset"
      : "signin"
  );
  const [language, setLanguage] = useState("python");
  const [code, setCode] = useState(SAMPLE_SNIPPETS.python);
  const [fileName, setFileName] = useState("");
  const [mode, setMode] = useState("beginner");
  const [useAi, setUseAi] = useState(true);
  const [llmProvider, setLlmProvider] = useState("gemini");
  const [result, setResult] = useState(null);
  const [verifyResult, setVerifyResult] = useState(null);
  const [repoContext, setRepoContext] = useState(null);
  const [undoSnapshot, setUndoSnapshot] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [jumpTarget, setJumpTarget] = useState(null);
  const [chatResetKey, setChatResetKey] = useState(0);

  const [showTests, setShowTests] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [toast, setToast] = useState(null);
  const [testData, setTestData] = useState(null);
  const [testLoading, setTestLoading] = useState(false);
  const [testError, setTestError] = useState("");
  const [exporting, setExporting] = useState(false);
  const reviewRef = useRef(null);
  const toastTimerRef = useRef(null);

  function showToast(message, tone = "success") {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, tone });
    toastTimerRef.current = setTimeout(() => setToast(null), 3400);
  }

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("rx-theme", theme);
    } catch {
      // ignore storage restrictions
    }
  }, [theme]);

  useEffect(() => {
    fetchHealth()
      .then((h) => {
        setHealth(h);
        setHealthChecked(true);
      })
      .catch(() => {
        setHealth(null);
        setHealthChecked(true);
      });

    if (!supabase) return undefined;
    supabase.auth.getSession().then(({ data }) => setUser(data?.session?.user ?? null));
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (event === "PASSWORD_RECOVERY") {
        setAuthMode("reset");
        setShowAuth(true);
      }
    });
    return () => {
      listener?.subscription?.unsubscribe();
    };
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
    setRepoContext(null);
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
    setRepoContext(null);
    setUndoSnapshot(null);
    setError("");
    setChatResetKey((k) => k + 1);
  }

  async function handleReview() {
    setLoading(true);
    setError("");
    setVerifyResult(null);
    setRepoContext(null);
    setUndoSnapshot(null);
    try {
      const data = await submitCodeReview(language, code, mode, useAi, activeProvider);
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
      const verification = await verifyCodeFix(language, previousCode, fixedCode, previousResult?.review_id || null);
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
      showToast("Downloaded Markdown review report!");
    } else {
      exportPdfReport(result, code, deep, showToast);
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
  const engineWaking = !healthChecked && !health;
  const globalBusy = loading || verifying || testLoading;

  useEffect(() => {
    reviewRef.current = () => {
      if (activeTab === "review" && !loading && code.trim()) {
        handleReview();
      }
    };
  });

  useEffect(() => {
    const onShortcut = (e) => {
      if (showSplash) return;
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        reviewRef.current?.();
        return;
      }
      const target = e.target;
      const inEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable ||
          target.closest?.(".monaco-editor"));
      if (inEditable || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === "?") {
        e.preventDefault();
        setShowShortcuts((s) => !s);
      } else if (["1", "2", "3", "4", "5", "6"].includes(e.key)) {
        const item = NAV_ITEMS[Number(e.key) - 1];
        if (item) {
          setActiveTab(item.id);
          setMobileMenuOpen(false);
        }
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, [showSplash]);

  const sidebarContent = (
    <>
      <div>
        <div className="flex items-center justify-between px-1.5 mb-7">
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setShowSplash(true);
            }}
            title="Replay Prism X boot screen"
            className="text-left cursor-pointer focus:outline-none"
          >
            <BrandLogo size={36} variant="tile" showWordmark showTagline interactive light={isLight} />
          </button>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800/70 cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-2 mb-2 text-[10px] font-mono uppercase tracking-widest text-slate-500">
          Workspace
        </div>
        <nav className="space-y-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => switchTab(id)}
                className={`relative w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 cursor-pointer ${
                  active
                    ? "bg-blue-600/15 text-slate-50 border border-blue-500/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                    : "text-slate-400 border border-transparent hover:bg-slate-900/80 hover:text-slate-200"
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-gradient-to-b from-cyan-400 to-blue-500 shadow-[0_0_10px_rgba(34,211,238,0.85)]"
                  />
                )}
                <Icon className={`w-4 h-4 ${active ? "text-cyan-400" : "text-slate-500"}`} />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2.5">
        {user ? (
          <div className="px-3 py-2.5 rounded-xl bg-[#0b1120] border border-slate-800/90 space-y-2">
            <div className="flex items-center gap-2 text-xs text-slate-200 truncate">
              <User className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="truncate font-medium">{user.email}</span>
            </div>
            <button
              onClick={handleSignOut}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-300 text-xs font-medium transition cursor-pointer"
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
            className="rx-btn-primary w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-white text-xs font-semibold cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" /> Sign In (Save History)
          </button>
        )}

        <div className="px-3 py-2.5 rounded-xl bg-[#0b1120] border border-slate-800/90 space-y-2 text-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-300">
            <Cpu className="w-3.5 h-3.5 text-indigo-400" />
            <span>AI Backend</span>
          </div>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#050811] p-0.5 border border-slate-800 text-[11px]">
            <button
              onClick={() => setLlmProvider("gemini")}
              className={`px-2 py-1 rounded-md font-medium transition cursor-pointer ${
                activeProvider === "gemini"
                  ? "bg-indigo-600 text-white shadow-sm"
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
              className={`px-2 py-1 rounded-md font-medium transition ${
                activeProvider === "ollama"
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

        <div className="px-3 py-2.5 rounded-xl bg-[#0b1120] border border-slate-800/90 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                health
                  ? "bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.85)]"
                  : engineWaking
                    ? "bg-amber-400 animate-pulse"
                    : "bg-rose-400"
              }`}
            />
            <span className="text-slate-200 font-medium">
              {health
                ? "Analysis engine ready"
                : engineWaking
                  ? "Waking engine..."
                  : "Backend offline"}
            </span>
          </div>
          {health && (
            <div className="text-[11px] font-mono text-slate-400 mt-1 truncate" title={health.database}>
              DB: {health.database}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
          className="w-full inline-flex items-center justify-between px-3 py-2 rounded-xl border border-slate-800/80 bg-[#0b1120] hover:border-cyan-500/35 text-slate-300 text-xs transition cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            {isLight ? <Moon className="w-3.5 h-3.5 text-indigo-400" /> : <Sun className="w-3.5 h-3.5 text-amber-400" />}
            {isLight ? "Dark Mode" : "Light Paper Mode"}
          </span>
          <span className="font-mono text-[10px] uppercase text-slate-500">{theme}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            setShowShortcuts(true);
          }}
          className="w-full inline-flex items-center justify-between px-3 py-2 rounded-xl border border-slate-800/80 bg-[#0b1120] hover:border-cyan-500/35 text-slate-400 hover:text-slate-200 text-xs transition cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Keyboard className="w-3.5 h-3.5" /> Shortcuts
          </span>
          <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 text-slate-300">
            ?
          </kbd>
        </button>
      </div>
    </>
  );

  const tabMeta = {
    review: {
      lead: "Code Review",
      accent: "Studio",
      subtitle: "Detect → Explain → Fix → Verify with deterministic AST & compiler evidence.",
    },
    quality: {
      lead: "Code Quality &",
      accent: "Security",
      subtitle: "Composite A–F grading, Big-O complexity, OWASP taint flows, Bandit & smells.",
    },
    diagrams: {
      lead: "Visual Diagram",
      accent: "Studio",
      subtitle: "Smart 10-diagram selector with Mermaid SVG/PNG export and Pyodide loop tracing.",
    },
    repo: {
      lead: "Project & Repo",
      accent: "Analyzer",
      subtitle: "Multi-file ZIP or GitHub import with DFS circular-import detection & cross-file taint.",
    },
    classroom: {
      lead: "Classroom & Team",
      accent: "Heatmaps",
      subtitle: "Shared bug category × language heatmaps, grade distributions, and top class mistakes.",
    },
    history: {
      lead: "Review",
      accent: "History",
      subtitle: "Private per-user snapshots, recurring mistake analytics, and quality trends.",
    },
  }[activeTab];

  return (
    <div className="rx-app-bg min-h-screen flex flex-col md:flex-row text-slate-100">
      {/* Slim top prism activity rail while analyzing/verifying/generating tests */}
      {globalBusy && !showSplash && <div className="rx-top-rail" aria-hidden="true" />}

      {/* Signature Prism X Boot / Loading Screen */}
      {showSplash && (
        <SplashScreen
          health={health}
          healthChecked={healthChecked}
          theme={theme}
          onFinish={() => setShowSplash(false)}
        />
      )}

      {showAuth && (
        <AuthModal
          key={authMode}
          initialMode={authMode}
          onPasswordResetDone={() => {
            if (window.location.hash || window.location.search.includes("type=recovery")) {
              window.history.replaceState({}, document.title, window.location.pathname);
            }
          }}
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

      {showShortcuts && <ShortcutsModal onClose={() => setShowShortcuts(false)} />}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 right-5 z-[80] px-4 py-2.5 rounded-xl border text-xs font-medium shadow-2xl backdrop-blur-md rx-fade-up ${
            toast.tone === "error"
              ? "border-rose-500/45 bg-rose-950/90 text-rose-100"
              : "border-emerald-500/45 bg-[#081512]/95 text-emerald-100"
          }`}
        >
          {toast.message}
        </div>
      )}

      {/* Mobile Top Navbar */}
      <div className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 border-b border-slate-800/80 bg-[#080d1a]/92 backdrop-blur-md">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation"
            className="p-1.5 rounded-lg border border-slate-800 bg-slate-900 text-slate-200 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
          <BrandLogo size={26} variant="tile" showWordmark light={isLight} />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            aria-label={isLight ? "Switch to dark mode" : "Switch to light mode"}
            className="p-1.5 rounded-lg border border-slate-800 bg-slate-900 text-slate-200 cursor-pointer"
          >
            {isLight ? <Moon className="w-4 h-4 text-indigo-400" /> : <Sun className="w-4 h-4 text-amber-400" />}
          </button>
          <span
            className={`w-2 h-2 rounded-full ${
              health ? "bg-emerald-400" : engineWaking ? "bg-amber-400 animate-pulse" : "bg-rose-400"
            }`}
            title={health ? "Analysis engine ready" : engineWaking ? "Waking engine" : "Backend offline"}
          />
          {user ? (
            <button
              onClick={handleSignOut}
              className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-200 text-xs font-medium cursor-pointer"
            >
              Sign Out
            </button>
          ) : (
            <button
              onClick={() => {
                setAuthMode("signin");
                setShowAuth(true);
              }}
              className="rx-btn-primary px-2.5 py-1 rounded-lg text-white text-xs font-medium cursor-pointer"
            >
              Sign In
            </button>
          )}
        </div>
      </div>

      {/* Mobile Slide-Out Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden fixed inset-0 z-40 flex rx-backdrop-in">
          <div onClick={() => setMobileMenuOpen(false)} className="fixed inset-0 bg-black/70 backdrop-blur-xs" />
          <aside className="relative z-50 w-68 max-w-[82vw] h-full border-r border-slate-800/90 bg-[#080d1a] flex flex-col justify-between p-4">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Desktop Left Sidebar */}
      <aside className="hidden md:flex md:sticky md:top-0 md:h-screen md:overflow-y-auto w-64 shrink-0 border-r border-slate-800/70 bg-[#080d1a]/92 backdrop-blur-md flex-col justify-between p-4">
        {sidebarContent}
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 overflow-y-auto">
        {engineWaking && !showSplash && (
          <div className="mb-4 rx-fade-up">
            <LoadingState
              variant="splash"
              compact
              subtitle="Waking Render cloud analysis engine (free tier cold start)..."
            />
          </div>
        )}

        <header className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-50">
              {tabMeta.lead} <span className="rx-text-prism">{tabMeta.accent}</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">{tabMeta.subtitle}</p>
          </div>

          {activeTab === "review" && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-800 bg-[#0b1120] p-0.5 text-xs">
                <button
                  onClick={() => setMode("beginner")}
                  className={`px-2.5 py-1.5 rounded-md font-medium transition cursor-pointer ${
                    mode === "beginner"
                      ? "bg-blue-600 text-white shadow-sm"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Beginner
                </button>
                <button
                  onClick={() => setMode("developer")}
                  className={`px-2.5 py-1.5 rounded-md font-medium transition cursor-pointer ${
                    mode === "developer"
                      ? "bg-blue-600 text-white shadow-sm"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Developer
                </button>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-300 bg-[#0b1120] border border-slate-800 px-2.5 py-1.5 rounded-lg cursor-pointer hover:border-slate-700 transition">
                <input
                  type="checkbox"
                  checked={useAi}
                  onChange={(e) => setUseAi(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span>AI</span>
              </label>

              <button
                onClick={handleGenerateTests}
                disabled={!code.trim()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 text-emerald-200 text-xs font-medium transition cursor-pointer"
              >
                <FlaskConical className="w-3.5 h-3.5" /> Tests
              </button>

              {result && (
                <>
                  <button
                    onClick={() => handleExport("md")}
                    disabled={exporting}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800/90 hover:bg-slate-700 disabled:opacity-50 text-slate-100 text-xs font-medium transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> .MD
                  </button>
                  <button
                    onClick={() => handleExport("pdf")}
                    disabled={exporting}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-50 text-cyan-200 text-xs font-medium transition cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" /> PDF
                  </button>
                </>
              )}
            </div>
          )}
        </header>

        <div key={activeTab} className="rx-view-enter">
          {activeTab === "review" && (
            <>
              <PipelineStepper
                loading={loading}
                verifying={verifying}
                useAi={useAi}
                result={result}
                verifyResult={verifyResult}
              />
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
                  theme={theme}
                />
                <ResultsPanel
                  result={result}
                  verifyResult={verifyResult}
                  repoContext={repoContext}
                  originalCode={code}
                  error={error}
                  loading={loading}
                  verifying={verifying}
                  canUndo={Boolean(undoSnapshot)}
                  onRestoreOriginal={handleRestoreOriginal}
                  onOpenQuality={() => switchTab("quality")}
                  onSelectLine={(line) => setJumpTarget({ line, ts: Date.now() })}
                  onApplyAndVerify={handleApplyAndVerify}
                  isSignedIn={Boolean(user)}
                  theme={theme}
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
              theme={theme}
              onLoadSecurityDemo={(demoCode) => {
                setLanguage("python");
                setCode(demoCode);
                setFileName("security_demo.py");
                setResult(null);
                setVerifyResult(null);
                setRepoContext(null);
                setUndoSnapshot(null);
                setError("");
                setChatResetKey((k) => k + 1);
              }}
            />
          )}

          {activeTab === "diagrams" && (
            <Suspense fallback={<LoadingState variant="diagrams" className="rx-panel rounded-2xl" />}>
              <DiagramStudio
                language={language}
                code={code}
                provider={activeProvider}
                theme={theme}
                onLoadLoopDemo={(demoCode) => {
                  setLanguage("python");
                  setCode(demoCode);
                  setFileName("loop_demo.py");
                  setResult(null);
                  setVerifyResult(null);
                  setRepoContext(null);
                  setUndoSnapshot(null);
                  setError("");
                  setChatResetKey((k) => k + 1);
                }}
              />
            </Suspense>
          )}

          {activeTab === "repo" && (
            <Suspense fallback={<LoadingState variant="repo" className="rx-panel rounded-2xl" />}>
              <RepoAnalyzerView
                onNotify={showToast}
                theme={theme}
                onOpenFile={(lang, content, path, findings, meta) => {
                  setLanguage(lang);
                  setCode(content);
                  setFileName(path);
                  setVerifyResult(null);
                  setRepoContext(meta || null);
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

          {activeTab === "classroom" && (
            <Suspense fallback={<LoadingState variant="repo" className="rx-panel rounded-2xl" />}>
              <ClassroomView
                user={user}
                language={language}
                code={code}
                onOpenAuth={() => {
                  setAuthMode("signin");
                  setShowAuth(true);
                }}
                onNotify={showToast}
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
                setRepoContext(null);
                setUndoSnapshot(null);
                setError("");
                setChatResetKey((k) => k + 1);
                setActiveTab("review");
              }}
            />
          )}
        </div>
      </main>
    </div>
  );
}
