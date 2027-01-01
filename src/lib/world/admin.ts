import type { SupabaseClient } from "@supabase/supabase-js";

export async function isUserWorldAdmin(
  supabase: SupabaseClient,
  userId: string
): Promise<boolean> {
  const envAdmins = (process.env.A3JS_ADMIN_USERNAMES ?? "aswaa006")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const { data: profile } = await supabase
    .from("profiles")
    .select("username, is_admin")
    .eq("id", userId)
    .maybeSingle();

  if (profile?.is_admin === true) return true;
  if (profile?.username && envAdmins.includes(profile.username.toLowerCase())) {
    return true;
  }
  return false;
}
