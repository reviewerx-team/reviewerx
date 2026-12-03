import { useEffect, useState } from "react";

export default function App() {
  const [health, setHealth] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("http://127.0.0.1:8000/health")
      .then((res) => res.json())
      .then((data) => setHealth(data))
      .catch(() => setError("Cannot reach FastAPI backend on port 8000."));
  }, []);

  return (
    <div style={{ minHeight: "100vh", background: "#0f172a", color: "#f8fafc", padding: "40px", fontFamily: "system-ui, sans-serif" }}>
      <h1 style={{ marginBottom: "8px" }}>ReviewerX — Code Review Studio</h1>
      <p style={{ color: "#94a3b8", marginBottom: "28px" }}>Phase 0 Connection Check</p>

      {error && <p style={{ color: "#f87171" }}>{error}</p>}
      {!health && !error && <p>Checking analysis engine...</p>}

      {health && (
        <div style={{ background: "#1e293b", padding: "24px", borderRadius: "12px", maxWidth: "480px" }}>
          <p style={{ color: "#4ade80", fontWeight: 600 }}>● Analysis engine {health.status}</p>
          <p>
            Database:{" "}
            <strong style={{ color: health.database_connected ? "#4ade80" : "#f87171" }}>
              {health.database_connected ? `Connected (${health.database})` : `Error: ${health.database}`}
            </strong>
          </p>
          <p style={{ marginTop: "16px", marginBottom: "8px", color: "#94a3b8" }}>Detected Language Tools:</p>
          <ul style={{ listStyle: "none", padding: 0, margin: 0, lineHeight: 1.8 }}>
            {Object.entries(health.tools).map(([tool, installed]) => (
              <li key={tool}>
                {installed ? "✅" : "⚠️"} <strong>{tool}</strong> — {installed ? "Ready" : "Not installed yet"}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}