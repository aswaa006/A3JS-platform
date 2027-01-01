"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Hammer, History, Play, RefreshCw, RotateCcw, Terminal, XCircle } from "lucide-react";
import type { ProjectBuildRecord, ProjectDeploymentRecord } from "@/lib/builds/types";

export function ProjectBuildPublishPanel({
  projectId,
  isOwner,
  hasConnectedRepo,
  isBuildWorkerConfigured,
  latestCommitSha,
  initialBuilds,
  initialDeployments,
  activeDeploymentId,
}: {
  projectId: string;
  isOwner: boolean;
  hasConnectedRepo: boolean;
  isBuildWorkerConfigured: boolean;
  latestCommitSha: string | null;
  initialBuilds: ProjectBuildRecord[];
  initialDeployments: ProjectDeploymentRecord[];
  activeDeploymentId: string | null;
}) {
  const router = useRouter();
  const [builds, setBuilds] = useState<ProjectBuildRecord[]>(initialBuilds);
  const [deployments, setDeployments] = useState<ProjectDeploymentRecord[]>(initialDeployments);
  const [selectedLogs, setSelectedLogs] = useState<string | null>(
    initialBuilds[0]?.sanitized_logs ?? null
  );
  const [busy, setBusy] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [externalUrl, setExternalUrl] = useState("");
  const [externalSha, setExternalSha] = useState(latestCommitSha ?? "");
  const [attaching, setAttaching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const latestBuild = builds[0] ?? null;
  const latestSuccessfulBuild = builds.find((b) => b.status === "successful") ?? null;
  const activeDeployment =
    deployments.find((d) => d.id === activeDeploymentId) ??
    deployments.find((d) => d.status === "ready") ??
    null;

  async function refreshAll() {
    const [bRes, dRes] = await Promise.all([
      fetch(`/api/projects/${projectId}/builds`),
      fetch(`/api/projects/${projectId}/publish`),
    ]);
    if (bRes.ok) {
      const bData = (await bRes.json()) as { builds?: ProjectBuildRecord[] };
      if (bData.builds) {
        setBuilds(bData.builds);
        if (bData.builds[0]) setSelectedLogs(bData.builds[0].sanitized_logs);
      }
    }
    if (dRes.ok) {
      const dData = (await dRes.json()) as { deployments?: ProjectDeploymentRecord[] };
      if (dData.deployments) setDeployments(dData.deployments);
    }
  }

  async function handleStartBuild() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/builds`, { method: "POST" });
      const data = (await res.json()) as {
        build?: ProjectBuildRecord;
        builds?: ProjectBuildRecord[];
        deduplicated?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to start build.");
        return;
      }
      if (data.builds) setBuilds(data.builds);
      if (data.build) setSelectedLogs(data.build.sanitized_logs);
      setNotice(
        data.deduplicated
          ? "An active build for this commit is already running."
          : "Build job queued."
      );
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelBuild(buildId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/builds/${buildId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json()) as { error?: string };
        setError(data.error || "Failed to cancel build.");
        return;
      }
      await refreshAll();
      setNotice("Build cancelled.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRetryBuild(buildId: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/builds/${buildId}/retry`, {
        method: "POST",
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Retry failed.");
        return;
      }
      await refreshAll();
      setNotice("Retry build queued.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePublish(buildId: string) {
    setPublishing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ buildId }),
      });
      const data = (await res.json()) as {
        deployment?: ProjectDeploymentRecord;
        deployments?: ProjectDeploymentRecord[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Publish failed.");
        return;
      }
      if (data.deployments) setDeployments(data.deployments);
      setNotice("Project published to Vercel.");
      router.refresh();
    } finally {
      setPublishing(false);
    }
  }

  async function handleAttachExternal(e: React.FormEvent) {
    e.preventDefault();
    setAttaching(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/external-deployment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deploymentUrl: externalUrl.trim(),
          commitSha: externalSha.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        deployment?: ProjectDeploymentRecord;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to attach deployment URL.");
        return;
      }
      if (data.deployment) {
        setDeployments((prev) => [data.deployment!, ...prev]);
      }
      setExternalUrl("");
      setNotice("Published Vercel deployment URL attached.");
      router.refresh();
    } finally {
      setAttaching(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}

      {/* BUILD SECTION */}
      <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Hammer className="h-5 w-5 text-emerald-400" />
            <h2 className="text-base font-semibold text-white">Build Pipeline</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={refreshAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:border-slate-500"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
            {isOwner && (
              <button
                type="button"
                disabled={busy || !hasConnectedRepo || !isBuildWorkerConfigured}
                onClick={handleStartBuild}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                {busy ? "Working..." : "Build Project"}
              </button>
            )}
          </div>
        </div>

        {!isBuildWorkerConfigured ? (
          <p className="text-sm text-amber-300">
            Automated isolated builds are deferred until the Docker build worker is active.
          </p>
        ) : !hasConnectedRepo ? (
          <p className="text-sm text-slate-400">Connect a GitHub repository above to enable builds.</p>
        ) : latestBuild ? (
          <div className="grid gap-3 rounded-lg border border-slate-800 bg-[#090d16] p-4 sm:grid-cols-4 text-xs">
            <div>
              <span className="text-slate-500">Status</span>
              <p className="mt-0.5 font-semibold uppercase text-emerald-400">{latestBuild.status}</p>
            </div>
            <div>
              <span className="text-slate-500">Commit</span>
              <p className="mt-0.5 font-mono text-slate-200">{latestBuild.commit_sha.slice(0, 12)}</p>
            </div>
            <div>
              <span className="text-slate-500">Framework / Sandbox</span>
              <p className="mt-0.5 text-slate-200">
                {latestBuild.framework} ({latestBuild.sandbox_mode})
              </p>
            </div>
            <div>
              <span className="text-slate-500">Duration</span>
              <p className="mt-0.5 text-slate-200">
                {latestBuild.duration_ms != null ? `${(latestBuild.duration_ms / 1000).toFixed(1)}s` : "—"}
              </p>
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-400">No builds yet. Click Build Project to start.</p>
        )}

        {selectedLogs !== null && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Terminal className="h-3.5 w-3.5" /> Sanitized Build Logs
            </div>
            <pre className="max-h-56 overflow-auto rounded-lg border border-slate-800 bg-[#060911] p-3 text-xs font-mono text-slate-300 whitespace-pre-wrap">
              {selectedLogs || "No logs recorded yet."}
            </pre>
          </div>
        )}
      </div>

      {/* PUBLISH SECTION */}
      <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-white">Publish & Live 3D Project</h2>
          <div className="flex flex-wrap items-center gap-2">
            {activeDeployment?.deployment_url && (
              <a
                href={activeDeployment.deployment_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
              >
                View Live Project <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            {isOwner && latestSuccessfulBuild && (
              <button
                type="button"
                disabled={publishing}
                onClick={() => handlePublish(latestSuccessfulBuild.id)}
                className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {publishing ? "Publishing..." : "Publish Project"}
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-3 rounded-lg border border-slate-800 bg-[#090d16] p-4 sm:grid-cols-3 text-xs">
          <div>
            <span className="text-slate-500">Publishing State</span>
            <p className="mt-0.5 font-medium text-white">
              {activeDeployment?.status === "ready"
                ? "Published"
                : latestSuccessfulBuild
                  ? "Ready to publish"
                  : latestBuild?.status === "failed"
                    ? "Build failed"
                    : "Not built"}
            </p>
          </div>
          <div className="sm:col-span-2">
            <span className="text-slate-500">Active Published URL</span>
            <p className="mt-0.5 font-mono text-emerald-400 truncate">
              {activeDeployment?.deployment_url || "—"}
            </p>
          </div>
        </div>

        {isOwner && (
          <form onSubmit={handleAttachExternal} className="space-y-3 border-t border-slate-800 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Attach Published Vercel URL
            </h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="url"
                required
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="https://erhouse.vercel.app"
                className="rounded-lg border border-slate-700 bg-[#090d16] px-3 py-2 text-xs text-white sm:col-span-2"
              />
              <div className="flex gap-2">
                <input
                  value={externalSha}
                  onChange={(e) => setExternalSha(e.target.value)}
                  placeholder="Commit SHA (optional)"
                  className="w-full rounded-lg border border-slate-700 bg-[#090d16] px-3 py-2 text-xs font-mono text-white"
                />
                <button
                  type="submit"
                  disabled={attaching}
                  className="shrink-0 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {attaching ? "Saving..." : "Attach"}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* BUILD HISTORY */}
      <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-6 space-y-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-slate-400" />
          <h2 className="text-base font-semibold text-white">Build History</h2>
        </div>

        {builds.length === 0 ? (
          <p className="text-xs text-slate-500">No build history yet.</p>
        ) : (
          <div className="divide-y divide-slate-800 text-xs">
            {builds.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div>
                  <span className="font-mono text-white">{b.commit_sha.slice(0, 8)}</span>{" "}
                  <span className="text-slate-400">({b.branch} · {b.trigger_source})</span>
                  <span className="ml-2 rounded bg-slate-800 px-2 py-0.5 uppercase text-emerald-300">
                    {b.status}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedLogs(b.sanitized_logs)}
                    className="text-slate-300 hover:text-white underline"
                  >
                    Logs
                  </button>
                  {isOwner && (b.status === "queued" || b.status === "preparing" || b.status === "building") && (
                    <button
                      type="button"
                      onClick={() => handleCancelBuild(b.id)}
                      className="inline-flex items-center gap-1 text-rose-300 hover:text-rose-200"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Cancel
                    </button>
                  )}
                  {isOwner && (b.status === "failed" || b.status === "cancelled") && (
                    <button
                      type="button"
                      onClick={() => handleRetryBuild(b.id)}
                      className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Retry
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* DEPLOYMENT HISTORY */}
      <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-6 space-y-3">
        <h2 className="text-base font-semibold text-white">Deployment History</h2>
        {deployments.length === 0 ? (
          <p className="text-xs text-slate-500">No deployments yet.</p>
        ) : (
          <div className="divide-y divide-slate-800 text-xs">
            {deployments.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <div>
                  <span className="font-mono text-white">{d.commit_sha.slice(0, 8)}</span>
                  <span className="ml-2 rounded bg-slate-800 px-2 py-0.5 uppercase text-emerald-300">
                    {d.status}
                  </span>
                </div>
                {d.deployment_url ? (
                  <a
                    href={d.deployment_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-400 hover:underline"
                  >
                    Open <ExternalLink className="h-3 w-3" />
                  </a>
                ) : (
                  <span className="text-slate-500">{d.error_message || "—"}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
