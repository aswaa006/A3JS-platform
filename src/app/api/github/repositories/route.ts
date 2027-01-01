import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getGitHubAppConfig } from "@/lib/github/config";
import { listInstallationRepositories } from "@/lib/github/app-client";

export async function GET() {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured." }, { status: 503 });
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: conn } = await supabase
    .from("github_connections")
    .select("connection_status, installation_id, github_username")
    .eq("user_id", user.id)
    .single();

  if (!conn || conn.connection_status !== "connected" || !conn.installation_id) {
    return NextResponse.json({ repositories: [], installationConnected: false });
  }

  const gh = getGitHubAppConfig();
  if (!gh.isAppConfigured) {
    return NextResponse.json({ error: "GitHub App private key not configured." }, { status: 503 });
  }

  try {
    const repositories = await listInstallationRepositories(conn.installation_id);
    return NextResponse.json({
      installationConnected: true,
      repositories: repositories.map((r) => ({
        id: r.id,
        name: r.name,
        full_name: r.full_name,
        owner: r.owner.login,
        private: r.private,
        default_branch: r.default_branch,
        description: r.description,
        updated_at: r.updated_at,
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list repositories." },
      { status: 502 }
    );
  }
}
