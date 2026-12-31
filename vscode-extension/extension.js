/* eslint-env node */
"use strict";

const vscode = require("vscode");

const LANG_MAP = {
  python: "python",
  javascript: "javascript",
  javascriptreact: "javascript",
  java: "java",
  cpp: "cpp",
  c: "cpp",
};

function getConfig() {
  const cfg = vscode.workspace.getConfiguration("reviewerx");
  return {
    apiBase: String(cfg.get("apiBase", "https://reviewerx.onrender.com")).replace(/\/+$/, ""),
    mode: String(cfg.get("mode", "developer")),
    useAi: Boolean(cfg.get("useAi", true)),
  };
}

function toSeverity(sev) {
  if (sev === "error") return vscode.DiagnosticSeverity.Error;
  if (sev === "warning") return vscode.DiagnosticSeverity.Warning;
  return vscode.DiagnosticSeverity.Information;
}

async function postJson(url, body) {
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`;
    try {
      const data = await resp.json();
      if (data && data.detail) detail = String(data.detail);
    } catch {
      // ignore non-JSON body
    }
    throw new Error(detail);
  }
  return resp.json();
}

function activate(context) {
  const diagnostics = vscode.languages.createDiagnosticCollection("reviewerx");
  const output = vscode.window.createOutputChannel("ReviewerX");

  async function reviewActiveFile() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      vscode.window.showInformationMessage("ReviewerX: Open a Python, JS, Java, or C++ file first.");
      return;
    }
    const doc = editor.document;
    const language = LANG_MAP[doc.languageId];
    if (!language) {
      vscode.window.showWarningMessage(`ReviewerX: Language '${doc.languageId}' is not supported yet.`);
      return;
    }
    const code = doc.getText();
    if (!code.trim()) {
      vscode.window.showWarningMessage("ReviewerX: Active file is empty.");
      return;
    }
    const cfg = getConfig();

    await vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `ReviewerX: Reviewing ${language.toUpperCase()} file...`,
        cancellable: false,
      },
      async () => {
        try {
          const data = await postJson(`${cfg.apiBase}/api/review`, {
            language,
            code,
            mode: cfg.mode,
            use_ai: cfg.useAi,
          });

          const diags = (data.findings || [])
            .filter((f) => typeof f.line === "number" && f.line > 0)
            .map((f) => {
              const lineIdx = Math.max(0, Math.min(f.line - 1, doc.lineCount - 1));
              const lineLen = doc.lineAt(lineIdx).text.length || 1;
              const colIdx = Math.max(0, (f.column || 1) - 1);
              const range = new vscode.Range(lineIdx, colIdx, lineIdx, Math.max(colIdx + 1, lineLen));
              const d = new vscode.Diagnostic(range, `[${f.tool}] ${f.message}`, toSeverity(f.severity));
              d.source = "ReviewerX";
              if (f.code) d.code = f.code;
              return d;
            });

          diagnostics.set(doc.uri, diags);
          output.clear();
          output.appendLine(`ReviewerX — ${doc.fileName}`);
          output.appendLine(
            `Summary: ${data.error_count} error(s), ${data.warning_count} warning(s), ${data.total_findings} finding(s)`
          );
          if (data.ai_summary) output.appendLine(`\nAI Summary: ${data.ai_summary}`);
          if (data.ai_notice) output.appendLine(`\nNotice: ${data.ai_notice}`);
          for (const f of data.findings || []) {
            output.appendLine(`\n[${String(f.severity).toUpperCase()}] L${f.line || "?"} (${f.tool}) ${f.message}`);
            if (f.explanation) output.appendLine(`  Explain: ${f.explanation}`);
            if (f.suggestion) output.appendLine(`  Fix: ${f.suggestion}`);
          }
          if (data.fixed_code) {
            output.appendLine("\n--- AI Suggested Fix ---\n" + data.fixed_code);
          }
          output.show(true);
          vscode.window.showInformationMessage(
            `ReviewerX: ${data.error_count} error(s), ${data.warning_count} warning(s).`
          );
        } catch (err) {
          vscode.window.showErrorMessage(`ReviewerX failed: ${err.message}`);
        }
      }
    );
  }

  async function deepAuditActiveFile() {
    const editor = vscode.window.activeTextEditor;
    if (!editor) return;
    const doc = editor.document;
    const language = LANG_MAP[doc.languageId];
    if (!language) {
      vscode.window.showWarningMessage(`ReviewerX: Language '${doc.languageId}' is not supported yet.`);
      return;
    }
    const cfg = getConfig();
    try {
      const res = await postJson(`${cfg.apiBase}/api/analyze-deep`, {
        language,
        code: doc.getText(),
      });
      const g = res.composite_grade || {};
      const c = res.complexity || {};
      const t = res.taint || {};
      const s = res.smells || {};
      output.clear();
      output.appendLine(`ReviewerX Deep Audit — ${doc.fileName}`);
      output.appendLine(`Composite Grade: ${g.grade || "?"} (${g.score ?? "?"}/100)`);
      output.appendLine(`Complexity: Time ${c.overall_time || "N/A"} | Space ${c.overall_space || "N/A"} (${c.analysis_basis || "static"})`);
      output.appendLine(`OWASP Taint Flows: ${t.flow_count || 0}`);
      for (const fl of t.flows || []) {
        output.appendLine(`  - [${fl.cwe}] ${fl.source} -> ${fl.sink} (${fl.owasp})`);
      }
      output.appendLine(`Code Smells: ${s.smell_count || 0}`);
      for (const sm of s.smells || []) {
        output.appendLine(`  - L${sm.line || "?"} [${sm.severity}] ${sm.message}`);
      }
      output.show(true);
      vscode.window.showInformationMessage(
        `ReviewerX Audit: Grade ${g.grade || "?"} (${g.score ?? "?"}/100) · Time ${c.overall_time || "N/A"} · ${t.flow_count || 0} taint flow(s)`
      );
    } catch (err) {
      vscode.window.showErrorMessage(`ReviewerX Audit failed: ${err.message}`);
    }
  }

  context.subscriptions.push(
    diagnostics,
    output,
    vscode.commands.registerCommand("reviewerx.reviewFile", reviewActiveFile),
    vscode.commands.registerCommand("reviewerx.deepAudit", deepAuditActiveFile),
    vscode.commands.registerCommand("reviewerx.clearDiagnostics", () => {
      diagnostics.clear();
      output.clear();
    })
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
