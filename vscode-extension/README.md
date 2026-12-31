# ReviewerX VS Code Extension

Zero-dependency VS Code extension bringing **ReviewerX** inline diagnostics, grounded AI explanations, Big-O complexity audits, and OWASP taint-flow findings directly into your editor.

## Features
- **ReviewerX: Review Active File** — runs `/api/review` on Python, JavaScript, Java, and C++ files, renders inline squiggles (`DiagnosticCollection`), and prints explanations + suggested fixes in the **ReviewerX** Output Channel.
- **ReviewerX: Deep Audit (Big-O & OWASP)** — runs `/api/analyze-deep` to display Composite A–F Grade, Time/Space Big-O, OWASP taint flows, and code smells.
- **ReviewerX: Clear Diagnostics** — clears inline markers and output.

## Configuration
| Setting | Default | Purpose |
| :--- | :--- | :--- |
| `reviewerx.apiBase` | `https://reviewerx.onrender.com` | ReviewerX backend URL (use `http://localhost:8000` for local/Ollama mode) |
| `reviewerx.mode` | `developer` | Explanation style (`beginner` or `developer`) |
| `reviewerx.useAi` | `true` | Enable grounded AI explanations & suggested fixes |

## Local Development / Packaging
1. Open the `vscode-extension/` folder in VS Code and press **F5** to launch an Extension Development Host.
2. To package a `.vsix` installer: `npx --yes @vscode/vsce package`.
