import { createHmac, timingSafeEqual } from "node:crypto";
import type { WorkerJobPayload } from "./types.ts";

export function getWorkerConfig() {
  const url = process.env.BUILD_WORKER_URL ?? "";
  const secret = process.env.BUILD_WORKER_SECRET ?? "";
  return {
    url,
    secret,
    isConfigured: Boolean(url && secret),
  };
}

export function signWorkerPayload(rawBody: string, timestamp: string, secret: string): string {
  return (
    "sha256=" +
    createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex")
  );
}

export function verifyWorkerSignature(
  rawBody: string,
  timestampHeader: string | null,
  signatureHeader: string | null,
  secret: string,
  maxSkewMs = 5 * 60 * 1000
): boolean {
  if (!timestampHeader || !signatureHeader || !secret || !signatureHeader.startsWith("sha256=")) {
    return false;
  }
  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > maxSkewMs) {
    return false;
  }
  const expected = signWorkerPayload(rawBody, timestampHeader, secret);
  const a = Buffer.from(signatureHeader, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function dispatchWorkerJob(
  payload: WorkerJobPayload
): Promise<{ accepted: boolean; error?: string }> {
  const { url, secret, isConfigured } = getWorkerConfig();
  if (!isConfigured) {
    return {
      accepted: false,
      error: "Build worker is not configured (BUILD_WORKER_URL / BUILD_WORKER_SECRET missing).",
    };
  }

  const rawBody = JSON.stringify(payload);
  const timestamp = String(Date.now());
  const signature = signWorkerPayload(rawBody, timestamp, secret);

  const res = await fetch(`${url.replace(/\/$/, "")}/jobs`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-A3JS-Timestamp": timestamp,
      "X-A3JS-Signature": signature,
    },
    body: rawBody,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    return { accepted: false, error: `Worker rejected job (${res.status}): ${text.slice(0, 200)}` };
  }
  return { accepted: true };
}
