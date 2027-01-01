import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getUserVercelAccessToken,
  handleVercelAuthError,
} from "@/lib/vercel/connection-store";
import { listVercelDeployments } from "@/lib/vercel/oauth-client";
import {
  normalizeFromVercelApiDeployment,
  persistVercelDeploymentSync,
  type ProjectVercelLinkRecord,
} from "@/lib/vercel/sync-service";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await context.params;
  const supabase = await createClient();
  if (!supabase) return NextResponse.json({ error: "Supabase not configured." }, { status: 503 });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data: link, error: linkErr } = await supabase
    .from("project_vercel_links")
    .select("*")
    .eq("project_id", projectId)
    .eq("owner_id", user.id)
    .single();

  if (linkErr || !link) {
    return NextResponse.json(
      { error: "No Vercel project linked to this A3JS project." },
      { status: 404 }
    );
  }

  const auth = await getUserVercelAccessToken(supabase, user.id);
  if (!auth) {
    return NextResponse.json(
      { error: "Vercel account is not connected or authorization expired." },
      { status: 400 }
    );
  }

  try {
    const deployments = await listVercelDeployments(
      auth.token,
      link.vercel_project_id,
      link.vercel_team_id,
      10
    );

    const prodReady = deployments.find(
      (d) => d.target === "production" && (d.readyState === "READY" || d.state === "READY")
    );
    const latest = deployments[0];

    if (prodReady && prodReady.uid !== latest?.uid) {
      await persistVercelDeploymentSync(
        supabase,
        link as ProjectVercelLinkRecord,
        normalizeFromVercelApiDeployment(prodReady),
        `https://${link.vercel_project_name}.vercel.app`
      );
    }

    if (latest) {
      await persistVercelDeploymentSync(
        supabase,
        link as ProjectVercelLinkRecord,
        normalizeFromVercelApiDeployment(latest),
        `https://${link.vercel_project_name}.vercel.app`
      );
    }

    const { data: updatedLink } = await supabase
      .from("project_vercel_links")
      .select("*")
      .eq("id", link.id)
      .single();

    return NextResponse.json({
      link: updatedLink ?? link,
      deploymentsCount: deployments.length,
    });
  } catch (err) {
    const expired = await handleVercelAuthError(supabase, user.id, err);
    if (expired) {
      return NextResponse.json(
        { error: "Vercel authorization expired or revoked. Please reconnect." },
        { status: 401 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to synchronize Vercel deployments." },
      { status: 502 }
    );
  }
}
