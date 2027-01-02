# A3JS Open World — Universal House Entry Contract & Developer Guide

## 1. Overview

Any A3JS developer can publish their procedural Three.js house from GitHub directly into the shared **A3JS Open World** (`/world`) without GLB/GLTF conversion or iframes.

## 2. Required Entry Point (`a3js-world/entry.ts`)

Add `a3js-world/entry.ts` to the root of your repository:

```ts
import type * as THREE from "three";
import type { A3JSHouseRuntimeContext } from "./types"; // or inline interface
import { createMyHouse } from "../scene/my-house";

export async function createHouse(context: A3JSHouseRuntimeContext): Promise<THREE.Group> {
  const { THREE } = context;
  const house = new THREE.Group();
  house.name = "MY_HOUSE_ROOT";

  const built = createMyHouse();
  house.add(built);

  return house;
}
```

### Runtime Context Interface

```ts
export interface A3JSHouseRuntimeContext {
  THREE: typeof THREE;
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
  addInteraction: (interaction: {
    id: string;
    label: string;
    position: [number, number, number];
  }) => void;
}
```

## 3. Supported Imports & Security Boundary

- **Allowed:** `"three"` (automatically bound to the shared Open World `THREE` runtime) and local relative/aliased TypeScript/JavaScript/JSON modules inside your repository.
- **Disallowed:** Arbitrary external npm packages, path traversal (`..` escaping repo root), or non-source binaries.
- **Security Boundary:** Untrusted developer source is never executed on the Next.js server; `esbuild` bundles the module statically in memory. In the browser, each house executes inside an isolated `try/catch` with independent resource disposal, while sharing the browser realm.

## 4. Publishing, Updates & Rollback Workflow

1. Connect GitHub and link your repository + branch on `/projects/[id]`.
2. Visit `/world`, select an available plot, and submit a **Placement Request**.
3. Wait for an administrator to **Approve** your plot on `/admin/world`.
4. Click **Push to World** on `/projects/[id]` — A3JS fetches the exact GitHub commit SHA, bundles `a3js-world/entry.ts`, stores the module, and renders your house on its plot.
5. Pushing new commits to GitHub never overwrites the live world automatically; click **Sync / Push Update** when ready, or **Rollback** to restore the previous working commit.
