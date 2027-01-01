import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cancelBuildJob } from "@/lib/builds/job-manager";

export async function GET(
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

  const { data: build, error } = await supabase
    .from("project_builds")
    .select("*")
    .eq("id", buildId)
    .eq("project_id", projectId)
    .single();

  if (error || !build) {
    return NextResponse.json({ error: "Build not found." }, { status: 404 });
  }
  return NextResponse.json({ build });
}

export async function DELETE(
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

  const { data: project } = await supabase
    .from("projects")
    .select("owner_id")
    .eq("id", projectId)
    .single();

  if (!project || project.owner_id !== user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const cancelled = await cancelBuildJob(buildId, user.id);
  if (!cancelled) {
    return NextResponse.json(
      { error: "Build cannot be cancelled in its current state." },
      { status: 409 }
    );
  }
  return NextResponse.json({ cancelled: true });
}
