import { useState } from "react";
import { X, Loader2 } from "lucide-react";
import { supabase } from "../api/supabase";
import BrandLogo from "./BrandLogo";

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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#050811]/80 backdrop-blur-sm p-4 rx-backdrop-in">
            <div className="w-full max-w-sm rounded-2xl rx-panel p-6 space-y-4 rx-modal-in">
                <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <BrandLogo size={36} variant="tile" />
                        <h2 className="font-display text-lg font-bold text-slate-100 leading-tight">
                            {titles[authMode]}
                        </h2>
                    </div>
                    <button
                        onClick={onClose}
                        aria-label="Close dialog"
                        className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 transition cursor-pointer"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">
                    {authMode === "forgot"
                        ? "Enter your account email and we will send a password reset link."
                        : authMode === "reset"
                            ? "Enter a new password (at least 6 characters) for your account."
                            : authMode === "signup"
                                ? "Create an account to save your own private review history."
                                : "Sign in to access your private code review history."}
                </p>

                {error && (
                    <div className="p-3 rounded-xl bg-rose-950/35 border border-rose-500/40 text-rose-200 text-xs rx-fade-up">
                        {error}
                    </div>
                )}
                {info && (
                    <div className="p-3 rounded-xl bg-emerald-950/35 border border-emerald-500/40 text-emerald-200 text-xs rx-fade-up">
                        {info}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-3">
                    {authMode !== "reset" && (
                        <div>
                            <label className="block text-xs font-medium text-slate-300 mb-1.5">Email</label>
                            <input
                                type="email"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="developer@reviewerx.dev"
                                className="w-full rounded-xl rx-input px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                            />
                        </div>
                    )}

                    {authMode !== "forgot" && (
                        <div>
                            <div className="flex items-center justify-between mb-1.5">
                                <label className="text-xs font-medium text-slate-300">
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
                                        className="text-[11px] text-cyan-400 hover:underline cursor-pointer"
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
                                className="w-full rounded-xl rx-input px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                            />
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full flex items-center justify-center gap-2 rounded-xl rx-btn-primary disabled:opacity-50 py-2.5 text-sm font-medium text-white cursor-pointer"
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
                    <div className="text-center text-xs text-slate-400 pt-1">
                        {authMode === "signin" ? (
                            <>
                                New to ReviewerX?{" "}
                                <button
                                    onClick={() => {
                                        setAuthMode("signup");
                                        setError("");
                                        setInfo("");
                                    }}
                                    className="text-cyan-400 hover:underline font-medium cursor-pointer"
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
                                    className="text-cyan-400 hover:underline font-medium cursor-pointer"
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