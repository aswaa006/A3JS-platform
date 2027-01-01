"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, GitBranch, Link2, RefreshCw, Rocket, Unplug } from "lucide-react";
import type { ProjectVercelLinkRecord } from "@/lib/vercel/sync-service";

interface VercelProjectOption {
  id: string;
  name: string;
  framework?: string | null;
}

export function ProjectVercelIntegrationPanel({
  projectId,
  projectSlug,
  isOwner,
  repoFullName,
  selectedBranch,
  isVercelConnected,
  isVercelOAuthConfigured,
  initialLink,
}: {
  projectId: string;
  projectSlug: string;
  isOwner: boolean;
  repoFullName: string | null;
  selectedBranch: string | null;
  isVercelConnected: boolean;
  isVercelOAuthConfigured: boolean;
  initialLink: ProjectVercelLinkRecord | null;
}) {
  const router = useRouter();
  const [link, setLink] = useState<ProjectVercelLinkRecord | null>(initialLink);
  const [vercelProjectName, setVercelProjectName] = useState(
    initialLink?.vercel_project_name ?? `a3js-${projectSlug}`
  );
  const [framework, setFramework] = useState(initialLink?.framework ?? "vite");
  const [existingProjects, setExistingProjects] = useState<VercelProjectOption[]>([]);
  const [selectedExistingId, setSelectedExistingId] = useState("");
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function loadExistingVercelProjects() {
    setLoadingProjects(true);
    setError(null);
    try {
      const res = await fetch("/api/vercel/projects");
      const data = (await res.json()) as { projects?: VercelProjectOption[]; error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to load Vercel projects.");
      } else {
        setExistingProjects(data.projects ?? []);
      }
    } finally {
      setLoadingProjects(false);
    }
  }

  async function handleConfigureVercel(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/vercel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vercelProjectName: vercelProjectName.trim(),
          existingVercelProjectId: selectedExistingId || undefined,
          framework,
        }),
      });
      const data = (await res.json()) as {
        link?: ProjectVercelLinkRecord;
        created?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to link or create Vercel project.");
      } else if (data.link) {
        setLink(data.link);
        setNotice(
          data.created
            ? `Created Vercel project '${data.link.vercel_project_name}' and linked GitHub auto-deploys.`
            : `Linked existing Vercel project '${data.link.vercel_project_name}' and synchronized deployment status.`
        );
        router.refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleSync() {
    setSyncing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/vercel/sync`, { method: "POST" });
      const data = (await res.json()) as { link?: ProjectVercelLinkRecord; error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to synchronize Vercel deployment status.");
      } else if (data.link) {
        setLink(data.link);
        setNotice("Synchronized latest Vercel deployment status and production URL.");
        router.refresh();
      }
    } finally {
      setSyncing(false);
    }
  }

  async function handleUnlink() {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/vercel`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        setError(data?.error || "Failed to unlink Vercel project.");
      } else {
        setLink(null);
        setNotice("Unlinked Vercel project from A3JS.");
        router.refresh();
      }
    } finally {
      setSaving(false);
    }
  }

  const stateBadge =
    link?.last_deployment_state === "READY"
      ? "bg-emerald-500/15 text-emerald-300"
      : link?.last_deployment_state === "ERROR" || link?.last_deployment_state === "CANCELED"
        ? "bg-red-500/15 text-red-300"
        : "bg-amber-500/15 text-amber-200";

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Rocket className="h-4 w-4 text-emerald-400" />
            Automated GitHub → Vercel Publishing
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Connect your Vercel account once to automatically link repositories, deploy on push, and sync production URLs.
          </p>
        </div>

        {link?.active_production_url && (
          <a
            href={link.active_production_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open Live Project
          </a>
        )}
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-slate-800 bg-[#090d16] p-3 text-xs">
          <p className="text-slate-400">GitHub Repository</p>
          {repoFullName ? (
            <p className="mt-1 font-mono text-white flex items-center gap-1.5">
              <GitBranch className="h-3.5 w-3.5 text-emerald-400" />
              {repoFullName} ({selectedBranch || "main"})
            </p>
          ) : (
            <p className="mt-1 text-amber-300">No GitHub repository connected yet.</p>
          )}
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#090d16] p-3 text-xs">
          <p className="text-slate-400">Vercel Account Status</p>
          {isVercelConnected ? (
            <p className="mt-1 text-emerald-300 font-medium">Connected (OAuth authorized)</p>
          ) : (
            <div className="mt-1 flex items-center gap-2">
              <span className="text-amber-300">Not connected</span>
              {isOwner && isVercelOAuthConfigured && (
                <a href="/api/vercel/connect" className="text-emerald-400 underline hover:text-emerald-300">
                  Connect Vercel
                </a>
              )}
              {isOwner && !isVercelOAuthConfigured && (
                <Link href="/github" className="text-slate-400 underline hover:text-slate-200">
                  Setup in Integrations
                </Link>
              )}
            </div>
          )}
        </div>
      </div>

      {link && (
        <div className="mt-4 rounded-lg border border-slate-800 bg-[#090d16] p-4 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-slate-400">Vercel Project: </span>
              <span className="font-semibold text-white">{link.vercel_project_name}</span>
              <span className="ml-2 font-mono text-slate-500">({link.vercel_project_id})</span>
            </div>
            {link.last_deployment_state && (
              <span className={`rounded px-2 py-0.5 text-[11px] font-medium ${stateBadge}`}>
                {link.last_deployment_state}
              </span>
            )}
          </div>
          {link.active_production_url && (
            <p className="text-slate-300">
              Production URL:{" "}
              <a
                href={link.active_production_url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-emerald-400 underline"
              >
                {link.active_production_url}
              </a>
            </p>
          )}
          <div className="flex flex-wrap gap-4 text-slate-500">
            {link.last_commit_sha && (
              <span>Commit: <code className="font-mono text-slate-300">{link.last_commit_sha.slice(0, 7)}</code></span>
            )}
            {link.active_deployed_at && (
              <span>Last Deployed: {new Date(link.active_deployed_at).toLocaleString()}</span>
            )}
          </div>
          {isOwner && (
            <div className="pt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleSync}
                disabled={syncing || !isVercelConnected}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                {syncing ? "Syncing..." : "Sync Deployment Status"}
              </button>
              <button
                type="button"
                onClick={handleUnlink}
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-300 hover:bg-red-500/20 disabled:opacity-50"
              >
                <Unplug className="h-3.5 w-3.5" />
                Unlink Vercel
              </button>
            </div>
          )}
        </div>
      )}

      {isOwner && repoFullName && isVercelConnected && !link && (
        <form onSubmit={handleConfigureVercel} className="mt-4 space-y-3 rounded-lg border border-slate-800 bg-[#090d16] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium text-white">Link Existing or Create Vercel Project</p>
            <button
              type="button"
              onClick={loadExistingVercelProjects}
              disabled={loadingProjects}
              className="text-xs text-emerald-400 hover:text-emerald-300 disabled:opacity-50"
            >
              {loadingProjects ? "Loading..." : "Load Existing Vercel Projects"}
            </button>
          </div>

          {existingProjects.length > 0 && (
            <select
              value={selectedExistingId}
              onChange={(e) => {
                setSelectedExistingId(e.target.value);
                const found = existingProjects.find((p) => p.id === e.target.value);
                if (found) setVercelProjectName(found.name);
              }}
              className="w-full rounded-lg border border-slate-700 bg-[#0d1320] px-3 py-2 text-xs text-white"
            >
              <option value="">Create new project (or match by name below)</option>
              {existingProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.id})
                </option>
              ))}
            </select>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              value={vercelProjectName}
              onChange={(e) => setVercelProjectName(e.target.value)}
              placeholder="a3js-erode-house"
              className="rounded-lg border border-slate-700 bg-[#0d1320] px-3 py-2 text-xs text-white"
            />
            <select
              value={framework}
              onChange={(e) => setFramework(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#0d1320] px-3 py-2 text-xs text-white"
            >
              <option value="vite">Vite (Three.js)</option>
              <option value="nextjs">Next.js</option>
              <option value="other">Other Static</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            <Link2 className="h-3.5 w-3.5" />
            {saving ? "Configuring..." : "Link or Create Vercel Project"}
          </button>
        </form>
      )}

      {error && (
        <div className="mt-3 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {notice}
        </div>
      )}
    </div>
  );
}
