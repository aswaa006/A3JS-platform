import {
  downloadArtifactFileBuffer,
  downloadArtifactManifest,
} from "./artifact-client.ts";

export interface VercelDeploymentResult {
  deploymentId: string;
  url: string;
  readyState: string;
  publicAccessConfigured: boolean;
}

export function getVercelDeployConfig() {
  const token = process.env.VERCEL_DEPLOY_TOKEN ?? "";
  const teamId = process.env.VERCEL_TEAM_ID ?? "";
  return {
    token,
    teamId,
    isConfigured: Boolean(token),
  };
}

export async function disableVercelDeploymentProtection(
  projectName: string,
  token: string,
  teamId?: string
): Promise<boolean> {
  const qs = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";
  try {
    const res = await fetch(
      `https://api.vercel.com/v9/projects/${encodeURIComponent(projectName)}${qs}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ssoProtection: null }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function deployArtifactToVercel(
  projectSlug: string,
  artifactPath: string
): Promise<VercelDeploymentResult> {
  const { token, teamId, isConfigured } = getVercelDeployConfig();
  if (!isConfigured) {
    throw new Error("VERCEL_DEPLOY_TOKEN is not configured on the server.");
  }

  const manifest = await downloadArtifactManifest(artifactPath);
  const qs = teamId ? `?teamId=${encodeURIComponent(teamId)}` : "";

  // 1. Upload each static file to Vercel's /v2/files endpoint
  const vercelFiles: Array<{ file: string; sha: string; size: number }> = [];
  for (const entry of manifest.files) {
    const buf = await downloadArtifactFileBuffer(entry.storageKey);
    const uploadRes = await fetch(`https://api.vercel.com/v2/files${qs}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/octet-stream",
        "x-vercel-digest": entry.sha,
        "Content-Length": String(buf.length),
      },
      body: new Uint8Array(buf),
    });
    if (!uploadRes.ok && uploadRes.status !== 409) {
      const errText = await uploadRes.text().catch(() => "");
      throw new Error(`Vercel file upload failed (${uploadRes.status}): ${errText.slice(0, 200)}`);
    }
    vercelFiles.push({ file: entry.path, sha: entry.sha, size: entry.size });
  }

  // 2. Create isolated static deployment via POST /v13/deployments
  const safeName = `a3js-site-${projectSlug}`.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 52);
  const deployRes = await fetch(`https://api.vercel.com/v13/deployments${qs}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: safeName,
      target: "production",
      files: vercelFiles,
      projectSettings: { framework: null },
    }),
  });

  const deployData = (await deployRes.json()) as {
    id?: string;
    url?: string;
    readyState?: string;
    error?: { message?: string };
  };

  if (!deployRes.ok || !deployData.id || !deployData.url) {
    throw new Error(deployData.error?.message || `Vercel deployment failed (${deployRes.status}).`);
  }

  // 3. Poll readiness briefly (static uploads usually reach READY within seconds)
  let readyState = deployData.readyState ?? "QUEUED";
  let finalUrl = deployData.url.startsWith("http") ? deployData.url : `https://${deployData.url}`;

  for (let i = 0; i < 15 && readyState !== "READY" && readyState !== "ERROR" && readyState !== "CANCELED"; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const pollRes = await fetch(`https://api.vercel.com/v13/deployments/${deployData.id}${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (pollRes.ok) {
      const pollData = (await pollRes.json()) as { readyState?: string; url?: string };
      readyState = pollData.readyState ?? readyState;
      if (pollData.url) {
        finalUrl = pollData.url.startsWith("http") ? pollData.url : `https://${pollData.url}`;
      }
    }
  }

  if (readyState !== "READY") {
    throw new Error(`Vercel deployment did not reach READY state (state=${readyState}).`);
  }

  // Ensure published 3D project does not inherit Vercel Authentication Deployment Protection
  const publicAccessConfigured = await disableVercelDeploymentProtection(safeName, token, teamId);

  return {
    deploymentId: deployData.id,
    url: finalUrl,
    readyState,
    publicAccessConfigured,
  };
}
