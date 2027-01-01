"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ExternalLink, RefreshCw, Rocket, Unplug } from "lucide-react";
import type { VercelConnectionSafe } from "@/lib/vercel/connection-store";

interface VercelProjectItem {
  id: string;
  name: string;
  framework?: string | null;
  link?: { repo?: string; productionBranch?: string } | null;
}

export function VercelConnectionCard({
  initialConnection,
  isVercelOAuthConfigured,
}: {
  initialConnection: VercelConnectionSafe | null;
  isVercelOAuthConfigured: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryError = searchParams.get("vercel_error");
  const queryConnected = searchParams.get("vercel_connected") === "1";

  const [projects, setProjects] = useState<VercelProjectItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState<string | null>(queryError);

  const status = initialConnection?.connection_status ?? "disconnected";
  const isConnected = status === "connected";

  async function loadProjects() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/vercel/projects");
      const data = (await res.json()) as { projects?: VercelProjectItem[]; error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to load Vercel projects.");
        if (res.status === 401) router.refresh();
      } else {
        setProjects(data.projects ?? []);
      }
    } catch {
      setError("Network error while loading Vercel projects.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDisconnect() {
    setDisconnecting(true);
    setError(null);
    try {
      const res = await fetch("/api/vercel/disconnect", { method: "POST" });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error || "Failed to disconnect Vercel.");
      } else {
        setProjects([]);
        router.refresh();
      }
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <section className="mt-8 rounded-xl border border-slate-800 bg-[#0d1320] p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-800 text-white">
            <Rocket className="h-5 w-5 text-emerald-400" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-white">Vercel Account Connection</h2>
            <p className="text-xs text-slate-400">
              {isConnected
                ? `Connected as @${initialConnection?.vercel_username || "vercel-user"}${
                    initialConnection?.vercel_team_slug ? ` (team: ${initialConnection.vercel_team_slug})` : ""
                  }`
                : status === "expired" || status === "revoked"
                  ? `Authorization ${status} — reconnect your Vercel account`
                  : "Not connected yet"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isVercelOAuthConfigured ? (
            <a
              href="/api/vercel/connect"
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {isConnected ? "Reconnect Vercel" : "Connect Vercel"}
            </a>
          ) : (
            <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
              Configure VERCEL_CLIENT_ID &amp; VERCEL_CLIENT_SECRET to enable OAuth
            </span>
          )}

          {isConnected && (
            <>
              <button
                type="button"
                onClick={loadProjects}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                {loading ? "Loading..." : "List Projects"}
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                disabled={disconnecting}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-300 hover:bg-red-500/20 disabled:opacity-50"
              >
                <Unplug className="h-3.5 w-3.5" />
                {disconnecting ? "Disconnecting..." : "Disconnect"}
              </button>
            </>
          )}
        </div>
      </div>

      {queryConnected && (
        <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
          Vercel account authorized and encrypted token stored server-side.
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
          {error}
        </div>
      )}

      {projects.length > 0 && (
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <div key={p.id} className="rounded-lg border border-slate-800 bg-[#090d16] p-3">
              <p className="text-sm font-medium text-white">{p.name}</p>
              <p className="mt-0.5 text-[11px] font-mono text-slate-500">{p.id}</p>
              {p.link?.repo && (
                <p className="mt-1 text-xs text-emerald-400">GitHub: {p.link.repo}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
