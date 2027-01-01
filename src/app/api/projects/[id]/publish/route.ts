import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { listProjectDeployments, publishSuccessfulBuild } from "@/lib/builds/deployment-manager";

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

  const { data: m6Deployments, error: m6Err } = await supabase
    .from("project_deployments")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (!m6Err && m6Deployments && m6Deployments.length > 0) {
    return NextResponse.json({ deployments: m6Deployments });
  }

  const { data: legacy, error: legErr } = await supabase
    .from("deployments")
    .select("id, project_id, deployment_url, deployment_status, published_commit_sha, created_at")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(20);

  if (legErr) return NextResponse.json({ error: legErr.message }, { status: 403 });
  const mapped = (legacy ?? []).map((d) => ({
    id: d.id,
    project_id: d.project_id,
    owner_id: user.id,
    build_id: "",
    commit_sha: d.published_commit_sha ?? "",
    vercel_deployment_id: null,
    deployment_url: d.deployment_url,
    status: d.deployment_status,
    error_message: null,
    created_at: d.created_at,
    updated_at: d.created_at,
  }));
  return NextResponse.json({ deployments: mapped });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await context.params;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Supabase not configured." }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { buildId?: string } | null;
  if (!body?.buildId) {
    return NextResponse.json({ error: "buildId is required." }, { status: 400 });
  }

  const { data: project } = await supabase
    .from("projects")
    .select("id, owner_id, slug")
    .eq("id", projectId)
    .single();

  if (!project || project.owner_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const deployment = await publishSuccessfulBuild({
      projectId: project.id,
      ownerId: user.id,
      projectSlug: project.slug,
      buildId: body.buildId,
    });
    const deployments = await listProjectDeployments(project.id);
    return NextResponse.json({ deployment, deployments });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Publishing failed." },
      { status: 500 }
    );
  }
}
