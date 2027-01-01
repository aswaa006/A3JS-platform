import type { SupabaseClient } from "@supabase/supabase-js";
import type { VercelDeploymentState, VercelDeploymentSummary } from "./oauth-client.ts";

export interface ProjectVercelLinkRecord {
  id: string;
  project_id: string;
  owner_id: string;
  vercel_project_id: string;
  vercel_project_name: string;
  vercel_team_id: string | null;
  repo_full_name: string;
  production_branch: string;
  framework: string;
  active_production_url: string | null;
  active_deployment_id: string | null;
  active_commit_sha: string | null;
  active_deployed_at: string | null;
  last_deployment_id: string | null;
  last_deployment_state: VercelDeploymentState | null;
  last_deployment_url: string | null;
  last_deployment_branch: string | null;
  last_commit_sha: string | null;
  last_deployment_created_at: string | null;
  last_deployment_completed_at: string | null;
  last_synced_at: string | null;
}

export interface NormalizedDeploymentEvent {
  deploymentId: string;
  state: VercelDeploymentState;
  url: string | null;
  target: "production" | "staging" | null;
  branch: string | null;
  commitSha: string | null;
  createdAt: string | null;
  completedAt: string | null;
}

export function normalizeVercelUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  return trimmed.startsWith("https://") ? trimmed : `https://${trimmed.replace(/^http:\/\//, "")}`;
}

export function mapVercelStateToLegacyStatus(
  state: VercelDeploymentState
): "queued" | "building" | "ready" | "failed" {
  switch (state) {
    case "QUEUED":
      return "queued";
    case "BUILDING":
      return "building";
    case "READY":
      return "ready";
    case "ERROR":
    case "CANCELED":
      return "failed";
  }
}

export function normalizeFromVercelApiDeployment(
  dep: VercelDeploymentSummary
): NormalizedDeploymentEvent {
  const state = (dep.readyState ?? dep.state ?? "QUEUED") as VercelDeploymentState;
  const branch =
    dep.meta?.githubCommitRef ??
    dep.meta?.gitlabCommitRef ??
    dep.meta?.bitbucketCommitRef ??
    null;
  const commitSha =
    dep.meta?.githubCommitSha ??
    dep.meta?.gitlabCommitSha ??
    dep.meta?.bitbucketCommitSha ??
    null;
  return {
    deploymentId: dep.uid || dep.id || "",
    state,
    url: normalizeVercelUrl(dep.url),
    target: dep.target ?? null,
    branch,
    commitSha,
    createdAt: dep.createdAt ? new Date(dep.createdAt).toISOString() : null,
    completedAt: dep.ready ? new Date(dep.ready).toISOString() : state === "READY" ? new Date().toISOString() : null,
  };
}

/**
 * Computes the next project_vercel_links update without ever overwriting
 * an existing successful live production deployment on failed or preview runs.
 */
export function computeDeploymentSyncUpdate(
  existing: Pick<
    ProjectVercelLinkRecord,
    | "active_production_url"
    | "active_deployment_id"
    | "active_commit_sha"
    | "active_deployed_at"
    | "production_branch"
  >,
  ev: NormalizedDeploymentEvent
) {
  const nowIso = new Date().toISOString();
  const isProduction =
    ev.target === "production" ||
    (ev.target === null && Boolean(ev.branch && ev.branch === existing.production_branch));

  const update: Record<string, unknown> = {
    last_deployment_id: ev.deploymentId,
    last_deployment_state: ev.state,
    last_deployment_url: ev.url,
    last_deployment_branch: ev.branch,
    last_commit_sha: ev.commitSha,
    last_deployment_created_at: ev.createdAt,
    last_deployment_completed_at: ev.completedAt,
    last_synced_at: nowIso,
  };

  if (isProduction && ev.state === "READY" && ev.url) {
    update.active_production_url = ev.url;
    update.active_deployment_id = ev.deploymentId;
    update.active_commit_sha = ev.commitSha;
    update.active_deployed_at = ev.completedAt ?? nowIso;
  }

  return {
    update,
    promotedToActive: Boolean(isProduction && ev.state === "READY" && ev.url),
  };
}

export async function persistVercelDeploymentSync(
  db: SupabaseClient,
  link: ProjectVercelLinkRecord,
  ev: NormalizedDeploymentEvent,
  preferredProductionAlias?: string | null
) {
  const effectiveEv: NormalizedDeploymentEvent =
    preferredProductionAlias && ev.target === "production" && ev.state === "READY"
      ? { ...ev, url: normalizeVercelUrl(preferredProductionAlias) ?? ev.url }
      : ev;

  const { update, promotedToActive } = computeDeploymentSyncUpdate(link, effectiveEv);

  await db.from("project_vercel_links").update(update).eq("id", link.id);

  if (effectiveEv.deploymentId) {
    await db.from("deployments").upsert(
      {
        project_id: link.project_id,
        vercel_deployment_id: effectiveEv.deploymentId,
        deployment_url: effectiveEv.url,
        deployment_status: mapVercelStateToLegacyStatus(effectiveEv.state),
        published_commit_sha: effectiveEv.commitSha,
      },
      { onConflict: "vercel_deployment_id" }
    );
  }

  if (promotedToActive) {
    await db
      .from("projects")
      .update({ status: "published" })
      .eq("id", link.project_id)
      .eq("owner_id", link.owner_id);
  }

  return { promotedToActive, update };
}
