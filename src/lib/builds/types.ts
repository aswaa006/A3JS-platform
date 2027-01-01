export type BuildStatus =
  | "queued"
  | "preparing"
  | "installing"
  | "building"
  | "validating"
  | "uploading"
  | "deploying"
  | "successful"
  | "failed"
  | "cancelled";

export type TriggerSource = "manual" | "webhook" | "retry";

export interface A3jsBuildConfig {
  schemaVersion: 1;
  name?: string;
  type: "threejs";
  framework: "vite" | "react-three-fiber" | "vanilla-threejs" | "a3js-house";
  packageManager: "npm";
  installCommand: string;
  buildCommand: string;
  outputDirectory: "dist" | "build";
  entryPoint: string;
}

export interface ProjectBuildRecord {
  id: string;
  project_id: string;
  owner_id: string;
  repository_id: string | null;
  commit_sha: string;
  branch: string;
  trigger_source: TriggerSource;
  framework: string;
  status: BuildStatus;
  sandbox_mode: string;
  artifact_path: string | null;
  artifact_size_bytes: number | null;
  sanitized_logs: string;
  error_message: string | null;
  build_started_at: string | null;
  build_completed_at: string | null;
  duration_ms: number | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectDeploymentRecord {
  id: string;
  project_id: string;
  owner_id: string;
  build_id: string;
  commit_sha: string;
  vercel_deployment_id: string | null;
  deployment_url: string | null;
  status: "deploying" | "ready" | "failed";
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorkerJobPayload {
  buildId: string;
  projectId: string;
  ownerId: string;
  installationId: number;
  repoFullName: string;
  branch: string;
  commitSha: string;
  callbackUrl: string;
  issuedAt: number;
}
