"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Compass, ExternalLink, Home, MapPin, Send, Sparkles } from "lucide-react";
import type { A3JSDoorRegistration, A3JSDoorState } from "@/lib/world/entry-contract";
import type { WorldConfigRecord, WorldHouseRecord, WorldPlotRecord } from "@/lib/world/registry";
import { loadAndBuildWorldHouse } from "@/lib/world/house-builder";
import { buildHouseCollisionSet, resolveAvatarMovement, type HouseCollisionSet } from "@/lib/world/house-collision";
import { buildDefaultHouseScenePackage, type ProceduralPreset } from "@/lib/world/scene-package";
import { createCharacterModel } from "@/lib/world/avatar/createCharacterModel";
import { CharacterAnimator } from "@/lib/world/avatar/characterAnimator";

interface UserProjectOption {
  id: string;
  name: string;
  slug: string;
  visibility: string;
  status: string;
  deploymentUrl: string;
}

export function OpenWorldViewport({
  config,
  initialPlots,
  initialHouses,
  migrationReady,
  isAuthenticated,
  userProjects,
}: {
  config: WorldConfigRecord;
  initialPlots: WorldPlotRecord[];
  initialHouses: WorldHouseRecord[];
  migrationReady: boolean;
  isAuthenticated: boolean;
  userProjects: UserProjectOption[];
}) {
  const router = useRouter();
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [plots, setPlots] = useState<WorldPlotRecord[]>(initialPlots);
  const houses = initialHouses;
  const [cameraMode, setCameraMode] = useState<"third-person" | "first-person" | "orbit">("third-person");
  const cameraModeRef = useRef<"third-person" | "first-person" | "orbit">("third-person");

  const [nearbyPlot, setNearbyPlot] = useState<WorldPlotRecord | null>(null);
  const [nearbyHouse, setNearbyHouse] = useState<WorldHouseRecord | null>(null);
  const [nearbyDoor, setNearbyDoor] = useState<{ id: string; label: string; isOpen: boolean; state?: A3JSDoorState } | null>(null);
  const [selectedPlot, setSelectedPlot] = useState<WorldPlotRecord | null>(null);
  const [selectedHouse, setSelectedHouse] = useState<WorldHouseRecord | null>(null);

  // Placement request form state
  const [selectedProjectId, setSelectedProjectId] = useState(userProjects[0]?.id ?? "");
  const [preset, setPreset] = useState<ProceduralPreset>("erode-house-7-rooms");
  const [pkgVersion, setPkgVersion] = useState("1.0.0");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingScene, setLoadingScene] = useState(true);
  const [houseErrors, setHouseErrors] = useState<Record<string, string>>({});

  const nearbyPlotRef = useRef<WorldPlotRecord | null>(null);
  const nearbyHouseRef = useRef<WorldHouseRecord | null>(null);
  const nearbyDoorIdRef = useRef<string | null>(null);
  const toggleDoorByIdRef = useRef<((id: string) => void) | null>(null);

  const houseByPlotId = useMemo(() => {
    const map = new Map<string, WorldHouseRecord>();
    for (const h of houses) map.set(h.plot_id, h);
    return map;
  }, [houses]);

  useEffect(() => {
    cameraModeRef.current = cameraMode;
  }, [cameraMode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87ceeb);
    scene.fog = new THREE.Fog(0x9bd5ec, 45, 135);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.22;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(
      55,
      container.clientWidth / container.clientHeight,
      0.1,
      220
    );
    camera.position.set(config.spawn_x, 5, config.spawn_z + 10);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.maxPolarAngle = Math.PI * 0.47;
    orbit.enabled = false;

    // Lighting
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x3f6212, 0.85);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.8);
    sun.position.set(42, 65, 36);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 160;
    sun.shadow.camera.left = -65;
    sun.shadow.camera.right = 65;
    sun.shadow.camera.top = 65;
    sun.shadow.camera.bottom = -65;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.03;
    scene.add(sun);

    // Neighbourhood ground & roads
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(config.ground_width, config.ground_depth),
      new THREE.MeshStandardMaterial({ color: 0x4d7c3f, roughness: 0.95 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const roadMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88 });
    const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 });

    // Main East-West Avenue & North-South Boulevard
    const ewRoad = new THREE.Mesh(new THREE.BoxGeometry(120, 0.05, 10), roadMat);
    ewRoad.position.set(0, 0.025, 0);
    ewRoad.receiveShadow = true;
    scene.add(ewRoad);

    const nsRoad = new THREE.Mesh(new THREE.BoxGeometry(10, 0.05, 110), roadMat);
    nsRoad.position.set(0, 0.026, 0);
    nsRoad.receiveShadow = true;
    scene.add(nsRoad);

    // Sidewalks
    for (const zOff of [-6.2, 6.2]) {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(120, 0.08, 2.2), sidewalkMat);
      sw.position.set(0, 0.04, zOff);
      sw.receiveShadow = true;
      scene.add(sw);
    }

    // Stylised trees & streetlamps
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.8 });
    for (const [tx, tz] of [
      [-48, -7], [-25, -7], [25, -7], [48, -7],
      [-48, 7], [-25, 7], [25, 7], [48, 7],
    ]) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 2.2, 8), trunkMat);
      trunk.position.y = 1.1;
      trunk.castShadow = true;
      const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4, 1), leafMat);
      canopy.position.y = 2.8;
      canopy.castShadow = true;
      tree.add(trunk, canopy);
      tree.position.set(tx, 0, tz);
      scene.add(tree);
    }

    // Plot pads + houses
    const plotStatusColor: Record<string, number> = {
      available: 0x10b981,
      pending_approval: 0xf59e0b,
      approved: 0x06b6d4,
      occupied: 0x3b82f6,
      unavailable: 0x64748b,
    };

    const houseCollisionSets: HouseCollisionSet[] = [];
    const houseDisposables: Array<{ dispose: () => void }> = [];
    const houseUpdates: Array<(dt: number) => void> = [];
    const walkableSurfaces: THREE.Object3D[] = [ground];
    const groundRaycaster = new THREE.Raycaster();
    const downDir = new THREE.Vector3(0, -1, 0);
    const rayOrigin = new THREE.Vector3();
    interface DoorEntry {
      id: string;
      door: A3JSDoorRegistration;
    }
    const interactiveDoors: DoorEntry[] = [];
    const doorById = new Map<string, A3JSDoorRegistration>();

    toggleDoorByIdRef.current = (doorId: string) => {
      const entry = interactiveDoors.find((d) => d.id === doorId);
      if (!entry) return;
      entry.door.toggle();
      setNearbyDoor({
        id: entry.id,
        label: entry.door.label,
        isOpen: entry.door.isOpen,
        state: entry.door.state,
      });
    };

    for (const plot of plots) {
      const pad = new THREE.Mesh(
        new THREE.BoxGeometry(plot.width, 0.08, plot.depth),
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 })
      );
      pad.position.set(plot.pos_x, 0.04, plot.pos_z);
      pad.receiveShadow = true;
      scene.add(pad);
      walkableSurfaces.push(pad);

      const border = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(plot.width, 0.14, plot.depth)),
        new THREE.LineBasicMaterial({ color: plotStatusColor[plot.status] ?? 0x10b981 })
      );
      border.position.set(plot.pos_x, 0.08, plot.pos_z);
      scene.add(border);

      const house = houseByPlotId.get(plot.id);
      if (house) {
        void loadAndBuildWorldHouse(house, plot, { renderer, scene }).then((built) => {
          if (disposed) {
            built.disposables.forEach((d) => d.dispose());
            return;
          }
          built.group.position.set(plot.pos_x, plot.pos_y, plot.pos_z);
          built.group.rotation.y = plot.rotation_y;
          scene.add(built.group);
          built.group.updateMatrixWorld(true);
          const collisionSet = buildHouseCollisionSet(house.id, built.group, plot.pos_y + 0.08, built.doors);
          houseCollisionSets.push(collisionSet);
          houseDisposables.push(collisionSet, ...built.disposables);
          houseUpdates.push(...built.updates);

          for (const door of built.doors) {
            const fullId = `${house.id}:${door.id}`;
            interactiveDoors.push({ id: fullId, door });
            doorById.set(fullId, door);
          }

          // Discover walkable floor surfaces inside the loaded house
          built.group.traverse((obj) => {
            if (obj instanceof THREE.Mesh && /FLOOR|PLATFORM|STEP|STAIR|PORCH/i.test(obj.name)) {
              walkableSurfaces.push(obj);
            }
          });

          if (built.error) {
            const errMsg = built.error;
            setHouseErrors((prev) => ({ ...prev, [house.id]: errMsg }));
          }
        });
      }
    }

    // Playable Avatar (erhouse CHARACTER_001 model, proportions & face, white shirt)
    const PLAYER_SCALE = 1.0625; // Matches Erode House resident world scale (0.85 * 1.25)
    const player = createCharacterModel({
      castShadow: true,
      receiveShadow: true,
      shirtColor: "#f8fafc",
    });
    player.scale.setScalar(PLAYER_SCALE);
    player.position.set(config.spawn_x, 0, config.spawn_z);
    player.rotation.y = Math.PI;
    scene.add(player);

    const playerAnimator = new CharacterAnimator(player);
    const headAndNeckParts: THREE.Object3D[] = [];
    const runtimeNodes = (player.userData.sculptRuntime?.nodes ?? {}) as Record<string, THREE.Object3D | undefined>;
    for (const key of ["head", "neck"]) {
      const node = runtimeNodes[key];
      if (!node) continue;
      for (const child of node.children) {
        if (
          child instanceof THREE.Mesh ||
          (child instanceof THREE.Group && child.name !== "shoulder_l" && child.name !== "shoulder_r")
        ) {
          headAndNeckParts.push(child);
        }
      }
    }

    const keys = new Set<string>();
    let yaw = 0;
    let pitch = 0.20;
    let zoom = 2.15;
    let isDragging = false;
    let lastMouseX = 0;
    let lastMouseY = 0;
    let velY = 0;
    let grounded = true;
    let landTimer = 0;

    const normalizeAngle = (a: number) => {
      while (a > Math.PI) a -= Math.PI * 2;
      while (a < -Math.PI) a += Math.PI * 2;
      return a;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (cameraModeRef.current === "orbit") return;
      isDragging = true;
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (cameraModeRef.current === "orbit") return;
      const maxPitch = cameraModeRef.current === "first-person" ? 1.15 : 0.95;
      const minPitch = cameraModeRef.current === "first-person" ? -1.15 : -0.15;
      if (document.pointerLockElement === renderer.domElement) {
        yaw -= e.movementX * 0.0032;
        pitch = THREE.MathUtils.clamp(pitch + e.movementY * 0.0025, minPitch, maxPitch);
      } else if (isDragging) {
        const dx = e.clientX - lastMouseX;
        const dy = e.clientY - lastMouseY;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        yaw -= dx * 0.005;
        pitch = THREE.MathUtils.clamp(pitch + dy * 0.004, minPitch, maxPitch);
      }
    };
    const onPointerUp = () => {
      isDragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      if (cameraModeRef.current !== "third-person") return;
      zoom = THREE.MathUtils.clamp(zoom + e.deltaY * 0.002, 1.15, 4.2);
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    renderer.domElement.addEventListener("wheel", onWheel, { passive: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if (["INPUT", "SELECT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName)) return;
      keys.add(e.code);
      if (e.code === "KeyV") {
        setCameraMode((prev) =>
          prev === "third-person"
            ? "first-person"
            : prev === "first-person"
              ? "orbit"
              : "third-person"
        );
      }
      if (e.code === "KeyE") {
        if (nearbyDoorIdRef.current && toggleDoorByIdRef.current) {
          toggleDoorByIdRef.current(nearbyDoorIdRef.current);
        } else if (nearbyHouseRef.current) {
          setSelectedHouse(nearbyHouseRef.current);
          setSelectedPlot(null);
        } else if (nearbyPlotRef.current) {
          setSelectedPlot(nearbyPlotRef.current);
          setSelectedHouse(null);
        }
      }
      if (e.code === "Space" && grounded && cameraModeRef.current !== "orbit") {
        velY = 5.8;
        grounded = false;
        playerAnimator.transitionTo("jump", 0.08);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", onResize);

    const clock = new THREE.Clock();
    let rafId = 0;
    setLoadingScene(false);

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);

      if (cameraModeRef.current === "orbit") {
        orbit.enabled = true;
        orbit.update();
      } else {
        orbit.enabled = false;
        const turnSpeed = 2.2;
        if (keys.has("KeyQ") || keys.has("ArrowLeft")) yaw += turnSpeed * dt;
        if (keys.has("ArrowRight")) yaw -= turnSpeed * dt;

        let forward = 0;
        let strafe = 0;
        if (keys.has("KeyW") || keys.has("ArrowUp")) forward += 1;
        if (keys.has("KeyS") || keys.has("ArrowDown")) forward -= 1;
        if (keys.has("KeyA")) strafe -= 1;
        if (keys.has("KeyD")) strafe += 1;

        const isRunning = keys.has("ShiftLeft") || keys.has("ShiftRight");
        const speed = isRunning ? 3.1 : 1.45;
        const isMoving = forward !== 0 || strafe !== 0;
        if (isMoving) {
          const dir = new THREE.Vector3(
            -Math.sin(yaw) * forward + Math.cos(yaw) * strafe,
            0,
            -Math.cos(yaw) * forward - Math.sin(yaw) * strafe
          ).normalize();

          const resolved = resolveAvatarMovement(
            player.position,
            dir.x * speed * dt,
            dir.z * speed * dt,
            houseCollisionSets,
            (doorId) => doorById.get(doorId)?.isPassable ?? false,
            0.27
          );
          const halfW = config.ground_width / 2 - 2;
          const halfD = config.ground_depth / 2 - 2;
          resolved.x = THREE.MathUtils.clamp(resolved.x, -halfW, halfW);
          resolved.z = THREE.MathUtils.clamp(resolved.z, -halfD, halfD);
          player.position.x = resolved.x;
          player.position.z = resolved.z;

          if (cameraModeRef.current === "third-person") {
            const targetYaw = Math.atan2(dir.x, dir.z);
            const diff = normalizeAngle(targetYaw - player.rotation.y);
            player.rotation.y += diff * Math.min(1, dt * 11);
          }
        }

        if (cameraModeRef.current === "first-person") {
          player.rotation.y = yaw + Math.PI;
        }

        // Sample ground / plot pad / house floor height at player XZ
        rayOrigin.set(player.position.x, Math.max(0.8, player.position.y + 0.75), player.position.z);
        groundRaycaster.set(rayOrigin, downDir);
        groundRaycaster.far = 3.0;
        const groundHits = groundRaycaster.intersectObjects(walkableSurfaces, false);
        const groundY = groundHits.length > 0 ? groundHits[0].point.y : 0;

        // Jump & gravity matching erhouse CharacterController
        if (!grounded) {
          velY -= 18.0 * dt;
          player.position.y += velY * dt;
          if (player.position.y <= groundY) {
            player.position.y = groundY;
            velY = 0;
            grounded = true;
            landTimer = 0.22;
            playerAnimator.transitionTo("land", 0.06);
          }
        } else {
          player.position.y =
            Math.abs(player.position.y - groundY) < 0.005
              ? groundY
              : THREE.MathUtils.lerp(player.position.y, groundY, Math.min(1, dt * 18));
          if (landTimer > 0) landTimer -= dt;
        }

        if (grounded && landTimer <= 0) {
          if (isMoving) {
            playerAnimator.transitionTo(isRunning ? "run" : "walk", 0.14);
          } else {
            playerAnimator.transitionTo("idle", 0.18);
          }
        }
        playerAnimator.update(dt);

        if (cameraModeRef.current === "first-person") {
          for (const part of headAndNeckParts) part.visible = false;
          const horizFwdX = -Math.sin(yaw);
          const horizFwdZ = -Math.cos(yaw);
          const eyePos = new THREE.Vector3(
            player.position.x + horizFwdX * 0.13 * PLAYER_SCALE,
            player.position.y + 1.43 * PLAYER_SCALE,
            player.position.z + horizFwdZ * 0.13 * PLAYER_SCALE
          );
          camera.position.copy(eyePos);
          const lookDir = new THREE.Vector3(
            horizFwdX * Math.cos(pitch),
            -Math.sin(pitch),
            horizFwdZ * Math.cos(pitch)
          );
          camera.lookAt(eyePos.clone().add(lookDir));
        } else {
          for (const part of headAndNeckParts) part.visible = true;
          const pivotY = player.position.y + 1.21 * PLAYER_SCALE;
          const horizDist = Math.cos(pitch) * zoom;
          const vertDist = Math.sin(pitch) * zoom + 1.21 * PLAYER_SCALE;
          const camOffset = new THREE.Vector3(
            Math.sin(yaw) * horizDist,
            vertDist,
            Math.cos(yaw) * horizDist
          );
          camera.position.lerp(player.position.clone().add(camOffset), Math.min(1, dt * 14));
          camera.lookAt(player.position.x, pivotY, player.position.z);
        }
      }

      // Run house-specific lifecycle updates (e.g. resident character idle animation)
      for (const updateFn of houseUpdates) {
        updateFn(dt);
      }

      // Detect nearest interactive door
      const doorWorldPos = new THREE.Vector3();
      let closestDoor: DoorEntry | null = null;
      let bestDoorDist = Infinity;
      for (const entry of interactiveDoors) {
        if (!entry.door.enabled) continue;
        entry.door.getWorldPosition(doorWorldPos);
        const dDist = Math.hypot(player.position.x - doorWorldPos.x, player.position.z - doorWorldPos.z);
        if (dDist <= entry.door.interactionRange && dDist < bestDoorDist) {
          bestDoorDist = dDist;
          closestDoor = entry;
        }
      }

      if ((closestDoor?.id ?? null) !== nearbyDoorIdRef.current) {
        nearbyDoorIdRef.current = closestDoor?.id ?? null;
        setNearbyDoor(
          closestDoor
            ? {
                id: closestDoor.id,
                label: closestDoor.door.label,
                isOpen: closestDoor.door.isOpen,
                state: closestDoor.door.state,
              }
            : null
        );
      }

      // Proximity detection
      let closestPlot: WorldPlotRecord | null = null;
      let closestHouse: WorldHouseRecord | null = null;
      let bestDist = 11.5;

      for (const plot of plots) {
        const dist = Math.hypot(player.position.x - plot.pos_x, player.position.z - plot.pos_z);
        if (dist < bestDist) {
          bestDist = dist;
          const h = houseByPlotId.get(plot.id) ?? null;
          if (h) {
            closestHouse = h;
            closestPlot = null;
          } else {
            closestPlot = plot;
            closestHouse = null;
          }
        }
      }

      if (closestPlot?.id !== nearbyPlotRef.current?.id) {
        nearbyPlotRef.current = closestPlot;
        setNearbyPlot(closestPlot);
      }
      if (closestHouse?.id !== nearbyHouseRef.current?.id) {
        nearbyHouseRef.current = closestHouse;
        setNearbyHouse(closestHouse);
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      renderer.domElement.removeEventListener("wheel", onWheel);
      toggleDoorByIdRef.current = null;
      playerAnimator.mixer.stopAllAction();
      playerAnimator.mixer.uncacheRoot(player);
      houseDisposables.forEach((d) => d.dispose());
      envTarget.dispose();
      orbit.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [config, plots, houseByPlotId]);

  async function handleSubmitPlacement(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPlot || !selectedProjectId) return;
    setSubmitting(true);
    setError(null);
    setFeedback(null);

    const proj = userProjects.find((p) => p.id === selectedProjectId);
    const scenePackage = buildDefaultHouseScenePackage(
      proj?.name || "A3JS House",
      preset,
      pkgVersion.trim() || "1.0.0"
    );

    try {
      const res = await fetch("/api/world/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId: selectedProjectId,
          plotId: selectedPlot.id,
          deploymentUrl: proj?.deploymentUrl ?? "",
          scenePackage,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(data.error || "Failed to submit placement request.");
      } else {
        setFeedback(`Placement request submitted for ${selectedPlot.plot_code}. Awaiting admin approval.`);
        setPlots((prev) =>
          prev.map((p) =>
            p.id === selectedPlot.id ? { ...p, status: "pending_approval" } : p
          )
        );
        setSelectedPlot((prev) => (prev ? { ...prev, status: "pending_approval" } : null));
        router.refresh();
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative h-[calc(100vh-57px)] w-full overflow-hidden bg-[#090d16]">
      <div ref={mountRef} className="h-full w-full" />

      {loadingScene && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#090d16]/90 text-sm text-slate-300">
          Loading {config.name}...
        </div>
      )}

      {/* Top-Left HUD */}
      <div className="absolute left-4 top-4 z-10 w-80 rounded-xl border border-slate-800 bg-[#090d16]/90 p-4 backdrop-blur">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-sm font-semibold text-white flex items-center gap-2">
            <Compass className="h-4 w-4 text-emerald-400" />
            {config.name}
          </h1>
          <button
            type="button"
            onClick={() =>
              setCameraMode((m) =>
                m === "third-person"
                  ? "first-person"
                  : m === "first-person"
                    ? "orbit"
                    : "third-person"
              )
            }
            className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-800"
          >
            {cameraMode === "third-person"
              ? "3rd Person (V)"
              : cameraMode === "first-person"
                ? "1st Person (V)"
                : "Free Orbit (V)"}
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-slate-400">
          Drag mouse or Q/Arrows rotate · Scroll zoom · WASD move · E door/interact · V camera
        </p>
        <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-300">
          <span>Plots: {plots.length}</span>
          <span>Published Houses: {houses.length}</span>
          <span>Available: {plots.filter((p) => p.status === "available").length}</span>
        </div>
        {!migrationReady && (
          <p className="mt-2 rounded bg-amber-500/15 px-2 py-1 text-[11px] text-amber-200">
            Preview mode: apply migration 009 to enable live plot persistence.
          </p>
        )}
      </div>

      {/* Bottom Proximity Prompt */}
      {(nearbyDoor || nearbyPlot || nearbyHouse) && !selectedPlot && !selectedHouse && (
        <div className="absolute bottom-6 left-1/2 z-10 -translate-x-1/2">
          <button
            type="button"
            onClick={() => {
              if (nearbyDoor && toggleDoorByIdRef.current) {
                toggleDoorByIdRef.current(nearbyDoor.id);
              } else if (nearbyHouse) {
                setSelectedHouse(nearbyHouse);
              } else if (nearbyPlot) {
                setSelectedPlot(nearbyPlot);
              }
            }}
            className="inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-[#090d16]/95 px-5 py-2.5 text-xs font-semibold text-white shadow-lg hover:bg-slate-900"
          >
            {nearbyDoor ? (
              <>
                <Home className="h-4 w-4 text-emerald-400" />
                {nearbyDoor.state === "LOCKED"
                  ? `${nearbyDoor.label} (Locked)`
                  : `Press E to ${nearbyDoor.isOpen ? "Close" : "Open"} — ${nearbyDoor.label}`}
              </>
            ) : nearbyHouse ? (
              <>
                <Home className="h-4 w-4 text-emerald-400" />
                Press E — Inspect {nearbyHouse.title} (@{nearbyHouse.developer_username})
              </>
            ) : (
              <>
                <MapPin className="h-4 w-4 text-emerald-400" />
                Press E — Select {nearbyPlot?.plot_code} ({nearbyPlot?.status})
              </>
            )}
          </button>
        </div>
      )}

      {/* House Info Panel */}
      {selectedHouse && (
        <div className="absolute right-4 top-4 z-20 w-80 rounded-xl border border-slate-800 bg-[#090d16]/95 p-5 backdrop-blur">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">{selectedHouse.title}</h2>
              <p className="text-xs text-emerald-400">@{selectedHouse.developer_username}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedHouse(null)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-400">
            Package v{selectedHouse.scene_package_version} ·{" "}
            {selectedHouse.commit_sha ? `Commit ${selectedHouse.commit_sha.slice(0, 7)}` : "No commit pinned"}
          </p>
          {houseErrors[selectedHouse.id] && (
            <p className="mt-2 rounded bg-red-500/15 px-2.5 py-1.5 text-[11px] text-red-200">
              Runtime load issue: {houseErrors[selectedHouse.id]}
            </p>
          )}
          {selectedHouse.scene_package.rooms && selectedHouse.scene_package.rooms.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {selectedHouse.scene_package.rooms.map((r) => (
                <span
                  key={r.name}
                  className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300"
                >
                  {r.label || r.name}
                </span>
              ))}
            </div>
          )}
          <div className="mt-4 flex flex-col gap-2">
            {selectedHouse.standalone_url && (
              <a
                href={selectedHouse.standalone_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Standalone 3D House
              </a>
            )}
            <Link
              href={`/projects/${selectedHouse.project_id}`}
              className="inline-flex items-center justify-center rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
            >
              View A3JS Project Details
            </Link>
          </div>
        </div>
      )}

      {/* Plot Selection & Placement Request Panel */}
      {selectedPlot && (
        <div className="absolute right-4 top-4 z-20 w-96 rounded-xl border border-slate-800 bg-[#090d16]/95 p-5 backdrop-blur">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">
                {selectedPlot.plot_code} — {selectedPlot.label}
              </h2>
              <p className="text-xs text-slate-400">
                {selectedPlot.zone} · {selectedPlot.width}m × {selectedPlot.depth}m (max {selectedPlot.max_height}m)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedPlot(null)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>

          <p className="mt-3 text-xs text-slate-300">
            Status: <span className="font-semibold text-emerald-400">{selectedPlot.status}</span>
          </p>

          {selectedPlot.status === "available" && isAuthenticated && userProjects.length > 0 && (
            <form onSubmit={handleSubmitPlacement} className="mt-4 space-y-3 border-t border-slate-800 pt-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Select Your Project</label>
                <select
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#0d1320] px-3 py-2 text-xs text-white"
                >
                  {userProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.status})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Scene Preset</label>
                  <select
                    value={preset}
                    onChange={(e) => setPreset(e.target.value as ProceduralPreset)}
                    className="w-full rounded-lg border border-slate-700 bg-[#0d1320] px-2.5 py-2 text-xs text-white"
                  >
                    <option value="erode-house-7-rooms">7-Room House</option>
                    <option value="courtyard-villa">Courtyard Villa</option>
                    <option value="modern-studio">Modern Studio</option>
                    <option value="pavilion">Pavilion</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Package Version</label>
                  <input
                    type="text"
                    value={pkgVersion}
                    onChange={(e) => setPkgVersion(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-[#0d1320] px-2.5 py-2 text-xs text-white"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? "Submitting..." : "Request Plot Placement"}
              </button>
            </form>
          )}

          {selectedPlot.status === "available" && !isAuthenticated && (
            <p className="mt-4 text-xs text-slate-400">
              <Link href="/login" className="text-emerald-400 underline">Sign in</Link> to request this plot for your A3JS house.
            </p>
          )}

          {selectedPlot.status === "available" && isAuthenticated && userProjects.length === 0 && (
            <p className="mt-4 text-xs text-slate-400">
              Create a project in <Link href="/projects" className="text-emerald-400 underline">My Projects</Link> first.
            </p>
          )}

          {error && <p className="mt-3 text-xs text-red-300">{error}</p>}
          {feedback && (
            <p className="mt-3 flex items-center gap-1.5 text-xs text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              {feedback}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
