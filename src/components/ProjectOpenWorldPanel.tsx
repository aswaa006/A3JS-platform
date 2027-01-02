"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Globe, MapPin, Rocket, RotateCcw, Sparkles } from "lucide-react";

export interface ProjectWorldRequestSummary {
  id: string;
  plot_id: string;
  status: string;
  scene_package_version: string;
  rejection_reason: string | null;
  repo_full_name?: string | null;
  commit_sha?: string | null;
  entry_path?: string | null;
  build_status?: string | null;
  build_error?: string | null;
  world_plots?: { plot_code: string; label: string; zone: string; status: string } | null;
}

export interface ProjectWorldHouseSummary {
  id: string;
  plot_id: string;
  scene_package_version: string;
  status: string;
  published_at: string;
  repo_full_name?: string | null;
  commit_sha?: string | null;
  entry_path?: string | null;
  prepared_module_hash?: string | null;
  prepared_module_bytes?: number | null;
  build_status?: string | null;
  build_error?: string | null;
  previous_version?: string | null;
  previous_commit_sha?: string | null;
}

export function ProjectOpenWorldPanel({
  projectId,
  isOwner,
  initialRequests,
  initialHouse,
}: {
  projectId: string;
  isOwner: boolean;
  initialRequests: ProjectWorldRequestSummary[];
  initialHouse: ProjectWorldHouseSummary | null;
}) {
  const router = useRouter();
  const [requests, setRequests] = useState<ProjectWorldRequestSummary[]>(initialRequests);
  const [house, setHouse] = useState<ProjectWorldHouseSummary | null>(initialHouse);
  const [pushing, setPushing] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);
  const [entryPath, setEntryPath] = useState(
    initialHouse?.entry_path ?? initialRequests[0]?.entry_path ?? "a3js-world/entry.ts"
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const activeReq =
    requests.find((r) => r.status === "approved" || r.status === "published") ??
    requests[0] ??
    null;

  const canPushToWorld =
    isOwner && activeReq && (activeReq.status === "approved" || activeReq.status === "published");

  async function handlePushToWorld() {
    if (!activeReq) return;
    setPushing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/world`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId: activeReq.id,
          entryPath: entryPath.trim() || "a3js-world/entry.ts",
        }),
      });
      const data = (await res.json()) as {
        house?: ProjectWorldHouseSummary;
        idempotent?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to bundle and publish house to Open World.");
      } else if (data.house) {
        setHouse(data.house);
        setRequests((prev) =>
          prev.map((r) =>
            r.id === activeReq.id ? { ...r, status: "published", build_status: "published", build_error: null } : r
          )
        );
        setNotice(
          data.idempotent
            ? `Commit ${data.house.commit_sha?.slice(0, 7) ?? ""} is already published in Open World.`
            : `Bundled GitHub source (${Math.round((data.house.prepared_module_bytes ?? 0) / 1024)} KB) and published to Open World!`
        );
        router.refresh();
      }
    } finally {
      setPushing(false);
    }
  }

  async function handleRollback() {
    setRollingBack(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/world`, { method: "PATCH" });
      const data = (await res.json()) as { house?: ProjectWorldHouseSummary; error?: string };
      if (!res.ok) {
        setError(data.error || "Rollback failed.");
      } else if (data.house) {
        setHouse(data.house);
        setNotice(`Rolled back Open World house to commit ${data.house.commit_sha?.slice(0, 7) ?? "previous"}.`);
        router.refresh();
      }
    } finally {
      setRollingBack(false);
    }
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0d1320] p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <Globe className="h-4 w-4 text-emerald-400" />
            A3JS Open World Neighbourhood
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Retrieves your Three.js source from GitHub (<code className="font-mono">a3js-world/entry.ts</code>), bundles it, and publishes it to your approved plot.
          </p>
        </div>

        <Link
          href="/world"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
        >
          <MapPin className="h-3.5 w-3.5 text-emerald-400" />
          Enter Open World
        </Link>
      </div>

      {activeReq ? (
        <div className="mt-4 rounded-lg border border-slate-800 bg-[#090d16] p-4 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-300">
              Plot:{" "}
              <strong className="text-white">
                {activeReq.world_plots?.plot_code ?? activeReq.plot_id}
              </strong>{" "}
              {activeReq.world_plots?.label ? `(${activeReq.world_plots.label})` : ""}
            </span>
            <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-medium capitalize text-emerald-300">
              {activeReq.build_status || activeReq.status}
            </span>
          </div>

          {activeReq.rejection_reason && (
            <p className="text-red-300">Reason: {activeReq.rejection_reason}</p>
          )}
          {activeReq.build_error && (
            <p className="rounded bg-red-500/10 p-2 text-red-300 font-mono text-[11px]">
              {activeReq.build_error}
            </p>
          )}

          {house && house.status === "published" && (
            <div className="text-emerald-300 flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                Live in Open World · v{house.scene_package_version}
              </span>
              {house.commit_sha && (
                <span className="font-mono text-slate-400">
                  commit {house.commit_sha.slice(0, 7)}
                </span>
              )}
              {house.prepared_module_bytes && (
                <span className="text-slate-400">
                  {Math.round(house.prepared_module_bytes / 1024)} KB bundle
                </span>
              )}
            </div>
          )}

          {canPushToWorld && (
            <div className="pt-2 flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={entryPath}
                onChange={(e) => setEntryPath(e.target.value)}
                aria-label="House entry point path"
                className="w-44 rounded-lg border border-slate-700 bg-[#0d1320] px-2.5 py-1.5 font-mono text-xs text-white"
              />
              <button
                type="button"
                onClick={handlePushToWorld}
                disabled={pushing}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                <Rocket className="h-3.5 w-3.5" />
                {pushing ? "Bundling & Publishing..." : house?.status === "published" ? "Sync / Push Update" : "Push to World"}
              </button>
              {house?.previous_commit_sha && (
                <button
                  type="button"
                  onClick={handleRollback}
                  disabled={rollingBack}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {rollingBack ? "Rolling back..." : `Rollback (${house.previous_commit_sha.slice(0, 7)})`}
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="mt-4 text-xs text-slate-400">
          No Open World plot requested yet. Visit{" "}
          <Link href="/world" className="text-emerald-400 underline">
            A3JS Open World
          </Link>{" "}
          to walk the neighbourhood and select an available plot.
        </p>
      )}

      {error && <p className="mt-3 text-xs text-red-300">{error}</p>}
      {notice && <p className="mt-3 text-xs text-emerald-300">{notice}</p>}
    </div>
  );
}
