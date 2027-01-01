import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/env";
import { getGitHubAppConfig } from "@/lib/github/config";
import { signOAuthState } from "@/lib/github/crypto";

export async function GET() {
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured." }, { status: 503 });
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", getSiteUrl()));
  }

  const gh = getGitHubAppConfig();
  if (!gh.isOAuthConfigured) {
    return NextResponse.redirect(new URL("/github?error=github_not_configured", getSiteUrl()));
  }

  const state = signOAuthState(user.id, gh.stateSigningSecret);
  const redirectUri = `${getSiteUrl()}/api/github/callback`;
  const authorizeUrl = new URL("https://github.com/login/oauth/authorize");
  authorizeUrl.searchParams.set("client_id", gh.clientId);
  authorizeUrl.searchParams.set("redirect_uri", redirectUri);
  authorizeUrl.searchParams.set("state", state);

  const response = NextResponse.redirect(authorizeUrl.toString());
  response.cookies.set("a3js_gh_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return response;
}
