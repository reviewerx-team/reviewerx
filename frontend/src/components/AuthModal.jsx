import { useState } from "react";
import { X, Loader2 } from "lucide-react";
import { supabase } from "../api/supabase";

export default function AuthModal({ onClose }) {
    const [isSignUp, setIsSignUp] = useState(false);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [info, setInfo] = useState("");

    async function handleSubmit(e) {
        e.preventDefault();
        if (!supabase) {
            setError("Supabase Auth is not configured in .env yet.");
            return;
        }

        setLoading(true);
        setError("");
        setInfo("");

        try {
            if (isSignUp) {
                const { data, error: signUpErr } = await supabase.auth.signUp({
                    email,
                    password,
                });
                if (signUpErr) throw signUpErr;
                if (data?.session) {
                    onClose();
                } else {
                    setInfo("Account created! Check your email to confirm, then sign in.");
                }
            } else {
                const { error: signInErr } = await supabase.auth.signInWithPassword({
                    email,
                    password,
                });
                if (signInErr) throw signInErr;
                onClose();
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-sm rounded-xl border border-slate-800 bg-slate-900 p-6 space-y-4">
                <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold text-slate-100">
                        {isSignUp ? "Create ReviewerX Account" : "Sign In to ReviewerX"}
                    </h2>
                    <button
                        onClick={onClose}
                        className="text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <p className="text-xs text-slate-400">
                    {isSignUp
                        ? "Create an account to save your own private review history."
                        : "Sign in to access your private code review history."}
                </p>

                {error && (
                    <div className="p-2.5 rounded-lg bg-red-950/50 border border-red-500/40 text-red-200 text-xs">
                        {error}
                    </div>
                )}
                {info && (
                    <div className="p-2.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 text-xs">
                        {info}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-3">
                    <div>
                        <label className="block text-xs text-slate-300 mb-1">Email</label>
                        <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="student@example.com"
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                        />
                    </div>
                    <div>
                        <label className="block text-xs text-slate-300 mb-1">Password</label>
                        <input
                            type="password"
                            required
                            minLength={6}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="At least 6 characters"
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:outline-none focus:border-blue-500"
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 py-2 text-sm font-medium text-white transition cursor-pointer"
                    >
                        {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                        {isSignUp ? "Create Account" : "Sign In"}
                    </button>
                </form>

                <div className="text-center text-xs text-slate-400">
                    {isSignUp ? "Already have an account?" : "New to ReviewerX?"}{" "}
                    <button
                        onClick={() => {
                            setIsSignUp(!isSignUp);
                            setError("");
                            setInfo("");
                        }}
                        className="text-blue-400 hover:underline font-medium cursor-pointer"
                    >
                        {isSignUp ? "Sign In" : "Create Account"}
                    </button>
                </div>
            </div>
        </div>
    );
}