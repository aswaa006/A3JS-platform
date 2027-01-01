import type { SupabaseClient } from "@supabase/supabase-js";
import { getVercelOAuthConfig } from "./config.ts";
import { decryptToken } from "./crypto.ts";
import { VercelApiError } from "./oauth-client.ts";

export interface VercelConnectionSafe {
  user_id: string;
  vercel_user_id: string | null;
  vercel_username: string | null;
  vercel_team_id: string | null;
  vercel_team_slug: string | null;
  installation_id: string | null;
  token_expires_at: string | null;
  connection_status: "disconnected" | "connected" | "expired" | "revoked";
  last_verified_at: string | null;
}

export async function getUserVercelAccessToken(
  supabase: SupabaseClient,
  userId: string
): Promise<{
  token: string;
  connection: VercelConnectionSafe;
} | null> {
  const { data, error } = await supabase
    .from("vercel_connections")
    .select(
      "user_id, vercel_user_id, vercel_username, vercel_team_id, vercel_team_slug, installation_id, encrypted_access_token, token_expires_at, connection_status, last_verified_at"
    )
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data || data.connection_status !== "connected" || !data.encrypted_access_token) {
    return null;
  }

  if (data.token_expires_at && new Date(data.token_expires_at).getTime() <= Date.now()) {
    await supabase
      .from("vercel_connections")
      .update({ connection_status: "expired" })
      .eq("user_id", userId);
    return null;
  }

  const cfg = getVercelOAuthConfig();
  try {
    const token = decryptToken(data.encrypted_access_token, cfg.encryptionSecret);
    return {
      token,
      connection: {
        user_id: data.user_id,
        vercel_user_id: data.vercel_user_id,
        vercel_username: data.vercel_username,
        vercel_team_id: data.vercel_team_id,
        vercel_team_slug: data.vercel_team_slug,
        installation_id: data.installation_id,
        token_expires_at: data.token_expires_at,
        connection_status: data.connection_status,
        last_verified_at: data.last_verified_at,
      },
    };
  } catch {
    return null;
  }
}

export async function handleVercelAuthError(
  supabase: SupabaseClient,
  userId: string,
  err: unknown
): Promise<boolean> {
  if (err instanceof VercelApiError && (err.status === 401 || err.status === 403)) {
    await supabase
      .from("vercel_connections")
      .update({
        connection_status: err.status === 401 ? "expired" : "revoked",
        encrypted_access_token: null,
      })
      .eq("user_id", userId);
    return true;
  }
  return false;
}
