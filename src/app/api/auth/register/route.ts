import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { isValidUsername, normalizeUsername, toInternalAuthEmail } from "@/lib/auth/identity";
import { checkRateLimit, getClientIp } from "@/lib/auth/rate-limit";

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`register:${ip}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many registration attempts. Please try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const body = (await request.json().catch(() => null)) as
    | { username?: string; displayName?: string; password?: string; confirmPassword?: string }
    | null;

  const username = normalizeUsername(body?.username ?? "");
  const displayName = (body?.displayName ?? "").trim();
  const password = body?.password ?? "";
  const confirmPassword = body?.confirmPassword ?? "";

  if (!isValidUsername(username)) {
    return NextResponse.json(
      {
        error:
          "Username must be 3–39 characters using lowercase letters, numbers, '-' or '_', starting with a letter or number.",
      },
      { status: 400 }
    );
  }
  if (displayName.length < 1 || displayName.length > 80) {
    return NextResponse.json({ error: "Display Name is required (max 80 characters)." }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }
  if (password !== confirmPassword) {
    return NextResponse.json({ error: "Passwords do not match." }, { status: 400 });
  }

  const admin = createAdminClient();
  const supabase = await createClient();
  if (!admin || !supabase) {
    return NextResponse.json(
      { error: "Authentication service is not configured." },
      { status: 503 }
    );
  }

  // Enforce unique username across existing profiles
  const { data: existingProfile } = await admin
    .from("profiles")
    .select("id")
    .eq("username", username)
    .maybeSingle();

  if (existingProfile) {
    return NextResponse.json({ error: "This Developer ID is already taken." }, { status: 409 });
  }

  const internalEmail = toInternalAuthEmail(username);
  let createdUserId: string | null = null;

  try {
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: internalEmail,
      password,
      email_confirm: true,
      user_metadata: {
        username,
        display_name: displayName,
      },
    });

    if (createError || !created.user) {
      const msg = createError?.message?.toLowerCase() ?? "";
      if (msg.includes("already") || msg.includes("registered") || msg.includes("exists")) {
        return NextResponse.json({ error: "This Developer ID is already taken." }, { status: 409 });
      }
      return NextResponse.json(
        { error: createError?.message || "Failed to create developer account." },
        { status: 400 }
      );
    }

    createdUserId = created.user.id;

    // Ensure profile uses the exact chosen username (never UUID-suffixed)
    const { error: profileError } = await admin
      .from("profiles")
      .upsert(
        {
          id: createdUserId,
          username,
          display_name: displayName,
        },
        { onConflict: "id" }
      );

    if (profileError) {
      await admin.auth.admin.deleteUser(createdUserId);
      createdUserId = null;
      if (profileError.code === "23505") {
        return NextResponse.json({ error: "This Developer ID is already taken." }, { status: 409 });
      }
      return NextResponse.json({ error: "Failed to initialize developer profile." }, { status: 500 });
    }

    // Automatically sign the new developer in via standard SSR Supabase session cookies
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: internalEmail,
      password,
    });

    if (signInError) {
      return NextResponse.json(
        { error: "Account created, but automatic sign-in failed. Please sign in manually." },
        { status: 500 }
      );
    }

    return NextResponse.json({ developerId: username, authenticated: true }, { status: 201 });
  } catch {
    if (createdUserId) {
      await admin.auth.admin.deleteUser(createdUserId).catch(() => {});
    }
    return NextResponse.json({ error: "Unexpected registration error." }, { status: 500 });
  }
}
