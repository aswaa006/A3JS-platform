"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Globe, MapPin, Rocket, Sparkles } from "lucide-react";

export interface ProjectWorldRequestSummary {
  id: string;
  plot_id: string;
  status: string;
  scene_package_version: string;
  rejection_reason: string | null;
  world_plots?: { plot_code: string; label: string; zone: string; status: string } | null;
}

export interface ProjectWorldHouseSummary {
  id: string;
  plot_id: string;
  scene_package_version: string;
  status: string;
  published_at: string;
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
  const [nextVersion, setNextVersion] = useState(
    initialHouse?.scene_package_version ?? initialRequests[0]?.scene_package_version ?? "1.0.0"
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
        }),
      });
      const data = (await res.json()) as {
        house?: ProjectWorldHouseSummary;
        idempotent?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Failed to publish house to Open World.");
      } else if (data.house) {
        setHouse(data.house);
        setRequests((prev) =>
          prev.map((r) => (r.id === activeReq.id ? { ...r, status: "published" } : r))
        );
        setNotice(
          data.idempotent
            ? `House is already published in Open World at v${data.house.scene_package_version}.`
            : `Published to Open World (v${data.house.scene_package_version})!`
        );
        router.refresh();
      }
    } finally {
      setPushing(false);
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
            Request a plot in the shared 3D neighbourhood and publish your house scene package after admin approval.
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
              {activeReq.status}
            </span>
          </div>

          {activeReq.rejection_reason && (
            <p className="text-red-300">Reason: {activeReq.rejection_reason}</p>
          )}

          {house && house.status === "published" && (
            <p className="text-emerald-300 flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              Live in Open World · Package v{house.scene_package_version}
            </p>
          )}

          {canPushToWorld && (
            <div className="pt-2 flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={nextVersion}
                onChange={(e) => setNextVersion(e.target.value)}
                aria-label="Scene package version"
                className="w-28 rounded-lg border border-slate-700 bg-[#0d1320] px-2.5 py-1.5 text-xs text-white"
              />
              <button
                type="button"
                onClick={handlePushToWorld}
                disabled={pushing}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                <Rocket className="h-3.5 w-3.5" />
                {pushing ? "Publishing..." : house?.status === "published" ? "Sync / Push Update" : "Push to World"}
              </button>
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
