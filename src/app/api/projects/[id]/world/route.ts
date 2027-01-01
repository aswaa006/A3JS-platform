import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUserWorldAdmin } from "@/lib/world/admin";
import { validateScenePackage } from "@/lib/world/scene-package";
import { isMissingWorldTableError } from "@/lib/world/registry";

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
      .select("*, world_plots(plot_code, label, zone, status)")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false }),
    supabase
      .from("world_houses")
      .select("*")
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
  } | null;

  const isAdmin = await isUserWorldAdmin(supabase, user.id);
  const { data: project, error: projErr } = await supabase
    .from("projects")
    .select("id, owner_id, name, visibility, status")
    .eq("id", projectId)
    .single();

  if (projErr || !project || (project.owner_id !== user.id && !isAdmin)) {
    return NextResponse.json(
      { error: "Forbidden: only the project owner or an administrator can publish to the Open World." },
      { status: 403 }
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
    return NextResponse.json({ error: "Open World migration 009 not applied." }, { status: 503 });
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

  const { data: existingHouse } = await admin
    .from("world_houses")
    .select("*")
    .eq("project_id", project.id)
    .maybeSingle();

  // Idempotent if same version is already published on the same plot
  if (
    existingHouse &&
    existingHouse.status === "published" &&
    existingHouse.plot_id === plot.id &&
    existingHouse.scene_package_version === pkgCheck.pkg.packageVersion
  ) {
    return NextResponse.json({ house: existingHouse, idempotent: true });
  }

  const { data: ownerProfile } = await admin
    .from("profiles")
    .select("username")
    .eq("id", project.owner_id)
    .maybeSingle();

  const standaloneUrl =
    body?.standaloneUrl?.trim() || approvedReq.deployment_url || "";

  const upsertPayload = {
    world_id: plot.world_id,
    plot_id: plot.id,
    project_id: project.id,
    owner_id: project.owner_id,
    request_id: approvedReq.id,
    title: project.name,
    developer_username: ownerProfile?.username ?? "developer",
    standalone_url: standaloneUrl,
    scene_package_version: pkgCheck.pkg.packageVersion,
    scene_package: pkgCheck.pkg,
    previous_scene_package: existingHouse?.scene_package ?? null,
    previous_version: existingHouse?.scene_package_version ?? null,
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
      scene_package_version: pkgCheck.pkg.packageVersion,
      scene_package: pkgCheck.pkg,
    })
    .eq("id", approvedReq.id);

  await admin.from("world_publish_history").insert({
    world_id: plot.world_id,
    plot_id: plot.id,
    project_id: project.id,
    actor_id: user.id,
    action: existingHouse ? "updated" : "published",
    version: pkgCheck.pkg.packageVersion,
    details: { plot_code: plot.plot_code },
  });

  return NextResponse.json({ house: publishedHouse, idempotent: false });
}
