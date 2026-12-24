"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DrishoWordmark } from "@/components/DrishoLogo";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/sync";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const configured = isSupabaseConfigured();

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    supabase.auth.getUser().then(({ data: { user } }) => {
      setSignedInEmail(user?.email ?? null);
    });
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    setLoading(true);
    if (mode === "signin") {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      setLoading(false);
      if (signInErr) {
        setError(signInErr.message);
        return;
      }
      router.push("/");
      return;
    }

    const { data, error: signUpErr } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    });
    setLoading(false);
    if (signUpErr) {
      setError(signUpErr.message);
      return;
    }
    if (data.session) {
      router.push("/");
    } else {
      setNotice("Account created! Check your email to confirm before signing in.");
    }
  };

  const handleSignOut = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    await supabase.auth.signOut();
    setSignedInEmail(null);
  };

  return (
    <main
      id="main-content"
      className="min-h-screen flex flex-col items-center justify-center p-4 drisho-dither-bg"
    >
      {/* Clear space >= 1 letter height around the wordmark */}
      <div className="flex flex-col items-center gap-2.5 py-7">
        <Link href="/" aria-label="DRISHO Home">
          <DrishoWordmark width={184} interactive />
        </Link>
        <p className="text-xs font-mono tracking-wider text-[var(--text-secondary)]">
          <span className="font-sans text-sm text-[var(--text-primary)] mr-2">দৃশ্য</span>
          · Bengali Screenplay Studio
        </p>
      </div>

      <div className="w-full max-w-sm bg-[var(--bg-surface)] border border-[var(--border-color)] rounded-2xl p-6 shadow-sm">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-lg hover:bg-[var(--bg-subtle)]"
              aria-label="Back to scripts"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <h1 className="text-base font-mono font-bold uppercase tracking-wider">
              {mode === "signin" ? "Sign in" : "Create account"}
            </h1>
          </div>

          {configured && !signedInEmail && (
            <button
              type="button"
              onClick={() => {
                setMode((m) => (m === "signin" ? "signup" : "signin"));
                setError(null);
                setNotice(null);
              }}
              className="text-xs font-mono text-[var(--accent)] hover:underline"
            >
              {mode === "signin" ? "Create account" : "Sign in"}
            </button>
          )}
        </div>

        {!configured ? (
          <div className="space-y-3 text-sm text-[var(--text-secondary)]">
            <p>
              Supabase is not configured yet (
              <code className="font-mono text-xs">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
              <code className="font-mono text-xs">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>).
            </p>
            <p>
              DRISHO is running in local-first mode — all scripts, settings, and dictionary
              entries save directly on this device.
            </p>
            <Link
              href="/"
              className="mt-2 min-h-[44px] w-full flex items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold uppercase tracking-wider"
            >
              Go to Scripts
            </Link>
          </div>
        ) : signedInEmail ? (
          <div className="space-y-4">
            <p className="text-sm">
              Signed in as <span className="font-mono font-semibold">{signedInEmail}</span>
            </p>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[44px] w-full rounded-xl bg-[var(--bg-subtle)] text-xs font-mono font-semibold uppercase tracking-wider"
            >
              Sign out
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-mono font-medium text-[var(--text-secondary)] mb-1"
              >
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-mono font-medium text-[var(--text-secondary)] mb-1"
              >
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={mode === "signup" ? 6 : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                className="w-full px-3 py-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-app)] text-sm outline-none focus:border-[var(--accent)]"
              />
            </div>

            {error && <p className="text-xs font-mono text-[var(--danger)]">{error}</p>}
            {notice && <p className="text-xs font-mono text-[var(--success)]">{notice}</p>}

            <button
              type="submit"
              disabled={loading}
              className="min-h-[44px] w-full rounded-xl bg-[var(--accent)] text-[var(--accent-fg)] text-xs font-mono font-semibold uppercase tracking-wider disabled:opacity-50"
            >
              {loading
                ? mode === "signin"
                  ? "Signing in..."
                  : "Creating account..."
                : mode === "signin"
                  ? "Sign in"
                  : "Create account"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
