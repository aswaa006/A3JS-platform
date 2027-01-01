import test from "node:test";
import assert from "node:assert/strict";
import { disableVercelDeploymentProtection } from "../src/lib/builds/vercel-deployer.ts";
import { evaluatePushCommitOrder } from "../src/lib/github/push-order.ts";

test("Finding 4: disableVercelDeploymentProtection patches ssoProtection=null and handles failures safely", async () => {
  const origFetch = globalThis.fetch;
  let capturedUrl = "";
  let capturedBody = "";
  globalThis.fetch = async (url, init) => {
    capturedUrl = String(url);
    capturedBody = String(init?.body ?? "");
    return new Response("{}", { status: 200 });
  };
  try {
    const ok = await disableVercelDeploymentProtection("a3js-site-erhouse", "tok", "team_123");
    assert.equal(ok, true);
    assert.ok(capturedUrl.includes("/v9/projects/a3js-site-erhouse?teamId=team_123"));
    assert.equal(capturedBody, JSON.stringify({ ssoProtection: null }));

    globalThis.fetch = async () => new Response("error", { status: 500 });
    const failSafe = await disableVercelDeploymentProtection("a3js-site-erhouse", "tok");
    assert.equal(failSafe, false);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Finding 5: evaluatePushCommitOrder rejects delayed/older push events and accepts ahead commits", async () => {
  const initRes = await evaluatePushCommitOrder({
    currentLatestSha: null,
    beforeSha: null,
    afterSha: "sha-1",
  });
  assert.equal(initRes.accept, true);

  const ffRes = await evaluatePushCommitOrder({
    currentLatestSha: "sha-1",
    beforeSha: "sha-1",
    afterSha: "sha-2",
  });
  assert.equal(ffRes.accept, true);

  const behindRes = await evaluatePushCommitOrder({
    currentLatestSha: "sha-3",
    beforeSha: "sha-1",
    afterSha: "sha-2",
    compareCommits: async () => "behind",
  });
  assert.equal(behindRes.accept, false);

  const aheadRes = await evaluatePushCommitOrder({
    currentLatestSha: "sha-2",
    beforeSha: "sha-1",
    afterSha: "sha-4",
    compareCommits: async () => "ahead",
  });
  assert.equal(aheadRes.accept, true);

  const errRes = await evaluatePushCommitOrder({
    currentLatestSha: "sha-2",
    beforeSha: "sha-1",
    afterSha: "sha-4",
    compareCommits: async () => {
      throw new Error("network");
    },
  });
  assert.equal(errRes.accept, false);
});
