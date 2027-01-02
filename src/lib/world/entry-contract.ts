import type * as THREE from "three";

export interface A3JSHouseInteraction {
  id: string;
  label: string;
  position: [number, number, number];
}

export interface A3JSHouseRuntimeContext {
  THREE: typeof THREE;
  renderer?: THREE.WebGLRenderer;
  scene?: THREE.Scene;
  plot: {
    id: string;
    plotCode: string;
    width: number;
    depth: number;
    maxHeight: number;
    position: { x: number; y: number; z: number };
    rotationY: number;
  };
  registerDisposable: (resource: { dispose: () => void }) => void;
  registerUpdate?: (cb: (dt: number) => void) => void;
  addInteraction: (interaction: A3JSHouseInteraction) => void;
}

export type CreateHouseFn = (context: A3JSHouseRuntimeContext) => Promise<THREE.Group> | THREE.Group;

export interface A3JSHouseModule {
  createHouse: CreateHouseFn;
}

const ENTRY_CANDIDATES = ["a3js-world/entry.ts", "a3js-world/entry.js", "a3js-world/entry.tsx"];

export function findHouseEntryPath(
  files: Record<string, string>,
  preferredPath = "a3js-world/entry.ts"
): string | null {
  if (files[preferredPath] !== undefined) return preferredPath;
  for (const candidate of ENTRY_CANDIDATES) {
    if (files[candidate] !== undefined) return candidate;
  }
  return null;
}

export function validateHouseEntrySource(
  files: Record<string, string>,
  preferredPath = "a3js-world/entry.ts"
): { ok: true; entryPath: string } | { ok: false; error: string } {
  const entryPath = findHouseEntryPath(files, preferredPath);
  if (!entryPath) {
    return {
      ok: false,
      error: `Missing required house entry point '${preferredPath}' (expected a3js-world/entry.ts exporting createHouse(context)).`,
    };
  }

  const source = files[entryPath];
  const exportsCreateHouse =
    /export\s+(async\s+)?function\s+createHouse\b/.test(source) ||
    /export\s+(const|let)\s+createHouse\b/.test(source) ||
    /export\s*\{[^}]*\bcreateHouse\b[^}]*\}/.test(source);

  if (!exportsCreateHouse) {
    return {
      ok: false,
      error: `Entry point '${entryPath}' must export 'createHouse(context)'.`,
    };
  }

  return { ok: true, entryPath };
}
