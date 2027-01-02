import { notFound, redirect } from "next/navigation";
import { DashboardShell } from "@/components/DashboardShell";
import { ProjectDetailEditor } from "@/components/ProjectDetailEditor";
import { createClient } from "@/lib/supabase/server";
import { getWorkerConfig } from "@/lib/builds/worker-client";
import type { ProjectBuildRecord, ProjectDeploymentRecord } from "@/lib/builds/types";
import { getVercelOAuthConfig } from "@/lib/vercel/config";
import type { ProjectVercelLinkRecord } from "@/lib/vercel/sync-service";
import type { ProjectWorldHouseSummary, ProjectWorldRequestSummary } from "@/components/ProjectOpenWorldPanel";

function isMissingOptionalTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    Boolean(err.message?.includes("does not exist")) ||
    Boolean(err.message?.includes("Could not find the table"))
  );
}

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();
  if (!supabase) redirect("/login?setup=missing");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [
    { data: project },
    { data: repoMapping },
    { data: ghConn },
    { data: legacyDeployments, error: legacyDepErr },
    { data: buildsData, error: buildsErr },
    { data: m6Deployments, error: m6DepErr },
    { data: vercelConn, error: vercelConnErr },
    { data: vercelLink, error: vercelLinkErr },
    { data: worldReqs, error: worldReqsErr },
    { data: worldHouse, error: worldHouseErr },
  ] = await Promise.all([
    supabase
      .from("projects")
      .select("id, owner_id, name, slug, description, project_type, visibility, status, created_at, updated_at")
      .eq("id", id)
      .single(),
    supabase
      .from("project_repositories")
      .select("id, full_name, selected_branch, default_branch, visibility, latest_commit_sha, last_synced_at, connection_status")
      .eq("project_id", id)
      .maybeSingle(),
    supabase
      .from("github_connections")
      .select("connection_status, installation_id")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("deployments")
      .select("id, project_id, deployment_url, deployment_status, published_commit_sha, created_at")
      .eq("project_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("project_builds")
      .select("*")
      .eq("project_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("project_deployments")
      .select("*")
      .eq("project_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("vercel_connections")
      .select("connection_status")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("project_vercel_links")
      .select("*")
      .eq("project_id", id)
      .maybeSingle(),
    supabase
      .from("world_placement_requests")
      .select("*, world_plots(plot_code, label, zone, status)")
      .eq("project_id", id)
      .order("created_at", { ascending: false }),
    supabase
      .from("world_houses")
      .select("*")
      .eq("project_id", id)
      .maybeSingle(),
  ]);

  if (!project) notFound();
  if (legacyDepErr) throw new Error(legacyDepErr.message);
  if (buildsErr && !isMissingOptionalTableError(buildsErr)) {
    throw new Error(buildsErr.message);
  }
  if (m6DepErr && !isMissingOptionalTableError(m6DepErr)) {
    throw new Error(m6DepErr.message);
  }
  if (vercelConnErr && !isMissingOptionalTableError(vercelConnErr)) {
    throw new Error(vercelConnErr.message);
  }
  if (vercelLinkErr && !isMissingOptionalTableError(vercelLinkErr)) {
    throw new Error(vercelLinkErr.message);
  }
  if (worldReqsErr && !isMissingOptionalTableError(worldReqsErr)) {
    throw new Error(worldReqsErr.message);
  }
  if (worldHouseErr && !isMissingOptionalTableError(worldHouseErr)) {
    throw new Error(worldHouseErr.message);
  }

  const mappedLegacyDeployments: ProjectDeploymentRecord[] = (legacyDeployments ?? []).map((d) => ({
    id: d.id,
    project_id: d.project_id,
    owner_id: project.owner_id,
    build_id: "",
    commit_sha: d.published_commit_sha ?? "",
    vercel_deployment_id: null,
    deployment_url: d.deployment_url,
    status:
      d.deployment_status === "ready"
        ? "ready"
        : d.deployment_status === "failed"
          ? "failed"
          : "deploying",
    error_message: null,
    created_at: d.created_at,
    updated_at: d.created_at,
  }));

  const combinedDeployments: ProjectDeploymentRecord[] =
    m6Deployments && m6Deployments.length > 0
      ? (m6Deployments as ProjectDeploymentRecord[])
      : mappedLegacyDeployments;

  const isOwner = project.owner_id === user.id;
  const hasGitHubInstallation =
    ghConn?.connection_status === "connected" && Boolean(ghConn?.installation_id);
  const isBuildWorkerConfigured = getWorkerConfig().isConfigured;
  const isVercelConnected = vercelConn?.connection_status === "connected";
  const isVercelOAuthConfigured = getVercelOAuthConfig().isOAuthConfigured;

  const safeWorldHouse = worldHouse
    ? (({ prepared_module_code: _pmc, previous_module_code: _prev, ...rest }) => rest)(
        worldHouse as ProjectWorldHouseSummary & {
          prepared_module_code?: unknown;
          previous_module_code?: unknown;
        }
      )
    : null;

  return (
    <DashboardShell userEmail={user.email}>
      <ProjectDetailEditor
        project={{ ...project, active_deployment_id: null }}
        isOwner={isOwner}
        initialRepository={repoMapping}
        hasGitHubInstallation={hasGitHubInstallation}
        isBuildWorkerConfigured={isBuildWorkerConfigured}
        isVercelConnected={isVercelConnected}
        isVercelOAuthConfigured={isVercelOAuthConfigured}
        initialVercelLink={(vercelLink as ProjectVercelLinkRecord | null) ?? null}
        initialWorldRequests={(worldReqs as unknown as ProjectWorldRequestSummary[]) ?? []}
        initialWorldHouse={safeWorldHouse}
        initialBuilds={(buildsData as ProjectBuildRecord[]) ?? []}
        initialDeployments={combinedDeployments}
      />
    </DashboardShell>
  );
}
