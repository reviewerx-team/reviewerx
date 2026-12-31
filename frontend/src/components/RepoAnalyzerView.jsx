import { useEffect, useRef, useState } from "react";
import {
  FolderGit2,
  Upload,
  Loader2,
  AlertTriangle,
  Network,
  ArrowUpRight,
  Download,
  GitBranch,
  Package,
  Copy,
  Check,
  ShieldAlert,
} from "lucide-react";
import { analyzeRepoGitHub, analyzeRepoZip } from "../api/client";
import { getThemedMermaid } from "../utils/mermaidHelper";
import LoadingState from "./LoadingState";

// Pure-JS uncompressed (STORE) ZIP builder for the 1-click sample project demo
function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildSampleZipBlob() {
  const entries = [
    {
      name: "app.py",
      content: `from utils import compute_total\nfrom db import find_user\n\ndef handle(conn, items, name):\n    return compute_total(items), find_user(conn, name)\n`,
    },
    {
      name: "utils.py",
      content: `from app import handle\n\ndef compute_total(items):\n    tax = 18.5\n    discount = 42.25\n    return sum(items) * (1 + tax / 100) - discount\n`,
    },
    {
      name: "db.py",
      content: `def find_user(conn, user_name):\n    sql = "SELECT * FROM users WHERE name = '" + user_name + "'"\n    cur = conn.cursor()\n    return cur.execute(sql)\n`,
    },
  ];
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const e of entries) {
    const nameBytes = enc.encode(e.name);
    const dataBytes = enc.encode(e.content);
    const crc = crc32(dataBytes);

    const lh = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(lh);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    new Uint8Array(lh, 30).set(nameBytes);
    localParts.push(new Uint8Array(lh), dataBytes);

    const ch = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(ch);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    new Uint8Array(ch, 46).set(nameBytes);
    centralParts.push(new Uint8Array(ch));

    offset += 30 + nameBytes.length + dataBytes.length;
  }

  const cdSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new File([...localParts, ...centralParts, new Uint8Array(eocd)], "sample_circular_project.zip", {
    type: "application/zip",
  });
}

function gradeColor(grade) {
  if (grade === "A") return "bg-emerald-500/15 text-emerald-300 border-emerald-500/35";
  if (grade === "B") return "bg-blue-500/15 text-blue-300 border-blue-500/35";
  if (grade === "C") return "bg-amber-500/15 text-amber-300 border-amber-500/35";
  if (grade === "D") return "bg-orange-500/15 text-orange-300 border-orange-500/35";
  return "bg-rose-500/15 text-rose-300 border-rose-500/35";
}

export default function RepoAnalyzerView({ onOpenFile, onNotify, theme = "dark" }) {
  const fileRef = useRef(null);
  const seqRef = useRef(0);
  const taintSeqRef = useRef(0);
  const [githubUrl, setGithubUrl] = useState("");
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState(null);
  const [depSvg, setDepSvg] = useState("");
  const [crossTaintSvg, setCrossTaintSvg] = useState("");
  const [copiedPr, setCopiedPr] = useState(false);

  const depMermaid = report?.dependency_mermaid || "";
  const crossTaintMermaid = report?.cross_file_taint_mermaid || "";
  useEffect(() => {
    if (!depMermaid && !crossTaintMermaid) {
      const id = setTimeout(() => {
        setDepSvg("");
        setCrossTaintSvg("");
      }, 0);
      return () => clearTimeout(id);
    }
    let cancelled = false;
    const seq = ++seqRef.current;
    const tseq = ++taintSeqRef.current;
    getThemedMermaid(theme)
      .then(async (m) => {
        if (depMermaid) {
          try {
            const { svg } = await m.render(`rx-dep-${seq}`, depMermaid);
            if (!cancelled) setDepSvg(svg);
          } catch {
            if (!cancelled) setDepSvg("");
          }
        } else if (!cancelled) {
          setDepSvg("");
        }
        if (crossTaintMermaid) {
          try {
            const { svg } = await m.render(`rx-xtaint-${tseq}`, crossTaintMermaid);
            if (!cancelled) setCrossTaintSvg(svg);
          } catch {
            if (!cancelled) setCrossTaintSvg("");
          }
        } else if (!cancelled) {
          setCrossTaintSvg("");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDepSvg("");
          setCrossTaintSvg("");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [depMermaid, crossTaintMermaid, theme]);

  async function runZip(file) {
    if (!file) return;
    setLoading(true);
    setError("");
    try {
      const data = await analyzeRepoZip(file);
      setReport(data);
    } catch (err) {
      setError(err.message);
      setReport(null);
    } finally {
      setLoading(false);
    }
  }

  async function handleGitHubSubmit(e) {
    e.preventDefault();
    if (!githubUrl.trim()) return;
    setLoading(true);
    setError("");
    try {
      const data = await analyzeRepoGitHub(githubUrl.trim());
      setReport(data);
    } catch (err) {
      setError(err.message);
      setReport(null);
    } finally {
      setLoading(false);
    }
  }

  function handleCopyPrComment() {
    if (!report) return;
    const lines = [
      `## ReviewerX Project Review — \`${report.name}\``,
      `- **Composite Grade:** **${report.composite_grade.grade}** (${report.composite_grade.score}/100)`,
      `- **Files Analyzed:** ${report.file_count} (${report.skipped_count} skipped)`,
      `- **Totals:** ${report.total_errors} error(s), ${report.total_warnings} warning(s), ${report.circular_imports.length} circular import cycle(s)`,
      ...(report.circular_imports.length > 0
        ? [
            "",
            "### Circular Imports",
            ...report.circular_imports.map((c) => `- \`${c.join(" -> ")}\``),
          ]
        : []),
      "",
      "| File | Lang | Err | Warn | Smells | Taint | Grade |",
      "| :--- | :--- | :---: | :---: | :---: | :---: | :---: |",
      ...report.files.map(
        (f) =>
          `| \`${f.path}\` | ${f.language.toUpperCase()} | ${f.error_count} | ${f.warning_count} | ${f.smell_count} | ${f.taint_count} | **${f.grade}** (${f.score}) |`
      ),
    ];
    navigator.clipboard.writeText(lines.join("\n"));
    setCopiedPr(true);
    onNotify?.("Copied GitHub PR review summary (Markdown)!");
    setTimeout(() => setCopiedPr(false), 1800);
  }

  function handleExportSvg() {
    if (!depSvg) return;
    const blob = new Blob([depSvg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "reviewerx-dependencies.svg";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      {/* Ingestion Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            runZip(e.dataTransfer?.files?.[0]);
          }}
          className={`p-5 rounded-2xl border-2 border-dashed transition space-y-3 rx-panel ${
            dragging
              ? "!border-cyan-400 bg-cyan-950/25 shadow-[0_0_24px_-10px_rgba(34,211,238,0.55)]"
              : "!border-slate-700/80 hover:!border-cyan-500/40"
          }`}
        >
          <div className="flex items-center gap-2 font-display text-sm font-semibold text-slate-100">
            <Upload className="w-4 h-4 text-cyan-400" />
            <span>Upload Project Archive (.zip)</span>
          </div>
          <p className="text-xs text-slate-400">
            Processed safely in memory (≤50 files, ≤5 MB uncompressed). Blocks zip-slip paths,
            symlinks, binaries, and skips <span className="font-mono text-slate-300">node_modules</span>/
            <span className="font-mono text-slate-300">venv</span>/<span className="font-mono text-slate-300">.git</span>.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".zip"
            className="hidden"
            onChange={(e) => {
              runZip(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => fileRef.current?.click()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl rx-btn-primary disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" /> Choose .zip File
            </button>
            <button
              onClick={() => runZip(buildSampleZipBlob())}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-950/30 hover:bg-amber-950/60 disabled:opacity-50 text-amber-200 text-xs font-medium cursor-pointer transition"
            >
              <Package className="w-3.5 h-3.5" /> Try Sample Project (Circular Import)
            </button>
          </div>
        </div>

        <form
          onSubmit={handleGitHubSubmit}
          className="p-5 rounded-2xl rx-panel space-y-3"
        >
          <div className="flex items-center gap-2 font-display text-sm font-semibold text-slate-100">
            <GitBranch className="w-4 h-4 text-indigo-400" />
            <span>Analyze Public GitHub Repo or PR</span>
          </div>
          <p className="text-xs text-slate-400">
            Fetches strictly from allowlisted GitHub hosts (repo zipball or PR changed files).
          </p>
          <input
            type="url"
            value={githubUrl}
            onChange={(e) => setGithubUrl(e.target.value)}
            placeholder="https://github.com/owner/repo or .../pull/123"
            className="w-full rounded-xl rx-input px-3.5 py-2 text-xs font-mono text-slate-100 placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={loading || !githubUrl.trim()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:brightness-110 disabled:opacity-50 text-white text-xs font-medium cursor-pointer transition shadow-lg shadow-indigo-950/40"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderGit2 className="w-3.5 h-3.5" />}
            {loading ? "Analyzing Project..." : "Analyze GitHub URL"}
          </button>
        </form>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-rose-500/40 bg-rose-950/35 text-xs text-rose-200 rx-fade-up">
          {error}
        </div>
      )}

      {loading && (
        <div className="rx-panel rounded-2xl min-h-[280px] flex items-center justify-center">
          <LoadingState variant="repo" />
        </div>
      )}

      {report && !loading && (
        <>
          {report.truncated && (
            <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-950/30 text-xs text-amber-200">
              Partial scan: {report.truncated_reason || "Reached safety limit."}
            </div>
          )}

          {/* KPI Summary Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl rx-panel rx-card-hover rx-fade-up rx-stagger-1">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Files Analyzed</div>
              <div className="font-display text-2xl font-bold text-slate-100 mt-1">
                {report.file_count}
                <span className="text-xs font-mono font-normal text-slate-500 ml-1.5">
                  ({report.skipped_count} skipped)
                </span>
              </div>
            </div>
            <div className="p-4 rounded-2xl rx-panel rx-card-hover rx-fade-up rx-stagger-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Errors / Warnings</div>
              <div className="font-display text-2xl font-bold mt-1">
                <span className="text-rose-400">{report.total_errors}</span>
                <span className="text-slate-600 mx-1">/</span>
                <span className="text-amber-400">{report.total_warnings}</span>
              </div>
            </div>
            <div className="p-4 rounded-2xl rx-panel rx-card-hover rx-fade-up rx-stagger-3">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Circular Imports</div>
              <div
                className={`font-display text-2xl font-bold mt-1 ${
                  report.circular_imports.length > 0 ? "text-rose-400" : "text-emerald-400"
                }`}
              >
                {report.circular_imports.length}
              </div>
            </div>
            <div className="p-4 rounded-2xl rx-panel rx-card-hover rx-fade-up rx-stagger-4">
              <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400">Composite Grade</div>
              <div className="flex items-center gap-2 mt-1">
                <span
                  className={`font-display text-xl font-bold px-2.5 py-0.5 rounded-lg border ${gradeColor(
                    report.composite_grade.grade
                  )}`}
                >
                  {report.composite_grade.grade}
                </span>
                <span className="text-sm font-mono text-slate-300">
                  {report.composite_grade.score}/100
                </span>
              </div>
            </div>
          </div>

          {/* Circular Import Alerts */}
          {report.circular_imports.length > 0 && (
            <div className="p-4 rounded-2xl border border-rose-500/40 bg-rose-950/30 space-y-1.5 rx-fade-up">
              <div className="flex items-center gap-2 font-display text-sm font-semibold text-rose-300">
                <AlertTriangle className="w-4 h-4" />
                <span>Circular Import Cycle(s) Detected</span>
              </div>
              {report.circular_imports.map((cyc, idx) => (
                <div key={idx} className="text-xs font-mono text-rose-100">
                  {cyc.join(" → ")}
                </div>
              ))}
            </div>
          )}

          {/* Cross-File Taint Propagation */}
          {Array.isArray(report.cross_file_taint) && report.cross_file_taint.length > 0 && (
            <div className="rounded-2xl rx-panel overflow-hidden border border-rose-500/35 rx-fade-up">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-rose-500/25 bg-rose-950/25">
                <div className="flex items-center gap-2 font-display text-sm font-semibold text-rose-300">
                  <ShieldAlert className="w-4 h-4" />
                  <span>Cross-File Taint Propagation ({report.cross_file_taint.length})</span>
                </div>
                {Array.isArray(report.ast_engines) && report.ast_engines.length > 0 && (
                  <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
                    AST: {report.ast_engines.join(" · ")}
                  </span>
                )}
              </div>
              <div className="p-4 space-y-3">
                <div className="space-y-2">
                  {report.cross_file_taint.map((fl, i) => (
                    <div
                      key={i}
                      className="p-3 rounded-xl border border-rose-500/25 bg-[#09111f] text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-rose-300">
                          {fl.source_file}:{fl.source_line} ({fl.source_func}) → {fl.sink_file}:{fl.sink_line} ({fl.sink_func})
                        </span>
                        <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded-full border border-rose-500/35 bg-rose-500/15 text-rose-300">
                          {fl.cwe} · {fl.confidence}
                        </span>
                      </div>
                      <div className="text-slate-300">
                        Untrusted <strong className="text-amber-300">{fl.source}</strong> passed as argument to{" "}
                        <code className="font-mono text-cyan-300">{fl.sink_param}</code> → {fl.sink_label} ({fl.owasp})
                      </div>
                      <div className="text-[11px] text-slate-400">Fix: {fl.fix}</div>
                    </div>
                  ))}
                </div>
                {crossTaintSvg && (
                  <div className="p-3 rounded-xl bg-[#09111f] border border-slate-800/80 overflow-x-auto flex justify-center">
                    <div
                      className="rx-mermaid-stage rx-fade-up w-full flex justify-center"
                      dangerouslySetInnerHTML={{ __html: crossTaintSvg }}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Module Dependency Schematic */}
          <div className="rounded-2xl rx-panel overflow-hidden rx-fade-up">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800/80 bg-[#080d1a]/70">
              <div className="flex items-center gap-2 font-display text-sm font-semibold text-slate-100">
                <Network className="w-4 h-4 text-cyan-400" />
                <span>Module Dependency Schematic — {report.name}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleCopyPrComment}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-600/20 border border-indigo-500/35 hover:bg-indigo-600/30 text-indigo-200 text-xs cursor-pointer transition"
                >
                  {copiedPr ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedPr ? "Copied!" : "Copy PR Summary"}
                </button>
                <button
                  onClick={handleExportSvg}
                  disabled={!depSvg}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#0f172a] border border-slate-800 hover:border-cyan-500/40 disabled:opacity-40 text-slate-200 text-xs cursor-pointer transition"
                >
                  <Download className="w-3.5 h-3.5" /> Export SVG
                </button>
              </div>
            </div>
            <div className="p-4 bg-[#09111f] min-h-[200px] flex items-center justify-center overflow-x-auto">
              {depSvg ? (
                <div
                  className="rx-mermaid-stage rx-fade-up w-full flex justify-center"
                  dangerouslySetInnerHTML={{ __html: depSvg }}
                />
              ) : (
                <p className="text-xs text-slate-500">No module graph edges rendered.</p>
              )}
            </div>
          </div>

          {/* Per-File Findings Table */}
          <div className="rounded-2xl rx-panel overflow-hidden rx-fade-up">
            <div className="px-4 py-3 border-b border-slate-800/80 bg-[#080d1a]/70 font-display text-sm font-semibold text-slate-100">
              Per-File Analysis ({report.file_count} files)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#09111f] font-mono text-[10px] uppercase tracking-wider text-slate-400 text-left">
                  <tr>
                    <th className="py-2.5 px-2.5 font-medium">File</th>
                    <th className="py-2.5 px-1.5 font-medium">Lang</th>
                    <th className="py-2.5 px-1.5 font-medium">Err</th>
                    <th className="py-2.5 px-1.5 font-medium">Warn</th>
                    <th className="py-2.5 px-1.5 font-medium">Smells</th>
                    <th className="py-2.5 px-1.5 font-medium">Taint</th>
                    <th className="py-2.5 px-1.5 font-medium">Grade</th>
                    <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {report.files.map((f) => (
                    <tr key={f.path} className="hover:bg-cyan-500/[0.04] transition-colors">
                      <td className="py-2.5 px-2.5 font-mono text-slate-200">{f.path}</td>
                      <td className="py-2.5 px-1.5 font-mono uppercase text-slate-400">{f.language}</td>
                      <td className="py-2.5 px-1.5 font-mono text-rose-300">{f.error_count}</td>
                      <td className="py-2.5 px-1.5 font-mono text-amber-300">{f.warning_count}</td>
                      <td className="py-2.5 px-1.5 font-mono text-indigo-300">{f.smell_count}</td>
                      <td className="py-2.5 px-1.5 font-mono text-cyan-300">{f.taint_count}</td>
                      <td className="py-2.5 px-1.5 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded-md border font-mono font-bold ${gradeColor(f.grade)}`}>
                          {f.grade} ({f.score})
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          onClick={() =>
                            f.content != null &&
                            onOpenFile?.(f.language, f.content, f.path, f.findings, {
                              grade: f.grade,
                              score: f.score,
                              taintCount: f.taint_count ?? 0,
                              smellCount: f.smell_count ?? 0,
                            })
                          }
                          disabled={f.content == null}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 disabled:opacity-40 text-blue-200 border border-blue-500/35 cursor-pointer transition"
                        >
                          Open <ArrowUpRight className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
