import { useEffect, useState } from "react";
import { MessageSquare, Send } from "lucide-react";
import { askReviewerX } from "../api/client";
import BrandLogo from "./BrandLogo";

const QUICK_PROMPTS = [
    "Explain the main issue here in simple words",
    "How can I make this code cleaner or faster?",
    "What edge cases could break this code?",
];

export default function BugChat({ language, code, findings, mode, resetKey, provider }) {
    const [messages, setMessages] = useState([]);
    const [input, setInput] = useState("");
    const [loading, setLoading] = useState(false);

    // Reset chat when user switches language, uploads a file, or loads a saved review
    useEffect(() => {
        setMessages([]);
    }, [language, resetKey]);

    async function sendQuestion(questionText) {
        const q = questionText.trim();
        if (!q || !code.trim() || loading) return;

        const updated = [...messages, { role: "user", text: q }];
        setMessages(updated);
        setInput("");
        setLoading(true);

        try {
            const res = await askReviewerX(language, code, findings, q, mode, updated, provider);
            const reply = res.success
                ? res.answer
                : res.error || "Could not answer right now.";
            setMessages((prev) => [...prev, { role: "assistant", text: reply }]);
        } catch (err) {
            setMessages((prev) => [
                ...prev,
                { role: "assistant", text: `Error: ${err.message}` },
            ]);
        } finally {
            setLoading(false);
        }
    }

    function handleMouseMove(e) {
        const rect = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.setProperty("--mx", `${e.clientX - rect.left}px`);
        e.currentTarget.style.setProperty("--my", `${e.clientY - rect.top}px`);
    }

    return (
        <div
            onMouseMove={handleMouseMove}
            className="rx-panel rx-spotlight mt-5 rounded-2xl overflow-hidden"
        >
            <div className="relative z-[1] flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/80 bg-[#0b1120]/90">
                <div className="flex items-center gap-2 text-sm font-display font-semibold text-slate-100">
                    <MessageSquare className="w-4 h-4 text-cyan-400" />
                    <span>Ask ReviewerX Mentor</span>
                    <span className="text-[11px] font-sans font-normal text-slate-400">
                        (grounded in your {language.toUpperCase()} code &amp; findings)
                    </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                    {QUICK_PROMPTS.map((prompt) => (
                        <button
                            key={prompt}
                            onClick={() => sendQuestion(prompt)}
                            disabled={loading || !code.trim()}
                            className="text-[11px] px-2.5 py-1 rounded-full border border-slate-700/80 bg-[#09111f] hover:border-cyan-500/55 hover:text-cyan-200 text-slate-300 transition cursor-pointer disabled:opacity-40"
                        >
                            {prompt}
                        </button>
                    ))}
                </div>
            </div>

            {messages.length > 0 && (
                <div className="relative z-[1] max-h-64 overflow-y-auto p-4 space-y-2.5 bg-[#050811]/60">
                    {messages.map((m, idx) => (
                        <div
                            key={idx}
                            className={`rx-fade-up p-3 rounded-xl text-xs leading-relaxed whitespace-pre-wrap ${
                                m.role === "user"
                                    ? "bg-blue-600/20 border border-blue-500/35 text-blue-100 ml-10"
                                    : "bg-[#0b1120] border border-slate-800 text-slate-200 mr-10"
                            }`}
                        >
                            <div className="flex items-center gap-1.5 text-[10px] font-mono font-semibold uppercase tracking-wider mb-1 text-slate-400">
                                {m.role === "assistant" && <BrandLogo size={16} variant="bare" />}
                                <span>{m.role === "user" ? "You" : "ReviewerX Mentor"}</span>
                            </div>
                            {m.text}
                        </div>
                    ))}
                    {loading && (
                        <div className="flex items-center gap-2.5 text-xs text-slate-400 px-3 py-2 rounded-xl bg-[#0b1120] border border-slate-800 w-fit">
                            <BrandLogo size={18} variant="bare" animated />
                            <span>Thinking</span>
                            <span className="inline-flex items-center gap-1">
                                <span className="rx-dot w-1.5 h-1.5 rounded-full bg-cyan-400" />
                                <span className="rx-dot rx-dot-2 w-1.5 h-1.5 rounded-full bg-blue-400" />
                                <span className="rx-dot rx-dot-3 w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            </span>
                        </div>
                    )}
                </div>
            )}

            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    sendQuestion(input);
                }}
                className="relative z-[1] flex items-center gap-2 p-3 border-t border-slate-800/80 bg-[#0b1120]/90"
            >
                <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask a follow-up question about your code or any finding..."
                    className="rx-input flex-1 rounded-xl px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <button
                    type="submit"
                    disabled={loading || !input.trim() || !code.trim()}
                    className="rx-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                    <Send className="w-3.5 h-3.5" /> Ask
                </button>
            </form>
        </div>
    );
}