"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ShieldCheck, Trash2, XCircle } from "lucide-react";
import type { WorldPlotRecord } from "@/lib/world/registry";

interface AdminRequestRow {
  id: string;
  project_id: string;
  plot_id: string;
  project_name: string;
  developer_id: string;
  deployment_url: string;
  scene_package_version: string;
  status: string;
  rejection_reason: string | null;
  created_at: string;
  world_plots?: { plot_code: string; label: string; zone: string; status: string } | null;
}

export function AdminWorldPanel({
  initialRequests,
  initialPlots,
}: {
  initialRequests: AdminRequestRow[];
  initialPlots: WorldPlotRecord[];
}) {
  const router = useRouter();
  const [requests, setRequests] = useState<AdminRequestRow[]>(initialRequests);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reasonById, setReasonById] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function moderate(requestId: string, action: "approve" | "reject" | "revoke" | "remove") {
    setBusyId(requestId);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/world/requests/${requestId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          rejectionReason: reasonById[requestId] || undefined,
        }),
      });
      const data = (await res.json()) as { request?: AdminRequestRow; error?: string };
      if (!res.ok) {
        setError(data.error || `Failed to ${action} request.`);
      } else if (data.request) {
        setRequests((prev) =>
          prev.map((r) => (r.id === requestId ? { ...r, status: data.request!.status } : r))
        );
        setNotice(`Action '${action}' completed.`);
        router.refresh();
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <ShieldCheck className="h-6 w-6 text-emerald-400" />
          Open World Placement Moderation
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Review developer plot placement requests, approve or reject placements, and manage occupied neighbourhood plots.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      <section className="rounded-xl border border-slate-800 bg-[#0d1320] p-6">
        <h2 className="text-lg font-semibold text-white">Placement Requests ({requests.length})</h2>
        {requests.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400">No placement requests submitted yet.</p>
        ) : (
          <div className="mt-4 space-y-3">
            {requests.map((r) => (
              <div
                key={r.id}
                className="rounded-lg border border-slate-800 bg-[#090d16] p-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1 text-xs">
                  <p className="text-sm font-semibold text-white">
                    {r.project_name}{" "}
                    <span className="ml-2 rounded bg-slate-800 px-2 py-0.5 text-[11px] font-normal text-emerald-300">
                      {r.status}
                    </span>
                  </p>
                  <p className="text-slate-400">
                    Plot: <span className="text-slate-200">{r.world_plots?.plot_code ?? r.plot_id}</span> ·
                    Package v{r.scene_package_version}
                  </p>
                  {r.deployment_url && (
                    <a
                      href={r.deployment_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-400 underline"
                    >
                      {r.deployment_url}
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {r.status === "pending" && (
                    <>
                      <input
                        type="text"
                        placeholder="Optional rejection reason"
                        value={reasonById[r.id] ?? ""}
                        onChange={(e) =>
                          setReasonById((prev) => ({ ...prev, [r.id]: e.target.value }))
                        }
                        className="rounded-lg border border-slate-700 bg-[#0d1320] px-2.5 py-1.5 text-xs text-white"
                      />
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => moderate(r.id, "approve")}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.id}
                        onClick={() => moderate(r.id, "reject")}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </>
                  )}
                  {(r.status === "approved" || r.status === "published") && (
                    <button
                      type="button"
                      disabled={busyId === r.id}
                      onClick={() => moderate(r.id, r.status === "published" ? "remove" : "revoke")}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {r.status === "published" ? "Remove House" : "Revoke Approval"}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-slate-800 bg-[#0d1320] p-6">
        <h2 className="text-lg font-semibold text-white">Neighbourhood Plots ({initialPlots.length})</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {initialPlots.map((p) => (
            <div key={p.id} className="rounded-lg border border-slate-800 bg-[#090d16] p-3 text-xs">
              <p className="font-semibold text-white">{p.plot_code}</p>
              <p className="text-slate-400">{p.label}</p>
              <p className="mt-1 text-emerald-300 capitalize">{p.status}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
