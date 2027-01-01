import { createSign } from "node:crypto";
import { getGitHubAppConfig } from "@/lib/github/config";

export interface GitHubUser {
  id: number;
  login: string;
  avatar_url: string;
}

export interface GitHubRepoSummary {
  id: number;
  name: string;
  full_name: string;
  owner: { login: string };
  private: boolean;
  default_branch: string;
  description: string | null;
  updated_at: string | null;
}

export function createGitHubAppJwt(): string {
  const { appId, privateKey } = getGitHubAppConfig();
  if (!appId || !privateKey) {
    throw new Error("GitHub App credentials (GITHUB_APP_ID, GITHUB_PRIVATE_KEY) are not configured.");
  }
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ iat: now - 60, exp: now + 540, iss: appId })
  ).toString("base64url");
  const signingInput = `${header}.${payload}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  const signature = signer.sign(privateKey).toString("base64url");
  return `${signingInput}.${signature}`;
}

export async function exchangeCodeForUserToken(code: string, redirectUri: string): Promise<string> {
  const { clientId, clientSecret } = getGitHubAppConfig();
  const res = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
    }),
  });
  const data = (await res.json()) as { access_token?: string; error_description?: string; error?: string };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || "GitHub OAuth token exchange failed.");
  }
  return data.access_token;
}

export async function fetchGitHubUser(userAccessToken: string): Promise<GitHubUser> {
  const res = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${userAccessToken}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "A3JS-Platform",
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to verify GitHub user identity (${res.status}).`);
  }
  return (await res.json()) as GitHubUser;
}

export async function fetchUserInstallations(
  userAccessToken: string
): Promise<Array<{ id: number; account: { login: string } }>> {
  const res = await fetch("https://api.github.com/user/installations", {
    headers: {
      Authorization: `Bearer ${userAccessToken}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "A3JS-Platform",
    },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { installations?: Array<{ id: number; account: { login: string } }> };
  return data.installations ?? [];
}

export async function fetchInstallationToken(installationId: number): Promise<string> {
  const jwt = createGitHubAppJwt();
  const res = await fetch(
    `https://api.github.com/app/installations/${installationId}/access_tokens`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${jwt}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "A3JS-Platform",
      },
    }
  );
  if (!res.ok) {
    throw new Error(`Failed to mint installation token (${res.status}).`);
  }
  const data = (await res.json()) as { token: string };
  return data.token;
}

export async function listInstallationRepositories(
  installationId: number
): Promise<GitHubRepoSummary[]> {
  const token = await fetchInstallationToken(installationId);
  const res = await fetch("https://api.github.com/installation/repositories?per_page=100", {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "A3JS-Platform",
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to list installation repositories (${res.status}).`);
  }
  const data = (await res.json()) as { repositories?: GitHubRepoSummary[] };
  return data.repositories ?? [];
}

export async function getRepositoryMetadataAndHead(
  installationId: number,
  fullName: string,
  branch: string
): Promise<{ repo: GitHubRepoSummary; commitSha: string | null }> {
  const token = await fetchInstallationToken(installationId);
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "User-Agent": "A3JS-Platform",
  };

  const repoRes = await fetch(`https://api.github.com/repos/${fullName}`, { headers });
  if (!repoRes.ok) {
    const err = new Error(`Repository access error (${repoRes.status})`) as Error & { status?: number };
    err.status = repoRes.status;
    throw err;
  }
  const repo = (await repoRes.json()) as GitHubRepoSummary;

  const branchRes = await fetch(
    `https://api.github.com/repos/${fullName}/branches/${encodeURIComponent(branch)}`,
    { headers }
  );
  let commitSha: string | null = null;
  if (branchRes.ok) {
    const branchData = (await branchRes.json()) as { commit?: { sha?: string } };
    commitSha = branchData.commit?.sha ?? null;
  }
  return { repo, commitSha };
}
