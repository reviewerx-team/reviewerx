import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import BrandLogo from "./BrandLogo";

const BOOT_CHECKS = [
  { id: "ast", label: "AST parsers · Python, JS, Java, C++", at: 320 },
  { id: "lint", label: "Static linter & OWASP taint rules", at: 740 },
  { id: "ai", label: "Evidence-first AI grounding layer", at: 1180 },
  { id: "engine", label: "Analysis engine link", at: 1580 },
];

const MOTES = [
  { left: "14%", top: "24%", size: 4, color: "#22d3ee", dur: "4.8s", delay: "0s" },
  { left: "82%", top: "20%", size: 5, color: "#34d399", dur: "5.6s", delay: "0.7s" },
  { left: "22%", top: "74%", size: 4, color: "#60a5fa", dur: "5.2s", delay: "1.1s" },
  { left: "78%", top: "72%", size: 3.5, color: "#22d3ee", dur: "4.4s", delay: "0.4s" },
  { left: "34%", top: "16%", size: 3, color: "#818cf8", dur: "6s", delay: "1.4s" },
  { left: "66%", top: "82%", size: 4, color: "#10b981", dur: "5s", delay: "0.9s" },
];

export default function SplashScreen({ health, healthChecked, onFinish, theme = "dark" }) {
  const [elapsed, setElapsed] = useState(0);
  const [exiting, setExiting] = useState(false);
  const doneRef = useRef(false);

  const finishNow = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    setExiting(true);
    window.setTimeout(() => onFinish?.(), 420);
  }, [onFinish]);

  useEffect(() => {
    const start = Date.now();
    const tick = window.setInterval(() => {
      const ms = Date.now() - start;
      setElapsed(ms);
      if (ms >= 2100) {
        window.clearInterval(tick);
        finishNow();
      }
    }, 45);

    const onKey = (e) => {
      if (e.key === "Escape" || e.key === "Enter" || e.key === " ") {
        finishNow();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearInterval(tick);
      window.removeEventListener("keydown", onKey);
    };
  }, [finishNow]);

  const progress = Math.min(100, Math.round((elapsed / 1950) * 100));

  return (
    <div
      onClick={finishNow}
      role="status"
      aria-live="polite"
      aria-label="ReviewerX loading screen"
      className={`fixed inset-0 z-[70] flex items-center justify-center ${
        theme === "light" ? "bg-[#f8fafc]" : "bg-[#050811]"
      } overflow-hidden cursor-pointer select-none ${
        exiting ? "rx-splash-exit pointer-events-none" : ""
      }`}
    >
      {/* Ambient chamber glow & engineering dot grid */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage:
            "radial-gradient(46rem 32rem at 50% 42%, rgba(37, 99, 235, 0.24), transparent 62%), radial-gradient(30rem 22rem at 60% 56%, rgba(16, 185, 129, 0.14), transparent 65%), radial-gradient(28rem 20rem at 38% 36%, rgba(34, 211, 238, 0.14), transparent 60%)",
        }}
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none opacity-45"
        style={{
          backgroundImage: "radial-gradient(rgba(148,163,184,0.18) 1px, transparent 1px)",
          backgroundSize: "30px 30px",
          maskImage: "radial-gradient(circle at 50% 48%, #000 18%, transparent 72%)",
          WebkitMaskImage: "radial-gradient(circle at 50% 48%, #000 18%, transparent 72%)",
        }}
      />

      {/* Floating prism motes */}
      {MOTES.map((m, idx) => (
        <span
          key={idx}
          aria-hidden="true"
          className="rx-particle"
          style={{
            left: m.left,
            top: m.top,
            width: `${m.size}px`,
            height: `${m.size}px`,
            backgroundColor: m.color,
            boxShadow: `0 0 14px ${m.color}`,
            "--dur": m.dur,
            "--delay": m.delay,
          }}
        />
      ))}

      <div className="relative z-10 flex flex-col items-center text-center px-6 w-full max-w-md space-y-6 rx-fade-up">
        {/* Orbital Prism X Emblem */}
        <div className="relative flex items-center justify-center w-36 h-36">
          <div className="absolute w-36 h-36 rounded-full bg-blue-600/20 blur-3xl pointer-events-none" />
          <div className="absolute w-24 h-24 rounded-full bg-emerald-500/20 blur-2xl pointer-events-none" />

          <svg
            className="absolute inset-0 w-36 h-36 rx-orbit-cw pointer-events-none"
            viewBox="0 0 144 144"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="72"
              cy="72"
              r="62"
              stroke="rgba(34,211,238,0.22)"
              strokeWidth="1.2"
              strokeDasharray="6 8"
            />
            <path
              d="M72 10 A62 62 0 0 1 134 72"
              stroke="#22D3EE"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>

          <svg
            className="absolute inset-2.5 w-[124px] h-[124px] rx-orbit-ccw pointer-events-none"
            viewBox="0 0 124 124"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="62"
              cy="62"
              r="52"
              stroke="rgba(16,185,129,0.2)"
              strokeWidth="1"
              strokeDasharray="3 10"
            />
            <path
              d="M62 114 A52 52 0 0 1 10 62"
              stroke="#10B981"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>

          <BrandLogo size={68} variant="tile" animated />
        </div>

        {/* Wordmark */}
        <div className="space-y-1.5">
          <span className="inline-block font-mono text-[10px] tracking-[0.22em] uppercase px-3 py-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 text-cyan-300">
            Ship Verified Code
          </span>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-50">
            Reviewer<span className="rx-text-prism">X</span>
          </h1>
          <p className="text-xs text-slate-400">
            Detect → Explain → Fix → Verify with AST evidence
          </p>
        </div>

        {/* Live Diagnostic Boot Checklist */}
        <div className="w-full rounded-2xl border border-slate-800/90 bg-[#080d1a]/88 backdrop-blur-md p-4 space-y-2.5 text-left shadow-2xl shadow-black/60">
          {BOOT_CHECKS.map((item) => {
            const reached = elapsed >= item.at;
            const isEngine = item.id === "engine";
            const statusText = isEngine
              ? health
                ? "READY"
                : healthChecked
                  ? "OFFLINE"
                  : "WAKING"
              : reached
                ? "OK"
                : "SYNC";

            return (
              <div key={item.id} className="flex items-center justify-between gap-3 text-[11px] font-mono">
                <div className="flex items-center gap-2 min-w-0">
                  {reached ? (
                    <span
                      className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 rx-pop-in ${
                        isEngine && !health && healthChecked
                          ? "bg-rose-500/20 text-rose-300"
                          : isEngine && !health
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-emerald-500/20 text-emerald-300"
                      }`}
                    >
                      {isEngine && !health && !healthChecked ? (
                        <Loader2 className="w-2.5 h-2.5 animate-spin" />
                      ) : (
                        <Check className="w-2.5 h-2.5" />
                      )}
                    </span>
                  ) : (
                    <span className="w-4 h-4 rounded-full border border-slate-700 bg-slate-900 shrink-0" />
                  )}
                  <span className={`truncate ${reached ? "text-slate-200" : "text-slate-500"}`}>
                    {item.label}
                  </span>
                </div>
                <span
                  className={`shrink-0 text-[10px] tracking-wider ${
                    isEngine && !health && healthChecked
                      ? "text-rose-300"
                      : isEngine && !health
                        ? "text-amber-300"
                        : reached
                          ? "text-emerald-300"
                          : "text-slate-600"
                  }`}
                >
                  [{statusText}]
                </span>
              </div>
            );
          })}

          <div className="pt-2 space-y-1.5">
            <div className="h-1.5 w-full rounded-full bg-slate-800/80 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-blue-600 via-cyan-400 to-emerald-400 transition-[width] duration-75"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-500">
              <span>Prism X Studio v2</span>
              <span className="text-cyan-300">{progress}%</span>
            </div>
          </div>
        </div>

        <span className="text-[11px] font-mono text-slate-500 hover:text-slate-300 transition">
          Click anywhere or press Esc to enter immediately
        </span>
      </div>
    </div>
  );
}
