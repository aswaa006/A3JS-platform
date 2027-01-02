import * as THREE from "three";
import type { A3JSHouseModule, A3JSHouseRuntimeContext } from "./entry-contract";
import type { WorldHouseRecord, WorldPlotRecord } from "./registry";

export interface BuiltWorldHouse {
  group: THREE.Group;
  colliders: THREE.Box3[];
  disposables: Array<{ dispose: () => void }>;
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
  plot: WorldPlotRecord
): Promise<BuiltWorldHouse> {
  ensureSharedThreeGlobal();
  const disposables: Array<{ dispose: () => void }> = [];

  if (!house.prepared_module_hash && !house.commit_sha) {
    return {
      group: new THREE.Group(),
      colliders: [],
      disposables,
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

      const maxW = plot.width * 0.94;
      const maxD = plot.depth * 0.94;
      const maxH = plot.max_height;
      const scaleFactor = Math.min(
        1,
        size.x > 0 ? maxW / size.x : 1,
        size.z > 0 ? maxD / size.z : 1,
        size.y > 0 ? maxH / size.y : 1
      );

      rawGroup.scale.multiplyScalar(scaleFactor);
      rawGroup.position.set(
        -center.x * scaleFactor,
        -box.min.y * scaleFactor + 0.08,
        -center.z * scaleFactor
      );
    }

    wrapper.add(rawGroup);
    disposables.push({ dispose: () => disposeObject3D(wrapper) });

    const colliders: THREE.Box3[] = [];
    return { group: wrapper, colliders, disposables, error: null };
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
    return { group: fallbackGroup, colliders: [], disposables, error: msg };
  }
}
