import * as THREE from "three";

export type Vec3Tuple = [number, number, number];
export type QuatTuple = [number, number, number, number];

export interface ObjectFingerprint {
  key: string;
  name: string;
  parentName: string | null;
  type: string;
  localPosition: Vec3Tuple;
  localRotation: Vec3Tuple;
  localScale: Vec3Tuple;
  worldPosition: Vec3Tuple;
  worldQuaternion: QuatTuple;
  worldScale: Vec3Tuple;
  visible: boolean;
  geometrySignature: string | null;
  materialSignature: string | null;
  boundingBox: { min: Vec3Tuple; max: Vec3Tuple } | null;
  metadata: {
    isDoor: boolean;
    isLight: boolean;
  };
}

export interface SceneFingerprint {
  rootName: string;
  objectCount: number;
  duplicates: string[];
  objects: ObjectFingerprint[];
}

export interface TransformMismatch {
  name: string;
  parentName: string | null;
  expectedPosition: Vec3Tuple;
  actualPosition: Vec3Tuple;
  positionDelta: number;
  rotationDelta: number;
  scaleDelta: number;
}

export interface FingerprintComparison {
  isParityMatch: boolean;
  missingInActual: string[];
  extraInActual: string[];
  duplicatesInExpected: string[];
  duplicatesInActual: string[];
  transformMismatches: TransformMismatch[];
  parentMismatches: Array<{ name: string; expectedParent: string | null; actualParent: string | null }>;
  visibilityMismatches: Array<{ name: string; expectedVisible: boolean; actualVisible: boolean }>;
  geometryOrMaterialMismatches: Array<{ name: string; detail: string }>;
  boundingBoxMismatches: Array<{ name: string; delta: number }>;
}

const r = (n: number) => Math.round(n * 1e5) / 1e5;

function vec3Tuple(v: THREE.Vector3): Vec3Tuple {
  return [r(v.x), r(v.y), r(v.z)];
}

function getGeometrySignature(obj: THREE.Object3D): string | null {
  const mesh = obj as THREE.Mesh;
  if (!mesh.isMesh || !mesh.geometry) return null;
  const g = mesh.geometry;
  const posAttr = g.getAttribute("position");
  const vCount = posAttr ? posAttr.count : 0;
  const iCount = g.index ? g.index.count : 0;
  return `${g.type}:${vCount}:${iCount}`;
}

function getMaterialSignature(obj: THREE.Object3D): string | null {
  const mesh = obj as THREE.Mesh;
  if (!mesh.isMesh || !mesh.material) return null;
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return mats
    .map((m) => {
      const std = m as THREE.MeshStandardMaterial;
      const col = std.color ? std.color.getHexString() : "none";
      const rough = typeof std.roughness === "number" ? r(std.roughness) : "-";
      const metal = typeof std.metalness === "number" ? r(std.metalness) : "-";
      return `${m.type}:${col}:${rough}:${metal}:${r(m.opacity)}`;
    })
    .join("|");
}

function getHierarchyKey(obj: THREE.Object3D, root: THREE.Object3D): string {
  const parts: string[] = [];
  let cur: THREE.Object3D | null = obj;
  while (cur && cur !== root) {
    parts.push(cur.name || cur.type);
    cur = cur.parent;
  }
  return parts.reverse().join("/");
}

/**
 * Generates a deterministic canonical fingerprint for all named objects in a scene/group.
 */
export function createSceneFingerprint(root: THREE.Object3D): SceneFingerprint {
  root.updateMatrixWorld(true);
  const objects: ObjectFingerprint[] = [];
  const seenCounts = new Map<string, number>();
  const duplicates: string[] = [];

  const wp = new THREE.Vector3();
  const wq = new THREE.Quaternion();
  const ws = new THREE.Vector3();
  const box = new THREE.Box3();

  root.traverse((obj) => {
    if (obj === root || !obj.name) return;
    const baseKey = getHierarchyKey(obj, root);
    const count = (seenCounts.get(baseKey) ?? 0) + 1;
    seenCounts.set(baseKey, count);
    if (count === 2) duplicates.push(baseKey);

    obj.getWorldPosition(wp);
    obj.getWorldQuaternion(wq);
    obj.getWorldScale(ws);

    let bbox: { min: Vec3Tuple; max: Vec3Tuple } | null = null;
    box.setFromObject(obj);
    if (!box.isEmpty()) {
      bbox = { min: vec3Tuple(box.min), max: vec3Tuple(box.max) };
    }

    objects.push({
      key: count === 1 ? baseKey : `${baseKey}#${count}`,
      name: obj.name,
      parentName: obj.parent && obj.parent !== root ? obj.parent.name || null : null,
      type: obj.type,
      localPosition: [r(obj.position.x), r(obj.position.y), r(obj.position.z)],
      localRotation: [r(obj.rotation.x), r(obj.rotation.y), r(obj.rotation.z)],
      localScale: [r(obj.scale.x), r(obj.scale.y), r(obj.scale.z)],
      worldPosition: vec3Tuple(wp),
      worldQuaternion: [r(wq.x), r(wq.y), r(wq.z), r(wq.w)],
      worldScale: vec3Tuple(ws),
      visible: obj.visible,
      geometrySignature: getGeometrySignature(obj),
      materialSignature: getMaterialSignature(obj),
      boundingBox: bbox,
      metadata: {
        isDoor: /_hinge$/i.test(obj.name) || /DOOR/i.test(obj.name) || obj.userData?.a3jsDoor === true,
        isLight: Boolean((obj as THREE.Light).isLight),
      },
    });
  });

  objects.sort((a, b) => a.key.localeCompare(b.key));
  duplicates.sort();

  return {
    rootName: root.name,
    objectCount: objects.length,
    duplicates,
    objects,
  };
}

function maxDiff3(a: Vec3Tuple, b: Vec3Tuple): number {
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
}

export function compareSceneFingerprints(
  expected: SceneFingerprint,
  actual: SceneFingerprint,
  tolerance = 1e-3
): FingerprintComparison {
  const expMap = new Map(expected.objects.map((o) => [o.key, o]));
  const actMap = new Map(actual.objects.map((o) => [o.key, o]));

  const missingInActual: string[] = [];
  const extraInActual: string[] = [];
  const transformMismatches: TransformMismatch[] = [];
  const parentMismatches: Array<{ name: string; expectedParent: string | null; actualParent: string | null }> = [];
  const visibilityMismatches: Array<{ name: string; expectedVisible: boolean; actualVisible: boolean }> = [];
  const geometryOrMaterialMismatches: Array<{ name: string; detail: string }> = [];
  const boundingBoxMismatches: Array<{ name: string; delta: number }> = [];

  for (const [key, exp] of expMap) {
    const act = actMap.get(key);
    if (!act) {
      missingInActual.push(key);
      continue;
    }

    if (exp.parentName !== act.parentName) {
      parentMismatches.push({ name: key, expectedParent: exp.parentName, actualParent: act.parentName });
    }
    if (exp.visible !== act.visible) {
      visibilityMismatches.push({ name: key, expectedVisible: exp.visible, actualVisible: act.visible });
    }
    if (exp.geometrySignature !== act.geometrySignature || exp.materialSignature !== act.materialSignature) {
      geometryOrMaterialMismatches.push({
        name: key,
        detail: `geom(${exp.geometrySignature} vs ${act.geometrySignature}) mat(${exp.materialSignature} vs ${act.materialSignature})`,
      });
    }

    const posDelta = maxDiff3(exp.localPosition, act.localPosition);
    const rotDelta = maxDiff3(exp.localRotation, act.localRotation);
    const scaleDelta = maxDiff3(exp.localScale, act.localScale);
    if (posDelta > tolerance || rotDelta > tolerance || scaleDelta > tolerance) {
      transformMismatches.push({
        name: key,
        parentName: exp.parentName,
        expectedPosition: exp.localPosition,
        actualPosition: act.localPosition,
        positionDelta: r(posDelta),
        rotationDelta: r(rotDelta),
        scaleDelta: r(scaleDelta),
      });
    }

    if (exp.boundingBox && act.boundingBox) {
      const bDelta = Math.max(
        maxDiff3(exp.boundingBox.min, act.boundingBox.min),
        maxDiff3(exp.boundingBox.max, act.boundingBox.max)
      );
      if (bDelta > tolerance * 2) {
        boundingBoxMismatches.push({ name: key, delta: r(bDelta) });
      }
    }
  }

  for (const key of actMap.keys()) {
    if (!expMap.has(key)) extraInActual.push(key);
  }

  const isParityMatch =
    missingInActual.length === 0 &&
    extraInActual.length === 0 &&
    expected.duplicates.length === actual.duplicates.length &&
    transformMismatches.length === 0 &&
    parentMismatches.length === 0 &&
    visibilityMismatches.length === 0 &&
    geometryOrMaterialMismatches.length === 0 &&
    boundingBoxMismatches.length === 0;

  return {
    isParityMatch,
    missingInActual,
    extraInActual,
    duplicatesInExpected: expected.duplicates,
    duplicatesInActual: actual.duplicates,
    transformMismatches,
    parentMismatches,
    visibilityMismatches,
    geometryOrMaterialMismatches,
    boundingBoxMismatches,
  };
}
