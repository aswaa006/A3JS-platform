import * as THREE from "three";
import type { A3JSDoorRegistration, A3JSHouseModule, A3JSHouseRuntimeContext } from "./entry-contract";
import { discoverDoorsInScene } from "./door-system.ts";
import type { WorldHouseRecord, WorldPlotRecord } from "./registry";

const ERODE_HOUSE_PROJECT_ID = "2b9a4115-7185-4725-b914-f04f063d213a";

// Temporary project-specific scale correction for Erode House (6.98m x 3.11m x 9.60m -> 8.73m x 3.89m x 12.00m,
// ~75% of the 16m plot depth) until the universal A3JS World Scale Manager is implemented.
const PROJECT_SCALE_OVERRIDES: Record<string, number> = {
  [ERODE_HOUSE_PROJECT_ID]: 1.25,
};

export function computePlotFitTransform(
  size: { x: number; y: number; z: number },
  center: { x: number; y: number; z: number },
  minY: number,
  plot: Pick<WorldPlotRecord, "width" | "depth" | "max_height">,
  projectId?: string
): { scale: number; position: [number, number, number] } {
  const maxW = plot.width * 0.94;
  const maxD = plot.depth * 0.94;
  const maxH = plot.max_height;
  const desiredScale = (projectId && PROJECT_SCALE_OVERRIDES[projectId]) || 1;
  const scale = Math.min(
    desiredScale,
    size.x > 0 ? maxW / size.x : desiredScale,
    size.z > 0 ? maxD / size.z : desiredScale,
    size.y > 0 ? maxH / size.y : desiredScale
  );

  return {
    scale,
    position: [(-center.x * scale) || 0, (-minY * scale + 0.08) || 0, (-center.z * scale) || 0],
  };
}

export interface BuiltWorldHouse {
  group: THREE.Group;
  colliders: THREE.Box3[];
  disposables: Array<{ dispose: () => void }>;
  updates: Array<(dt: number) => void>;
  doors: A3JSDoorRegistration[];
  error: string | null;
}

function ensureSharedThreeGlobal() {
  const g = globalThis as unknown as { __A3JS_THREE__?: typeof THREE };
  if (!g.__A3JS_THREE__) {
    g.__A3JS_THREE__ = THREE;
  }
}

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === "function") {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => m && typeof m.dispose === "function" && m.dispose());
    } else if (mat && typeof mat.dispose === "function") {
      mat.dispose();
    }
  });
}

/**
 * Dynamically loads a prepared ESM house module from `/api/world/houses/[id]/module`,
 * executes `createHouse(context)` with the shared Three.js runtime, fits it to its
 * allocated plot, and isolates failures so one broken house cannot crash the Open World.
 */
export async function loadAndBuildWorldHouse(
  house: WorldHouseRecord,
  plot: WorldPlotRecord,
  runtime?: { renderer?: THREE.WebGLRenderer; scene?: THREE.Scene }
): Promise<BuiltWorldHouse> {
  ensureSharedThreeGlobal();
  const disposables: Array<{ dispose: () => void }> = [];
  const updates: Array<(dt: number) => void> = [];
  const doors: A3JSDoorRegistration[] = [];

  if (!house.prepared_module_hash && !house.commit_sha) {
    return {
      group: new THREE.Group(),
      colliders: [],
      disposables,
      updates,
      doors,
      error: `House '${house.title}' has no prepared GitHub source module yet. Re-publish via Push to World.`,
    };
  }

  const versionTag = encodeURIComponent(house.prepared_module_hash || house.scene_package_version);
  const moduleUrl = `${window.location.origin}/api/world/houses/${house.id}/module?v=${versionTag}`;

  try {
    const mod = (await import(/* webpackIgnore: true */ moduleUrl)) as Partial<A3JSHouseModule>;
    if (typeof mod.createHouse !== "function") {
      throw new Error(`Prepared module for '${house.title}' does not export createHouse(context).`);
    }

    const context: A3JSHouseRuntimeContext = {
      THREE,
      renderer: runtime?.renderer,
      scene: runtime?.scene,
      plot: {
        id: plot.id,
        plotCode: plot.plot_code,
        width: plot.width,
        depth: plot.depth,
        maxHeight: plot.max_height,
        position: { x: plot.pos_x, y: plot.pos_y, z: plot.pos_z },
        rotationY: plot.rotation_y,
      },
      registerDisposable: (res) => {
        if (res && typeof res.dispose === "function") disposables.push(res);
      },
      registerUpdate: (cb) => {
        if (typeof cb === "function") updates.push(cb);
      },
      registerDoor: (door) => {
        if (door && door.id) doors.push(door);
      },
      addInteraction: () => {},
    };

    const rawGroup = await mod.createHouse(context);
    if (!(rawGroup instanceof THREE.Object3D)) {
      throw new Error(`createHouse() for '${house.title}' did not return a THREE.Object3D/Group.`);
    }

    const wrapper = new THREE.Group();
    wrapper.name = `WORLD_HOUSE_${house.id}`;

    // Measure bounding box, scale uniformly only if it exceeds plot bounds, and ground on plot pad
    rawGroup.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(rawGroup);
    if (!box.isEmpty()) {
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const fit = computePlotFitTransform(size, center, box.min.y, plot, house.project_id);
      rawGroup.scale.multiplyScalar(fit.scale);
      rawGroup.position.set(...fit.position);
    }

    wrapper.add(rawGroup);
    // Keep any house-local DirectionalLight targets anchored to the house instead of world (0,0,0)
    rawGroup.traverse((obj) => {
      if (obj instanceof THREE.DirectionalLight && !obj.target.parent) {
        obj.target.position.set(0, 0, 0);
        rawGroup.add(obj.target);
      }
    });
    disposables.push({ dispose: () => disposeObject3D(wrapper) });

    const registeredRoots = new Set(doors.map((d) => d.root));
    const discovered = discoverDoorsInScene(rawGroup, registeredRoots);
    if (discovered.length > 0) {
      doors.push(...discovered);
      updates.push((dt) => {
        for (const d of discovered) d.update(dt);
      });
    }

    const colliders: THREE.Box3[] = [];
    return { group: wrapper, colliders, disposables, updates, doors, error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load house runtime module.";
    const fallbackGroup = new THREE.Group();
    // Visual error sign on the plot so visitors & devs see isolated failure without crashing the world
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 1.4, 0.2),
      new THREE.MeshStandardMaterial({ color: 0xef4444 })
    );
    post.position.y = 0.78;
    fallbackGroup.add(post);
    disposables.push({ dispose: () => disposeObject3D(fallbackGroup) });
    return { group: fallbackGroup, colliders: [], disposables, updates, doors, error: msg };
  }
}
