let mermaidModPromise = null;

export async function getThemedMermaid(theme = "dark") {
  if (!mermaidModPromise) {
    mermaidModPromise = import("mermaid").then((mod) => mod.default);
  }
  const m = await mermaidModPromise;
  const isLight = theme === "light";
  m.initialize({
    startOnLoad: false,
    theme: isLight ? "default" : "dark",
    securityLevel: "strict",
    flowchart: { htmlLabels: false, curve: "basis" },
    sequence: { useMaxWidth: true },
  });
  return m;
}
