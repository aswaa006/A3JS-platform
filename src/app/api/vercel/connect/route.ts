import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/env";
import { signOAuthState } from "@/lib/github/crypto";
import { getVercelOAuthConfig } from "@/lib/vercel/config";
import { buildVercelAuthorizeUrl } from "@/lib/vercel/oauth-client";

export async function GET() {
  const siteUrl = getSiteUrl();
  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase not configured." }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", siteUrl));
  }

  const cfg = getVercelOAuthConfig();
  if (!cfg.isOAuthConfigured) {
    return NextResponse.redirect(new URL("/github?vercel_error=vercel_not_configured", siteUrl));
  }

  const state = signOAuthState(user.id, cfg.stateSigningSecret);
  const redirectUri = `${siteUrl}/api/vercel/callback`;
  const authorizeUrl = buildVercelAuthorizeUrl(state, redirectUri);

  const response = NextResponse.redirect(authorizeUrl);
  response.cookies.set("a3js_vercel_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return response;
}
