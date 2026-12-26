// =========================================================================
// Data-Driven House Shell (Slabs, Ground, Ceiling, Terrace, Grid, Lights)
// Built strictly from PlanStructure loaded from plan_maison.json.
// =========================================================================
import * as THREE from 'three';
import type { PlanStructure } from './contracts/planSchema.ts';
import { MAT, applyBoxTileUVs, getMaterial } from './materials.ts';

function makeBoxBounds(
  x1: number,
  x2: number,
  y1: number,
  y2: number,
  z1: number,
  z2: number,
  mat: THREE.Material,
  rotX = 0,
  worldTileUV = false
): THREE.Mesh {
  const w = Math.max(0.005, Math.abs(x2 - x1));
  const h = Math.max(0.005, Math.abs(y2 - y1));
  const d = Math.max(0.005, Math.abs(z2 - z1));
  const geom = new THREE.BoxGeometry(w, h, d);
  if (worldTileUV) {
    applyBoxTileUVs(geom, w, h, d);
  }
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
  if (rotX !== 0) {
    mesh.rotation.x = rotX;
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function clearGroup(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
      child.geometry.dispose();
    }
  }
}

export interface HouseStructure {
  staticFloorsGroup: THREE.Group;
  fullOnlyGroup: THREE.Group;
  rearHouseGroup: THREE.Group;
  ceilingGroup: THREE.Group;
  terraceGardenGroup: THREE.Group;
  grid50Group: THREE.Group;
  rebuild: (structureData: PlanStructure) => void;
}

export function buildHouseStructure(
  scene: THREE.Scene,
  initialStructure: PlanStructure
): HouseStructure {
  const staticFloorsGroup = new THREE.Group();
  const fullOnlyGroup = new THREE.Group();
  const rearHouseGroup = new THREE.Group();
  const ceilingGroup = new THREE.Group();
  const terraceGardenGroup = new THREE.Group();
  const grid50Group = new THREE.Group();

  scene.add(staticFloorsGroup);
  scene.add(fullOnlyGroup);
  scene.add(rearHouseGroup);
  scene.add(ceilingGroup);
  scene.add(terraceGardenGroup);
  scene.add(grid50Group);

  const groupMap: Record<PlanStructure['slabs'][number]['group'], THREE.Group> = {
    static: staticFloorsGroup,
    rear: rearHouseGroup,
    terrace: terraceGardenGroup,
    ceiling: ceilingGroup,
    fullOnly: fullOnlyGroup,
  };

  // Tracks per-rebuild materials (ground, grid) so shared MAT.* instances are never disposed
  const ownedMaterials = new Set<THREE.Material>();

  function disposeOwnedMaterials(): void {
    for (const mat of ownedMaterials) {
      mat.dispose();
    }
    ownedMaterials.clear();
  }

  function rebuild(data: PlanStructure): void {
    clearGroup(staticFloorsGroup);
    clearGroup(fullOnlyGroup);
    clearGroup(rearHouseGroup);
    clearGroup(ceilingGroup);
    clearGroup(terraceGardenGroup);
    clearGroup(grid50Group);
    disposeOwnedMaterials();

    // Outer ground plane (offset slightly below foundations to avoid Z-fighting)
    const groundMat = new THREE.MeshStandardMaterial({
      color: data.ground.color,
      roughness: 1,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    });
    ownedMaterials.add(groundMat);
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(data.ground.size, data.ground.size),
      groundMat
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.set(data.ground.centerX, data.ground.y - 0.015, data.ground.centerZ);
    outerGround.receiveShadow = true;
    staticFloorsGroup.add(outerGround);

    // Slabs grouped by visibility layer (slight horizontal inset prevents coplanar Z-fighting with outer walls)
    const SLAB_INSET = 0.008;
    for (const slab of data.slabs) {
      const targetGroup = groupMap[slab.group];
      const mat = getMaterial(slab.material);
      let x1 = slab.x1;
      let x2 = slab.x2;
      let z1 = slab.z1;
      let z2 = slab.z2;
      if (slab.group === 'static' || slab.group === 'rear' || slab.group === 'terrace') {
        const minX = Math.min(x1, x2);
        const maxX = Math.max(x1, x2);
        const minZ = Math.min(z1, z2);
        const maxZ = Math.max(z1, z2);
        if (maxX - minX > SLAB_INSET * 4) {
          x1 = minX + SLAB_INSET;
          x2 = maxX - SLAB_INSET;
        }
        if (maxZ - minZ > SLAB_INSET * 4) {
          z1 = minZ + SLAB_INSET;
          z2 = maxZ - SLAB_INSET;
        }
      }
      const mesh = makeBoxBounds(
        x1,
        x2,
        slab.y1,
        slab.y2,
        z1,
        z2,
        mat,
        slab.rotX ?? 0,
        slab.material === 'floorTile'
      );
      if (slab.id) mesh.name = slab.id;
      targetGroup.add(mesh);
    }

    // Pendant lights attached to ceiling group
    for (const light of data.pendantLights) {
      const ceilY = light.ceilingY ?? 2.5;
      const cord = new THREE.Mesh(
        new THREE.CylinderGeometry(0.008, 0.008, 0.38, 8),
        MAT.blackMetal
      );
      cord.position.set(light.x, ceilY - 0.19, light.z);
      ceilingGroup.add(cord);

      const shade = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.12, 0.16, 10, 1, true),
        MAT.blackMetal
      );
      shade.position.set(light.x, ceilY - 0.4, light.z);
      ceilingGroup.add(shade);
    }

    // Reference grid
    const pts: number[] = [];
    const { minX, maxX, minZ, maxZ, step, y } = data.grid;
    for (let x = minX; x <= maxX + 1e-6; x += step) {
      pts.push(x, y, minZ, x, y, maxZ);
    }
    for (let z = minZ; z <= maxZ + 1e-6; z += step) {
      pts.push(minX, y, z, maxX, y, z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const gridMat = new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.34 });
    ownedMaterials.add(gridMat);
    grid50Group.add(new THREE.LineSegments(geo, gridMat));
  }

  fullOnlyGroup.visible = false;
  ceilingGroup.visible = false;
  grid50Group.visible = false;

  rebuild(initialStructure);

  return {
    staticFloorsGroup,
    fullOnlyGroup,
    rearHouseGroup,
    ceilingGroup,
    terraceGardenGroup,
    grid50Group,
    rebuild,
  };
}
