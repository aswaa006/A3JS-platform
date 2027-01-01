import { createAdminClient } from "@/lib/supabase/admin";
import { ACTIVE_BUILD_STATUSES, CANCELLABLE_BUILD_STATUSES } from "@/lib/builds/constants";
import { sanitizeBuildLogs } from "@/lib/builds/log-sanitizer";
import type { BuildStatus, ProjectBuildRecord } from "@/lib/builds/types";

export async function listProjectBuilds(projectId: string): Promise<ProjectBuildRecord[]> {
  const admin = createAdminClient();
  if (!admin) return [];
  const { data } = await admin
    .from("project_builds")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(25);
  return (data as ProjectBuildRecord[]) ?? [];
}

export async function findActiveBuildForCommit(
  projectId: string,
  commitSha: string
): Promise<ProjectBuildRecord | null> {
  const admin = createAdminClient();
  if (!admin) return null;
  const { data } = await admin
    .from("project_builds")
    .select("*")
    .eq("project_id", projectId)
    .eq("commit_sha", commitSha)
    .order("created_at", { ascending: false })
    .limit(5);

  const rows = (data as ProjectBuildRecord[]) ?? [];
  return rows.find((r) => ACTIVE_BUILD_STATUSES.has(r.status)) ?? null;
}

export async function updateBuildFromWorker(params: {
  buildId: string;
  status: BuildStatus;
  sandboxMode?: string;
  framework?: string;
  appendLog?: string;
  errorMessage?: string | null;
  artifactPath?: string | null;
  artifactSizeBytes?: number | null;
}): Promise<void> {
  const admin = createAdminClient();
  if (!admin) throw new Error("Admin client not configured.");

  const { data: existing } = await admin
    .from("project_builds")
    .select("status, sanitized_logs, build_started_at")
    .eq("id", params.buildId)
    .single();

  if (!existing) throw new Error("Build not found.");
  if (existing.status === "cancelled") {
    return;
  }

  const nowIso = new Date().toISOString();
  const nextLogs = params.appendLog
    ? sanitizeBuildLogs(`${existing.sanitized_logs}\n${params.appendLog}`.trim())
    : existing.sanitized_logs;

  const isTerminal =
    params.status === "successful" || params.status === "failed" || params.status === "cancelled";

  let durationMs: number | undefined;
  const startedAt = existing.build_started_at ?? (params.status === "preparing" ? nowIso : undefined);
  if (isTerminal && startedAt) {
    durationMs = Math.max(0, Date.now() - new Date(startedAt).getTime());
  }

  await admin
    .from("project_builds")
    .update({
      status: params.status,
      ...(params.sandboxMode ? { sandbox_mode: params.sandboxMode } : {}),
      ...(params.framework ? { framework: params.framework } : {}),
      sanitized_logs: nextLogs,
      ...(params.errorMessage !== undefined ? { error_message: params.errorMessage } : {}),
      ...(params.artifactPath !== undefined ? { artifact_path: params.artifactPath } : {}),
      ...(params.artifactSizeBytes !== undefined
        ? { artifact_size_bytes: params.artifactSizeBytes }
        : {}),
      ...(params.status === "preparing" && !existing.build_started_at
        ? { build_started_at: nowIso }
        : {}),
      ...(isTerminal ? { build_completed_at: nowIso } : {}),
      ...(durationMs !== undefined ? { duration_ms: durationMs } : {}),
    })
    .eq("id", params.buildId);
}

export async function cancelBuildJob(buildId: string, ownerId: string): Promise<boolean> {
  const admin = createAdminClient();
  if (!admin) return false;
  const { data: build } = await admin
    .from("project_builds")
    .select("id, owner_id, status")
    .eq("id", buildId)
    .single();
  if (!build || build.owner_id !== ownerId || !CANCELLABLE_BUILD_STATUSES.has(build.status)) {
    return false;
  }
  await admin
    .from("project_builds")
    .update({
      status: "cancelled",
      build_completed_at: new Date().toISOString(),
      error_message: "Cancelled by project owner.",
    })
    .eq("id", buildId);
  return true;
}
