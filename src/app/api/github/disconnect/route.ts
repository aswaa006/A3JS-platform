import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST() {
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

  // Mark this user's GitHub connection disconnected without deleting A3JS project metadata or GitHub repos.
  const { error: connErr } = await supabase
    .from("github_connections")
    .update({
      connection_status: "disconnected",
      installation_id: null,
      installation_account_login: null,
    })
    .eq("user_id", user.id);

  if (connErr) {
    return NextResponse.json({ error: connErr.message }, { status: 500 });
  }

  const { error: repoErr } = await supabase
    .from("project_repositories")
    .update({ connection_status: "disconnected" })
    .eq("owner_id", user.id);

  if (repoErr) {
    return NextResponse.json({ error: repoErr.message }, { status: 500 });
  }

  return NextResponse.json({ disconnected: true });
}
