import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getUserVercelAccessToken,
  handleVercelAuthError,
} from "@/lib/vercel/connection-store";
import {
  createVercelProjectWithGitHub,
  getVercelProject,
  linkGitHubRepoToVercelProject,
  listVercelDeployments,
} from "@/lib/vercel/oauth-client";
import {
  normalizeFromVercelApiDeployment,
  persistVercelDeploymentSync,
  type ProjectVercelLinkRecord,
} from "@/lib/vercel/sync-service";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await context.params;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Supabase not configured." }, { status: 503 });

  const { data: link, error } = await supabase
    .from("project_vercel_links")
    .select("*")
    .eq("project_id", projectId)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 403 });
  return NextResponse.json({ link });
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

  const body = (await request.json().catch(() => null)) as {
    vercelProjectName?: string;
    existingVercelProjectId?: string;
    teamId?: string | null;
    framework?: string;
    buildCommand?: string;
    outputDirectory?: string;
    installCommand?: string;
  } | null;

  const [{ data: project }, { data: repoMapping }] = await Promise.all([
    supabase.from("projects").select("id, owner_id, slug, name").eq("id", projectId).single(),
    supabase
      .from("project_repositories")
      .select("id, full_name, selected_branch, connection_status")
      .eq("project_id", projectId)
      .eq("owner_id", user.id)
      .maybeSingle(),
  ]);

  if (!project || project.owner_id !== user.id) {
    return NextResponse.json({ error: "Forbidden: project owner required." }, { status: 403 });
  }
  if (!repoMapping || repoMapping.connection_status !== "connected") {
    return NextResponse.json(
      { error: "Connect a GitHub repository to this project first." },
      { status: 400 }
    );
  }

  const auth = await getUserVercelAccessToken(supabase, user.id);
  if (!auth) {
    return NextResponse.json(
      { error: "Connect your Vercel account before linking or creating a Vercel project." },
      { status: 400 }
    );
  }

  const teamId = body?.teamId !== undefined ? body.teamId : auth.connection.vercel_team_id;
  const targetName = (
    body?.vercelProjectName?.trim() || `a3js-${project.slug}`
  )
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .slice(0, 64);

  try {
    let vercelProject = body?.existingVercelProjectId
      ? await getVercelProject(auth.token, body.existingVercelProjectId, teamId)
      : await getVercelProject(auth.token, targetName, teamId);

    let created = false;
    if (!vercelProject) {
      vercelProject = await createVercelProjectWithGitHub(
        auth.token,
        {
          name: targetName,
          repoFullName: repoMapping.full_name,
          framework: body?.framework || "vite",
          buildCommand: body?.buildCommand,
          outputDirectory: body?.outputDirectory,
          installCommand: body?.installCommand,
        },
        teamId
      );
      created = true;
    } else if (
      !vercelProject.link?.repo ||
      vercelProject.link.repo.toLowerCase() !== repoMapping.full_name.toLowerCase()
    ) {
      vercelProject = await linkGitHubRepoToVercelProject(
        auth.token,
        vercelProject.id,
        repoMapping.full_name,
        teamId
      );
    }

    const { data: upserted, error: upsertErr } = await supabase
      .from("project_vercel_links")
      .upsert(
        {
          project_id: project.id,
          owner_id: user.id,
          vercel_project_id: vercelProject.id,
          vercel_project_name: vercelProject.name,
          vercel_team_id: teamId ?? null,
          repo_full_name: repoMapping.full_name,
          production_branch: repoMapping.selected_branch || "main",
          framework: vercelProject.framework || body?.framework || "vite",
          last_synced_at: new Date().toISOString(),
        },
        { onConflict: "project_id" }
      )
      .select("*")
      .single();

    if (upsertErr || !upserted) {
      return NextResponse.json(
        { error: upsertErr?.message || "Failed to save Vercel project link." },
        { status: 500 }
      );
    }

    const deployments = await listVercelDeployments(auth.token, vercelProject.id, teamId, 10);
    const prodReady = deployments.find(
      (d) => d.target === "production" && (d.readyState === "READY" || d.state === "READY")
    );
    const latest = prodReady ?? deployments[0];
    if (latest) {
      const normalized = normalizeFromVercelApiDeployment(latest);
      const canonicalAlias = `https://${vercelProject.name}.vercel.app`;
      await persistVercelDeploymentSync(
        supabase,
        upserted as ProjectVercelLinkRecord,
        normalized,
        canonicalAlias
      );
    }

    const { data: finalLink } = await supabase
      .from("project_vercel_links")
      .select("*")
      .eq("project_id", project.id)
      .single();

    return NextResponse.json({
      link: finalLink ?? upserted,
      created,
      syncedDeployment: latest ? normalizeFromVercelApiDeployment(latest) : null,
    });
  } catch (err) {
    const expired = await handleVercelAuthError(supabase, user.id, err);
    if (expired) {
      return NextResponse.json(
        { error: "Vercel authorization expired or revoked. Please reconnect your Vercel account." },
        { status: 401 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to configure Vercel project." },
      { status: 502 }
    );
  }
}

export async function DELETE(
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

  const { error } = await supabase
    .from("project_vercel_links")
    .delete()
    .eq("project_id", projectId)
    .eq("owner_id", user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 403 });
  return NextResponse.json({ ok: true });
}
