import { NextResponse } from "next/server";
import { getGitHubAppConfig } from "@/lib/github/config";
import { verifyWebhookSignature } from "@/lib/github/crypto";
import { fetchInstallationToken } from "@/lib/github/app-client";
import { evaluatePushCommitOrder, type CompareStatus } from "@/lib/github/push-order";
import { createAdminClient } from "@/lib/supabase/admin";
import { createAndDispatchBuild } from "@/lib/builds/orchestrator";
import { getWorkerConfig } from "@/lib/builds/worker-client";

const SUPPORTED_EVENTS = new Set([
  "push",
  "installation",
  "installation_repositories",
  "repository",
  "ping",
]);

export async function POST(request: Request) {
  const gh = getGitHubAppConfig();
  if (!gh.isWebhookConfigured) {
    return NextResponse.json({ error: "Webhook secret not configured." }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");
  const eventType = request.headers.get("x-github-event") ?? "";
  const deliveryId = request.headers.get("x-github-delivery") ?? "";

  if (!verifyWebhookSignature(rawBody, signature, gh.webhookSecret)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  if (!deliveryId) {
    return NextResponse.json({ error: "Missing X-GitHub-Delivery header." }, { status: 400 });
  }

  if (!SUPPORTED_EVENTS.has(eventType)) {
    return NextResponse.json({ ignored: true, reason: "unsupported_event" }, { status: 202 });
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "Server admin client not configured." }, { status: 503 });
  }

  // Idempotency / replay protection
  const { data: existingDelivery } = await admin
    .from("github_webhook_deliveries")
    .select("delivery_id")
    .eq("delivery_id", deliveryId)
    .maybeSingle();

  if (existingDelivery) {
    return NextResponse.json({ duplicate: true, deliveryId }, { status: 200 });
  }

  const payload = JSON.parse(rawBody) as {
    action?: string;
    ref?: string;
    before?: string;
    after?: string;
    installation?: { id?: number };
    repository?: { id?: number; full_name?: string; private?: boolean; default_branch?: string };
    repositories_removed?: Array<{ id?: number; full_name?: string }>;
  };

  const installationId = payload.installation?.id ?? null;
  const repoFullName = payload.repository?.full_name ?? null;
  let status: "processed" | "ignored" | "failed" = "processed";
  let errorMessage: string | null = null;

  try {
    if (eventType === "push" && installationId && payload.repository?.id && payload.after) {
      const pushedBranch = payload.ref?.replace(/^refs\/heads\//, "") ?? "";
      const isBranchDeletion = /^0+$/.test(payload.after);
      const { data: linked } = await admin
        .from("project_repositories")
        .select("id, project_id, owner_id, full_name, selected_branch, latest_commit_sha")
        .eq("installation_id", installationId)
        .eq("github_repo_id", payload.repository.id);

      if (!linked || linked.length === 0) {
        status = "ignored";
      } else {
        const workerReady = getWorkerConfig().isConfigured;
        const ghAppReady = getGitHubAppConfig().isAppConfigured;
        for (const row of linked) {
          if (!pushedBranch || row.selected_branch === pushedBranch) {
            if (isBranchDeletion) {
              await admin
                .from("project_repositories")
                .update({
                  latest_commit_sha: null,
                  last_synced_at: new Date().toISOString(),
                  connection_status: "unavailable",
                })
                .eq("id", row.id);
              continue;
            }

            const orderCheck = await evaluatePushCommitOrder({
              currentLatestSha: row.latest_commit_sha,
              beforeSha: payload.before ?? null,
              afterSha: payload.after,
              compareCommits: ghAppReady
                ? async (baseSha, headSha): Promise<CompareStatus> => {
                    const token = await fetchInstallationToken(installationId);
                    const cmpRes = await fetch(
                      `https://api.github.com/repos/${row.full_name}/compare/${encodeURIComponent(baseSha)}...${encodeURIComponent(headSha)}`,
                      {
                        headers: {
                          Authorization: `Bearer ${token}`,
                          Accept: "application/vnd.github+json",
                          "User-Agent": "A3JS-Platform",
                        },
                      }
                    );
                    if (!cmpRes.ok) return "unknown";
                    const cmpData = (await cmpRes.json()) as { status?: CompareStatus };
                    return cmpData.status ?? "unknown";
                  }
                : undefined,
            });

            if (!orderCheck.accept) {
              status = "ignored";
              continue;
            }

            await admin
              .from("project_repositories")
              .update({
                latest_commit_sha: payload.after,
                last_synced_at: new Date().toISOString(),
                connection_status: "connected",
              })
              .eq("id", row.id);

            if (workerReady) {
              await createAndDispatchBuild({
                projectId: row.project_id,
                ownerId: row.owner_id,
                repositoryId: row.id,
                installationId,
                repoFullName: row.full_name,
                branch: row.selected_branch,
                commitSha: payload.after,
                triggerSource: "webhook",
              }).catch(() => {});
            }
          }
        }
      }
    } else if (eventType === "installation" && payload.action === "deleted" && installationId) {
      await admin
        .from("github_connections")
        .update({ connection_status: "revoked", installation_id: null })
        .eq("installation_id", installationId);
      await admin
        .from("project_repositories")
        .update({ connection_status: "access_revoked" })
        .eq("installation_id", installationId);
    } else if (
      eventType === "installation_repositories" &&
      payload.action === "removed" &&
      installationId &&
      payload.repositories_removed
    ) {
      const removedIds = payload.repositories_removed.map((r) => r.id).filter(Boolean);
      if (removedIds.length > 0) {
        await admin
          .from("project_repositories")
          .update({ connection_status: "access_revoked" })
          .eq("installation_id", installationId)
          .in("github_repo_id", removedIds);
      }
    } else if (eventType === "repository" && installationId && payload.repository?.id) {
      if (payload.action === "deleted") {
        await admin
          .from("project_repositories")
          .update({ connection_status: "unavailable" })
          .eq("installation_id", installationId)
          .eq("github_repo_id", payload.repository.id);
      } else {
        await admin
          .from("project_repositories")
          .update({
            full_name: payload.repository.full_name,
            visibility: payload.repository.private ? "private" : "public",
            default_branch: payload.repository.default_branch,
            last_synced_at: new Date().toISOString(),
          })
          .eq("installation_id", installationId)
          .eq("github_repo_id", payload.repository.id);
      }
    }
  } catch (err) {
    status = "failed";
    errorMessage = err instanceof Error ? err.message : "Webhook processing error";
  }

  await admin.from("github_webhook_deliveries").insert({
    delivery_id: deliveryId,
    event_type: eventType,
    installation_id: installationId,
    repository_full_name: repoFullName,
    status,
    error_message: errorMessage,
  });

  if (status === "failed") {
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
  return NextResponse.json({ ok: true, status, deliveryId });
}
