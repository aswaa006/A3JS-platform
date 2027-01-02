import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { validateHouseEntrySource } from "../src/lib/world/entry-contract.ts";
import { bundleHouseSourceModule } from "../src/lib/world/source-bundler.ts";
import { collectSceneInventory, compareSceneInventories } from "../src/lib/world/parity-check.ts";
import { computePlotFitTransform } from "../src/lib/world/house-builder.ts";

test("validateHouseEntrySource requires a3js-world/entry.ts exporting createHouse", () => {
  const missing = validateHouseEntrySource({ "src/main.ts": "console.log(1)" });
  assert.equal(missing.ok, false);

  const noExport = validateHouseEntrySource({ "a3js-world/entry.ts": "function helper() {}" });
  assert.equal(noExport.ok, false);

  const valid = validateHouseEntrySource({
    "a3js-world/entry.ts": "export async function createHouse(ctx) { return new ctx.THREE.Group(); }",
  });
  assert.equal(valid.ok, true);
});

test("bundleHouseSourceModule bundles multi-file TS house and blocks disallowed external deps", async () => {
  const bundled = await bundleHouseSourceModule({
    "a3js-world/entry.ts": `
      import * as THREE from "three";
      import { makeBox } from "../src/parts";
      export async function createHouse() {
        const g = new THREE.Group();
        g.add(makeBox());
        return g;
      }
    `,
    "src/parts.ts": `
      import { BoxGeometry, MeshStandardMaterial, Mesh } from "three";
      export function makeBox() {
        return new Mesh(new BoxGeometry(2, 2, 2), new MeshStandardMaterial({ color: 0xff0000 }));
      }
    `,
  });

  assert.ok(bundled.code.length > 50);
  assert.ok(bundled.sha256.length === 64);

  // Execute bundled ESM module with shared THREE global
  globalThis.__A3JS_THREE__ = THREE;
  if (!globalThis.document) {
    globalThis.document = {
      createElement: () => ({
        width: 256,
        height: 256,
        getContext: () =>
          new Proxy(
            {
              getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
              createLinearGradient: () => ({ addColorStop: () => {} }),
              createRadialGradient: () => ({ addColorStop: () => {} }),
            },
            {
              get(target, prop) {
                if (prop in target) return target[prop];
                return () => {};
              },
            }
          ),
      }),
    };
  }
  const dataUrl = `data:text/javascript;base64,${Buffer.from(bundled.code, "utf8").toString("base64")}`;
  const mod = await import(dataUrl);
  const group = await mod.createHouse({ THREE });
  assert.ok(group instanceof THREE.Group);
  assert.equal(group.children.length, 1);

  await assert.rejects(
    () =>
      bundleHouseSourceModule({
        "a3js-world/entry.ts": `
          import _ from "lodash";
          export async function createHouse(ctx) { console.log(_); return new ctx.THREE.Group(); }
        `,
      }),
    /Disallowed external dependency 'lodash'/
  );
});

test("bundleHouseSourceModule resolves three/examples/jsm and three/addons while sharing THREE", async () => {
  const bundled = await bundleHouseSourceModule({
    "a3js-world/entry.ts": `
      import * as THREE from "three";
      import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
      import { RoomEnvironment as AddonRoomEnv } from "three/addons/environments/RoomEnvironment.js";
      import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
      export async function createHouse() {
        const g = new THREE.Group();
        const env = new RoomEnvironment();
        const env2 = new AddonRoomEnv();
        const box = new THREE.Mesh(new RoundedBoxGeometry(1, 1, 1, 2, 0.1));
        g.add(env, env2, box);
        return g;
      }
    `,
  });

  assert.ok(bundled.bytes > 1000);
  globalThis.__A3JS_THREE__ = THREE;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(bundled.code, "utf8").toString("base64")}`;
  const mod = await import(dataUrl);
  const group = await mod.createHouse({ THREE });
  assert.ok(group instanceof THREE.Group);
  assert.equal(group.children.length, 3);
});

const erhouseRoot = "D:\\erhouse";
const hasErhouseLocal = fs.existsSync(path.join(erhouseRoot, "a3js-world", "entry.ts"));

test("Real Erode House 7-room source bundles and executes createHouse(context)", { skip: !hasErhouseLocal }, async () => {
  const files = {};
  const allowed = new Set([".ts", ".tsx", ".js", ".mjs", ".json"]);

  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "dist") continue;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else if (entry.isFile() && allowed.has(path.extname(entry.name).toLowerCase())) {
        const rel = path.relative(erhouseRoot, abs).replace(/\\/g, "/");
        files[rel] = fs.readFileSync(abs, "utf8");
      }
    }
  }
  walk(erhouseRoot);

  const bundled = await bundleHouseSourceModule(files, "a3js-world/entry.ts");
  assert.ok(bundled.bytes > 10_000, `Expected substantial Erode House bundle, got ${bundled.bytes} bytes`);

  globalThis.__A3JS_THREE__ = THREE;
  if (!globalThis.document) {
    globalThis.document = {
      createElement: () => ({
        width: 256,
        height: 256,
        getContext: () =>
          new Proxy(
            {
              getImageData: (_x, _y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
              createLinearGradient: () => ({ addColorStop: () => {} }),
              createRadialGradient: () => ({ addColorStop: () => {} }),
            },
            {
              get(target, prop) {
                if (prop in target) return target[prop];
                return () => {};
              },
            }
          ),
      }),
    };
  }
  const dataUrl = `data:text/javascript;base64,${Buffer.from(bundled.code, "utf8").toString("base64")}`;
  const mod = await import(dataUrl);
  let updateCount = 0;
  let disposeCount = 0;
  let registeredUpdateFn = null;
  const group = await mod.createHouse({
    THREE,
    renderer: undefined,
    plot: {
      id: "plot-b1",
      plotCode: "PLOT-B1",
      width: 16,
      depth: 16,
      maxHeight: 14,
      position: { x: -36, y: 0, z: 18 },
      rotationY: Math.PI,
    },
    registerDisposable: () => {
      disposeCount += 1;
    },
    registerUpdate: (fn) => {
      updateCount += 1;
      registeredUpdateFn = fn;
    },
    addInteraction: () => {},
  });

  assert.ok(group instanceof THREE.Group);
  assert.equal(group.name, "ERODE_HOUSE_OPEN_WORLD");
  assert.ok(group.getObjectByName("BEDROOM_001_ROOT"), "Must contain real Bedroom root");
  assert.ok(group.getObjectByName("KITCHEN_001_ROOT"), "Must contain real Kitchen root");
  assert.ok(group.getObjectByName("NEXT_ROOM_001_ROOT"), "Must contain real Next Room root");
  assert.ok(group.getObjectByName("UTILITY_ROOM_001_ROOT"), "Must contain real Utility Room root");
  assert.ok(group.getObjectByName("BATHROOM_001_ROOT"), "Must contain real Bathroom root");
  assert.ok(group.getObjectByName("TOILET_ROOM_001_ROOT"), "Must contain real Toilet Room root");
  assert.ok(group.getObjectByName("CHARACTER_001"), "Must preserve resident CHARACTER_001");
  assert.ok(group.getObjectByName("ARCH_OPENING_001"), "Must contain real Living Room arch");
  assert.ok(group.getObjectByName("TV_CRT_001"), "Must contain Living Room CRT TV");
  assert.ok(group.getObjectByName("STOVE_001"), "Must contain Kitchen stove");
  assert.ok(group.getObjectByName("REFRIGERATOR_001"), "Must contain Next Room refrigerator");
  assert.ok(group.getObjectByName("WASHING_MACHINE_001"), "Must contain Utility washing machine");
  assert.ok(group.getObjectByName("GEYSER_001"), "Must contain Bathroom geyser");
  assert.ok(group.getObjectByName("SQUAT_TOILET_001"), "Must contain Toilet Room fixture");
  assert.ok(group.getObjectByName("BED_FRAME_001"), "Must contain Bedroom bed frame");
  assert.ok(updateCount >= 1 && typeof registeredUpdateFn === "function", "Must register CHARACTER_001 update lifecycle");
  assert.ok(disposeCount >= 1, "Must register disposable cleanup");
  registeredUpdateFn(0.016);

  // Automated source-parity check against canonical createCombinedHouseScene()
  const canonicalBundle = await bundleHouseSourceModule(
    {
      ...files,
      "a3js-world/entry.ts": `
        import { createCombinedHouseScene } from "../scene/house-assembly";
        export async function createHouse(ctx) {
          const combined = createCombinedHouseScene(ctx.renderer);
          const root = new ctx.THREE.Group();
          for (const c of [...combined.scene.children]) root.add(c);
          return root;
        }
      `,
    },
    "a3js-world/entry.ts"
  );
  const canonicalMod = await import(
    `data:text/javascript;base64,${Buffer.from(canonicalBundle.code, "utf8").toString("base64")}`
  );
  const canonicalGroup = await canonicalMod.createHouse({ THREE });

  const originalInv = collectSceneInventory(canonicalGroup);
  const integratedInv = collectSceneInventory(group);
  const parity = compareSceneInventories(originalInv, integratedInv);
  assert.deepEqual(parity.missingInPlatform, [], `Missing objects in platform: ${parity.missingInPlatform.join(", ")}`);
  assert.equal(parity.integratedCounts.meshCount, parity.originalCounts.meshCount, "Mesh count must match canonical house");
  assert.equal(parity.integratedCounts.lightCount, parity.originalCounts.lightCount, "Light count must match canonical house");
  assert.equal(parity.integratedCounts.hasCharacter, true, "CHARACTER_001 must be present");

  // Bounding box, plot centering, ground alignment, and 1.25x scale check
  group.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const fit = computePlotFitTransform(size, center, box.min.y, { width: 16, depth: 16, max_height: 14 }, "2b9a4115-7185-4725-b914-f04f063d213a");
  assert.equal(fit.scale, 1.25);
  assert.ok(size.x * fit.scale <= 16 && size.z * fit.scale <= 16, "Scaled house must fit within 16x16 plot");
});
