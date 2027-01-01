import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import {
  validateExternalDeploymentUrl,
  validateOptionalCommitSha,
} from "../src/lib/builds/external-deployment.ts";
import { getWorkerConfig } from "../src/lib/builds/worker-client.ts";

test("validateExternalDeploymentUrl allows https://*.vercel.app and rejects unsafe URLs", () => {
  const ok = validateExternalDeploymentUrl("https://erhouse.vercel.app/");
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.normalizedUrl, "https://erhouse.vercel.app");

  assert.equal(validateExternalDeploymentUrl("http://erhouse.vercel.app").ok, false);
  assert.equal(validateExternalDeploymentUrl("https://evil.example.com").ok, false);
  assert.equal(validateExternalDeploymentUrl("https://user:pass@erhouse.vercel.app").ok, false);
  assert.equal(validateExternalDeploymentUrl("not-a-url").ok, false);
});

test("validateOptionalCommitSha validates 7-40 hex SHA", () => {
  assert.deepEqual(validateOptionalCommitSha(null), { ok: true, value: null });
  assert.deepEqual(validateOptionalCommitSha("5b57fce"), { ok: true, value: "5b57fce" });
  assert.equal(validateOptionalCommitSha("xyz!123").ok, false);
});

test("getWorkerConfig reports disabled when BUILD_WORKER_URL is unset", () => {
  const prevUrl = process.env.BUILD_WORKER_URL;
  delete process.env.BUILD_WORKER_URL;
  try {
    assert.equal(getWorkerConfig().isConfigured, false);
  } finally {
    if (prevUrl !== undefined) process.env.BUILD_WORKER_URL = prevUrl;
  }
});

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const liveConfigured = Boolean(url && anonKey && serviceKey && !url.includes("your-project-ref"));

test("RLS blocks User B from attaching a deployment to User A project", { skip: !liveConfigured }, async () => {
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const suffix = Date.now();
  const emailA = `p1-a-${suffix}@gmail.com`;
  const emailB = `p1-b-${suffix}@gmail.com`;
  const password = "TestPassword!2027";

  const { data: uA } = await admin.auth.admin.createUser({ email: emailA, password, email_confirm: true });
  const { data: uB } = await admin.auth.admin.createUser({ email: emailB, password, email_confirm: true });

  try {
    const clientA = createClient(url, anonKey, { auth: { persistSession: false } });
    const clientB = createClient(url, anonKey, { auth: { persistSession: false } });
    await clientA.auth.signInWithPassword({ email: emailA, password });
    await clientB.auth.signInWithPassword({ email: emailB, password });

    const { data: projA, error: projErr } = await clientA
      .from("projects")
      .insert({ owner_id: uA.user.id, name: "Phase1 House", slug: `p1-${suffix}`, visibility: "private" })
      .select()
      .single();
    assert.ifError(projErr);

    // Owner A can insert deployment
    const { data: depA, error: depAErr } = await clientA
      .from("deployments")
      .insert({ project_id: projA.id, deployment_url: "https://erhouse.vercel.app", deployment_status: "ready" })
      .select()
      .single();
    assert.ifError(depAErr);
    assert.equal(depA.deployment_url, "https://erhouse.vercel.app");

    // Non-owner B is rejected by RLS
    const { error: depBErr } = await clientB
      .from("deployments")
      .insert({ project_id: projA.id, deployment_url: "https://hijack.vercel.app", deployment_status: "ready" });
    assert.ok(depBErr, "User B must not be able to insert deployment on User A project");
  } finally {
    if (uA?.user?.id) await admin.auth.admin.deleteUser(uA.user.id);
    if (uB?.user?.id) await admin.auth.admin.deleteUser(uB.user.id);
  }
});
