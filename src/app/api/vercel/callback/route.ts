import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/env";
import { verifyOAuthState } from "@/lib/github/crypto";
import { getVercelOAuthConfig } from "@/lib/vercel/config";
import { encryptToken } from "@/lib/vercel/crypto";
import {
  exchangeVercelCodeForToken,
  fetchVercelTeams,
  fetchVercelUser,
} from "@/lib/vercel/oauth-client";

export async function GET(request: NextRequest) {
  const siteUrl = getSiteUrl();
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const teamIdParam = searchParams.get("teamId");
  const configurationId = searchParams.get("configurationId");
  const cookieState = request.cookies.get("a3js_vercel_oauth_state")?.value;

  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.redirect(new URL("/login?setup=missing", siteUrl));
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", siteUrl));
  }

  const cfg = getVercelOAuthConfig();
  if (!cfg.isOAuthConfigured || !code || !state || !cookieState || state !== cookieState) {
    return NextResponse.redirect(new URL("/github?vercel_error=invalid_oauth_state", siteUrl));
  }

  const parsedState = verifyOAuthState(state, cfg.stateSigningSecret);
  if (!parsedState || parsedState.userId !== user.id) {
    return NextResponse.redirect(new URL("/github?vercel_error=state_mismatch", siteUrl));
  }

  try {
    const redirectUri = `${siteUrl}/api/vercel/callback`;
    const tokenRes = await exchangeVercelCodeForToken(code, redirectUri);
    const vercelUser = await fetchVercelUser(tokenRes.access_token);
    const teams = await fetchVercelTeams(tokenRes.access_token).catch(() => []);

    const activeTeamId = tokenRes.team_id ?? teamIdParam ?? null;
    const matchedTeam = activeTeamId ? teams.find((t) => t.id === activeTeamId) : null;
    const encryptedAccessToken = encryptToken(tokenRes.access_token, cfg.encryptionSecret);
    const expiresAt = tokenRes.expires_in
      ? new Date(Date.now() + tokenRes.expires_in * 1000).toISOString()
      : null;

    const { error: dbError } = await supabase.from("vercel_connections").upsert(
      {
        user_id: user.id,
        vercel_user_id: tokenRes.user_id ?? vercelUser.id,
        vercel_username: vercelUser.username,
        vercel_team_id: activeTeamId,
        vercel_team_slug: matchedTeam?.slug ?? null,
        installation_id: tokenRes.installation_id ?? configurationId ?? null,
        encrypted_access_token: encryptedAccessToken,
        token_expires_at: expiresAt,
        connection_status: "connected",
        last_verified_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );

    if (dbError) {
      return NextResponse.redirect(new URL("/github?vercel_error=db_save_failed", siteUrl));
    }

    const response = NextResponse.redirect(new URL("/github?vercel_connected=1", siteUrl));
    response.cookies.delete("a3js_vercel_oauth_state");
    return response;
  } catch {
    return NextResponse.redirect(new URL("/github?vercel_error=oauth_exchange_failed", siteUrl));
  }
}
