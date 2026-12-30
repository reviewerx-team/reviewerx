import {
  downloadMarkdownReport,
  exportPdfReport,
} from "../src/utils/exportReport.js";

let captured = "";
globalThis.Blob = class {
  constructor(parts) {
    captured = parts.join("");
  }
};
globalThis.URL = { createObjectURL: () => "blob:x", revokeObjectURL: () => {} };
globalThis.document = { createElement: () => ({ click() {} }) };

downloadMarkdownReport(
  {
    language: "python",
    error_count: 1,
    warning_count: 0,
    total_findings: 1,
    ai_summary: "Test",
    ai_model: "gemini",
    findings: [{ severity: "error", line: 1, tool: "ruff", code: "F821", message: "undef" }],
    disclaimer: "d",
  },
  'x = "~~~"',
  {
    composite_grade: { grade: "B", score: 85 },
    complexity: { overall_time: "O(n)", overall_space: "O(1)", analysis_basis: "python-ast" },
    taint: {
      flow_count: 1,
      flows: [
        {
          severity: "high",
          owasp: "A03",
          cwe: "CWE-89",
          source: "u",
          source_line: 1,
          sink: "db",
          sink_line: 2,
          fix: "param",
        },
      ],
    },
    smells: {
      smell_count: 1,
      smells: [{ severity: "low", type: "magic_number", line: 3, message: "m", suggestion: "s" }],
    },
  }
);

if (!captured.includes("~~~~python")) throw new Error("Dynamic tilde fence failed");
if (!captured.includes("**B** (85/100)")) throw new Error("Composite grade missing in MD");
if (!captured.includes("CWE-89")) throw new Error("OWASP taint missing in MD");

let html = "";
globalThis.window = {
  open: () => ({
    document: {
      write: (h) => {
        html = h;
      },
      close: () => {},
    },
    focus: () => {},
  }),
};
globalThis.setTimeout = () => 0;

exportPdfReport(
  {
    language: "python",
    error_count: 1,
    warning_count: 0,
    total_findings: 1,
    findings: [{ severity: "error", line: 1, tool: "ruff", message: "<script>alert(1)</script>" }],
    disclaimer: "d",
  },
  "<b>code</b>",
  {
    composite_grade: { grade: "C", score: 70 },
    complexity: { overall_time: "O(n^2)", overall_space: "O(1)" },
    taint: { flow_count: 0, flows: [] },
    smells: { smell_count: 0, smells: [] },
  }
);

if (html.includes("<script>alert(1)</script>")) throw new Error("XSS not escaped in PDF!");
if (!html.includes("&lt;script&gt;alert(1)&lt;/script&gt;")) throw new Error("Escaped finding missing");
if (!html.includes("Ship Verified Code")) throw new Error("Prism X PDF tagline missing");
console.log("EXPORT_REPORT_TEST_OK");
