import { createAdminClient } from "@/lib/supabase/admin";
import { getSiteUrl } from "@/lib/env";
import { findActiveBuildForCommit, updateBuildFromWorker } from "@/lib/builds/job-manager";
import { dispatchWorkerJob } from "@/lib/builds/worker-client";
import type { ProjectBuildRecord, TriggerSource } from "@/lib/builds/types";

export async function createAndDispatchBuild(params: {
  projectId: string;
  ownerId: string;
  repositoryId: string;
  installationId: number;
  repoFullName: string;
  branch: string;
  commitSha: string;
  triggerSource: TriggerSource;
}): Promise<{ build: ProjectBuildRecord; deduplicated: boolean }> {
  const admin = createAdminClient();
  if (!admin) {
    throw new Error("Server admin client is not configured.");
  }

  const existingActive = await findActiveBuildForCommit(params.projectId, params.commitSha);
  if (existingActive) {
    return { build: existingActive, deduplicated: true };
  }

  const { data: build, error: insertErr } = await admin
    .from("project_builds")
    .insert({
      project_id: params.projectId,
      owner_id: params.ownerId,
      repository_id: params.repositoryId,
      commit_sha: params.commitSha,
      branch: params.branch,
      trigger_source: params.triggerSource,
      status: "queued",
      sanitized_logs: `[${new Date().toISOString()}] Build queued (${params.triggerSource}) for ${params.repoFullName}@${params.commitSha.slice(0, 12)}`,
    })
    .select("*")
    .single();

  if (insertErr || !build) {
    throw new Error(insertErr?.message || "Failed to create build record.");
  }

  const dispatch = await dispatchWorkerJob({
    buildId: build.id,
    projectId: params.projectId,
    ownerId: params.ownerId,
    installationId: params.installationId,
    repoFullName: params.repoFullName,
    branch: params.branch,
    commitSha: params.commitSha,
    callbackUrl: `${getSiteUrl()}/api/worker/callback`,
    issuedAt: Date.now(),
  });

  if (!dispatch.accepted) {
    await updateBuildFromWorker({
      buildId: build.id,
      status: "failed",
      errorMessage: dispatch.error || "Failed to dispatch build job to worker.",
      appendLog: `[${new Date().toISOString()}] Dispatch error: ${dispatch.error}`,
    });
    const { data: failedRow } = await admin
      .from("project_builds")
      .select("*")
      .eq("id", build.id)
      .single();
    return { build: (failedRow ?? build) as ProjectBuildRecord, deduplicated: false };
  }

  return { build: build as ProjectBuildRecord, deduplicated: false };
}
