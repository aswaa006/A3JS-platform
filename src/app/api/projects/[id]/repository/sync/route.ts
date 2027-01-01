import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getRepositoryMetadataAndHead } from "@/lib/github/app-client";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await context.params;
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

  const { data: mapping } = await supabase
    .from("project_repositories")
    .select("*")
    .eq("project_id", projectId)
    .eq("owner_id", user.id)
    .single();

  if (!mapping || !mapping.installation_id) {
    return NextResponse.json({ error: "No connected repository found for project." }, { status: 404 });
  }

  try {
    const { repo, commitSha } = await getRepositoryMetadataAndHead(
      mapping.installation_id,
      mapping.full_name,
      mapping.selected_branch
    );

    const { data: updated, error: updateErr } = await supabase
      .from("project_repositories")
      .update({
        full_name: repo.full_name,
        repo_owner: repo.owner.login,
        repo_name: repo.name,
        default_branch: repo.default_branch,
        visibility: repo.private ? "private" : "public",
        latest_commit_sha: commitSha,
        last_synced_at: new Date().toISOString(),
        connection_status: "connected",
      })
      .eq("id", mapping.id)
      .select()
      .single();

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }
    return NextResponse.json({ repository: updated });
  } catch (err) {
    const status = (err as { status?: number })?.status;
    const nextStatus = status === 404 ? "unavailable" : status === 403 || status === 401 ? "access_revoked" : "sync_failed";
    await supabase
      .from("project_repositories")
      .update({ connection_status: nextStatus })
      .eq("id", mapping.id);

    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sync failed.", connection_status: nextStatus },
      { status: 502 }
    );
  }
}
