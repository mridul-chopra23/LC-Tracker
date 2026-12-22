"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Code2, Eye, EyeOff, Loader2, LogIn, Sparkles, UserPlus } from "lucide-react";

interface AuthScreenProps {
  hasUsers: boolean;
  unclaimedAttempts: number;
  googleEnabled: boolean;
  initialAuthError?: string | null;
}

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  google_not_configured:
    "Google Sign-In needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local.",
  google_cancelled: "Google sign-in was cancelled.",
  google_invalid_callback: "Invalid Google OAuth callback. Please try again.",
  google_state_expired: "Google sign-in session expired. Please try again.",
  google_state_invalid: "Google sign-in state was invalid. Please try again.",
  google_state_mismatch: "Google sign-in security check failed. Please try again.",
  google_token_failed: "Could not complete sign-in with Google. Check your OAuth credentials.",
  google_profile_failed: "Could not fetch your Google profile.",
  google_email_unverified: "Your Google email must be verified to sign in.",
  google_failed: "Google sign-in failed. Please try again.",
};

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function AuthScreen({
  hasUsers,
  unclaimedAttempts,
  googleEnabled,
  initialAuthError = null,
}: AuthScreenProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">(
    hasUsers ? "login" : "register"
  );
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showGoogleSetup, setShowGoogleSetup] = useState(false);
  const [error, setError] = useState<string | null>(
    initialAuthError ? AUTH_ERROR_MESSAGES[initialAuthError] ?? "Sign-in failed." : null
  );
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint =
        mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        mode === "register"
          ? { username, displayName: displayName || username, password }
          : { username, password };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Authentication failed");
        return;
      }

      router.refresh();
    } catch {
      setError("Network error — please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0d0f14] px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        {/* Brand */}
        <div className="flex flex-col items-center text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#7dd8a3]/15 text-[#7dd8a3] ring-1 ring-[#7dd8a3]/30">
            <Code2 className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-xl font-semibold tracking-tight text-white">
            LC Tracker
          </h1>
          <p className="mt-1 text-xs text-[#8b93a7]">
            Personal LeetCode practice logs, weekly accuracy, blind coach & shared question bank.
          </p>
        </div>

        {/* Unclaimed data notice for first-time account setup */}
        {!hasUsers && unclaimedAttempts > 0 && (
          <div className="flex items-start gap-2.5 rounded-xl border border-[#7dd8a3]/30 bg-[#7dd8a3]/10 px-4 py-3 text-xs text-[#d6f5e3]">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#7dd8a3]" />
            <span>
              Found <strong className="font-semibold text-white">{unclaimedAttempts} existing attempts</strong> in your local database. The first account you create will automatically claim them (and your chart goals).
            </span>
          </div>
        )}

        {/* Auth Card */}
        <div className="rounded-2xl border border-[#232732] bg-[#14171f] p-6 shadow-2xl">
          {/* Google Sign-In */}
          {googleEnabled ? (
            <a
              href="/api/auth/google"
              className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[#2c3345] bg-[#1a1f2b] px-4 py-2.5 text-xs font-semibold text-white transition hover:border-[#3e475e] hover:bg-[#222838]"
            >
              <GoogleIcon />
              Continue with Google
            </a>
          ) : (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowGoogleSetup((v) => !v)}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-[#2a2f3e] bg-[#171b24] px-4 py-2.5 text-xs font-medium text-[#c5cad6] transition hover:border-[#3a4256] hover:text-white"
              >
                <GoogleIcon />
                Continue with Google
                <span className="ml-1 rounded bg-[#232939] px-1.5 py-0.5 text-[10px] text-[#8b93a7]">
                  Setup
                </span>
              </button>
              {showGoogleSetup && (
                <div className="rounded-lg border border-[#2b3142] bg-[#10131a] p-3 text-[11px] leading-relaxed text-[#aeb5c5]">
                  <p className="font-medium text-white">Enable Google Sign-In:</p>
                  <p className="mt-1">
                    Add these to <code className="font-mono text-[#7dd8a3]">.env.local</code> and restart the server:
                  </p>
                  <pre className="mt-2 overflow-x-auto rounded bg-[#0c0e14] p-2 font-mono text-[10px] text-[#d8dce6]">
{`GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...`}
                  </pre>
                  <p className="mt-2 text-[#8b93a7]">
                    Authorized redirect URI in Google Cloud Console:
                    <br />
                    <code className="font-mono text-[#f2c46d]">
                      http://localhost:3000/api/auth/google/callback
                    </code>
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-[#232732]" />
            <span className="text-[10px] uppercase tracking-wider text-[#6d7486]">
              or continue with password
            </span>
            <div className="h-px flex-1 bg-[#232732]" />
          </div>

          <div className="mb-5 grid grid-cols-2 rounded-xl border border-[#262b38] bg-[#0f1218] p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`rounded-lg py-2 transition ${
                mode === "login"
                  ? "bg-[#1f2432] text-white"
                  : "text-[#7d8597] hover:text-[#d8dce6]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`rounded-lg py-2 transition ${
                mode === "register"
                  ? "bg-[#1f2432] text-white"
                  : "text-[#7d8597] hover:text-[#d8dce6]"
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#aeb5c5]">
                Username
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. mridul"
                autoComplete="username"
                required
                className="w-full rounded-lg border border-[#2a2f3e] bg-[#0f1218] px-3 py-2 text-sm text-white placeholder-[#565d70] outline-none transition focus:border-[#7dd8a3]/60"
              />
            </div>

            {mode === "register" && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#aeb5c5]">
                  Display Name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Mridul"
                  autoComplete="name"
                  className="w-full rounded-lg border border-[#2a2f3e] bg-[#0f1218] px-3 py-2 text-sm text-white placeholder-[#565d70] outline-none transition focus:border-[#7dd8a3]/60"
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#aeb5c5]">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "At least 6 characters" : "Enter password"}
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  required
                  minLength={mode === "register" ? 6 : 1}
                  className="w-full rounded-lg border border-[#2a2f3e] bg-[#0f1218] py-2 pl-3 pr-10 text-sm text-white placeholder-[#565d70] outline-none transition focus:border-[#7dd8a3]/60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6d7486] hover:text-[#d8dce6]"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-[#f27d87]/40 bg-[#f27d87]/10 px-3 py-2 text-xs text-[#f27d87]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#7dd8a3] px-4 py-2.5 text-xs font-semibold text-[#0d1117] transition hover:bg-[#95e2b5] disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {mode === "register" ? "Creating account..." : "Signing in..."}
                </>
              ) : mode === "register" ? (
                <>
                  <UserPlus className="h-4 w-4" />
                  Create Account
                </>
              ) : (
                <>
                  <LogIn className="h-4 w-4" />
                  Sign In
                </>
              )}
            </button>
          </form>
        </div>

        <p className="text-center text-[11px] text-[#6d7486]">
          Each user gets private attempts, goals, coach analysis & weekly reviews. The 4,152-problem LeetCode bank is shared.
        </p>
      </div>
    </div>
  );
}
