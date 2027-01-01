"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Github, RefreshCw, Unplug, ExternalLink } from "lucide-react";

interface ConnectionData {
  github_username: string | null;
  github_avatar_url: string | null;
  installation_id: number | null;
  installation_account_login: string | null;
  connection_status: string;
  last_verified_at: string | null;
}

interface RepoMapping {
  id: string;
  project_id: string;
  full_name: string;
  selected_branch: string;
  latest_commit_sha: string | null;
  connection_status: string;
  last_synced_at: string | null;
}

interface AccessibleRepo {
  id: number;
  name: string;
  full_name: string;
  owner: string;
  private: boolean;
  default_branch: string;
  description: string | null;
}

export function GitHubConnectionsPanel({
  initialConnection,
  initialMappings,
  isOAuthConfigured,
  appSlug,
}: {
  initialConnection: ConnectionData | null;
  initialMappings: RepoMapping[];
  isOAuthConfigured: boolean;
  appSlug: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryError = searchParams.get("error");
  const queryConnected = searchParams.get("connected") === "1";

  const [repos, setRepos] = useState<AccessibleRepo[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState<string | null>(queryError);

  const isConnected = initialConnection?.connection_status === "connected";

  async function loadRepositories() {
    setLoadingRepos(true);
    setError(null);
    try {
      const res = await fetch("/api/github/repositories");
      const data = (await res.json()) as { repositories?: AccessibleRepo[]; error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to load repositories.");
        return;
      }
      setRepos(data.repositories ?? []);
    } catch {
      setError("Network error while loading repositories.");
    } finally {
      setLoadingRepos(false);
    }
  }

  useEffect(() => {
    if (isConnected && initialConnection?.installation_id) {
      void loadRepositories();
    }
  }, [isConnected, initialConnection?.installation_id]);

  async function handleDisconnect() {
    if (!window.confirm("Disconnect your GitHub account from A3JS? Your GitHub repositories will not be deleted.")) {
      return;
    }
    setDisconnecting(true);
    setError(null);
    try {
      const res = await fetch("/api/github/disconnect", { method: "POST" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setError(data.error || "Failed to disconnect.");
        return;
      }
      setRepos([]);
      router.refresh();
    } finally {
      setDisconnecting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white sm:text-3xl">GitHub Connections</h1>
        <p className="mt-1 text-sm text-slate-400">
          Connect your GitHub identity and least-privilege A3JS GitHub App installation to link project repositories.
        </p>
      </div>

      {queryConnected && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-200">
          GitHub account verified and connected.
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {!isOAuthConfigured && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200">
          GitHub App environment variables (<code className="font-mono">GITHUB_CLIENT_ID</code>,{" "}
          <code className="font-mono">GITHUB_CLIENT_SECRET</code>, <code className="font-mono">GITHUB_APP_ID</code>,{" "}
          <code className="font-mono">GITHUB_PRIVATE_KEY</code>) are not configured on this server yet.
        </div>
      )}

      <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <Github className="h-5 w-5 text-white" />
              <h2 className="text-lg font-semibold text-white">GitHub Account & App Installation</h2>
            </div>
            <p className="text-sm text-slate-400">
              Status:{" "}
              <span className={isConnected ? "text-emerald-400 font-medium" : "text-amber-300"}>
                {initialConnection?.connection_status ?? "disconnected"}
              </span>
              {initialConnection?.github_username && (
                <> · Account: <span className="text-white font-mono">@{initialConnection.github_username}</span></>
              )}
              {initialConnection?.installation_id && (
                <> · Installation ID: <span className="text-slate-200 font-mono">{initialConnection.installation_id}</span></>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isOAuthConfigured && (
              <a
                href="/api/github/connect"
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
              >
                <Github className="h-4 w-4" />
                {isConnected ? "Reconnect GitHub" : "Connect GitHub"}
              </a>
            )}
            {isOAuthConfigured && (
              <a
                href={`https://github.com/apps/${appSlug}/installations/new`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3.5 py-2 text-sm text-slate-200 hover:border-slate-500"
              >
                Configure App Repositories <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            {isConnected && (
              <button
                type="button"
                disabled={disconnecting}
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 px-3.5 py-2 text-sm text-rose-300 hover:bg-rose-500/10 disabled:opacity-50"
              >
                <Unplug className="h-4 w-4" />
                {disconnecting ? "Disconnecting..." : "Disconnect"}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">Authorised Repositories</h2>
          {isConnected && initialConnection?.installation_id && (
            <button
              type="button"
              onClick={loadRepositories}
              disabled={loadingRepos}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingRepos ? "animate-spin" : ""}`} />
              Refresh
            </button>
          )}
        </div>

        {repos.length === 0 ? (
          <p className="mt-4 text-sm text-slate-400">
            {isConnected
              ? "No repositories returned for this installation yet. Install the A3JS GitHub App on one or more repositories."
              : "Connect your GitHub account to view authorised repositories."}
          </p>
        ) : (
          <div className="mt-4 divide-y divide-slate-800">
            {repos.map((repo) => (
              <div key={repo.id} className="flex flex-wrap items-center justify-between gap-4 py-3">
                <div>
                  <p className="font-mono text-sm font-medium text-white">{repo.full_name}</p>
                  <p className="text-xs text-slate-400">
                    {repo.private ? "Private" : "Public"} · Default branch: {repo.default_branch}
                  </p>
                </div>
                <Link
                  href="/projects"
                  className="text-xs font-medium text-emerald-400 hover:underline"
                >
                  Link to a Project
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-6">
        <h2 className="text-lg font-semibold text-white">Linked Project Repositories</h2>
        {initialMappings.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">No A3JS projects are linked to a GitHub repository yet.</p>
        ) : (
          <div className="mt-4 divide-y divide-slate-800">
            {initialMappings.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-4 py-3">
                <div>
                  <Link href={`/projects/${m.project_id}`} className="font-mono text-sm text-emerald-400 hover:underline">
                    {m.full_name}
                  </Link>
                  <p className="text-xs text-slate-400">
                    Branch: {m.selected_branch} · Commit: {m.latest_commit_sha ? m.latest_commit_sha.slice(0, 7) : "—"}
                  </p>
                </div>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                  {m.connection_status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
