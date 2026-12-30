function escapeHtml(str) {
    return String(str ?? "")
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}

function getMarkdownFence(code) {
    const matches = String(code ?? "").match(/~+/g) || [];
    const maxLen = matches.reduce((max, run) => Math.max(max, run.length), 0);
    return "~".repeat(Math.max(3, maxLen + 1));
}

export function downloadMarkdownReport(result, code, deep = null) {
    if (!result) return;
    const fence = getMarkdownFence(code);
    const grade = deep?.composite_grade;
    const complexity = deep?.complexity;
    const taint = deep?.taint;
    const smells = deep?.smells;

    const lines = [
        `# ReviewerX Code Review Report`,
        `- **Language:** ${result.language.toUpperCase()}`,
        `- **Generated:** ${new Date().toLocaleString()}`,
        `- **Summary:** ${result.error_count} error(s), ${result.warning_count} warning(s), ${result.total_findings} total finding(s)`,
        grade ? `- **Composite Quality Grade:** **${grade.grade}** (${grade.score}/100)` : null,
        complexity ? `- **Big-O Complexity:** Time \`${complexity.overall_time}\` · Space \`${complexity.overall_space}\` (${complexity.analysis_basis})` : null,
        taint ? `- **OWASP Taint Flows:** ${taint.flow_count}` : null,
        smells ? `- **Code Smells:** ${smells.smell_count}` : null,
        result.ai_summary ? `- **AI Overview:** ${result.ai_summary}` : null,
        result.ai_model ? `- **AI Model:** \`${result.ai_model}\`` : null,
        "",
        "## Findings",
        ...(result.findings.length === 0
            ? ["No static issues detected."]
            : result.findings.map(
                (f, i) =>
                    `${i + 1}. **[${f.severity.toUpperCase()}] Line ${f.line ?? "—"} (${f.tool}${f.code ? " " + f.code : ""})**: ${f.message}\n` +
                    (f.explanation ? `   - *AI Explanation:* ${f.explanation}\n` : "") +
                    (f.suggestion ? `   - *Suggested Fix:* ${f.suggestion}\n` : "")
            )),
        ...(taint?.flows?.length
            ? [
                "",
                "## OWASP Security Taint Flows",
                ...taint.flows.map(
                    (fl, i) =>
                        `${i + 1}. **[${fl.severity.toUpperCase()}] ${fl.owasp} (${fl.cwe})**: ${fl.source} (L${fl.source_line}) → ${fl.sink}\n   - *Fix:* ${fl.fix}`
                ),
            ]
            : []),
        ...(smells?.smells?.length
            ? [
                "",
                "## Code Smells",
                ...smells.smells.map(
                    (sm, i) =>
                        `${i + 1}. **[${sm.severity.toUpperCase()}] ${sm.type} (Line ${sm.line})**: ${sm.message}\n   - *Tip:* ${sm.suggestion}`
                ),
            ]
            : []),
        "",
        "## Submitted Code",
        fence + result.language,
        code,
        fence,
    ].filter((line) => line !== null);

    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `reviewerx-report-${result.language}.md`;
    a.click();
    URL.revokeObjectURL(url);
}

export function exportPdfReport(result, code, deep = null, onNotify = null) {
    if (!result) return;
    const grade = deep?.composite_grade;
    const complexity = deep?.complexity;
    const taint = deep?.taint;
    const smells = deep?.smells;

    const metricsHtml = deep
        ? `
      <div class="metrics">
        <div class="card"><div class="label">Composite Grade</div><div class="val">${escapeHtml(grade?.grade ?? "—")} (${escapeHtml(grade?.score ?? "—")}/100)</div></div>
        <div class="card"><div class="label">Big-O Time / Space</div><div class="val mono">${escapeHtml(complexity?.overall_time ?? "—")} / ${escapeHtml(complexity?.overall_space ?? "—")}</div></div>
        <div class="card"><div class="label">OWASP Taint Flows</div><div class="val">${escapeHtml(taint?.flow_count ?? 0)}</div></div>
        <div class="card"><div class="label">Code Smells</div><div class="val">${escapeHtml(smells?.smell_count ?? 0)}</div></div>
      </div>`
        : "";

    const findingsHtml =
        result.findings.length === 0
            ? `<p style="color:#047857;font-weight:600;">No static issues detected.</p>`
            : result.findings
                .map((f) => {
                    const badgeColor =
                        f.severity === "error"
                            ? "#dc2626"
                            : f.severity === "warning"
                                ? "#d97706"
                                : "#0284c7";
                    return `
              <div class="finding">
                <div class="finding-head">
                  <span class="badge" style="background:${badgeColor};">${escapeHtml(f.severity.toUpperCase())}</span>
                  <span class="meta">${escapeHtml(f.tool)}${f.code ? " · " + escapeHtml(f.code) : ""}</span>
                  ${f.line ? `<span class="line">Line ${f.line}${f.column ? ":" + f.column : ""}</span>` : ""}
                </div>
                <p class="msg">${escapeHtml(f.message)}</p>
                ${f.explanation ? `<p class="box ai"><strong>AI Explanation:</strong> ${escapeHtml(f.explanation)}</p>` : ""}
                ${f.suggestion ? `<p class="box fix"><strong>Suggested Fix:</strong> ${escapeHtml(f.suggestion)}</p>` : ""}
              </div>
            `;
                })
                .join("");

    const taintHtml = taint?.flows?.length
        ? `<h2>OWASP Security Taint Flows</h2>` +
          taint.flows
              .map(
                  (fl) => `
              <div class="finding">
                <div class="finding-head">
                  <span class="badge" style="background:#b91c1c;">${escapeHtml(fl.severity.toUpperCase())}</span>
                  <span class="meta">${escapeHtml(fl.owasp)} · ${escapeHtml(fl.cwe)}</span>
                  <span class="line">Line ${escapeHtml(fl.sink_line)}</span>
                </div>
                <p class="msg mono">${escapeHtml(fl.source)} (L${escapeHtml(fl.source_line)}) → ${escapeHtml(fl.sink)}</p>
                <p class="box fix"><strong>Fix:</strong> ${escapeHtml(fl.fix)}</p>
              </div>`
              )
              .join("")
        : "";

    const smellsHtml = smells?.smells?.length
        ? `<h2>Code Smells</h2>` +
          smells.smells
              .map(
                  (sm) => `
              <div class="finding">
                <div class="finding-head">
                  <span class="badge" style="background:#b45309;">${escapeHtml(sm.severity.toUpperCase())}</span>
                  <span class="meta">${escapeHtml(sm.type.replaceAll("_", " "))}</span>
                  <span class="line">Line ${escapeHtml(sm.line)}</span>
                </div>
                <p class="msg">${escapeHtml(sm.message)}</p>
                <p class="box fix"><strong>Tip:</strong> ${escapeHtml(sm.suggestion)}</p>
              </div>`
              )
              .join("")
        : "";

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>ReviewerX Report — ${escapeHtml(result.language.toUpperCase())}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; max-width: 820px; margin: 36px auto; padding: 0 24px; line-height: 1.55; }
    .brand { display: flex; align-items: center; gap: 12px; margin-bottom: 6px; }
    .brand h1 { margin: 0; font-size: 24px; letter-spacing: -0.02em; }
    .brand h1 .x { color: #2563eb; }
    .brand .tag { font-size: 11px; color: #059669; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; }
    h1 { margin: 0 0 4px; font-size: 24px; }
    .sub { color: #475569; font-size: 13px; margin: 0 0 20px; }
    .summary { border: 1px solid #cbd5e1; border-left: 4px solid #2563eb; padding: 14px 16px; border-radius: 8px; margin-bottom: 18px; background: #f8fafc; }
    .metrics { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 20px; }
    .card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; background: #ffffff; }
    .card .label { font-size: 11px; color: #64748b; }
    .card .val { font-size: 15px; font-weight: 700; margin-top: 2px; }
    .mono { font-family: ui-monospace, SFMono-Regular, monospace; }
    h2 { font-size: 16px; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin: 22px 0 12px; }
    .finding { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; margin-bottom: 12px; page-break-inside: avoid; }
    .finding-head { display: flex; align-items: center; gap: 8px; font-size: 12px; margin-bottom: 6px; }
    .badge { color: #fff; font-weight: 700; padding: 2px 7px; border-radius: 4px; font-size: 10px; }
    .meta { color: #64748b; font-family: monospace; }
    .line { margin-left: auto; color: #1d4ed8; font-family: monospace; font-weight: 600; }
    .msg { margin: 0 0 8px; font-weight: 600; font-size: 13.5px; }
    .box { margin: 6px 0 0; padding: 8px 10px; border-radius: 6px; font-size: 12px; }
    .ai { background: #eef2ff; border: 1px solid #c7d2fe; }
    .fix { background: #f1f5f9; border: 1px solid #cbd5e1; }
    pre { background: #09111f; color: #f8fafc; padding: 14px; border-radius: 8px; font-size: 12px; overflow-x: auto; white-space: pre-wrap; }
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <div class="brand">
    <svg width="36" height="36" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="3" y="3" width="58" height="58" rx="15" fill="#080D1A" />
      <path d="M14 17 H24.5 L34.5 32 L24.5 47 H14 L24 32 Z" fill="#2563EB" />
      <path d="M50 17 H39.5 L29.5 32 L39.5 47 H50 L40 32 Z" fill="#22D3EE" />
      <path d="M32 23.2 L38.8 32 L32 40.8 L25.2 32 Z" fill="#10B981" />
      <path d="M32 26.8 L35.8 32 L32 37.2 L28.2 32 Z" fill="#ECFDF5" />
    </svg>
    <div>
      <h1>Reviewer<span class="x">X</span> — Code Review Report</h1>
      <div class="tag">Ship Verified Code</div>
    </div>
  </div>
  <p class="sub">Language: <strong>${escapeHtml(result.language.toUpperCase())}</strong> · Generated: ${escapeHtml(new Date().toLocaleString())}${result.ai_model ? ` · Model: ${escapeHtml(result.ai_model)}` : ""}</p>

  <div class="summary">
    <strong>Summary:</strong> ${result.error_count} error(s), ${result.warning_count} warning(s), ${result.total_findings} total finding(s)
    ${result.ai_summary ? `<p style="margin:8px 0 0;font-size:13.5px;">${escapeHtml(result.ai_summary)}</p>` : ""}
    <p style="margin:8px 0 0;font-size:11.5px;color:#64748b;">${escapeHtml(result.disclaimer)}</p>
  </div>

  ${metricsHtml}

  <h2>Diagnostic Findings</h2>
  ${findingsHtml}

  ${taintHtml}
  ${smellsHtml}

  <h2>Submitted Source Code</h2>
  <pre>${escapeHtml(code)}</pre>
</body>
</html>`;

    const win = window.open("", "_blank");
    if (!win) {
        const msg = "Please allow pop-ups in your browser to export the PDF report.";
        if (onNotify) onNotify(msg, "error");
        else alert(msg);
        return;
    }
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
}
