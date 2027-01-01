import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { signOAuthState, verifyOAuthState, verifyWebhookSignature } from "../src/lib/github/crypto.ts";

test("signOAuthState and verifyOAuthState validate genuine tokens and reject tampering/expiry", () => {
  const secret = "test-state-secret";
  const token = signOAuthState("user-123", secret, 60_000);
  const verified = verifyOAuthState(token, secret);
  assert.ok(verified);
  assert.equal(verified.userId, "user-123");

  assert.equal(verifyOAuthState(token, "wrong-secret"), null);
  assert.equal(verifyOAuthState(`${token}x`, secret), null);

  const expired = signOAuthState("user-123", secret, -1000);
  assert.equal(verifyOAuthState(expired, secret), null);
});

test("verifyWebhookSignature validates HMAC SHA-256 and rejects tampered payloads", () => {
  const secret = "whsec_test_12345";
  const body = JSON.stringify({ action: "push", repository: { full_name: "aswaa006/A3JS" } });
  const sig = "sha256=" + createHmac("sha256", secret).update(body).digest("hex");

  assert.equal(verifyWebhookSignature(body, sig, secret), true);
  assert.equal(verifyWebhookSignature(body + " ", sig, secret), false);
  assert.equal(verifyWebhookSignature(body, "sha256=deadbeef", secret), false);
  assert.equal(verifyWebhookSignature(body, null, secret), false);
});
