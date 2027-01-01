import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAndDispatchBuild } from "@/lib/builds/orchestrator";
import { getWorkerConfig } from "@/lib/builds/worker-client";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string; buildId: string }> }
) {
  const { id: projectId, buildId } = await context.params;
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

  const [{ data: prevBuild }, { data: mapping }] = await Promise.all([
    supabase
      .from("project_builds")
      .select("*")
      .eq("id", buildId)
      .eq("project_id", projectId)
      .eq("owner_id", user.id)
      .single(),
    supabase
      .from("project_repositories")
      .select("*")
      .eq("project_id", projectId)
      .eq("owner_id", user.id)
      .maybeSingle(),
  ]);

  if (!prevBuild) {
    return NextResponse.json({ error: "Build not found or unauthorized." }, { status: 404 });
  }
  if (!mapping || !mapping.installation_id) {
    return NextResponse.json({ error: "Repository installation is not active." }, { status: 400 });
  }

  try {
    const result = await createAndDispatchBuild({
      projectId,
      ownerId: user.id,
      repositoryId: mapping.id,
      installationId: mapping.installation_id,
      repoFullName: mapping.full_name,
      branch: prevBuild.branch,
      commitSha: prevBuild.commit_sha,
      triggerSource: "retry",
    });
    return NextResponse.json({ build: result.build, deduplicated: result.deduplicated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to retry build." },
      { status: 500 }
    );
  }
}
