import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDefaultHouseScenePackage,
  isSafeAssetUrl,
  validateScenePackage,
} from "../src/lib/world/scene-package.ts";
import { loadOpenWorldState } from "../src/lib/world/registry.ts";
import { computePlotFitTransform } from "../src/lib/world/house-builder.ts";

test("validateScenePackage accepts valid procedural and GLB house packages", () => {
  const pkg = buildDefaultHouseScenePackage("Erode House", "erode-house-7-rooms", "1.0.0");
  const res = validateScenePackage(pkg, { width: 16, depth: 16, maxHeight: 14 });
  assert.equal(res.ok, true);

  const glbRes = validateScenePackage(
    {
      schemaVersion: "1.0",
      packageVersion: "1.2.0",
      projectName: "Modern Villa",
      dimensions: { width: 12, depth: 12, height: 6 },
      supportsInterior: false,
      assets: [{ id: "villa", type: "glb", url: "https://cdn.example.com/villa.glb" }],
    },
    { width: 16, depth: 16, maxHeight: 14 }
  );
  assert.equal(glbRes.ok, true);
});

test("validateScenePackage rejects oversized dimensions, website URLs, and path traversal", () => {
  const oversized = buildDefaultHouseScenePackage("Huge Mansion", "courtyard-villa", "1.0.0");
  oversized.dimensions.width = 25;
  const r1 = validateScenePackage(oversized, { width: 16, depth: 16, maxHeight: 14 });
  assert.equal(r1.ok, false);

  const websiteAsGlb = validateScenePackage({
    schemaVersion: "1.0",
    packageVersion: "1.0.0",
    projectName: "Website Demo",
    dimensions: { width: 10, depth: 10, height: 4 },
    supportsInterior: false,
    assets: [{ id: "site", type: "glb", url: "https://a3js-erode-house.vercel.app" }],
  });
  assert.equal(websiteAsGlb.ok, false);

  assert.equal(isSafeAssetUrl("https://cdn.example.com/../../etc/passwd"), false);
  assert.equal(isSafeAssetUrl("javascript:alert(1)"), false);
  assert.equal(isSafeAssetUrl("/api/world/assets/house.glb"), true);
});

test("loadOpenWorldState returns expandable neighbourhood fallback when DB is unconfigured", async () => {
  const state = await loadOpenWorldState(null);
  assert.equal(state.migrationReady, false);
  assert.equal(state.config.slug, "default-neighbourhood");
  assert.ok(state.plots.length >= 12);
  assert.deepEqual(state.houses, []);
});

test("computePlotFitTransform applies 1.25x scale only to Erode House and leaves other projects at 1.0x", () => {
  const erodeFit = computePlotFitTransform(
    { x: 6.98, y: 3.112, z: 9.6 },
    { x: -1.63, y: 1.474, z: -1.69 },
    -0.082,
    { width: 16, depth: 16, max_height: 14 },
    "2b9a4115-7185-4725-b914-f04f063d213a"
  );
  assert.equal(erodeFit.scale, 1.25);
  assert.ok(Math.abs(erodeFit.position[1] - (0.082 * 1.25 + 0.08)) < 1e-6);

  const otherFit = computePlotFitTransform(
    { x: 6.98, y: 3.112, z: 9.6 },
    { x: 0, y: 1.5, z: 0 },
    0,
    { width: 16, depth: 16, max_height: 14 },
    "other-project-id"
  );
  assert.equal(otherFit.scale, 1);
  assert.deepEqual(otherFit.position, [0, 0.08, 0]);
});
