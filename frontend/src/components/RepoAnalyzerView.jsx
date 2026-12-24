import { FolderGit2, Shield, Network, Gauge } from "lucide-react";

const PLANNED_MODULES = [
  {
    icon: FolderGit2,
    title: "ZIP & Public GitHub Import",
    desc: "Upload .zip archives or paste public GitHub repo/PR URLs to review multi-file projects safely in memory.",
  },
  {
    icon: Network,
    title: "Module Dependency & Cycle Graph",
    desc: "Parses cross-file imports and runs DFS cycle detection to surface circular dependencies as a Mermaid schematic.",
  },
  {
    icon: Gauge,
    title: "Code Smells & Composite A–F Grade",
    desc: "Combines Bandit, Radon, nesting depth, God functions, and duplication into a transparent Before vs. After grade.",
  },
  {
    icon: Shield,
    title: "Render-Safe Ingestion Caps",
    desc: "Enforces ≤50 source files, ≤5 MB uncompressed, zip-slip/symlink blocking, and strict GitHub host allowlisting.",
  },
];

export default function RepoAnalyzerView() {
  return (
    <div className="space-y-5">
      <div className="p-5 rounded-xl border border-indigo-500/30 bg-indigo-950/20 space-y-1">
        <div className="inline-flex items-center gap-2 text-indigo-300 font-semibold text-sm">
          <FolderGit2 className="w-4 h-4" />
          <span>Phase 2D — Multi-File Repo Analyzer &amp; Quality Intelligence</span>
        </div>
        <p className="text-xs text-slate-300 max-w-2xl">
          This workspace will extend ReviewerX from single-file review to bounded project-scale
          analysis, dependency schematics, circular-import detection, and composite A–F grading.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {PLANNED_MODULES.map(({ icon: Icon, title, desc }) => (
          <div
            key={title}
            className="p-5 rounded-xl border border-slate-800 bg-slate-900/90 space-y-2"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Icon className="w-4 h-4 text-blue-400" />
              <span>{title}</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">{desc}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
