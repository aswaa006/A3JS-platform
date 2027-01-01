import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isUserWorldAdmin } from "@/lib/world/admin";

export async function POST(
  request: Request,
  context: { params: Promise<{ requestId: string }> }
) {
  const { requestId } = await context.params;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Supabase not configured." }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const isAdmin = await isUserWorldAdmin(supabase, user.id);
  if (!isAdmin) {
    return NextResponse.json(
      { error: "Forbidden: administrator privileges required for placement moderation." },
      { status: 403 }
    );
  }

  const body = (await request.json().catch(() => null)) as {
    action?: "approve" | "reject" | "revoke" | "remove";
    rejectionReason?: string;
  } | null;

  const action = body?.action;
  if (!action || !["approve", "reject", "revoke", "remove"].includes(action)) {
    return NextResponse.json({ error: "Invalid moderation action." }, { status: 400 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Server admin client not configured." }, { status: 503 });
  }

  const { data: reqRow, error: reqErr } = await admin
    .from("world_placement_requests")
    .select("*")
    .eq("id", requestId)
    .single();

  if (reqErr || !reqRow) {
    return NextResponse.json({ error: "Placement request not found." }, { status: 404 });
  }

  const nowIso = new Date().toISOString();

  if (action === "approve") {
    if (reqRow.status !== "pending") {
      return NextResponse.json(
        { error: `Cannot approve request in '${reqRow.status}' state.` },
        { status: 409 }
      );
    }

    const { data: updated, error: updErr } = await admin
      .from("world_placement_requests")
      .update({
        status: "approved",
        reviewed_by: user.id,
        reviewed_at: nowIso,
        rejection_reason: null,
      })
      .eq("id", reqRow.id)
      .select("*")
      .single();

    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

    await admin
      .from("world_plots")
      .update({ status: "approved" })
      .eq("id", reqRow.plot_id);

    await admin.from("world_publish_history").insert({
      world_id: reqRow.world_id,
      plot_id: reqRow.plot_id,
      project_id: reqRow.project_id,
      actor_id: user.id,
      action: "approved",
      version: reqRow.scene_package_version,
    });

    return NextResponse.json({ request: updated });
  }

  if (action === "reject") {
    if (reqRow.status !== "pending") {
      return NextResponse.json(
        { error: `Cannot reject request in '${reqRow.status}' state.` },
        { status: 409 }
      );
    }

    const { data: updated, error: updErr } = await admin
      .from("world_placement_requests")
      .update({
        status: "rejected",
        rejection_reason: body?.rejectionReason?.trim() || null,
        reviewed_by: user.id,
        reviewed_at: nowIso,
      })
      .eq("id", reqRow.id)
      .select("*")
      .single();

    if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

    await admin
      .from("world_plots")
      .update({
        status: "available",
        assigned_project_id: null,
        assigned_owner_id: null,
      })
      .eq("id", reqRow.plot_id);

    await admin.from("world_publish_history").insert({
      world_id: reqRow.world_id,
      plot_id: reqRow.plot_id,
      project_id: reqRow.project_id,
      actor_id: user.id,
      action: "rejected",
      version: reqRow.scene_package_version,
      details: { reason: body?.rejectionReason?.trim() || null },
    });

    return NextResponse.json({ request: updated });
  }

  // revoke or remove
  const { data: updated, error: updErr } = await admin
    .from("world_placement_requests")
    .update({
      status: "revoked",
      rejection_reason: body?.rejectionReason?.trim() || "Placement revoked by administrator.",
      reviewed_by: user.id,
      reviewed_at: nowIso,
    })
    .eq("id", reqRow.id)
    .select("*")
    .single();

  if (updErr) return NextResponse.json({ error: updErr.message }, { status: 500 });

  await admin
    .from("world_houses")
    .update({ status: action === "remove" ? "removed" : "revoked" })
    .eq("request_id", reqRow.id);

  await admin
    .from("world_plots")
    .update({
      status: "available",
      assigned_project_id: null,
      assigned_owner_id: null,
    })
    .eq("id", reqRow.plot_id);

  await admin.from("world_publish_history").insert({
    world_id: reqRow.world_id,
    plot_id: reqRow.plot_id,
    project_id: reqRow.project_id,
    actor_id: user.id,
    action: action === "remove" ? "removed" : "revoked",
    version: reqRow.scene_package_version,
  });

  return NextResponse.json({ request: updated });
}
