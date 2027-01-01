import { getVercelOAuthConfig } from "./config.ts";

export class VercelApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "VercelApiError";
    this.status = status;
    this.code = code;
  }
}

export interface VercelTokenResponse {
  token_type: string;
  access_token: string;
  installation_id?: string | null;
  user_id?: string | null;
  team_id?: string | null;
  expires_in?: number | null;
}

export interface VercelUser {
  id: string;
  username: string;
  name?: string | null;
  email?: string;
}

export interface VercelTeam {
  id: string;
  slug: string;
  name: string;
}

export interface VercelProjectSummary {
  id: string;
  name: string;
  framework?: string | null;
  link?: {
    type?: string;
    repo?: string;
    org?: string;
    repoId?: number | string;
    productionBranch?: string;
  } | null;
  latestDeployments?: VercelDeploymentSummary[];
}

export type VercelDeploymentState =
  | "QUEUED"
  | "BUILDING"
  | "READY"
  | "ERROR"
  | "CANCELED";

export interface VercelDeploymentSummary {
  uid: string;
  id?: string;
  name: string;
  url: string;
  state?: VercelDeploymentState;
  readyState?: VercelDeploymentState;
  target?: "production" | "staging" | null;
  createdAt?: number;
  ready?: number;
  meta?: Record<string, string | undefined>;
}

export function buildVercelAuthorizeUrl(state: string, redirectUri: string): string {
  const cfg = getVercelOAuthConfig();
  if (cfg.integrationSlug) {
    const url = new URL(`https://vercel.com/integrations/${encodeURIComponent(cfg.integrationSlug)}/new`);
    url.searchParams.set("state", state);
    return url.toString();
  }
  const url = new URL("https://vercel.com/oauth/authorize");
  url.searchParams.set("client_id", cfg.clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("response_type", "code");
  return url.toString();
}

export async function exchangeVercelCodeForToken(
  code: string,
  redirectUri: string
): Promise<VercelTokenResponse> {
  const cfg = getVercelOAuthConfig();
  const body = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    code,
    redirect_uri: redirectUri,
  });

  const res = await fetch("https://api.vercel.com/v2/oauth/access_token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new VercelApiError(`Vercel OAuth token exchange failed (${res.status}): ${text.slice(0, 200)}`, res.status);
  }
  return (await res.json()) as VercelTokenResponse;
}

async function vercelFetch<T>(
  path: string,
  accessToken: string,
  init: RequestInit = {},
  teamId?: string | null
): Promise<T> {
  const sep = path.includes("?") ? "&" : "?";
  const qs = teamId ? `${sep}teamId=${encodeURIComponent(teamId)}` : "";
  const res = await fetch(`https://api.vercel.com${path}${qs}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {}),
    },
  });

  if (!res.ok) {
    const data = (await res.json().catch(() => null)) as { error?: { message?: string; code?: string } } | null;
    throw new VercelApiError(
      data?.error?.message || `Vercel API error (${res.status})`,
      res.status,
      data?.error?.code
    );
  }
  return (await res.json()) as T;
}

export async function fetchVercelUser(accessToken: string): Promise<VercelUser> {
  const data = await vercelFetch<{ user: VercelUser }>("/v2/user", accessToken);
  return data.user;
}

export async function fetchVercelTeams(accessToken: string): Promise<VercelTeam[]> {
  const data = await vercelFetch<{ teams?: VercelTeam[] }>("/v2/teams", accessToken);
  return data.teams ?? [];
}

export async function listVercelProjects(
  accessToken: string,
  teamId?: string | null,
  search?: string
): Promise<VercelProjectSummary[]> {
  const q = search ? `?search=${encodeURIComponent(search)}&limit=50` : "?limit=50";
  const data = await vercelFetch<{ projects?: VercelProjectSummary[] }>(`/v9/projects${q}`, accessToken, {}, teamId);
  return data.projects ?? [];
}

export async function getVercelProject(
  accessToken: string,
  nameOrId: string,
  teamId?: string | null
): Promise<VercelProjectSummary | null> {
  try {
    return await vercelFetch<VercelProjectSummary>(
      `/v9/projects/${encodeURIComponent(nameOrId)}`,
      accessToken,
      {},
      teamId
    );
  } catch (err) {
    if (err instanceof VercelApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function createVercelProjectWithGitHub(
  accessToken: string,
  params: {
    name: string;
    repoFullName: string;
    framework?: string | null;
    buildCommand?: string | null;
    outputDirectory?: string | null;
    installCommand?: string | null;
  },
  teamId?: string | null
): Promise<VercelProjectSummary> {
  return vercelFetch<VercelProjectSummary>(
    "/v10/projects",
    accessToken,
    {
      method: "POST",
      body: JSON.stringify({
        name: params.name,
        framework: params.framework ?? "vite",
        ...(params.buildCommand ? { buildCommand: params.buildCommand } : {}),
        ...(params.outputDirectory ? { outputDirectory: params.outputDirectory } : {}),
        ...(params.installCommand ? { installCommand: params.installCommand } : {}),
        gitRepository: {
          type: "github",
          repo: params.repoFullName,
        },
      }),
    },
    teamId
  );
}

export async function linkGitHubRepoToVercelProject(
  accessToken: string,
  projectId: string,
  repoFullName: string,
  teamId?: string | null
): Promise<VercelProjectSummary> {
  return vercelFetch<VercelProjectSummary>(
    `/v9/projects/${encodeURIComponent(projectId)}/link`,
    accessToken,
    {
      method: "POST",
      body: JSON.stringify({
        type: "github",
        repo: repoFullName,
      }),
    },
    teamId
  );
}

export async function listVercelDeployments(
  accessToken: string,
  projectId: string,
  teamId?: string | null,
  limit = 10
): Promise<VercelDeploymentSummary[]> {
  const data = await vercelFetch<{ deployments?: VercelDeploymentSummary[] }>(
    `/v6/deployments?projectId=${encodeURIComponent(projectId)}&limit=${limit}`,
    accessToken,
    {},
    teamId
  );
  return data.deployments ?? [];
}
