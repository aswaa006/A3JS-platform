import { validateA3jsConfig, BuildConfigError } from "./build-config.ts";
import type { A3jsBuildConfig } from "./types.ts";

export interface DetectedBuildPlan {
  config: A3jsBuildConfig;
  source: "a3js.config.json" | "package.json";
}

export function detectProjectBuildPlan(
  packageJsonRaw: unknown,
  a3jsConfigRaw?: unknown
): DetectedBuildPlan {
  if (a3jsConfigRaw !== undefined && a3jsConfigRaw !== null) {
    return {
      config: validateA3jsConfig(a3jsConfigRaw),
      source: "a3js.config.json",
    };
  }

  if (!packageJsonRaw || typeof packageJsonRaw !== "object") {
    throw new BuildConfigError("Missing or invalid package.json in repository root.");
  }

  const pkg = packageJsonRaw as {
    name?: string;
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
  const scripts = pkg.scripts ?? {};

  if (!scripts.build) {
    throw new BuildConfigError(
      "package.json does not define a 'build' script. Add a static build script (e.g. vite build) or a3js.config.json."
    );
  }

  let framework: A3jsBuildConfig["framework"] = "vanilla-threejs";
  if (deps["@react-three/fiber"]) {
    framework = "react-three-fiber";
  } else if (deps.vite) {
    framework = "vite";
  }

  const outputDirectory: "dist" | "build" =
    deps["react-scripts"] && !deps.vite ? "build" : "dist";

  return {
    source: "package.json",
    config: {
      schemaVersion: 1,
      name: typeof pkg.name === "string" ? pkg.name : undefined,
      type: "threejs",
      framework,
      packageManager: "npm",
      installCommand: "npm ci --no-audit --no-fund",
      buildCommand: "npm run build",
      outputDirectory,
      entryPoint: "index.html",
    },
  };
}
