import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getUserVercelAccessToken,
  handleVercelAuthError,
} from "@/lib/vercel/connection-store";
import { fetchVercelTeams, listVercelProjects } from "@/lib/vercel/oauth-client";

export async function GET(request: NextRequest) {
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

  const auth = await getUserVercelAccessToken(supabase, user.id);
  if (!auth) {
    return NextResponse.json(
      { error: "Vercel account is not connected or authorization expired." },
      { status: 400 }
    );
  }

  const search = request.nextUrl.searchParams.get("search") ?? undefined;
  const requestedTeamId = request.nextUrl.searchParams.get("teamId") ?? auth.connection.vercel_team_id;

  try {
    const [projects, teams] = await Promise.all([
      listVercelProjects(auth.token, requestedTeamId, search),
      fetchVercelTeams(auth.token).catch(() => []),
    ]);
    return NextResponse.json({ projects, teams, activeTeamId: requestedTeamId });
  } catch (err) {
    const expired = await handleVercelAuthError(supabase, user.id, err);
    if (expired) {
      return NextResponse.json(
        { error: "Vercel authorization expired or revoked. Please reconnect your Vercel account." },
        { status: 401 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list Vercel projects." },
      { status: 502 }
    );
  }
}
