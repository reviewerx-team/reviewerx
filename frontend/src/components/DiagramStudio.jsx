import { useEffect, useRef, useState } from "react";
import {
  GitBranch,
  Repeat,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Download,
  Image as ImageIcon,
  Code,
  Copy,
  Check,
  Sparkles,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { fetchDiagrams } from "../api/client";
import LoopTracerPanel from "./LoopTracerPanel";

let mermaidReady = null;
async function getMermaid() {
  if (!mermaidReady) {
    mermaidReady = import("mermaid").then((mod) => {
      const m = mod.default;
      m.initialize({
        startOnLoad: false,
        theme: "dark",
        securityLevel: "strict",
        flowchart: { htmlLabels: false, curve: "basis" },
        sequence: { useMaxWidth: true },
      });
      return m;
    });
  }
  return mermaidReady;
}

export default function DiagramStudio({ language, code, provider, onLoadLoopDemo }) {
  const [subTab, setSubTab] = useState("diagrams");
  const [selectedId, setSelectedId] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [aiTriggerKey, setAiTriggerKey] = useState(0);
  const [fetchedKey, setFetchedKey] = useState("");
  const [svgMarkup, setSvgMarkup] = useState("");
  const [renderedSrc, setRenderedSrc] = useState("");
  const [renderError, setRenderError] = useState("");
  const [showRaw, setShowRaw] = useState(false);
  const [copied, setCopied] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });
  const renderSeqRef = useRef(0);

  const hasCode = Boolean(code.trim());
  const useAi = aiTriggerKey > 0;
  const requestKey = hasCode
    ? `${language}:${selectedId || "auto"}:${reloadKey}:${aiTriggerKey}:${code}`
    : "";
  const loading = subTab === "diagrams" && hasCode && fetchedKey !== requestKey;

  useEffect(() => {
    if (subTab !== "diagrams" || !hasCode) return;
    let cancelled = false;
    const currentKey = `${language}:${selectedId || "auto"}:${reloadKey}:${aiTriggerKey}:${code}`;

    fetchDiagrams(language, code, selectedId, useAi, provider)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError("");
        setZoom(1);
        setPan({ x: 0, y: 0 });
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setFetchedKey(currentKey);
      });

    return () => {
      cancelled = true;
    };
  }, [subTab, language, code, hasCode, selectedId, reloadKey, aiTriggerKey, useAi, provider]);

  // Render Mermaid SVG lazily on the client
  useEffect(() => {
    const src = data?.mermaid_code;
    if (!src) {
      const id = setTimeout(() => {
        setSvgMarkup("");
        setRenderedSrc("");
        setRenderError("");
      }, 0);
      return () => clearTimeout(id);
    }

    let cancelled = false;
    const seq = ++renderSeqRef.current;

    getMermaid()
      .then((mermaid) => mermaid.render(`rx-mermaid-${seq}`, src))
      .then(({ svg }) => {
        if (cancelled) return;
        setSvgMarkup(svg);
        setRenderedSrc(src);
        setRenderError("");
      })
      .catch((err) => {
        if (cancelled) return;
        setSvgMarkup("");
        setRenderedSrc(src);
        setRenderError(String(err?.message || "Could not render Mermaid diagram."));
      });

    return () => {
      cancelled = true;
    };
  }, [data?.mermaid_code]);

  const renderingSvg = Boolean(data?.mermaid_code) && renderedSrc !== data.mermaid_code;
  const isBusy = loading || renderingSvg;

  const eligibility = data?.eligibility || [];
  const astViews = eligibility.filter((d) => d.mode === "ast");
  const hybridViews = eligibility.filter((d) => d.mode === "hybrid");
  const activeMeta = eligibility.find((d) => d.id === data?.selected);

  function selectDiagram(id) {
    setAiTriggerKey(0);
    setSelectedId(id);
  }

  function handleCopyMermaid() {
    if (!data?.mermaid_code) return;
    navigator.clipboard.writeText(data.mermaid_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  function handleExportSvg() {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reviewerx-${data?.selected || "diagram"}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportPng() {
    if (!svgMarkup) return;
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgMarkup, "image/svg+xml");
    const svgEl = doc.querySelector("svg");
    const viewBox = svgEl?.getAttribute("viewBox")?.split(/\s+/).map(Number);
    const width = Math.max(400, Math.ceil(viewBox?.[2] || svgEl?.width?.baseVal?.value || 900));
    const height = Math.max(250, Math.ceil(viewBox?.[3] || svgEl?.height?.baseVal?.value || 600));
    if (svgEl) {
      svgEl.setAttribute("width", String(width));
      svgEl.setAttribute("height", String(height));
      svgEl.removeAttribute("style");
    }
    const serialized = svgEl ? new XMLSerializer().serializeToString(svgEl) : svgMarkup;

    const svgBlob = new Blob([serialized], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    const img = new window.Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#0b1120";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob((pngBlob) => {
        if (!pngBlob) return;
        const pngUrl = URL.createObjectURL(pngBlob);
        const a = document.createElement("a");
        a.href = pngUrl;
        a.download = `reviewerx-${data?.selected || "diagram"}.png`;
        a.click();
        URL.revokeObjectURL(pngUrl);
      }, "image/png");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setRenderError("PNG export failed in this browser. Use Export SVG instead.");
    };
    img.src = url;
  }

  return (
    <div className="space-y-4">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-xs">
          <button
            onClick={() => setSubTab("diagrams")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition cursor-pointer ${
              subTab === "diagrams"
                ? "bg-blue-600 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" /> 10-Diagram Selector
          </button>
          <button
            onClick={() => setSubTab("tracer")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium transition cursor-pointer ${
              subTab === "tracer"
                ? "bg-blue-600 text-white"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Repeat className="w-3.5 h-3.5" /> Loop Tracer
          </button>
        </div>

        {subTab === "diagrams" && data && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="px-2 py-1 rounded-md bg-slate-900 border border-slate-800 text-slate-300 font-mono">
              {language.toUpperCase()} · {data.analysis_basis === "python-ast" ? "Python AST" : "Heuristic Parser"}
            </span>
            <button
              onClick={() => {
                setAiTriggerKey(0);
                setReloadKey((k) => k + 1);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" /> Refresh
            </button>
          </div>
        )}
      </div>

      {subTab === "tracer" ? (
        <LoopTracerPanel
          language={language}
          code={code}
          onLoadLoopDemo={onLoadLoopDemo}
        />
      ) : (
        <>
          {error && (
            <div className="p-3 rounded-lg border border-red-500/40 bg-red-950/40 text-xs text-red-200">
              {error}
            </div>
          )}

          {data && !data.parse_ok && (
            <div className="p-3 rounded-lg border border-amber-500/40 bg-amber-950/30 text-xs text-amber-100">
              Syntax error prevents AST diagram generation: <span className="font-mono">{data.parse_error}</span>
            </div>
          )}

          {/* Smart 10-Diagram Selector */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/90 space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                5 Deterministic AST Views
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {astViews.map((item) => {
                  const isActive = data?.selected === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => item.eligible && selectDiagram(item.id)}
                      disabled={!item.eligible}
                      title={item.reason}
                      className={`text-left p-2.5 rounded-lg border text-xs transition ${
                        isActive
                          ? "border-blue-500 bg-blue-600/20 text-blue-100 cursor-pointer"
                          : item.eligible
                            ? "border-slate-800 bg-slate-950/70 hover:border-slate-600 text-slate-200 cursor-pointer"
                            : "border-slate-800/60 bg-slate-950/30 text-slate-500 cursor-not-allowed"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 font-medium">
                        <span className="truncate">{item.label}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                            item.eligible
                              ? "bg-emerald-500/15 text-emerald-300"
                              : "bg-slate-800 text-slate-500"
                          }`}
                        >
                          {item.eligible ? "Ready" : "N/A"}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400 mt-1 truncate">{item.reason}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-slate-800 bg-slate-900/90 space-y-2.5">
              <div className="text-xs font-semibold uppercase tracking-wider text-indigo-400">
                5 Hybrid Grounded Views
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {hybridViews.map((item) => {
                  const isActive = data?.selected === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => item.eligible && selectDiagram(item.id)}
                      disabled={!item.eligible}
                      title={item.reason}
                      className={`text-left p-2.5 rounded-lg border text-xs transition ${
                        isActive
                          ? "border-indigo-500 bg-indigo-600/20 text-indigo-100 cursor-pointer"
                          : item.eligible
                            ? "border-slate-800 bg-slate-950/70 hover:border-slate-600 text-slate-200 cursor-pointer"
                            : "border-slate-800/60 bg-slate-950/30 text-slate-500 cursor-not-allowed"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5 font-medium">
                        <span className="truncate">{item.label}</span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                            item.eligible
                              ? "bg-indigo-500/20 text-indigo-300"
                              : "bg-slate-800 text-slate-500"
                          }`}
                        >
                          {item.eligible ? "Ready" : "N/A"}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400 mt-1 truncate">{item.reason}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Diagram Viewer */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/90 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 bg-slate-900">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                <span>{activeMeta?.label || "Diagram Preview"}</span>
                {data?.ai_enhanced && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                    AI Refined ({data.ai_model})
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {activeMeta?.mode === "hybrid" && activeMeta?.eligible && (
                  <button
                    onClick={() => setAiTriggerKey((k) => k + 1)}
                    disabled={loading}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-200 text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" /> Enhance with AI
                  </button>
                )}
                <button
                  onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.15).toFixed(2))))}
                  title="Zoom out"
                  className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="text-[11px] font-mono text-slate-400 w-10 text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.15).toFixed(2))))}
                  title="Zoom in"
                  className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}
                  title="Reset view"
                  className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setShowRaw((s) => !s)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs cursor-pointer"
                >
                  <Code className="w-3.5 h-3.5" /> {showRaw ? "Hide Code" : "Mermaid"}
                </button>
                <button
                  onClick={handleExportSvg}
                  disabled={!svgMarkup}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 text-xs cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> SVG
                </button>
                <button
                  onClick={handleExportPng}
                  disabled={!svgMarkup}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 disabled:opacity-40 text-blue-200 text-xs cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5" /> PNG
                </button>
              </div>
            </div>

            {showRaw && data?.mermaid_code && (
              <div className="p-3 border-b border-slate-800 bg-slate-950 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>Generated Mermaid Source</span>
                  <button
                    onClick={handleCopyMermaid}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                  >
                    {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <pre className="text-xs font-mono text-emerald-200 overflow-x-auto max-h-48 whitespace-pre">
                  {data.mermaid_code}
                </pre>
              </div>
            )}

            <div
              className="relative h-[480px] overflow-hidden bg-[#0b1120] select-none cursor-grab active:cursor-grabbing flex items-center justify-center"
              onMouseDown={(e) => {
                dragRef.current = {
                  active: true,
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: pan.x,
                  origY: pan.y,
                };
              }}
              onMouseMove={(e) => {
                if (!dragRef.current.active) return;
                setPan({
                  x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
                  y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
                });
              }}
              onMouseUp={() => {
                dragRef.current.active = false;
              }}
              onMouseLeave={() => {
                dragRef.current.active = false;
              }}
            >
              {isBusy && (
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Analyzing code structure &amp; rendering diagram...</span>
                </div>
              )}

              {!isBusy && renderError && (
                <div className="p-4 max-w-md text-center space-y-2 text-xs text-amber-200">
                  <p>{renderError}</p>
                  <button
                    onClick={() => setShowRaw(true)}
                    className="px-3 py-1 rounded bg-slate-800 text-slate-200 cursor-pointer"
                  >
                    Inspect Raw Mermaid Code
                  </button>
                </div>
              )}

              {!isBusy && !renderError && svgMarkup && (
                <div
                  style={{
                    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                    transformOrigin: "center center",
                  }}
                  className="rx-mermaid-stage p-4 w-full h-full flex items-center justify-center"
                  dangerouslySetInnerHTML={{ __html: svgMarkup }}
                />
              )}

              {!isBusy && !renderError && !svgMarkup && (
                <p className="text-xs text-slate-500">
                  No diagram available for the current selection.
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
