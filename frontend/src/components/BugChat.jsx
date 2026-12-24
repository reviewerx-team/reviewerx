import { useEffect, useState } from "react";
import { MessageSquare, Send, Loader2, Sparkles } from "lucide-react";
import { askReviewerX } from "../api/client";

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

    return (
        <div className="mt-5 rounded-xl border border-slate-800 bg-slate-900/90 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-slate-800 bg-slate-900">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
                    <MessageSquare className="w-4 h-4 text-blue-400" />
                    <span>Ask ReviewerX Mentor</span>
                    <span className="text-[11px] font-normal text-slate-400">
                        (grounded in your current {language.toUpperCase()} code &amp; findings)
                    </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                    {QUICK_PROMPTS.map((prompt) => (
                        <button
                            key={prompt}
                            onClick={() => sendQuestion(prompt)}
                            disabled={loading || !code.trim()}
                            className="text-[11px] px-2.5 py-1 rounded-full border border-slate-700 bg-slate-800/80 hover:border-blue-500/60 hover:text-blue-200 text-slate-300 transition cursor-pointer disabled:opacity-40"
                        >
                            {prompt}
                        </button>
                    ))}
                </div>
            </div>

            {messages.length > 0 && (
                <div className="max-h-60 overflow-y-auto p-4 space-y-2.5 bg-slate-950/50">
                    {messages.map((m, idx) => (
                        <div
                            key={idx}
                            className={`p-3 rounded-lg text-xs leading-relaxed whitespace-pre-wrap ${m.role === "user"
                                    ? "bg-blue-600/20 border border-blue-500/30 text-blue-100 ml-10"
                                    : "bg-slate-900 border border-slate-800 text-slate-200 mr-10"
                                }`}
                        >
                            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider mb-1 text-slate-400">
                                {m.role === "assistant" && <Sparkles className="w-3 h-3 text-indigo-400" />}
                                <span>{m.role === "user" ? "You" : "ReviewerX Mentor"}</span>
                            </div>
                            {m.text}
                        </div>
                    ))}
                    {loading && (
                        <div className="flex items-center gap-2 text-xs text-slate-400 px-2">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Thinking...
                        </div>
                    )}
                </div>
            )}

            <form
                onSubmit={(e) => {
                    e.preventDefault();
                    sendQuestion(input);
                }}
                className="flex items-center gap-2 p-3 border-t border-slate-800 bg-slate-900"
            >
                <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask a follow-up question about your code or any finding..."
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
                <button
                    type="submit"
                    disabled={loading || !input.trim() || !code.trim()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-medium transition cursor-pointer"
                >
                    <Send className="w-3.5 h-3.5" /> Ask
                </button>
            </form>
        </div>
    );
}