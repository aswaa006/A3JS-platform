import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { validateHouseEntrySource } from "../src/lib/world/entry-contract.ts";
import { bundleHouseSourceModule } from "../src/lib/world/source-bundler.ts";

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
  const group = await mod.createHouse({
    THREE,
    plot: {
      id: "plot-a1",
      plotCode: "PLOT-A1",
      width: 16,
      depth: 16,
      maxHeight: 14,
      position: { x: 0, y: 0, z: 0 },
      rotationY: 0,
    },
    registerDisposable: () => {},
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
  assert.ok(group.getObjectByName("ARCH_OPENING_001"), "Must contain real Living Room arch");
  assert.ok(group.getObjectByName("TV_CRT_001"), "Must contain Living Room CRT TV");
  assert.ok(group.getObjectByName("STOVE_001"), "Must contain Kitchen stove");
  assert.ok(group.getObjectByName("REFRIGERATOR_001"), "Must contain Next Room refrigerator");
  assert.ok(group.getObjectByName("WASHING_MACHINE_001"), "Must contain Utility washing machine");
  assert.ok(group.getObjectByName("GEYSER_001"), "Must contain Bathroom geyser");
  assert.ok(group.getObjectByName("SQUAT_TOILET_001"), "Must contain Toilet Room fixture");
  assert.ok(group.getObjectByName("BED_FRAME_001"), "Must contain Bedroom bed frame");
});
