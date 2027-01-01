import { notFound, redirect } from "next/navigation";
import { DashboardShell } from "@/components/DashboardShell";
import { ProjectDetailEditor } from "@/components/ProjectDetailEditor";
import { createClient } from "@/lib/supabase/server";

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

  const [{ data: project }, { data: repoMapping }, { data: ghConn }] = await Promise.all([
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
  ]);

  if (!project) notFound();

  const isOwner = project.owner_id === user.id;
  const hasGitHubInstallation =
    ghConn?.connection_status === "connected" && Boolean(ghConn?.installation_id);

  return (
    <DashboardShell userEmail={user.email}>
      <ProjectDetailEditor
        project={project}
        isOwner={isOwner}
        initialRepository={repoMapping}
        hasGitHubInstallation={hasGitHubInstallation}
      />
    </DashboardShell>
  );
}
