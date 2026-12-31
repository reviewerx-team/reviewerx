import { useEffect } from "react";
import { X, Keyboard } from "lucide-react";

const SHORTCUTS = [
  { keys: ["Ctrl", "Enter"], mac: "⌘ Enter", desc: "Run Code Review in Studio" },
  { keys: ["1"], desc: "Switch to Code Review Studio" },
  { keys: ["2"], desc: "Switch to Code Quality & Security" },
  { keys: ["3"], desc: "Switch to Visual Diagram Studio" },
  { keys: ["4"], desc: "Switch to Repo Analyzer" },
  { keys: ["5"], desc: "Switch to Classroom / Team Heatmaps" },
  { keys: ["6"], desc: "Switch to Review History" },
  { keys: ["?"], desc: "Toggle Keyboard Shortcuts guide" },
  { keys: ["Esc"], desc: "Skip intro or close active modal" },
];

export default function ShortcutsModal({ onClose }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#050811]/80 backdrop-blur-sm p-4 rx-backdrop-in"
    >
      <div className="w-full max-w-md rounded-2xl rx-panel p-6 space-y-4 rx-modal-in">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
              <Keyboard className="w-4 h-4 text-cyan-400" />
            </div>
            <h2 className="font-display text-lg font-bold text-slate-100">Keyboard Shortcuts</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="divide-y divide-slate-800/70 rounded-xl border border-slate-800/80 bg-[#09111f]">
          {SHORTCUTS.map((s) => (
            <div key={s.desc} className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-xs">
              <span className="text-slate-300">{s.desc}</span>
              <div className="flex items-center gap-1 shrink-0">
                {s.keys.map((k) => (
                  <kbd
                    key={k}
                    className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-cyan-200"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-slate-500 text-center">
          Single-key shortcuts ignore focus inside inputs and the code editor.
        </p>
      </div>
    </div>
  );
}
