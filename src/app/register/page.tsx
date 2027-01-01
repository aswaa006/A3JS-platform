"use client";

import { useState } from "react";
import Link from "next/link";
import { Navbar } from "@/components/Navbar";
import { createClient } from "@/lib/supabase/client";
import { getSiteUrl } from "@/lib/env";

export default function RegisterPage() {
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    const cleanUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{1,38}$/.test(cleanUsername)) {
      setError("Username must be 2–39 characters: lowercase letters, digits, '-' or '_'.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${getSiteUrl()}/auth/callback`,
          data: {
            username: cleanUsername,
            display_name: displayName.trim() || cleanUsername,
          },
        },
      });
      if (signUpError) {
        setError(signUpError.message);
        return;
      }
      setMessage(
        "Registration successful. Please check your email to verify your account before signing in."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to register.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <div className="mx-auto w-full max-w-md rounded-xl border border-slate-800 bg-[#0d1320] p-6 sm:p-8">
          <h1 className="text-2xl font-bold text-white">Create A3JS Account</h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Claim your developer profile and start creating A3JS projects.
          </p>

          {error && (
            <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">
              {error}
            </div>
          )}
          {message && (
            <div className="mt-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-200">
              {message}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-300" htmlFor="username">
                Username
              </label>
              <input
                id="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                placeholder="developer-02"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300" htmlFor="displayName">
                Display Name
              </label>
              <input
                id="displayName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                placeholder="Alex Chen"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300" htmlFor="email">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                placeholder="dev@example.com"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300" htmlFor="password">
                Password
              </label>
              <input
                id="password"
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                placeholder="At least 8 characters"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors"
            >
              {loading ? "Creating account..." : "Create Account"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-400">
            Already have an account?{" "}
            <Link href="/login" className="text-emerald-400 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
