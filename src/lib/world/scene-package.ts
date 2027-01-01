export type SceneAssetType = "glb" | "gltf" | "procedural";

export type ProceduralPreset =
  | "erode-house-7-rooms"
  | "courtyard-villa"
  | "modern-studio"
  | "pavilion"
  | "custom-rooms";

export interface ScenePackageAsset {
  id: string;
  type: SceneAssetType;
  url?: string;
  proceduralPreset?: ProceduralPreset;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
}

export interface ScenePackageRoom {
  name: string;
  label?: string;
  width?: number;
  depth?: number;
  height?: number;
  offset?: [number, number, number];
}

export interface ScenePackageInteraction {
  id: string;
  type: "door" | "info" | "portal";
  label: string;
  position: [number, number, number];
  targetRoom?: string;
}

export interface A3JSScenePackage {
  schemaVersion: "1.0";
  packageVersion: string;
  projectName: string;
  dimensions: {
    width: number;
    depth: number;
    height: number;
  };
  entryPoint?: {
    x: number;
    y: number;
    z: number;
    yaw?: number;
  };
  supportsInterior: boolean;
  assets: ScenePackageAsset[];
  materials?: Record<
    string,
    {
      color: string;
      roughness?: number;
      metalness?: number;
      textureUrl?: string;
    }
  >;
  rooms?: ScenePackageRoom[];
  interactions?: ScenePackageInteraction[];
}

const ALLOWED_PRESETS = new Set<ProceduralPreset>([
  "erode-house-7-rooms",
  "courtyard-villa",
  "modern-studio",
  "pavilion",
  "custom-rooms",
]);

export function isSafeAssetUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes("..")) return false;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("javascript:") || lower.startsWith("data:") || lower.startsWith("file:")) {
    return false;
  }
  if (trimmed.startsWith("/api/world/assets/")) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    // Do not treat an arbitrary website root as a 3D model file
    return true;
  } catch {
    return false;
  }
}

export function validateScenePackage(
  input: unknown,
  plotLimits?: { width: number; depth: number; maxHeight: number }
): { ok: true; pkg: A3JSScenePackage } | { ok: false; error: string } {
  if (!input || typeof input !== "object") {
    return { ok: false, error: "Scene package must be a JSON object." };
  }
  const obj = input as Record<string, unknown>;
  if (obj.schemaVersion !== "1.0") {
    return { ok: false, error: "Unsupported schemaVersion; expected '1.0'." };
  }
  if (typeof obj.packageVersion !== "string" || !/^[a-zA-Z0-9._-]{1,32}$/.test(obj.packageVersion)) {
    return { ok: false, error: "packageVersion must be 1–32 alphanumeric/semver characters." };
  }
  if (typeof obj.projectName !== "string" || obj.projectName.trim().length < 2) {
    return { ok: false, error: "projectName is required." };
  }

  const dims = obj.dimensions as Record<string, unknown> | undefined;
  if (
    !dims ||
    typeof dims.width !== "number" ||
    typeof dims.depth !== "number" ||
    typeof dims.height !== "number" ||
    dims.width <= 0 ||
    dims.depth <= 0 ||
    dims.height <= 0
  ) {
    return { ok: false, error: "dimensions (width, depth, height > 0) are required." };
  }

  const maxW = plotLimits?.width ?? 40;
  const maxD = plotLimits?.depth ?? 40;
  const maxH = plotLimits?.maxHeight ?? 25;
  if (dims.width > maxW || dims.depth > maxD || dims.height > maxH) {
    return {
      ok: false,
      error: `House dimensions (${dims.width}x${dims.depth}x${dims.height}m) exceed plot limits (${maxW}x${maxD}x${maxH}m).`,
    };
  }

  if (!Array.isArray(obj.assets) || obj.assets.length === 0) {
    return { ok: false, error: "Scene package must include at least one asset." };
  }

  for (const rawAsset of obj.assets) {
    if (!rawAsset || typeof rawAsset !== "object") {
      return { ok: false, error: "Invalid asset entry." };
    }
    const asset = rawAsset as Record<string, unknown>;
    if (asset.type === "glb" || asset.type === "gltf") {
      if (typeof asset.url !== "string" || !isSafeAssetUrl(asset.url)) {
        return { ok: false, error: `Asset '${String(asset.id ?? "")}' has an unsafe or missing URL.` };
      }
      const lower = asset.url.toLowerCase();
      if (!lower.endsWith(".glb") && !lower.endsWith(".gltf")) {
        return {
          ok: false,
          error: `GLB/GLTF asset '${String(asset.id ?? "")}' must point to a .glb or .gltf file, not a website URL.`,
        };
      }
    } else if (asset.type === "procedural") {
      if (
        typeof asset.proceduralPreset !== "string" ||
        !ALLOWED_PRESETS.has(asset.proceduralPreset as ProceduralPreset)
      ) {
        return { ok: false, error: `Unsupported proceduralPreset '${String(asset.proceduralPreset ?? "")}'.` };
      }
    } else {
      return { ok: false, error: `Unsupported asset type '${String(asset.type ?? "")}'.` };
    }
  }

  if (obj.materials && typeof obj.materials === "object") {
    for (const [key, mat] of Object.entries(obj.materials as Record<string, unknown>)) {
      if (!mat || typeof mat !== "object") {
        return { ok: false, error: `Invalid material '${key}'.` };
      }
      const m = mat as Record<string, unknown>;
      if (typeof m.textureUrl === "string" && !isSafeAssetUrl(m.textureUrl)) {
        return { ok: false, error: `Material '${key}' has an unsafe textureUrl.` };
      }
    }
  }

  return { ok: true, pkg: obj as unknown as A3JSScenePackage };
}

export function buildDefaultHouseScenePackage(
  projectName: string,
  preset: ProceduralPreset = "erode-house-7-rooms",
  version = "1.0.0"
): A3JSScenePackage {
  const isErode = preset === "erode-house-7-rooms";
  return {
    schemaVersion: "1.0",
    packageVersion: version,
    projectName,
    dimensions: isErode ? { width: 12, depth: 14, height: 4.5 } : { width: 10, depth: 10, height: 4.2 },
    entryPoint: { x: 0, y: 0, z: 6.5, yaw: 0 },
    supportsInterior: true,
    assets: [
      {
        id: "main-house",
        type: "procedural",
        proceduralPreset: preset,
      },
    ],
    rooms: isErode
      ? [
          { name: "living-room", label: "Living Room" },
          { name: "bedroom", label: "Bedroom" },
          { name: "kitchen", label: "Kitchen" },
          { name: "next-room", label: "Next Room" },
          { name: "utility-room", label: "Utility Room" },
          { name: "bathroom", label: "Bathroom" },
          { name: "toilet", label: "Toilet" },
        ]
      : [{ name: "main-hall", label: "Main Hall" }],
    interactions: [
      {
        id: "front-door",
        type: "door",
        label: "Enter House / Inspect Interior",
        position: [0, 1.1, 6.2],
      },
    ],
  };
}
