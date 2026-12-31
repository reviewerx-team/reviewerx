import { useCallback, useEffect, useState } from "react";
import {
  Users,
  Plus,
  KeyRound,
  Copy,
  Check,
  Send,
  Sparkles,
  Loader2,
  AlertTriangle,
  Flame,
  BarChart3,
} from "lucide-react";
import {
  createClassroom,
  fetchClassroomHeatmap,
  fetchClassrooms,
  joinClassroom,
  submitToClassroom,
} from "../api/client";
import LoadingState from "./LoadingState";

const DEMO_HEATMAP = {
  is_demo: true,
  classroom: {
    id: "demo",
    name: "CS-301 Software Lab (Sample Data)",
    join_code: "DEMO2026",
    role: "owner",
    member_count: 18,
  },
  summary: {
    total_submissions: 42,
    active_students: 18,
    total_errors: 54,
    total_warnings: 67,
    avg_score: 76.4,
    by_language: { python: 16, javascript: 10, java: 9, cpp: 7 },
  },
  languages: ["python", "javascript", "java", "cpp"],
  max_cell: 12,
  heatmap_rows: [
    { category: "syntax_error", label: "Syntax Error", counts: { python: 5, javascript: 6, java: 7, cpp: 8 }, total: 26 },
    { category: "undefined_name", label: "Undefined / Scope", counts: { python: 9, javascript: 3, java: 6, cpp: 5 }, total: 23 },
    { category: "type_error", label: "Type / Return", counts: { python: 2, javascript: 1, java: 8, cpp: 6 }, total: 17 },
    { category: "security", label: "Security / OWASP", counts: { python: 12, javascript: 5, java: 4, cpp: 3 }, total: 24 },
    { category: "code_smell", label: "Code Smell", counts: { python: 7, javascript: 4, java: 3, cpp: 2 }, total: 16 },
    { category: "logic_warning", label: "Logic / Dead Code", counts: { python: 4, javascript: 3, java: 2, cpp: 1 }, total: 10 },
    { category: "style_warning", label: "Style / Lint", counts: { python: 6, javascript: 2, java: 1, cpp: 2 }, total: 11 },
  ],
  grade_distribution: { A: 11, B: 14, C: 9, D: 5, F: 3 },
  top_mistakes: [
    { category: "Security / OWASP", message: "CWE-89: SQL query execution using dynamic string concatenation", count: 9 },
    { category: "Undefined / Scope", message: "F821 undefined name referenced before assignment", count: 7 },
    { category: "Type / Return", message: "missing return statement on non-void branch", count: 6 },
    { category: "Syntax Error", message: "expected ';' before closing brace", count: 6 },
  ],
};

function heatCellClass(val, maxVal) {
  if (!val || !maxVal) return "bg-[#09111f] text-slate-500 border-slate-800/70";
  const r = val / maxVal;
  if (r >= 0.75) return "bg-rose-500/35 text-rose-100 border-rose-500/45 font-bold";
  if (r >= 0.5) return "bg-amber-500/30 text-amber-100 border-amber-500/45 font-semibold";
  if (r >= 0.25) return "bg-blue-500/25 text-blue-100 border-blue-500/40";
  return "bg-emerald-500/20 text-emerald-100 border-emerald-500/35";
}

function gradeBarColor(grade) {
  if (grade === "A") return "bg-emerald-500";
  if (grade === "B") return "bg-blue-500";
  if (grade === "C") return "bg-amber-500";
  if (grade === "D") return "bg-orange-500";
  return "bg-rose-500";
}

export default function ClassroomView({ user, language, code, onOpenAuth, onNotify }) {
  const [rooms, setRooms] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [heatmapState, setHeatmapState] = useState({ key: "", data: null });
  const [demoOverride, setDemoOverride] = useState(null); // null => auto (!user or no rooms)
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsLoadedFor, setRoomsLoadedFor] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [newName, setNewName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);

  const userId = user?.id || "";
  const activeRooms = userId && roomsLoadedFor === userId ? rooms : [];
  const demoMode = demoOverride !== null ? demoOverride : !userId || activeRooms.length === 0;
  const effectiveSelectedId =
    userId && selectedId && activeRooms.some((r) => r.id === selectedId)
      ? selectedId
      : activeRooms[0]?.id || null;
  const heatmapKey = userId && effectiveSelectedId && !demoMode ? `${userId}:${effectiveSelectedId}` : "";
  const heatmap = heatmapKey && heatmapState.key === heatmapKey ? heatmapState.data : null;
  const loading = roomsLoading || (Boolean(heatmapKey) && heatmapState.key !== heatmapKey);

  const loadRooms = useCallback(async () => {
    if (!userId) return;
    setRoomsLoading(true);
    setError("");
    try {
      const list = await fetchClassrooms();
      setRooms(list);
      setRoomsLoadedFor(userId);
      if (list.length > 0) {
        setSelectedId((prev) => (prev && list.some((r) => r.id === prev) ? prev : list[0].id));
        setDemoOverride(false);
      } else {
        setSelectedId(null);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setRoomsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) return undefined;
    let cancelled = false;
    fetchClassrooms()
      .then((list) => {
        if (cancelled) return;
        setRooms(list);
        setRoomsLoadedFor(userId);
        if (list.length > 0) {
          setSelectedId((prev) => (prev && list.some((r) => r.id === prev) ? prev : list[0].id));
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (!heatmapKey || !effectiveSelectedId) return undefined;
    let cancelled = false;
    fetchClassroomHeatmap(effectiveSelectedId)
      .then((res) => {
        if (!cancelled) {
          setHeatmapState({ key: heatmapKey, data: res });
          setError("");
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setHeatmapState({ key: heatmapKey, data: null });
          setError(err.message);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [heatmapKey, effectiveSelectedId]);

  async function handleCreate(e) {
    e.preventDefault();
    if (!newName.trim() || !user) return;
    setError("");
    try {
      const created = await createClassroom(newName.trim());
      setNewName("");
      setDemoOverride(false);
      await loadRooms();
      setSelectedId(created.id);
      onNotify?.(`Created classroom "${created.name}" (${created.join_code})`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleJoin(e) {
    e.preventDefault();
    if (!joinCode.trim() || !user) return;
    setError("");
    try {
      const joined = await joinClassroom(joinCode.trim());
      setJoinCode("");
      setDemoOverride(false);
      await loadRooms();
      setSelectedId(joined.id);
      onNotify?.(`Joined classroom "${joined.name}"`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleSubmitSnippet() {
    if (!effectiveSelectedId || demoMode || !code.trim()) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await submitToClassroom(effectiveSelectedId, language, code);
      onNotify?.(`Submitted ${language.toUpperCase()} snippet — Grade ${res.grade} (${res.quality_score}/100)`);
      const refreshed = await fetchClassroomHeatmap(effectiveSelectedId);
      setHeatmapState({ key: heatmapKey, data: refreshed });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function handleCopyCode(jc) {
    navigator.clipboard.writeText(jc);
    setCopiedCode(true);
    onNotify?.(`Copied join code ${jc}`);
    setTimeout(() => setCopiedCode(false), 1600);
  }

  const activeData = demoMode ? DEMO_HEATMAP : heatmap;
  const maxGradeCount = activeData
    ? Math.max(1, ...Object.values(activeData.grade_distribution || {}))
    : 1;

  return (
    <div className="space-y-5">
      {/* Action / Controls Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl rx-panel space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-display text-sm font-semibold text-slate-100">
              <Users className="w-4 h-4 text-cyan-400" />
              <span>Classrooms &amp; Engineering Teams</span>
            </div>
            <button
              type="button"
              onClick={() => setDemoOverride(!demoMode)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition cursor-pointer ${
                demoMode
                  ? "border-amber-500/45 bg-amber-950/30 text-amber-200"
                  : "border-slate-700 bg-slate-800 text-slate-200 hover:border-cyan-500/40"
              }`}
            >
              <Sparkles className="w-3 h-3" />
              {demoMode ? "Showing Sample Data" : "Preview Demo Heatmap"}
            </button>
          </div>

          {!user ? (
            <div className="space-y-2.5 text-xs text-slate-400">
              <p>
                Sign in to create a real classroom or team workspace backed by Supabase Postgres,
                or explore the interactive <strong className="text-amber-300">Sample Data</strong> heatmap below.
              </p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="rx-btn-primary inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-white text-xs font-semibold cursor-pointer"
              >
                Sign In to Create / Join
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <form onSubmit={handleCreate} className="flex gap-1.5">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="New classroom name"
                  className="rx-input flex-1 min-w-0 rounded-xl px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={newName.trim().length < 2}
                  className="rx-btn-primary inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-white text-xs font-medium disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> Create
                </button>
              </form>
              <form onSubmit={handleJoin} className="flex gap-1.5">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Join code"
                  className="rx-input flex-1 min-w-0 rounded-xl px-3 py-1.5 text-xs font-mono uppercase text-slate-100 placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={joinCode.trim().length < 4}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 text-xs font-medium disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <KeyRound className="w-3.5 h-3.5" /> Join
                </button>
              </form>
            </div>
          )}
        </div>

        <div className="p-5 rounded-2xl rx-panel space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-sm font-semibold text-slate-100">
              Active Workspace
            </span>
            {activeData?.classroom?.join_code && (
              <button
                type="button"
                onClick={() => handleCopyCode(activeData.classroom.join_code)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-700 bg-slate-800 text-[11px] font-mono text-cyan-300 cursor-pointer"
              >
                {copiedCode ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                Code: {activeData.classroom.join_code}
              </button>
            )}
          </div>

          {user && activeRooms.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {activeRooms.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(r.id);
                    setDemoOverride(false);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs border transition cursor-pointer ${
                    !demoMode && effectiveSelectedId === r.id
                      ? "bg-blue-600/20 border-blue-500/45 text-blue-200 font-semibold"
                      : "bg-[#09111f] border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {r.name} ({r.submission_count})
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              Submit current <strong className="font-mono text-slate-200">{language.toUpperCase()}</strong> editor snippet to update class heatmap.
            </span>
            <button
              type="button"
              onClick={handleSubmitSnippet}
              disabled={!user || demoMode || !effectiveSelectedId || !code.trim() || submitting}
              className="rx-btn-emerald inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-white text-xs font-semibold disabled:opacity-45 cursor-pointer"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              {submitting ? "Submitting..." : "Submit Editor Snippet"}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-500/40 bg-rose-950/35 text-xs text-rose-200 rx-fade-up">
          {error}
        </div>
      )}

      {demoMode && (
        <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-950/30 text-xs text-amber-200 flex items-center gap-2 rx-fade-up">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            <strong>Sample / Demo Data:</strong> Showing representative classroom heatmap metrics.
            Sign in and create/join a classroom to record real Supabase submissions.
          </span>
        </div>
      )}

      {loading && !demoMode && (
        <div className="rx-panel rounded-2xl min-h-[240px] flex items-center justify-center">
          <LoadingState variant="repo" compact subtitle="Aggregating classroom heatmap..." />
        </div>
      )}

      {activeData && (!loading || demoMode) && (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl rx-panel rx-card-hover">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Submissions</div>
              <div className="font-display text-2xl font-bold text-slate-100 mt-1">
                {activeData.summary.total_submissions}
              </div>
            </div>
            <div className="p-4 rounded-2xl rx-panel rx-card-hover">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Members / Active</div>
              <div className="font-display text-2xl font-bold text-cyan-300 mt-1">
                {activeData.classroom.member_count}
                <span className="text-xs font-mono text-slate-500 ml-1.5">
                  ({activeData.summary.active_students} active)
                </span>
              </div>
            </div>
            <div className="p-4 rounded-2xl rx-panel rx-card-hover">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Errors / Warnings</div>
              <div className="font-display text-2xl font-bold mt-1">
                <span className="text-rose-400">{activeData.summary.total_errors}</span>
                <span className="text-slate-600 mx-1">/</span>
                <span className="text-amber-400">{activeData.summary.total_warnings}</span>
              </div>
            </div>
            <div className="p-4 rounded-2xl rx-panel rx-card-hover">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Average Score</div>
              <div className="font-display text-2xl font-bold text-emerald-400 mt-1">
                {activeData.summary.avg_score}/100
              </div>
            </div>
          </div>

          {/* Bug Category × Language Heatmap */}
          <div className="rounded-2xl rx-panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/80 bg-[#080d1a]/70">
              <div className="flex items-center gap-2 font-display text-sm font-semibold text-slate-100">
                <Flame className="w-4 h-4 text-rose-400" />
                <span>Bug Category × Language Heatmap — {activeData.classroom.name}</span>
              </div>
              <div className="text-[11px] font-mono text-slate-400">
                Low <span className="inline-block w-2.5 h-2.5 rounded bg-emerald-500/40 mx-0.5 align-middle" />{" "}
                <span className="inline-block w-2.5 h-2.5 rounded bg-blue-500/45 mx-0.5 align-middle" />{" "}
                <span className="inline-block w-2.5 h-2.5 rounded bg-amber-500/50 mx-0.5 align-middle" />{" "}
                <span className="inline-block w-2.5 h-2.5 rounded bg-rose-500/55 mx-0.5 align-middle" /> High
              </div>
            </div>
            <div className="overflow-x-auto p-4">
              <table className="w-full text-xs border-separate border-spacing-1.5">
                <thead>
                  <tr className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                    <th className="text-left px-2 py-1">Category</th>
                    {activeData.languages.map((lang) => (
                      <th key={lang} className="text-center px-3 py-1">{lang}</th>
                    ))}
                    <th className="text-right px-2 py-1">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {activeData.heatmap_rows.map((row) => (
                    <tr key={row.category}>
                      <td className="px-2 py-1.5 font-medium text-slate-200 whitespace-nowrap">
                        {row.label}
                      </td>
                      {activeData.languages.map((lang) => {
                        const val = row.counts[lang] || 0;
                        return (
                          <td
                            key={lang}
                            className={`text-center font-mono rounded-lg border px-3 py-2 transition ${heatCellClass(
                              val,
                              activeData.max_cell
                            )}`}
                          >
                            {val}
                          </td>
                        );
                      })}
                      <td className="text-right font-mono font-semibold text-slate-300 px-2">
                        {row.total}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Grade Distribution + Top Class Mistakes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl rx-panel space-y-3">
              <div className="flex items-center gap-2 font-display text-sm font-semibold text-slate-100">
                <BarChart3 className="w-4 h-4 text-indigo-400" />
                <span>A–F Grade Distribution</span>
              </div>
              <div className="space-y-2.5">
                {["A", "B", "C", "D", "F"].map((g) => {
                  const cnt = activeData.grade_distribution[g] || 0;
                  const pct = Math.round((cnt / maxGradeCount) * 100);
                  return (
                    <div key={g} className="flex items-center gap-3 text-xs">
                      <span className="font-mono font-bold w-6 text-slate-200">{g}</span>
                      <div className="flex-1 h-4 rounded-full bg-[#09111f] border border-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${gradeBarColor(g)}`}
                          style={{ width: `${Math.max(cnt ? 6 : 0, pct)}%` }}
                        />
                      </div>
                      <span className="font-mono w-8 text-right text-slate-400">{cnt}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-5 rounded-2xl rx-panel space-y-3">
              <div className="font-display text-sm font-semibold text-slate-100">
                Top Class Mistakes
              </div>
              {activeData.top_mistakes.length === 0 ? (
                <p className="text-xs text-slate-500">No mistakes recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {activeData.top_mistakes.map((m, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl border border-slate-800/80 bg-[#09111f] flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[10px] uppercase text-cyan-400">{m.category}</div>
                        <div className="text-slate-200 truncate">{m.message}</div>
                      </div>
                      <span className="font-mono font-bold px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/35 text-rose-300 shrink-0">
                        ×{m.count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
