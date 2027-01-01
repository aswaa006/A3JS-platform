import { createAdminClient } from "../supabase/admin.ts";

export interface ArtifactManifest {
  buildId: string;
  projectId: string;
  commitSha: string;
  files: Array<{ path: string; sha: string; size: number; storageKey: string }>;
}

export function getArtifactsBucket(): string {
  return process.env.SUPABASE_ARTIFACTS_BUCKET || "build-artifacts";
}

export function buildArtifactPrefix(ownerId: string, projectId: string, buildId: string): string {
  return `${ownerId}/${projectId}/${buildId}`;
}

export async function uploadArtifactFile(
  storageKey: string,
  content: Buffer,
  contentType: string
): Promise<void> {
  const admin = createAdminClient();
  if (!admin) throw new Error("Supabase admin client not configured.");
  const bucket = getArtifactsBucket();
  const { error } = await admin.storage.from(bucket).upload(storageKey, content, {
    contentType,
    upsert: true,
  });
  if (error) {
    throw new Error(`Artifact upload failed for ${storageKey}: ${error.message}`);
  }
}

export async function downloadArtifactManifest(artifactPath: string): Promise<ArtifactManifest> {
  const admin = createAdminClient();
  if (!admin) throw new Error("Supabase admin client not configured.");
  const bucket = getArtifactsBucket();
  const { data, error } = await admin.storage
    .from(bucket)
    .download(`${artifactPath}/_a3js_manifest.json`);
  if (error || !data) {
    throw new Error(`Artifact manifest not found: ${error?.message ?? "missing"}`);
  }
  return JSON.parse(await data.text()) as ArtifactManifest;
}

export async function downloadArtifactFileBuffer(storageKey: string): Promise<Buffer> {
  const admin = createAdminClient();
  if (!admin) throw new Error("Supabase admin client not configured.");
  const bucket = getArtifactsBucket();
  const { data, error } = await admin.storage.from(bucket).download(storageKey);
  if (error || !data) {
    throw new Error(`Failed to download artifact file ${storageKey}: ${error?.message ?? "missing"}`);
  }
  return Buffer.from(await data.arrayBuffer());
}
