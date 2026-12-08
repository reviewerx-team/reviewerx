import { useState } from "react";
import { X, Loader2 } from "lucide-react";
import { supabase } from "../api/supabase";

export default function AuthModal({ initialMode = "signin", onClose }) {
    // Modes: "signin" | "signup" | "forgot" | "reset"
    const [authMode, setAuthMode] = useState(initialMode);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [info, setInfo] = useState("");

    async function handleSubmit(e) {
        e.preventDefault();
        if (!supabase) {
            setError("Supabase Auth is not configured yet.");
            return;
        }

        setLoading(true);
        setError("");
        setInfo("");

        try {
            if (authMode === "signup") {
                const { data, error: err } = await supabase.auth.signUp({ email, password });
                if (err) throw err;
                if (data?.session) {
                    onClose();
                } else {
                    setInfo("Account created! Check your email to confirm, then sign in.");
                }
            } else if (authMode === "signin") {
                const { error: err } = await supabase.auth.signInWithPassword({ email, password });
                if (err) throw err;
                onClose();
            } else if (authMode === "forgot") {
                const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
                    redirectTo: window.location.origin,
                });
                if (err) throw err;
                setInfo("Password reset link sent! Check your inbox (and spam folder).");
            } else if (authMode === "reset") {
                const { error: err } = await supabase.auth.updateUser({ password });
                if (err) throw err;
                setInfo("Password updated! You are now signed in.");
                setTimeout(() => onClose(), 1200);
            }
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    const titles = {
        signin: "Sign In to ReviewerX",
        signup: "Create ReviewerX Account",
        forgot: "Reset Your Password",
        reset: "Set New Password",
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-sm rounded-xl border border-slate-800 bg-slate-900 p-6 space-y-4">
                <div className="flex items-center justify-between">
                    <h2 className="text-lg font-bold text-slate-100">{titles[authMode]}</h2>
                    <button
                        onClick={onClose}
                        className="text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <p className="text-xs text-slate-400">
                    {authMode === "forgot"
                        ? "Enter your account email and we will send a password reset link."
                        : authMode === "reset"
                            ? "Enter a new password (at least 6 characters) for your account."
                            : authMode === "signup"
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
                    {authMode !== "reset" && (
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
                    )}

                    {authMode !== "forgot" && (
                        <div>
                            <div className="flex items-center justify-between mb-1">
                                <label className="text-xs text-slate-300">
                                    {authMode === "reset" ? "New Password" : "Password"}
                                </label>
                                {authMode === "signin" && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setAuthMode("forgot");
                                            setError("");
                                            setInfo("");
                                        }}
                                        className="text-[11px] text-blue-400 hover:underline cursor-pointer"
                                    >
                                        Forgot password?
                                    </button>
                                )}
                            </div>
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
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 py-2 text-sm font-medium text-white transition cursor-pointer"
                    >
                        {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                        {authMode === "signin"
                            ? "Sign In"
                            : authMode === "signup"
                                ? "Create Account"
                                : authMode === "forgot"
                                    ? "Send Reset Link"
                                    : "Update Password"}
                    </button>
                </form>

                {authMode !== "reset" && (
                    <div className="text-center text-xs text-slate-400">
                        {authMode === "signin" ? (
                            <>
                                New to ReviewerX?{" "}
                                <button
                                    onClick={() => {
                                        setAuthMode("signup");
                                        setError("");
                                        setInfo("");
                                    }}
                                    className="text-blue-400 hover:underline font-medium cursor-pointer"
                                >
                                    Create Account
                                </button>
                            </>
                        ) : (
                            <>
                                Remembered your password?{" "}
                                <button
                                    onClick={() => {
                                        setAuthMode("signin");
                                        setError("");
                                        setInfo("");
                                    }}
                                    className="text-blue-400 hover:underline font-medium cursor-pointer"
                                >
                                    Back to Sign In
                                </button>
                            </>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}