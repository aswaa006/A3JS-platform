import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/DashboardShell";
import { GitHubConnectionsPanel } from "@/components/GitHubConnectionsPanel";
import { VercelConnectionCard } from "@/components/VercelConnectionCard";
import { createClient } from "@/lib/supabase/server";
import { getGitHubAppConfig } from "@/lib/github/config";
import { getVercelOAuthConfig } from "@/lib/vercel/config";
import type { VercelConnectionSafe } from "@/lib/vercel/connection-store";

function isMissingOptionalTableError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === "42P01" ||
    err.code === "PGRST205" ||
    Boolean(err.message?.includes("does not exist")) ||
    Boolean(err.message?.includes("Could not find the table"))
  );
}

export default async function GitHubPage() {
  const supabase = await createClient();
  if (!supabase) redirect("/login?setup=missing");

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: connection }, { data: mappings }, { data: vercelConn, error: vercelErr }] =
    await Promise.all([
      supabase
        .from("github_connections")
        .select("github_username, github_avatar_url, installation_id, installation_account_login, connection_status, last_verified_at")
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("project_repositories")
        .select("id, project_id, full_name, selected_branch, latest_commit_sha, connection_status, last_synced_at")
        .eq("owner_id", user.id),
      supabase
        .from("vercel_connections")
        .select("user_id, vercel_user_id, vercel_username, vercel_team_id, vercel_team_slug, installation_id, token_expires_at, connection_status, last_verified_at")
        .eq("user_id", user.id)
        .maybeSingle(),
    ]);

  if (vercelErr && !isMissingOptionalTableError(vercelErr)) {
    throw new Error(vercelErr.message);
  }

  const ghConfig = getGitHubAppConfig();
  const vercelConfig = getVercelOAuthConfig();

  return (
    <DashboardShell userEmail={user.email}>
      <GitHubConnectionsPanel
        initialConnection={connection}
        initialMappings={mappings ?? []}
        isOAuthConfigured={ghConfig.isOAuthConfigured}
        appSlug={ghConfig.appSlug}
      />
      <VercelConnectionCard
        initialConnection={(vercelConn as VercelConnectionSafe | null) ?? null}
        isVercelOAuthConfigured={vercelConfig.isOAuthConfigured}
      />
    </DashboardShell>
  );
}
