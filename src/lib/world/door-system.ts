import * as THREE from "three";
import type {
  A3JSDoorHingeSpec,
  A3JSDoorRegistration,
  A3JSDoorState,
} from "./entry-contract";

export interface A3JSDoorMetadata {
  id?: string;
  label?: string;
  open?: boolean;
  locked?: boolean;
  range?: number;
  duration?: number;
  closedRotationY?: number;
  openRotationY?: number;
  hinges?: A3JSDoorHingeSpec[];
}

function formatDoorLabel(rawName: string): string {
  return (
    rawName
      .replace(/_hinge(_[lr])?$/i, "")
      .replace(/_\d+$/, "")
      .replace(/_/g, " ")
      .trim() || "Door"
  );
}

export function createInteractiveDoor(params: {
  id: string;
  label: string;
  root: THREE.Object3D;
  hinges: A3JSDoorHingeSpec[];
  initialOpen: boolean;
  locked?: boolean;
  range?: number;
  duration?: number;
}): A3JSDoorRegistration {
  let state: A3JSDoorState = params.locked
    ? "LOCKED"
    : params.initialOpen
      ? "OPEN"
      : "CLOSED";
  const duration = Math.max(0.1, params.duration ?? 0.35);
  const speed = 4.5 / duration;

  const door: A3JSDoorRegistration = {
    id: params.id,
    label: params.label,
    root: params.root,
    hinges: params.hinges,
    get state() {
      return state;
    },
    set state(next: A3JSDoorState) {
      state = next;
    },
    interactionRange: params.range ?? 2.8,
    duration,
    enabled: true,
    get isOpen() {
      return state === "OPEN" || state === "OPENING";
    },
    get isPassable() {
      return state === "OPEN" || state === "OPENING";
    },
    getWorldPosition(out = new THREE.Vector3()) {
      const target = params.hinges[0]?.pivot ?? params.root;
      return target.getWorldPosition(out);
    },
    open() {
      if (!door.enabled || state === "LOCKED") return state;
      if (state !== "OPEN" && state !== "OPENING") state = "OPENING";
      return state;
    },
    close() {
      if (!door.enabled || state === "LOCKED") return state;
      if (state !== "CLOSED" && state !== "CLOSING") state = "CLOSING";
      return state;
    },
    toggle() {
      if (!door.enabled || state === "LOCKED") return state;
      if (state === "OPEN" || state === "OPENING") return door.close();
      return door.open();
    },
    update(dt: number) {
      const wantOpen = state === "OPEN" || state === "OPENING";
      let allSettled = true;
      for (const h of params.hinges) {
        const target = wantOpen ? h.openRotationY : h.closedRotationY;
        const diff = target - h.pivot.rotation.y;
        if (Math.abs(diff) > 0.005) {
          h.pivot.rotation.y += diff * Math.min(1, dt * speed);
          allSettled = false;
        } else {
          h.pivot.rotation.y = target;
        }
      }
      if (allSettled) {
        if (state === "OPENING") state = "OPEN";
        else if (state === "CLOSING") state = "CLOSED";
      }
    },
  };

  return door;
}

/**
 * Universally discovers interactive doors in any loaded Three.js house.
 * Supports explicit `userData.a3jsDoor` metadata and convention-based `*_hinge` pivots.
 */
export function discoverDoorsInScene(
  root: THREE.Object3D,
  existingRoots: Set<THREE.Object3D> = new Set()
): A3JSDoorRegistration[] {
  const doors: A3JSDoorRegistration[] = [];
  const handledRoots = new Set<THREE.Object3D>(existingRoots);
  const usedIds = new Set<string>();

  const uniqueId = (base: string): string => {
    let candidate = base || `DOOR_${doors.length + 1}`;
    let idx = 2;
    while (usedIds.has(candidate)) {
      candidate = `${base}_${idx++}`;
    }
    usedIds.add(candidate);
    return candidate;
  };

  // Pass 1: Explicit `userData.a3jsDoor` declarations
  root.traverse((obj) => {
    const meta = obj.userData?.a3jsDoor as A3JSDoorMetadata | boolean | undefined;
    if (!meta || typeof meta !== "object") return;
    if (handledRoots.has(obj)) return;

    const hinges: A3JSDoorHingeSpec[] =
      Array.isArray(meta.hinges) && meta.hinges.length > 0
        ? meta.hinges
        : (() => {
            const found: A3JSDoorHingeSpec[] = [];
            obj.traverse((child) => {
              if (/_hinge(_[lr])?$/i.test(child.name)) {
                const initY = child.rotation.y;
                const isOpen = meta.open ?? Math.abs(initY) > 0.2;
                found.push({
                  pivot: child,
                  closedRotationY: meta.closedRotationY ?? 0,
                  openRotationY: meta.openRotationY ?? (isOpen ? initY : Math.PI * 0.45),
                });
              }
            });
            return found;
          })();

    if (hinges.length === 0) return;
    handledRoots.add(obj);
    const initialOpen =
      meta.open ?? hinges.some((h) => Math.abs(h.pivot.rotation.y - h.closedRotationY) > 0.2);
    doors.push(
      createInteractiveDoor({
        id: uniqueId(meta.id || obj.name || "DOOR"),
        label: meta.label || formatDoorLabel(obj.name || "Door"),
        root: obj,
        hinges,
        initialOpen,
        locked: meta.locked,
        range: meta.range,
        duration: meta.duration,
      })
    );
  });

  // Pass 2: Compatibility adapter for convention-named `*_hinge` pivots
  const groupedByParent = new Map<THREE.Object3D, THREE.Object3D[]>();
  root.traverse((obj) => {
    if (/_hinge(_[lr])?$/i.test(obj.name) || obj.userData?.a3jsDoor === true) {
      const doorRoot = obj.parent ?? obj;
      if (handledRoots.has(doorRoot)) return;
      const list = groupedByParent.get(doorRoot) ?? [];
      list.push(obj);
      groupedByParent.set(doorRoot, list);
    }
  });

  for (const [doorRoot, pivots] of groupedByParent.entries()) {
    handledRoots.add(doorRoot);
    const hinges: A3JSDoorHingeSpec[] = pivots.map((pivot) => {
      const initY = pivot.rotation.y;
      const startsOpen = Math.abs(initY) > 0.2;
      return {
        pivot,
        closedRotationY: 0,
        openRotationY: startsOpen ? initY : Math.PI * 0.45,
      };
    });
    const initialOpen = hinges.some((h) => Math.abs(h.pivot.rotation.y) > 0.2);
    const baseName = doorRoot.name || pivots[0].name;
    doors.push(
      createInteractiveDoor({
        id: uniqueId(baseName),
        label: formatDoorLabel(baseName),
        root: doorRoot,
        hinges,
        initialOpen,
      })
    );
  }

  return doors;
}
