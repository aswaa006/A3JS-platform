import {
  ALLOWED_BUILD_COMMANDS,
  ALLOWED_FRAMEWORKS,
  ALLOWED_INSTALL_COMMANDS,
  ALLOWED_OUTPUT_DIRS,
} from "./constants.ts";
import type { A3jsBuildConfig } from "./types.ts";

export class BuildConfigError extends Error {}

export function validateA3jsConfig(raw: unknown): A3jsBuildConfig {
  if (!raw || typeof raw !== "object") {
    throw new BuildConfigError("a3js.config.json must be a JSON object.");
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== 1) {
    throw new BuildConfigError("a3js.config.json schemaVersion must be 1.");
  }

  const framework = String(obj.framework ?? "vite");
  if (!ALLOWED_FRAMEWORKS.has(framework)) {
    throw new BuildConfigError(`Unsupported framework '${framework}'.`);
  }

  const installCommand = String(obj.installCommand ?? "npm ci --no-audit --no-fund");
  if (!ALLOWED_INSTALL_COMMANDS.has(installCommand)) {
    throw new BuildConfigError(`Disallowed installCommand '${installCommand}'.`);
  }

  const buildCommand = String(obj.buildCommand ?? "npm run build");
  if (!ALLOWED_BUILD_COMMANDS.has(buildCommand)) {
    throw new BuildConfigError(`Disallowed buildCommand '${buildCommand}'.`);
  }

  const outputDirectory = String(obj.outputDirectory ?? "dist");
  if (!ALLOWED_OUTPUT_DIRS.has(outputDirectory)) {
    throw new BuildConfigError(`Disallowed outputDirectory '${outputDirectory}'.`);
  }

  const entryPoint = String(obj.entryPoint ?? "index.html");
  if (!/^[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)*$/.test(entryPoint) || entryPoint.includes("..")) {
    throw new BuildConfigError("Invalid entryPoint path.");
  }

  return {
    schemaVersion: 1,
    name: typeof obj.name === "string" ? obj.name.slice(0, 80) : undefined,
    type: "threejs",
    framework: framework as A3jsBuildConfig["framework"],
    packageManager: "npm",
    installCommand,
    buildCommand,
    outputDirectory: outputDirectory as "dist" | "build",
    entryPoint,
  };
}
