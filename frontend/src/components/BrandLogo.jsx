import { useId } from "react";

/**
 * ReviewerX — Prism X Brand Logo (Concept A from Figma Brand System)
 * Two interlocking code-bracket wings (< >) meeting at a 45° axis around
 * a luminous emerald diamond prism representing verified AST intelligence.
 */
export default function BrandLogo({
  size = 36,
  variant = "tile", // "tile" | "bare" | "gradient" | "mono"
  animated = false,
  interactive = false,
  showWordmark = false,
  showTagline = false,
  light = false,
  className = "",
}) {
  const uid = useId().replaceAll(":", "");
  const wingLId = `rxWL-${uid}`;
  const wingRId = `rxWR-${uid}`;
  const coreId = `rxC-${uid}`;
  const rimId = `rxR-${uid}`;
  const tileGradId = `rxT-${uid}`;

  const isMono = variant === "mono";
  const isGrad = variant === "gradient";

  const mark = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={wingLId} x1="12" y1="14" x2="36" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={isGrad ? "#FFFFFF" : "#2563EB"} />
          <stop offset="100%" stopColor={isGrad ? "#E0E7FF" : "#4F46E5"} />
        </linearGradient>
        <linearGradient id={wingRId} x1="52" y1="14" x2="28" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={isGrad ? "#A5F3FC" : "#22D3EE"} />
          <stop offset="100%" stopColor={isGrad ? "#FFFFFF" : "#3B82F6"} />
        </linearGradient>
        <linearGradient id={coreId} x1="26" y1="26" x2="38" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#34D399" />
          <stop offset="100%" stopColor="#10B981" />
        </linearGradient>
        <linearGradient id={rimId} x1="4" y1="4" x2="60" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#22D3EE" stopOpacity="0.55" />
          <stop offset="50%" stopColor="#4F46E5" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#10B981" stopOpacity="0.5" />
        </linearGradient>
        <linearGradient id={tileGradId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
      </defs>

      {variant === "tile" && (
        <rect
          x="3"
          y="3"
          width="58"
          height="58"
          rx="15"
          fill="#080D1A"
          stroke={`url(#${rimId})`}
          strokeWidth="1.8"
        />
      )}
      {isGrad && (
        <rect x="3" y="3" width="58" height="58" rx="15" fill={`url(#${tileGradId})`} />
      )}

      {/* Left Code-Bracket Wing (<) */}
      <path
        d="M14 17 H24.5 L34.5 32 L24.5 47 H14 L24 32 Z"
        fill={isMono ? "#F8FAFC" : `url(#${wingLId})`}
        className={animated ? "rx-wing-l" : undefined}
      />

      {/* Right Code-Bracket Wing (>) */}
      <path
        d="M50 17 H39.5 L29.5 32 L39.5 47 H50 L40 32 Z"
        fill={isMono ? "#E2E8F0" : `url(#${wingRId})`}
        className={animated ? "rx-wing-r" : undefined}
      />

      {/* Center Luminous Emerald Verification Diamond */}
      <g className={animated ? "rx-core" : undefined}>
        <path
          d="M32 23.2 L38.8 32 L32 40.8 L25.2 32 Z"
          fill={isMono ? "#FFFFFF" : `url(#${coreId})`}
        />
        <path
          d="M32 26.8 L35.8 32 L32 37.2 L28.2 32 Z"
          fill="#ECFDF5"
          fillOpacity={isMono ? "0.95" : "0.88"}
        />
      </g>
    </svg>
  );

  if (!showWordmark) {
    return (
      <span
        className={`inline-flex items-center ${
          interactive
            ? "transition-transform duration-200 hover:scale-105 hover:drop-shadow-[0_0_12px_rgba(34,211,238,0.45)]"
            : ""
        } ${className}`}
      >
        {mark}
      </span>
    );
  }

  return (
    <span
      className={`group inline-flex items-center gap-2.5 ${
        interactive ? "transition-transform duration-200 hover:translate-x-0.5" : ""
      } ${className}`}
    >
      <span
        className={
          interactive
            ? "inline-flex transition-transform duration-200 group-hover:scale-105 group-hover:drop-shadow-[0_0_12px_rgba(34,211,238,0.5)]"
            : "inline-flex"
        }
      >
        {mark}
      </span>
      <span className="flex flex-col leading-none">
        <span
          className={`font-display font-bold tracking-tight text-lg ${
            light ? "text-slate-900" : "text-slate-50"
          }`}
        >
          Reviewer<span className={light ? "text-blue-600" : "text-cyan-400"}>X</span>
        </span>
        {showTagline && (
          <span
            className={`text-[10px] font-medium tracking-wide mt-1 ${
              light ? "text-slate-500" : "text-slate-400"
            }`}
          >
            Ship verified code
          </span>
        )}
      </span>
    </span>
  );
}
