import * as THREE from "three";
import type { A3JSDoorRegistration } from "./entry-contract";

export interface ObbCollider {
  kind: "obb";
  name: string;
  doorId: string | null;
  aabb: THREE.Box3;
  cx: number;
  cz: number;
  ux: number;
  uz: number;
  vx: number;
  vz: number;
  hx: number;
  hz: number;
}

export interface WallTri {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  cx: number;
  cz: number;
}

export interface TriMeshCollider {
  kind: "trimesh";
  name: string;
  doorId: string | null;
  aabb: THREE.Box3;
  tris: WallTri[];
}

export type HouseCollider = ObbCollider | TriMeshCollider;

export interface HouseCollisionSet {
  houseId: string;
  colliders: HouseCollider[];
  houseAabb: THREE.Box3;
  dispose: () => void;
}

const EXCLUDED_NAME_RE =
  /^(FLOOR|.*_FLOOR|CEILING|.*_CEILING|CEILING_FAN|BED_CEILING_FAN|.*_LIGHT|.*_BULB|CLOCK|CALENDAR|MEDALS|ELEC_BOX|AC_UNIT|AC_STABILIZER|BED_CURTAINS|CLOTHES_LINE|TOWEL_ROD|FLOOR_MAT|TOILET_PLATFORM|CHARACTER_001|BEDSHEET|PILLOW|FOLDED_BLANKET|WATER_PURIFIER|DISH_RACK|DISPLAY_NICHE|MIRROR_001|CLOTHES_RACK|HANGING_CLOTHES|UPPER_LEDGE_ITEMS|WALL_ACCESSORIES|REMOTE_001|BOTTLE_YELLOW_001|LAPTOP_001|TV_CRT_001|CRT_TV_001|PRESSURE_COOKER|MIXER|STEEL_CANISTERS|SPICE_JARS|TOILETRY_CONTAINERS|TOILET_BOTTLES)/i;

function getAncestorInfo(
  obj: THREE.Object3D,
  stopAt: THREE.Object3D,
  pivotToDoorId?: Map<THREE.Object3D, string>
): {
  excluded: boolean;
  doorId: string | null;
  visible: boolean;
} {
  let cur: THREE.Object3D | null = obj;
  let doorId: string | null = null;
  while (cur && cur !== stopAt) {
    if (!cur.visible) return { excluded: true, doorId: null, visible: false };
    if (cur.name && EXCLUDED_NAME_RE.test(cur.name)) {
      return { excluded: true, doorId: null, visible: true };
    }
    if (!doorId && pivotToDoorId?.has(cur)) {
      doorId = pivotToDoorId.get(cur) ?? null;
    }
    if (!doorId && (/_hinge(_[lr])?$/i.test(cur.name) || cur.userData?.a3jsDoor === true)) {
      doorId = cur.parent?.name || cur.name || "door";
    }
    cur = cur.parent;
  }
  return { excluded: false, doorId, visible: true };
}

function closestPointOnSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): [number, number] {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-10) return [ax, az];
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  return [ax + t * abx, az + t * abz];
}

function pointInTriangle2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number
): boolean {
  const v0x = cx - ax;
  const v0z = cz - az;
  const v1x = bx - ax;
  const v1z = bz - az;
  const v2x = px - ax;
  const v2z = pz - az;
  const dot00 = v0x * v0x + v0z * v0z;
  const dot01 = v0x * v1x + v0z * v1z;
  const dot02 = v0x * v2x + v0z * v2z;
  const dot11 = v1x * v1x + v1z * v1z;
  const dot12 = v1x * v2x + v1z * v2z;
  const invDenom = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(invDenom) < 1e-12) return false;
  const u = (dot11 * dot02 - dot01 * dot12) / invDenom;
  const v = (dot00 * dot12 - dot01 * dot02) / invDenom;
  return u >= 0 && v >= 0 && u + v <= 1;
}

function extractWallTriangles(
  mesh: THREE.Mesh,
  minWalkY: number,
  maxWalkY: number
): WallTri[] {
  const geom = mesh.geometry;
  const posAttr = geom.getAttribute("position");
  if (!posAttr) return [];

  const index = geom.index;
  const triCount = index ? index.count / 3 : posAttr.count / 3;
  const tris: WallTri[] = [];

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let i = 0; i < triCount; i++) {
    const i0 = index ? index.getX(i * 3) : i * 3;
    const i1 = index ? index.getX(i * 3 + 1) : i * 3 + 1;
    const i2 = index ? index.getX(i * 3 + 2) : i * 3 + 2;

    vA.fromBufferAttribute(posAttr, i0).applyMatrix4(mesh.matrixWorld);
    vB.fromBufferAttribute(posAttr, i1).applyMatrix4(mesh.matrixWorld);
    vC.fromBufferAttribute(posAttr, i2).applyMatrix4(mesh.matrixWorld);

    const triMinY = Math.min(vA.y, vB.y, vC.y);
    const triMaxY = Math.max(vA.y, vB.y, vC.y);
    if (triMaxY <= minWalkY || triMinY >= maxWalkY) continue;

    ab.subVectors(vB, vA);
    ac.subVectors(vC, vA);
    normal.crossVectors(ab, ac);
    const len = normal.length();
    if (len < 1e-8) continue;
    normal.divideScalar(len);

    // Skip horizontal caps (floors/ceilings/ledges); keep vertical/sloped walls
    if (Math.abs(normal.y) > 0.72) continue;

    tris.push({
      ax: vA.x,
      az: vA.z,
      bx: vB.x,
      bz: vB.z,
      cx: vC.x,
      cz: vC.z,
    });
  }

  return tris;
}

function buildObbFromMesh(
  mesh: THREE.Mesh,
  name: string,
  doorId: string | null,
  aabb: THREE.Box3
): ObbCollider | null {
  const geom = mesh.geometry;
  if (!geom.boundingBox) geom.computeBoundingBox();
  const localBox = geom.boundingBox;
  if (!localBox || localBox.isEmpty()) return null;

  const localCenter = new THREE.Vector3();
  const localSize = new THREE.Vector3();
  localBox.getCenter(localCenter);
  localBox.getSize(localSize);

  const worldCenter = localCenter.clone().applyMatrix4(mesh.matrixWorld);
  const e = mesh.matrixWorld.elements;
  const axisX = new THREE.Vector3(e[0], e[1], e[2]);
  const axisZ = new THREE.Vector3(e[8], e[9], e[10]);
  const sx = axisX.length();
  const sz = axisZ.length();
  if (sx < 1e-6 || sz < 1e-6) return null;

  const hx = (localSize.x * sx) * 0.5;
  const hz = (localSize.z * sz) * 0.5;
  const uLen = Math.hypot(axisX.x, axisX.z) || 1;
  const vLen = Math.hypot(axisZ.x, axisZ.z) || 1;

  return {
    kind: "obb",
    name,
    doorId,
    aabb,
    cx: worldCenter.x,
    cz: worldCenter.z,
    ux: axisX.x / uLen,
    uz: axisX.z / uLen,
    vx: axisZ.x / vLen,
    vz: axisZ.z / vLen,
    hx,
    hz,
  };
}

/**
 * Generates cached per-mesh collision structures (triangle-mesh for holed walls/arches,
 * OBB for furniture & doors) directly from the loaded, plot-transformed house scene.
 */
export function buildHouseCollisionSet(
  houseId: string,
  root: THREE.Object3D,
  groundY = 0.08,
  doors: A3JSDoorRegistration[] = []
): HouseCollisionSet {
  root.updateMatrixWorld(true);
  const colliders: HouseCollider[] = [];
  const houseAabb = new THREE.Box3().setFromObject(root);
  const minWalkY = groundY + 0.14;
  const maxWalkY = groundY + 1.55;

  const pivotToDoorId = new Map<THREE.Object3D, string>();
  for (const door of doors) {
    for (const h of door.hinges) {
      pivotToDoorId.set(h.pivot, door.id);
    }
  }

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const { excluded, doorId } = getAncestorInfo(mesh, root, pivotToDoorId);
    if (excluded) return;

    const aabb = new THREE.Box3().setFromObject(mesh);
    if (aabb.isEmpty()) return;
    if (aabb.max.y <= minWalkY || aabb.min.y >= maxWalkY) return;

    const size = new THREE.Vector3();
    aabb.getSize(size);
    if (size.x < 0.08 && size.z < 0.08 && size.y < 0.25) return;

    // Skip thin transparent glass panes inside windows so only frames/sills block
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (mat && mat.transparent && mat.opacity < 0.65 && Math.min(size.x, size.z) < 0.05) {
      return;
    }

    const name = mesh.name || mesh.parent?.name || "mesh";
    const isComplexWall =
      mesh.geometry.type === "ExtrudeGeometry" ||
      (/WALL|ARCH|COUNTER|SHELF|SHELVES/i.test(name) && mesh.geometry.type !== "BoxGeometry");

    if (isComplexWall) {
      const tris = extractWallTriangles(mesh, minWalkY, groundY + 1.85);
      if (tris.length > 0) {
        colliders.push({
          kind: "trimesh",
          name,
          doorId: doorId ? `${houseId}:${doorId}` : null,
          aabb,
          tris,
        });
      }
      return;
    }

    const obb = buildObbFromMesh(mesh, name, doorId ? `${houseId}:${doorId}` : null, aabb);
    if (obb) {
      colliders.push(obb);
    }
  });

  return {
    houseId,
    colliders,
    houseAabb,
    dispose: () => {
      colliders.length = 0;
    },
  };
}

function pushOutFromObb(
  pos: THREE.Vector3,
  obb: ObbCollider,
  radius: number
) {
  const dx = pos.x - obb.cx;
  const dz = pos.z - obb.cz;
  const lu = dx * obb.ux + dz * obb.uz;
  const lv = dx * obb.vx + dz * obb.vz;

  const cu = Math.max(-obb.hx, Math.min(obb.hx, lu));
  const cv = Math.max(-obb.hz, Math.min(obb.hz, lv));

  const closestX = obb.cx + cu * obb.ux + cv * obb.vx;
  const closestZ = obb.cz + cu * obb.uz + cv * obb.vz;

  const rx = pos.x - closestX;
  const rz = pos.z - closestZ;
  const distSq = rx * rx + rz * rz;

  if (distSq >= radius * radius) return;

  if (distSq > 1e-10) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    pos.x += (rx / dist) * push;
    pos.z += (rz / dist) * push;
  } else {
    // Center is inside OBB: push out along shallowest axis
    const penU = obb.hx - Math.abs(lu);
    const penV = obb.hz - Math.abs(lv);
    if (penU < penV) {
      const sign = lu >= 0 ? 1 : -1;
      const push = penU + radius;
      pos.x += obb.ux * sign * push;
      pos.z += obb.uz * sign * push;
    } else {
      const sign = lv >= 0 ? 1 : -1;
      const push = penV + radius;
      pos.x += obb.vx * sign * push;
      pos.z += obb.vz * sign * push;
    }
  }
}

function pushOutFromTriangle(
  pos: THREE.Vector3,
  tri: WallTri,
  radius: number
) {
  const rSq = radius * radius;
  const [p1x, p1z] = closestPointOnSegment2D(pos.x, pos.z, tri.ax, tri.az, tri.bx, tri.bz);
  const [p2x, p2z] = closestPointOnSegment2D(pos.x, pos.z, tri.bx, tri.bz, tri.cx, tri.cz);
  const [p3x, p3z] = closestPointOnSegment2D(pos.x, pos.z, tri.cx, tri.cz, tri.ax, tri.az);

  let bestX = p1x;
  let bestZ = p1z;
  let bestDSq = (pos.x - p1x) ** 2 + (pos.z - p1z) ** 2;

  const d2Sq = (pos.x - p2x) ** 2 + (pos.z - p2z) ** 2;
  if (d2Sq < bestDSq) {
    bestDSq = d2Sq;
    bestX = p2x;
    bestZ = p2z;
  }

  const d3Sq = (pos.x - p3x) ** 2 + (pos.z - p3z) ** 2;
  if (d3Sq < bestDSq) {
    bestDSq = d3Sq;
    bestX = p3x;
    bestZ = p3z;
  }

  if (bestDSq >= rSq && !pointInTriangle2D(pos.x, pos.z, tri.ax, tri.az, tri.bx, tri.bz, tri.cx, tri.cz)) {
    return;
  }

  if (bestDSq > 1e-10) {
    const dist = Math.sqrt(bestDSq);
    const push = radius - dist;
    pos.x += ((pos.x - bestX) / dist) * push;
    pos.z += ((pos.z - bestZ) / dist) * push;
  }
}

/**
 * Resolves avatar movement against all loaded houses with sub-stepping (anti-tunneling),
 * smooth wall sliding, corner navigation, and dynamic open/closed door support.
 */
export function resolveAvatarMovement(
  currentPos: THREE.Vector3,
  deltaX: number,
  deltaZ: number,
  collisionSets: HouseCollisionSet[],
  isDoorOpen: (doorId: string) => boolean,
  radius = 0.26
): THREE.Vector3 {
  const result = currentPos.clone();
  const totalDist = Math.hypot(deltaX, deltaZ);
  if (totalDist < 1e-7) return result;

  const maxStep = 0.09;
  const steps = Math.max(1, Math.ceil(totalDist / maxStep));
  const stepX = deltaX / steps;
  const stepZ = deltaZ / steps;

  for (let s = 0; s < steps; s++) {
    result.x += stepX;
    result.z += stepZ;

    for (let iter = 0; iter < 3; iter++) {
      for (const set of collisionSets) {
        if (
          result.x + radius < set.houseAabb.min.x ||
          result.x - radius > set.houseAabb.max.x ||
          result.z + radius < set.houseAabb.min.z ||
          result.z - radius > set.houseAabb.max.z
        ) {
          continue;
        }

        for (const col of set.colliders) {
          if (col.doorId && isDoorOpen(col.doorId)) continue;
          if (
            result.x + radius < col.aabb.min.x ||
            result.x - radius > col.aabb.max.x ||
            result.z + radius < col.aabb.min.z ||
            result.z - radius > col.aabb.max.z
          ) {
            continue;
          }

          if (col.kind === "obb") {
            pushOutFromObb(result, col, radius);
          } else {
            for (const tri of col.tris) {
              pushOutFromTriangle(result, tri, radius);
            }
          }
        }
      }
    }
  }

  return result;
}
