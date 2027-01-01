import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getRepositoryMetadataAndHead } from "@/lib/github/app-client";

export async function POST(
  request: Request,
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

  const body = (await request.json().catch(() => null)) as
    | { fullName?: string; branch?: string }
    | null;
  const fullName = body?.fullName?.trim();
  const branch = body?.branch?.trim();
  if (!fullName || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(fullName)) {
    return NextResponse.json({ error: "Invalid repository fullName." }, { status: 400 });
  }

  const [{ data: project }, { data: conn }] = await Promise.all([
    supabase.from("projects").select("id, owner_id").eq("id", projectId).single(),
    supabase
      .from("github_connections")
      .select("connection_status, installation_id")
      .eq("user_id", user.id)
      .single(),
  ]);

  if (!project || project.owner_id !== user.id) {
    return NextResponse.json({ error: "Project not found or not owned by user." }, { status: 403 });
  }
  if (!conn || conn.connection_status !== "connected" || !conn.installation_id) {
    return NextResponse.json({ error: "GitHub App installation is not connected." }, { status: 400 });
  }

  try {
    const targetBranch = branch || "main";
    const { repo, commitSha } = await getRepositoryMetadataAndHead(
      conn.installation_id,
      fullName,
      targetBranch
    );

    const { data: mapping, error: upsertErr } = await supabase
      .from("project_repositories")
      .upsert(
        {
          project_id: project.id,
          owner_id: user.id,
          installation_id: conn.installation_id,
          github_repo_id: repo.id,
          repo_owner: repo.owner.login,
          repo_name: repo.name,
          full_name: repo.full_name,
          default_branch: repo.default_branch,
          selected_branch: branch || repo.default_branch,
          visibility: repo.private ? "private" : "public",
          latest_commit_sha: commitSha,
          last_synced_at: new Date().toISOString(),
          connection_status: "connected",
        },
        { onConflict: "project_id" }
      )
      .select()
      .single();

    if (upsertErr) {
      return NextResponse.json({ error: upsertErr.message }, { status: 500 });
    }
    return NextResponse.json({ repository: mapping });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to verify repository access." },
      { status: 403 }
    );
  }
}

export async function DELETE(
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

  const { error } = await supabase
    .from("project_repositories")
    .delete()
    .eq("project_id", projectId)
    .eq("owner_id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ unlinked: true });
}
