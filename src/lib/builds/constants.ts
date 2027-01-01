export const BUILD_STATUSES = [
  "queued",
  "preparing",
  "installing",
  "building",
  "validating",
  "uploading",
  "deploying",
  "successful",
  "failed",
  "cancelled",
] as const;

export const ACTIVE_BUILD_STATUSES = new Set<string>([
  "queued",
  "preparing",
  "installing",
  "building",
  "validating",
  "uploading",
  "deploying",
]);

export const CANCELLABLE_BUILD_STATUSES = new Set<string>([
  "queued",
  "preparing",
  "installing",
  "building",
]);

export const ALLOWED_FRAMEWORKS = new Set([
  "vite",
  "react-three-fiber",
  "vanilla-threejs",
  "a3js-house",
]);

export const ALLOWED_INSTALL_COMMANDS = new Set([
  "npm ci",
  "npm install --no-audit --no-fund",
  "npm ci --no-audit --no-fund",
]);

export const ALLOWED_BUILD_COMMANDS = new Set([
  "npm run build",
  "npx vite build",
]);

export const ALLOWED_OUTPUT_DIRS = new Set(["dist", "build"]);

export const DEFAULT_BUILD_TIMEOUT_MS = 180_000;
export const MAX_ARTIFACT_BYTES = 50 * 1024 * 1024;
export const MAX_LOG_CHARS = 32_000;
