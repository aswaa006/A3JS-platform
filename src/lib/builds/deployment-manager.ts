import { createAdminClient } from "@/lib/supabase/admin";
import { deployArtifactToVercel } from "@/lib/builds/vercel-deployer";
import type { ProjectDeploymentRecord } from "@/lib/builds/types";

export async function listProjectDeployments(
  projectId: string
): Promise<ProjectDeploymentRecord[]> {
  const admin = createAdminClient();
  if (!admin) return [];
  const { data } = await admin
    .from("project_deployments")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(20);
  return (data as ProjectDeploymentRecord[]) ?? [];
}

export async function publishSuccessfulBuild(params: {
  projectId: string;
  ownerId: string;
  projectSlug: string;
  buildId: string;
}): Promise<ProjectDeploymentRecord> {
  const admin = createAdminClient();
  if (!admin) throw new Error("Admin client not configured.");

  const { data: build } = await admin
    .from("project_builds")
    .select("id, project_id, owner_id, commit_sha, status, artifact_path")
    .eq("id", params.buildId)
    .single();

  if (!build || build.project_id !== params.projectId || build.owner_id !== params.ownerId) {
    throw new Error("Build not found or unauthorized.");
  }
  if (build.status !== "successful" || !build.artifact_path) {
    throw new Error("Only successful builds with validated artifacts can be published.");
  }

  const { data: deployment, error: insErr } = await admin
    .from("project_deployments")
    .insert({
      project_id: params.projectId,
      owner_id: params.ownerId,
      build_id: build.id,
      commit_sha: build.commit_sha,
      status: "deploying",
    })
    .select("*")
    .single();

  if (insErr || !deployment) {
    throw new Error(insErr?.message || "Failed to create deployment record.");
  }

  try {
    const result = await deployArtifactToVercel(params.projectSlug, build.artifact_path);

    const { data: readyDep } = await admin
      .from("project_deployments")
      .update({
        status: "ready",
        vercel_deployment_id: result.deploymentId,
        deployment_url: result.url,
      })
      .eq("id", deployment.id)
      .select("*")
      .single();

    // Only update active_deployment_id AFTER deployment reaches READY
    await admin
      .from("projects")
      .update({ active_deployment_id: deployment.id, status: "published" })
      .eq("id", params.projectId)
      .eq("owner_id", params.ownerId);

    return (readyDep ?? deployment) as ProjectDeploymentRecord;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Deployment failed.";
    const { data: failedDep } = await admin
      .from("project_deployments")
      .update({
        status: "failed",
        error_message: errMsg,
      })
      .eq("id", deployment.id)
      .select("*")
      .single();
    throw Object.assign(new Error(errMsg), { deployment: failedDep });
  }
}
