import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { A3JSScenePackage } from "./scene-package";

export interface BuiltWorldHouse {
  group: THREE.Group;
  colliders: THREE.Box3[];
}

function buildProceduralPresetHouse(pkg: A3JSScenePackage): THREE.Group {
  const root = new THREE.Group();
  const preset = pkg.assets.find((a) => a.type === "procedural")?.proceduralPreset ?? "modern-studio";

  const w = Math.min(pkg.dimensions.width, 14);
  const d = Math.min(pkg.dimensions.depth, 14);
  const h = Math.min(pkg.dimensions.height, 6);

  const isErode = preset === "erode-house-7-rooms";
  const wallColor = isErode ? 0xf2d9dc : preset === "courtyard-villa" ? 0xf5ebe0 : 0xe2e8f0;
  const trimColor = isErode ? 0x6ba368 : preset === "modern-studio" ? 0x0f172a : 0x7c2d12;
  const floorColor = isErode ? 0x57534e : 0x94a3b8;

  const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: trimColor, roughness: 0.65 });
  const floorMat = new THREE.MeshStandardMaterial({ color: floorColor, roughness: 0.75 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    roughness: 0.15,
    metalness: 0.2,
    transparent: true,
    opacity: 0.65,
  });

  // Base plinth / floor slab
  const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.24, d), floorMat);
  slab.position.y = 0.12;
  slab.receiveShadow = true;
  slab.castShadow = true;
  root.add(slab);

  const wallT = 0.22;
  const wallH = h - 0.5;

  // Back wall
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, wallT), wallMat);
  backWall.position.set(0, 0.24 + wallH / 2, -d / 2 + wallT / 2);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  root.add(backWall);

  // Left & Right walls
  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, d), wallMat);
  leftWall.position.set(-w / 2 + wallT / 2, 0.24 + wallH / 2, 0);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  root.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, d), wallMat);
  rightWall.position.set(w / 2 - wallT / 2, 0.24 + wallH / 2, 0);
  rightWall.castShadow = true;
  rightWall.receiveShadow = true;
  root.add(rightWall);

  // Front wall with walkable 1.8m central doorway opening
  const doorW = 1.8;
  const sideW = Math.max(1, (w - doorW) / 2);
  const frontLeft = new THREE.Mesh(new THREE.BoxGeometry(sideW, wallH, wallT), wallMat);
  frontLeft.position.set(-w / 2 + sideW / 2, 0.24 + wallH / 2, d / 2 - wallT / 2);
  frontLeft.castShadow = true;
  root.add(frontLeft);

  const frontRight = new THREE.Mesh(new THREE.BoxGeometry(sideW, wallH, wallT), wallMat);
  frontRight.position.set(w / 2 - sideW / 2, 0.24 + wallH / 2, d / 2 - wallT / 2);
  frontRight.castShadow = true;
  root.add(frontRight);

  const lintelH = Math.max(0.5, wallH - 2.3);
  const frontLintel = new THREE.Mesh(new THREE.BoxGeometry(doorW, lintelH, wallT), wallMat);
  frontLintel.position.set(0, 0.24 + 2.3 + lintelH / 2, d / 2 - wallT / 2);
  root.add(frontLintel);

  // Door frame & slightly open door leaf
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.16, 2.3, 0.08), trimMat);
  doorFrame.position.set(0, 0.24 + 1.15, d / 2 - wallT / 2);
  // Leave doorway visually open with angled door leaf
  doorFrame.visible = false;
  root.add(doorFrame);

  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.2, 0.07), trimMat);
  doorLeaf.position.set(-doorW / 2 + 0.1, 0.24 + 1.1, d / 2 - 0.55);
  doorLeaf.rotation.y = Math.PI * 0.35;
  doorLeaf.castShadow = true;
  root.add(doorLeaf);

  // Windows
  for (const xPos of [-w * 0.3, w * 0.3]) {
    const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.2, 0.12), trimMat);
    winFrame.position.set(xPos, 0.24 + 1.7, d / 2 - wallT / 2);
    root.add(winFrame);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.0, 0.14), glassMat);
    glass.position.copy(winFrame.position);
    root.add(glass);
  }

  // Interior partition walls (for multi-room exploration feel)
  if (isErode) {
    const innerDiv = new THREE.Mesh(new THREE.BoxGeometry(wallT * 0.7, wallH * 0.9, d * 0.55), wallMat);
    innerDiv.position.set(-w * 0.12, 0.24 + (wallH * 0.9) / 2, -d * 0.18);
    root.add(innerDiv);

    const bed = new THREE.Mesh(
      new THREE.BoxGeometry(2.0, 0.55, 2.4),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.7 })
    );
    bed.position.set(w * 0.24, 0.52, -d * 0.22);
    root.add(bed);

    const table = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.75, 0.9),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.6 })
    );
    table.position.set(-w * 0.25, 0.62, 0.6);
    root.add(table);
  }

  // Roof + parapet
  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.24, d + 0.4), roofMat);
  roof.position.y = 0.24 + wallH + 0.12;
  roof.castShadow = true;
  roof.receiveShadow = true;
  root.add(roof);

  // Warm interior light
  const interiorLight = new THREE.PointLight(0xffedd5, 2.5, 12);
  interiorLight.position.set(0, 0.24 + wallH - 0.5, 0);
  root.add(interiorLight);

  return root;
}

export async function buildWorldHouseFromPackage(
  pkg: A3JSScenePackage
): Promise<BuiltWorldHouse> {
  const group = new THREE.Group();
  const glbAsset = pkg.assets.find((a) => (a.type === "glb" || a.type === "gltf") && a.url);

  if (glbAsset?.url) {
    try {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(glbAsset.url);
      gltf.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      group.add(gltf.scene);
    } catch {
      // Fallback to procedural representation if external GLB fails CORS/network
      group.add(buildProceduralPresetHouse(pkg));
    }
  } else {
    group.add(buildProceduralPresetHouse(pkg));
  }

  // Compute outer wall colliders (leaving front entrance open when supportsInterior is true)
  const colliders: THREE.Box3[] = [];
  group.updateMatrixWorld(true);
  if (!pkg.supportsInterior) {
    colliders.push(new THREE.Box3().setFromObject(group));
  }

  return { group, colliders };
}
