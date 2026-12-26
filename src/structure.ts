// =========================================================================
// Data-Driven House Shell (Slabs, Ground, Ceiling, Terrace, Grid, Lights)
// Built strictly from PlanStructure loaded from plan_maison.json.
// =========================================================================
import * as THREE from 'three';
import type { PlanStructure } from './contracts/planSchema.ts';
import { applyBoxTileUVs, getMaterial } from './materials.ts';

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

function makeExtrudedWallXY(
  pts: ReadonlyArray<readonly [number, number]>,
  z1: number,
  z2: number,
  mat: THREE.Material
): THREE.Mesh {
  const shape = new THREE.Shape();
  pts.forEach(([x, y], idx) => {
    if (idx === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  });
  shape.closePath();

  const minZ = Math.min(z1, z2);
  const depth = Math.max(0.005, Math.abs(z2 - z1));
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
  });
  geom.translate(0, 0, minZ);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeSlopedRoofTrim(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  z1: number,
  z2: number,
  thickness: number,
  mat: THREE.Material
): THREE.Mesh {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.max(0.01, Math.hypot(dx, dy));
  const depth = Math.max(0.005, Math.abs(z2 - z1));
  const geom = new THREE.BoxGeometry(len, thickness, depth);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
  mesh.rotation.z = Math.atan2(dy, dx);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function buildFullFacadeExtensions(
  data: PlanStructure,
  fullOnlyGroup: THREE.Group,
  fullOnlyRearGroup: THREE.Group
): void {
  if (!data.slabs.some((s) => s.id === 'ceil_living')) return;

  const wallMat = getMaterial('wallExt');
  const trimMat = getMaterial('terracotta');
  const chimneyMat = getMaterial('wallRear');
  const capMat = getMaterial('concreteBlock');

  // Façade Ouest (z = -0.35 .. 0.00) : rampant bas SàM + pignon haut Salon + cheminée
  fullOnlyGroup.add(
    makeExtrudedWallXY(
      [
        [0, 2.5],
        [4.1, 2.5],
        [4.1, 3.35],
      ],
      -0.35,
      0.0,
      wallMat
    )
  );
  fullOnlyGroup.add(makeSlopedRoofTrim(-0.1, 2.48, 4.12, 3.37, -0.37, 0.08, 0.07, trimMat));

  fullOnlyGroup.add(
    makeExtrudedWallXY(
      [
        [4.1, 2.5],
        [9.4, 2.5],
        [9.4, 3.15],
        [4.95, 4.35],
        [4.1, 3.9],
      ],
      -0.35,
      0.0,
      wallMat
    )
  );
  fullOnlyGroup.add(makeSlopedRoofTrim(4.02, 3.86, 4.95, 4.37, -0.37, 0.08, 0.07, trimMat));
  fullOnlyGroup.add(makeSlopedRoofTrim(4.95, 4.37, 9.5, 3.12, -0.37, 0.08, 0.07, trimMat));

  // Souche de cheminée discrète au faîtage
  fullOnlyGroup.add(makeBoxBounds(4.72, 5.18, 4.25, 4.92, -0.78, -0.32, chimneyMat));
  fullOnlyGroup.add(makeBoxBounds(4.66, 5.24, 4.92, 5.02, -0.84, -0.26, capMat));

  // Façade Sud (x = 9.00 .. 9.40) : avant Salon/Bureau + arrière nuit
  fullOnlyGroup.add(makeBoxBounds(9.0, 9.4, 2.5, 3.15, -6.35, 0.0, wallMat));
  fullOnlyGroup.add(makeBoxBounds(9.0, 9.48, 3.12, 3.2, -6.35, 0.06, trimMat));

  fullOnlyRearGroup.add(makeBoxBounds(9.0, 9.4, 2.5, 3.4, -15.45, -6.35, wallMat));
  fullOnlyRearGroup.add(makeBoxBounds(9.0, 9.48, 3.37, 3.45, -15.47, -6.35, trimMat));

  // Façade Nord (-X) : Cuisine, Entrée/WC/SDB, Ch. Parentale
  fullOnlyGroup.add(makeBoxBounds(0.0, 0.35, 2.5, 2.95, -6.35, -3.25, wallMat));
  fullOnlyGroup.add(makeBoxBounds(-0.08, 0.35, 2.92, 3.0, -6.37, -3.25, trimMat));

  fullOnlyRearGroup.add(makeBoxBounds(2.0, 2.35, 2.5, 2.95, -11.5, -6.35, wallMat));
  fullOnlyRearGroup.add(makeBoxBounds(1.92, 2.35, 2.92, 3.0, -11.5, -6.35, trimMat));

  fullOnlyRearGroup.add(makeBoxBounds(0.75, 1.15, 2.5, 2.95, -15.45, -11.5, wallMat));
  fullOnlyRearGroup.add(makeBoxBounds(0.67, 1.15, 2.92, 3.0, -15.47, -11.5, trimMat));

  // Façade Est arrière (z = -15.45 .. -15.05) : pignon arrière partie nuit
  fullOnlyRearGroup.add(
    makeExtrudedWallXY(
      [
        [0.75, 2.5],
        [9.4, 2.5],
        [9.4, 3.4],
        [4.95, 4.35],
        [0.75, 2.95],
      ],
      -15.45,
      -15.05,
      wallMat
    )
  );
  fullOnlyRearGroup.add(makeSlopedRoofTrim(0.67, 2.93, 4.95, 4.37, -15.53, -15.05, 0.07, trimMat));
  fullOnlyRearGroup.add(makeSlopedRoofTrim(4.95, 4.37, 9.48, 3.38, -15.53, -15.05, 0.07, trimMat));
}

function clearGroup(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    if (child instanceof THREE.Group) {
      clearGroup(child);
    } else if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
      child.geometry.dispose();
    }
  }
}

export interface HouseStructure {
  staticFloorsGroup: THREE.Group;
  fullOnlyGroup: THREE.Group;
  fullOnlyRearGroup: THREE.Group;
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
  const fullOnlyRearGroup = new THREE.Group();
  const rearHouseGroup = new THREE.Group();
  const ceilingGroup = new THREE.Group();
  const terraceGardenGroup = new THREE.Group();
  const grid50Group = new THREE.Group();

  scene.add(staticFloorsGroup);
  scene.add(fullOnlyGroup);
  scene.add(fullOnlyRearGroup);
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
    clearGroup(fullOnlyRearGroup);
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

    buildFullFacadeExtensions(data, fullOnlyGroup, fullOnlyRearGroup);
  }

  fullOnlyGroup.visible = false;
  fullOnlyRearGroup.visible = false;
  ceilingGroup.visible = false;
  grid50Group.visible = false;

  rebuild(initialStructure);

  return {
    staticFloorsGroup,
    fullOnlyGroup,
    fullOnlyRearGroup,
    rearHouseGroup,
    ceilingGroup,
    terraceGardenGroup,
    grid50Group,
    rebuild,
  };
}
