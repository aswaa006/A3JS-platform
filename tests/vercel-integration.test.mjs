import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  decryptToken,
  encryptToken,
  verifyVercelWebhookSignature,
} from "../src/lib/vercel/crypto.ts";
import {
  computeDeploymentSyncUpdate,
  mapVercelStateToLegacyStatus,
  normalizeVercelUrl,
} from "../src/lib/vercel/sync-service.ts";
import { buildVercelAuthorizeUrl } from "../src/lib/vercel/oauth-client.ts";

test("encryptToken and decryptToken roundtrip and reject tampering", () => {
  const secret = "test-encryption-secret-32-bytes-long";
  const encrypted = encryptToken("vercel_tok_abc123", secret);
  assert.notEqual(encrypted, "vercel_tok_abc123");
  assert.equal(decryptToken(encrypted, secret), "vercel_tok_abc123");

  const parts = encrypted.split(".");
  parts[2] = parts[2].slice(0, -2) + "AA";
  assert.throws(() => decryptToken(parts.join("."), secret));
});

test("verifyVercelWebhookSignature validates HMAC-SHA1 over raw body and rejects tampering", () => {
  const secret = "vercel-webhook-secret";
  const rawBody = Buffer.from('{"type":"deployment.ready","payload":{"deployment":{"id":"dpl_1"}}}', "utf8");
  const sig = createHmac("sha1", secret).update(rawBody).digest("hex");

  assert.equal(verifyVercelWebhookSignature(rawBody, sig, secret), true);
  assert.equal(verifyVercelWebhookSignature(rawBody, sig, "wrong-secret"), false);
  assert.equal(
    verifyVercelWebhookSignature(Buffer.from('{"type":"deployment.error"}'), sig, secret),
    false
  );
});

test("computeDeploymentSyncUpdate preserves active production URL on failed or preview deployments", () => {
  const baseLink = {
    active_production_url: "https://a3js-erode-house.vercel.app",
    active_deployment_id: "dpl_old_ready",
    active_commit_sha: "1cb6f18",
    active_deployed_at: "2027-01-01T17:42:50.000Z",
    production_branch: "main",
  };

  // Preview READY must not overwrite active production URL
  const previewRes = computeDeploymentSyncUpdate(baseLink, {
    deploymentId: "dpl_prev_1",
    state: "READY",
    url: "https://a3js-erode-house-git-feat.vercel.app",
    target: "staging",
    branch: "feat/test",
    commitSha: "aaaa111",
    createdAt: "2027-01-01T18:00:00.000Z",
    completedAt: "2027-01-01T18:01:00.000Z",
  });
  assert.equal(previewRes.promotedToActive, false);
  assert.equal(previewRes.update.active_production_url, undefined);

  // Production ERROR must not overwrite active production URL
  const errorRes = computeDeploymentSyncUpdate(baseLink, {
    deploymentId: "dpl_prod_err",
    state: "ERROR",
    url: "https://a3js-erode-house-bad.vercel.app",
    target: "production",
    branch: "main",
    commitSha: "bbbb222",
    createdAt: "2027-01-01T18:05:00.000Z",
    completedAt: "2027-01-01T18:06:00.000Z",
  });
  assert.equal(errorRes.promotedToActive, false);
  assert.equal(errorRes.update.last_deployment_state, "ERROR");
  assert.equal(errorRes.update.active_production_url, undefined);

  // Production READY promotes new active deployment
  const readyRes = computeDeploymentSyncUpdate(baseLink, {
    deploymentId: "dpl_prod_new",
    state: "READY",
    url: "https://a3js-erode-house.vercel.app",
    target: "production",
    branch: "main",
    commitSha: "cccc333",
    createdAt: "2027-01-01T18:10:00.000Z",
    completedAt: "2027-01-01T18:11:00.000Z",
  });
  assert.equal(readyRes.promotedToActive, true);
  assert.equal(readyRes.update.active_deployment_id, "dpl_prod_new");
  assert.equal(readyRes.update.active_commit_sha, "cccc333");
});

test("mapVercelStateToLegacyStatus and normalizeVercelUrl handle all states", () => {
  assert.equal(mapVercelStateToLegacyStatus("QUEUED"), "queued");
  assert.equal(mapVercelStateToLegacyStatus("BUILDING"), "building");
  assert.equal(mapVercelStateToLegacyStatus("READY"), "ready");
  assert.equal(mapVercelStateToLegacyStatus("ERROR"), "failed");
  assert.equal(mapVercelStateToLegacyStatus("CANCELED"), "failed");
  assert.equal(normalizeVercelUrl("a3js-erode-house.vercel.app"), "https://a3js-erode-house.vercel.app");
});

test("buildVercelAuthorizeUrl supports integration slug and oauth fallback", () => {
  const prevSlug = process.env.VERCEL_INTEGRATION_SLUG;
  const prevClient = process.env.VERCEL_CLIENT_ID;
  process.env.VERCEL_INTEGRATION_SLUG = "a3js-platform";
  process.env.VERCEL_CLIENT_ID = "oac_test";
  assert.equal(
    buildVercelAuthorizeUrl("state123", "https://a3js-platform.vercel.app/api/vercel/callback"),
    "https://vercel.com/integrations/a3js-platform/new?state=state123"
  );
  delete process.env.VERCEL_INTEGRATION_SLUG;
  const oauthUrl = buildVercelAuthorizeUrl("state123", "https://a3js-platform.vercel.app/api/vercel/callback");
  assert.ok(oauthUrl.startsWith("https://vercel.com/oauth/authorize?"));
  assert.ok(oauthUrl.includes("client_id=oac_test"));
  if (prevSlug !== undefined) process.env.VERCEL_INTEGRATION_SLUG = prevSlug;
  if (prevClient !== undefined) process.env.VERCEL_CLIENT_ID = prevClient;
});
