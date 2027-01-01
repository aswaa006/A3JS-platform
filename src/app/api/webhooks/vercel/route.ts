import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getVercelOAuthConfig } from "@/lib/vercel/config";
import { verifyVercelWebhookSignature } from "@/lib/vercel/crypto";
import type { VercelDeploymentState } from "@/lib/vercel/oauth-client";
import {
  normalizeVercelUrl,
  persistVercelDeploymentSync,
  type ProjectVercelLinkRecord,
} from "@/lib/vercel/sync-service";

const EVENT_STATE_MAP: Record<string, VercelDeploymentState> = {
  "deployment.created": "QUEUED",
  "deployment.building": "BUILDING",
  "deployment.ready": "READY",
  "deployment.succeeded": "READY",
  "deployment.error": "ERROR",
  "deployment.canceled": "CANCELED",
};

export async function POST(request: Request) {
  const cfg = getVercelOAuthConfig();
  if (!cfg.isWebhookConfigured) {
    return NextResponse.json({ error: "Vercel webhook secret not configured." }, { status: 503 });
  }

  const rawBuffer = Buffer.from(await request.arrayBuffer());
  const signature = request.headers.get("x-vercel-signature");
  if (!verifyVercelWebhookSignature(rawBuffer, signature, cfg.webhookSecret)) {
    return NextResponse.json({ error: "Invalid Vercel webhook signature." }, { status: 401 });
  }

  const payload = JSON.parse(rawBuffer.toString("utf8")) as {
    id?: string;
    type?: string;
    createdAt?: number;
    payload?: {
      deployment?: {
        id?: string;
        name?: string;
        url?: string;
        target?: "production" | "staging" | null;
        meta?: Record<string, string | undefined>;
      };
      project?: { id?: string };
      target?: "production" | "staging" | null;
      url?: string;
    };
  };

  const eventType = payload.type ?? "";
  const mappedState = EVENT_STATE_MAP[eventType];
  if (!mappedState) {
    return NextResponse.json({ ignored: true, reason: "unsupported_event" }, { status: 202 });
  }

  const deploymentId = payload.payload?.deployment?.id ?? "";
  const vercelProjectId = payload.payload?.project?.id ?? "";
  const deliveryKey = payload.id || `${eventType}:${deploymentId}:${mappedState}`;

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Server admin client not configured." }, { status: 503 });
  }

  const { data: existingDelivery } = await admin
    .from("vercel_webhook_deliveries")
    .select("delivery_key")
    .eq("delivery_key", deliveryKey)
    .maybeSingle();

  if (existingDelivery) {
    return NextResponse.json({ duplicate: true, deliveryKey }, { status: 200 });
  }

  let status: "processed" | "ignored" | "failed" = "processed";
  let errorMessage: string | null = null;

  try {
    const { data: links } = await admin
      .from("project_vercel_links")
      .select("*")
      .eq("vercel_project_id", vercelProjectId);

    if (!links || links.length === 0) {
      status = "ignored";
    } else {
      const dep = payload.payload?.deployment;
      const target = payload.payload?.target ?? dep?.target ?? null;
      const rawUrl = payload.payload?.url ?? dep?.url ?? null;
      const branch =
        dep?.meta?.githubCommitRef ??
        dep?.meta?.gitlabCommitRef ??
        null;
      const commitSha =
        dep?.meta?.githubCommitSha ??
        dep?.meta?.gitlabCommitSha ??
        null;
      const createdAt = payload.createdAt ? new Date(payload.createdAt).toISOString() : new Date().toISOString();

      for (const link of links as ProjectVercelLinkRecord[]) {
        await persistVercelDeploymentSync(
          admin,
          link,
          {
            deploymentId,
            state: mappedState,
            url: normalizeVercelUrl(rawUrl),
            target,
            branch,
            commitSha,
            createdAt,
            completedAt: mappedState === "READY" || mappedState === "ERROR" || mappedState === "CANCELED" ? new Date().toISOString() : null,
          },
          `https://${link.vercel_project_name}.vercel.app`
        );
      }
    }
  } catch (err) {
    status = "failed";
    errorMessage = err instanceof Error ? err.message : "Vercel webhook processing failed";
  }

  await admin.from("vercel_webhook_deliveries").insert({
    delivery_key: deliveryKey,
    event_type: eventType,
    vercel_project_id: vercelProjectId || null,
    deployment_id: deploymentId || null,
    status,
    error_message: errorMessage,
  });

  if (status === "failed") {
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
  return NextResponse.json({ ok: true, status, deliveryKey });
}
