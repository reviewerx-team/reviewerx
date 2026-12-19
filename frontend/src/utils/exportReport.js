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

export function downloadMarkdownReport(result, code) {
    if (!result) return;
    const fence = getMarkdownFence(code);
    const lines = [
        `# ReviewerX Code Review Report`,
        `- **Language:** ${result.language.toUpperCase()}`,
        `- **Generated:** ${new Date().toLocaleString()}`,
        `- **Summary:** ${result.error_count} error(s), ${result.warning_count} warning(s), ${result.total_findings} total finding(s)`,
        result.ai_summary ? `- **AI Overview:** ${result.ai_summary}` : null,
        "",
        "## Findings",
        ...result.findings.map(
            (f, i) =>
                `${i + 1}. **[${f.severity.toUpperCase()}] Line ${f.line ?? "—"} (${f.tool}${f.code ? " " + f.code : ""
                })**: ${f.message}\n` +
                (f.explanation ? `   - *AI Explanation:* ${f.explanation}\n` : "") +
                (f.suggestion ? `   - *Suggested Fix:* ${f.suggestion}\n` : "")
        ),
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

export function exportPdfReport(result, code) {
    if (!result) return;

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

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <title>ReviewerX Report — ${escapeHtml(result.language.toUpperCase())}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; max-width: 820px; margin: 36px auto; padding: 0 24px; line-height: 1.55; }
    h1 { margin: 0 0 4px; font-size: 24px; }
    .sub { color: #475569; font-size: 13px; margin: 0 0 20px; }
    .summary { border: 1px solid #cbd5e1; border-left: 4px solid #2563eb; padding: 14px 16px; border-radius: 6px; margin-bottom: 22px; background: #f8fafc; }
    h2 { font-size: 16px; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin: 24px 0 12px; }
    .finding { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; margin-bottom: 12px; page-break-inside: avoid; }
    .finding-head { display: flex; align-items: center; gap: 8px; font-size: 12px; margin-bottom: 6px; }
    .badge { color: #fff; font-weight: 700; padding: 2px 7px; border-radius: 4px; font-size: 10px; }
    .meta { color: #64748b; font-family: monospace; }
    .line { margin-left: auto; color: #1d4ed8; font-family: monospace; font-weight: 600; }
    .msg { margin: 0 0 8px; font-weight: 600; font-size: 14px; }
    .box { margin: 6px 0 0; padding: 8px 10px; border-radius: 6px; font-size: 12.5px; }
    .ai { background: #eef2ff; border: 1px solid #c7d2fe; }
    .fix { background: #f1f5f9; border: 1px solid #cbd5e1; }
    pre { background: #0f172a; color: #f8fafc; padding: 14px; border-radius: 8px; font-size: 12px; overflow-x: auto; white-space: pre-wrap; }
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <h1>ReviewerX — Code Review Report</h1>
  <p class="sub">Language: <strong>${escapeHtml(result.language.toUpperCase())}</strong> · Generated: ${escapeHtml(new Date().toLocaleString())}</p>

  <div class="summary">
    <strong>Summary:</strong> ${result.error_count} error(s), ${result.warning_count} warning(s), ${result.total_findings} total finding(s)
    ${result.ai_summary ? `<p style="margin:8px 0 0;font-size:13.5px;">${escapeHtml(result.ai_summary)}</p>` : ""}
    <p style="margin:8px 0 0;font-size:11.5px;color:#64748b;">${escapeHtml(result.disclaimer)}</p>
  </div>

  <h2>Diagnostic Findings</h2>
  ${findingsHtml}

  <h2>Submitted Source Code</h2>
  <pre>${escapeHtml(code)}</pre>
</body>
</html>`;

    const win = window.open("", "_blank");
    if (!win) {
        alert("Please allow pop-ups to export the PDF report.");
        return;
    }
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 250);
}