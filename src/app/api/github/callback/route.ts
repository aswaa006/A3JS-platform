import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/env";
import { getGitHubAppConfig } from "@/lib/github/config";
import { verifyOAuthState } from "@/lib/github/crypto";
import {
  exchangeCodeForUserToken,
  fetchGitHubUser,
  fetchUserInstallations,
} from "@/lib/github/app-client";

export async function GET(request: NextRequest) {
  const siteUrl = getSiteUrl();
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const installationIdParam = searchParams.get("installation_id");
  const cookieState = request.cookies.get("a3js_gh_oauth_state")?.value;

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

  const gh = getGitHubAppConfig();
  if (!gh.isOAuthConfigured || !code || !state || !cookieState || state !== cookieState) {
    return NextResponse.redirect(new URL("/github?error=invalid_oauth_state", siteUrl));
  }

  const parsedState = verifyOAuthState(state, gh.stateSigningSecret);
  if (!parsedState || parsedState.userId !== user.id) {
    return NextResponse.redirect(new URL("/github?error=state_mismatch", siteUrl));
  }

  try {
    const redirectUri = `${siteUrl}/api/github/callback`;
    const accessToken = await exchangeCodeForUserToken(code, redirectUri);
    const ghUser = await fetchGitHubUser(accessToken);
    const installations = await fetchUserInstallations(accessToken);

    const parsedInstId = installationIdParam ? Number(installationIdParam) : null;
    const matchedInst =
      (parsedInstId ? installations.find((i) => i.id === parsedInstId) : undefined) ??
      installations[0] ??
      null;

    const { error: dbError } = await supabase.from("github_connections").upsert(
      {
        user_id: user.id,
        github_account_id: ghUser.id,
        github_username: ghUser.login,
        github_avatar_url: ghUser.avatar_url,
        installation_id: matchedInst?.id ?? null,
        installation_account_login: matchedInst?.account?.login ?? null,
        connection_status: "connected",
        last_verified_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );

    if (dbError) {
      return NextResponse.redirect(new URL("/github?error=db_save_failed", siteUrl));
    }

    const response = NextResponse.redirect(new URL("/github?connected=1", siteUrl));
    response.cookies.delete("a3js_gh_oauth_state");
    return response;
  } catch {
    return NextResponse.redirect(new URL("/github?error=oauth_exchange_failed", siteUrl));
  }
}
