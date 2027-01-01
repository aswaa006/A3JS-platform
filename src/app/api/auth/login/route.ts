import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isValidUsername, normalizeUsername, toInternalAuthEmail } from "@/lib/auth/identity";
import { checkRateLimit, getClientIp } from "@/lib/auth/rate-limit";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`login:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many sign-in attempts. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const body = (await request.json().catch(() => null)) as
    | { username?: string; password?: string }
    | null;

  const username = normalizeUsername(body?.username ?? "");
  const password = body?.password ?? "";

  if (!isValidUsername(username) || !password) {
    return NextResponse.json({ error: "Invalid Developer ID or password." }, { status: 401 });
  }

  const admin = createAdminClient();
  const supabase = await createClient();
  if (!admin || !supabase) {
    return NextResponse.json(
      { error: "Authentication service is not configured." },
      { status: 503 }
    );
  }

  // Look up existing profile (supports both username-only accounts and legacy accounts)
  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("id")
    .eq("username", username)
    .maybeSingle();

  if (profileError || !profile?.id) {
    return NextResponse.json({ error: "Invalid Developer ID or password." }, { status: 401 });
  }

  const { data: userLookup, error: userError } = await admin.auth.admin.getUserById(profile.id);
  const internalOrLegacyEmail = userLookup?.user?.email || toInternalAuthEmail(username);
  if (userError || !internalOrLegacyEmail) {
    return NextResponse.json({ error: "Invalid Developer ID or password." }, { status: 401 });
  }

  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: internalOrLegacyEmail,
    password,
  });

  if (signInError) {
    const msg = signInError.message.toLowerCase().includes("email not confirmed")
      ? "Please verify your account before signing in."
      : "Invalid Developer ID or password.";
    return NextResponse.json({ error: msg }, { status: 401 });
  }

  return NextResponse.json({ authenticated: true, developerId: username });
}
