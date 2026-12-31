import { useEffect, useState } from "react";
import { X, Loader2, MailCheck, Eye, EyeOff } from "lucide-react";
import { supabase } from "../api/supabase";
import BrandLogo from "./BrandLogo";

function formatAuthError(err, authMode = "signin") {
    const raw = String(err?.message || "Authentication failed.");
    const lower = raw.toLowerCase();
    if (lower.includes("email not confirmed")) {
        return {
            message:
                "Your account exists, but your email is not confirmed yet. Check your inbox (and Spam/Promotions folder) for the link from Supabase, or resend it below.",
            needsConfirmation: true,
        };
    }
    if (lower.includes("only request this after") || lower.includes("rate limit")) {
        if (authMode === "forgot") {
            return {
                message:
                    "Email rate limit reached. Supabase's free built-in mail server allows only a few emails per hour. Check your Spam/Promotions folder or wait before requesting another reset link.",
                needsConfirmation: false,
            };
        }
        return {
            message:
                "Email rate limit reached — Supabase already sent a link recently. Please check your inbox (and Spam/Promotions folder) or wait a minute before trying again.",
            needsConfirmation: authMode === "signup" || authMode === "signin",
        };
    }
    if (lower.includes("user already registered")) {
        return {
            message:
                "An account with this email already exists. Switch to Sign In (or click Forgot password? if you need to reset it).",
            needsConfirmation: false,
        };
    }
    if (lower.includes("invalid login credentials")) {
        return {
            message: "Incorrect email or password. Double-check both (and confirm you signed up with this exact email).",
            needsConfirmation: false,
        };
    }
    if (lower.includes("same password") || lower.includes("different from the old")) {
        return {
            message: "New password must be different from your previous password.",
            needsConfirmation: false,
        };
    }
    return { message: raw, needsConfirmation: false };
}

export default function AuthModal({ initialMode = "signin", onClose, onPasswordResetDone }) {
    // Modes: "signin" | "signup" | "forgot" | "reset"
    const [authMode, setAuthMode] = useState(initialMode);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [resending, setResending] = useState(false);
    const [error, setError] = useState("");
    const [info, setInfo] = useState("");
    const [showResend, setShowResend] = useState(false);
    const [resetSubmittedFor, setResetSubmittedFor] = useState("");

    useEffect(() => {
        const onKey = (e) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [onClose]);

    function switchMode(nextMode) {
        setAuthMode(nextMode);
        setError("");
        setInfo("");
        setShowResend(false);
        setResetSubmittedFor("");
        setConfirmPassword("");
    }

    async function handleResendConfirmation() {
        const cleanEmail = email.trim().toLowerCase();
        if (!supabase || !cleanEmail || resending) return;
        setResending(true);
        setError("");
        setInfo("");
        try {
            const { error: err } = await supabase.auth.resend({
                type: "signup",
                email: cleanEmail,
                options: { emailRedirectTo: `${window.location.origin}/` },
            });
            if (err) throw err;
            setInfo(
                `Confirmation email resent to ${cleanEmail}. Check your inbox (and Spam/Promotions folder).`
            );
            setShowResend(false);
        } catch (err) {
            const formatted = formatAuthError(err, authMode);
            setError(formatted.message);
        } finally {
            setResending(false);
        }
    }

    async function handleSubmit(e) {
        e.preventDefault();
        if (!supabase) {
            setError("Supabase Auth is not configured yet.");
            return;
        }

        const cleanEmail = email.trim().toLowerCase();
        setLoading(true);
        setError("");
        setInfo("");
        setShowResend(false);
        setResetSubmittedFor("");

        try {
            if (authMode === "signup") {
                const { data, error: err } = await supabase.auth.signUp({
                    email: cleanEmail,
                    password,
                    options: { emailRedirectTo: `${window.location.origin}/` },
                });
                if (err) throw err;
                if (data?.session) {
                    onClose();
                } else if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
                    setError(
                        "An account with this email already exists. Try signing in or resetting your password."
                    );
                } else {
                    setInfo(
                        "Account created! Check your inbox (and Spam/Promotions folder) for the confirmation email, then click the link before signing in."
                    );
                    setShowResend(true);
                }
            } else if (authMode === "signin") {
                const { error: err } = await supabase.auth.signInWithPassword({
                    email: cleanEmail,
                    password,
                });
                if (err) throw err;
                onClose();
            } else if (authMode === "forgot") {
                const { error: err } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
                    redirectTo: `${window.location.origin}/`,
                });
                if (err) throw err;
                setResetSubmittedFor(cleanEmail);
                setInfo(
                    `If an account exists for ${cleanEmail}, a password reset link has been sent. Check your inbox and Spam/Promotions folder.`
                );
            } else if (authMode === "reset") {
                if (password !== confirmPassword) {
                    setError("Passwords do not match. Please re-enter the same new password.");
                    setLoading(false);
                    return;
                }
                const { error: err } = await supabase.auth.updateUser({ password });
                if (err) throw err;
                setInfo("Password updated! You are now signed in.");
                onPasswordResetDone?.();
                setTimeout(() => onClose(), 1200);
            }
        } catch (err) {
            const formatted = formatAuthError(err, authMode);
            setError(formatted.message);
            setShowResend(formatted.needsConfirmation && Boolean(cleanEmail));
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
        <div
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose();
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#050811]/80 backdrop-blur-sm p-4 rx-backdrop-in"
        >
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
                    <div className="p-3 rounded-xl bg-rose-950/35 border border-rose-500/40 text-rose-200 text-xs space-y-2.5 rx-fade-up">
                        <p className="leading-relaxed">{error}</p>
                        {showResend && email.trim() && (
                            <button
                                type="button"
                                onClick={handleResendConfirmation}
                                disabled={resending}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-50 text-cyan-200 text-[11px] font-medium transition cursor-pointer"
                            >
                                {resending ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                    <MailCheck className="w-3.5 h-3.5" />
                                )}
                                {resending ? "Sending..." : "Resend Confirmation Email"}
                            </button>
                        )}
                    </div>
                )}
                {info && (
                    <div className="p-3 rounded-xl bg-emerald-950/35 border border-emerald-500/40 text-emerald-200 text-xs space-y-2.5 rx-fade-up">
                        <p className="leading-relaxed">{info}</p>
                        {resetSubmittedFor && authMode === "forgot" && (
                            <div className="pt-1 border-t border-emerald-500/25 space-y-2 text-[11px] text-emerald-100/90">
                                <p>
                                    No email after 2 minutes? Double-check you entered the exact email you registered with (Supabase hides whether an email exists), or note that Supabase&apos;s free built-in mail server has strict hourly limits.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => switchMode("signup")}
                                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 text-[11px] font-medium transition cursor-pointer"
                                >
                                    Create Account with this Email
                                </button>
                            </div>
                        )}
                        {showResend && email.trim() && (
                            <button
                                type="button"
                                onClick={handleResendConfirmation}
                                disabled={resending}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 text-emerald-100 text-[11px] font-medium transition cursor-pointer"
                            >
                                {resending ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                    <MailCheck className="w-3.5 h-3.5" />
                                )}
                                {resending ? "Sending..." : "Resend Confirmation Email"}
                            </button>
                        )}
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
                                placeholder="you@example.com"
                                className="w-full rounded-xl rx-input px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                            />
                        </div>
                    )}

                    {authMode !== "forgot" && (
                        <div className="space-y-3">
                            <div>
                                <div className="flex items-center justify-between mb-1.5">
                                    <label className="text-xs font-medium text-slate-300">
                                        {authMode === "reset" ? "New Password" : "Password"}
                                    </label>
                                    {authMode === "signin" && (
                                        <button
                                            type="button"
                                            onClick={() => switchMode("forgot")}
                                            className="text-[11px] text-cyan-400 hover:underline cursor-pointer"
                                        >
                                            Forgot password?
                                        </button>
                                    )}
                                </div>
                                <div className="relative">
                                    <input
                                        type={showPassword ? "text" : "password"}
                                        required
                                        minLength={6}
                                        value={password}
                                        onChange={(e) => setPassword(e.target.value)}
                                        placeholder="At least 6 characters"
                                        className="w-full rounded-xl rx-input pl-3.5 pr-10 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword((s) => !s)}
                                        aria-label={showPassword ? "Hide password" : "Show password"}
                                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
                                    >
                                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                    </button>
                                </div>
                            </div>

                            {authMode === "reset" && (
                                <div>
                                    <label className="block text-xs font-medium text-slate-300 mb-1.5">
                                        Confirm New Password
                                    </label>
                                    <input
                                        type={showPassword ? "text" : "password"}
                                        required
                                        minLength={6}
                                        value={confirmPassword}
                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                        placeholder="Re-enter new password"
                                        className="w-full rounded-xl rx-input px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500"
                                    />
                                </div>
                            )}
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
                                    onClick={() => switchMode("signup")}
                                    className="text-cyan-400 hover:underline font-medium cursor-pointer"
                                >
                                    Create Account
                                </button>
                            </>
                        ) : (
                            <>
                                Remembered your password?{" "}
                                <button
                                    onClick={() => switchMode("signin")}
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