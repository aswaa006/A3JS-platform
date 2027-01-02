import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { bundleHouseSourceModule } from "../src/lib/world/source-bundler.ts";
import { computePlotFitTransform } from "../src/lib/world/house-builder.ts";
import { createSceneFingerprint, compareSceneFingerprints } from "../src/lib/world/scene-fingerprint.ts";
import { buildHouseCollisionSet, resolveAvatarMovement } from "../src/lib/world/house-collision.ts";
import { discoverDoorsInScene } from "../src/lib/world/door-system.ts";

const erhouseRoot = "D:\\erhouse";
const hasErhouseLocal = fs.existsSync(path.join(erhouseRoot, "a3js-world", "entry.ts"));

function loadErhouseFiles() {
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
  return files;
}

function ensureDomMock() {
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
}

test("Canonical scene fingerprint matches between createCombinedHouseScene and Open World entry", { skip: !hasErhouseLocal }, async () => {
  ensureDomMock();
  const files = loadErhouseFiles();

  const entryBundle = await bundleHouseSourceModule(files, "a3js-world/entry.ts");
  const entryMod = await import(`data:text/javascript;base64,${Buffer.from(entryBundle.code, "utf8").toString("base64")}`);
  const entryGroup = await entryMod.createHouse({
    THREE,
    plot: { id: "plot-b1", plotCode: "PLOT-B1", width: 16, depth: 16, maxHeight: 14, position: { x: -36, y: 0, z: 18 }, rotationY: Math.PI },
    registerDisposable: () => {},
    registerUpdate: () => {},
    addInteraction: () => {},
  });

  const canonicalBundle = await bundleHouseSourceModule(
    {
      ...files,
      "a3js-world/entry.ts": `
        import { createCombinedHouseScene } from "../scene/house-assembly";
        export async function createHouse(ctx) {
          const combined = createCombinedHouseScene(ctx.renderer);
          const root = new ctx.THREE.Group();
          root.name = "CANONICAL_ERODE_HOUSE";
          for (const c of [...combined.scene.children]) root.add(c);
          return root;
        }
      `,
    },
    "a3js-world/entry.ts"
  );
  const canonicalMod = await import(`data:text/javascript;base64,${Buffer.from(canonicalBundle.code, "utf8").toString("base64")}`);
  const canonicalGroup = await canonicalMod.createHouse({ THREE });

  const fpCanonical = createSceneFingerprint(canonicalGroup);
  const fpIntegrated = createSceneFingerprint(entryGroup);
  const diff = compareSceneFingerprints(fpCanonical, fpIntegrated);

  assert.equal(diff.isParityMatch, true, `Fingerprint mismatch: ${JSON.stringify(diff, null, 2)}`);

  // Verify saved-edits.json canonical placements (e.g. LAPTOP_001 on LAPTOP_TABLE_001, added chair, deleted boxes)
  const laptop = entryGroup.getObjectByName("LAPTOP_001");
  assert.ok(laptop, "LAPTOP_001 must exist");
  assert.ok(Math.abs(laptop.position.x - 1.23987) < 0.01, `Expected LAPTOP_001 x ~ 1.24, got ${laptop.position.x}`);
  assert.ok(Math.abs(laptop.position.z - (-0.59015)) < 0.01, `Expected LAPTOP_001 z ~ -0.59, got ${laptop.position.z}`);
  assert.ok(entryGroup.getObjectByName("CHAIR_PLASTIC_001_COPY_369"), "Added chair must exist");
  assert.equal(entryGroup.getObjectByName("LG_BOX_001"), undefined, "Deleted LG_BOX_001 must not exist");
});

test("Open World house collision blocks walls, furniture, closed doors, prevents tunneling, and allows doorways", { skip: !hasErhouseLocal }, async () => {
  ensureDomMock();
  const files = loadErhouseFiles();
  const entryBundle = await bundleHouseSourceModule(files, "a3js-world/entry.ts");
  const entryMod = await import(`data:text/javascript;base64,${Buffer.from(entryBundle.code, "utf8").toString("base64")}`);

  const plot = { id: "plot-b1", plot_code: "PLOT-B1", width: 16, depth: 16, max_height: 14, pos_x: -36, pos_y: 0, pos_z: 18, rotation_y: Math.PI };
  const rawGroup = await entryMod.createHouse({
    THREE,
    plot: { id: plot.id, plotCode: plot.plot_code, width: plot.width, depth: plot.depth, maxHeight: plot.max_height, position: { x: plot.pos_x, y: plot.pos_y, z: plot.pos_z }, rotationY: plot.rotation_y },
    registerDisposable: () => {},
    registerUpdate: () => {},
    addInteraction: () => {},
  });

  rawGroup.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rawGroup);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const fit = computePlotFitTransform(size, center, box.min.y, plot, "2b9a4115-7185-4725-b914-f04f063d213a");
  rawGroup.scale.multiplyScalar(fit.scale);
  rawGroup.position.set(...fit.position);

  const wrapper = new THREE.Group();
  wrapper.add(rawGroup);
  wrapper.position.set(plot.pos_x, plot.pos_y, plot.pos_z);
  wrapper.rotation.y = plot.rotation_y;
  wrapper.updateMatrixWorld(true);

  const doors = discoverDoorsInScene(wrapper);
  const collisionSet = buildHouseCollisionSet("house-1", wrapper, 0.08, doors);
  assert.ok(collisionSet.colliders.length > 50, `Expected > 50 colliders, got ${collisionSet.colliders.length}`);

  const doorStates = new Map();
  for (const d of doors) {
    doorStates.set(`house-1:${d.id}`, d.isPassable);
  }
  const isDoorOpen = (id) => doorStates.get(id) ?? false;

  // 1. Direct exterior wall collision (East wall of Living Room in world space)
  const eastWall = wrapper.getObjectByName("WALL_EAST_001");
  const eastBox = new THREE.Box3().setFromObject(eastWall);
  const wallX = (eastBox.min.x + eastBox.max.x) * 0.5;
  const wallZ = (eastBox.min.z + eastBox.max.z) * 0.5;
  const outsidePos = new THREE.Vector3(wallX - 0.6, 0, wallZ);
  const afterDirect = resolveAvatarMovement(outsidePos, 1.0, 0, [collisionSet], isDoorOpen, 0.26);
  assert.ok(afterDirect.x < eastBox.min.x - 0.1, `Avatar must not pass through exterior wall (${afterDirect.x} vs ${eastBox.min.x})`);

  // 2. Diagonal wall sliding
  const afterDiag = resolveAvatarMovement(outsidePos, 0.8, 0.8, [collisionSet], isDoorOpen, 0.26);
  assert.ok(afterDiag.x < eastBox.min.x - 0.1, "Diagonal movement must not penetrate wall");
  assert.ok(afterDiag.z > outsidePos.z + 0.5, "Diagonal movement must slide along wall in Z");

  // 3. Running speed anti-tunneling (0.6m step across thin 0.2m wall)
  const afterSprint = resolveAvatarMovement(outsidePos, 0.65, 0, [collisionSet], isDoorOpen, 0.26);
  assert.ok(afterSprint.x < eastBox.min.x - 0.1, "Running step must not tunnel through wall");

  // 4. Solid furniture blocking (COFFEE_TABLE_001) + corner sliding
  const table = wrapper.getObjectByName("COFFEE_TABLE_001");
  const tableBox = new THREE.Box3().setFromObject(table);
  const tableCenter = new THREE.Vector3();
  tableBox.getCenter(tableCenter);
  const nearTable = new THREE.Vector3(tableBox.min.x - 0.5, 0, tableCenter.z);
  const afterTable = resolveAvatarMovement(nearTable, 0.55, 0, [collisionSet], isDoorOpen, 0.26);
  assert.ok(afterTable.x < tableBox.min.x, `Avatar must not walk through COFFEE_TABLE_001 (afterTable.x=${afterTable.x.toFixed(3)}, tableBox.min.x=${tableBox.min.x.toFixed(3)})`);
  const afterTableSlide = resolveAvatarMovement(nearTable, 0.95, 0, [collisionSet], isDoorOpen, 0.26);
  assert.ok(afterTableSlide.z > tableBox.max.z + 0.15, "Continuing along angled table edge slides cleanly around the corner");

  // 5. Chair & Cabinet blocking (CHAIR_PLASTIC_001, WARDROBE_001)
  const chair = wrapper.getObjectByName("CHAIR_PLASTIC_001");
  const chairBox = new THREE.Box3().setFromObject(chair);
  const chairCenter = new THREE.Vector3();
  chairBox.getCenter(chairCenter);
  const nearChair = new THREE.Vector3(chairBox.min.x - 0.45, 0, chairCenter.z);
  const afterChair = resolveAvatarMovement(nearChair, 0.5, 0, [collisionSet], isDoorOpen, 0.26);
  assert.ok(afterChair.x < chairBox.min.x - 0.05, "Avatar must not walk through CHAIR_PLASTIC_001");

  const wardrobe = wrapper.getObjectByName("WARDROBE_001");
  const wardBox = new THREE.Box3().setFromObject(wardrobe);
  const wardCenter = new THREE.Vector3();
  wardBox.getCenter(wardCenter);
  const nearWard = new THREE.Vector3(wardBox.max.x + 0.5, 0, wardCenter.z);
  const afterWard = resolveAvatarMovement(nearWard, -0.9, 0, [collisionSet], isDoorOpen, 0.26);
  assert.ok(afterWard.x > wardBox.max.x + 0.15, "Avatar must not walk through WARDROBE_001");

  // 6. Genuine interior doorway passability (DOOR_GREEN_001 between Living Room and Next Room)
  const greenDoor = wrapper.getObjectByName("DOOR_GREEN_001");
  const greenBox = new THREE.Box3().setFromObject(greenDoor);
  const greenCenter = new THREE.Vector3();
  greenBox.getCenter(greenCenter);
  let greenDoorId = null;
  for (const id of doorStates.keys()) {
    if (id.includes("DOOR_GREEN_001")) greenDoorId = id;
  }
  if (greenDoorId) doorStates.set(greenDoorId, true);
  const beforeGreen = new THREE.Vector3(greenBox.min.x - 0.5, 0, greenCenter.z);
  const throughGreen = resolveAvatarMovement(beforeGreen, 1.6, 0, [collisionSet], isDoorOpen, 0.26);
  assert.ok(throughGreen.x > greenBox.max.x, `Avatar must pass through DOOR_GREEN_001 opening (${throughGreen.x} vs ${greenBox.max.x})`);

  // 5. Doorway closed vs open (DOOR_WOOD_001)
  const frontDoor = wrapper.getObjectByName("DOOR_WOOD_001");
  const doorBox = new THREE.Box3().setFromObject(frontDoor);
  const doorCenter = new THREE.Vector3();
  doorBox.getCenter(doorCenter);
  let woodDoorId = null;
  for (const id of doorStates.keys()) {
    if (id.includes("DOOR_WOOD_001")) woodDoorId = id;
  }
  assert.ok(woodDoorId, "DOOR_WOOD_001 hinge must be discovered");
  doorStates.set(woodDoorId, false);
  const outsideDoor = new THREE.Vector3(doorCenter.x, 0, doorBox.min.z - 0.6);
  const blockedDoor = resolveAvatarMovement(outsideDoor, 0, 1.2, [collisionSet], isDoorOpen, 0.26);
  assert.ok(blockedDoor.z < doorBox.min.z - 0.05, "Closed front door must block entry");

  doorStates.set(woodDoorId, true);
  const openDoor = resolveAvatarMovement(outsideDoor, 0, 1.4, [collisionSet], isDoorOpen, 0.26);
  assert.ok(openDoor.z > doorBox.max.z, `Open front door must allow entry (${openDoor.z} vs ${doorBox.max.z})`);

  // 6. Cleanup
  collisionSet.dispose();
  assert.equal(collisionSet.colliders.length, 0, "Collision dispose must clear colliders");
});
