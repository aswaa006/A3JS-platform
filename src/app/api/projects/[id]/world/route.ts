import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRepositoryMetadataAndHead } from "@/lib/github/app-client";
import { fetchCommitSourceFiles } from "@/lib/github/source-client";
import { isUserWorldAdmin } from "@/lib/world/admin";
import { validateScenePackage } from "@/lib/world/scene-package";
import { isMissingWorldTableError } from "@/lib/world/registry";
import { bundleHouseSourceModule } from "@/lib/world/source-bundler";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await context.params;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Supabase not configured." }, { status: 503 });

  const [{ data: requests, error: reqErr }, { data: house, error: houseErr }] = await Promise.all([
    supabase
      .from("world_placement_requests")
      .select(
        "id, plot_id, status, scene_package_version, rejection_reason, repo_full_name, commit_sha, entry_path, build_status, build_error, world_plots(plot_code, label, zone, status)"
      )
      .eq("project_id", projectId)
      .order("created_at", { ascending: false }),
    supabase
      .from("world_houses")
      .select(
        "id, plot_id, scene_package_version, status, published_at, repo_full_name, commit_sha, entry_path, prepared_module_hash, prepared_module_bytes, build_status, build_error, previous_version, previous_commit_sha"
      )
      .eq("project_id", projectId)
      .maybeSingle(),
  ]);

  if (isMissingWorldTableError(reqErr) || isMissingWorldTableError(houseErr)) {
    return NextResponse.json({ requests: [], house: null, migrationReady: false });
  }
  if (reqErr) return NextResponse.json({ error: reqErr.message }, { status: 403 });
  if (houseErr) return NextResponse.json({ error: houseErr.message }, { status: 403 });

  return NextResponse.json({ requests: requests ?? [], house, migrationReady: true });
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
    requestId?: string;
    scenePackage?: unknown;
    standaloneUrl?: string;
    entryPath?: string;
    version?: string;
  } | null;

  const isAdmin = await isUserWorldAdmin(supabase, user.id);
  const [{ data: project, error: projErr }, { data: repoMapping }] = await Promise.all([
    supabase
      .from("projects")
      .select("id, owner_id, name, visibility, status")
      .eq("id", projectId)
      .single(),
    supabase
      .from("project_repositories")
      .select("id, installation_id, full_name, selected_branch, latest_commit_sha, connection_status")
      .eq("project_id", projectId)
      .maybeSingle(),
  ]);

  if (projErr || !project || (project.owner_id !== user.id && !isAdmin)) {
    return NextResponse.json(
      { error: "Forbidden: only the project owner or an administrator can publish to the Open World." },
      { status: 403 }
    );
  }

  if (!repoMapping || repoMapping.connection_status !== "connected" || !repoMapping.installation_id) {
    return NextResponse.json(
      { error: "Connect an active GitHub repository to this project before pushing to the Open World." },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Server admin client not configured." }, { status: 503 });
  }

  let reqQuery = admin
    .from("world_placement_requests")
    .select("*")
    .eq("project_id", projectId)
    .in("status", ["approved", "published"])
    .order("created_at", { ascending: false })
    .limit(1);

  if (body?.requestId) {
    reqQuery = admin
      .from("world_placement_requests")
      .select("*")
      .eq("id", body.requestId)
      .eq("project_id", projectId)
      .limit(1);
  }

  const { data: reqRows, error: reqErr } = await reqQuery;
  if (reqErr && isMissingWorldTableError(reqErr)) {
    return NextResponse.json({ error: "Open World migration 009/010 not applied." }, { status: 503 });
  }

  const approvedReq = reqRows?.[0];
  if (!approvedReq || !["approved", "published"].includes(approvedReq.status)) {
    return NextResponse.json(
      { error: "No approved placement request found for this project." },
      { status: 409 }
    );
  }

  const { data: plot } = await admin
    .from("world_plots")
    .select("*")
    .eq("id", approvedReq.plot_id)
    .single();

  if (!plot) {
    return NextResponse.json({ error: "Assigned plot not found." }, { status: 404 });
  }

  if (
    plot.assigned_project_id &&
    plot.assigned_project_id !== project.id &&
    plot.status === "occupied"
  ) {
    return NextResponse.json(
      { error: `Plot ${plot.plot_code} is occupied by another project.` },
      { status: 409 }
    );
  }

  const candidatePkg = body?.scenePackage ?? approvedReq.scene_package;
  const pkgCheck = validateScenePackage(candidatePkg, {
    width: Number(plot.width),
    depth: Number(plot.depth),
    maxHeight: Number(plot.max_height),
  });

  if (!pkgCheck.ok) {
    return NextResponse.json({ error: pkgCheck.error }, { status: 400 });
  }

  // Resolve exact commit SHA from GitHub
  let commitSha = repoMapping.latest_commit_sha;
  try {
    const head = await getRepositoryMetadataAndHead(
      repoMapping.installation_id,
      repoMapping.full_name,
      repoMapping.selected_branch
    );
    if (head.commitSha) {
      commitSha = head.commitSha;
    }
  } catch {
    // Fall back to latest synced commit SHA if temporary GitHub API hiccup
  }

  if (!commitSha) {
    return NextResponse.json(
      { error: "Could not resolve an exact commit SHA for the connected GitHub branch." },
      { status: 400 }
    );
  }

  const { data: existingHouse } = await admin
    .from("world_houses")
    .select("*")
    .eq("project_id", project.id)
    .maybeSingle();

  const targetVersion = body?.version?.trim() || commitSha.slice(0, 7);
  const entryPath = body?.entryPath?.trim() || approvedReq.entry_path || "a3js-world/entry.ts";

  // Idempotent when same commit SHA is already published
  if (
    existingHouse &&
    existingHouse.status === "published" &&
    existingHouse.plot_id === plot.id &&
    existingHouse.commit_sha === commitSha &&
    existingHouse.prepared_module_hash
  ) {
    const { prepared_module_code: _pmc, previous_module_code: _prev, ...safeHouse } = existingHouse;
    return NextResponse.json({ house: safeHouse, idempotent: true });
  }

  // Retrieve actual GitHub source code and bundle with esbuild
  await admin
    .from("world_placement_requests")
    .update({
      repo_full_name: repoMapping.full_name,
      commit_sha: commitSha,
      entry_path: entryPath,
      build_status: "source_retrieving",
      build_error: null,
    })
    .eq("id", approvedReq.id);

  let bundled: Awaited<ReturnType<typeof bundleHouseSourceModule>>;
  try {
    const sourceResult = await fetchCommitSourceFiles({
      installationId: repoMapping.installation_id,
      repoFullName: repoMapping.full_name,
      commitSha,
    });

    await admin
      .from("world_placement_requests")
      .update({ build_status: "building_module" })
      .eq("id", approvedReq.id);

    bundled = await bundleHouseSourceModule(sourceResult.files, entryPath);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to prepare house module from GitHub source.";
    const isValidation = msg.includes("Missing required house entry point") || msg.includes("must export");
    await admin
      .from("world_placement_requests")
      .update({
        build_status: isValidation ? "validation_failed" : "build_failed",
        build_error: msg.slice(0, 1000),
      })
      .eq("id", approvedReq.id);

    return NextResponse.json({ error: msg }, { status: 422 });
  }

  // Best-effort upload to Supabase Storage bucket `world-modules`
  const storagePath = `${project.owner_id}/${project.id}/${commitSha}.mjs`;
  await admin.storage
    .from("world-modules")
    .upload(storagePath, Buffer.from(bundled.code, "utf8"), {
      contentType: "application/javascript; charset=utf-8",
      upsert: true,
    })
    .catch(() => {});

  const { data: ownerProfile } = await admin
    .from("profiles")
    .select("username")
    .eq("id", project.owner_id)
    .maybeSingle();

  const standaloneUrl = body?.standaloneUrl?.trim() || approvedReq.deployment_url || "";

  const upsertPayload = {
    world_id: plot.world_id,
    plot_id: plot.id,
    project_id: project.id,
    owner_id: project.owner_id,
    request_id: approvedReq.id,
    title: project.name,
    developer_username: ownerProfile?.username ?? "developer",
    standalone_url: standaloneUrl,
    scene_package_version: targetVersion,
    scene_package: { ...pkgCheck.pkg, packageVersion: targetVersion },
    repo_full_name: repoMapping.full_name,
    commit_sha: commitSha,
    entry_path: bundled.entryPath,
    prepared_module_path: storagePath,
    prepared_module_code: bundled.code,
    prepared_module_hash: bundled.sha256,
    prepared_module_bytes: bundled.bytes,
    build_status: "published" as const,
    build_error: null,
    previous_scene_package: existingHouse?.scene_package ?? null,
    previous_version: existingHouse?.scene_package_version ?? null,
    previous_module_code: existingHouse?.prepared_module_code ?? null,
    previous_commit_sha: existingHouse?.commit_sha ?? null,
    status: "published" as const,
    published_at: new Date().toISOString(),
  };

  const { data: publishedHouse, error: pubErr } = await admin
    .from("world_houses")
    .upsert(upsertPayload, { onConflict: "project_id" })
    .select("*")
    .single();

  if (pubErr || !publishedHouse) {
    return NextResponse.json(
      { error: pubErr?.message || "Failed to publish house to Open World." },
      { status: 500 }
    );
  }

  await admin
    .from("world_plots")
    .update({
      status: "occupied",
      assigned_project_id: project.id,
      assigned_owner_id: project.owner_id,
    })
    .eq("id", plot.id);

  await admin
    .from("world_placement_requests")
    .update({
      status: "published",
      build_status: "published",
      build_error: null,
      scene_package_version: targetVersion,
      scene_package: { ...pkgCheck.pkg, packageVersion: targetVersion },
      commit_sha: commitSha,
      entry_path: bundled.entryPath,
    })
    .eq("id", approvedReq.id);

  await admin.from("world_publish_history").insert({
    world_id: plot.world_id,
    plot_id: plot.id,
    project_id: project.id,
    actor_id: user.id,
    action: existingHouse ? "updated" : "published",
    version: targetVersion,
    details: { plot_code: plot.plot_code, commit_sha: commitSha, bytes: bundled.bytes },
  });

  const { prepared_module_code: _pmc, previous_module_code: _prev, ...safeHouse } = publishedHouse;
  return NextResponse.json({ house: safeHouse, idempotent: false });
}

export async function PATCH(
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

  const isAdmin = await isUserWorldAdmin(supabase, user.id);
  const admin = createAdminClient();
  if (!admin) return NextResponse.json({ error: "Server admin client not configured." }, { status: 503 });

  const { data: house } = await admin
    .from("world_houses")
    .select("*")
    .eq("project_id", projectId)
    .maybeSingle();

  if (!house || (house.owner_id !== user.id && !isAdmin)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (!house.previous_module_code || !house.previous_commit_sha) {
    return NextResponse.json(
      { error: "No previous working house version is available for rollback." },
      { status: 409 }
    );
  }

  const { data: rolledBack, error: rbErr } = await admin
    .from("world_houses")
    .update({
      prepared_module_code: house.previous_module_code,
      commit_sha: house.previous_commit_sha,
      scene_package_version: house.previous_version ?? house.previous_commit_sha.slice(0, 7),
      scene_package: house.previous_scene_package ?? house.scene_package,
      previous_module_code: house.prepared_module_code,
      previous_commit_sha: house.commit_sha,
      previous_version: house.scene_package_version,
      previous_scene_package: house.scene_package,
      build_status: "published",
      published_at: new Date().toISOString(),
    })
    .eq("id", house.id)
    .select("*")
    .single();

  if (rbErr || !rolledBack) {
    return NextResponse.json({ error: rbErr?.message || "Rollback failed." }, { status: 500 });
  }

  await admin.from("world_publish_history").insert({
    world_id: house.world_id,
    plot_id: house.plot_id,
    project_id: house.project_id,
    actor_id: user.id,
    action: "rolled_back",
    version: rolledBack.scene_package_version,
    details: { commit_sha: rolledBack.commit_sha },
  });

  const { prepared_module_code: _pmc, previous_module_code: _prev, ...safeHouse } = rolledBack;
  return NextResponse.json({ house: safeHouse });
}
