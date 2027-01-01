import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getRepositoryMetadataAndHead } from "@/lib/github/app-client";
import { createAndDispatchBuild } from "@/lib/builds/orchestrator";
import { listProjectBuilds } from "@/lib/builds/job-manager";
import { getWorkerConfig } from "@/lib/builds/worker-client";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await context.params;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Supabase not configured." }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // RLS on project_builds enforces owner/member read
  const { data: builds, error } = await supabase
    .from("project_builds")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(25);

  if (error) return NextResponse.json({ error: error.message }, { status: 403 });
  return NextResponse.json({ builds: builds ?? [] });
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await context.params;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Supabase not configured." }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!getWorkerConfig().isConfigured) {
    return NextResponse.json(
      { error: "Automated isolated builds are deferred until the Docker build worker is active." },
      { status: 503 }
    );
  }

  const [{ data: project }, { data: mapping }] = await Promise.all([
    supabase.from("projects").select("id, owner_id").eq("id", projectId).single(),
    supabase
      .from("project_repositories")
      .select("*")
      .eq("project_id", projectId)
      .eq("owner_id", user.id)
      .maybeSingle(),
  ]);

  if (!project || project.owner_id !== user.id) {
    return NextResponse.json({ error: "Forbidden: project owner required." }, { status: 403 });
  }
  if (!mapping || mapping.connection_status !== "connected" || !mapping.installation_id) {
    return NextResponse.json(
      { error: "Connect an active GitHub repository before building." },
      { status: 400 }
    );
  }

  let commitSha = mapping.latest_commit_sha;
  try {
    const head = await getRepositoryMetadataAndHead(
      mapping.installation_id,
      mapping.full_name,
      mapping.selected_branch
    );
    if (head.commitSha) {
      commitSha = head.commitSha;
    }
  } catch {
    // Fall back to latest synced commit SHA if GitHub head lookup fails temporarily
  }

  if (!commitSha) {
    return NextResponse.json(
      { error: "Could not resolve commit SHA for the configured branch." },
      { status: 400 }
    );
  }

  try {
    const result = await createAndDispatchBuild({
      projectId: project.id,
      ownerId: user.id,
      repositoryId: mapping.id,
      installationId: mapping.installation_id,
      repoFullName: mapping.full_name,
      branch: mapping.selected_branch,
      commitSha,
      triggerSource: "manual",
    });

    const builds = await listProjectBuilds(project.id);
    return NextResponse.json({
      build: result.build,
      deduplicated: result.deduplicated,
      builds,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to start build." },
      { status: 500 }
    );
  }
}
