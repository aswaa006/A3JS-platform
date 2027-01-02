import * as THREE from "three";

export interface SceneInventory {
  namedObjects: string[];
  roomRoots: string[];
  hasCharacter: boolean;
  meshCount: number;
  geometryCount: number;
  materialCount: number;
  lightCount: number;
}

export interface ParityReport {
  presentInBoth: string[];
  missingInPlatform: string[];
  intentionallyExcluded: string[];
  platformAdditions: string[];
  originalCounts: Omit<SceneInventory, "namedObjects" | "roomRoots">;
  integratedCounts: Omit<SceneInventory, "namedObjects" | "roomRoots">;
}

const KNOWN_ROOM_ROOTS = [
  "ARCHITECTURE",
  "ASSETS",
  "ENVIRONMENT_LIGHTING",
  "BEDROOM_001_ROOT",
  "KITCHEN_001_ROOT",
  "NEXT_ROOM_001_ROOT",
  "UTILITY_ROOM_001_ROOT",
  "BATHROOM_001_ROOT",
  "TOILET_ROOM_001_ROOT",
];

/**
 * Collects a deterministic inventory of named objects, room roots, meshes,
 * unique geometries, unique materials, and lights from a Three.js scene/group.
 */
export function collectSceneInventory(root: THREE.Object3D): SceneInventory {
  const namedSet = new Set<string>();
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  let meshCount = 0;
  let lightCount = 0;

  root.traverse((obj) => {
    if (obj.name && obj !== root) {
      namedSet.add(obj.name);
    }
    if ((obj as THREE.Light).isLight) {
      lightCount += 1;
    }
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      meshCount += 1;
      if (mesh.geometry) geometries.add(mesh.geometry);
      const mat = mesh.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => m && materials.add(m));
      } else if (mat) {
        materials.add(mat);
      }
    }
  });

  const namedObjects = [...namedSet].sort();
  const roomRoots = KNOWN_ROOM_ROOTS.filter((r) => namedSet.has(r));
  return {
    namedObjects,
    roomRoots,
    hasCharacter: namedSet.has("CHARACTER_001"),
    meshCount,
    geometryCount: geometries.size,
    materialCount: materials.size,
    lightCount,
  };
}

/**
 * Compares the original house inventory against the platform-integrated inventory.
 */
export function compareSceneInventories(
  original: SceneInventory,
  integrated: SceneInventory,
  expectedExclusions: string[] = []
): ParityReport {
  const origSet = new Set(original.namedObjects);
  const intSet = new Set(integrated.namedObjects);
  const exclSet = new Set(expectedExclusions);

  const presentInBoth: string[] = [];
  const missingInPlatform: string[] = [];
  const intentionallyExcluded: string[] = [];
  const platformAdditions: string[] = [];

  for (const name of original.namedObjects) {
    if (intSet.has(name)) {
      presentInBoth.push(name);
    } else if (exclSet.has(name)) {
      intentionallyExcluded.push(name);
    } else {
      missingInPlatform.push(name);
    }
  }

  for (const name of integrated.namedObjects) {
    if (!origSet.has(name)) {
      platformAdditions.push(name);
    }
  }

  return {
    presentInBoth,
    missingInPlatform,
    intentionallyExcluded,
    platformAdditions,
    originalCounts: {
      hasCharacter: original.hasCharacter,
      meshCount: original.meshCount,
      geometryCount: original.geometryCount,
      materialCount: original.materialCount,
      lightCount: original.lightCount,
    },
    integratedCounts: {
      hasCharacter: integrated.hasCharacter,
      meshCount: integrated.meshCount,
      geometryCount: integrated.geometryCount,
      materialCount: integrated.materialCount,
      lightCount: integrated.lightCount,
    },
  };
}
