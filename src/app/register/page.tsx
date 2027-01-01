"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Navbar } from "@/components/Navbar";

export default function RegisterPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{2,38}$/.test(cleanUsername)) {
      setError(
        "Username must be 3–39 characters: lowercase letters, numbers, '-' or '_', starting with a letter or number."
      );
      return;
    }
    if (!displayName.trim()) {
      setError("Display Name is required.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: cleanUsername,
          displayName: displayName.trim(),
          password,
          confirmPassword,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to create account.");
        return;
      }

      router.push("/dashboard");
      router.refresh();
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
            Choose your unique A3JS Developer ID to start creating and managing 3D projects.
          </p>

          {error && (
            <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-300" htmlFor="username">
                Username (A3JS Developer ID)
              </label>
              <input
                id="username"
                required
                autoComplete="username"
                suppressHydrationWarning
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                placeholder="developer-02"
              />
              <p className="mt-1 text-xs text-slate-500">
                3–39 characters: lowercase letters, numbers, hyphens, and underscores.
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300" htmlFor="displayName">
                Display Name
              </label>
              <input
                id="displayName"
                required
                suppressHydrationWarning
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                placeholder="Alex Chen"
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
                autoComplete="new-password"
                suppressHydrationWarning
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                placeholder="At least 8 characters"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300" htmlFor="confirmPassword">
                Confirm Password
              </label>
              <input
                id="confirmPassword"
                type="password"
                minLength={8}
                required
                autoComplete="new-password"
                suppressHydrationWarning
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#090d16] px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                placeholder="Re-enter password"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              suppressHydrationWarning
              className="w-full rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors"
            >
              {loading ? "Creating account..." : "Create Account"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-400">
            Already have a Developer ID?{" "}
            <Link href="/login" className="text-emerald-400 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
