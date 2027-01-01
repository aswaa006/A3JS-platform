import test from "node:test";
import assert from "node:assert/strict";
import { validateA3jsConfig, BuildConfigError } from "../src/lib/builds/build-config.ts";
import { detectProjectBuildPlan } from "../src/lib/builds/project-detector.ts";
import { sanitizeBuildLogs } from "../src/lib/builds/log-sanitizer.ts";
import { signWorkerPayload, verifyWorkerSignature } from "../src/lib/builds/worker-client.ts";

test("validateA3jsConfig accepts valid config and rejects unsafe commands/paths", () => {
  const valid = validateA3jsConfig({
    schemaVersion: 1,
    framework: "vite",
    installCommand: "npm ci --no-audit --no-fund",
    buildCommand: "npm run build",
    outputDirectory: "dist",
    entryPoint: "index.html",
  });
  assert.equal(valid.framework, "vite");

  assert.throws(
    () =>
      validateA3jsConfig({
        schemaVersion: 1,
        framework: "vite",
        buildCommand: "rm -rf /",
      }),
    BuildConfigError
  );

  assert.throws(
    () =>
      validateA3jsConfig({
        schemaVersion: 1,
        framework: "vite",
        entryPoint: "../secrets.txt",
      }),
    BuildConfigError
  );
});

test("detectProjectBuildPlan detects Vite, R3F, and rejects missing build script", () => {
  const vitePlan = detectProjectBuildPlan({
    name: "erhouse",
    scripts: { build: "vite build" },
    devDependencies: { vite: "^6.2.0" },
    dependencies: { three: "0.186.1" },
  });
  assert.equal(vitePlan.config.framework, "vite");
  assert.equal(vitePlan.config.outputDirectory, "dist");

  const r3fPlan = detectProjectBuildPlan({
    name: "r3f-app",
    scripts: { build: "vite build" },
    dependencies: { "@react-three/fiber": "^9.0.0", three: "0.186.1" },
  });
  assert.equal(r3fPlan.config.framework, "react-three-fiber");

  assert.throws(
    () => detectProjectBuildPlan({ name: "no-build", scripts: { start: "node server.mjs" } }),
    BuildConfigError
  );
});

test("sanitizeBuildLogs redacts tokens, keys, and JWTs", () => {
  const raw =
    "ghp_1234567890abcdef123456 sb_secret_abcdef1234567890 Bearer abcdefghijklmnopqrstuv";
  const clean = sanitizeBuildLogs(raw);
  assert.ok(!clean.includes("ghp_1234"));
  assert.ok(!clean.includes("sb_secret_"));
  assert.ok(!clean.includes("abcdefghijklmnopqrstuv"));
});

test("signWorkerPayload and verifyWorkerSignature validate HMAC and reject tampering/replay", () => {
  const secret = "worker-secret-test";
  const body = JSON.stringify({ buildId: "b-1", status: "successful" });
  const ts = String(Date.now());
  const sig = signWorkerPayload(body, ts, secret);

  assert.equal(verifyWorkerSignature(body, ts, sig, secret), true);
  assert.equal(verifyWorkerSignature(body + " ", ts, sig, secret), false);
  assert.equal(verifyWorkerSignature(body, String(Date.now() - 600_000), sig, secret), false);
});
