import { NextResponse } from "next/server";
import { updateBuildFromWorker } from "@/lib/builds/job-manager";
import { getWorkerConfig, verifyWorkerSignature } from "@/lib/builds/worker-client";
import type { BuildStatus } from "@/lib/builds/types";

export async function POST(request: Request) {
  const { secret, isConfigured } = getWorkerConfig();
  if (!isConfigured) {
    return NextResponse.json({ error: "Worker callback secret not configured." }, { status: 503 });
  }

  const rawBody = await request.text();
  const timestamp = request.headers.get("x-a3js-timestamp");
  const signature = request.headers.get("x-a3js-signature");

  if (!verifyWorkerSignature(rawBody, timestamp, signature, secret)) {
    return NextResponse.json({ error: "Invalid worker signature." }, { status: 401 });
  }

  const body = JSON.parse(rawBody) as {
    buildId: string;
    status: BuildStatus;
    sandboxMode?: string;
    framework?: string;
    appendLog?: string;
    errorMessage?: string | null;
    artifactPath?: string | null;
    artifactSizeBytes?: number | null;
  };

  if (!body.buildId || !body.status) {
    return NextResponse.json({ error: "buildId and status are required." }, { status: 400 });
  }

  try {
    await updateBuildFromWorker(body);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Callback update failed." },
      { status: 404 }
    );
  }
}
