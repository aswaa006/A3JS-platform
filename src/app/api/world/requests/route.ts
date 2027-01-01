import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isUserWorldAdmin } from "@/lib/world/admin";
import { validateScenePackage } from "@/lib/world/scene-package";
import { isMissingWorldTableError } from "@/lib/world/registry";

export async function GET() {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Supabase not configured." }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const isAdmin = await isUserWorldAdmin(supabase, user.id);
  const query = supabase
    .from("world_placement_requests")
    .select("*, world_plots(plot_code, label, zone, status)")
    .order("created_at", { ascending: false })
    .limit(50);

  if (!isAdmin) {
    query.eq("developer_id", user.id);
  }

  const { data, error } = await query;
  if (error) {
    if (isMissingWorldTableError(error)) {
      return NextResponse.json({ requests: [], migrationReady: false });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ requests: data ?? [], migrationReady: true });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Supabase not configured." }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as {
    projectId?: string;
    plotId?: string;
    deploymentUrl?: string;
    scenePackage?: unknown;
  } | null;

  if (!body?.projectId || !body?.plotId) {
    return NextResponse.json({ error: "projectId and plotId are required." }, { status: 400 });
  }

  const [{ data: project, error: projErr }, { data: plot, error: plotErr }] = await Promise.all([
    supabase
      .from("projects")
      .select("id, owner_id, name, visibility, status")
      .eq("id", body.projectId)
      .single(),
    supabase
      .from("world_plots")
      .select("id, world_id, plot_code, width, depth, max_height, status")
      .eq("id", body.plotId)
      .single(),
  ]);

  if (plotErr && isMissingWorldTableError(plotErr)) {
    return NextResponse.json(
      { error: "Open World database migration 009 is not applied yet." },
      { status: 503 }
    );
  }

  if (projErr || !project || project.owner_id !== user.id) {
    return NextResponse.json(
      { error: "Forbidden: only the project owner can request placement." },
      { status: 403 }
    );
  }

  if (!plot) {
    return NextResponse.json({ error: "Selected plot not found." }, { status: 404 });
  }

  if (plot.status !== "available") {
    return NextResponse.json(
      { error: `Plot ${plot.plot_code} is not available (current status: ${plot.status}).` },
      { status: 409 }
    );
  }

  const pkgCheck = validateScenePackage(body.scenePackage, {
    width: Number(plot.width),
    depth: Number(plot.depth),
    maxHeight: Number(plot.max_height),
  });

  if (!pkgCheck.ok) {
    return NextResponse.json({ error: pkgCheck.error }, { status: 400 });
  }

  const { data: created, error: insErr } = await supabase
    .from("world_placement_requests")
    .insert({
      world_id: plot.world_id,
      plot_id: plot.id,
      project_id: project.id,
      developer_id: user.id,
      project_name: project.name,
      deployment_url: (body.deploymentUrl ?? "").trim(),
      scene_package_version: pkgCheck.pkg.packageVersion,
      scene_package: pkgCheck.pkg,
      status: "pending",
    })
    .select("*")
    .single();

  if (insErr) {
    if (insErr.code === "23505") {
      return NextResponse.json(
        { error: "A placement request or active claim already exists for this plot or project." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: insErr.message }, { status: 500 });
  }

  await supabase
    .from("world_plots")
    .update({
      status: "pending_approval",
      assigned_project_id: project.id,
      assigned_owner_id: user.id,
    })
    .eq("id", plot.id)
    .eq("status", "available");

  await supabase.from("world_publish_history").insert({
    world_id: plot.world_id,
    plot_id: plot.id,
    project_id: project.id,
    actor_id: user.id,
    action: "requested",
    version: pkgCheck.pkg.packageVersion,
    details: { plot_code: plot.plot_code },
  });

  return NextResponse.json({ request: created }, { status: 201 });
}
