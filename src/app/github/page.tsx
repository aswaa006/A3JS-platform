import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/DashboardShell";
import { GitHubConnectionsPanel } from "@/components/GitHubConnectionsPanel";
import { createClient } from "@/lib/supabase/server";
import { getGitHubAppConfig } from "@/lib/github/config";

export default async function GitHubPage() {
  const supabase = await createClient();
  if (!supabase) redirect("/login?setup=missing");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: connection }, { data: mappings }] = await Promise.all([
    supabase
      .from("github_connections")
      .select("github_username, github_avatar_url, installation_id, installation_account_login, connection_status, last_verified_at")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("project_repositories")
      .select("id, project_id, full_name, selected_branch, latest_commit_sha, connection_status, last_synced_at")
      .eq("owner_id", user.id),
  ]);

  const ghConfig = getGitHubAppConfig();

  return (
    <DashboardShell userEmail={user.email}>
      <GitHubConnectionsPanel
        initialConnection={connection}
        initialMappings={mappings ?? []}
        isOAuthConfigured={ghConfig.isOAuthConfigured}
        appSlug={ghConfig.appSlug}
      />
    </DashboardShell>
  );
}
