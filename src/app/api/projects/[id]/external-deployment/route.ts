import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  validateExternalDeploymentUrl,
  validateOptionalCommitSha,
} from "@/lib/builds/external-deployment";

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
    | { deploymentUrl?: string; commitSha?: string }
    | null;

  const urlCheck = validateExternalDeploymentUrl(body?.deploymentUrl ?? "");
  if (!urlCheck.ok) {
    return NextResponse.json({ error: urlCheck.error }, { status: 400 });
  }

  const shaCheck = validateOptionalCommitSha(body?.commitSha);
  if (!shaCheck.ok) {
    return NextResponse.json(
      { error: "commitSha must be a 7–40 character hexadecimal Git SHA." },
      { status: 400 }
    );
  }

  const { data: project, error: projErr } = await supabase
    .from("projects")
    .select("id, owner_id")
    .eq("id", projectId)
    .single();

  if (projErr || !project || project.owner_id !== user.id) {
    return NextResponse.json(
      { error: "Forbidden: only the project owner can attach deployments." },
      { status: 403 }
    );
  }

  const { data: inserted, error: insErr } = await supabase
    .from("deployments")
    .insert({
      project_id: project.id,
      deployment_url: urlCheck.normalizedUrl,
      deployment_status: "ready",
      published_commit_sha: shaCheck.value,
    })
    .select("id, project_id, deployment_url, deployment_status, published_commit_sha, created_at")
    .single();

  if (insErr || !inserted) {
    return NextResponse.json(
      { error: insErr?.message || "Failed to record external deployment." },
      { status: 500 }
    );
  }

  const { error: updErr } = await supabase
    .from("projects")
    .update({ status: "published" })
    .eq("id", project.id)
    .eq("owner_id", user.id);

  if (updErr) {
    // Roll back deployment row to keep state consistent
    await supabase.from("deployments").delete().eq("id", inserted.id);
    return NextResponse.json(
      { error: "Failed to update project status; deployment rolled back." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      deployment: {
        id: inserted.id,
        project_id: inserted.project_id,
        owner_id: user.id,
        build_id: "",
        commit_sha: inserted.published_commit_sha ?? "",
        vercel_deployment_id: null,
        deployment_url: inserted.deployment_url,
        status: inserted.deployment_status,
        error_message: null,
        created_at: inserted.created_at,
        updated_at: inserted.created_at,
      },
    },
    { status: 201 }
  );
}
