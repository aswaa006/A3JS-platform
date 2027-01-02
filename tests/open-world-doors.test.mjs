import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { discoverDoorsInScene } from "../src/lib/world/door-system.ts";
import { buildHouseCollisionSet, resolveAvatarMovement } from "../src/lib/world/house-collision.ts";
import { bundleHouseSourceModule } from "../src/lib/world/source-bundler.ts";

test("discoverDoorsInScene works universally for generic procedural houses (convention + explicit metadata)", () => {
  const genericHouse = new THREE.Group();
  genericHouse.name = "CUSTOM_DEV_HOUSE";

  // 1. Convention-based door (only *_hinge naming)
  const doorA = new THREE.Group();
  doorA.name = "FRONT_DOOR_001";
  const hingeA = new THREE.Group();
  hingeA.name = "FRONT_DOOR_001_hinge";
  const leafA = new THREE.Mesh(new THREE.BoxGeometry(0.9, 2.0, 0.05));
  leafA.position.set(0.45, 1.0, 0);
  hingeA.add(leafA);
  doorA.add(hingeA);
  genericHouse.add(doorA);

  // 2. Explicit userData.a3jsDoor locked door
  const doorB = new THREE.Group();
  doorB.name = "VAULT_DOOR";
  const hingeB = new THREE.Group();
  hingeB.name = "VAULT_DOOR_hinge";
  doorB.add(hingeB);
  doorB.userData.a3jsDoor = { id: "VAULT_DOOR", label: "Vault Door", locked: true, open: false };
  genericHouse.add(doorB);

  const doors = discoverDoorsInScene(genericHouse);
  assert.equal(doors.length, 2);

  const front = doors.find((d) => d.id === "FRONT_DOOR_001");
  const vault = doors.find((d) => d.id === "VAULT_DOOR");
  assert.ok(front && vault);
  assert.equal(front.state, "CLOSED");
  assert.equal(vault.state, "LOCKED");

  // Locked door cannot be opened
  vault.toggle();
  assert.equal(vault.state, "LOCKED");

  // Convention door opens, animates to OPEN, closes, animates to CLOSED
  front.toggle();
  assert.equal(front.state, "OPENING");
  for (let i = 0; i < 40; i++) front.update(0.05);
  assert.equal(front.state, "OPEN");
  assert.ok(hingeA.rotation.y > 1.2);

  front.toggle();
  assert.equal(front.state, "CLOSING");
  for (let i = 0; i < 40; i++) front.update(0.05);
  assert.equal(front.state, "CLOSED");
  assert.ok(Math.abs(hingeA.rotation.y) < 0.01);
});

test("Door collision toggles with door state without disabling house walls", () => {
  const house = new THREE.Group();
  const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 2.5, 0.2));
  wall.name = "SOLID_WALL";
  wall.position.set(0, 1.25, -2);
  house.add(wall);

  const doorRoot = new THREE.Group();
  doorRoot.name = "TEST_DOOR";
  doorRoot.position.set(0, 0, 0);
  const hinge = new THREE.Group();
  hinge.name = "TEST_DOOR_hinge";
  hinge.position.set(-0.5, 0, 0);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.0, 0.06));
  leaf.position.set(0.5, 1.0, 0);
  hinge.add(leaf);
  doorRoot.add(hinge);
  house.add(doorRoot);

  const doors = discoverDoorsInScene(house);
  assert.equal(doors.length, 1);
  const door = doors[0];
  const collisionSet = buildHouseCollisionSet("h1", house, 0, doors);
  const isDoorOpen = (id) => (id === `h1:${door.id}` ? door.isPassable : false);

  // Closed door blocks
  const start = new THREE.Vector3(0, 0, 0.6);
  const blocked = resolveAvatarMovement(start, 0, -1.2, [collisionSet], isDoorOpen, 0.26);
  assert.ok(blocked.z > 0.1, "Closed door must block avatar");

  // Open door allows passage
  door.toggle();
  const passed = resolveAvatarMovement(start, 0, -1.2, [collisionSet], isDoorOpen, 0.26);
  assert.ok(passed.z < -0.4, "Open door must allow passage");

  // House wall remains solid while door is open
  const wallStart = new THREE.Vector3(0, 0, -1.2);
  const wallBlocked = resolveAvatarMovement(wallStart, 0, -1.2, [collisionSet], isDoorOpen, 0.26);
  assert.ok(wallBlocked.z > -1.9, "House wall must remain solid when door opens");

  // Closing door restores collision
  door.toggle();
  const reBlocked = resolveAvatarMovement(start, 0, -1.2, [collisionSet], isDoorOpen, 0.26);
  assert.ok(reBlocked.z > 0.1, "Closed door must block avatar again");
});

const erhouseRoot = "D:\\erhouse";
const hasErhouseLocal = fs.existsSync(path.join(erhouseRoot, "a3js-world", "entry.ts"));

test("Erode House registers all doors independently including double-leaf KITCHEN_DOOR_001 and both utility doors", { skip: !hasErhouseLocal }, async () => {
  const files = {};
  const allowed = new Set([".ts", ".tsx", ".js", ".mjs", ".json"]);
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "dist") continue;
      const abs = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(abs);
      else if (entry.isFile() && allowed.has(path.extname(entry.name).toLowerCase())) {
        files[path.relative(erhouseRoot, abs).replace(/\\/g, "/")] = fs.readFileSync(abs, "utf8");
      }
    }
  }
  walk(erhouseRoot);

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
            { get: (t, p) => (p in t ? t[p] : () => {}) }
          ),
      }),
    };
  }

  const bundled = await bundleHouseSourceModule(files, "a3js-world/entry.ts");
  const mod = await import(`data:text/javascript;base64,${Buffer.from(bundled.code, "utf8").toString("base64")}`);
  const registeredDoors = [];
  await mod.createHouse({
    THREE,
    plot: { id: "p1", plotCode: "PLOT-B1", width: 16, depth: 16, maxHeight: 14, position: { x: -36, y: 0, z: 18 }, rotationY: Math.PI },
    registerDisposable: () => {},
    registerUpdate: () => {},
    registerDoor: (d) => registeredDoors.push(d),
    addInteraction: () => {},
  });

  const ids = registeredDoors.map((d) => d.id);
  assert.ok(ids.includes("DOOR_WOOD_001"));
  assert.ok(ids.includes("DOOR_GREEN_001"));
  assert.ok(ids.includes("BED_DOOR_001"));
  assert.ok(ids.includes("KITCHEN_DOOR_001"));
  assert.ok(ids.includes("UTILITY_DOOR_001"));
  assert.ok(ids.includes("UTILITY_DOOR_002"));
  assert.equal(new Set(ids).size, ids.length, "All door IDs must be unique");

  const kitchen = registeredDoors.find((d) => d.id === "KITCHEN_DOOR_001");
  assert.equal(kitchen.hinges.length, 2, "KITCHEN_DOOR_001 must pair both leaves");
  assert.equal(kitchen.isOpen, true);
  kitchen.toggle();
  for (let i = 0; i < 40; i++) kitchen.update(0.05);
  assert.equal(kitchen.state, "CLOSED");
  assert.ok(Math.abs(kitchen.hinges[0].pivot.rotation.y - Math.PI / 2) < 0.02);
  assert.ok(Math.abs(kitchen.hinges[1].pivot.rotation.y + Math.PI / 2) < 0.02);
});
