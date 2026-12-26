// =========================================================================
// Modular Furniture, Bathroom, WC, Bedroom, Outdoor & Architecture Catalog
// Every buildMesh(w, h, d, primaryMat, MAT) returns a THREE.Group centered
// at (X=0, Z=0) spanning [-w/2..+w/2, 0..h, -d/2..+d/2].
// Front of furniture faces +Z by convention.
// =========================================================================
import * as THREE from 'three';
import type { PlanItem } from './contracts/planSchema.ts';
import type { MaterialMap } from './materials.ts';
import { TILE_SIZE_M, applyBoxTileUVs } from './materials.ts';

export interface CatalogCategory {
  id: string;
  label: string;
}

export interface CatalogItemDef {
  type: string;
  name: string;
  category: string;
  layer?: 'plan' | 'furniture';
  defaultY?: number;
  defaultSillH?: number;
  respectsWallCut?: boolean;
  defaultDims: { w: number; h: number; d: number };
  defaultColor: string;
  desc: string;
  buildMesh: (
    w: number,
    h: number,
    d: number,
    primaryMat: THREE.Material,
    MAT: MaterialMap,
    data?: Partial<PlanItem>,
    isFullWalls?: boolean
  ) => THREE.Group;
}

function box(
  x1: number,
  x2: number,
  y1: number,
  y2: number,
  z1: number,
  z2: number,
  mat: THREE.Material
): THREE.Mesh {
  const bw = Math.max(0.005, Math.abs(x2 - x1));
  const bh = Math.max(0.005, Math.abs(y2 - y1));
  const bd = Math.max(0.005, Math.abs(z2 - z1));
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
  mesh.position.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function cyl(
  rt: number,
  rb: number,
  h: number,
  segs: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createRoundedRectShape(width: number, depth: number, radius: number): THREE.Shape {
  const hw = width / 2;
  const hd = depth / 2;
  const r = Math.max(0.002, Math.min(radius, hw * 0.9, hd * 0.9));
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return shape;
}

function addStrut(
  g: THREE.Group,
  from: THREE.Vector3,
  to: THREE.Vector3,
  radius: number,
  mat: THREE.Material,
  segs = 10
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = Math.max(0.005, dir.length());
  const mid = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);
  const mesh = cyl(radius, radius, len, segs, mid.x, mid.y, mid.z, mat);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  g.add(mesh);
  return mesh;
}

function clampGeomBottomY(geom: THREE.BufferGeometry, minY = 0): void {
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) < minY) {
      pos.setY(i, minY);
    }
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
}

export const CATEGORIES: CatalogCategory[] = [
  { id: 'all', label: 'Tout' },
  { id: 'sdb', label: 'SDB' },
  { id: 'wc', label: 'WC' },
  { id: 'chambres', label: 'Chambres' },
  { id: 'salon', label: 'Salon / Bureau' },
  { id: 'cuisine', label: 'Cuisine / SàM' },
  { id: 'exterieur', label: 'Extérieur' },
  { id: 'archi', label: 'Plan / Murs' }
];

export const CATALOG: Record<string, CatalogItemDef> = {
  // =======================================================================
  // SALLE DE BAIN
  // =======================================================================
  bathtub: {
    type: 'bathtub',
    name: 'Baignoire',
    category: 'sdb',
    defaultDims: { w: 1.70, h: 0.56, d: 0.75 },
    defaultColor: 'ceramicWhite',
    desc: 'Baignoire encastrée à cuve arrondie, bonde latérale et mitigeur thermostatique chromé centré sur le grand côté arrière.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const wallT = Math.min(0.075, w * 0.065, d * 0.12);
      const rightLedge = Math.min(0.14, w * 0.10);
      const floorY = Math.max(0.08, h * 0.22);

      const innerLeftX = -w / 2 + wallT;
      const innerRightX = w / 2 - rightLedge;
      const innerW = Math.max(0.15, innerRightX - innerLeftX);
      const innerD = Math.max(0.15, d - wallT * 2);
      const innerCX = (innerLeftX + innerRightX) / 2;
      const cornerR = Math.min(0.16, innerW * 0.22, innerD * 0.42);

      // Fond / socle plein (y = 0..floorY)
      g.add(box(-w / 2, w / 2, 0, floorY, -d / 2, d / 2, primaryMat));

      // Coque et rebord rectangulaires creusés d'une cuve à coins arrondis
      const outerShape = new THREE.Shape();
      outerShape.moveTo(-w / 2, -d / 2);
      outerShape.lineTo(w / 2, -d / 2);
      outerShape.lineTo(w / 2, d / 2);
      outerShape.lineTo(-w / 2, d / 2);
      outerShape.closePath();

      const hw = innerW / 2;
      const hd = innerD / 2;
      const hole = new THREE.Path();
      hole.moveTo(innerCX - hw + cornerR, -hd);
      hole.lineTo(innerCX + hw - cornerR, -hd);
      hole.quadraticCurveTo(innerCX + hw, -hd, innerCX + hw, -hd + cornerR);
      hole.lineTo(innerCX + hw, hd - cornerR);
      hole.quadraticCurveTo(innerCX + hw, hd, innerCX + hw - cornerR, hd);
      hole.lineTo(innerCX - hw + cornerR, hd);
      hole.quadraticCurveTo(innerCX - hw, hd, innerCX - hw, hd - cornerR);
      hole.lineTo(innerCX - hw, -hd + cornerR);
      hole.quadraticCurveTo(innerCX - hw, -hd, innerCX - hw + cornerR, -hd);
      outerShape.holes.push(hole);

      const shellH = Math.max(0.05, h - floorY - 0.002);
      const shellGeom = new THREE.ExtrudeGeometry(outerShape, {
        depth: shellH,
        bevelEnabled: false,
        curveSegments: 14,
      });
      shellGeom.rotateX(-Math.PI / 2);
      shellGeom.translate(0, floorY + 0.002, 0);
      const shellMesh = new THREE.Mesh(shellGeom, primaryMat);
      shellMesh.castShadow = true;
      shellMesh.receiveShadow = true;
      g.add(shellMesh);

      // Fond intérieur légèrement contrasté (décalé verticalement, anti Z-fighting)
      const innerFloorShape = createRoundedRectShape(
        Math.max(0.10, innerW - 0.008),
        Math.max(0.10, innerD - 0.008),
        Math.max(0.01, cornerR - 0.004)
      );
      const innerFloorGeom = new THREE.ExtrudeGeometry(innerFloorShape, {
        depth: 0.012,
        bevelEnabled: false,
        curveSegments: 12,
      });
      innerFloorGeom.rotateX(-Math.PI / 2);
      innerFloorGeom.translate(innerCX, floorY + 0.004, 0);
      const innerFloorMesh = new THREE.Mesh(innerFloorGeom, MAT.marbleLight);
      innerFloorMesh.receiveShadow = true;
      g.add(innerFloorMesh);

      // Bonde au fond côté droit (+X) + trop-plein chromé sur la paroi intérieure droite
      const drainX = innerRightX - Math.min(0.16, innerW * 0.18);
      g.add(cyl(0.028, 0.028, 0.008, 16, drainX, floorY + 0.020, 0, MAT.chrome));
      const overflow = cyl(0.026, 0.026, 0.008, 16, innerRightX - 0.005, floorY + shellH * 0.62, 0, MAT.chrome);
      overflow.rotation.z = Math.PI / 2;
      g.add(overflow);

      // Mitigeur thermostatique chromé CENTRÉ au milieu du grand côté arrière (-Z, x = 0)
      const backZ = -d / 2;
      const mixerY = h + 0.14;
      const barHalfW = Math.min(0.135, w * 0.14);
      const barZ = backZ + 0.072;
      const barR = 0.019;

      // Deux rosaces murales et raccords vers le corps du mitigeur
      [-barHalfW * 0.62, barHalfW * 0.62].forEach((rx) => {
        const rosette = cyl(0.028, 0.028, 0.012, 16, rx, mixerY, backZ + 0.008, MAT.chrome);
        rosette.rotation.x = Math.PI / 2;
        g.add(rosette);
        const mountStem = cyl(0.012, 0.012, 0.062, 12, rx, mixerY, backZ + 0.042, MAT.chrome);
        mountStem.rotation.x = Math.PI / 2;
        g.add(mountStem);
      });

      // Barre cylindrique thermostatique horizontale centrée en x = 0
      const mixerBar = cyl(barR, barR, barHalfW * 2, 18, 0, mixerY, barZ, MAT.chrome);
      mixerBar.rotation.z = Math.PI / 2;
      g.add(mixerBar);

      // Deux boutons latéraux de réglage
      [-barHalfW, barHalfW].forEach((kx) => {
        const knob = cyl(0.022, 0.022, 0.026, 16, kx, mixerY, barZ, MAT.chrome);
        knob.rotation.z = Math.PI / 2;
        g.add(knob);
      });

      // Bec verseur central orienté vers la cuve (+Z)
      g.add(box(-0.015, 0.015, mixerY - 0.030, mixerY - 0.008, barZ + 0.010, barZ + 0.115, MAT.chrome));
      g.add(cyl(0.011, 0.011, 0.018, 12, 0, mixerY - 0.038, barZ + 0.104, MAT.chrome));

      // Support mural + douchette à main à droite du mitigeur + flexible courbe
      const holderX = Math.min(w * 0.24, barHalfW + 0.085);
      const holderY = h + 0.30;
      const wandZ = backZ + 0.070;
      g.add(box(holderX - 0.018, holderX + 0.018, holderY - 0.018, holderY + 0.018, backZ + 0.002, backZ + 0.048, MAT.chrome));
      addStrut(
        g,
        new THREE.Vector3(holderX, holderY - 0.075, wandZ - 0.008),
        new THREE.Vector3(holderX, holderY + 0.065, wandZ + 0.026),
        0.011,
        MAT.chrome,
        12
      );
      const showerHead = cyl(0.046, 0.038, 0.016, 18, holderX, holderY + 0.085, wandZ + 0.032, MAT.chrome);
      showerHead.rotation.x = Math.PI * 0.44;
      g.add(showerHead);
      const showerFace = cyl(0.038, 0.038, 0.006, 18, holderX, holderY + 0.083, wandZ + 0.042, MAT.ceramicWhite);
      showerFace.rotation.x = Math.PI * 0.44;
      g.add(showerFace);

      const hoseCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-barHalfW * 0.08, mixerY - barR - 0.005, barZ),
        new THREE.Vector3(-barHalfW * 0.04, h + 0.035, barZ + 0.085),
        new THREE.Vector3(holderX * 0.55, h + 0.022, barZ + 0.095),
        new THREE.Vector3(holderX, holderY - 0.075, wandZ - 0.008),
      ]);
      const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 22, 0.007, 8, false), MAT.silver);
      hose.castShadow = true;
      g.add(hose);

      return g;
    }
  },

  shower_walkin: {
    type: 'shower_walkin',
    name: 'Douche à l\'italienne',
    category: 'sdb',
    defaultDims: { w: 1.20, h: 2.00, d: 0.90 },
    defaultColor: 'ceramicWhite',
    desc: 'Receveur plat, paroi vitrée et colonne de douche chromée.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const trayH = 0.06;
      g.add(box(-w / 2, w / 2, 0, trayH, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + 0.08, -w / 2 + 0.16, trayH, trayH + 0.008, -d * 0.3, d * 0.3, MAT.chrome));
      // Fixed glass panel along front (+Z), leaving entry gap
      g.add(box(-w / 2, w * 0.22, trayH, h, d / 2 - 0.02, d / 2, MAT.glass));
      g.add(box(-w / 2, w * 0.22, h - 0.03, h, d / 2 - 0.03, d / 2 + 0.01, MAT.blackMetal));
      g.add(box(-w / 2, -w / 2 + 0.025, trayH, h, d / 2 - 0.03, d / 2 + 0.01, MAT.blackMetal));
      // Shower column on -X wall side
      g.add(box(-w / 2 + 0.02, -w / 2 + 0.06, 0.95, 1.05, -0.10, 0.10, MAT.chrome));
      g.add(cyl(0.014, 0.014, Math.min(1.15, h - 0.9), 10, -w / 2 + 0.04, 1.50, 0, MAT.chrome));
      g.add(box(-w / 2 + 0.04, -w / 2 + 0.32, h - 0.10, h - 0.07, -0.015, 0.015, MAT.chrome));
      g.add(cyl(0.11, 0.11, 0.02, 16, -w / 2 + 0.30, h - 0.11, 0, MAT.chrome));
      return g;
    }
  },

  shower_cabin: {
    type: 'shower_cabin',
    name: 'Cabine de douche',
    category: 'sdb',
    defaultDims: { w: 0.90, h: 2.00, d: 0.90 },
    defaultColor: 'ceramicWhite',
    desc: 'Receveur carré, deux parois vitrées et colonne chromée.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const trayH = 0.09;
      g.add(box(-w / 2, w / 2, 0, trayH, -d / 2, d / 2, primaryMat));
      // Glass walls on +Z and +X
      g.add(box(-w / 2, w / 2, trayH, h, d / 2 - 0.02, d / 2, MAT.glass));
      g.add(box(w / 2 - 0.02, w / 2, trayH, h, -d / 2, d / 2, MAT.glass));
      // Frame strips
      g.add(box(-w / 2, w / 2, h - 0.03, h, d / 2 - 0.03, d / 2, MAT.chrome));
      g.add(box(w / 2 - 0.03, w / 2, h - 0.03, h, -d / 2, d / 2, MAT.chrome));
      g.add(box(w / 2 - 0.03, w / 2, trayH, h, d / 2 - 0.03, d / 2, MAT.chrome));
      // Shower column at -X / -Z corner
      g.add(cyl(0.015, 0.015, 1.15, 10, -w / 2 + 0.06, 1.45, -d / 2 + 0.06, MAT.chrome));
      g.add(cyl(0.09, 0.09, 0.02, 14, -w / 2 + 0.22, h - 0.14, -d / 2 + 0.22, MAT.chrome));
      return g;
    }
  },

  vanity_single: {
    type: 'vanity_single',
    name: 'Meuble simple vasque',
    category: 'sdb',
    defaultDims: { w: 0.80, h: 0.85, d: 0.48 },
    defaultColor: 'lightOak',
    desc: 'Meuble sous-vasque avec tiroirs, plan céramique blanc et miroir.',
    buildMesh(w, h, d, primaryMat, MAT, data) {
      const g = new THREE.Group();
      const legH = 0.16;
      const topH = 0.05;
      g.add(box(-w / 2, w / 2, legH, h - topH, -d / 2, d / 2 - 0.02, primaryMat));
      // Drawer split & handles
      g.add(box(-w / 2 + 0.02, w / 2 - 0.02, legH + (h - legH - topH) * 0.5, legH + (h - legH - topH) * 0.52, d / 2 - 0.025, d / 2 - 0.01, MAT.charcoal));
      g.add(box(-w * 0.18, w * 0.18, h - 0.16, h - 0.14, d / 2 - 0.02, d / 2 + 0.015, MAT.blackMetal));
      g.add(box(-w * 0.18, w * 0.18, legH + 0.18, legH + 0.20, d / 2 - 0.02, d / 2 + 0.015, MAT.blackMetal));
      // Ceramic countertop & basin
      g.add(box(-w / 2 - 0.01, w / 2 + 0.01, h - topH, h, -d / 2, d / 2, MAT.ceramicWhite));
      g.add(box(-Math.min(0.26, w * 0.34), Math.min(0.26, w * 0.34), h, h + 0.08, -d * 0.28, d * 0.26, MAT.ceramicWhite));
      g.add(box(-0.02, 0.02, h, h + 0.16, -d / 2 + 0.05, -d / 2 + 0.09, MAT.chrome));
      g.add(box(-0.015, 0.015, h + 0.14, h + 0.17, -d / 2 + 0.08, -d / 2 + 0.20, MAT.chrome));
      // Wall mirror above (can be disabled via hasMirror: false when paired with a mirror cabinet)
      if (data?.hasMirror !== false) {
        g.add(box(-w * 0.45, w * 0.45, h + 0.28, h + 0.98, -d / 2, -d / 2 + 0.025, MAT.blackMetal));
        g.add(box(-w * 0.42, w * 0.42, h + 0.31, h + 0.95, -d / 2 + 0.025, -d / 2 + 0.032, MAT.glass));
      }
      return g;
    }
  },

  vanity_double: {
    type: 'vanity_double',
    name: 'Meuble double vasque',
    category: 'sdb',
    defaultDims: { w: 1.20, h: 0.85, d: 0.48 },
    defaultColor: 'lightOak',
    desc: 'Meuble double vasque avec grand miroir mural.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const legH = 0.16;
      const topH = 0.05;
      g.add(box(-w / 2, w / 2, legH, h - topH, -d / 2, d / 2 - 0.02, primaryMat));
      g.add(box(-0.006, 0.006, legH, h - topH, d / 2 - 0.02, d / 2, MAT.charcoal));
      g.add(box(-w / 2 - 0.01, w / 2 + 0.01, h - topH, h, -d / 2, d / 2, MAT.ceramicWhite));
      [-w * 0.26, w * 0.26].forEach((bx) => {
        g.add(box(bx - 0.22, bx + 0.22, h, h + 0.08, -d * 0.28, d * 0.26, MAT.ceramicWhite));
        g.add(box(bx - 0.02, bx + 0.02, h, h + 0.16, -d / 2 + 0.05, -d / 2 + 0.09, MAT.chrome));
        g.add(box(bx - 0.015, bx + 0.015, h + 0.14, h + 0.17, -d / 2 + 0.08, -d / 2 + 0.20, MAT.chrome));
      });
      g.add(box(-w * 0.46, w * 0.46, h + 0.28, h + 0.98, -d / 2, -d / 2 + 0.025, MAT.blackMetal));
      g.add(box(-w * 0.44, w * 0.44, h + 0.31, h + 0.95, -d / 2 + 0.025, -d / 2 + 0.032, MAT.glass));
      return g;
    }
  },

  bath_column: {
    type: 'bath_column',
    name: 'Colonne rangement SDB',
    category: 'sdb',
    defaultDims: { w: 0.40, h: 1.80, d: 0.35 },
    defaultColor: 'lightOak',
    desc: 'Colonne haute étroite pour serviettes et produits.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0.08, h, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + 0.02, w / 2 - 0.02, h * 0.50, h * 0.51, d / 2 - 0.01, d / 2 + 0.008, MAT.charcoal));
      g.add(box(w * 0.25, w * 0.31, h * 0.56, h * 0.66, d / 2, d / 2 + 0.02, MAT.blackMetal));
      g.add(box(w * 0.25, w * 0.31, h * 0.34, h * 0.44, d / 2, d / 2 + 0.02, MAT.blackMetal));
      return g;
    }
  },

  towel_warmer: {
    type: 'towel_warmer',
    name: 'Sèche-serviettes',
    category: 'sdb',
    defaultDims: { w: 0.50, h: 1.20, d: 0.10 },
    defaultColor: 'ceramicWhite',
    desc: 'Radiateur sèche-serviettes mural à barreaux horizontaux.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const yMin = 0.25;
      g.add(box(-w / 2, -w / 2 + 0.035, yMin, yMin + h, -d / 2, -d / 2 + 0.035, primaryMat));
      g.add(box(w / 2 - 0.035, w / 2, yMin, yMin + h, -d / 2, -d / 2 + 0.035, primaryMat));
      const bars = 8;
      for (let i = 0; i < bars; i++) {
        const by = yMin + 0.08 + (i / (bars - 1)) * (h - 0.16);
        g.add(box(-w / 2, w / 2, by, by + 0.025, -d / 2 + 0.02, d / 2, primaryMat));
      }
      return g;
    }
  },

  washing_machine: {
    type: 'washing_machine',
    name: 'Lave-linge / Sèche-linge',
    category: 'sdb',
    defaultDims: { w: 0.60, h: 0.85, d: 0.60 },
    defaultColor: 'ceramicWhite',
    desc: 'Machine à laver standard 60×60 avec hublot frontal.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      // Control drawer strip
      g.add(box(-w / 2 + 0.02, w / 2 - 0.02, h - 0.13, h - 0.02, d / 2 - 0.01, d / 2 + 0.01, MAT.rearFurniture));
      g.add(cyl(0.03, 0.03, 0.02, 12, 0, h - 0.075, d / 2 + 0.015, MAT.charcoal));
      // Door ring & glass
      const door = cyl(Math.min(w, h) * 0.30, Math.min(w, h) * 0.30, 0.03, 20, 0, h * 0.44, d / 2 + 0.008, MAT.charcoal);
      door.rotation.x = Math.PI / 2;
      g.add(door);
      const glass = cyl(Math.min(w, h) * 0.22, Math.min(w, h) * 0.22, 0.035, 20, 0, h * 0.44, d / 2 + 0.012, MAT.glass);
      glass.rotation.x = Math.PI / 2;
      g.add(glass);
      return g;
    }
  },

  // =======================================================================
  // WC
  // =======================================================================
  wc_floor: {
    type: 'wc_floor',
    name: 'WC posé',
    category: 'wc',
    defaultDims: { w: 0.38, h: 0.78, d: 0.65 },
    defaultColor: 'ceramicWhite',
    desc: 'WC classique au sol avec réservoir dorsal et abattant.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      // Cistern back
      g.add(box(-w / 2, w / 2, 0.36, h, -d / 2, -d / 2 + 0.18, primaryMat));
      g.add(cyl(0.025, 0.025, 0.015, 12, 0, h + 0.008, -d / 2 + 0.09, MAT.chrome));
      // Base pedestal
      g.add(box(-w * 0.34, w * 0.34, 0, 0.38, -d / 2 + 0.05, d * 0.28, primaryMat));
      // Bowl
      const bowl = cyl(w * 0.47, w * 0.36, 0.20, 18, 0, 0.34, d * 0.14, primaryMat);
      bowl.scale.set(1, 1, 1.25);
      g.add(bowl);
      // Lid
      const lid = cyl(w * 0.46, w * 0.46, 0.035, 18, 0, 0.45, d * 0.14, primaryMat);
      lid.scale.set(1, 1, 1.22);
      g.add(lid);
      return g;
    }
  },

  wc_wall: {
    type: 'wc_wall',
    name: 'WC suspendu + bâti',
    category: 'wc',
    defaultDims: { w: 0.50, h: 1.15, d: 0.68 },
    defaultColor: 'wcGeoBlue',
    desc: 'Bâti-support carrelé géométrique, tablette bois, plaque chrome et cuvette suspendue.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      // Tiled concealed frame box + wood top shelf
      g.add(box(-w / 2, w / 2, 0, h - 0.03, -d / 2, -d / 2 + 0.19, primaryMat));
      g.add(box(-w / 2, w / 2, h - 0.03, h, -d / 2, -d / 2 + 0.20, MAT.lightOak));
      // Flush plate
      g.add(box(-0.11, 0.11, h - 0.26, h - 0.12, -d / 2 + 0.19, -d / 2 + 0.205, MAT.chrome));
      // Suspended ceramic bowl
      const bowl = cyl(0.18, 0.14, 0.22, 18, 0, 0.32, -d / 2 + 0.43, MAT.ceramicWhite);
      bowl.scale.set(1, 1, 1.35);
      g.add(bowl);
      const lid = cyl(0.18, 0.18, 0.03, 18, 0, 0.44, -d / 2 + 0.43, MAT.ceramicWhite);
      lid.scale.set(1, 1, 1.35);
      g.add(lid);
      return g;
    }
  },

  hand_basin: {
    type: 'hand_basin',
    name: 'Lave-mains WC',
    category: 'wc',
    defaultDims: { w: 0.42, h: 0.85, d: 0.24 },
    defaultColor: 'ceramicWhite',
    desc: 'Lave-mains suspendu blanc à cuve creusée et porte-serviette intégré à droite, robinet et siphon noirs mats, crédence hexagonale (sans miroir).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const basinH = Math.min(0.11, h * 0.18);
      const basinBot = h - basinH;
      const basinTop = h;
      const wallT = Math.min(0.024, w * 0.08, d * 0.13);
      const backRimD = Math.min(0.068, d * 0.32);
      const slotW = Math.min(0.062, w * 0.17);
      const dividerX = w / 2 - slotW - wallT * 0.85;

      // Vasque rectangulaire creusée (fond + 4 parois + cloison porte-serviette à droite)
      g.add(box(-w / 2, dividerX + wallT * 0.85, basinBot, basinBot + wallT, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2, -w / 2 + wallT, basinBot + wallT, basinTop, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + wallT, dividerX + wallT * 0.85, basinBot + wallT, basinTop, -d / 2, -d / 2 + backRimD, primaryMat));
      g.add(box(-w / 2 + wallT, dividerX + wallT * 0.85, basinBot + wallT, basinTop, d / 2 - wallT, d / 2, primaryMat));
      g.add(box(dividerX, dividerX + wallT * 0.85, basinBot + wallT, basinTop, -d / 2 + backRimD, d / 2 - wallT, primaryMat));

      // Découpe porte-serviette latérale intégrée à droite (+X) + barre support + serviette grise
      const railBarT = Math.max(0.012, wallT * 0.80);
      g.add(box(dividerX + wallT * 0.85, w / 2 - railBarT, basinTop - railBarT, basinTop, -d / 2, -d / 2 + railBarT, primaryMat));
      g.add(box(dividerX + wallT * 0.85, w / 2 - railBarT, basinTop - railBarT, basinTop, d / 2 - railBarT, d / 2, primaryMat));
      g.add(box(w / 2 - railBarT, w / 2, basinTop - railBarT, basinTop, -d / 2, d / 2, primaryMat));

      // Petite serviette main gris anthracite pliée sur la barre droite
      const towelW = Math.min(0.028, slotW * 0.55);
      const towelZ = d * 0.34;
      g.add(box(w / 2 - railBarT - towelW * 0.45, w / 2 + towelW * 0.45, basinTop - 0.19, basinTop + 0.012, -towelZ, towelZ, MAT.charcoal));

      // Bonde noire mate centrée dans la cuve
      const bowlLeft = -w / 2 + wallT;
      const bowlRight = dividerX;
      const bowlBack = -d / 2 + backRimD;
      const bowlFront = d / 2 - wallT;
      const bowlCX = (bowlLeft + bowlRight) / 2;
      const bowlCZ = (bowlBack + bowlFront) / 2;
      g.add(cyl(0.022, 0.022, 0.008, 16, bowlCX, basinBot + wallT + 0.004, bowlCZ, MAT.blackMetal));

      // Siphon bouteille noir mat sous la cuve + raccord mural
      const tailH = Math.max(0.05, Math.min(0.09, h * 0.12));
      const trapBodyH = 0.072;
      const trapBotY = basinBot - tailH - trapBodyH * 0.6;
      g.add(cyl(0.015, 0.015, tailH, 12, bowlCX, basinBot - tailH / 2, bowlCZ, MAT.blackMetal));
      g.add(cyl(0.026, 0.026, trapBodyH, 16, bowlCX, trapBotY + trapBodyH / 2, bowlCZ, MAT.blackMetal));
      const pipeLen = Math.max(0.04, bowlCZ - (-d / 2));
      const pipe = cyl(0.015, 0.015, pipeLen, 12, bowlCX, trapBotY + trapBodyH * 0.62, -d / 2 + pipeLen / 2, MAT.blackMetal);
      pipe.rotation.x = Math.PI / 2;
      g.add(pipe);
      const wallRosette = cyl(0.026, 0.026, 0.008, 14, bowlCX, trapBotY + trapBodyH * 0.62, -d / 2 + 0.004, MAT.blackMetal);
      wallRosette.rotation.x = Math.PI / 2;
      g.add(wallRosette);

      // Mitigeur noir mat monté sur la plage arrière gauche (-X, -Z)
      const faucetX = Math.min(bowlCX - 0.02, -w / 2 + wallT + Math.min(0.055, w * 0.15));
      const faucetZ = -d / 2 + backRimD * 0.50;
      g.add(cyl(0.016, 0.018, 0.125, 14, faucetX, basinTop + 0.062, faucetZ, MAT.blackMetal));
      addStrut(
        g,
        new THREE.Vector3(faucetX, basinTop + 0.095, faucetZ),
        new THREE.Vector3(faucetX + 0.028, basinTop + 0.082, faucetZ + Math.min(0.095, d * 0.42)),
        0.010,
        MAT.blackMetal,
        10
      );
      addStrut(
        g,
        new THREE.Vector3(faucetX, basinTop + 0.126, faucetZ),
        new THREE.Vector3(faucetX - 0.006, basinTop + 0.145, faucetZ + 0.042),
        0.006,
        MAT.blackMetal,
        8
      );

      // Crédence carrelage hexagonal gris anthracite (7 hexagones décalés, zéro miroir)
      const hexR = Math.min(0.050, w * 0.125);
      const hexGap = 0.004;
      const stepX = (hexR * Math.sqrt(3)) + hexGap;
      const stepY = hexR * 1.5 + hexGap;
      const baseHexY = basinTop + hexR * 0.65;
      const hexPositions: Array<[number, number]> = [
        [-stepX * 1.0, baseHexY],
        [0, baseHexY],
        [stepX * 1.0, baseHexY],
        [-stepX * 0.5, baseHexY + stepY],
        [stepX * 0.5, baseHexY + stepY],
        [0, baseHexY + stepY * 2],
        [stepX * 1.5, baseHexY + stepY],
      ];
      for (const [hx, hy] of hexPositions) {
        if (Math.abs(hx) + hexR > w / 2 + 0.02) continue;
        const tile = cyl(hexR, hexR, 0.012, 6, hx, hy, -d / 2 + 0.006, MAT.charcoal);
        tile.rotation.x = Math.PI / 2;
        g.add(tile);
      }

      return g;
    }
  },

  wc_cabinet: {
    type: 'wc_cabinet',
    name: 'Meuble haut WC',
    category: 'wc',
    defaultDims: { w: 0.60, h: 0.65, d: 0.22 },
    defaultColor: 'lightOak',
    desc: 'Placard mural compact à placer au-dessus des WC.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const baseY = 1.25;
      g.add(box(-w / 2, w / 2, baseY, baseY + h, -d / 2, d / 2, primaryMat));
      g.add(box(-0.005, 0.005, baseY + 0.02, baseY + h - 0.02, d / 2 - 0.005, d / 2 + 0.008, MAT.charcoal));
      return g;
    }
  },

  // =======================================================================
  // CHAMBRES
  // =======================================================================
  bed_double: {
    type: 'bed_double',
    name: 'Lit double',
    category: 'chambres',
    defaultDims: { w: 1.60, h: 0.95, d: 2.00 },
    defaultColor: 'fabricBeige',
    desc: 'Lit double (140/160/180 cm modifiable) avec tête de lit, couette et 2 oreillers.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      // Bed frame
      g.add(box(-w / 2, w / 2, 0.08, 0.30, -d / 2, d / 2, MAT.lightOak));
      // Legs
      [[-w / 2 + 0.06, -d / 2 + 0.06], [w / 2 - 0.06, -d / 2 + 0.06], [-w / 2 + 0.06, d / 2 - 0.06], [w / 2 - 0.06, d / 2 - 0.06]].forEach(([lx, lz]) => {
        g.add(box(lx - 0.03, lx + 0.03, 0, 0.08, lz - 0.03, lz + 0.03, MAT.darkWood));
      });
      // Headboard (wood framed in thin black edge)
      g.add(box(-w / 2 - 0.03, w / 2 + 0.03, 0.25, h + 0.02, -d / 2, -d / 2 + 0.06, MAT.blackMetal));
      g.add(box(-w / 2, w / 2, 0.28, h - 0.01, -d / 2 + 0.02, -d / 2 + 0.08, MAT.mediumOak));
      // Mattress
      g.add(box(-w / 2 + 0.03, w / 2 - 0.03, 0.30, 0.48, -d / 2 + 0.08, d / 2 - 0.03, MAT.ceramicWhite));
      // Duvet
      g.add(box(-w / 2 + 0.01, w / 2 - 0.01, 0.32, 0.53, -d * 0.20, d / 2, primaryMat));
      // 2 Pillows
      const pw = w * 0.36;
      g.add(box(-w * 0.24 - pw / 2, -w * 0.24 + pw / 2, 0.48, 0.58, -d / 2 + 0.14, -d / 2 + 0.46, MAT.ceramicWhite));
      g.add(box(w * 0.24 - pw / 2, w * 0.24 + pw / 2, 0.48, 0.58, -d / 2 + 0.14, -d / 2 + 0.46, MAT.ceramicWhite));
      return g;
    }
  },

  bed_single: {
    type: 'bed_single',
    name: 'Lit simple',
    category: 'chambres',
    defaultDims: { w: 0.90, h: 0.85, d: 1.90 },
    defaultColor: 'fabricBlue',
    desc: 'Lit simple 90×190 avec tête de lit, couette et oreiller.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0.08, 0.28, -d / 2, d / 2, MAT.lightOak));
      g.add(box(-w / 2 - 0.01, w / 2 + 0.01, 0.25, h, -d / 2, -d / 2 + 0.07, MAT.lightOak));
      g.add(box(-w / 2 + 0.03, w / 2 - 0.03, 0.28, 0.44, -d / 2 + 0.07, d / 2 - 0.03, MAT.ceramicWhite));
      g.add(box(-w / 2 + 0.01, w / 2 - 0.01, 0.30, 0.49, -d * 0.18, d / 2, primaryMat));
      g.add(box(-w * 0.32, w * 0.32, 0.44, 0.54, -d / 2 + 0.12, -d / 2 + 0.44, MAT.ceramicWhite));
      return g;
    }
  },

  nightstand: {
    type: 'nightstand',
    name: 'Table de chevet',
    category: 'chambres',
    defaultDims: { w: 0.42, h: 0.52, d: 0.38 },
    defaultColor: 'lightOak',
    desc: 'Chevet bois à 2 tiroirs (bleu canard & gris) avec petite lampe.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      // Legs
      [[-w / 2 + 0.04, -d / 2 + 0.04], [w / 2 - 0.04, -d / 2 + 0.04], [-w / 2 + 0.04, d / 2 - 0.04], [w / 2 - 0.04, d / 2 - 0.04]].forEach(([lx, lz]) => {
        g.add(box(lx - 0.015, lx + 0.015, 0, 0.14, lz - 0.015, lz + 0.015, primaryMat));
      });
      // Cabinet shell
      g.add(box(-w / 2, w / 2, 0.14, h, -d / 2, d / 2, primaryMat));
      // Top teal drawer + bottom gray drawer
      const midY = 0.14 + (h - 0.14) * 0.5;
      g.add(box(-w / 2 + 0.02, w / 2 - 0.02, midY + 0.01, h - 0.025, d / 2 - 0.005, d / 2 + 0.012, MAT.teal));
      g.add(box(-w / 2 + 0.02, w / 2 - 0.02, 0.16, midY - 0.01, d / 2 - 0.005, d / 2 + 0.012, MAT.sofaGray));
      // Small bedside lamp
      g.add(cyl(0.05, 0.06, 0.14, 10, 0, h + 0.07, 0, MAT.lightOak));
      g.add(cyl(0.06, 0.10, 0.12, 12, 0, h + 0.19, 0, MAT.ceramicWhite));
      return g;
    }
  },

  wardrobe: {
    type: 'wardrobe',
    name: 'Armoire / Dressing',
    category: 'chambres',
    defaultDims: { w: 1.60, h: 2.10, d: 0.58 },
    defaultColor: 'lightOak',
    desc: 'Grande armoire à portes battantes avec longues poignées noires.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      const doors = Math.max(2, Math.round(w / 0.55));
      for (let i = 1; i < doors; i++) {
        const dx = -w / 2 + (i / doors) * w;
        g.add(box(dx - 0.005, dx + 0.005, 0.04, h - 0.04, d / 2 - 0.004, d / 2 + 0.008, MAT.charcoal));
      }
      g.add(box(-0.045, -0.025, h * 0.44, h * 0.66, d / 2, d / 2 + 0.02, MAT.blackMetal));
      g.add(box(0.025, 0.045, h * 0.44, h * 0.66, d / 2, d / 2 + 0.02, MAT.blackMetal));
      return g;
    }
  },

  wardrobe_mirror: {
    type: 'wardrobe_mirror',
    name: 'Armoire gris brillant + miroir',
    category: 'chambres',
    defaultDims: { w: 1.95, h: 2.15, d: 0.58 },
    defaultColor: 'wardrobeGlossGray',
    desc: 'Grande armoire gris brillant avec porte miroir centrale.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      const mw = w * 0.32;
      g.add(box(-mw / 2, mw / 2, 0.06, h - 0.06, d / 2 - 0.005, d / 2 + 0.014, MAT.mirror));
      g.add(box(-mw / 2 - 0.01, -mw / 2, 0.04, h - 0.04, d / 2, d / 2 + 0.016, MAT.charcoal));
      g.add(box(mw / 2, mw / 2 + 0.01, 0.04, h - 0.04, d / 2, d / 2 + 0.016, MAT.charcoal));
      g.add(box(-mw / 2 - 0.04, -mw / 2 - 0.02, h * 0.42, h * 0.60, d / 2, d / 2 + 0.024, MAT.silver));
      g.add(box(mw / 2 + 0.02, mw / 2 + 0.04, h * 0.42, h * 0.60, d / 2, d / 2 + 0.024, MAT.silver));
      return g;
    }
  },

  kallax_2x2: {
    type: 'kallax_2x2',
    name: 'Étagère Kallax 2×2',
    category: 'chambres',
    defaultDims: { w: 0.78, h: 0.78, d: 0.40 },
    defaultColor: 'lightOak',
    desc: 'Meuble carré 2×2 chêne clair avec 2 bacs blancs en bas.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      // 2 white storage boxes in bottom row
      g.add(box(-w * 0.44, -0.03, 0.04, h * 0.46, -d / 2 + 0.02, d / 2 + 0.01, MAT.ceramicWhite));
      g.add(box(0.03, w * 0.44, 0.04, h * 0.46, -d / 2 + 0.02, d / 2 + 0.01, MAT.ceramicWhite));
      return g;
    }
  },

  desk_kids: {
    type: 'desk_kids',
    name: 'Bureau enfant bois & blanc',
    category: 'chambres',
    defaultDims: { w: 1.22, h: 0.75, d: 0.56 },
    defaultColor: 'lightOak',
    desc: 'Bureau chêne clair avec tiroir blanc et pieds blancs.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, h - 0.12, h, -d / 2, d / 2, primaryMat));
      g.add(box(-w * 0.30, w * 0.30, h - 0.11, h - 0.025, d / 2 - 0.01, d / 2 + 0.012, MAT.ceramicWhite));
      [[-w / 2 + 0.04, -d / 2 + 0.04], [w / 2 - 0.04, -d / 2 + 0.04], [-w / 2 + 0.04, d / 2 - 0.04], [w / 2 - 0.04, d / 2 - 0.04]].forEach(([lx, lz]) => {
        g.add(box(lx - 0.018, lx + 0.018, 0, h - 0.12, lz - 0.018, lz + 0.018, MAT.ceramicWhite));
      });
      return g;
    }
  },

  rug_round: {
    type: 'rug_round',
    name: 'Tapis rond',
    category: 'chambres',
    defaultDims: { w: 1.20, h: 0.02, d: 1.20 },
    defaultColor: 'sofaGray',
    desc: 'Tapis rond moelleux pour chambre ou salon.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const r = Math.min(w, d) / 2;
      const thickness = Math.max(0.012, h);
      const yOffset = 0.006;
      g.add(cyl(r, r, thickness, 28, 0, yOffset + thickness / 2, 0, primaryMat));
      return g;
    }
  },

  dresser: {
    type: 'dresser',
    name: 'Commode 3 tiroirs',
    category: 'chambres',
    defaultDims: { w: 0.90, h: 0.80, d: 0.46 },
    defaultColor: 'lightOak',
    desc: 'Commode chambre à 3 tiroirs.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0.05, h, -d / 2, d / 2, primaryMat));
      [0.26, 0.50, 0.74].forEach((frac) => {
        g.add(box(-w / 2 + 0.02, w / 2 - 0.02, h * frac - 0.005, h * frac + 0.005, d / 2 - 0.004, d / 2 + 0.008, MAT.charcoal));
        g.add(box(-w * 0.14, w * 0.14, h * frac - 0.10, h * frac - 0.08, d / 2, d / 2 + 0.018, MAT.blackMetal));
      });
      return g;
    }
  },

  desk_simple: {
    type: 'desk_simple',
    name: 'Bureau droit',
    category: 'chambres',
    defaultDims: { w: 1.20, h: 0.75, d: 0.60 },
    defaultColor: 'lightOak',
    desc: 'Bureau rectangulaire simple sur pieds noirs.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, h - 0.04, h, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + 0.03, -w / 2 + 0.07, 0, h - 0.04, -d / 2 + 0.04, d / 2 - 0.04, MAT.blackMetal));
      g.add(box(w / 2 - 0.07, w / 2 - 0.03, 0, h - 0.04, -d / 2 + 0.04, d / 2 - 0.04, MAT.blackMetal));
      return g;
    }
  },

  // =======================================================================
  // SALON & BUREAU
  // =======================================================================
  sofa_corner: {
    type: 'sofa_corner',
    name: 'Canapé d\'angle',
    category: 'salon',
    defaultDims: { w: 2.80, h: 0.92, d: 1.75 },
    defaultColor: 'sofaGray',
    desc: 'Canapé d\'angle avec méridienne droite et coussins décoratifs.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const seatH = 0.44;
      const mainD = Math.min(1.0, d * 0.57);
      const meridW = Math.min(0.95, w * 0.34);
      // Main seat (aligned to -Z backrest)
      g.add(box(-w / 2, w / 2, 0.08, seatH, -d / 2 + 0.10, -d / 2 + mainD, primaryMat));
      // Backrest
      g.add(box(-w / 2, w / 2, seatH, h, -d / 2, -d / 2 + 0.30, primaryMat));
      // Left armrest
      g.add(box(-w / 2, -w / 2 + 0.24, seatH, 0.68, -d / 2, -d / 2 + mainD, primaryMat));
      // Méridienne extension (+X side toward +Z)
      g.add(box(w / 2 - meridW, w / 2, 0.08, seatH, -d / 2 + mainD, d / 2, primaryMat));
      // Cushions
      const c1 = box(-w * 0.32, -w * 0.18, seatH, seatH + 0.28, -d / 2 + 0.32, -d / 2 + 0.50, MAT.turquoise);
      c1.rotation.z = 0.14;
      g.add(c1);
      const c2 = box(-w * 0.08, w * 0.06, seatH, seatH + 0.26, -d / 2 + 0.32, -d / 2 + 0.49, MAT.softYellow);
      c2.rotation.z = -0.12;
      g.add(c2);
      return g;
    }
  },

  sofa_straight: {
    type: 'sofa_straight',
    name: 'Canapé droit 3 places',
    category: 'salon',
    defaultDims: { w: 2.20, h: 0.88, d: 0.95 },
    defaultColor: 'sofaGray',
    desc: 'Canapé droit confortable avec accoudoirs.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0.08, 0.42, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2, w / 2, 0.42, h, -d / 2, -d / 2 + 0.24, primaryMat));
      g.add(box(-w / 2, -w / 2 + 0.18, 0.42, 0.65, -d / 2, d / 2, primaryMat));
      g.add(box(w / 2 - 0.18, w / 2, 0.42, 0.65, -d / 2, d / 2, primaryMat));
      g.add(box(-w * 0.32, -w * 0.20, 0.42, 0.66, -d / 2 + 0.26, -d / 2 + 0.40, MAT.softYellow));
      return g;
    }
  },

  armchair: {
    type: 'armchair',
    name: 'Fauteuil salon',
    category: 'salon',
    defaultDims: { w: 0.78, h: 0.82, d: 0.78 },
    defaultColor: 'teal',
    desc: 'Fauteuil d\'appoint rembourré sur pieds bois.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0.18, 0.44, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2, w / 2, 0.44, h, -d / 2, -d / 2 + 0.20, primaryMat));
      g.add(box(-w / 2, -w / 2 + 0.12, 0.44, 0.62, -d / 2, d / 2, primaryMat));
      g.add(box(w / 2 - 0.12, w / 2, 0.44, 0.62, -d / 2, d / 2, primaryMat));
      [[-w / 2 + 0.08, -d / 2 + 0.08], [w / 2 - 0.08, -d / 2 + 0.08], [-w / 2 + 0.08, d / 2 - 0.08], [w / 2 - 0.08, d / 2 - 0.08]].forEach(([lx, lz]) => {
        g.add(box(lx - 0.025, lx + 0.025, 0, 0.18, lz - 0.025, lz + 0.025, MAT.lightOak));
      });
      return g;
    }
  },

  coffee_table: {
    type: 'coffee_table',
    name: 'Table basse',
    category: 'salon',
    defaultDims: { w: 1.20, h: 0.42, d: 0.60 },
    defaultColor: 'lightOak',
    desc: 'Table basse rectangulaire sur pieds métal noir.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, h * 0.52, h, -d / 2, d / 2, primaryMat));
      [[-w / 2 + 0.06, -d / 2 + 0.06], [w / 2 - 0.06, -d / 2 + 0.06], [-w / 2 + 0.06, d / 2 - 0.06], [w / 2 - 0.06, d / 2 - 0.06]].forEach(([lx, lz]) => {
        g.add(box(lx - 0.025, lx + 0.025, 0, h * 0.52, lz - 0.025, lz + 0.025, MAT.blackMetal));
      });
      return g;
    }
  },

  tv_unit: {
    type: 'tv_unit',
    name: 'Meuble TV + Écran mural',
    category: 'salon',
    defaultDims: { w: 1.10, h: 0.75, d: 0.44 },
    defaultColor: 'blackMetal',
    desc: 'Console TV noire à 2 tiroirs, tablette basse + panier osier et écran plat mural.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      // 4 slender corner legs
      [[-w / 2 + 0.03, -d / 2 + 0.03], [w / 2 - 0.03, -d / 2 + 0.03], [-w / 2 + 0.03, d / 2 - 0.03], [w / 2 - 0.03, d / 2 - 0.03]].forEach(([lx, lz]) => {
        g.add(box(lx - 0.025, lx + 0.025, 0, h, lz - 0.025, lz + 0.025, primaryMat));
      });
      // Top box with 2 drawers
      g.add(box(-w / 2, w / 2, h - 0.22, h, -d / 2, d / 2, primaryMat));
      g.add(box(-w * 0.24 - 0.05, -w * 0.24 + 0.05, h - 0.13, h - 0.10, d / 2, d / 2 + 0.015, MAT.silver));
      g.add(box(w * 0.24 - 0.05, w * 0.24 + 0.05, h - 0.13, h - 0.10, d / 2, d / 2 + 0.015, MAT.silver));
      // Lower open shelf + woven basket
      g.add(box(-w / 2 + 0.03, w / 2 - 0.03, 0.16, 0.20, -d / 2 + 0.03, d / 2 - 0.03, primaryMat));
      g.add(box(w * 0.05, w * 0.42, 0.20, 0.36, -d * 0.30, d * 0.32, MAT.wicker));
      // Wall mounted TV above
      g.add(box(-w * 0.42, w * 0.42, h + 0.23, h + 0.77, -d / 2 + 0.02, -d / 2 + 0.08, MAT.blackMetal));
      return g;
    }
  },

  bookcase: {
    type: 'bookcase',
    name: 'Bibliothèque noir & bois',
    category: 'salon',
    defaultDims: { w: 1.00, h: 2.00, d: 0.40 },
    defaultColor: 'lightOak',
    desc: 'Bibliothèque structure métal noir, étagères bois et livres.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, -w / 2 + 0.04, 0, h, -d / 2, d / 2, MAT.blackMetal));
      g.add(box(w / 2 - 0.04, w / 2, 0, h, -d / 2, d / 2, MAT.blackMetal));
      g.add(box(-w / 2 + 0.04, w / 2 - 0.04, 0, h, -d / 2, -d / 2 + 0.03, primaryMat));
      const bookColors = [0x3b82f6, 0xef4444, 0xf59e0b, 0x10b981, 0x8b5cf6, 0xe2e8f0, 0x334155];
      const levels = 6;
      for (let s = 0; s < levels; s++) {
        const sy = 0.06 + (s / (levels - 1)) * (h - 0.12);
        g.add(box(-w / 2 + 0.02, w / 2 - 0.02, sy, sy + 0.035, -d / 2 + 0.01, d / 2 - 0.01, primaryMat));
        if (s < levels - 1) {
          const stepH = (h - 0.12) / (levels - 1);
          const count = Math.max(2, Math.floor((w - 0.18) / 0.16));
          for (let b = 0; b < count; b++) {
            const bx = -w / 2 + 0.14 + (b + 0.5) * ((w - 0.28) / count);
            const bh = Math.min(stepH - 0.08, 0.20 + ((s + b) % 3) * 0.04);
            const bm = new THREE.MeshStandardMaterial({ color: bookColors[(s * 3 + b) % bookColors.length], roughness: 0.8 });
            g.add(box(bx - 0.05, bx + 0.05, sy + 0.035, sy + 0.035 + bh, -d * 0.35, d * 0.30, bm));
          }
        }
      }
      return g;
    }
  },

  kallax: {
    type: 'kallax',
    name: 'Meuble Kallax + paniers',
    category: 'salon',
    defaultDims: { w: 1.50, h: 0.78, d: 0.42 },
    defaultColor: 'blackMetal',
    desc: 'Étagère Kallax noire avec 2 portes et 3 paniers osier.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      const cells = Math.max(2, Math.round(w / 0.38));
      const cellW = (w - 0.10) / cells;
      for (let i = 0; i < cells; i++) {
        const cx = -w / 2 + 0.05 + (i + 0.5) * cellW;
        if (i === 0 && cells >= 4) {
          // 2 closed cabinet doors on side with silver knobs
          g.add(cyl(0.014, 0.014, 0.02, 10, cx, h * 0.26, d / 2 + 0.01, MAT.silver));
          g.add(cyl(0.014, 0.014, 0.02, 10, cx, h * 0.74, d / 2 + 0.01, MAT.silver));
          continue;
        }
        g.add(box(cx - cellW * 0.38, cx + cellW * 0.38, 0.05, h * 0.46, -d / 2 + 0.04, d / 2 + 0.012, MAT.wicker));
      }
      return g;
    }
  },

  cube_chess: {
    type: 'cube_chess',
    name: 'Cube bois & Échiquier',
    category: 'salon',
    defaultDims: { w: 0.50, h: 0.78, d: 0.42 },
    defaultColor: 'lightOak',
    desc: 'Module 1×2 bois clair avec panier osier et échiquier posé.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      g.add(box(-w * 0.36, w * 0.36, 0.05, h * 0.46, -d / 2 - 0.01, d / 2 - 0.06, MAT.wicker));
      g.add(box(-0.16, 0.16, h, h + 0.03, -0.16, 0.16, MAT.darkWood));
      g.add(box(-0.12, 0.12, h + 0.03, h + 0.04, -0.12, 0.12, MAT.whiteFrame));
      return g;
    }
  },

  piano: {
    type: 'piano',
    name: 'Piano numérique',
    category: 'salon',
    defaultDims: { w: 1.36, h: 0.78, d: 0.42 },
    defaultColor: 'blackMetal',
    desc: 'Piano numérique noir avec clavier blanc et pupitre.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, h - 0.16, h, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + 0.02, -w / 2 + 0.08, 0, h - 0.16, -d / 2 + 0.02, d / 2 - 0.02, primaryMat));
      g.add(box(w / 2 - 0.08, w / 2 - 0.02, 0, h - 0.16, -d / 2 + 0.02, d / 2 - 0.02, primaryMat));
      g.add(box(-w / 2 + 0.06, w / 2 - 0.06, h - 0.04, h + 0.01, d / 2 - 0.14, d / 2 + 0.01, MAT.whiteFrame));
      g.add(box(-w * 0.22, w * 0.22, h, h + 0.22, -d / 2 + 0.08, -d / 2 + 0.12, primaryMat));
      return g;
    }
  },

  piano_bench: {
    type: 'piano_bench',
    name: 'Tabouret de piano',
    category: 'salon',
    defaultDims: { w: 0.56, h: 0.50, d: 0.30 },
    defaultColor: 'blackMetal',
    desc: 'Banquette piano assortie.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, h - 0.06, h, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + 0.03, -w / 2 + 0.08, 0, h - 0.06, -d / 2 + 0.02, d / 2 - 0.02, primaryMat));
      g.add(box(w / 2 - 0.08, w / 2 - 0.03, 0, h - 0.06, -d / 2 + 0.02, d / 2 - 0.02, primaryMat));
      return g;
    }
  },

  floor_lamp: {
    type: 'floor_lamp',
    name: 'Lampadaire 5 branches',
    category: 'salon',
    defaultDims: { w: 0.50, h: 1.90, d: 0.50 },
    defaultColor: 'chrome',
    desc: 'Lampadaire chromé design à 5 globes.',
    buildMesh(_w, h, _d, primaryMat) {
      const g = new THREE.Group();
      g.add(cyl(0.18, 0.18, 0.05, 20, 0, 0.025, 0, primaryMat));
      g.add(cyl(0.018, 0.022, h - 0.05, 12, 0, (h - 0.05) / 2 + 0.05, 0, primaryMat));
      for (let i = 0; i < 5; i++) {
        const ang = -0.35 + i * 0.22;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 12), primaryMat);
        head.position.set(-0.22 - i * 0.06, h - 0.05 - i * 0.06, 0.16 + ang * 0.35);
        head.castShadow = true;
        g.add(head);
      }
      return g;
    }
  },

  desk_corner: {
    type: 'desk_corner',
    name: 'Bureau en angle',
    category: 'salon',
    defaultDims: { w: 1.35, h: 0.75, d: 1.80 },
    defaultColor: 'blackMetal',
    desc: 'Grand bureau d\'angle en L avec écran PC.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const topD = Math.min(0.65, d * 0.36);
      const wingW = Math.min(0.65, w * 0.48);
      // North main top
      g.add(box(-w / 2, w / 2, h - 0.04, h, -d / 2, -d / 2 + topD, primaryMat));
      // East wing
      g.add(box(w / 2 - wingW, w / 2, h - 0.04, h, -d / 2 + topD, d / 2, primaryMat));
      // Side legs
      g.add(box(-w / 2 + 0.03, -w / 2 + 0.09, 0, h - 0.04, -d / 2 + 0.02, -d / 2 + topD - 0.02, primaryMat));
      g.add(box(w / 2 - wingW + 0.03, w / 2 - 0.02, 0, h - 0.04, d / 2 - 0.08, d / 2 - 0.02, primaryMat));
      // Monitor on the East wing facing West
      g.add(box(w / 2 - 0.19, w / 2 - 0.15, h + 0.07, h + 0.41, 0.02, 0.58, MAT.charcoal));
      g.add(box(w / 2 - 0.21, w / 2 - 0.13, h, h + 0.07, 0.26, 0.34, primaryMat));
      return g;
    }
  },

  office_chair: {
    type: 'office_chair',
    name: 'Chaise de bureau',
    category: 'salon',
    defaultDims: { w: 0.50, h: 1.02, d: 0.50 },
    defaultColor: 'charcoal',
    desc: 'Fauteuil de bureau pivotant noir.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w * 0.44, w * 0.44, 0.44, 0.49, -d * 0.44, d * 0.44, primaryMat));
      g.add(box(-w * 0.44, w * 0.44, 0.49, h, -d * 0.44, -d * 0.30, primaryMat));
      g.add(cyl(0.03, 0.03, 0.38, 10, 0, 0.25, 0, MAT.blackMetal));
      g.add(cyl(0.24, 0.26, 0.05, 10, 0, 0.03, 0, MAT.blackMetal));
      return g;
    }
  },

  radiator: {
    type: 'radiator',
    name: 'Radiateur mural',
    category: 'salon',
    defaultDims: { w: 1.00, h: 0.70, d: 0.12 },
    defaultColor: 'whiteFrame',
    desc: 'Radiateur panneau blanc standard.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0.16, 0.16 + h, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  rug: {
    type: 'rug',
    name: 'Tapis',
    category: 'salon',
    defaultDims: { w: 2.00, h: 0.02, d: 1.40 },
    defaultColor: 'fabricBeige',
    desc: 'Tapis de sol fin rectangulaire.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const thickness = Math.max(0.012, h);
      const yOffset = 0.006;
      g.add(box(-w / 2, w / 2, yOffset, yOffset + thickness, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  // =======================================================================
  // CUISINE & SALLE À MANGER
  // =======================================================================
  kitchen_counter: {
    type: 'kitchen_counter',
    name: 'Meuble bas cuisine',
    category: 'cuisine',
    defaultDims: { w: 1.20, h: 0.90, d: 0.63 },
    defaultColor: 'lightOak',
    desc: 'Caisson bas cuisine avec plan de travail anthracite et crédence.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h - 0.04, -d / 2, d / 2 - 0.02, primaryMat));
      g.add(box(-w / 2, w / 2, h - 0.04, h, -d / 2, d / 2, MAT.charcoal));
      g.add(box(-w / 2, w / 2, h, h + 0.15, -d / 2, -d / 2 + 0.03, MAT.charcoal));
      return g;
    }
  },

  kitchen_sink_counter: {
    type: 'kitchen_sink_counter',
    name: 'Linéaire cuisine + Évier',
    category: 'cuisine',
    defaultDims: { w: 3.40, h: 0.90, d: 0.63 },
    defaultColor: 'lightOak',
    desc: 'Linéaire bas avec plan anthracite, évier noir et robinet chromé.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h - 0.04, -d / 2, d / 2 - 0.02, primaryMat));
      g.add(box(-w / 2, w / 2, h - 0.04, h, -d / 2, d / 2, MAT.charcoal));
      g.add(box(-w / 2, w / 2, h, h + 0.15, -d / 2, -d / 2 + 0.03, MAT.charcoal));
      // Sink centered
      const sw = Math.min(0.70, w * 0.45);
      g.add(box(-sw / 2, sw / 2, h - 0.01, h + 0.01, -d * 0.30, d * 0.32, MAT.blackMetal));
      g.add(box(-0.02, 0.02, h, h + 0.25, -d / 2 + 0.07, -d / 2 + 0.10, MAT.chrome));
      g.add(box(-0.02, 0.02, h + 0.23, h + 0.26, -d / 2 + 0.07, -d / 2 + 0.24, MAT.chrome));
      return g;
    }
  },

  kitchen_hob_counter: {
    type: 'kitchen_hob_counter',
    name: 'Linéaire cuisine + Plaque',
    category: 'cuisine',
    defaultDims: { w: 1.92, h: 0.90, d: 0.63 },
    defaultColor: 'lightOak',
    desc: 'Linéaire bas avec plaque de cuisson induction noire.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h - 0.04, -d / 2, d / 2 - 0.02, primaryMat));
      g.add(box(-w / 2, w / 2, h - 0.04, h, -d / 2, d / 2, MAT.charcoal));
      const hw = Math.min(0.60, w * 0.45);
      g.add(box(-hw / 2 - 0.25, hw / 2 - 0.25, h, h + 0.015, -0.24, 0.24, MAT.blackMetal));
      return g;
    }
  },

  kitchen_upper: {
    type: 'kitchen_upper',
    name: 'Meubles hauts cuisine',
    category: 'cuisine',
    defaultDims: { w: 1.88, h: 0.75, d: 0.35 },
    defaultColor: 'lightOak',
    desc: 'Caisson haut suspendu bois (modifiable) avec portes noires fixes en façade et étagères ouvertes bois.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const baseY = 1.50;
      const splitX = w * 0.20;
      const cabW = splitX + w / 2;
      const doorT = Math.min(0.022, d * 0.12);
      const zGap = 0.006;
      const carcassFrontZ = d / 2 - doorT - zGap;
      // Caisson gauche piloté par primaryMat (bois clair par défaut)
      g.add(box(-w / 2, splitX, baseY, baseY + h, -d / 2, carcassFrontZ, primaryMat));
      // Portes en façade fixes en noir (MAT.charcoal) avec décalage Z anti Z-fighting
      const doorCount = Math.max(2, Math.round(cabW / 0.55));
      const doorGap = 0.006;
      const doorMargin = Math.min(0.008, cabW * 0.03, h * 0.03);
      const totalInnerW = Math.max(0.04, cabW - doorMargin * 2 - doorGap * (doorCount - 1));
      const singleDoorW = totalInnerW / doorCount;
      for (let i = 0; i < doorCount; i++) {
        const dx1 = -w / 2 + doorMargin + i * (singleDoorW + doorGap);
        const dx2 = dx1 + singleDoorW;
        g.add(
          box(
            dx1,
            dx2,
            baseY + doorMargin,
            baseY + h - doorMargin,
            carcassFrontZ + zGap,
            d / 2,
            MAT.charcoal
          )
        );
      }
      // Étagères ouvertes bois à droite pilotées par primaryMat (décalées de 2 mm pour éviter la coplanarité avec le flanc du caisson)
      const shelfStartX = splitX + 0.002;
      if (w / 2 > shelfStartX + 0.02) {
        g.add(box(shelfStartX, w / 2, baseY, baseY + 0.04, -d / 2, d / 2 - 0.02, primaryMat));
        g.add(
          box(
            shelfStartX,
            w / 2,
            baseY + h * 0.50,
            baseY + h * 0.54,
            -d / 2,
            d / 2 - 0.02,
            primaryMat
          )
        );
      }
      return g;
    }
  },

  kitchen_island: {
    type: 'kitchen_island',
    name: 'Table snack / Presqu\'île',
    category: 'cuisine',
    defaultDims: { w: 1.60, h: 0.91, d: 1.50 },
    defaultColor: 'lightOak',
    desc: 'Presqu\'île snack en L bois clair (décroché côté Sud-Est libre).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const backD = d * 0.44; // bandeau le long de la verrière Nord
      // Bandeau plein contre la verrière Nord (-w/2..+w/2, -d/2..-d/2+backD)
      g.add(box(-w / 2, w / 2, h - 0.05, h, -d / 2, -d / 2 + backD, primaryMat));
      // Avancée vers le Sud côté OUEST (zone jaune pleine : -w/2..w*0.08), Sud-Est (rouge) vide
      g.add(box(-w / 2, w * 0.08, h - 0.05, h, -d / 2 + backD, d / 2, primaryMat));
      // Panneau de fond noir contre le muret Est
      g.add(box(w / 2 - 0.06, w / 2, 0, h - 0.05, -d / 2, -d / 2 + backD, MAT.charcoal));
      // Pied métal noir à l'angle Sud-Ouest de l'avancée
      g.add(box(-w / 2 + 0.05, -w / 2 + 0.13, 0, h - 0.05, d / 2 - 0.10, d / 2 - 0.02, MAT.blackMetal));
      return g;
    }
  },

  oven_column: {
    type: 'oven_column',
    name: 'Colonne Four + Micro-ondes',
    category: 'cuisine',
    defaultDims: { w: 0.70, h: 2.20, d: 0.63 },
    defaultColor: 'lightOak',
    desc: 'Colonne haute bois (modifiable) avec portes noires fixes en façade, four et micro-ondes intégrés.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const doorT = Math.min(0.018, d * 0.12);
      const zGap = 0.006;
      const doorMargin = Math.min(0.008, w * 0.03, h * 0.03);
      const doorZ1 = -d / 2 - zGap - doorT;
      const doorZ2 = -d / 2 - zGap;
      const doorX1 = -w / 2 + doorMargin;
      const doorX2 = w / 2 - doorMargin;
      const ovenY1 = 0.85;
      const ovenY2 = 1.38;
      const microY1 = 1.42;
      const microY2 = 1.78;
      const doorGapY = 0.02;
      // Caisson complet piloté par primaryMat (bois clair par défaut)
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      // Portes en façade (placard bas sous le four, placard haut au-dessus du micro-ondes) fixes en noir (MAT.charcoal), décalées de 0.006 m en -Z
      if (ovenY1 - doorGapY > doorMargin + 0.05) {
        g.add(box(doorX1, doorX2, doorMargin, ovenY1 - doorGapY, doorZ1, doorZ2, MAT.charcoal));
      }
      if (h - doorMargin > microY2 + doorGapY + 0.05) {
        g.add(box(doorX1, doorX2, microY2 + doorGapY, h - doorMargin, doorZ1, doorZ2, MAT.charcoal));
      }
      // Façades four et micro-ondes encastrées devant le caisson (-Z), sans Z-fighting
      g.add(box(-w / 2 + 0.05, w / 2 - 0.05, ovenY1, ovenY2, -d / 2 - 0.02, -d / 2 + 0.01, MAT.silver));
      g.add(box(-w / 2 + 0.05, w / 2 - 0.05, microY1, microY2, -d / 2 - 0.02, -d / 2 + 0.01, MAT.silver));
      return g;
    }
  },

  fridge: {
    type: 'fridge',
    name: 'Réfrigérateur',
    category: 'cuisine',
    defaultDims: { w: 0.80, h: 1.95, d: 0.63 },
    defaultColor: 'silver',
    desc: 'Réfrigérateur gris inox 2 portes.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + 0.02, w / 2 - 0.02, 0.88, 0.90, d / 2 - 0.01, d / 2 + 0.015, MAT.charcoal));
      return g;
    }
  },

  bar_stool: {
    type: 'bar_stool',
    name: 'Tabouret de bar',
    category: 'cuisine',
    defaultDims: { w: 0.38, h: 0.86, d: 0.36 },
    defaultColor: 'teal',
    desc: 'Tabouret haut dossier bas sur pieds bois clair.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0.62, 0.68, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2, w / 2, 0.68, h, d / 2 - 0.05, d / 2, primaryMat));
      [[-w * 0.39, -d * 0.39], [w * 0.39, -d * 0.39], [-w * 0.39, d * 0.39], [w * 0.39, d * 0.39]].forEach(([lx, lz]) => {
        g.add(box(lx - 0.02, lx + 0.02, 0, 0.62, lz - 0.02, lz + 0.02, MAT.lightOak));
      });
      return g;
    }
  },

  dining_table: {
    type: 'dining_table',
    name: 'Table à manger',
    category: 'cuisine',
    defaultDims: { w: 1.90, h: 0.76, d: 0.95 },
    defaultColor: 'mediumOak',
    desc: 'Table bois massif rectangulaire.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, h - 0.06, h, -d / 2, d / 2, primaryMat));
      [[-w / 2 + 0.15, -d / 2 + 0.12], [w / 2 - 0.15, -d / 2 + 0.12], [-w / 2 + 0.15, d / 2 - 0.12], [w / 2 - 0.15, d / 2 - 0.12]].forEach(([lx, lz]) => {
        g.add(box(lx - 0.04, lx + 0.04, 0, h - 0.06, lz - 0.04, lz + 0.04, primaryMat));
      });
      return g;
    }
  },

  dining_bench: {
    type: 'dining_bench',
    name: 'Banc bois',
    category: 'cuisine',
    defaultDims: { w: 1.60, h: 0.46, d: 0.34 },
    defaultColor: 'mediumOak',
    desc: 'Banc rectangulaire en bois massif.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, h - 0.04, h, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + 0.10, -w / 2 + 0.18, 0, h - 0.04, -d / 2 + 0.04, d / 2 - 0.04, primaryMat));
      g.add(box(w / 2 - 0.18, w / 2 - 0.10, 0, h - 0.04, -d / 2 + 0.04, d / 2 - 0.04, primaryMat));
      return g;
    }
  },

  dining_chair: {
    type: 'dining_chair',
    name: 'Chaise bois',
    category: 'cuisine',
    defaultDims: { w: 0.44, h: 0.92, d: 0.44 },
    defaultColor: 'mediumOak',
    desc: 'Chaise de salle à manger bois massif avec dossier en croix (X).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0.43, 0.47, -d / 2, d / 2, primaryMat));
      // Backrest outer frame + X crossbars
      g.add(box(-w / 2, -w / 2 + 0.045, 0.47, h, -d / 2, -d / 2 + 0.045, primaryMat));
      g.add(box(w / 2 - 0.045, w / 2, 0.47, h, -d / 2, -d / 2 + 0.045, primaryMat));
      g.add(box(-w / 2, w / 2, h - 0.055, h, -d / 2, -d / 2 + 0.045, primaryMat));
      const xLen = Math.hypot(w - 0.08, h - 0.54);
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.032, xLen, 0.026), primaryMat);
      b1.position.set(0, (0.49 + h - 0.05) / 2, -d / 2 + 0.022);
      b1.rotation.z = Math.atan2(w - 0.08, h - 0.54);
      g.add(b1);
      const b2 = b1.clone();
      b2.rotation.z = -b1.rotation.z;
      g.add(b2);
      [[-w * 0.43, -d * 0.43], [w * 0.43, -d * 0.43], [-w * 0.43, d * 0.43], [w * 0.43, d * 0.43]].forEach(([lx, lz]) => {
        g.add(box(lx - 0.02, lx + 0.02, 0, 0.43, lz - 0.02, lz + 0.02, primaryMat));
      });
      return g;
    }
  },

  buffet: {
    type: 'buffet',
    name: 'Buffet bas',
    category: 'cuisine',
    defaultDims: { w: 0.60, h: 0.90, d: 2.20 },
    defaultColor: 'lightOak',
    desc: 'Buffet bas chêne clair avec plateau noir anthracite.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2 - 0.02, 0, h - 0.04, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2, w / 2, h - 0.04, h, -d / 2, d / 2, MAT.charcoal));
      return g;
    }
  },

  wine_cellar: {
    type: 'wine_cellar',
    name: 'Cave à vin',
    category: 'cuisine',
    defaultDims: { w: 0.60, h: 0.90, d: 0.70 },
    defaultColor: 'blackMetal',
    desc: 'Cave à vin noire vitrée.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2 - 0.02, 0, h - 0.04, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2, w / 2, h - 0.04, h, -d / 2, d / 2, MAT.charcoal));
      g.add(box(w / 2 - 0.03, w / 2 - 0.01, 0.08, h - 0.10, -d / 2 + 0.07, d / 2 - 0.07, MAT.glass));
      return g;
    }
  },

  // =======================================================================
  // TERRASSE & JARDIN
  // =======================================================================
  outdoor_table: {
    type: 'outdoor_table',
    name: 'Table extérieure alu',
    category: 'exterieur',
    defaultDims: { w: 2.20, h: 0.74, d: 1.00 },
    defaultColor: 'aluBlack',
    desc: 'Table aluminium de terrasse.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, h - 0.04, h, -d / 2, d / 2, primaryMat));
      [[-w / 2 + 0.08, -d / 2 + 0.08], [w / 2 - 0.08, -d / 2 + 0.08], [-w / 2 + 0.08, d / 2 - 0.08], [w / 2 - 0.08, d / 2 - 0.08]].forEach(([lx, lz]) => {
        g.add(box(lx - 0.03, lx + 0.03, 0, h - 0.04, lz - 0.03, lz + 0.03, primaryMat));
      });
      return g;
    }
  },

  outdoor_armchair: {
    type: 'outdoor_armchair',
    name: 'Fauteuil extérieur',
    category: 'exterieur',
    defaultDims: { w: 0.58, h: 0.80, d: 0.58 },
    defaultColor: 'sageGreen',
    desc: 'Fauteuil aluminium d\'extérieur à lattes fines avec accoudoirs tubulaires.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const legR = Math.min(0.015, w * 0.032, d * 0.032);
      const seatY = h * 0.52;
      const armY = h * 0.76;
      const backTilt = Math.min(0.09, d * 0.16);
      const lx = Math.max(0.08, w / 2 - legR - 0.01);
      const frontZ = Math.max(0.08, d / 2 - legR - 0.01);
      const backZ = -Math.max(0.08, d / 2 - legR - 0.01) + backTilt * 0.35;
      const up = new THREE.Vector3(0, 1, 0);

      // 4 pieds tubulaires fins
      [-lx, lx].forEach((px) => {
        // Pied avant vertical
        g.add(cyl(legR * 0.9, legR * 0.8, armY, 10, px, armY / 2, frontZ, primaryMat));
        // Montant arrière incliné formant le pied + le cadre du dossier
        const botPt = new THREE.Vector3(px, 0, backZ);
        const topPt = new THREE.Vector3(px, h - legR, backZ - backTilt);
        const dir = new THREE.Vector3().subVectors(topPt, botPt);
        const mid = new THREE.Vector3().addVectors(topPt, botPt).multiplyScalar(0.5);
        const backPost = cyl(legR * 0.9, legR * 0.8, dir.length(), 10, mid.x, mid.y, mid.z, primaryMat);
        backPost.quaternion.setFromUnitVectors(up, dir.normalize());
        g.add(backPost);

        // Rail latéral d'assise
        g.add(box(px - legR, px + legR, seatY - 0.025, seatY, backZ + 0.01, frontZ - 0.01, primaryMat));
        // Accoudoir tubulaire reliant pied avant et montant arrière
        const t = Math.min(1, Math.max(0, armY / (h - legR)));
        const armBackZ = backZ - backTilt * t;
        g.add(box(px - legR * 1.1, px + legR * 1.1, armY - 0.014, armY + 0.014, armBackZ + legR, frontZ + legR, primaryMat));
      });

      // Traverse haute du dossier
      g.add(box(-lx + legR, lx - legR, h - 0.032, h, backZ - backTilt - legR, backZ - backTilt + legR, primaryMat));

      // Assise composée de 4 lattes horizontales parallèles (selon X)
      const seatD = Math.max(0.10, frontZ - backZ - 0.04);
      const seatSlats = 4;
      const slatGap = Math.min(0.018, (seatD / seatSlats) * 0.24);
      const slatDepth = Math.max(0.02, (seatD - slatGap * (seatSlats - 1)) / seatSlats);
      for (let i = 0; i < seatSlats; i++) {
        const sz1 = backZ + 0.02 + i * (slatDepth + slatGap);
        g.add(box(-lx + legR + 0.004, lx - legR - 0.004, seatY + 0.002, seatY + 0.020, sz1, sz1 + slatDepth, primaryMat));
      }

      // Dossier composé de 3 lattes horizontales légèrement inclinées
      const backSlats = 3;
      const yStart = seatY + (h - seatY) * 0.30;
      const yEnd = h - 0.05;
      const slatH = Math.max(0.03, ((yEnd - yStart) / backSlats) * 0.72);
      const tiltAngle = Math.atan2(backTilt, h - legR);
      for (let i = 0; i < backSlats; i++) {
        const sy = yStart + (i / (backSlats - 1)) * (yEnd - yStart - slatH * 0.5);
        const t = sy / Math.max(0.1, h - legR);
        const sz = backZ - backTilt * t;
        const slat = box(-lx + legR + 0.004, lx - legR - 0.004, -slatH / 2, slatH / 2, -0.009, 0.009, primaryMat);
        slat.position.set(0, sy, sz);
        slat.rotation.x = -tiltAngle;
        g.add(slat);
      }
      return g;
    }
  },

  chaise_jardin_verte: {
    type: 'chaise_jardin_verte',
    name: 'Chaise de jardin verte (lattes)',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 0.62, h: 0.80, d: 0.64 },
    defaultColor: 'sageGreen',
    desc: 'Fauteuil de jardin aluminium à lattes (assise 4 lattes, dossier 3 lattes incliné et accoudoirs tubulaires), autonome.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const legR = Math.min(0.015, w * 0.028, d * 0.028);
      const seatY = h * 0.525;
      const armY = h * 0.765;
      const backTilt = Math.min(0.11, d * 0.17);
      const lx = Math.max(0.10, w / 2 - legR - 0.012);
      const frontZ = Math.max(0.10, d / 2 - legR - 0.012);
      const backZ = -Math.max(0.10, d / 2 - legR - 0.012) + backTilt * 0.45;
      const up = new THREE.Vector3(0, 1, 0);

      [-lx, lx].forEach((px) => {
        // Pied avant tubulaire légèrement galbé vers le bas
        g.add(cyl(legR * 0.92, legR * 0.78, armY, 12, px, armY / 2, frontZ, primaryMat));
        // Montant arrière incliné (~10°) continu du sol jusqu'au sommet du dossier
        const botPt = new THREE.Vector3(px, 0, backZ + backTilt * 0.25);
        const topPt = new THREE.Vector3(px, h - legR, backZ - backTilt);
        const dir = new THREE.Vector3().subVectors(topPt, botPt);
        const mid = new THREE.Vector3().addVectors(topPt, botPt).multiplyScalar(0.5);
        const backPost = cyl(legR * 0.92, legR * 0.78, dir.length(), 12, mid.x, mid.y, mid.z, primaryMat);
        backPost.quaternion.setFromUnitVectors(up, dir.normalize());
        g.add(backPost);

        // Rail latéral supportant les lattes d'assise
        g.add(box(px - legR * 0.9, px + legR * 0.9, seatY - 0.024, seatY, backZ + 0.015, frontZ - 0.015, primaryMat));

        // Accoudoir tubulaire reliant le pied avant au montant arrière
        const tArm = Math.min(1, Math.max(0, armY / (h - legR)));
        const armBackZ = (backZ + backTilt * 0.25) + (backZ - backTilt - (backZ + backTilt * 0.25)) * tArm;
        g.add(box(px - legR * 1.15, px + legR * 1.15, armY - 0.014, armY + 0.014, armBackZ + legR, frontZ + legR, primaryMat));
      });

      // Traverse tubulaire haute du dossier
      g.add(box(-lx + legR, lx - legR, h - 0.030, h, backZ - backTilt - legR, backZ - backTilt + legR, primaryMat));

      // Assise : 4 lattes horizontales parallèles selon X, légèrement espacées
      const seatD = Math.max(0.12, frontZ - backZ - 0.05);
      const seatSlats = 4;
      const slatGap = Math.min(0.02, (seatD / seatSlats) * 0.25);
      const slatDepth = Math.max(0.025, (seatD - slatGap * (seatSlats - 1)) / seatSlats);
      for (let i = 0; i < seatSlats; i++) {
        const sz1 = backZ + 0.025 + i * (slatDepth + slatGap);
        g.add(box(-lx + legR + 0.004, lx - legR - 0.004, seatY + 0.002, seatY + 0.020, sz1, sz1 + slatDepth, primaryMat));
      }

      // Dossier : 3 lattes horizontales parallèles légèrement inclinées avec jour sous la première latte
      const backSlats = 3;
      const yStart = seatY + (h - seatY) * 0.28;
      const yEnd = h - 0.052;
      const slatH = Math.max(0.032, ((yEnd - yStart) / backSlats) * 0.72);
      const totalBackDz = backTilt * 1.25;
      const tiltAngle = Math.atan2(totalBackDz, Math.max(0.1, h - legR));
      for (let i = 0; i < backSlats; i++) {
        const sy = yStart + (i / (backSlats - 1)) * (yEnd - yStart - slatH * 0.5);
        const t = Math.min(1, Math.max(0, sy / Math.max(0.1, h - legR)));
        const sz = (backZ + backTilt * 0.25) - totalBackDz * t;
        const slat = box(-lx + legR + 0.004, lx - legR - 0.004, -slatH / 2, slatH / 2, -0.009, 0.009, primaryMat);
        slat.position.set(0, sy, sz);
        slat.rotation.x = -tiltAngle;
        g.add(slat);
      }
      return g;
    }
  },

  outdoor_chair: {
    type: 'outdoor_chair',
    name: 'Chaise extérieure alu',
    category: 'exterieur',
    defaultDims: { w: 0.44, h: 0.84, d: 0.44 },
    defaultColor: 'aluBlue',
    desc: 'Chaise de terrasse en aluminium sans accoudoirs.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0.42, 0.46, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2, w / 2, 0.46, h, -d / 2, -d / 2 + 0.04, primaryMat));
      [[-w * 0.44, -d * 0.44], [w * 0.44, -d * 0.44], [-w * 0.44, d * 0.44], [w * 0.44, d * 0.44]].forEach(([lx, lz]) => {
        g.add(box(lx - 0.015, lx + 0.015, 0, 0.42, lz - 0.015, lz + 0.015, primaryMat));
      });
      return g;
    }
  },

  lounge_table: {
    type: 'lounge_table',
    name: 'Table basse jardin',
    category: 'exterieur',
    defaultDims: { w: 0.43, h: 0.40, d: 0.44 },
    defaultColor: 'sageGreen',
    desc: 'Petite table basse carrée de salon de jardin.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, h - 0.04, h, -d / 2, d / 2, primaryMat));
      [[-w * 0.43, -d * 0.43], [w * 0.43, -d * 0.43], [-w * 0.43, d * 0.43], [w * 0.43, d * 0.43]].forEach(([lx, lz]) => {
        g.add(box(lx - 0.015, lx + 0.015, 0, h - 0.04, lz - 0.015, lz + 0.015, primaryMat));
      });
      return g;
    }
  },

  parasol_base: {
    type: 'parasol_base',
    name: 'Pied de parasol',
    category: 'exterieur',
    defaultDims: { w: 0.50, h: 0.08, d: 0.50 },
    defaultColor: 'charcoal',
    desc: 'Socle de parasol rond lesté.',
    buildMesh(w, h, _d, primaryMat) {
      const g = new THREE.Group();
      g.add(cyl(w * 0.46, w * 0.50, h, 20, 0, h / 2, 0, primaryMat));
      return g;
    }
  },

  parasol_closed: {
    type: 'parasol_closed',
    name: 'Parasol fermé',
    category: 'exterieur',
    defaultDims: { w: 0.36, h: 2.30, d: 0.36 },
    defaultColor: 'parasolBlue',
    desc: 'Parasol droit fermé sur mât anthracite.',
    buildMesh(w, h, _d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(cyl(0.025, 0.025, h, 10, 0, h / 2, 0, MAT.charcoal));
      const fold = new THREE.Mesh(new THREE.ConeGeometry(w * 0.45, h * 0.58, 12), primaryMat);
      fold.position.set(0, h * 0.72, 0);
      fold.castShadow = true;
      g.add(fold);
      return g;
    }
  },

  bbq: {
    type: 'bbq',
    name: 'Barbecue',
    category: 'exterieur',
    defaultDims: { w: 0.80, h: 1.09, d: 0.60 },
    defaultColor: 'blackMetal',
    desc: 'Barbecue noir de jardin (avec housse).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  side_table_bbq: {
    type: 'side_table_bbq',
    name: 'Table desserte BBQ',
    category: 'exterieur',
    defaultDims: { w: 0.45, h: 0.85, d: 0.90 },
    defaultColor: 'blackMetal',
    desc: 'Table d\'appoint extérieure métal noir près du barbecue.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, h - 0.04, h, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + 0.03, w / 2 - 0.03, 0.18, 0.21, -d / 2 + 0.03, d / 2 - 0.03, primaryMat));
      [[-w / 2 + 0.03, -d / 2 + 0.03], [w / 2 - 0.03, -d / 2 + 0.03], [-w / 2 + 0.03, d / 2 - 0.03], [w / 2 - 0.03, d / 2 - 0.03]].forEach(([lx, lz]) => {
        g.add(box(lx - 0.018, lx + 0.018, 0, h - 0.04, lz - 0.018, lz + 0.018, primaryMat));
      });
      return g;
    }
  },

  claustra: {
    type: 'claustra',
    name: 'Claustra bois',
    category: 'exterieur',
    defaultDims: { w: 1.70, h: 1.80, d: 0.08 },
    defaultColor: 'claustra',
    desc: 'Panneau claustra en bois à sommet arrondi.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const bodyH = Math.max(0.5, h - 0.25);
      g.add(box(-w / 2, w / 2, 0, bodyH, -d / 2, d / 2, primaryMat));
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, d, 16, 1, false, 0, Math.PI), primaryMat);
      arch.rotation.z = Math.PI / 2;
      arch.rotation.y = Math.PI / 2;
      arch.scale.set(1, 0.30, 1);
      arch.position.set(0, bodyH, 0);
      arch.castShadow = true;
      g.add(arch);
      return g;
    }
  },

  garden_slab: {
    type: 'garden_slab',
    name: 'Dalle gravier / béton',
    category: 'exterieur',
    defaultDims: { w: 2.50, h: 0.03, d: 3.10 },
    defaultColor: 'gravel',
    defaultY: -0.50,
    desc: 'Dalle extérieure modulable (coin barbecue, abri, salon de jardin).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  tree: {
    type: 'tree',
    name: 'Arbre / Arbuste',
    category: 'exterieur',
    defaultDims: { w: 1.60, h: 2.20, d: 1.60 },
    defaultColor: 'foliageLight',
    defaultY: -0.50,
    desc: 'Arbre de jardin (figuier, olivier, arbuste).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const trunkH = h * 0.42;
      const crownR = Math.min(w, d) * 0.50;
      g.add(cyl(0.07, 0.11, trunkH, 10, 0, trunkH / 2, 0, MAT.darkWood));
      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(crownR, 1), primaryMat);
      crown.position.set(0, trunkH + crownR * 0.65, 0);
      crown.castShadow = true;
      crown.receiveShadow = true;
      g.add(crown);
      return g;
    }
  },

  potted_plant: {
    type: 'potted_plant',
    name: 'Plante en pot',
    category: 'exterieur',
    defaultDims: { w: 0.45, h: 1.10, d: 0.45 },
    defaultColor: 'foliageDark',
    desc: 'Plante verte décorative en pot terre cuite.',
    buildMesh(w, h, _d, primaryMat, MAT) {
      const g = new THREE.Group();
      const potH = h * 0.34;
      g.add(cyl(w * 0.36, w * 0.25, potH, 14, 0, potH / 2, 0, MAT.terracotta));
      const foliage = new THREE.Mesh(new THREE.DodecahedronGeometry(w * 0.44, 1), primaryMat);
      foliage.position.set(0, potH + h * 0.32, 0);
      foliage.castShadow = true;
      g.add(foliage);
      return g;
    }
  },

  car: {
    type: 'car',
    name: 'Voiture citadine',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 3.62, h: 1.54, d: 1.65 },
    defaultColor: 'carSlate',
    desc: 'Voiture citadine compacte à hayon quasi vertical, vitres teintées, rétroviseurs et jantes alliage.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const wheelR = Math.min(h * 0.215, w * 0.088, 0.34);
      const tireW = Math.min(d * 0.13, 0.21);
      const wheelZ = Math.max(0.05, d / 2 - tireW / 2 - 0.008);
      const frontAxleX = w * 0.335;
      const rearAxleX = -w * 0.335;

      const bodyOuterZ = Math.max(0.08, wheelZ - tireW * 0.18);
      const bevelZ = Math.min(0.04, bodyOuterZ * 0.10);
      const bevelXY = Math.min(0.032, w * 0.011, h * 0.024);
      const bodyExtrudeD = Math.max(0.08, (bodyOuterZ - bevelZ) * 2);

      const bodyBot = wheelR * 0.54;
      const beltY = h * 0.565;
      const roofY = h * 0.945 - bevelXY;

      // Silhouette latérale compacte (avant +X, hayon quasi vertical -X)
      const bodyShape = new THREE.Shape();
      bodyShape.moveTo(-w * 0.455 + bevelXY, bodyBot + 0.03);
      bodyShape.lineTo(w * 0.445 - bevelXY, bodyBot + 0.015);
      bodyShape.quadraticCurveTo(w * 0.485 - bevelXY, bodyBot + 0.03, w * 0.485 - bevelXY, bodyBot + 0.11);
      bodyShape.lineTo(w * 0.478 - bevelXY, h * 0.41);
      bodyShape.quadraticCurveTo(w * 0.468 - bevelXY, h * 0.48, w * 0.425, h * 0.51);
      bodyShape.lineTo(w * 0.275, beltY);
      bodyShape.lineTo(w * 0.065, roofY - 0.022);
      bodyShape.quadraticCurveTo(-w * 0.12, roofY + 0.012, -w * 0.355, roofY - 0.028);
      bodyShape.quadraticCurveTo(-w * 0.405, roofY - 0.048, -w * 0.435, h * 0.72);
      bodyShape.lineTo(-w * 0.476 + bevelXY, h * 0.45);
      bodyShape.lineTo(-w * 0.482 + bevelXY, bodyBot + 0.11);
      bodyShape.quadraticCurveTo(-w * 0.482 + bevelXY, bodyBot + 0.035, -w * 0.455 + bevelXY, bodyBot + 0.03);

      const bodyGeom = new THREE.ExtrudeGeometry(bodyShape, {
        depth: bodyExtrudeD,
        bevelEnabled: true,
        bevelThickness: bevelZ,
        bevelSize: bevelXY,
        bevelSegments: 2,
        curveSegments: 8,
      });
      bodyGeom.translate(0, 0, -bodyExtrudeD / 2);
      const bodyMesh = new THREE.Mesh(bodyGeom, primaryMat);
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      g.add(bodyMesh);

      // Soubassement sombre central et bas de caisse latéraux (non coplanaires)
      g.add(box(-w * 0.44, w * 0.44, bodyBot - 0.015, bodyBot + 0.015, -bodyOuterZ * 0.88, bodyOuterZ * 0.88, MAT.charcoal));
      [-1, 1].forEach((side) => {
        const zBase = side * bodyOuterZ;
        g.add(
          box(
            rearAxleX + wheelR * 1.06,
            frontAxleX - wheelR * 1.06,
            bodyBot + 0.01,
            bodyBot + 0.055,
            side > 0 ? zBase - 0.008 : zBase - 0.012,
            side > 0 ? zBase + 0.012 : zBase + 0.008,
            MAT.charcoal
          )
        );
      });

      // Pare-chocs avant (+X) et arrière (-X) + calandre discrète
      const bumpHalfZ = bodyOuterZ * 0.94;
      g.add(box(w * 0.458, w * 0.495, bodyBot + 0.025, h * 0.29, -bumpHalfZ, bumpHalfZ, primaryMat));
      g.add(box(w * 0.478, w * 0.498, bodyBot + 0.055, h * 0.22, -bumpHalfZ * 0.62, bumpHalfZ * 0.62, MAT.blackMetal));
      // Calandre supérieure entre phares
      g.add(box(w * 0.466, w * 0.486, h * 0.34, h * 0.405, -bumpHalfZ * 0.48, bumpHalfZ * 0.48, MAT.blackMetal));
      g.add(box(w * 0.486, w * 0.491, h * 0.365, h * 0.382, -bumpHalfZ * 0.40, bumpHalfZ * 0.40, MAT.chrome));

      // Pare-chocs arrière et diffuseur noir discret
      g.add(box(-w * 0.495, -w * 0.458, bodyBot + 0.03, h * 0.31, -bumpHalfZ, bumpHalfZ, primaryMat));
      g.add(box(-w * 0.498, -w * 0.480, bodyBot + 0.04, h * 0.14, -bumpHalfZ * 0.70, bumpHalfZ * 0.70, MAT.charcoal));

      // Pare-brise incliné en verre teinté (décalé selon la normale pour zéro Z-fighting)
      const wsX1 = w * 0.275;
      const wsY1 = beltY;
      const wsX2 = w * 0.065;
      const wsY2 = roofY - 0.022;
      const wsDx = wsX2 - wsX1;
      const wsDy = wsY2 - wsY1;
      const wsLen = Math.hypot(wsDx, wsDy) * 0.90;
      const wsAngle = Math.atan2(wsDy, wsDx);
      const wsNormLen = Math.max(0.001, Math.hypot(wsDx, wsDy));
      const wsNx = -wsDy / wsNormLen;
      const wsNy = wsDx / wsNormLen;
      const wsSign = wsNx >= 0 ? 1 : -1;
      const wsOff = bevelXY + 0.014;
      const wsMesh = new THREE.Mesh(
        new THREE.BoxGeometry(wsLen, 0.018, bodyOuterZ * 1.62),
        MAT.tintedGlass
      );
      wsMesh.position.set((wsX1 + wsX2) / 2 + wsSign * wsNx * wsOff, (wsY1 + wsY2) / 2 + wsSign * wsNy * wsOff, 0);
      wsMesh.rotation.z = wsAngle;
      wsMesh.castShadow = true;
      g.add(wsMesh);

      // Hayon arrière vitré noir brillant (signature citadine compacte)
      const rwX1 = -w * 0.365;
      const rwY1 = roofY - 0.036;
      const rwX2 = -w * 0.472;
      const rwY2 = h * 0.46;
      const rwDx = rwX2 - rwX1;
      const rwDy = rwY2 - rwY1;
      const rwLen = Math.hypot(rwDx, rwDy) * 0.92;
      const rwAngle = Math.atan2(rwDy, rwDx);
      const rwNormLen = Math.max(0.001, Math.hypot(rwDx, rwDy));
      const rwNx = -rwDy / rwNormLen;
      const rwNy = rwDx / rwNormLen;
      const rwSign = rwNx <= 0 ? 1 : -1;
      const rwOff = bevelXY + 0.016;
      const rwMesh = new THREE.Mesh(
        new THREE.BoxGeometry(rwLen, 0.02, bodyOuterZ * 1.56),
        MAT.tintedGlass
      );
      rwMesh.position.set((rwX1 + rwX2) / 2 + rwSign * rwNx * rwOff, (rwY1 + rwY2) / 2 + rwSign * rwNy * rwOff, 0);
      rwMesh.rotation.z = rwAngle;
      rwMesh.castShadow = true;
      g.add(rwMesh);

      // Bandeau noir horizontal en bas de hayon arrière
      g.add(box(-w * 0.490, -w * 0.466, h * 0.38, h * 0.46, -bodyOuterZ * 0.68, bodyOuterZ * 0.68, MAT.blackMetal));

      // Vitres latérales teintées + montant central B + poignées + rétroviseurs
      const winShape = new THREE.Shape();
      winShape.moveTo(-w * 0.355, beltY + 0.03);
      winShape.lineTo(w * 0.215, beltY + 0.03);
      winShape.lineTo(w * 0.055, roofY - 0.065);
      winShape.lineTo(-w * 0.335, roofY - 0.072);
      winShape.closePath();
      const winGeom = new THREE.ExtrudeGeometry(winShape, { depth: 0.01, bevelEnabled: false });

      [-1, 1].forEach((side) => {
        const winMesh = new THREE.Mesh(winGeom, MAT.tintedGlass);
        winMesh.position.set(0, 0, side > 0 ? bodyOuterZ + 0.002 : -bodyOuterZ - 0.012);
        g.add(winMesh);

        // Montant central B sombre (décalé de 5 mm par rapport à la vitre)
        const pillarZ1 = side > 0 ? bodyOuterZ + 0.010 : -bodyOuterZ - 0.018;
        const pillarZ2 = side > 0 ? bodyOuterZ + 0.018 : -bodyOuterZ - 0.010;
        g.add(box(-w * 0.085, -w * 0.055, beltY + 0.028, roofY - 0.064, pillarZ1, pillarZ2, MAT.charcoal));

        // Poignées de portes avant discrètes
        g.add(
          box(
            -w * 0.01,
            w * 0.045,
            beltY - h * 0.075,
            beltY - h * 0.052,
            side > 0 ? bodyOuterZ + 0.006 : -bodyOuterZ - 0.018,
            side > 0 ? bodyOuterZ + 0.018 : -bodyOuterZ - 0.006,
            MAT.blackMetal
          )
        );

        // Rétroviseurs extérieurs (bras + coque noire brillante)
        const mirOut = Math.min(d / 2 - 0.01, bodyOuterZ + 0.115);
        const mirIn = bodyOuterZ - 0.005;
        g.add(
          box(
            w * 0.155,
            w * 0.185,
            beltY + 0.015,
            beltY + 0.04,
            side > 0 ? mirIn : -mirOut * 0.94,
            side > 0 ? mirOut * 0.94 : -mirIn,
            MAT.blackMetal
          )
        );
        g.add(
          box(
            w * 0.140,
            w * 0.205,
            beltY + 0.025,
            beltY + 0.115,
            side > 0 ? bodyOuterZ + 0.04 : -mirOut,
            side > 0 ? mirOut : -bodyOuterZ - 0.04,
            MAT.blackMetal
          )
        );
      });

      // Phares avant blancs (+X)
      const lightZMin = bodyOuterZ * 0.46;
      const lightZMax = bodyOuterZ * 0.88;
      [-1, 1].forEach((side) => {
        const z1 = side > 0 ? lightZMin : -lightZMax;
        const z2 = side > 0 ? lightZMax : -lightZMin;
        g.add(box(w * 0.448, w * 0.486, h * 0.355, h * 0.445, z1, z2, MAT.chrome));
        g.add(box(w * 0.478, w * 0.491, h * 0.365, h * 0.435, z1 + 0.012, z2 - 0.012, MAT.ceramicWhite));
      });

      // Feux arrière rouges (-X) avec insert blanc de recul
      const tailZMin = bodyOuterZ * 0.54;
      const tailZMax = bodyOuterZ * 0.90;
      [-1, 1].forEach((side) => {
        const z1 = side > 0 ? tailZMin : -tailZMax;
        const z2 = side > 0 ? tailZMax : -tailZMin;
        g.add(box(-w * 0.492, -w * 0.460, h * 0.38, h * 0.52, z1, z2, MAT.ornamentRed));
        g.add(box(-w * 0.496, -w * 0.486, h * 0.42, h * 0.47, z1 + 0.02, z2 - 0.02, MAT.whiteFrame));
      });

      // Petite antenne de toit arrière (plafonnée à h)
      const antTop = Math.min(h, roofY + bevelXY + Math.min(0.11, h * 0.075));
      if (antTop > roofY + bevelXY + 0.015) {
        addStrut(
          g,
          new THREE.Vector3(-w * 0.25, roofY + bevelXY - 0.005, 0),
          new THREE.Vector3(-w * 0.31, antTop, 0),
          0.006,
          MAT.blackMetal,
          8
        );
      }

      // 4 roues cylindriques (pneus noirs + jantes alliage grises décalées en Z)
      const wheelCoords: [number, number][] = [
        [rearAxleX, -wheelZ],
        [frontAxleX, -wheelZ],
        [rearAxleX, wheelZ],
        [frontAxleX, wheelZ],
      ];
      wheelCoords.forEach(([wx, wz]) => {
        const side = wz >= 0 ? 1 : -1;
        const tire = cyl(wheelR, wheelR, tireW, 24, wx, wheelR, wz, MAT.charcoal);
        tire.rotation.x = Math.PI / 2;
        g.add(tire);

        // Jante alliage grise sur la face extérieure
        const rimR = wheelR * 0.66;
        const rimZ = wz + side * (tireW / 2 + 0.003);
        const rim = cyl(rimR, rimR, 0.006, 20, wx, wheelR, rimZ, MAT.silver);
        rim.rotation.x = Math.PI / 2;
        g.add(rim);

        // Disque central sombre en retrait visuel pour relief
        const innerR = wheelR * 0.48;
        const innerZ = wz + side * (tireW / 2 + 0.007);
        const innerDisc = cyl(innerR, innerR, 0.004, 16, wx, wheelR, innerZ, MAT.charcoal);
        innerDisc.rotation.x = Math.PI / 2;
        g.add(innerDisc);

        // 5 branches alliage + moyeu central
        const spokeZ = wz + side * (tireW / 2 + 0.010);
        for (let s = 0; s < 5; s++) {
          const ang = (s * Math.PI * 2) / 5;
          const spoke = new THREE.Mesh(
            new THREE.BoxGeometry(rimR * 1.65, wheelR * 0.095, 0.005),
            MAT.silver
          );
          spoke.position.set(wx, wheelR, spokeZ);
          spoke.rotation.z = ang;
          g.add(spoke);
        }
        const cap = cyl(wheelR * 0.16, wheelR * 0.16, 0.008, 12, wx, wheelR, wz + side * (tireW / 2 + 0.012), MAT.chrome);
        cap.rotation.x = Math.PI / 2;
        g.add(cap);
      });

      return g;
    }
  },

  // =======================================================================
  // ARCHITECTURE / PLAN (MURS, CLOISONS, FENÊTRES, PORTES-FENÊTRES)
  // =======================================================================
  wall_ext: {
    type: 'wall_ext',
    name: 'Mur extérieur',
    category: 'archi',
    layer: 'plan',
    respectsWallCut: true,
    defaultDims: { w: 2.00, h: 2.50, d: 0.35 },
    defaultColor: 'wallExt',
    desc: 'Mur porteur extérieur enduit beige (coupe 1,30 m / complet 2,50 m).',
    buildMesh(w, h, d, primaryMat, _MAT, _data, isFullWalls) {
      const g = new THREE.Group();
      const top = isFullWalls ? h : Math.min(1.30, h);
      g.add(box(-w / 2, w / 2, -0.5, top, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  wall_int: {
    type: 'wall_int',
    name: 'Cloison intérieure (Jour)',
    category: 'archi',
    layer: 'plan',
    respectsWallCut: true,
    defaultDims: { w: 2.00, h: 2.50, d: 0.18 },
    defaultColor: 'wallInt',
    desc: 'Cloison intérieure pièce de vie (coupe 1,30 m / complet 2,50 m).',
    buildMesh(w, h, d, primaryMat, _MAT, _data, isFullWalls) {
      const g = new THREE.Group();
      const top = isFullWalls ? h : Math.min(1.30, h);
      g.add(box(-w / 2, w / 2, 0, top, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  wall_rear: {
    type: 'wall_rear',
    name: 'Cloison / Mur (Nuit)',
    category: 'archi',
    layer: 'plan',
    respectsWallCut: true,
    defaultDims: { w: 2.00, h: 2.50, d: 0.15 },
    defaultColor: 'wallRear',
    desc: 'Mur ou cloison partie nuit (coupe 1,30 m / complet 2,50 m).',
    buildMesh(w, h, d, primaryMat, _MAT, data, isFullWalls) {
      const g = new THREE.Group();
      const top = isFullWalls ? h : Math.min(1.30, h);
      const yMin = data && data.baseY !== undefined ? data.baseY : 0;
      g.add(box(-w / 2, w / 2, yMin, top, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  window_unit: {
    type: 'window_unit',
    name: 'Fenêtre + allège',
    category: 'archi',
    layer: 'plan',
    respectsWallCut: true,
    defaultDims: { w: 1.20, h: 2.15, d: 0.35 },
    defaultColor: 'wallExt',
    desc: 'Fenêtre blanche avec allège pleine, vitrage et linteau automatique.',
    buildMesh(w, h, d, primaryMat, MAT, data, isFullWalls) {
      const g = new THREE.Group();
      const wallTop = isFullWalls ? 2.50 : 1.30;
      const sillH = data && data.sillH !== undefined ? data.sillH : 0.95;
      const winTop = Math.min(h, wallTop);
      // Solid sill below window
      g.add(box(-w / 2, w / 2, -0.5, Math.min(sillH, wallTop), -d / 2, d / 2, primaryMat));
      if (winTop > sillH) {
        g.add(box(-w / 2, w / 2, sillH, sillH + 0.05, -d * 0.34, d * 0.34, MAT.whiteFrame));
        g.add(box(-w / 2, w / 2, sillH + 0.05, winTop, -0.025, 0.025, MAT.glass));
        if (data && data.hasBars) {
          const bars = Math.max(2, Math.floor(w / 0.22));
          for (let i = 0; i <= bars; i++) {
            const bx = -w / 2 + 0.08 + (i / bars) * Math.max(0.1, w - 0.16);
            g.add(box(bx - 0.012, bx + 0.012, sillH, winTop, -d * 0.42, -d * 0.36, MAT.blackMetal));
          }
        }
      }
      if (isFullWalls && h < 2.50) {
        g.add(box(-w / 2, w / 2, h, 2.50, -d / 2, d / 2, primaryMat));
      }
      return g;
    }
  },

  fenetre_volets: {
    type: 'fenetre_volets',
    name: 'Fenêtre avec volets',
    category: 'archi',
    layer: 'plan',
    respectsWallCut: true,
    defaultDims: { w: 1.20, h: 2.50, d: 0.26 },
    defaultColor: 'wallExt',
    defaultSillH: 1.0,
    desc: 'Fenêtre blanche avec allège, linteau automatique et 2 volets battants bois ouverts en façade.',
    buildMesh(w, h, d, primaryMat, MAT, data, isFullWalls) {
      const g = new THREE.Group();
      const wallTop = isFullWalls ? h : Math.min(1.30, h);
      const sillH = data && data.sillH !== undefined ? data.sillH : 1.0;
      const yMin = data && data.baseY !== undefined ? data.baseY : -0.5;
      const lintelH = h > sillH + 0.50 ? Math.min(0.35, h * 0.14) : 0;
      const openTop = h - lintelH;
      const winTop = Math.min(openTop, wallTop);

      // Allège pleine (suit primaryMat)
      g.add(box(-w / 2, w / 2, yMin, Math.min(sillH, wallTop), -d / 2, d / 2, primaryMat));

      if (winTop > sillH) {
        // Appui et cadre blanc
        g.add(box(-w / 2, w / 2, sillH, sillH + 0.05, -d * 0.34, d * 0.34, MAT.whiteFrame));
        g.add(box(-w / 2, -w / 2 + 0.05, sillH + 0.05, winTop, -d * 0.22, d * 0.22, MAT.whiteFrame));
        g.add(box(w / 2 - 0.05, w / 2, sillH + 0.05, winTop, -d * 0.22, d * 0.22, MAT.whiteFrame));
        g.add(box(-0.025, 0.025, sillH + 0.05, winTop, -d * 0.18, d * 0.18, MAT.whiteFrame));
        if (isFullWalls && winTop >= openTop) {
          g.add(box(-w / 2, w / 2, openTop - 0.05, openTop, -d * 0.22, d * 0.22, MAT.whiteFrame));
        }

        // Vitrage
        const glassTop = isFullWalls && winTop >= openTop ? openTop - 0.05 : winTop;
        if (glassTop > sillH + 0.05) {
          g.add(box(-w / 2 + 0.05, w / 2 - 0.05, sillH + 0.05, glassTop, -0.025, 0.025, MAT.glass));
        }

        // 2 volets battants bois ouverts plaqués sur la face extérieure (+Z) avec décalage anti-Z-fighting
        const sw = Math.min(0.60, w * 0.48);
        g.add(box(-w / 2 - sw - 0.02, -w / 2 - 0.02, sillH, winTop, d / 2 + 0.015, d / 2 + 0.055, MAT.shutterWood));
        g.add(box(w / 2 + 0.02, w / 2 + sw + 0.02, sillH, winTop, d / 2 + 0.015, d / 2 + 0.055, MAT.shutterWood));
      }

      // Linteau automatique en mode Complets
      if (isFullWalls && openTop < wallTop) {
        g.add(box(-w / 2, w / 2, openTop, wallTop, -d / 2, d / 2, primaryMat));
      }
      return g;
    }
  },

  french_door: {
    type: 'french_door',
    name: 'Porte-fenêtre / Baie vitrée',
    category: 'archi',
    layer: 'plan',
    respectsWallCut: true,
    defaultDims: { w: 1.40, h: 2.15, d: 0.35 },
    defaultColor: 'wallExt',
    desc: 'Porte-fenêtre double vantaux (volets bois optionnels, linteau auto).',
    buildMesh(w, h, d, primaryMat, MAT, data, isFullWalls) {
      const g = new THREE.Group();
      const wallTop = isFullWalls ? 2.50 : 1.30;
      const top = Math.min(h, wallTop);
      // White frame + center mullion + glass
      g.add(box(-w / 2, -w / 2 + 0.06, 0, top, -d * 0.25, d * 0.25, MAT.whiteFrame));
      g.add(box(w / 2 - 0.06, w / 2, 0, top, -d * 0.25, d * 0.25, MAT.whiteFrame));
      g.add(box(-0.03, 0.03, 0, top, -d * 0.20, d * 0.20, MAT.whiteFrame));
      g.add(box(-w / 2 + 0.06, w / 2 - 0.06, 0.02, Math.max(0.05, top - 0.02), -0.02, 0.02, MAT.glass));
      if (isFullWalls && h < 2.50) {
        g.add(box(-w / 2, w / 2, h - 0.06, h, -d * 0.25, d * 0.25, MAT.whiteFrame));
        g.add(box(-w / 2, w / 2, h, 2.50, -d / 2, d / 2, primaryMat));
      }
      if (data && data.hasShutters) {
        const sw = Math.min(0.68, w * 0.44);
        g.add(box(-w / 2 - sw - 0.02, -w / 2 - 0.02, 0.04, top, d / 2 + 0.01, d / 2 + 0.05, MAT.shutterWood));
        g.add(box(w / 2 + 0.02, w / 2 + sw + 0.02, 0.04, top, d / 2 + 0.01, d / 2 + 0.05, MAT.shutterWood));
      }
      return g;
    }
  },

  front_door_unit: {
    type: 'front_door_unit',
    name: 'Porte d\'entrée',
    category: 'archi',
    layer: 'plan',
    respectsWallCut: true,
    defaultDims: { w: 1.00, h: 2.10, d: 0.30 },
    defaultColor: 'darkWood',
    desc: 'Porte d\'entrée bois foncé avec linteau en mode Complets.',
    buildMesh(w, h, d, primaryMat, MAT, _data, isFullWalls) {
      const g = new THREE.Group();
      const top = Math.min(h, isFullWalls ? 2.50 : 1.30);
      g.add(box(-w / 2, w / 2, 0, top, -d * 0.28, d * 0.28, primaryMat));
      if (isFullWalls && h < 2.50) {
        g.add(box(-w / 2, w / 2, h, 2.50, -d / 2, d / 2, MAT.wallRear));
      }
      return g;
    }
  },

  ipn_beam: {
    type: 'ipn_beam',
    name: 'Poutre IPN noire',
    category: 'archi',
    layer: 'plan',
    defaultDims: { w: 2.75, h: 0.26, d: 0.20 },
    defaultColor: 'blackMetal',
    desc: 'Poutre métallique noire au plafond (passage ouvert dessous).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 2.22, 2.22 + h, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  accent_wall: {
    type: 'accent_wall',
    name: 'Panneau mural couleur',
    category: 'archi',
    layer: 'plan',
    respectsWallCut: true,
    defaultDims: { w: 2.55, h: 2.45, d: 0.03 },
    defaultColor: 'wallPink',
    desc: 'Revêtement / mur d\'accent coloré (ex. rose magenta).',
    buildMesh(w, h, d, primaryMat, _MAT, _data, isFullWalls) {
      const g = new THREE.Group();
      const top = isFullWalls ? h : Math.min(1.30, h);
      g.add(box(-w / 2, w / 2, 0, top, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  partition_wall: {
    type: 'partition_wall',
    name: 'Cloison libre',
    category: 'archi',
    layer: 'plan',
    defaultDims: { w: 2.00, h: 1.30, d: 0.15 },
    defaultColor: 'wallInt',
    desc: 'Cloison pleine modulable pour redessiner une pièce.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  half_wall: {
    type: 'half_wall',
    name: 'Muret / Demi-cloison',
    category: 'archi',
    defaultDims: { w: 1.50, h: 1.05, d: 0.15 },
    defaultColor: 'wallInt',
    desc: 'Muret de séparation (douche, entrée, cuisine).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  interior_door: {
    type: 'interior_door',
    name: 'Porte intérieure',
    category: 'archi',
    defaultDims: { w: 0.83, h: 2.04, d: 0.12 },
    defaultColor: 'ceramicWhite',
    desc: 'Bloc-porte intérieur avec cadre et poignée chromée.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, -w / 2 + 0.05, 0, h, -d / 2, d / 2, MAT.wallInt));
      g.add(box(w / 2 - 0.05, w / 2, 0, h, -d / 2, d / 2, MAT.wallInt));
      g.add(box(-w / 2, w / 2, h - 0.05, h, -d / 2, d / 2, MAT.wallInt));
      g.add(box(-w / 2 + 0.05, w / 2 - 0.05, 0, h - 0.05, -0.025, 0.025, primaryMat));
      g.add(box(w / 2 - 0.15, w / 2 - 0.10, 0.98, 1.04, -0.05, 0.05, MAT.chrome));
      return g;
    }
  },

  verriere_module: {
    type: 'verriere_module',
    name: 'Verrière atelier',
    category: 'archi',
    defaultDims: { w: 1.40, h: 2.20, d: 0.12 },
    defaultColor: 'blackMetal',
    desc: 'Muret blanc surmonté d\'une structure de verrière acier noir ouverte (sans vitres).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const baseH = Math.min(1.05, h * 0.48);
      const railH = Math.min(0.05, Math.max(0.02, (h - baseH) * 0.12));
      const frameD = Math.min(0.06, d * 0.55);
      // Muret bas blanc
      g.add(box(-w / 2, w / 2, 0, baseH, -d / 2, d / 2, MAT.wallInt));
      // Traverse basse et traverse haute (sans chevauchement avec les montants)
      g.add(box(-w / 2, w / 2, baseH, baseH + railH, -frameD / 2, frameD / 2, primaryMat));
      g.add(box(-w / 2, w / 2, h - railH, h, -frameD / 2, frameD / 2, primaryMat));
      // Montants verticaux extérieurs et intermédiaires entre les traverses (structure ouverte, sans vitres)
      const panes = Math.max(2, Math.round(w / 0.45));
      const postW = Math.min(0.04, w / (panes * 4));
      for (let i = 0; i <= panes; i++) {
        const vx = -w / 2 + (i / panes) * w;
        const px1 = i === 0 ? -w / 2 : i === panes ? w / 2 - postW : vx - postW / 2;
        const px2 = i === 0 ? -w / 2 + postW : i === panes ? w / 2 : vx + postW / 2;
        g.add(box(px1, px2, baseH + railH, h - railH, -frameD / 2, frameD / 2, primaryMat));
      }
      return g;
    }
  },

  // =======================================================================
  // SOLS EXTÉRIEURS MODULAIRES & DÉNIVELÉS (layer: 'plan')
  // =======================================================================
  sol_exterieur: {
    type: 'sol_exterieur',
    name: 'Sol extérieur modulable',
    category: 'exterieur',
    layer: 'plan',
    defaultDims: { w: 4.00, h: 0.08, d: 4.00 },
    defaultColor: 'lawn',
    defaultY: -0.50,
    desc: 'Dalle extérieure modulable (pelouse, gravier, dallage beige, enrobé, bois, béton) pour composer les niveaux et terrasses.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  zone_pelouse: {
    type: 'zone_pelouse',
    name: 'Zone pelouse modulable',
    category: 'exterieur',
    layer: 'plan',
    defaultDims: { w: 5.00, h: 0.08, d: 5.00 },
    defaultColor: 'lawn',
    defaultY: -0.50,
    desc: 'Zone de pelouse déplaçable et redimensionnable (Mode Plan).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  zone_parking: {
    type: 'zone_parking',
    name: 'Zone parking / Enrobé',
    category: 'exterieur',
    layer: 'plan',
    defaultDims: { w: 3.50, h: 0.08, d: 6.00 },
    defaultColor: 'charcoal',
    defaultY: -0.50,
    desc: 'Zone parking ou allée enrobée/béton redimensionnable (Mode Plan).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  talus_pente: {
    type: 'talus_pente',
    name: 'Talus / Rampe en pente',
    category: 'exterieur',
    layer: 'plan',
    defaultDims: { w: 4.00, h: 0.50, d: 2.00 },
    defaultColor: 'lawn',
    defaultY: -0.50,
    desc: 'Talus ou rampe inclinée descendant linéairement de y=h (-Z) vers y=0 (+Z), redimensionnable (Mode Plan).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const hw = w / 2;
      const hd = d / 2;
      // Prisme triangulaire fermé avec sommets dupliqués par face pour des normales nettes
      const positions = new Float32Array([
        // Face inclinée (normal vers +Y/+Z)
        -hw, h, -hd,  -hw, 0, hd,   hw, 0, hd,
        -hw, h, -hd,   hw, 0, hd,   hw, h, -hd,
        // Face arrière (-Z, verticale)
        -hw, 0, -hd,   hw, 0, -hd,  hw, h, -hd,
        -hw, 0, -hd,   hw, h, -hd, -hw, h, -hd,
        // Face inférieure (y = 0)
        -hw, 0, -hd,  -hw, 0, hd,   hw, 0, hd,
        -hw, 0, -hd,   hw, 0, hd,   hw, 0, -hd,
        // Flanc gauche (-X)
        -hw, 0, -hd,  -hw, h, -hd, -hw, 0, hd,
        // Flanc droit (+X)
         hw, 0, -hd,   hw, 0, hd,   hw, h, -hd,
      ]);
      const uvs = new Float32Array([
        0, 0,  0, 1,  1, 1,   0, 0,  1, 1,  1, 0,
        0, 0,  1, 0,  1, 1,   0, 0,  1, 1,  0, 1,
        0, 0,  0, 1,  1, 1,   0, 0,  1, 1,  1, 0,
        0, 0,  0, 1,  1, 0,
        0, 0,  1, 0,  0, 1,
      ]);
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geom.computeVertexNormals();
      const mesh = new THREE.Mesh(geom, primaryMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
      return g;
    }
  },

  muret_soutenement: {
    type: 'muret_soutenement',
    name: 'Muret de soutènement + chaperon',
    category: 'exterieur',
    layer: 'plan',
    defaultDims: { w: 3.00, h: 0.55, d: 0.28 },
    defaultColor: 'wallExt',
    defaultY: -0.50,
    desc: 'Muret de soutènement enduit coiffé d\'un chaperon débordant terre cuite (Mode Plan).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const capH = Math.min(0.055, h * 0.16);
      const overhang = Math.min(0.025, d * 0.14);
      const bodyH = Math.max(0.04, h - capH);
      g.add(box(-w / 2, w / 2, 0, bodyH, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 - overhang, w / 2 + overhang, bodyH + 0.002, h, -d / 2 - overhang, d / 2 + overhang, MAT.terracotta));
      return g;
    }
  },

  bordure_jardin: {
    type: 'bordure_jardin',
    name: 'Bordure extérieure',
    category: 'exterieur',
    layer: 'plan',
    defaultDims: { w: 2.00, h: 0.12, d: 0.08 },
    defaultColor: 'concreteBlock',
    defaultY: -0.50,
    desc: 'Bordure béton ou pierre délimitant pelouse, gravier ou allée (Mode Plan).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  escalier_exterieur_dalle: {
    type: 'escalier_exterieur_dalle',
    name: 'Escalier extérieur carrelé',
    category: 'exterieur',
    layer: 'plan',
    defaultDims: { w: 2.20, h: 0.50, d: 1.20 },
    defaultColor: 'pavingBeige',
    defaultY: -0.50,
    desc: 'Escalier extérieur carrelé à nombre de marches adaptatif descendant vers +Z (Mode Plan).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const steps = Math.max(2, Math.round(h / 0.17));
      const sd = d / steps;
      const gap = 0.001;
      for (let i = 0; i < steps; i++) {
        const sh = ((steps - i) / steps) * h;
        const z1 = -d / 2 + i * sd;
        const z2 = i === steps - 1 ? d / 2 : z1 + sd - gap;
        g.add(box(-w / 2, w / 2, 0, sh, z1, z2, primaryMat));
      }
      return g;
    }
  },

  // =======================================================================
  // NOUVEAUX ASSETS EXTÉRIEURS (NOUVELLES RÉFÉRENCES)
  // =======================================================================
  trampoline_filet: {
    type: 'trampoline_filet',
    name: 'Trampoline avec filet',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 3.05, h: 2.40, d: 3.05 },
    defaultColor: 'charcoal',
    desc: 'Trampoline rond avec tapis de saut, coussin périphérique, pieds métal, poteaux et filet de sécurité.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const r = Math.min(w, d) / 2;
      const matY = Math.min(0.68, h * 0.30);
      const padH = 0.045;
      const legR = Math.min(0.024, r * 0.025);
      const poleCount = 6;

      // 6 pieds métal + 6 poteaux verticaux jusqu'en haut du filet
      for (let i = 0; i < poleCount; i++) {
        const ang = (i / poleCount) * Math.PI * 2;
        const px = Math.cos(ang) * (r - legR - 0.02);
        const pz = Math.sin(ang) * (r - legR - 0.02);
        g.add(cyl(legR, legR, matY, 8, px, matY / 2, pz, MAT.silver));
        g.add(cyl(legR * 0.85, legR * 0.85, h - matY, 8, px, matY + (h - matY) / 2, pz, MAT.blackMetal));
      }

      // Coussin périphérique de protection
      const padRing = new THREE.Mesh(
        new THREE.CylinderGeometry(r, r, padH, 28, 1, false),
        MAT.aluBlue
      );
      padRing.position.set(0, matY, 0);
      padRing.castShadow = true;
      padRing.receiveShadow = true;
      g.add(padRing);

      // Tapis de saut circulaire central légèrement rehaussé (+3 mm)
      const jumpR = Math.max(0.2, r * 0.80);
      g.add(cyl(jumpR, jumpR, 0.02, 28, 0, matY + padH / 2 + 0.008, 0, primaryMat));

      // Filet de sécurité cylindrique translucide
      const netH = Math.max(0.4, h - matY - padH / 2 - 0.04);
      const netCyl = new THREE.Mesh(
        new THREE.CylinderGeometry(r - 0.04, r - 0.04, netH, 24, 1, true),
        MAT.netMesh
      );
      netCyl.position.set(0, matY + padH / 2 + netH / 2, 0);
      g.add(netCyl);

      // Cercle supérieur de maintien du filet
      const topRim = new THREE.Mesh(
        new THREE.TorusGeometry(r - 0.04, Math.min(0.018, legR), 8, 28),
        MAT.blackMetal
      );
      topRim.rotation.x = Math.PI / 2;
      topRim.position.set(0, h - 0.03, 0);
      g.add(topRim);
      return g;
    }
  },

  portique_balancoire: {
    type: 'portique_balancoire',
    name: 'Portique balançoire bois',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 3.20, h: 2.30, d: 2.10 },
    defaultColor: 'mediumOak',
    desc: 'Portique bois avec 4 montants en A, poutre faîtière, 2 balançoires suspendues et corde à nœuds.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const postR = Math.min(0.05, w * 0.022, d * 0.03);
      const beamY = h - postR;
      const spreadX = w * 0.36;
      const halfSpanZ = Math.max(0.25, d / 2 - postR);
      const up = new THREE.Vector3(0, 1, 0);

      // Traverse supérieure horizontale
      const beam = cyl(postR * 1.05, postR * 1.05, w * 0.96, 12, 0, beamY, 0, primaryMat);
      beam.rotation.z = Math.PI / 2;
      g.add(beam);

      // 4 montants bois inclinés en A (2 paires) + jonctions métal
      [-spreadX, spreadX].forEach((ax) => {
        [-halfSpanZ, halfSpanZ].forEach((bz) => {
          const botPt = new THREE.Vector3(ax, 0, bz);
          const topPt = new THREE.Vector3(ax, beamY, 0);
          const dir = new THREE.Vector3().subVectors(topPt, botPt);
          const mid = new THREE.Vector3().addVectors(topPt, botPt).multiplyScalar(0.5);
          const leg = cyl(postR * 0.85, postR * 0.92, dir.length(), 10, mid.x, mid.y, mid.z, primaryMat);
          leg.quaternion.setFromUnitVectors(up, dir.normalize());
          g.add(leg);
        });
        g.add(box(ax - 0.08, ax + 0.08, beamY - 0.10, beamY + 0.08, -0.09, 0.09, MAT.shutterWood));
      });

      // 2 balançoires suspendues (sièges + cordes)
      const seatY = h * 0.24;
      const swingPositions = [-w * 0.20, w * 0.06];
      const swingW = Math.min(0.42, w * 0.14);
      const ropeH = Math.max(0.2, beamY - seatY - 0.02);
      swingPositions.forEach((sx) => {
        g.add(box(sx - swingW / 2, sx + swingW / 2, seatY, seatY + 0.035, -0.10, 0.10, MAT.wallPink));
        g.add(cyl(0.008, 0.008, ropeH, 6, sx - swingW * 0.42, seatY + 0.035 + ropeH / 2, 0, MAT.fabricBeige));
        g.add(cyl(0.008, 0.008, ropeH, 6, sx + swingW * 0.42, seatY + 0.035 + ropeH / 2, 0, MAT.fabricBeige));
      });

      // Corde à nœuds à droite
      const ropeX = w * 0.28;
      const climbH = Math.max(0.3, beamY - 0.32);
      g.add(cyl(0.014, 0.014, climbH, 8, ropeX, 0.32 + climbH / 2, 0, MAT.fabricBeige));
      for (let k = 0; k < 3; k++) {
        const knot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), MAT.fabricBeige);
        knot.position.set(ropeX, 0.50 + k * 0.42, 0);
        g.add(knot);
      }
      return g;
    }
  },

  panier_basket: {
    type: 'panier_basket',
    name: 'Panier de basket',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 1.10, h: 2.90, d: 1.35 },
    defaultColor: 'blackMetal',
    desc: 'Panier de basket sur pied lesté avec panneau noir, carré cible blanc, arceau orange et filet.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const baseH = Math.min(0.18, h * 0.08);
      const baseW = Math.min(0.75, w * 0.72);
      const baseD = Math.min(1.05, d * 0.78);
      const poleZ = -d * 0.22;
      const poleTop = h - 0.32;
      const boardW = Math.min(1.10, w);
      const boardH = Math.min(0.72, h * 0.26);
      const boardTopY = h;
      const boardBotY = boardTopY - boardH;
      const boardZ = poleZ + Math.min(0.42, d * 0.30);

      // Socle lesté
      g.add(box(-baseW / 2, baseW / 2, 0, baseH, -d / 2, -d / 2 + baseD, MAT.charcoal));
      // Mât vertical + bras de déport
      g.add(cyl(0.036, 0.042, poleTop - baseH, 10, 0, baseH + (poleTop - baseH) / 2, poleZ, primaryMat));
      g.add(box(-0.035, 0.035, boardBotY + 0.14, boardBotY + 0.20, poleZ, boardZ - 0.02, primaryMat));

      // Panneau rectangulaire noir
      g.add(box(-boardW / 2, boardW / 2, boardBotY, boardTopY, boardZ - 0.025, boardZ, primaryMat));
      // Carré cible blanc en relief (+4 mm anti Z-fighting)
      const sqW = boardW * 0.40;
      const sqH = boardH * 0.42;
      const sqY1 = boardBotY + 0.10;
      const sqY2 = sqY1 + sqH;
      const sqZ1 = boardZ + 0.004;
      const sqZ2 = boardZ + 0.012;
      const lw = 0.024;
      g.add(box(-sqW / 2, sqW / 2, sqY1, sqY1 + lw, sqZ1, sqZ2, MAT.whiteFrame));
      g.add(box(-sqW / 2, sqW / 2, sqY2 - lw, sqY2, sqZ1, sqZ2, MAT.whiteFrame));
      g.add(box(-sqW / 2, -sqW / 2 + lw, sqY1 + lw, sqY2 - lw, sqZ1, sqZ2, MAT.whiteFrame));
      g.add(box(sqW / 2 - lw, sqW / 2, sqY1 + lw, sqY2 - lw, sqZ1, sqZ2, MAT.whiteFrame));

      // Arceau orange + filet blanc
      const rimR = Math.min(0.22, w * 0.22, d * 0.20);
      const rimZ = boardZ + rimR + 0.08;
      const rimY = sqY1;
      g.add(box(-0.04, 0.04, rimY - 0.02, rimY + 0.02, boardZ, boardZ + 0.08, MAT.hoopOrange));
      const rim = new THREE.Mesh(new THREE.TorusGeometry(rimR, 0.016, 10, 22), MAT.hoopOrange);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(0, rimY, rimZ);
      rim.castShadow = true;
      g.add(rim);

      const net = new THREE.Mesh(
        new THREE.CylinderGeometry(rimR * 0.96, rimR * 0.52, 0.36, 14, 1, true),
        MAT.whiteFrame
      );
      net.position.set(0, rimY - 0.18, rimZ);
      g.add(net);
      return g;
    }
  },

  jardiniere_rectangulaire: {
    type: 'jardiniere_rectangulaire',
    name: 'Jardinière rectangulaire',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 1.00, h: 1.25, d: 0.42 },
    defaultColor: 'charcoal',
    desc: 'Bac jardinière rectangulaire anthracite avec terreau et arbuste feuillu.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const potH = Math.min(0.42, h * 0.36);
      const rimT = Math.min(0.03, w * 0.06, d * 0.08);
      // Bac extérieur
      g.add(box(-w / 2, w / 2, 0, potH, -d / 2, d / 2, primaryMat));
      // Terreau sombre en léger retrait vertical (évite la coplanarité)
      g.add(box(-w / 2 + rimT, w / 2 - rimT, potH - 0.03, potH + 0.004, -d / 2 + rimT, d / 2 - rimT, MAT.darkWood));
      // Tronc et feuillage de l'arbuste
      const trunkH = Math.max(0.18, (h - potH) * 0.45);
      g.add(cyl(0.025, 0.035, trunkH, 8, -w * 0.08, potH + trunkH / 2, 0, MAT.mediumOak));
      g.add(cyl(0.02, 0.028, trunkH * 0.8, 8, w * 0.16, potH + trunkH * 0.4, 0, MAT.mediumOak));
      const r1 = Math.min(w * 0.34, d * 0.85, (h - potH) * 0.40);
      const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(r1, 1), MAT.foliageLight);
      crown1.position.set(-w * 0.08, potH + trunkH + r1 * 0.55, 0);
      crown1.castShadow = true;
      g.add(crown1);
      const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(r1 * 0.72, 1), MAT.foliageDark);
      crown2.position.set(w * 0.20, potH + trunkH * 0.85 + r1 * 0.40, 0);
      crown2.castShadow = true;
      g.add(crown2);
      return g;
    }
  },

  recuperateur_eau: {
    type: 'recuperateur_eau',
    name: 'Récupérateur d\'eau mural',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 0.80, h: 1.85, d: 0.50 },
    defaultColor: 'wallInt',
    desc: 'Cuve murale verticale de récupération d\'eau de pluie à nervures horizontales et robinet bas.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      // Corps principal
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      // Nervures horizontales en léger relief (+1 cm en façade)
      const ribs = 6;
      for (let i = 1; i < ribs; i++) {
        const ry = (i / ribs) * h;
        g.add(box(-w / 2 + 0.02, w / 2 - 0.02, ry - 0.015, ry + 0.015, d / 2 + 0.002, d / 2 + 0.014, MAT.fabricBeige));
      }
      // Robinet bas en façade
      g.add(cyl(0.022, 0.022, 0.09, 10, 0, Math.min(0.28, h * 0.16), d / 2 + 0.045, MAT.silver).rotateX(Math.PI / 2));
      // Bouchon de visite supérieur
      g.add(cyl(0.08, 0.08, 0.03, 14, 0, h + 0.015, 0, MAT.fabricBeige));
      return g;
    }
  },

  unite_clim_ext: {
    type: 'unite_clim_ext',
    name: 'Unité extérieure clim / PAC',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 0.82, h: 0.62, d: 0.34 },
    defaultColor: 'whiteFrame',
    desc: 'Groupe extérieur de climatisation ou pompe à chaleur avec grille ventilateur sombre et pieds supports.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const footH = Math.min(0.08, h * 0.14);
      const bodyH = Math.max(0.15, h - footH);
      // Pattes de support au sol
      [-w * 0.36, w * 0.36].forEach((fx) => {
        g.add(box(fx - 0.035, fx + 0.035, 0, footH, -d / 2 + 0.02, d / 2 - 0.02, MAT.charcoal));
      });
      // Caisson blanc
      g.add(box(-w / 2, w / 2, footH, h, -d / 2, d / 2, primaryMat));
      // Grille ventilateur sombre en façade (+4 mm anti Z-fighting)
      const fanR = Math.min(bodyH * 0.36, w * 0.24);
      const fan = cyl(fanR, fanR, 0.012, 20, -w * 0.14, footH + bodyH * 0.50, d / 2 + 0.010, MAT.charcoal);
      fan.rotation.x = Math.PI / 2;
      g.add(fan);
      // Volet technique latéral droit
      g.add(box(w * 0.20, w * 0.46, footH + 0.06, h - 0.06, d / 2 + 0.004, d / 2 + 0.012, MAT.rearFurniture));
      return g;
    }
  },

  composteur_jardin: {
    type: 'composteur_jardin',
    name: 'Composteur de jardin',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 0.80, h: 0.90, d: 0.80 },
    defaultColor: 'teal',
    desc: 'Bac composteur carré à parois nervurées ventilées et couvercle supérieur.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const lidH = Math.min(0.06, h * 0.08);
      const bodyH = Math.max(0.20, h - lidH);
      g.add(box(-w / 2, w / 2, 0, bodyH, -d / 2, d / 2, primaryMat));
      // Couvercle débordant légèrement avec léger jeu vertical
      g.add(box(-w / 2 - 0.02, w / 2 + 0.02, bodyH + 0.003, h, -d / 2 - 0.02, d / 2 + 0.02, MAT.charcoal));
      // Trappe d'extraction basse en façade (+5 mm)
      g.add(box(-w * 0.32, w * 0.32, 0.06, bodyH * 0.34, d / 2 + 0.005, d / 2 + 0.018, MAT.charcoal));
      return g;
    }
  },

  brise_vue_cloture: {
    type: 'brise_vue_cloture',
    name: 'Brise-vue / Clôture opaque',
    category: 'exterieur',
    layer: 'plan',
    defaultDims: { w: 3.00, h: 1.60, d: 0.06 },
    defaultColor: 'charcoal',
    defaultY: -0.50,
    desc: 'Panneau de clôture avec brise-vue sombre et poteaux régulièrement espacés (Mode Plan).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const postW = Math.min(0.05, d);
      g.add(box(-w / 2, w / 2, 0, h - 0.03, -d * 0.25, d * 0.25, primaryMat));
      const posts = Math.max(2, Math.round(w / 2.0));
      for (let i = 0; i <= posts; i++) {
        const px = -w / 2 + (i / posts) * w;
        const x1 = i === 0 ? -w / 2 : i === posts ? w / 2 - postW : px - postW / 2;
        const x2 = x1 + postW;
        g.add(box(x1, x2, 0, h, -postW / 2, postW / 2, MAT.silver));
      }
      return g;
    }
  },

  haie_laurier: {
    type: 'haie_laurier',
    name: 'Haie / Massif laurier',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 2.20, h: 2.10, d: 0.95 },
    defaultColor: 'foliageDark',
    defaultY: -0.50,
    desc: 'Massif de lauriers multi-troncs à feuillage étagé.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const stems = Math.max(3, Math.round(w / 0.65));
      for (let i = 0; i < stems; i++) {
        const frac = stems === 1 ? 0.5 : i / (stems - 1);
        const sx = -w * 0.36 + frac * (w * 0.72);
        const stemH = h * (0.38 + (i % 2) * 0.08);
        g.add(cyl(0.025, 0.04, stemH, 8, sx, stemH / 2, 0, MAT.darkWood));
        const r = Math.min(d * 0.48, w / stems * 0.72, h * 0.34);
        const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), i % 2 === 0 ? primaryMat : MAT.foliageLight);
        c1.position.set(sx, stemH + r * 0.65, (i % 2 === 0 ? -1 : 1) * d * 0.08);
        c1.scale.set(1.05, 1.15, 0.95);
        c1.castShadow = true;
        c1.receiveShadow = true;
        g.add(c1);
      }
      return g;
    }
  },

  bordure_haie_basse: {
    type: 'bordure_haie_basse',
    name: 'Bordure haie basse',
    category: 'exterieur',
    layer: 'plan',
    defaultDims: { w: 2.50, h: 0.45, d: 0.14 },
    defaultColor: 'foliageDark',
    defaultY: -0.50,
    desc: 'Bandeau végétal bas longeant une retombée de terrasse ou un muret (Mode Plan).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  banc_entree_ext: {
    type: 'banc_entree_ext',
    name: 'Banc porte-chaussures extérieur',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 0.80, h: 0.48, d: 0.34 },
    defaultColor: 'lightOak',
    desc: 'Banc bois d\'entrée avec 2 étagères à lattes et coussin d\'assise bleu canard.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const legT = 0.035;
      const cushionH = Math.min(0.06, h * 0.15);
      const seatTop = h - cushionH;
      // 4 pieds d'angle
      [
        [-w / 2 + legT / 2, -d / 2 + legT / 2],
        [w / 2 - legT / 2, -d / 2 + legT / 2],
        [-w / 2 + legT / 2, d / 2 - legT / 2],
        [w / 2 - legT / 2, d / 2 - legT / 2],
      ].forEach(([lx, lz]) => {
        g.add(box(lx - legT / 2, lx + legT / 2, 0, seatTop, lz - legT / 2, lz + legT / 2, primaryMat));
      });
      // 2 étagères à lattes + plateau sous coussin
      [0.10, 0.25].forEach((sy) => {
        const slats = 4;
        const innerD = d - legT * 2;
        const gap = 0.012;
        const sd = Math.max(0.02, (innerD - gap * (slats - 1)) / slats);
        for (let i = 0; i < slats; i++) {
          const z1 = -innerD / 2 + i * (sd + gap);
          g.add(box(-w / 2 + legT, w / 2 - legT, sy, sy + 0.018, z1, z1 + sd, primaryMat));
        }
      });
      g.add(box(-w / 2 + 0.005, w / 2 - 0.005, seatTop - 0.025, seatTop, -d / 2 + 0.005, d / 2 - 0.005, primaryMat));
      // Coussin bleu canard au-dessus (+2 mm jeu anti Z-fighting)
      g.add(box(-w / 2 + 0.01, w / 2 - 0.01, seatTop + 0.002, h, -d / 2 + 0.01, d / 2 - 0.01, MAT.teal));
      return g;
    }
  },

  table_housse_ext: {
    type: 'table_housse_ext',
    name: 'Table extérieure avec housse',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 2.20, h: 0.78, d: 1.05 },
    defaultColor: 'sofaGray',
    desc: 'Table de terrasse recouverte de sa housse de protection grise.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      // Volume principal de la housse avec base légèrement rentrée
      g.add(box(-w / 2, w / 2, 0.04, h, -d / 2, d / 2, primaryMat));
      // Bandeau inférieur plus sombre (bas de housse / élastique)
      g.add(box(-w / 2 + 0.01, w / 2 - 0.01, 0, 0.04, -d / 2 + 0.01, d / 2 - 0.01, MAT.charcoal));
      return g;
    }
  },

  // =======================================================================
  // EXTÉRIEUR ÉDITABLE (PELOUSE, CLÔTURES, ESCALIERS) — layer: 'plan'
  // =======================================================================
  garden_lawn: {
    type: 'garden_lawn',
    name: 'Pelouse / Jardin',
    category: 'archi',
    layer: 'plan',
    defaultDims: { w: 12.20, h: 0.04, d: 5.50 },
    defaultColor: 'lawn',
    defaultY: -0.52,
    desc: 'Surface de pelouse redimensionnable et déplaçable (Mode Plan).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      return g;
    }
  },

  fence_green: {
    type: 'fence_green',
    name: 'Clôture / Grillage vert',
    category: 'archi',
    layer: 'plan',
    defaultDims: { w: 5.50, h: 1.15, d: 0.06 },
    defaultColor: 'fenceGreen',
    defaultY: -0.50,
    desc: 'Segment de grillage vert avec poteaux auto-répartis (Mode Plan).',
    buildMesh(w, h, _d, primaryMat) {
      const g = new THREE.Group();
      const baseHex = primaryMat instanceof THREE.MeshStandardMaterial ? primaryMat.color.getHex() : 0x2d6b3f;
      const meshMat = new THREE.MeshStandardMaterial({
        color: baseHex,
        transparent: true,
        opacity: 0.30,
        side: THREE.DoubleSide
      });
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), meshMat);
      panel.position.set(0, h / 2, 0);
      g.add(panel);
      const posts = Math.max(2, Math.round(w / 2.0));
      for (let i = 0; i <= posts; i++) {
        const px = -w / 2 + (i / posts) * w;
        g.add(cyl(0.025, 0.025, h + 0.05, 8, px, (h + 0.05) / 2, 0, primaryMat));
      }
      return g;
    }
  },

  stairs_wood: {
    type: 'stairs_wood',
    name: 'Escalier bois jardin',
    category: 'archi',
    layer: 'plan',
    defaultDims: { w: 2.00, h: 0.45, d: 0.90 },
    defaultColor: 'deckWood',
    defaultY: -0.50,
    desc: '3 marches en bois descendant vers le jardin (+Z) avec 2 spots LED.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const steps = 3;
      const sd = d / steps;
      for (let i = 0; i < steps; i++) {
        const sh = h - i * (h / steps) * 0.72;
        const z1 = -d / 2 + i * sd;
        g.add(box(-w / 2, w / 2, 0, sh, z1, z1 + sd, primaryMat));
      }
      [-w / 2 + 0.14, w / 2 - 0.14].forEach((lx) => {
        g.add(cyl(0.05, 0.05, 0.015, 14, lx, h + 0.008, -d / 2 + 0.12, MAT.ledGlow));
      });
      return g;
    }
  },

  stairs_terracotta: {
    type: 'stairs_terracotta',
    name: 'Escalier terre cuite',
    category: 'archi',
    layer: 'plan',
    defaultDims: { w: 0.90, h: 0.63, d: 2.20 },
    defaultColor: 'terracotta',
    defaultY: -0.50,
    desc: '4 marches terre cuite descendant vers -X avec muret latéral.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const paraW = Math.min(0.25, d * 0.14);
      // Parapet wall along +Z side
      g.add(box(-w / 2, w / 2, 0, h - 0.05, d / 2 - paraW, d / 2, MAT.wallExt));
      g.add(box(-w / 2 - 0.02, w / 2 + 0.02, h - 0.05, h, d / 2 - paraW - 0.02, d / 2 + 0.02, primaryMat));
      // 4 steps descending toward -X
      const steps = 4;
      const sw = w / steps;
      for (let i = 0; i < steps; i++) {
        const sh = ((i + 1) / steps) * (h - 0.14);
        const x1 = -w / 2 + i * sw;
        g.add(box(x1, x1 + sw, 0, sh, -d / 2, d / 2 - paraW, primaryMat));
      }
      return g;
    }
  },

  stairs_concrete: {
    type: 'stairs_concrete',
    name: 'Escalier béton',
    category: 'archi',
    layer: 'plan',
    defaultDims: { w: 1.40, h: 0.48, d: 1.20 },
    defaultColor: 'gravel',
    defaultY: -0.50,
    desc: '4 marches béton extérieures descendant vers -X.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const steps = 4;
      const sw = w / steps;
      for (let i = 0; i < steps; i++) {
        const sh = ((i + 1) / steps) * h;
        const x1 = -w / 2 + i * sw;
        g.add(box(x1, x1 + sw, 0, sh, -d / 2, d / 2, primaryMat));
      }
      return g;
    }
  },

  // =======================================================================
  // NOUVEAUX MOBILIERS GÉNÉRIQUES
  // =======================================================================
  christmas_tree: {
    type: 'christmas_tree',
    name: 'Sapin de Noël',
    category: 'salon',
    defaultDims: { w: 1.15, h: 1.90, d: 1.15 },
    defaultColor: 'pineTree',
    desc: 'Sapin de Noël décoré avec boules rouges/or et étoile au sommet.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const rBase = Math.min(w, d) / 2;
      // Wood base + trunk
      g.add(box(-0.18, 0.18, 0, 0.08, -0.18, 0.18, MAT.lightOak));
      g.add(cyl(0.06, 0.08, h * 0.25, 10, 0, h * 0.14, 0, MAT.darkWood));
      // 4 tiered foliage cones
      const tiers = 4;
      for (let i = 0; i < tiers; i++) {
        const tr = rBase * (1 - i * 0.20);
        const th = h * 0.34;
        const ty = h * (0.28 + i * 0.18);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(tr, th, 14), primaryMat);
        cone.position.set(0, ty, 0);
        cone.castShadow = true;
        g.add(cone);
        // Ornaments around each tier
        const count = 6 - i;
        for (let b = 0; b < count; b++) {
          const ang = (b / count) * Math.PI * 2 + i * 0.7;
          const ox = Math.cos(ang) * tr * 0.72;
          const oz = Math.sin(ang) * tr * 0.72;
          const oy = ty - th * 0.26;
          const matOrn = b % 3 === 0 ? MAT.ornamentRed : b % 3 === 1 ? MAT.ornamentGold : MAT.ceramicWhite;
          const ball = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), matOrn);
          ball.position.set(ox, oy, oz);
          g.add(ball);
        }
      }
      // Red star topper
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), MAT.ornamentRed);
      star.position.set(0, h - 0.04, 0);
      g.add(star);
      return g;
    }
  },

  desk_pc: {
    type: 'desk_pc',
    name: 'Bureau droit PC + Imprimante',
    category: 'salon',
    defaultDims: { w: 1.25, h: 0.75, d: 0.65 },
    defaultColor: 'blackMetal',
    desc: 'Bureau droit noir avec caisson, imprimante, écran large et enceintes.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      // Tabletop
      g.add(box(-w / 2, w / 2, h - 0.04, h, -d / 2, d / 2, primaryMat));
      // Left drawer pedestal + right side legs
      g.add(box(-w / 2 + 0.02, -w / 2 + 0.34, 0, h - 0.04, -d / 2 + 0.03, d / 2 - 0.03, MAT.charcoal));
      g.add(box(w / 2 - 0.06, w / 2 - 0.02, 0, h - 0.04, -d / 2 + 0.03, d / 2 - 0.03, primaryMat));
      // Printer on left back corner
      g.add(box(-w / 2 + 0.05, -w / 2 + 0.40, h, h + 0.20, -d / 2 + 0.05, -d / 2 + 0.34, MAT.charcoal));
      // Wide monitor + stand + keyboard + speakers
      g.add(box(-0.08, 0.46, h + 0.07, h + 0.40, -d / 2 + 0.14, -d / 2 + 0.18, MAT.charcoal));
      g.add(box(0.15, 0.23, h, h + 0.07, -d / 2 + 0.12, -d / 2 + 0.20, primaryMat));
      g.add(box(-0.02, 0.38, h, h + 0.02, d / 2 - 0.22, d / 2 - 0.08, MAT.charcoal));
      g.add(box(0.48, 0.56, h, h + 0.18, -d / 2 + 0.12, -d / 2 + 0.22, MAT.charcoal));
      return g;
    }
  },

  shoe_rack: {
    type: 'shoe_rack',
    name: 'Étagère d\'entrée',
    category: 'salon',
    defaultDims: { w: 0.95, h: 0.95, d: 0.28 },
    defaultColor: 'mediumOak',
    desc: 'Étagère bois 3 niveaux d\'entrée avec panier de rangement.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const t = Math.min(0.03, w * 0.08);
      // Wood shelf sides
      g.add(box(-w / 2, -w / 2 + t, 0, h, -d / 2, d / 2, primaryMat));
      g.add(box(w / 2 - t, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      // 4 horizontal shelves spanning between side panels (no coplanar overlap)
      const s0 = h * 0.08;
      [s0, h * 0.40, h * 0.70, h - t].forEach((sy) => {
        g.add(box(-w / 2 + t, w / 2 - t, sy, sy + t, -d / 2, d / 2, primaryMat));
      });
      // White storage basket resting on the lower shelf
      const innerW = Math.max(0.05, w - t * 2);
      const bMargin = Math.min(0.04, innerW * 0.08);
      const bx1 = -w / 2 + t + bMargin;
      const bx2 = Math.min(w / 2 - t - bMargin, bx1 + innerW * 0.46);
      g.add(box(bx1, bx2, s0 + t, Math.min(h * 0.38, s0 + t + (h * 0.32 - t) * 0.78), -d / 2 + 0.03, d / 2 - 0.02, MAT.ceramicWhite));
      return g;
    }
  },

  bath_curtain_closet: {
    type: 'bath_curtain_closet',
    name: 'Placard rideau SDB',
    category: 'sdb',
    defaultDims: { w: 0.66, h: 2.10, d: 0.48 },
    defaultColor: 'curtainBath',
    desc: 'Placard étagères SDB fermé par un rideau géométrique vert d\'eau.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      // White alcove box
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, -d / 2 + 0.04, MAT.wallInt));
      g.add(box(-w / 2, -w / 2 + 0.04, 0, h, -d / 2, d / 2, MAT.wallInt));
      g.add(box(w / 2 - 0.04, w / 2, 0, h, -d / 2, d / 2, MAT.wallInt));
      [0.45, 0.90, 1.35, 1.75].forEach((sy) => {
        g.add(box(-w / 2 + 0.04, w / 2 - 0.04, sy, sy + 0.03, -d / 2 + 0.04, d / 2 - 0.06, MAT.ceramicWhite));
      });
      // Curtain rod + geometric curtain slightly pulled to the left
      const rod = cyl(0.015, 0.015, w, 10, 0, h - 0.06, d / 2 - 0.03, MAT.whiteFrame);
      rod.rotation.z = Math.PI / 2;
      g.add(rod);
      g.add(box(-w / 2 + 0.02, w * 0.34, 0.04, h - 0.06, d / 2 - 0.05, d / 2 - 0.01, primaryMat));
      return g;
    }
  },

  wardrobe_half_mirror: {
    type: 'wardrobe_half_mirror',
    name: 'Armoire chêne + 1 porte miroir',
    category: 'chambres',
    defaultDims: { w: 1.05, h: 2.10, d: 0.56 },
    defaultColor: 'lightOak',
    desc: 'Armoire 2 portes (1 porte miroir pleine hauteur + 1 porte bois).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + 0.02, -0.01, 0.04, h - 0.04, d / 2 - 0.005, d / 2 + 0.014, MAT.mirror));
      g.add(box(-0.01, 0.01, 0.04, h - 0.04, d / 2, d / 2 + 0.016, MAT.charcoal));
      g.add(box(0.03, 0.05, h * 0.44, h * 0.56, d / 2, d / 2 + 0.022, MAT.silver));
      return g;
    }
  },

  trofast_unit: {
    type: 'trofast_unit',
    name: 'Meuble rangement 9 bacs',
    category: 'chambres',
    defaultDims: { w: 0.94, h: 0.54, d: 0.44 },
    defaultColor: 'pinWood',
    desc: 'Meuble bas en pin 3 colonnes × 3 tiroirs/bacs blancs.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      const cols = 3;
      const rows = 3;
      const cw = (w - 0.12) / cols;
      const rh = (h - 0.10) / rows;
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          const cx = -w / 2 + 0.06 + (c + 0.5) * cw;
          const ry = 0.04 + (r + 0.5) * rh;
          g.add(box(cx - cw * 0.42, cx + cw * 0.42, ry - rh * 0.36, ry + rh * 0.36, d / 2 - 0.02, d / 2 + 0.018, MAT.ceramicWhite));
        }
      }
      return g;
    }
  },

  bookcase_wood: {
    type: 'bookcase_wood',
    name: 'Bibliothèque / Étagère bois',
    category: 'chambres',
    defaultDims: { w: 0.80, h: 1.45, d: 0.35 },
    defaultColor: 'mediumOak',
    desc: 'Bibliothèque ou étagère tout bois (haute ou basse selon hauteur).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, -w / 2 + 0.03, 0, h, -d / 2, d / 2, primaryMat));
      g.add(box(w / 2 - 0.03, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, -d / 2 + 0.025, primaryMat));
      const levels = Math.max(3, Math.round(h / 0.34) + 1);
      const bookColors = [0x3b82f6, 0xef4444, 0xf59e0b, 0x10b981, 0x8b5cf6, 0xe2e8f0, 0x334155];
      for (let s = 0; s < levels; s++) {
        const sy = 0.05 + (s / (levels - 1)) * (h - 0.09);
        g.add(box(-w / 2 + 0.02, w / 2 - 0.02, sy, sy + 0.03, -d / 2 + 0.01, d / 2 - 0.01, primaryMat));
        if (s < levels - 1) {
          const stepH = (h - 0.09) / (levels - 1);
          const count = Math.max(2, Math.floor((w - 0.14) / 0.15));
          for (let b = 0; b < count; b++) {
            const bx = -w / 2 + 0.10 + (b + 0.5) * ((w - 0.20) / count);
            const bh = Math.min(stepH - 0.06, 0.18 + ((s + b) % 3) * 0.035);
            const bm = new THREE.MeshStandardMaterial({ color: bookColors[(s * 3 + b) % bookColors.length], roughness: 0.8 });
            g.add(box(bx - 0.045, bx + 0.045, sy + 0.03, sy + 0.03 + bh, -d * 0.32, d * 0.28, bm));
          }
        }
      }
      return g;
    }
  },

  wall_shelves_pair: {
    type: 'wall_shelves_pair',
    name: 'Étagères murales bois (×2)',
    category: 'sdb',
    defaultDims: { w: 0.44, h: 0.36, d: 0.12 },
    defaultColor: 'lightOak',
    defaultY: 1.00,
    desc: 'Paire de petites étagères murales bois fines (12 cm) avec rebord arrière.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const t = 0.024;
      [0, Math.max(0.18, h - t)].forEach((sy) => {
        // Horizontal shelf board
        g.add(box(-w / 2, w / 2, sy, sy + t, -d / 2, d / 2, primaryMat));
        // Subtle rear lip
        g.add(box(-w / 2, w / 2, sy + t, sy + t + 0.032, -d / 2, -d / 2 + 0.018, primaryMat));
      });
      return g;
    }
  },

  wardrobe_4doors: {
    type: 'wardrobe_4doors',
    name: 'Placard mural 4 portes bois',
    category: 'chambres',
    defaultDims: { w: 1.24, h: 2.35, d: 0.56 },
    defaultColor: 'mediumOak',
    desc: 'Placard mural toute hauteur à 4 portes bois et poignées noires.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      // 3 vertical door gaps (4 doors total)
      [-w / 4, 0, w / 4].forEach((gx) => {
        g.add(box(gx - 0.004, gx + 0.004, 0.02, h - 0.02, d / 2 - 0.005, d / 2 + 0.006, MAT.darkWood));
      });
      // 2 pairs of vertical black handles (center of doors 1/2 and doors 3/4)
      [-w / 4 - 0.028, -w / 4 + 0.028, w / 4 - 0.028, w / 4 + 0.028].forEach((hx) => {
        g.add(box(hx - 0.009, hx + 0.009, h * 0.36, h * 0.54, d / 2, d / 2 + 0.024, MAT.blackMetal));
      });
      return g;
    }
  },

  // =======================================================================
  // NOUVEAUX ASSETS GÉNÉRIQUES (LOT 3A)
  // =======================================================================
  piscine: {
    type: 'piscine',
    name: 'Piscine',
    category: 'exterieur',
    defaultDims: { w: 6.00, h: 0.20, d: 3.00 },
    defaultColor: 'poolCoping',
    defaultY: -0.50,
    desc: 'Bassin rectangulaire avec margelles pierre claire, parois bleu clair et eau turquoise semi-transparente.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const copingW = Math.min(0.28, w * 0.12, d * 0.16);
      const innerW = Math.max(0.2, w - copingW * 2);
      const innerD = Math.max(0.2, d - copingW * 2);
      const linerTop = h * 0.35;
      const waterY = Math.max(linerTop + 0.02, h - 0.06);

      // Margelles périphériques en pierre claire
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, -d / 2 + copingW, primaryMat));
      g.add(box(-w / 2, w / 2, 0, h, d / 2 - copingW, d / 2, primaryMat));
      g.add(box(-w / 2, -w / 2 + copingW, 0, h, -d / 2 + copingW, d / 2 - copingW, primaryMat));
      g.add(box(w / 2 - copingW, w / 2, 0, h, -d / 2 + copingW, d / 2 - copingW, primaryMat));

      // Bassin intérieur (fond + léger rebord liner bleu clair)
      g.add(box(-innerW / 2, innerW / 2, 0, 0.04, -innerD / 2, innerD / 2, MAT.poolLiner));
      const linerT = 0.03;
      g.add(box(-innerW / 2, innerW / 2, 0.04, h - 0.01, -innerD / 2, -innerD / 2 + linerT, MAT.poolLiner));
      g.add(box(-innerW / 2, innerW / 2, 0.04, h - 0.01, innerD / 2 - linerT, innerD / 2, MAT.poolLiner));
      g.add(box(-innerW / 2, -innerW / 2 + linerT, 0.04, h - 0.01, -innerD / 2 + linerT, innerD / 2 - linerT, MAT.poolLiner));
      g.add(box(innerW / 2 - linerT, innerW / 2, 0.04, h - 0.01, -innerD / 2 + linerT, innerD / 2 - linerT, MAT.poolLiner));

      // Plan d'eau turquoise semi-transparent
      g.add(box(-innerW / 2 + linerT, innerW / 2 - linerT, waterY - 0.02, waterY, -innerD / 2 + linerT, innerD / 2 - linerT, MAT.poolWater));
      return g;
    }
  },

  armoire_toilette_miroir: {
    type: 'armoire_toilette_miroir',
    name: 'Armoire de toilette miroir',
    category: 'sdb',
    defaultDims: { w: 0.80, h: 0.70, d: 0.18 },
    defaultColor: 'lightOak',
    defaultY: 1.30,
    desc: 'Meuble mural en bois avec double porte miroir en façade.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const frontRecess = Math.min(0.02, d * 0.30);
      const bodyFrontZ = d / 2 - frontRecess;
      // Caisson bois en retrait de 2 cm à l'avant
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, bodyFrontZ, primaryMat));
      // Double porte miroir nettement devant le caisson avec fin interstice central de 6 mm
      const zGap = Math.min(0.004, frontRecess * 0.25);
      const doorBackZ = bodyFrontZ + zGap;
      const doorFrontZ = d / 2;
      const margin = Math.min(0.008, w * 0.05, h * 0.05);
      const gap = 0.006;
      g.add(box(-w / 2 + margin, -gap / 2, margin, h - margin, doorBackZ, doorFrontZ, MAT.mirror));
      g.add(box(gap / 2, w / 2 - margin, margin, h - margin, doorBackZ, doorFrontZ, MAT.mirror));
      return g;
    }
  },

  douche_italienne_droite: {
    type: 'douche_italienne_droite',
    name: 'Douche italienne (paroi droite)',
    category: 'sdb',
    defaultDims: { w: 1.20, h: 2.00, d: 0.90 },
    defaultColor: 'ceramicWhite',
    desc: 'Receveur plat, caniveau, colonne noire au fond et paroi vitrée fixe à droite sur toute la profondeur.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const trayH = 0.06;
      // Receveur plat
      g.add(box(-w / 2, w / 2, 0, trayH, -d / 2, d / 2, primaryMat));
      // Caniveau linéaire au fond
      g.add(box(-w * 0.34, w * 0.34, trayH, trayH + 0.008, -d / 2 + 0.08, -d / 2 + 0.14, MAT.chrome));
      // Paroi vitrée fixe placée à DROITE (+X) sur toute la longueur/profondeur (-d/2..+d/2)
      g.add(box(w / 2 - 0.02, w / 2, trayH, h, -d / 2, d / 2, MAT.glass));
      // Profilés noirs
      g.add(box(w / 2 - 0.028, w / 2 + 0.004, h - 0.03, h, -d / 2, d / 2, MAT.blackMetal));
      g.add(box(w / 2 - 0.028, w / 2 + 0.004, trayH, h, -d / 2, -d / 2 + 0.028, MAT.blackMetal));
      g.add(box(w / 2 - 0.028, w / 2 + 0.004, trayH, h, d / 2 - 0.028, d / 2, MAT.blackMetal));
      // Colonne de douche noire sur le mur du fond (-Z)
      g.add(box(-0.11, 0.11, 0.95, 1.03, -d / 2 + 0.015, -d / 2 + 0.06, MAT.blackMetal));
      g.add(cyl(0.014, 0.014, Math.min(1.10, h - 0.90), 10, 0, 1.48, -d / 2 + 0.04, MAT.blackMetal));
      g.add(box(-0.015, 0.015, h - 0.10, h - 0.07, -d / 2 + 0.04, -d / 2 + 0.32, MAT.blackMetal));
      g.add(cyl(0.11, 0.11, 0.02, 16, 0, h - 0.11, -d / 2 + 0.30, MAT.blackMetal));
      return g;
    }
  },

  armoire_3p_miroir_gauche: {
    type: 'armoire_3p_miroir_gauche',
    name: 'Armoire 3 portes (miroir gauche)',
    category: 'chambres',
    defaultDims: { w: 1.25, h: 2.10, d: 0.60 },
    defaultColor: 'lightOak',
    desc: 'Armoire 3 portes asymétrique : miroir gauche (40 %), bois centre (40 %), bois droite (20 %).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const split1 = -w / 2 + w * 0.40;
      const split2 = -w / 2 + w * 0.80;
      // Caisson
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      // Porte miroir à gauche (40 %)
      g.add(box(-w / 2 + 0.015, split1 - 0.008, 0.03, h - 0.03, d / 2 - 0.004, d / 2 + 0.014, MAT.mirror));
      // Traits de séparation verticaux entre les 3 portes
      g.add(box(split1 - 0.006, split1 + 0.006, 0.02, h - 0.02, d / 2 - 0.004, d / 2 + 0.016, MAT.charcoal));
      g.add(box(split2 - 0.006, split2 + 0.006, 0.02, h - 0.02, d / 2 - 0.004, d / 2 + 0.016, MAT.charcoal));
      // Poignées verticales fines
      g.add(box(split1 - 0.038, split1 - 0.024, h * 0.42, h * 0.62, d / 2 + 0.014, d / 2 + 0.028, MAT.blackMetal));
      g.add(box(split1 + 0.024, split1 + 0.038, h * 0.42, h * 0.62, d / 2, d / 2 + 0.024, MAT.blackMetal));
      g.add(box(split2 + 0.022, split2 + 0.036, h * 0.42, h * 0.62, d / 2, d / 2 + 0.024, MAT.blackMetal));
      return g;
    }
  },

  lit_double_sans_tete: {
    type: 'lit_double_sans_tete',
    name: 'Lit double sans tête',
    category: 'chambres',
    defaultDims: { w: 1.60, h: 0.55, d: 2.00 },
    defaultColor: 'fabricBeige',
    desc: 'Lit double avec cadre bois, pieds, matelas, couette et 2 oreillers, sans tête de lit.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const legH = Math.min(0.10, h * 0.18);
      const frameTop = Math.min(0.30, h * 0.54);
      const mattressTop = Math.min(0.46, h * 0.84);
      // 4 pieds
      [
        [-w / 2 + 0.06, -d / 2 + 0.06],
        [w / 2 - 0.06, -d / 2 + 0.06],
        [-w / 2 + 0.06, d / 2 - 0.06],
        [w / 2 - 0.06, d / 2 - 0.06],
      ].forEach(([lx, lz]) => {
        g.add(box(lx - 0.03, lx + 0.03, 0, legH, lz - 0.03, lz + 0.03, MAT.darkWood));
      });
      // Cadre bois
      g.add(box(-w / 2, w / 2, legH, frameTop, -d / 2, d / 2, MAT.lightOak));
      // Matelas (strictement sans tête de lit)
      g.add(box(-w / 2 + 0.03, w / 2 - 0.03, frameTop, mattressTop, -d / 2 + 0.03, d / 2 - 0.03, MAT.ceramicWhite));
      // Couette
      g.add(box(-w / 2 + 0.01, w / 2 - 0.01, frameTop + 0.02, Math.min(h, mattressTop + 0.05), -d * 0.22, d / 2, primaryMat));
      // 2 oreillers
      const pw = w * 0.36;
      const pillowTop = Math.min(h, mattressTop + 0.09);
      g.add(box(-w * 0.24 - pw / 2, -w * 0.24 + pw / 2, mattressTop, pillowTop, -d / 2 + 0.10, -d / 2 + 0.42, MAT.ceramicWhite));
      g.add(box(w * 0.24 - pw / 2, w * 0.24 + pw / 2, mattressTop, pillowTop, -d / 2 + 0.10, -d / 2 + 0.42, MAT.ceramicWhite));
      return g;
    }
  },

  lit_simple_sans_tete: {
    type: 'lit_simple_sans_tete',
    name: 'Lit simple sans tête',
    category: 'chambres',
    layer: 'furniture',
    defaultDims: { w: 0.90, h: 0.50, d: 1.90 },
    defaultColor: 'fabricBlue',
    desc: 'Lit simple 1 place avec cadre bois, pieds, matelas, couette et 1 oreiller, strictement sans tête de lit.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const legH = Math.min(0.10, h * 0.20);
      const frameTop = Math.min(0.28, h * 0.56);
      const mattressTop = Math.min(0.43, h * 0.86);
      const legOffX = Math.min(0.06, w * 0.12);
      const legOffZ = Math.min(0.06, d * 0.08);
      const legHalf = Math.min(0.03, w * 0.06, d * 0.04);

      // 4 pieds en bois foncé (y = 0..legH)
      [
        [-w / 2 + legOffX, -d / 2 + legOffZ],
        [w / 2 - legOffX, -d / 2 + legOffZ],
        [-w / 2 + legOffX, d / 2 - legOffZ],
        [w / 2 - legOffX, d / 2 - legOffZ],
      ].forEach(([lx, lz]) => {
        g.add(box(lx - legHalf, lx + legHalf, 0, legH, lz - legHalf, lz + legHalf, MAT.darkWood));
      });

      // Cadre bois légèrement en retrait sur X et +Z pour éviter toute coplanarité avec la couette
      const frameInset = Math.min(0.01, w * 0.03, d * 0.02);
      g.add(box(-w / 2 + frameInset, w / 2 - frameInset, legH, frameTop, -d / 2, d / 2 - frameInset, MAT.lightOak));

      // Matelas blanc (strictement sans tête de lit)
      const matInset = Math.min(0.03, w * 0.07, d * 0.05);
      g.add(box(-w / 2 + matInset, w / 2 - matInset, frameTop + 0.002, mattressTop, -d / 2 + matInset, d / 2 - matInset, MAT.ceramicWhite));

      // Couette / couverture pilotée par primaryMat, débordant légèrement sur les côtés et le pied
      const duvetTop = Math.min(h, mattressTop + 0.05);
      g.add(box(-w / 2, w / 2, frameTop + 0.02, duvetTop, -d * 0.20, d / 2, primaryMat));

      // 1 oreiller centré
      const pw = Math.min(w * 0.72, 0.65);
      const pillowTop = Math.min(h, mattressTop + 0.085);
      const pZ1 = -d / 2 + Math.min(0.10, d * 0.08);
      const pZ2 = -d / 2 + Math.min(0.42, d * 0.26);
      g.add(box(-pw / 2, pw / 2, mattressTop + 0.003, pillowTop, pZ1, Math.max(pZ1 + 0.04, pZ2), MAT.ceramicWhite));

      return g;
    }
  },

  etagere_chevet_simple: {
    type: 'etagere_chevet_simple',
    name: 'Étagère chevet simple',
    category: 'chambres',
    defaultDims: { w: 0.35, h: 0.85, d: 0.30 },
    defaultColor: 'lightOak',
    desc: 'Petite étagère chevet ouverte en bois posée au sol avec 3 niches ouvertes.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const t = 0.022;
      // Montants latéraux + fond fin
      g.add(box(-w / 2, -w / 2 + t, 0, h, -d / 2, d / 2, primaryMat));
      g.add(box(w / 2 - t, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + t, w / 2 - t, 0, h, -d / 2, -d / 2 + 0.016, primaryMat));
      // 4 tablettes (3 niches ouvertes, posé au sol)
      const shelves = 4;
      for (let i = 0; i < shelves; i++) {
        const sy = (i / (shelves - 1)) * (h - t);
        g.add(box(-w / 2 + t, w / 2 - t, sy, sy + t, -d / 2 + 0.016, d / 2, primaryMat));
      }
      return g;
    }
  },

  porte_placard_double: {
    type: 'porte_placard_double',
    name: 'Double porte placard',
    category: 'archi',
    layer: 'plan',
    defaultDims: { w: 1.20, h: 2.10, d: 0.06 },
    defaultColor: 'ceramicWhite',
    desc: 'Double porte de placard blanche avec rainure centrale et 2 poignées discrètes.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const frameT = 0.028;
      // Cadre discret
      g.add(box(-w / 2, -w / 2 + frameT, 0, h, -d / 2, d / 2, MAT.wallInt));
      g.add(box(w / 2 - frameT, w / 2, 0, h, -d / 2, d / 2, MAT.wallInt));
      g.add(box(-w / 2, w / 2, h - frameT, h, -d / 2, d / 2, MAT.wallInt));
      // 2 vantaux blancs
      g.add(box(-w / 2 + frameT, -0.004, 0.005, h - frameT, -d * 0.35, d * 0.35, primaryMat));
      g.add(box(0.004, w / 2 - frameT, 0.005, h - frameT, -d * 0.35, d * 0.35, primaryMat));
      // Rainure centrale
      g.add(box(-0.004, 0.004, 0.005, h - frameT, -d * 0.36, d * 0.36, MAT.rearFurniture));
      // 2 poignées discrètes
      g.add(box(-0.052, -0.036, h * 0.46, h * 0.56, d * 0.35, d * 0.55, MAT.silver));
      g.add(box(0.036, 0.052, h * 0.46, h * 0.56, d * 0.35, d * 0.55, MAT.silver));
      return g;
    }
  },

  porte_garage: {
    type: 'porte_garage',
    name: 'Porte de garage',
    category: 'archi',
    layer: 'plan',
    defaultDims: { w: 2.40, h: 2.10, d: 0.10 },
    defaultColor: 'ceramicWhite',
    desc: 'Porte de garage blanche à rainures verticales, encadrement gris foncé et poignée ronde noire.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const frameT = 0.06;
      // Encadrement gris foncé
      g.add(box(-w / 2, -w / 2 + frameT, 0, h, -d / 2, d / 2, MAT.charcoal));
      g.add(box(w / 2 - frameT, w / 2, 0, h, -d / 2, d / 2, MAT.charcoal));
      g.add(box(-w / 2, w / 2, h - frameT, h, -d / 2, d / 2, MAT.charcoal));
      // Panneau blanc principal
      const innerW = Math.max(0.2, w - frameT * 2);
      const innerH = Math.max(0.2, h - frameT);
      g.add(box(-innerW / 2, innerW / 2, 0, innerH, -d * 0.35, d * 0.35, primaryMat));
      // Rainures verticales régulières
      const grooves = Math.max(4, Math.round(innerW / 0.16));
      for (let i = 1; i < grooves; i++) {
        const gx = -innerW / 2 + (i / grooves) * innerW;
        g.add(box(gx - 0.004, gx + 0.004, 0.02, innerH - 0.02, d * 0.34, d * 0.38, MAT.rearFurniture));
      }
      // Petite poignée ronde noire centrée dans le tiers inférieur
      const handle = cyl(0.028, 0.028, 0.03, 14, 0, innerH * 0.24, d * 0.42, MAT.blackMetal);
      handle.rotation.x = Math.PI / 2;
      g.add(handle);
      return g;
    }
  },

  escalier_terrasse_inverse: {
    type: 'escalier_terrasse_inverse',
    name: 'Escalier terrasse (inversé)',
    category: 'exterieur',
    defaultDims: { w: 0.90, h: 0.63, d: 2.20 },
    defaultColor: 'terracotta',
    defaultY: -0.50,
    desc: '4 marches terre cuite avec muret latéral placé de l’autre côté (symétrie X).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const paraW = Math.min(0.25, d * 0.14);
      // Muret latéral inversé sur le côté -Z (symétrie miroir de stairs_terracotta)
      g.add(box(-w / 2, w / 2, 0, h - 0.05, -d / 2, -d / 2 + paraW, MAT.wallExt));
      g.add(box(-w / 2 - 0.02, w / 2 + 0.02, h - 0.05, h, -d / 2 - 0.02, -d / 2 + paraW + 0.02, primaryMat));
      // 4 marches descendant vers -X
      const steps = 4;
      const sw = w / steps;
      for (let i = 0; i < steps; i++) {
        const sh = ((i + 1) / steps) * (h - 0.14);
        const x1 = -w / 2 + i * sw;
        g.add(box(x1, x1 + sw, 0, sh, -d / 2 + paraW, d / 2, primaryMat));
      }
      return g;
    }
  },

  escalier_parpaing: {
    type: 'escalier_parpaing',
    name: 'Escalier parpaing',
    category: 'exterieur',
    defaultDims: { w: 1.20, h: 0.50, d: 0.90 },
    defaultColor: 'concreteBlock',
    defaultY: -0.50,
    desc: 'Escalier extérieur simple de 3 marches en parpaing gris brut sans bordure décorative.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const steps = 3;
      const sd = d / steps;
      for (let i = 0; i < steps; i++) {
        const sh = ((steps - i) / steps) * h;
        const z1 = -d / 2 + i * sd;
        g.add(box(-w / 2, w / 2, 0, sh, z1, z1 + sd, primaryMat));
      }
      return g;
    }
  },

  arbre_a_chat: {
    type: 'arbre_a_chat',
    name: 'Arbre à chat compact',
    category: 'salon',
    defaultDims: { w: 0.40, h: 0.75, d: 0.40 },
    defaultColor: 'sofaGray',
    desc: 'Petit arbre à chat avec niche cubique basse, poteau griffoir sisal et plateforme carrée.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const nicheH = h * 0.42;
      const platT = Math.min(0.045, h * 0.08);
      const wallT = Math.min(0.032, w * 0.12, d * 0.12, nicheH * 0.15);

      // Niche cubique basse en panneaux (fond, dessus, dos, côtés + montants avant)
      g.add(box(-w / 2, w / 2, 0, wallT, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2, w / 2, nicheH - wallT, nicheH, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2, w / 2, wallT, nicheH - wallT, -d / 2, -d / 2 + wallT, primaryMat));
      g.add(box(-w / 2, -w / 2 + wallT, wallT, nicheH - wallT, -d / 2 + wallT, d / 2, primaryMat));
      g.add(box(w / 2 - wallT, w / 2, wallT, nicheH - wallT, -d / 2 + wallT, d / 2, primaryMat));
      // Montants frontaux encadrant l'ouverture
      const openingHalfW = w * 0.28;
      const openingTop = nicheH * 0.78;
      g.add(box(-w / 2 + wallT, -openingHalfW, wallT, nicheH - wallT, d / 2 - wallT, d / 2, primaryMat));
      g.add(box(openingHalfW, w / 2 - wallT, wallT, nicheH - wallT, d / 2 - wallT, d / 2, primaryMat));
      g.add(box(-openingHalfW, openingHalfW, openingTop, nicheH - wallT, d / 2 - wallT, d / 2, primaryMat));
      // Fond sombre de la niche en retrait (zéro Z-fighting)
      g.add(box(-w / 2 + wallT + 0.004, w / 2 - wallT - 0.004, wallT + 0.002, nicheH - wallT - 0.002, -d / 2 + wallT + 0.004, d / 2 - wallT - 0.015, MAT.charcoal));

      // Poteau griffoir cylindrique beige / sisal
      const postH = Math.max(0.05, h - nicheH - platT);
      const postR = Math.min(0.045, w * 0.14, d * 0.14);
      g.add(cyl(postR, postR, postH, 16, 0, nicheH + postH / 2, 0, MAT.fabricBeige));

      // Plateforme carrée en haut
      const topW = w * 0.92;
      const topD = d * 0.92;
      g.add(box(-topW / 2, topW / 2, h - platT, h, -topD / 2, topD / 2, primaryMat));
      return g;
    }
  },

  tabouret_rond: {
    type: 'tabouret_rond',
    name: 'Tabouret rond scandinave',
    category: 'salon',
    defaultDims: { w: 0.36, h: 0.45, d: 0.36 },
    defaultColor: 'teal',
    desc: 'Tabouret rond avec assise rembourrée et 4 pieds bois clair fuselés inclinés.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const seatH = Math.min(0.10, h * 0.24);
      const r = Math.min(w, d) / 2;
      const seat = cyl(r, r * 0.98, seatH, 24, 0, h - seatH / 2, 0, primaryMat);
      if (r > 0) {
        seat.scale.set(w / (r * 2), 1, d / (r * 2));
      }
      g.add(seat);

      const legTopY = h - seatH + 0.01;
      const up = new THREE.Vector3(0, 1, 0);
      const legRadTop = Math.max(0.016, Math.min(0.026, r * 0.13));
      const legRadBot = Math.max(0.011, legRadTop * 0.65);

      for (let i = 0; i < 4; i++) {
        const ang = Math.PI / 4 + (i * Math.PI) / 2;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const topPt = new THREE.Vector3(cosA * (w * 0.29), legTopY, sinA * (d * 0.29));
        const botPt = new THREE.Vector3(cosA * (w * 0.425), 0, sinA * (d * 0.425));
        const dir = new THREE.Vector3().subVectors(topPt, botPt);
        const len = dir.length();
        const mid = new THREE.Vector3().addVectors(topPt, botPt).multiplyScalar(0.5);
        const leg = cyl(legRadTop, legRadBot, len, 12, mid.x, mid.y, mid.z, MAT.lightOak);
        leg.quaternion.setFromUnitVectors(up, dir.normalize());
        g.add(leg);
      }
      return g;
    }
  },

  poubelle_roulante: {
    type: 'poubelle_roulante',
    name: 'Poubelle extérieure roulante',
    category: 'exterieur',
    defaultDims: { w: 0.50, h: 0.95, d: 0.60 },
    defaultColor: 'burgundy',
    desc: 'Bac poubelle extérieur gris anthracite sur 2 roulettes arrière avec couvercle coloré (bordeaux, jaune, etc.).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const wheelR = Math.min(0.085, h * 0.11, d * 0.16);
      const wheelT = Math.min(0.04, w * 0.09);
      const bodyBottom = wheelR * 0.72;
      const lidH = Math.min(0.08, h * 0.09);
      const bodyTop = h - lidH;
      const bodyH = Math.max(0.15, bodyTop - bodyBottom);

      // 2 petites roulettes arrière (-Z) + essieu fin
      const wheelZ = -d / 2 + wheelR + 0.015;
      [-w * 0.38, w * 0.38].forEach((wx) => {
        const wheel = cyl(wheelR, wheelR, wheelT, 16, wx, wheelR, wheelZ, MAT.blackMetal);
        wheel.rotation.z = Math.PI / 2;
        g.add(wheel);
      });
      const axle = cyl(0.012, 0.012, w * 0.84, 8, 0, wheelR, wheelZ, MAT.silver);
      axle.rotation.z = Math.PI / 2;
      g.add(axle);

      // Corps gris anthracite légèrement évasé vers le haut
      const bodyGeom = new THREE.CylinderGeometry(0.65, 0.53, bodyH, 4, 1);
      bodyGeom.rotateY(Math.PI / 4);
      const bodyMesh = new THREE.Mesh(bodyGeom, MAT.charcoal);
      bodyMesh.scale.set(w * 0.92, 1, d * 0.88);
      bodyMesh.position.set(0, bodyBottom + bodyH / 2, 0.01);
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      g.add(bodyMesh);

      // Bordure haute et barre de poussée arrière
      const rimH = Math.min(0.038, bodyH * 0.07);
      g.add(box(-w * 0.48, w * 0.48, bodyTop - rimH, bodyTop, -d * 0.44, d * 0.46, MAT.charcoal));
      g.add(box(-w * 0.42, w * 0.42, bodyTop - rimH * 1.1, bodyTop - rimH * 0.2, -d * 0.50, -d * 0.44, MAT.blackMetal));

      // Couvercle teinté via primaryMat (avec jeu vertical anti Z-fighting)
      const lidGap = 0.004;
      const lidBaseY = bodyTop + lidGap;
      g.add(box(-w * 0.49, w * 0.49, lidBaseY, lidBaseY + lidH * 0.55, -d * 0.45, d * 0.47, primaryMat));
      g.add(box(-w * 0.42, w * 0.42, lidBaseY + lidH * 0.55, h, -d * 0.36, d * 0.36, primaryMat));
      return g;
    }
  },

  caillebotis_bois: {
    type: 'caillebotis_bois',
    name: 'Caillebotis bois',
    category: 'exterieur',
    defaultDims: { w: 1.40, h: 0.04, d: 0.70 },
    defaultColor: 'darkWood',
    desc: 'Caillebotis extérieur plat en lattes de bois parallèles légèrement espacées.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const battenH = Math.max(0.008, h * 0.40);
      const battenW = Math.min(0.045, w * 0.08);
      // 3 tasseaux de support transversaux sous les lames
      [-w * 0.40, 0, w * 0.40].forEach((bx) => {
        g.add(box(bx - battenW / 2, bx + battenW / 2, 0, battenH, -d / 2 + 0.015, d / 2 - 0.015, primaryMat));
      });
      // Lames parallèles orientées selon X, espacées selon Z
      const slatCount = Math.max(3, Math.round(d / 0.085));
      const gap = Math.min(0.014, (d / slatCount) * 0.22);
      const slatD = Math.max(0.015, (d - gap * (slatCount - 1)) / slatCount);
      for (let i = 0; i < slatCount; i++) {
        const z1 = -d / 2 + i * (slatD + gap);
        g.add(box(-w / 2, w / 2, battenH, h, z1, z1 + slatD, primaryMat));
      }
      return g;
    }
  },

  treillis_bois: {
    type: 'treillis_bois',
    name: 'Treillis bois ajouré',
    category: 'exterieur',
    defaultDims: { w: 1.00, h: 1.10, d: 0.05 },
    defaultColor: 'lightOak',
    desc: 'Panneau brise-vue en treillis bois clair ajouré (quadrillage de fines lattes et cadre).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const frameW = Math.min(0.045, w * 0.08, h * 0.08);
      const innerW = Math.max(0.05, w - frameW * 2);
      const innerH = Math.max(0.05, h - frameW * 2);

      // Cadre bois 4 côtés (sans chevauchement coplanaire)
      g.add(box(-w / 2, -w / 2 + frameW, 0, h, -d / 2, d / 2, primaryMat));
      g.add(box(w / 2 - frameW, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + frameW, w / 2 - frameW, 0, frameW, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + frameW, w / 2 - frameW, h - frameW, h, -d / 2, d / 2, primaryMat));

      // Quadrillage : lattes verticales en z=[-slatD, 0] et horizontales en z=[0.001, slatD+0.001]
      const slatD = Math.max(0.008, Math.min(0.014, d * 0.34));
      const slatT = Math.min(0.022, innerW * 0.06, innerH * 0.06);
      const vCount = Math.max(2, Math.round(innerW / 0.14));
      const hCount = Math.max(2, Math.round(innerH / 0.14));

      for (let i = 1; i < vCount; i++) {
        const vx = -w / 2 + frameW + (i / vCount) * innerW;
        g.add(box(vx - slatT / 2, vx + slatT / 2, frameW, h - frameW, -slatD, 0, primaryMat));
      }
      for (let j = 1; j < hCount; j++) {
        const hy = frameW + (j / hCount) * innerH;
        g.add(box(-w / 2 + frameW, w / 2 - frameW, hy - slatT / 2, hy + slatT / 2, 0.001, slatD + 0.001, primaryMat));
      }
      return g;
    }
  },

  portail_fer_noir: {
    type: 'portail_fer_noir',
    name: 'Portail fer forgé noir',
    category: 'exterieur',
    defaultDims: { w: 3.00, h: 1.75, d: 0.10 },
    defaultColor: 'blackMetal',
    desc: 'Portail ou portillon en fer forgé noir avec poteaux, soubassement plein, barreaux et pointes.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const postW = Math.min(0.10, w * 0.08, d);
      const innerW = Math.max(0.1, w - postW * 2);
      const baseBottom = Math.min(0.05, h * 0.04);
      const railH = Math.min(0.045, h * 0.04);
      const railD = Math.min(0.04, d * 0.55);
      const panelTop = h * 0.34;
      const topRailY = h - Math.min(0.14, h * 0.10);

      // 2 poteaux latéraux carrés
      g.add(box(-w / 2, -w / 2 + postW, 0, h, -postW / 2, postW / 2, primaryMat));
      g.add(box(w / 2 - postW, w / 2, 0, h, -postW / 2, postW / 2, primaryMat));

      // Traverses basse, médiane et haute
      g.add(box(-innerW / 2, innerW / 2, baseBottom, baseBottom + railH, -railD / 2, railD / 2, primaryMat));
      g.add(box(-innerW / 2, innerW / 2, panelTop - railH, panelTop, -railD / 2, railD / 2, primaryMat));
      g.add(box(-innerW / 2, innerW / 2, topRailY, topRailY + railH, -railD / 2, railD / 2, primaryMat));

      // Soubassement plein en tôle sur le tiers inférieur
      const sheetD = Math.max(0.008, railD * 0.35);
      g.add(box(-innerW / 2, innerW / 2, baseBottom + railH, panelTop - railH, -sheetD / 2, sheetD / 2, primaryMat));

      // Barreaux verticaux sur les deux tiers supérieurs + pointes discrètes en haut
      const barCount = Math.max(3, Math.round(innerW / 0.14));
      const barR = Math.min(0.014, innerW / (barCount * 5));
      const barBottom = panelTop;
      const barTop = Math.min(h - 0.04, topRailY + railH + 0.06);
      const tipH = Math.max(0.03, Math.min(0.07, h - barTop));

      for (let i = 1; i < barCount; i++) {
        const bx = -innerW / 2 + (i / barCount) * innerW;
        g.add(box(bx - barR, bx + barR, barBottom, barTop, -barR, barR, primaryMat));
        const tip = new THREE.Mesh(new THREE.ConeGeometry(barR * 1.45, tipH, 4), primaryMat);
        tip.rotation.y = Math.PI / 4;
        tip.position.set(bx, barTop + tipH / 2, 0);
        tip.castShadow = true;
        g.add(tip);
      }
      return g;
    }
  },

  etendoir_linge: {
    type: 'etendoir_linge',
    name: 'Étendoir à linge',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 3.20, h: 1.80, d: 0.72 },
    defaultColor: 'teal',
    desc: 'Étendoir à linge extérieur à deux poteaux tubulaires en T haubanés et fils parallèles tendus.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const tubeR = Math.max(0.012, Math.min(0.025, d * 0.036, w * 0.014));
      const braceR = tubeR * 0.76;
      const barY = Math.max(tubeR * 2, h - tubeR * 1.6);
      const postX = Math.max(0.05, w / 2 - Math.min(0.22, w * 0.08));
      const crossHalfD = Math.max(0.06, d / 2 - tubeR * 1.2);
      const braceZ = Math.min(crossHalfD, d * 0.42);
      const braceAttachY = barY * 0.56;
      const gussetBotY = Math.max(0.06, barY - Math.min(0.26, h * 0.17));
      const gussetArmZ = Math.min(crossHalfD * 0.72, d * 0.30);

      [-postX, postX].forEach((px) => {
        // Platine d'ancrage au sol
        g.add(cyl(tubeR * 2.2, tubeR * 2.4, 0.024, 14, px, 0.012, 0, MAT.charcoal));

        // Poteau vertical principal
        g.add(cyl(tubeR, tubeR, barY, 14, px, barY / 2, 0, primaryMat));

        // Traverse horizontale en T alignée selon Z + embouts sombres
        const crossBar = cyl(tubeR * 0.92, tubeR * 0.92, crossHalfD * 2, 12, px, barY, 0, primaryMat);
        crossBar.rotation.x = Math.PI / 2;
        g.add(crossBar);

        [-crossHalfD, crossHalfD].forEach((cz) => {
          const cap = cyl(tubeR * 1.02, tubeR * 1.02, 0.018, 12, px, barY, cz + Math.sign(cz) * 0.008, MAT.blackMetal);
          cap.rotation.x = Math.PI / 2;
          g.add(cap);
        });

        // Jambe de force inclinée de stabilisation latérale (±Z) + goussets hauts sous la traverse
        [-1, 1].forEach((s) => {
          addStrut(
            g,
            new THREE.Vector3(px, braceAttachY, 0),
            new THREE.Vector3(px, 0.012, s * braceZ),
            braceR,
            primaryMat
          );
          g.add(cyl(braceR * 1.6, braceR * 1.8, 0.022, 10, px, 0.011, s * braceZ, MAT.charcoal));
          addStrut(
            g,
            new THREE.Vector3(px, gussetBotY, 0),
            new THREE.Vector3(px, barY, s * gussetArmZ),
            braceR * 0.72,
            primaryMat
          );
        });
      });

      // 5 fils de séchage fins parallèles légèrement détendus (caténaire subtile)
      const lineCount = 5;
      const wireR = Math.max(0.003, Math.min(0.0055, w * 0.002));
      const attachY = Math.min(h - wireR, barY + tubeR + wireR + 0.003);
      const sag = Math.min(0.055, h * 0.032);
      const spanZ = Math.max(0.05, crossHalfD * 1.68);
      for (let i = 0; i < lineCount; i++) {
        const t = lineCount > 1 ? i / (lineCount - 1) : 0.5;
        const lz = -spanZ / 2 + t * spanZ;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-postX, attachY, lz),
          new THREE.Vector3(0, attachY - sag, lz),
          new THREE.Vector3(postX, attachY, lz),
        ]);
        const wireGeom = new THREE.TubeGeometry(curve, 18, wireR, 6, false);
        const wire = new THREE.Mesh(wireGeom, MAT.whiteFrame);
        wire.castShadow = false;
        wire.receiveShadow = false;
        g.add(wire);
      }

      return g;
    }
  },

  paniere_linge: {
    type: 'paniere_linge',
    name: 'Panière à linge',
    category: 'sdb',
    layer: 'furniture',
    defaultDims: { w: 0.44, h: 0.62, d: 0.32 },
    defaultColor: 'lightOak',
    desc: 'Panière à linge en lattes de bambou/bois à coins arrondis, couvercle à poignée noire et anses corde.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const handleH = Math.min(0.044, h * 0.08);
      const lidH = Math.max(0.016, Math.min(0.028, h * 0.05));
      const gap = 0.004;
      const bodyTop = Math.max(0.06, h - handleH - lidH - gap);
      const bodyW = w * 0.90;
      const bodyD = d * 0.92;
      const cornerR = Math.min(0.065, bodyW * 0.24, bodyD * 0.24);

      // Corps principal arrondi (bambou / bois piloté par primaryMat)
      const bodyShape = createRoundedRectShape(bodyW, bodyD, cornerR);
      const bodyGeom = new THREE.ExtrudeGeometry(bodyShape, {
        depth: bodyTop,
        bevelEnabled: false,
        curveSegments: 10,
      });
      bodyGeom.rotateX(-Math.PI / 2);
      const bodyMesh = new THREE.Mesh(bodyGeom, primaryMat);
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      g.add(bodyMesh);

      // Bandeaux haut et bas légèrement saillants (sans Z-fighting)
      const rimH = Math.min(0.024, bodyTop * 0.06);
      const rimShape = createRoundedRectShape(bodyW + 0.008, bodyD + 0.008, cornerR + 0.004);
      const botRimGeom = new THREE.ExtrudeGeometry(rimShape, { depth: rimH, bevelEnabled: false, curveSegments: 10 });
      botRimGeom.rotateX(-Math.PI / 2);
      const botRim = new THREE.Mesh(botRimGeom, primaryMat);
      botRim.castShadow = true;
      botRim.receiveShadow = true;
      g.add(botRim);

      const topRimGeom = new THREE.ExtrudeGeometry(rimShape, { depth: rimH, bevelEnabled: false, curveSegments: 10 });
      topRimGeom.rotateX(-Math.PI / 2);
      topRimGeom.translate(0, bodyTop - rimH, 0);
      const topRim = new THREE.Mesh(topRimGeom, primaryMat);
      topRim.castShadow = true;
      topRim.receiveShadow = true;
      g.add(topRim);

      // Fine rainure d'ombre sous le couvercle (noyau retrait)
      const grooveShape = createRoundedRectShape(bodyW * 0.90, bodyD * 0.90, cornerR * 0.9);
      const grooveGeom = new THREE.ExtrudeGeometry(grooveShape, { depth: gap + 0.004, bevelEnabled: false, curveSegments: 8 });
      grooveGeom.rotateX(-Math.PI / 2);
      grooveGeom.translate(0, bodyTop - 0.001, 0);
      g.add(new THREE.Mesh(grooveGeom, MAT.charcoal));

      // Nervures verticales subtiles sur les faces avant et arrière (relief lattes de bambou)
      const slatSpanW = Math.max(0.06, bodyW - cornerR * 1.9);
      const slatCount = Math.max(4, Math.round(slatSpanW / 0.026));
      const slatW = (slatSpanW / slatCount) * 0.72;
      const slatY1 = rimH + 0.003;
      const slatY2 = Math.max(slatY1 + 0.01, bodyTop - rimH - 0.003);
      for (let i = 0; i < slatCount; i++) {
        const sx = -slatSpanW / 2 + ((i + 0.5) / slatCount) * slatSpanW;
        g.add(box(sx - slatW / 2, sx + slatW / 2, slatY1, slatY2, bodyD / 2, bodyD / 2 + 0.004, primaryMat));
        g.add(box(sx - slatW / 2, sx + slatW / 2, slatY1, slatY2, -bodyD / 2 - 0.004, -bodyD / 2, primaryMat));
      }

      // Couvercle plat débordant à coins arrondis
      const lidW = w * 0.94;
      const lidD = d * 0.98;
      const lidShape = createRoundedRectShape(lidW, lidD, cornerR + 0.008);
      const lidY = bodyTop + gap;
      const lidGeom = new THREE.ExtrudeGeometry(lidShape, {
        depth: lidH - 0.004,
        bevelEnabled: true,
        bevelThickness: 0.002,
        bevelSize: 0.002,
        bevelSegments: 2,
        curveSegments: 10,
      });
      lidGeom.rotateX(-Math.PI / 2);
      lidGeom.translate(0, lidY + 0.002, 0);
      const lidMesh = new THREE.Mesh(lidGeom, primaryMat);
      lidMesh.castShadow = true;
      lidMesh.receiveShadow = true;
      g.add(lidMesh);

      // 4 petits rivets discrets aux angles du couvercle
      const rivetY = lidY + lidH + 0.001;
      const rivetX = lidW * 0.36;
      const rivetZ = lidD * 0.32;
      [[-rivetX, -rivetZ], [rivetX, -rivetZ], [-rivetX, rivetZ], [rivetX, rivetZ]].forEach(([rx, rz]) => {
        g.add(cyl(0.004, 0.004, 0.004, 8, rx, rivetY, rz, MAT.charcoal));
      });

      // Poignée noire arquée sur le dessus du couvercle (plafonnée à h)
      const hSpan = Math.min(0.14, lidW * 0.36);
      const hBaseY = lidY + lidH;
      const hTopY = Math.min(h - 0.004, hBaseY + handleH);
      const handleCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-hSpan / 2, hBaseY, 0),
        new THREE.Vector3(-hSpan * 0.38, hTopY, 0),
        new THREE.Vector3(hSpan * 0.38, hTopY, 0),
        new THREE.Vector3(hSpan / 2, hBaseY, 0),
      ]);
      const handleMesh = new THREE.Mesh(
        new THREE.TubeGeometry(handleCurve, 18, Math.min(0.0085, handleH * 0.22), 8, false),
        MAT.blackMetal
      );
      handleMesh.castShadow = true;
      g.add(handleMesh);

      // Deux anses en corde claire sur les petits côtés (±X)
      const ropeR = Math.min(0.0065, w * 0.018);
      const ropeAnchorY = bodyTop * 0.84;
      const ropeDropY = Math.max(bodyTop * 0.56, ropeAnchorY - Math.min(0.14, bodyTop * 0.26));
      const ropeSpreadZ = Math.min(0.065, bodyD * 0.24);
      const ropeOutX = Math.min(w / 2 - ropeR, bodyW / 2 + Math.min(0.020, (w - bodyW) * 0.42));
      [-1, 1].forEach((side) => {
        const ax = side * (bodyW / 2 + 0.003);
        const ox = side * ropeOutX;
        const ropeCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(ax, ropeAnchorY, -ropeSpreadZ),
          new THREE.Vector3(ox, ropeAnchorY - 0.025, -ropeSpreadZ * 0.88),
          new THREE.Vector3(ox, ropeDropY, 0),
          new THREE.Vector3(ox, ropeAnchorY - 0.025, ropeSpreadZ * 0.88),
          new THREE.Vector3(ax, ropeAnchorY, ropeSpreadZ),
        ]);
        const ropeMesh = new THREE.Mesh(new THREE.TubeGeometry(ropeCurve, 16, ropeR, 8, false), MAT.wallInt);
        ropeMesh.castShadow = true;
        g.add(ropeMesh);
      });

      return g;
    }
  },

  guitare: {
    type: 'guitare',
    name: 'Guitare',
    category: 'salon',
    layer: 'furniture',
    defaultDims: { w: 0.42, h: 1.06, d: 0.36 },
    defaultColor: 'guitarSunburst',
    desc: 'Guitare acoustique dreadnought sur trépied noir, pickguard, rosace, manche et mécaniques chromées.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const tubeR = Math.max(0.008, Math.min(0.013, w * 0.032, d * 0.036));
      const hubY = h * 0.095;
      const hubZ = -d * 0.10;

      // Support trépied noir au sol (y = 0)
      const frontFootX = Math.min(w * 0.42, 0.20);
      const frontFootZ = d * 0.34;
      const backFootZ = -d * 0.42;
      addStrut(g, new THREE.Vector3(0, hubY, hubZ), new THREE.Vector3(-frontFootX, tubeR, frontFootZ), tubeR, MAT.blackMetal);
      addStrut(g, new THREE.Vector3(0, hubY, hubZ), new THREE.Vector3(frontFootX, tubeR, frontFootZ), tubeR, MAT.blackMetal);
      addStrut(g, new THREE.Vector3(0, hubY, hubZ), new THREE.Vector3(0, tubeR, backFootZ), tubeR, MAT.blackMetal);

      // Embouts caoutchouc au sol
      [
        [-frontFootX, frontFootZ],
        [frontFootX, frontFootZ],
        [0, backFootZ],
      ].forEach(([fx, fz]) => {
        g.add(cyl(tubeR * 1.25, tubeR * 1.25, tubeR * 2, 10, fx, tubeR, fz, MAT.charcoal));
      });

      // Mât vertical arrière du support + fourche de maintien du manche
      const yokeY = h * 0.72;
      const yokeZ = -d * 0.17;
      addStrut(g, new THREE.Vector3(0, hubY, hubZ), new THREE.Vector3(0, yokeY, yokeZ), tubeR * 0.92, MAT.blackMetal);
      [-1, 1].forEach((side) => {
        const armEndZ = Math.min(d * 0.16, hubZ + d * 0.20);
        addStrut(
          g,
          new THREE.Vector3(side * 0.045, hubY + 0.015, hubZ + 0.02),
          new THREE.Vector3(side * 0.095, hubY + 0.025, armEndZ),
          tubeR * 0.78,
          MAT.charcoal
        );
        // Petits crochets hauts visibles autour du manche
        addStrut(
          g,
          new THREE.Vector3(0, yokeY, yokeZ),
          new THREE.Vector3(side * 0.042, yokeY, yokeZ + 0.085),
          tubeR * 0.65,
          MAT.charcoal
        );
      });

      // Sous-groupe guitare légèrement incliné vers l'arrière sur le support
      const guitar = new THREE.Group();
      guitar.position.set(0, h * 0.085, 0.015);
      guitar.rotation.x = -0.14;

      const bodyH = h * 0.455;
      const bodyW = Math.min(w * 0.92, bodyH * 0.80);
      const bodyD = Math.min(d * 0.30, 0.105);

      // Silhouette caisse dreadnought (larges épaules rondes, taille marquée)
      const bodyShape = new THREE.Shape();
      bodyShape.moveTo(0, 0);
      bodyShape.bezierCurveTo(bodyW * 0.36, 0, bodyW * 0.50, bodyH * 0.12, bodyW * 0.50, bodyH * 0.30);
      bodyShape.bezierCurveTo(bodyW * 0.50, bodyH * 0.44, bodyW * 0.36, bodyH * 0.54, bodyW * 0.33, bodyH * 0.61);
      bodyShape.bezierCurveTo(bodyW * 0.31, bodyH * 0.68, bodyW * 0.40, bodyH * 0.77, bodyW * 0.39, bodyH * 0.88);
      bodyShape.bezierCurveTo(bodyW * 0.38, bodyH * 0.98, bodyW * 0.22, bodyH, 0, bodyH);
      bodyShape.bezierCurveTo(-bodyW * 0.22, bodyH, -bodyW * 0.38, bodyH * 0.98, -bodyW * 0.39, bodyH * 0.88);
      bodyShape.bezierCurveTo(-bodyW * 0.40, bodyH * 0.77, -bodyW * 0.31, bodyH * 0.68, -bodyW * 0.33, bodyH * 0.61);
      bodyShape.bezierCurveTo(-bodyW * 0.36, bodyH * 0.54, -bodyW * 0.50, bodyH * 0.44, -bodyW * 0.50, bodyH * 0.30);
      bodyShape.bezierCurveTo(-bodyW * 0.50, bodyH * 0.12, -bodyW * 0.36, 0, 0, 0);

      // Filet crème périphérique légèrement en retrait derrière la table avant
      const bindingGeom = new THREE.ExtrudeGeometry(bodyShape, {
        depth: bodyD * 0.92,
        bevelEnabled: false,
        curveSegments: 16,
      });
      bindingGeom.translate(0, 0, -bodyD / 2 + 0.002);
      bindingGeom.scale(1.016, 1.008, 1);
      guitar.add(new THREE.Mesh(bindingGeom, MAT.wallInt));

      // Caisse principale pilotée par primaryMat avec UV normalisés pour dégradé sunburst centré
      const bodyGeom = new THREE.ExtrudeGeometry(bodyShape, {
        depth: bodyD,
        bevelEnabled: false,
        curveSegments: 18,
      });
      bodyGeom.translate(0, 0, -bodyD / 2);
      const posAttr = bodyGeom.attributes.position;
      const uvAttr = bodyGeom.attributes.uv;
      for (let i = 0; i < posAttr.count; i++) {
        uvAttr.setXY(i, (posAttr.getX(i) + bodyW / 2) / bodyW, posAttr.getY(i) / bodyH);
      }
      uvAttr.needsUpdate = true;
      const bodyMesh = new THREE.Mesh(bodyGeom, primaryMat);
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      guitar.add(bodyMesh);

      const frontZ = bodyD / 2;

      // Rosace claire + ouverture sombre + barre micro claire (fidèle à la référence)
      const holeY = bodyH * 0.68;
      const holeR = bodyW * 0.135;
      const rosette = new THREE.Mesh(new THREE.RingGeometry(holeR * 1.02, holeR * 1.24, 24), MAT.fabricBeige);
      rosette.position.set(0, holeY, frontZ + 0.002);
      guitar.add(rosette);

      const hole = new THREE.Mesh(new THREE.CircleGeometry(holeR, 24), MAT.charcoal);
      hole.position.set(0, holeY, frontZ + 0.003);
      guitar.add(hole);

      guitar.add(box(-holeR * 0.88, holeR * 0.88, holeY - 0.012, holeY + 0.012, frontZ + 0.004, frontZ + 0.009, MAT.whiteFrame));

      // Pickguard goutte d'eau noir à droite de la rosace
      const pgShape = new THREE.Shape();
      pgShape.moveTo(holeR * 0.72, holeY + holeR * 0.85);
      pgShape.bezierCurveTo(bodyW * 0.28, holeY + holeR * 0.50, bodyW * 0.34, holeY - holeR * 0.90, bodyW * 0.20, holeY - holeR * 1.55);
      pgShape.bezierCurveTo(bodyW * 0.11, holeY - holeR * 1.85, holeR * 0.25, holeY - holeR * 1.15, holeR * 0.88, holeY - holeR * 0.55);
      pgShape.bezierCurveTo(holeR * 1.08, holeY + holeR * 0.05, holeR * 1.02, holeY + holeR * 0.58, holeR * 0.72, holeY + holeR * 0.85);
      const pgMesh = new THREE.Mesh(new THREE.ShapeGeometry(pgShape, 14), MAT.blackMetal);
      pgMesh.position.set(0, 0, frontZ + 0.004);
      guitar.add(pgMesh);

      // Chevalet bois foncé + sillet blanc + 6 chevilles
      const bridgeY = bodyH * 0.27;
      const bridgeW = bodyW * 0.38;
      guitar.add(box(-bridgeW / 2, bridgeW / 2, bridgeY - 0.016, bridgeY + 0.016, frontZ + 0.001, frontZ + 0.010, MAT.darkWood));
      guitar.add(box(-bridgeW * 0.34, bridgeW * 0.34, bridgeY + 0.004, bridgeY + 0.009, frontZ + 0.010, frontZ + 0.015, MAT.whiteFrame));
      for (let i = 0; i < 6; i++) {
        const px = -bridgeW * 0.28 + (i / 5) * (bridgeW * 0.56);
        const pin = cyl(0.003, 0.003, 0.005, 8, px, bridgeY - 0.005, frontZ + 0.012, MAT.whiteFrame);
        pin.rotation.x = Math.PI / 2;
        guitar.add(pin);
      }

      // Manche + touche + repères de cases + sillet de tête
      const neckBotY = bodyH * 0.96;
      const neckTopY = h * 0.76;
      const neckW = Math.min(0.052, bodyW * 0.14);
      const neckD = Math.min(0.024, bodyD * 0.26);
      guitar.add(box(-neckW / 2, neckW / 2, neckBotY, neckTopY, frontZ - neckD, frontZ, MAT.darkWood));

      const fbBotY = holeY + holeR * 1.15;
      const fbW = neckW * 1.04;
      guitar.add(box(-fbW / 2, fbW / 2, fbBotY, neckTopY, frontZ + 0.001, frontZ + 0.008, MAT.darkWood));
      guitar.add(box(-fbW / 2, fbW / 2, neckTopY - 0.006, neckTopY + 0.002, frontZ + 0.008, frontZ + 0.014, MAT.whiteFrame));

      // Repères nacrés ronds sur la touche
      [0.18, 0.36, 0.52, 0.66, 0.79, 0.91].forEach((t) => {
        const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0035, 10), MAT.whiteFrame);
        dot.position.set(0, fbBotY + (neckTopY - fbBotY) * t, frontZ + 0.009);
        guitar.add(dot);
      });

      // 6 cordes métalliques fines du chevalet au sillet
      for (let i = 0; i < 6; i++) {
        const sBotX = -bridgeW * 0.28 + (i / 5) * (bridgeW * 0.56);
        const sTopX = -fbW * 0.36 + (i / 5) * (fbW * 0.72);
        addStrut(
          guitar,
          new THREE.Vector3(sBotX, bridgeY + 0.007, frontZ + 0.014),
          new THREE.Vector3(sTopX, neckTopY, frontZ + 0.012),
          0.0014,
          MAT.silver,
          6
        );
      }

      // Tête légèrement inclinée vers l'arrière + 6 mécaniques chromées (3+3)
      const head = new THREE.Group();
      head.position.set(0, neckTopY, frontZ - 0.004);
      head.rotation.x = -0.18;
      const headH = Math.max(0.08, h * 0.145);
      const headW = Math.min(0.078, bodyW * 0.22);
      head.add(box(-headW / 2, headW / 2, 0, headH, -0.012, 0.006, MAT.darkWood));

      for (let i = 0; i < 3; i++) {
        const py = headH * (0.24 + i * 0.27);
        [-1, 1].forEach((side) => {
          // Axe mécanique sur la face avant
          const post = cyl(0.0035, 0.0035, 0.014, 8, side * (headW * 0.28), py, 0.011, MAT.chrome);
          post.rotation.x = Math.PI / 2;
          head.add(post);
          // Bouton latéral de mécanique
          const pegStem = cyl(0.0025, 0.0025, 0.018, 8, side * (headW / 2 + 0.008), py, -0.003, MAT.chrome);
          pegStem.rotation.z = Math.PI / 2;
          head.add(pegStem);
          head.add(
            box(
              side > 0 ? headW / 2 + 0.013 : -headW / 2 - 0.021,
              side > 0 ? headW / 2 + 0.021 : -headW / 2 - 0.013,
              py - 0.007,
              py + 0.007,
              -0.010,
              0.004,
              MAT.chrome
            )
          );
        });
      }

      guitar.add(head);
      g.add(guitar);
      return g;
    }
  },

  chat_dormant: {
    type: 'chat_dormant',
    name: 'Chat qui dort',
    category: 'salon',
    layer: 'furniture',
    defaultDims: { w: 0.42, h: 0.18, d: 0.36 },
    defaultColor: 'charcoal',
    desc: 'Chat endormi en boule sans coussin, tête posée sur les pattes avant et queue courbe enroulée.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();

      const addBodyBlob = (
        rx: number,
        ry: number,
        rz: number,
        px: number,
        py: number,
        pz: number,
        mat: THREE.Material
      ): void => {
        const geom = new THREE.SphereGeometry(1, 20, 14);
        geom.scale(rx, ry, rz);
        geom.translate(px, py, pz);
        clampGeomBottomY(geom, 0);
        const mesh = new THREE.Mesh(geom, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        g.add(mesh);
      };

      // Corps pelotonné en boule (croupe arrondie, flanc, épaule) posé à plat (y = 0)
      addBodyBlob(w * 0.29, h * 0.56, d * 0.30, -w * 0.11, h * 0.42, -d * 0.05, primaryMat);
      addBodyBlob(w * 0.24, h * 0.50, d * 0.25, w * 0.05, h * 0.39, -d * 0.10, primaryMat);
      addBodyBlob(w * 0.18, h * 0.42, d * 0.20, w * 0.15, h * 0.32, 0.0, primaryMat);

      // Tête arrondie posée sur les pattes avant
      const headX = w * 0.16;
      const headY = h * 0.36;
      const headZ = d * 0.16;
      const headRx = w * 0.145;
      const headRy = h * 0.31;
      const headRz = d * 0.16;
      addBodyBlob(headRx, headRy, headRz, headX, headY, headZ, primaryMat);

      // Museau discret + truffe minuscule
      const muzzleX = headX + w * 0.075;
      const muzzleY = headY - h * 0.09;
      const muzzleZ = headZ + d * 0.105;
      addBodyBlob(w * 0.068, h * 0.135, d * 0.075, muzzleX, muzzleY, muzzleZ, primaryMat);
      addBodyBlob(w * 0.020, h * 0.042, d * 0.020, muzzleX + w * 0.042, muzzleY + h * 0.02, muzzleZ + d * 0.046, MAT.blackMetal);

      // 2 petites oreilles triangulaires pointues plafonnées à h
      const earBaseY = headY + headRy * 0.72;
      const earH = Math.max(0.015, Math.min(h - earBaseY, h * 0.28));
      const earR = Math.min(w, d) * 0.072;
      [
        [-w * 0.068, d * 0.012, 0.32, 0.16],
        [w * 0.088, -d * 0.022, -0.34, 0.22],
      ].forEach(([ox, oz, rotZ, rotX]) => {
        const earGeom = new THREE.ConeGeometry(earR, earH, 4);
        earGeom.scale(1.0, 1.0, 0.58);
        const ear = new THREE.Mesh(earGeom, primaryMat);
        ear.position.set(headX + ox, earBaseY + earH * 0.35, headZ + oz);
        ear.rotation.set(rotX, 0.28, rotZ);
        ear.castShadow = true;
        g.add(ear);
      });

      // 2 petites pattes avant repliées sous le menton (y = 0)
      addBodyBlob(w * 0.085, h * 0.15, d * 0.065, headX - w * 0.03, h * 0.10, headZ + d * 0.125, primaryMat);
      addBodyBlob(w * 0.085, h * 0.15, d * 0.065, headX + w * 0.08, h * 0.10, headZ + d * 0.115, primaryMat);

      // Queue courbe enroulée autour du corps (posée au sol)
      const tailR = Math.max(0.012, Math.min(h * 0.14, d * 0.082));
      const tailCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-w * 0.30, tailR * 1.15, -d * 0.06),
        new THREE.Vector3(-w * 0.39, tailR * 1.05, d * 0.14),
        new THREE.Vector3(-w * 0.20, tailR * 1.00, d * 0.34),
        new THREE.Vector3(w * 0.03, tailR * 1.00, d * 0.36),
        new THREE.Vector3(w * 0.20, tailR * 1.02, d * 0.31),
      ]);
      const tailGeom = new THREE.TubeGeometry(tailCurve, 26, tailR, 10, false);
      clampGeomBottomY(tailGeom, 0);
      const tailMesh = new THREE.Mesh(tailGeom, primaryMat);
      tailMesh.castShadow = true;
      tailMesh.receiveShadow = true;
      g.add(tailMesh);

      // Bout de queue arrondi
      addBodyBlob(tailR * 1.05, tailR * 1.0, tailR * 1.05, w * 0.20, tailR * 1.02, d * 0.31, primaryMat);

      return g;
    }
  },

  store_banne: {
    type: 'store_banne',
    name: 'Store extérieur',
    category: 'exterieur',
    layer: 'plan',
    defaultY: 2.00,
    defaultDims: { w: 4.00, h: 0.35, d: 2.50 },
    defaultColor: 'awning',
    desc: 'Store banne mural autonome avec coffre alu, toile inclinée, barre de charge, lambrequin et 2 bras articulés.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();

      const capT = Math.min(0.025, w * 0.04);
      const boxD = Math.min(0.16, d * 0.16);
      const boxH = Math.min(0.12, h * 0.36);
      const hoodT = Math.min(0.022, boxH * 0.25);
      const backT = Math.min(0.024, boxD * 0.28);

      const lambH = Math.min(0.11, h * 0.32);
      const frontBarH = Math.min(0.05, h * 0.16);
      const frontBarD = Math.min(0.065, d * 0.08);
      const zFrontBar1 = d / 2 - frontBarD;
      const zFrontBar2 = d / 2;

      // Coffre arrière ouvert en L (plaque supérieure + dos mural) en aluminium blanc
      g.add(box(-w / 2 + capT, w / 2 - capT, h - hoodT, h, -d / 2, -d / 2 + boxD, MAT.whiteFrame));
      g.add(box(-w / 2 + capT, w / 2 - capT, h - boxH, h - hoodT, -d / 2, -d / 2 + backT, MAT.whiteFrame));

      // Joues / embouts latéraux du coffre en alu gris (non coplanaires)
      [-1, 1].forEach((side) => {
        const x1 = side > 0 ? w / 2 - capT : -w / 2;
        const x2 = side > 0 ? w / 2 : -w / 2 + capT;
        g.add(box(x1, x2, h - boxH - 0.002, h, -d / 2, -d / 2 + boxD, MAT.silver));
      });

      // Tube d'enroulement intérieur en aluminium gris
      const rollerR = Math.max(0.014, Math.min(boxH * 0.34, boxD * 0.30));
      const rollerY = h - hoodT - rollerR - 0.006;
      const rollerZ = -d / 2 + backT + rollerR + 0.012;
      const roller = cyl(rollerR, rollerR, Math.max(0.05, w - capT * 2 - 0.01), 16, 0, rollerY, rollerZ, MAT.silver);
      roller.rotation.z = Math.PI / 2;
      g.add(roller);

      // Barre de charge avant en alu blanc + embouts gris
      g.add(box(-w / 2 + capT, w / 2 - capT, lambH, lambH + frontBarH, zFrontBar1, zFrontBar2, MAT.whiteFrame));
      [-1, 1].forEach((side) => {
        const x1 = side > 0 ? w / 2 - capT : -w / 2;
        const x2 = side > 0 ? w / 2 : -w / 2 + capT;
        g.add(box(x1, x2, lambH - 0.002, lambH + frontBarH + 0.002, zFrontBar1, zFrontBar2, MAT.silver));
      });

      // Toile tendue inclinée vers l'avant (+Z), pilotée par primaryMat
      const sideInset = Math.min(0.032, w * 0.03);
      const fabricW = Math.max(0.05, w - sideInset * 2);
      const fabricT = Math.min(0.014, h * 0.05);
      const yRear = Math.min(h - hoodT - 0.008, rollerY + rollerR * 0.72);
      const zRear = rollerZ;
      const yFront = lambH + frontBarH * 0.65;
      const zFront = zFrontBar1 + frontBarD * 0.30;
      const dz = Math.max(0.05, zFront - zRear);
      const dy = yRear - yFront;
      const fabricLen = Math.hypot(dz, dy);
      const slopeAngle = Math.atan2(dy, dz);

      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(fabricW, fabricT, fabricLen),
        primaryMat
      );
      canopy.position.set(0, (yRear + yFront) / 2, (zRear + zFront) / 2);
      canopy.rotation.x = slopeAngle;
      canopy.castShadow = true;
      canopy.receiveShadow = true;
      g.add(canopy);

      // Lambrequin avant discret suspendu sous la barre de charge (légèrement en retrait de la face avant)
      const lambCenterZ = zFrontBar1 + frontBarD * 0.50;
      const lambT = Math.min(0.012, frontBarD * 0.28);
      if (lambH > 0.012) {
        g.add(
          box(
            -fabricW / 2,
            fabricW / 2,
            0,
            Math.max(0.01, lambH - 0.002),
            lambCenterZ - lambT / 2,
            lambCenterZ + lambT / 2,
            primaryMat
          )
        );
      }

      // 2 bras articulés sous la toile (gauche & droit) avec supports et coudes alu gris
      const armR = Math.max(0.009, Math.min(0.018, h * 0.048, w * 0.012));
      const armMountX = Math.max(w * 0.18, w / 2 - Math.min(0.45, w * 0.16));
      const rearPivotY = Math.max(armR + 0.01, h - boxH - Math.min(0.025, h * 0.07));
      const rearPivotZ = -d / 2 + boxD * 0.65;
      const frontPivotY = Math.max(armR + 0.01, lambH + frontBarH * 0.35);
      const frontPivotZ = zFrontBar1 - armR * 0.45;
      const elbowY = Math.max(
        armR + 0.01,
        (rearPivotY + frontPivotY) / 2 - Math.min(0.028, h * 0.075)
      );
      const elbowZ = (rearPivotZ + frontPivotZ) / 2;

      [-1, 1].forEach((side) => {
        const sx = side * armMountX;
        const rearPivot = new THREE.Vector3(sx, rearPivotY, rearPivotZ);
        const elbow = new THREE.Vector3(sx * 0.66, elbowY, elbowZ);
        const frontPivot = new THREE.Vector3(sx * 0.90, frontPivotY, frontPivotZ);

        // Étrier de fixation arrière sous le coffre
        g.add(
          box(
            sx - armR * 1.4,
            sx + armR * 1.4,
            Math.max(0.005, rearPivotY - armR * 1.1),
            h - boxH,
            -d / 2 + backT,
            rearPivotZ + armR * 1.1,
            MAT.silver
          )
        );

        // Segment arrière et segment avant du bras articulé
        addStrut(g, rearPivot, elbow, armR, MAT.whiteFrame, 10);
        addStrut(g, elbow, frontPivot, armR * 0.92, MAT.whiteFrame, 10);

        // Articulation du coude
        g.add(cyl(armR * 1.35, armR * 1.35, armR * 2.4, 12, elbow.x, elbow.y, elbow.z, MAT.silver));

        // Attache avant sur la barre de charge
        g.add(
          box(
            frontPivot.x - armR * 1.3,
            frontPivot.x + armR * 1.3,
            Math.max(lambH, frontPivotY - armR),
            lambH + frontBarH - 0.004,
            frontPivotZ - armR * 0.8,
            zFrontBar1,
            MAT.silver
          )
        );
      });

      return g;
    }
  },

  panier_chat: {
    type: 'panier_chat',
    name: 'Panier du chat',
    category: 'salon',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 0.56, h: 0.19, d: 0.44 },
    defaultColor: 'wicker',
    desc: 'Panier ovale en osier tressé à rebord épais avec coussin intérieur crème moelleux.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const rx = w / 2;
      const rz = d / 2;
      const wallH = Math.max(0.05, h);
      const rimThickness = Math.min(0.032, Math.min(rx, rz) * 0.16, wallH * 0.24);
      const baseFloorY = Math.max(0.018, wallH * 0.14);

      // Profil Lathe normalisé (rayon max = 1.0) pour le panier ovale évasé à rebord roulé
      const braidT = Math.max(0.004, Math.min(0.008, wallH * 0.045));
      const pts: THREE.Vector2[] = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(0.76, 0),
        new THREE.Vector2(0.84, wallH * 0.18),
        new THREE.Vector2(0.92, wallH * 0.52),
        new THREE.Vector2(0.97, wallH * 0.80),
        new THREE.Vector2(0.985, Math.max(wallH * 0.82, wallH - rimThickness * 0.55)),
        new THREE.Vector2(0.95, wallH),
        new THREE.Vector2(0.87, wallH),
        new THREE.Vector2(0.82, Math.max(baseFloorY + 0.01, wallH - rimThickness * 0.65)),
        new THREE.Vector2(0.79, wallH * 0.55),
        new THREE.Vector2(0.72, baseFloorY + 0.008),
        new THREE.Vector2(0, baseFloorY),
      ];
      const basketGeom = new THREE.LatheGeometry(pts, 32);
      basketGeom.scale(rx, 1, rz);
      clampGeomBottomY(basketGeom, 0);
      const basketMesh = new THREE.Mesh(basketGeom, primaryMat);
      basketMesh.castShadow = true;
      basketMesh.receiveShadow = true;
      g.add(basketMesh);

      // Cordons tressés discrets sur la paroi extérieure (relief anti-Z-fighting, Y exact)
      const localTubeR = braidT / Math.max(0.08, Math.min(rx, rz));
      [0.34, 0.58, 0.82].forEach((f) => {
        const yRing = wallH * f;
        const scaleR = f < 0.45 ? 0.885 : f < 0.70 ? 0.945 : 0.978;
        const ringGeom = new THREE.TorusGeometry(1.0, localTubeR, 8, 32);
        ringGeom.rotateX(Math.PI / 2);
        ringGeom.scale(
          (rx * scaleR) / (1 + localTubeR * 0.35),
          braidT / localTubeR,
          (rz * scaleR) / (1 + localTubeR * 0.35)
        );
        const ring = new THREE.Mesh(ringGeom, primaryMat);
        ring.position.y = Math.min(wallH - braidT, Math.max(braidT, yRing));
        ring.castShadow = true;
        ring.receiveShadow = true;
        g.add(ring);
      });

      // Coussin ovale crème bien rebondi niché à l'intérieur du panier
      const cushRx = rx * 0.72;
      const cushRz = rz * 0.70;
      const cushTopY = Math.min(wallH * 0.78, Math.max(baseFloorY + 0.03, wallH * 0.72));
      const cushRy = Math.max(0.018, (cushTopY - baseFloorY) * 0.56);
      const cushCenterY = baseFloorY + cushRy * 0.76;
      const cushGeom = new THREE.SphereGeometry(1, 24, 14);
      cushGeom.scale(cushRx, cushRy, cushRz);
      cushGeom.translate(0, cushCenterY, 0);
      clampGeomBottomY(cushGeom, baseFloorY + 0.002);
      const cushMesh = new THREE.Mesh(cushGeom, MAT.clayNeutral);
      cushMesh.castShadow = true;
      cushMesh.receiveShadow = true;
      g.add(cushMesh);

      return g;
    }
  },

  guitare_electrique: {
    type: 'guitare_electrique',
    name: 'Guitare électrique',
    category: 'salon',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 0.38, h: 1.04, d: 0.34 },
    defaultColor: 'guitarDarkGreen',
    desc: 'Guitare électrique type S double pan coupé (configuration HSS, pickguard clair, manche érable torréfié) sur trépied en A noir.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const tubeR = Math.max(0.007, Math.min(0.012, w * 0.032, d * 0.036));
      const rearFootZ = -d * 0.43;
      const frontFootZ = d * 0.34;
      const legSpreadX = Math.min(w * 0.40, 0.16);
      const pivotY = h * 0.31;
      const pivotZ = -d * 0.08;
      const cradleY = h * 0.075;
      const cradleFrontZ = d * 0.24;

      // Support en A noir posé au sol (y = 0)
      [-1, 1].forEach((side) => {
        const sx = side * legSpreadX;
        const innerX = side * (legSpreadX * 0.56);
        // Pied avant incliné
        addStrut(g, new THREE.Vector3(innerX, pivotY, pivotZ), new THREE.Vector3(sx, tubeR, frontFootZ), tubeR, MAT.blackMetal);
        // Pied arrière incliné
        addStrut(g, new THREE.Vector3(innerX, pivotY, pivotZ), new THREE.Vector3(sx, tubeR, rearFootZ), tubeR, MAT.blackMetal);
        // Bras berceau avant pour la base de la guitare
        addStrut(g, new THREE.Vector3(sx * 0.90, cradleY + tubeR, -d * 0.06), new THREE.Vector3(sx * 0.90, cradleY + tubeR * 1.4, cradleFrontZ), tubeR * 0.88, MAT.charcoal);
        // Embouts caoutchouc
        g.add(cyl(tubeR * 1.3, tubeR * 1.3, tubeR * 2, 10, sx, tubeR, frontFootZ, MAT.charcoal));
        g.add(cyl(tubeR * 1.3, tubeR * 1.3, tubeR * 2, 10, sx, tubeR, rearFootZ, MAT.charcoal));
        g.add(cyl(tubeR * 1.05, tubeR * 1.05, 0.022, 10, sx * 0.90, cradleY + tubeR * 2.2, cradleFrontZ, MAT.charcoal));
      });
      // Traverses horizontales du trépied en A
      addStrut(g, new THREE.Vector3(-legSpreadX * 0.56, pivotY, pivotZ), new THREE.Vector3(legSpreadX * 0.56, pivotY, pivotZ), tubeR * 0.95, MAT.blackMetal);
      addStrut(g, new THREE.Vector3(-legSpreadX * 0.9, cradleY + tubeR, -d * 0.04), new THREE.Vector3(legSpreadX * 0.9, cradleY + tubeR, -d * 0.04), tubeR * 0.90, MAT.blackMetal);

      // Sous-groupe guitare électrique incliné légèrement vers l'arrière sur le stand
      const guitar = new THREE.Group();
      guitar.position.set(0, h * 0.088, 0.025);
      guitar.rotation.x = -0.13;

      const bodyH = h * 0.43;
      const bodyW = Math.min(w * 0.92, bodyH * 0.75);
      const bodyD = Math.min(d * 0.16, 0.048);

      // Silhouette double pan coupé type Stratocaster / S-style (corne gauche plus haute)
      const bodyShape = new THREE.Shape();
      bodyShape.moveTo(0, 0);
      bodyShape.bezierCurveTo(bodyW * 0.34, 0, bodyW * 0.50, bodyH * 0.12, bodyW * 0.48, bodyH * 0.31);
      bodyShape.bezierCurveTo(bodyW * 0.46, bodyH * 0.46, bodyW * 0.30, bodyH * 0.53, bodyW * 0.28, bodyH * 0.62);
      bodyShape.bezierCurveTo(bodyW * 0.26, bodyH * 0.70, bodyW * 0.39, bodyH * 0.78, bodyW * 0.37, bodyH * 0.87);
      bodyShape.bezierCurveTo(bodyW * 0.34, bodyH * 0.93, bodyW * 0.24, bodyH * 0.90, bodyW * 0.20, bodyH * 0.80);
      bodyShape.bezierCurveTo(bodyW * 0.16, bodyH * 0.72, bodyW * 0.11, bodyH * 0.76, bodyW * 0.09, bodyH * 0.85);
      bodyShape.lineTo(-bodyW * 0.09, bodyH * 0.85);
      bodyShape.bezierCurveTo(-bodyW * 0.11, bodyH * 0.77, -bodyW * 0.18, bodyH * 0.76, -bodyW * 0.21, bodyH * 0.85);
      bodyShape.bezierCurveTo(-bodyW * 0.25, bodyH * 0.99, -bodyW * 0.35, bodyH * 1.02, -bodyW * 0.39, bodyH * 0.92);
      bodyShape.bezierCurveTo(-bodyW * 0.43, bodyH * 0.80, -bodyW * 0.31, bodyH * 0.70, -bodyW * 0.30, bodyH * 0.61);
      bodyShape.bezierCurveTo(-bodyW * 0.29, bodyH * 0.51, -bodyW * 0.49, bodyH * 0.45, -bodyW * 0.50, bodyH * 0.28);
      bodyShape.bezierCurveTo(-bodyW * 0.50, bodyH * 0.10, -bodyW * 0.34, 0, 0, 0);

      // Filet bois naturel périphérique légèrement en retrait derrière la table avant
      const edgeGeom = new THREE.ExtrudeGeometry(bodyShape, {
        depth: bodyD * 0.92,
        bevelEnabled: false,
        curveSegments: 16,
      });
      edgeGeom.translate(0, 0, -bodyD / 2 + 0.001);
      edgeGeom.scale(1.018, 1.010, 1);
      guitar.add(new THREE.Mesh(edgeGeom, MAT.mediumOak));

      // Corps principal piloté par primaryMat (bois flammé vert sombre par défaut)
      const bodyGeom = new THREE.ExtrudeGeometry(bodyShape, {
        depth: bodyD,
        bevelEnabled: false,
        curveSegments: 18,
      });
      bodyGeom.translate(0, 0, -bodyD / 2);
      const posAttr = bodyGeom.attributes.position;
      const uvAttr = bodyGeom.attributes.uv;
      for (let i = 0; i < posAttr.count; i++) {
        uvAttr.setXY(i, (posAttr.getX(i) + bodyW / 2) / bodyW, posAttr.getY(i) / bodyH);
      }
      uvAttr.needsUpdate = true;
      const bodyMesh = new THREE.Mesh(bodyGeom, primaryMat);
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      guitar.add(bodyMesh);

      const frontZ = bodyD / 2;

      // Pickguard nacré crème type Stratocaster
      const pgShape = new THREE.Shape();
      pgShape.moveTo(-bodyW * 0.13, bodyH * 0.78);
      pgShape.lineTo(bodyW * 0.14, bodyH * 0.78);
      pgShape.bezierCurveTo(bodyW * 0.25, bodyH * 0.74, bodyW * 0.26, bodyH * 0.56, bodyW * 0.29, bodyH * 0.43);
      pgShape.bezierCurveTo(bodyW * 0.34, bodyH * 0.25, bodyW * 0.26, bodyH * 0.16, bodyW * 0.14, bodyH * 0.17);
      pgShape.bezierCurveTo(bodyW * 0.06, bodyH * 0.18, bodyW * 0.05, bodyH * 0.30, 0, bodyH * 0.30);
      pgShape.bezierCurveTo(-bodyW * 0.14, bodyH * 0.30, -bodyW * 0.24, bodyH * 0.42, -bodyW * 0.22, bodyH * 0.62);
      pgShape.bezierCurveTo(-bodyW * 0.21, bodyH * 0.74, -bodyW * 0.17, bodyH * 0.78, -bodyW * 0.13, bodyH * 0.78);
      const pgMesh = new THREE.Mesh(new THREE.ShapeGeometry(pgShape, 14), MAT.clayNeutral);
      pgMesh.position.set(0, 0, frontZ + 0.003);
      guitar.add(pgMesh);

      // Chevalet vibrato chromé + tige vibrato
      const bridgeY = bodyH * 0.24;
      const bridgeW = bodyW * 0.24;
      guitar.add(box(-bridgeW / 2, bridgeW / 2, bridgeY - 0.022, bridgeY + 0.018, frontZ + 0.002, frontZ + 0.012, MAT.chrome));
      addStrut(
        guitar,
        new THREE.Vector3(bridgeW * 0.42, bridgeY, frontZ + 0.014),
        new THREE.Vector3(bridgeW * 0.56, bridgeY + bodyH * 0.24, frontZ + 0.032),
        0.0022,
        MAT.chrome,
        6
      );

      // Configuration micros HSS (2 simples bobinages crème + 1 humbucker double zébré)
      const scW = bodyW * 0.22;
      const scH = bodyH * 0.042;
      guitar.add(box(-scW / 2, scW / 2, bodyH * 0.62, bodyH * 0.62 + scH, frontZ + 0.004, frontZ + 0.010, MAT.wallInt));
      guitar.add(box(-scW / 2, scW / 2, bodyH * 0.48, bodyH * 0.48 + scH, frontZ + 0.004, frontZ + 0.010, MAT.wallInt));
      // Humbucker chevalet (bobine crème + bobine noire)
      const hbY = bodyH * 0.35;
      guitar.add(box(-scW / 2, scW / 2, hbY + scH * 0.85, hbY + scH * 1.65, frontZ + 0.004, frontZ + 0.011, MAT.wallInt));
      guitar.add(box(-scW / 2, scW / 2, hbY, hbY + scH * 0.80, frontZ + 0.004, frontZ + 0.011, MAT.blackMetal));

      // 3 potentiomètres crème + sélecteur 5 positions
      [
        [bodyW * 0.14, bodyH * 0.29],
        [bodyW * 0.19, bodyH * 0.23],
        [bodyW * 0.23, bodyH * 0.17],
      ].forEach(([kx, ky]) => {
        const knob = cyl(0.009, 0.010, 0.010, 12, kx, ky, frontZ + 0.008, MAT.wallInt);
        knob.rotation.x = Math.PI / 2;
        guitar.add(knob);
      });
      guitar.add(box(bodyW * 0.13, bodyW * 0.16, bodyH * 0.36, bodyH * 0.41, frontZ + 0.004, frontZ + 0.014, MAT.wallInt));

      // Manche et touche érable torréfié + repères ronds + sillet
      const neckBotY = bodyH * 0.78;
      const neckTopY = h * 0.73;
      const neckW = Math.min(0.044, bodyW * 0.135);
      const neckD = Math.min(0.022, bodyD * 0.48);
      guitar.add(box(-neckW / 2, neckW / 2, neckBotY, neckTopY, frontZ - neckD, frontZ + 0.002, MAT.mediumOak));
      guitar.add(box(-neckW / 2, neckW / 2, neckBotY, neckTopY, frontZ + 0.002, frontZ + 0.008, MAT.mediumOak));
      guitar.add(box(-neckW / 2, neckW / 2, neckTopY - 0.005, neckTopY + 0.002, frontZ + 0.008, frontZ + 0.013, MAT.wallInt));

      // Repères clairs sur la touche
      [0.14, 0.28, 0.42, 0.56, 0.70, 0.84].forEach((t) => {
        const dot = new THREE.Mesh(new THREE.CircleGeometry(0.003, 10), MAT.wallInt);
        dot.position.set(0, neckBotY + (neckTopY - neckBotY) * t, frontZ + 0.009);
        guitar.add(dot);
      });

      // 6 cordes métalliques fines du chevalet au sillet
      for (let i = 0; i < 6; i++) {
        const sBotX = -bridgeW * 0.38 + (i / 5) * (bridgeW * 0.76);
        const sTopX = -neckW * 0.38 + (i / 5) * (neckW * 0.76);
        addStrut(
          guitar,
          new THREE.Vector3(sBotX, bridgeY + 0.008, frontZ + 0.013),
          new THREE.Vector3(sTopX, neckTopY, frontZ + 0.012),
          0.0012,
          MAT.silver,
          6
        );
      }

      // Tête érable torréfié 6 mécaniques en ligne chromées
      const head = new THREE.Group();
      head.position.set(0, neckTopY, frontZ - 0.002);
      const headH = Math.max(0.08, h * 0.14);
      const headW = Math.min(0.068, bodyW * 0.20);
      const headShape = new THREE.Shape();
      headShape.moveTo(-neckW / 2, 0);
      headShape.lineTo(neckW / 2, 0);
      headShape.bezierCurveTo(headW * 0.55, headH * 0.25, headW * 0.48, headH * 0.82, headW * 0.22, headH);
      headShape.bezierCurveTo(0, headH * 1.05, -headW * 0.42, headH * 0.96, -headW * 0.46, headH * 0.78);
      headShape.lineTo(-neckW / 2, 0);
      const headGeom = new THREE.ExtrudeGeometry(headShape, { depth: 0.014, bevelEnabled: false, curveSegments: 10 });
      headGeom.translate(0, 0, -0.009);
      const headMesh = new THREE.Mesh(headGeom, MAT.mediumOak);
      headMesh.castShadow = true;
      head.add(headMesh);

      for (let i = 0; i < 6; i++) {
        const py = headH * (0.16 + i * 0.135);
        const postX = -neckW * 0.26 - (i / 5) * (headW * 0.12);
        const post = cyl(0.0032, 0.0032, 0.014, 8, postX, py, 0.009, MAT.chrome);
        post.rotation.x = Math.PI / 2;
        head.add(post);
        const pegStem = cyl(0.0022, 0.0022, 0.016, 8, postX - 0.018, py, -0.002, MAT.chrome);
        pegStem.rotation.z = Math.PI / 2;
        head.add(pegStem);
        head.add(box(postX - 0.032, postX - 0.023, py - 0.006, py + 0.006, -0.008, 0.004, MAT.chrome));
      }

      guitar.add(head);
      g.add(guitar);
      return g;
    }
  },

  miroir_wc: {
    type: 'miroir_wc',
    name: 'Miroir des toilettes',
    category: 'wc',
    layer: 'furniture',
    defaultY: 1.15,
    defaultDims: { w: 0.48, h: 0.68, d: 0.04 },
    defaultColor: 'blackMetal',
    desc: 'Miroir rond cerclé de noir mat suspendu par une sangle en V à un patère mural rond.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const mirDiam = Math.min(w, h * 0.72);
      const mirR = Math.max(0.04, mirDiam / 2);
      const frameT = Math.max(0.008, Math.min(0.018, mirR * 0.08));
      const frameD = Math.max(0.014, Math.min(d * 0.72, 0.026));
      const backZ = -d / 2;
      const centerY = mirR;

      // Cadre rond extérieur creux piloté par primaryMat
      const frameShape = new THREE.Shape();
      frameShape.absarc(0, 0, mirR, 0, Math.PI * 2, false);
      const innerHole = new THREE.Path();
      innerHole.absarc(0, 0, Math.max(0.02, mirR - frameT), 0, Math.PI * 2, true);
      frameShape.holes.push(innerHole);
      const frameGeom = new THREE.ExtrudeGeometry(frameShape, {
        depth: frameD,
        bevelEnabled: false,
        curveSegments: 36,
      });
      frameGeom.translate(0, centerY, backZ);
      const frameMesh = new THREE.Mesh(frameGeom, primaryMat);
      frameMesh.castShadow = true;
      frameMesh.receiveShadow = true;
      g.add(frameMesh);

      // Fond plein sombre derrière le miroir
      const innerR = Math.max(0.02, mirR - frameT - 0.001);
      const backing = cyl(innerR, innerR, 0.006, 36, 0, centerY, backZ + 0.005, MAT.charcoal);
      backing.rotation.x = Math.PI / 2;
      g.add(backing);

      // Surface miroir décalée vers +Z de quelques millimètres (anti Z-fighting)
      const mirrorDisc = cyl(innerR, innerR, 0.004, 36, 0, centerY, backZ + Math.max(0.014, frameD - 0.005), MAT.mirror);
      mirrorDisc.rotation.x = Math.PI / 2;
      g.add(mirrorDisc);

      // Bouton mural rond en haut
      const pegR = Math.max(0.012, Math.min(0.026, mirR * 0.12, (h - mirDiam) * 0.25));
      const pegY = h - pegR;
      const pegD = Math.max(0.018, Math.min(d, 0.036));
      const peg = cyl(pegR, pegR, pegD, 20, 0, pegY, backZ + pegD / 2, primaryMat);
      peg.rotation.x = Math.PI / 2;
      g.add(peg);

      // Sangle noire en V inversé reliant les 2 côtés du miroir au bouton mural
      const strapR = Math.max(0.004, Math.min(0.008, frameT * 0.45));
      const strapZ = backZ + frameD * 0.50;
      const pegAnchorZ = backZ + Math.min(pegD * 0.65, frameD * 0.65);
      [-1, 1].forEach((side) => {
        const lugX = side * (mirR + strapR * 0.4);
        const lugY = centerY + mirR * 0.26;
        // Patte latérale de maintien de la sangle sur le cadre
        g.add(box(
          side > 0 ? mirR - frameT * 0.4 : -mirR - strapR * 1.4,
          side > 0 ? mirR + strapR * 1.4 : -mirR + frameT * 0.4,
          lugY - 0.012,
          lugY + 0.012,
          strapZ - strapR * 1.1,
          strapZ + strapR * 1.1,
          primaryMat
        ));
        addStrut(
          g,
          new THREE.Vector3(lugX, lugY, strapZ),
          new THREE.Vector3(side * pegR * 0.35, pegY, pegAnchorZ),
          strapR,
          primaryMat,
          8
        );
      });

      return g;
    }
  },

  table_repasser: {
    type: 'table_repasser',
    name: 'Table à repasser',
    category: 'chambres',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 1.48, h: 0.88, d: 0.40 },
    defaultColor: 'wallInt',
    desc: 'Table à repasser ouverte à plateau fuselé avec housse claire, repose-fer métallique et piètement croisé en X blanc.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const restLen = Math.min(0.28, w * 0.21);
      const boardLeft = -w / 2 + restLen;
      const boardRight = w / 2;
      const boardLen = Math.max(0.25, boardRight - boardLeft);
      const coverH = Math.max(0.022, Math.min(0.036, h * 0.055));
      const meshT = Math.max(0.008, Math.min(0.014, h * 0.02));
      const boardBotY = h - coverH;
      const hw = d / 2;

      // Plateau fuselé (arrondi large côté repose-fer -X, pointe arrondie côté +X)
      const deckShape = new THREE.Shape();
      const heelR = Math.min(hw * 0.45, boardLen * 0.14);
      const noseX = boardRight - Math.min(hw * 0.85, boardLen * 0.28);
      deckShape.moveTo(boardLeft + heelR, -hw);
      deckShape.lineTo(noseX, -hw * 0.94);
      deckShape.bezierCurveTo(
        boardRight - boardLen * 0.06, -hw * 0.82,
        boardRight, -hw * 0.36,
        boardRight, 0
      );
      deckShape.bezierCurveTo(
        boardRight, hw * 0.36,
        boardRight - boardLen * 0.06, hw * 0.82,
        noseX, hw * 0.94
      );
      deckShape.lineTo(boardLeft + heelR, hw);
      deckShape.quadraticCurveTo(boardLeft, hw, boardLeft, hw - heelR);
      deckShape.lineTo(boardLeft, -hw + heelR);
      deckShape.quadraticCurveTo(boardLeft, -hw, boardLeft + heelR, -hw);

      // Housse rembourrée pilotée par primaryMat
      const coverGeom = new THREE.ExtrudeGeometry(deckShape, {
        depth: coverH - 0.004,
        bevelEnabled: true,
        bevelThickness: 0.002,
        bevelSize: 0.002,
        bevelSegments: 2,
        curveSegments: 14,
      });
      coverGeom.rotateX(Math.PI / 2);
      coverGeom.translate(0, h - 0.002, 0);
      const coverMesh = new THREE.Mesh(coverGeom, primaryMat);
      coverMesh.castShadow = true;
      coverMesh.receiveShadow = true;
      g.add(coverMesh);

      // Grille métallique sous le plateau (décalée de 2 mm sous la housse)
      const meshGeom = new THREE.ExtrudeGeometry(deckShape, {
        depth: meshT,
        bevelEnabled: false,
        curveSegments: 12,
      });
      meshGeom.rotateX(Math.PI / 2);
      meshGeom.scale(0.97, 1, 0.92);
      meshGeom.translate(0, boardBotY - 0.002, 0);
      const meshPlate = new THREE.Mesh(meshGeom, MAT.rearFurniture);
      meshPlate.castShadow = true;
      meshPlate.receiveShadow = true;
      g.add(meshPlate);

      // Repose-fer métallique ovale côté -X
      const restCenterX = -w / 2 + restLen * 0.50;
      const restRx = Math.max(0.04, restLen * 0.46);
      const restRz = Math.max(0.06, d * 0.42);
      const restY = boardBotY - meshT * 0.5;
      const railR = Math.max(0.005, Math.min(0.008, d * 0.024));
      const loopLocalR = railR / Math.max(0.04, Math.min(restRx, restRz));
      const loopGeom = new THREE.TorusGeometry(1.0, loopLocalR, 8, 24);
      loopGeom.rotateX(Math.PI / 2);
      loopGeom.scale(
        restRx / (1 + loopLocalR),
        railR / loopLocalR,
        restRz / (1 + loopLocalR)
      );
      const loopMesh = new THREE.Mesh(loopGeom, MAT.whiteFrame);
      loopMesh.position.set(restCenterX, restY, 0);
      loopMesh.castShadow = true;
      g.add(loopMesh);
      // 2 patins repose-fer blancs intérieurs + barres de liaison au plateau
      [-restRz * 0.42, restRz * 0.42].forEach((pz) => {
        const pad = cyl(restRx * 0.42, restRx * 0.42, 0.006, 14, restCenterX, restY - 0.002, pz, MAT.whiteFrame);
        pad.scale.set(1.1, 1, 0.72);
        g.add(pad);
        addStrut(g, new THREE.Vector3(restCenterX, restY - 0.004, pz), new THREE.Vector3(boardLeft + 0.04, restY - 0.004, pz), railR * 0.85, MAT.whiteFrame, 8);
      });

      // Piètement tubulaire croisé en X blanc
      const legR = Math.max(0.009, Math.min(0.015, d * 0.04, h * 0.02));
      const underY = boardBotY - meshT - 0.004;
      const leftTopX = boardLeft + boardLen * 0.14;
      const rightTopX = boardLeft + boardLen * 0.78;
      const leftFootX = boardLeft + boardLen * 0.10;
      const rightFootX = boardLeft + boardLen * 0.84;
      const footY = legR;
      const footHalfZ = Math.max(0.08, hw * 0.88);

      // Rails longitudinaux sous le plateau
      [-hw * 0.24, hw * 0.24].forEach((rz) => {
        addStrut(g, new THREE.Vector3(leftTopX - 0.04, underY - legR, rz), new THREE.Vector3(rightTopX + 0.04, underY - legR, rz), legR * 0.72, MAT.rearFurniture, 8);
      });

      // Paire de jambes croisées (légèrement décalées en Z pour zéro Z-fighting au croisement)
      addStrut(g, new THREE.Vector3(leftTopX, underY - legR, -hw * 0.22), new THREE.Vector3(rightFootX, footY, -hw * 0.22), legR, MAT.whiteFrame);
      addStrut(g, new THREE.Vector3(leftTopX, underY - legR, hw * 0.22), new THREE.Vector3(rightFootX, footY, hw * 0.22), legR, MAT.whiteFrame);

      addStrut(g, new THREE.Vector3(rightTopX, underY - legR, -hw * 0.10), new THREE.Vector3(leftFootX, footY, -hw * 0.10), legR, MAT.whiteFrame);
      addStrut(g, new THREE.Vector3(rightTopX, underY - legR, hw * 0.10), new THREE.Vector3(leftFootX, footY, hw * 0.10), legR, MAT.whiteFrame);

      // Axe pivot central au croisement du X
      const pivotX = (leftTopX + rightTopX) * 0.5;
      const pivotY = (underY + footY) * 0.5 - legR * 0.5;
      const axle = cyl(legR * 0.55, legR * 0.55, hw * 0.62, 10, pivotX, pivotY, 0, MAT.silver);
      axle.rotation.x = Math.PI / 2;
      g.add(axle);

      // Barres stabilisatrices en T au sol avec embouts gris antidérapants
      [leftFootX, rightFootX].forEach((fx) => {
        const footBar = cyl(legR * 1.05, legR * 1.05, footHalfZ * 2, 10, fx, footY, 0, MAT.whiteFrame);
        footBar.rotation.x = Math.PI / 2;
        g.add(footBar);
        [-footHalfZ, footHalfZ].forEach((fz) => {
          const cap = cyl(legR * 1.25, legR * 1.25, 0.026, 10, fx, footY, fz - Math.sign(fz) * 0.012, MAT.sofaGray);
          cap.rotation.x = Math.PI / 2;
          g.add(cap);
        });
      });

      return g;
    }
  },

  derouleur_pq: {
    type: 'derouleur_pq',
    name: 'Dérouleur papier toilette',
    category: 'wc',
    layer: 'furniture',
    defaultY: 0.70,
    defaultDims: { w: 0.17, h: 0.11, d: 0.12 },
    defaultColor: 'blackMetal',
    desc: 'Support mural en L noir mat minimaliste avec rouleau de papier toilette blanc.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const plateT = Math.max(0.005, Math.min(0.010, d * 0.10));
      const plateW = Math.max(0.016, Math.min(0.028, w * 0.18));
      const armT = Math.max(0.008, Math.min(0.014, h * 0.16));
      const barY = h * 0.50;
      const barZ = Math.max(-d / 2 + plateT + armT, d * 0.08);
      const leftX = -w / 2;

      // Platine murale verticale fixée à z = -d/2
      g.add(box(leftX, leftX + plateW, barY - h * 0.24, barY + h * 0.24, -d / 2, -d / 2 + plateT, primaryMat));

      // Bras horizontal d'écartement vers +Z
      g.add(box(leftX, leftX + armT, barY - armT * 0.65, barY + armT * 0.65, -d / 2 + plateT, barZ + armT * 0.5, primaryMat));

      // Tige horizontale porte-rouleau vers +X + petit arrêt vertical au bout
      const barEndX = w / 2;
      const stopT = Math.max(0.005, Math.min(0.010, w * 0.06));
      g.add(box(leftX + armT, barEndX - stopT, barY - armT * 0.55, barY + armT * 0.55, barZ - armT * 0.5, barZ + armT * 0.5, primaryMat));
      g.add(box(barEndX - stopT, barEndX, barY - armT * 0.55, barY + armT * 1.9, barZ - armT * 0.5, barZ + armT * 0.5, primaryMat));

      // Rouleau de papier toilette blanc creux enfilé sur la barre
      const rollW = Math.max(0.04, Math.min(0.11, w - armT - stopT - 0.024));
      const rollX1 = leftX + armT + (w - armT - stopT - rollW) * 0.5;
      const rollR = Math.max(0.018, Math.min(h * 0.48, d / 2 - Math.abs(barZ)));
      const coreOuterR = Math.max(0.010, rollR * 0.38);
      const coreInnerR = Math.max(0.006, coreOuterR * 0.84);

      const paperShape = new THREE.Shape();
      paperShape.absarc(0, 0, rollR, 0, Math.PI * 2, false);
      const paperHole = new THREE.Path();
      paperHole.absarc(0, 0, coreOuterR, 0, Math.PI * 2, true);
      paperShape.holes.push(paperHole);
      const paperGeom = new THREE.ExtrudeGeometry(paperShape, {
        depth: rollW,
        bevelEnabled: false,
        curveSegments: 24,
      });
      paperGeom.rotateY(Math.PI / 2);
      paperGeom.translate(rollX1, barY, barZ);
      const paperMesh = new THREE.Mesh(paperGeom, MAT.ceramicWhite);
      paperMesh.castShadow = true;
      paperMesh.receiveShadow = true;
      g.add(paperMesh);

      // Tube intérieur cartonné légèrement en retrait (anti Z-fighting)
      const coreShape = new THREE.Shape();
      coreShape.absarc(0, 0, coreOuterR - 0.0005, 0, Math.PI * 2, false);
      const coreHole = new THREE.Path();
      coreHole.absarc(0, 0, coreInnerR, 0, Math.PI * 2, true);
      coreShape.holes.push(coreHole);
      const coreGeom = new THREE.ExtrudeGeometry(coreShape, {
        depth: rollW + 0.002,
        bevelEnabled: false,
        curveSegments: 20,
      });
      coreGeom.rotateY(Math.PI / 2);
      coreGeom.translate(rollX1 - 0.001, barY, barZ);
      g.add(new THREE.Mesh(coreGeom, MAT.mediumOak));

      return g;
    }
  },

  brosse_wc: {
    type: 'brosse_wc',
    name: 'Balai de toilette',
    category: 'wc',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 0.11, h: 0.40, d: 0.11 },
    defaultColor: 'lightOak',
    desc: 'Pot cylindrique creux en bois naturel avec balai et manche noir mat.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const outerR = Math.min(w, d) / 2;
      const cupH = Math.max(0.06, Math.min(h * 0.42, 0.18));
      const wallT = Math.max(0.008, outerR * 0.18);
      const innerR = Math.max(0.014, outerR - wallT);
      const innerFloorY = Math.max(0.012, cupH * 0.12);

      // Pot cylindrique creux en bois piloté par primaryMat
      const cupPts: THREE.Vector2[] = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(outerR * 0.94, 0),
        new THREE.Vector2(outerR, 0.006),
        new THREE.Vector2(outerR, cupH - 0.005),
        new THREE.Vector2(outerR - wallT * 0.25, cupH),
        new THREE.Vector2(innerR + wallT * 0.2, cupH),
        new THREE.Vector2(innerR, cupH - 0.006),
        new THREE.Vector2(innerR, innerFloorY + 0.004),
        new THREE.Vector2(0, innerFloorY),
      ];
      const cupGeom = new THREE.LatheGeometry(cupPts, 28);
      clampGeomBottomY(cupGeom, 0);
      const cupMesh = new THREE.Mesh(cupGeom, primaryMat);
      cupMesh.castShadow = true;
      cupMesh.receiveShadow = true;
      g.add(cupMesh);

      // Fond intérieur sombre (décalé de 2 mm)
      g.add(cyl(innerR - 0.001, innerR - 0.001, 0.004, 20, 0, innerFloorY + 0.003, 0, MAT.charcoal));

      // Tête brosse noire logée dans le pot
      const brushH = Math.max(0.03, (cupH - innerFloorY) * 0.72);
      g.add(cyl(innerR * 0.78, innerR * 0.84, brushH, 16, 0, innerFloorY + 0.008 + brushH / 2, 0, MAT.charcoal));

      // Manche cylindrique vertical noir mat + embout arrondi plafonné à h
      const handleR = Math.max(0.006, Math.min(0.011, outerR * 0.20));
      const handleBotY = innerFloorY + 0.02;
      const handleTopY = Math.max(handleBotY + 0.04, h - handleR);
      g.add(cyl(handleR, handleR * 0.92, handleTopY - handleBotY, 16, 0, (handleBotY + handleTopY) / 2, 0, MAT.blackMetal));
      const cap = new THREE.Mesh(new THREE.SphereGeometry(handleR, 12, 8), MAT.blackMetal);
      cap.position.set(0, handleTopY, 0);
      cap.castShadow = true;
      g.add(cap);

      return g;
    }
  },

  poubelle_wc: {
    type: 'poubelle_wc',
    name: 'Poubelle de toilette',
    category: 'wc',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 0.19, h: 0.25, d: 0.24 },
    defaultColor: 'blackMetal',
    desc: 'Petite poubelle carrée à coins arrondis noir mat avec couvercle en bois naturel et pédale avant inox.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const pedalD = Math.min(0.045, d * 0.22);
      const bodyD = Math.max(0.06, d - pedalD);
      const bodyCenterZ = -d / 2 + bodyD / 2;
      const cornerR = Math.min(0.036, w * 0.24, bodyD * 0.24);
      const lidH = Math.max(0.016, Math.min(0.024, h * 0.10));
      const collarH = 0.005;
      const bodyH = Math.max(0.05, h - lidH - collarH);

      // Corps arrondi noir mat piloté par primaryMat
      const bodyShape = createRoundedRectShape(w, bodyD, cornerR);
      const bodyGeom = new THREE.ExtrudeGeometry(bodyShape, {
        depth: bodyH,
        bevelEnabled: false,
        curveSegments: 12,
      });
      bodyGeom.rotateX(-Math.PI / 2);
      bodyGeom.translate(0, 0, bodyCenterZ);
      const bodyMesh = new THREE.Mesh(bodyGeom, primaryMat);
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      g.add(bodyMesh);

      // Fine collerette sombre en retrait sous le couvercle (zéro Z-fighting)
      const collarShape = createRoundedRectShape(w * 0.90, bodyD * 0.90, cornerR * 0.9);
      const collarGeom = new THREE.ExtrudeGeometry(collarShape, {
        depth: collarH + 0.002,
        bevelEnabled: false,
        curveSegments: 10,
      });
      collarGeom.rotateX(-Math.PI / 2);
      collarGeom.translate(0, bodyH - 0.001, bodyCenterZ);
      g.add(new THREE.Mesh(collarGeom, MAT.charcoal));

      // Couvercle bois naturel / bambou chanfreiné
      const lidShape = createRoundedRectShape(w * 0.98, bodyD * 0.98, cornerR);
      const lidGeom = new THREE.ExtrudeGeometry(lidShape, {
        depth: Math.max(0.006, lidH - 0.004),
        bevelEnabled: true,
        bevelThickness: 0.002,
        bevelSize: 0.002,
        bevelSegments: 2,
        curveSegments: 12,
      });
      lidGeom.rotateX(-Math.PI / 2);
      lidGeom.translate(0, bodyH + collarH + 0.002, bodyCenterZ);
      const lidMesh = new THREE.Mesh(lidGeom, MAT.lightOak);
      lidMesh.castShadow = true;
      lidMesh.receiveShadow = true;
      g.add(lidMesh);

      // Pédale frontale inox en bas (+Z)
      const pedalW = Math.min(0.072, w * 0.42);
      const pedalFrontZ = d / 2;
      const bodyFrontZ = bodyCenterZ + bodyD / 2;
      g.add(box(-pedalW * 0.38, pedalW * 0.38, 0.014, 0.028, bodyFrontZ - 0.004, pedalFrontZ - 0.014, MAT.charcoal));
      g.add(box(-pedalW / 2, pedalW / 2, 0.010, 0.032, pedalFrontZ - 0.014, pedalFrontZ, MAT.silver));

      // Petite charnière arrière discrète
      const bodyBackZ = bodyCenterZ - bodyD / 2;
      g.add(box(-pedalW * 0.42, pedalW * 0.42, bodyH - 0.018, bodyH + collarH + lidH * 0.45, bodyBackZ - 0.006, bodyBackZ + 0.002, MAT.charcoal));

      return g;
    }
  },

  porte_serviette: {
    type: 'porte_serviette',
    name: 'Porte-serviette',
    category: 'wc',
    layer: 'furniture',
    defaultY: 1.25,
    defaultDims: { w: 0.42, h: 0.08, d: 0.07 },
    defaultColor: 'lightOak',
    desc: 'Patère porte-serviette murale en bois naturel à 4 patères rondes cerclées de noir mat.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const barD = Math.max(0.014, Math.min(0.026, d * 0.36));
      const backZ = -d / 2;
      const barShape = createRoundedRectShape(w, h, Math.min(0.014, h * 0.24));
      const barGeom = new THREE.ExtrudeGeometry(barShape, {
        depth: barD,
        bevelEnabled: false,
        curveSegments: 10,
      });
      barGeom.translate(0, h / 2, backZ);
      const barMesh = new THREE.Mesh(barGeom, primaryMat);
      barMesh.castShadow = true;
      barMesh.receiveShadow = true;
      g.add(barMesh);

      // 4 patères rondes espacées régulièrement (collerette noire + pastille bois)
      const pegCount = 4;
      const pegR = Math.max(0.014, Math.min(h * 0.40, (w / pegCount) * 0.34));
      const pegStemR = pegR * 0.62;
      const collarLen = Math.max(0.016, d - barD - 0.004);
      const stemLen = collarLen * 0.72;
      const headLen = Math.max(0.010, collarLen - stemLen + 0.004);
      const spanX = w - pegR * 2.5;
      const capZ = backZ + barD + collarLen;

      for (let i = 0; i < pegCount; i++) {
        const t = pegCount > 1 ? i / (pegCount - 1) : 0.5;
        const px = -spanX / 2 + t * spanX;

        // Tige d'écartement noire
        const stem = cyl(pegStemR, pegStemR, stemLen, 16, px, h / 2, backZ + barD + stemLen / 2, MAT.blackMetal);
        stem.rotation.x = Math.PI / 2;
        g.add(stem);

        // Collerette circulaire noire mate
        const collar = cyl(pegR, pegR, headLen, 20, px, h / 2, capZ - headLen / 2, MAT.blackMetal);
        collar.rotation.x = Math.PI / 2;
        g.add(collar);

        // Face ronde bois naturel décalée de 3 mm (anti Z-fighting)
        const faceCap = cyl(pegR * 0.78, pegR * 0.78, 0.004, 20, px, h / 2, capZ + 0.002, primaryMat);
        faceCap.rotation.x = Math.PI / 2;
        g.add(faceCap);
      }

      return g;
    }
  },

  gamelles_chat: {
    type: 'gamelles_chat',
    name: 'Gamelles du chat',
    category: 'cuisine',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 0.44, h: 0.06, d: 0.28 },
    defaultColor: 'rearFurniture',
    desc: 'Double gamelle inox avec eau et croquettes posée sur un tapis silicone gris clair incurvé.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const matH = Math.max(0.004, Math.min(0.008, h * 0.14));
      const hw = w / 2;
      const hd = d / 2;

      // Tapis silicone incurvé / nuage gris clair (piloté par primaryMat)
      const matShape = new THREE.Shape();
      matShape.moveTo(-hw * 0.92, -hd * 0.20);
      matShape.bezierCurveTo(-hw * 1.00, -hd * 0.85, -hw * 0.55, -hd, 0, -hd * 0.96);
      matShape.bezierCurveTo(hw * 0.55, -hd, hw * 1.00, -hd * 0.85, hw * 0.92, -hd * 0.20);
      matShape.bezierCurveTo(hw * 0.98, hd * 0.58, hw * 0.58, hd, 0, hd * 0.90);
      matShape.bezierCurveTo(-hw * 0.58, hd, -hw * 0.98, hd * 0.58, -hw * 0.92, -hd * 0.20);
      const matGeom = new THREE.ExtrudeGeometry(matShape, {
        depth: matH,
        bevelEnabled: false,
        curveSegments: 16,
      });
      matGeom.rotateX(-Math.PI / 2);
      clampGeomBottomY(matGeom, 0);
      const matMesh = new THREE.Mesh(matGeom, primaryMat);
      matMesh.castShadow = true;
      matMesh.receiveShadow = true;
      g.add(matMesh);

      // 2 bols inox ronds creux côte à côte
      const bowlR = Math.max(0.035, Math.min(w * 0.21, d * 0.36));
      const bowlH = Math.max(0.025, h - matH);
      const bowlPts: THREE.Vector2[] = [
        new THREE.Vector2(0, 0),
        new THREE.Vector2(bowlR * 0.72, 0),
        new THREE.Vector2(bowlR * 0.86, bowlH * 0.72),
        new THREE.Vector2(bowlR, bowlH),
        new THREE.Vector2(bowlR * 0.90, bowlH),
        new THREE.Vector2(bowlR * 0.76, bowlH * 0.68),
        new THREE.Vector2(bowlR * 0.62, bowlH * 0.14),
        new THREE.Vector2(0, bowlH * 0.12),
      ];
      const offsetX = Math.max(bowlR * 1.08, w * 0.22);

      [-offsetX, offsetX].forEach((bx, idx) => {
        const bowlGeom = new THREE.LatheGeometry(bowlPts, 24);
        bowlGeom.translate(bx, matH, 0.01 * d);
        const bowlMesh = new THREE.Mesh(bowlGeom, MAT.chrome);
        bowlMesh.castShadow = true;
        bowlMesh.receiveShadow = true;
        g.add(bowlMesh);

        if (idx === 0) {
          // Bol gauche : eau discrète
          const waterY = matH + bowlH * 0.62;
          g.add(cyl(bowlR * 0.73, bowlR * 0.73, 0.004, 20, bx, waterY, 0.01 * d, MAT.poolWater));
        } else {
          // Bol droit : croquettes discrètes
          const kibbleY = matH + bowlH * 0.42;
          const moundGeom = new THREE.SphereGeometry(1, 14, 10);
          moundGeom.scale(bowlR * 0.68, bowlH * 0.24, bowlR * 0.68);
          moundGeom.translate(bx, kibbleY, 0.01 * d);
          g.add(new THREE.Mesh(moundGeom, MAT.mediumOak));
          for (let k = 0; k < 6; k++) {
            const ang = (k / 6) * Math.PI * 2;
            const kr = bowlR * 0.30;
            g.add(cyl(
              bowlR * 0.11,
              bowlR * 0.11,
              bowlH * 0.14,
              8,
              bx + Math.cos(ang) * kr,
              kibbleY + bowlH * 0.16,
              0.01 * d + Math.sin(ang) * kr,
              MAT.darkWood
            ));
          }
        }
      });

      return g;
    }
  },

  tabouret_bois: {
    type: 'tabouret_bois',
    name: 'Tabouret en bois',
    category: 'cuisine',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 0.44, h: 0.50, d: 0.38 },
    defaultColor: 'lightOak',
    desc: 'Tabouret marchepied 2 marches en bois massif avec poignée découpée sur la marche haute et traverses basses.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const plankT = Math.max(0.018, Math.min(0.026, h * 0.06));
      const legT = Math.max(0.024, Math.min(0.036, w * 0.085, d * 0.10));
      const topD = d * 0.56;
      const topCenterZ = -d / 2 + topD / 2;

      // Marche haute rectangulaire avec poignée ovale découpée (Shape + Hole)
      const topShape = createRoundedRectShape(w, topD, 0.008);
      const slotW = Math.min(0.11, w * 0.28);
      const slotD = Math.min(0.028, topD * 0.16);
      const sr = Math.min(slotD / 2, slotW * 0.3);
      const hole = new THREE.Path();
      hole.moveTo(-slotW / 2 + sr, -slotD / 2);
      hole.lineTo(slotW / 2 - sr, -slotD / 2);
      hole.quadraticCurveTo(slotW / 2, -slotD / 2, slotW / 2, 0);
      hole.quadraticCurveTo(slotW / 2, slotD / 2, slotW / 2 - sr, slotD / 2);
      hole.lineTo(-slotW / 2 + sr, slotD / 2);
      hole.quadraticCurveTo(-slotW / 2, slotD / 2, -slotW / 2, 0);
      hole.quadraticCurveTo(-slotW / 2, -slotD / 2, -slotW / 2 + sr, -slotD / 2);
      topShape.holes.push(hole);

      const topGeom = new THREE.ExtrudeGeometry(topShape, {
        depth: plankT,
        bevelEnabled: false,
        curveSegments: 10,
      });
      topGeom.rotateX(-Math.PI / 2);
      topGeom.translate(0, h - plankT, topCenterZ);
      const topMesh = new THREE.Mesh(topGeom, primaryMat);
      topMesh.castShadow = true;
      topMesh.receiveShadow = true;
      g.add(topMesh);

      // Pieds arrière droits en bois
      const legInsetX = w * 0.06;
      const rearLegZ1 = -d / 2 + d * 0.05;
      const rearLegZ2 = rearLegZ1 + legT;
      [-1, 1].forEach((side) => {
        const x1 = side < 0 ? -w / 2 + legInsetX : w / 2 - legInsetX - legT;
        const x2 = x1 + legT;
        g.add(box(x1, x2, 0, h - plankT, rearLegZ1, rearLegZ2, primaryMat));
      });

      // Ceinture / traverse haute sous le plateau
      const innerX1 = -w / 2 + legInsetX + legT;
      const innerX2 = w / 2 - legInsetX - legT;
      const apronH = Math.max(0.03, h * 0.09);
      g.add(box(innerX1, innerX2, h - plankT - apronH, h - plankT, rearLegZ1 + 0.004, rearLegZ2 - 0.004, primaryMat));

      // Marche inférieure avancée vers +Z
      const lowerStepY = h * 0.48;
      const stepZ1 = -d / 2 + topD * 0.80;
      const stepZ2 = d / 2;
      g.add(box(-w / 2, w / 2, lowerStepY - plankT, lowerStepY, stepZ1, stepZ2, primaryMat));

      // Montants / flancs avant inclinés soutenant la marche inférieure et la marche haute (coupe à plat à y = 0 et sous la marche)
      const frontLegW = Math.min(0.11, d * 0.30);
      const frontLegZ = d / 2 - legT * 0.9 - frontLegW * 0.32;
      const underStepY = lowerStepY - plankT;
      [-1, 1].forEach((side) => {
        const fx = side < 0 ? -w / 2 + legInsetX + legT * 0.5 : w / 2 - legInsetX - legT * 0.5;
        const stileGeom = new THREE.BoxGeometry(legT, underStepY + 0.05, frontLegW);
        stileGeom.rotateX(-0.14);
        stileGeom.translate(fx, underStepY * 0.5, frontLegZ);
        const sPos = stileGeom.attributes.position;
        for (let i = 0; i < sPos.count; i++) {
          const vy = sPos.getY(i);
          if (vy < 0) sPos.setY(i, 0);
          else if (vy > underStepY) sPos.setY(i, underStepY);
          const vz = sPos.getZ(i);
          if (vz > d / 2) sPos.setZ(i, d / 2);
        }
        sPos.needsUpdate = true;
        stileGeom.computeVertexNormals();
        const stile = new THREE.Mesh(stileGeom, primaryMat);
        stile.castShadow = true;
        stile.receiveShadow = true;
        g.add(stile);
        // Raccord montant sous le plateau haut
        g.add(box(
          fx - legT * 0.48,
          fx + legT * 0.48,
          lowerStepY,
          h - plankT,
          stepZ1 + 0.01,
          stepZ1 + 0.01 + legT,
          primaryMat
        ));
      });

      // Croisillon / traverses basses reliant pieds arrière et pieds avant
      const braceY = h * 0.24;
      const braceH = Math.max(0.022, legT * 0.78);
      const braceT = Math.max(0.018, legT * 0.65);
      // Traverse arrière gauche-droite
      g.add(box(innerX1, innerX2, braceY - braceH / 2, braceY + braceH / 2, rearLegZ1 + 0.005, rearLegZ1 + 0.005 + braceT, primaryMat));
      // Traverses latérales arrière -> avant
      [-1, 1].forEach((side) => {
        const sx = side < 0 ? -w / 2 + legInsetX + legT * 0.5 : w / 2 - legInsetX - legT * 0.5;
        g.add(box(sx - braceT * 0.45, sx + braceT * 0.45, braceY - braceH / 2, braceY + braceH / 2, rearLegZ2, frontLegZ - frontLegW * 0.35, primaryMat));
      });
      // Traverse avant horizontale entre les deux montants
      g.add(box(innerX1, innerX2, braceY - braceH / 2, braceY + braceH / 2, frontLegZ - braceT / 2, frontLegZ + braceT / 2, primaryMat));

      return g;
    }
  },

  table_repasser_debout: {
    type: 'table_repasser_debout',
    name: 'Table à repasser debout',
    category: 'chambres',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 0.44, h: 1.48, d: 0.14 },
    defaultColor: 'wallInt',
    desc: 'Table à repasser pliée posée debout contre un mur avec plateau vertical fuselé, repose-fer blanc et piètement X replié.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const hw = w * 0.44;
      const legR = Math.max(0.008, Math.min(0.013, w * 0.03, d * 0.10));
      const coverD = Math.max(0.020, Math.min(0.032, d * 0.25));
      const meshD = Math.max(0.007, Math.min(0.012, d * 0.09));
      const boardBotY = h * 0.095;
      const boardTopY = h * 0.84;
      const boardH = Math.max(0.30, boardTopY - boardBotY);

      // Plateau vertical fuselé (talon large arrondi en haut, pointe arrondie en bas)
      const heelR = Math.min(hw * 0.46, boardH * 0.12);
      const shoulderY = boardBotY + Math.min(hw * 0.90, boardH * 0.28);
      const deckShape = new THREE.Shape();
      deckShape.moveTo(-hw + heelR, boardTopY);
      deckShape.lineTo(hw - heelR, boardTopY);
      deckShape.quadraticCurveTo(hw, boardTopY, hw, boardTopY - heelR);
      deckShape.lineTo(hw * 0.94, shoulderY);
      deckShape.bezierCurveTo(
        hw * 0.82, boardBotY + boardH * 0.06,
        hw * 0.36, boardBotY,
        0, boardBotY
      );
      deckShape.bezierCurveTo(
        -hw * 0.36, boardBotY,
        -hw * 0.82, boardBotY + boardH * 0.06,
        -hw * 0.94, shoulderY
      );
      deckShape.lineTo(-hw, boardTopY - heelR);
      deckShape.quadraticCurveTo(-hw, boardTopY, -hw + heelR, boardTopY);

      // Housse rembourrée avant (+Z), pilotée par primaryMat
      const coverZ1 = Math.max(0.002, d * 0.06);
      const coverGeom = new THREE.ExtrudeGeometry(deckShape, {
        depth: coverD - 0.004,
        bevelEnabled: true,
        bevelThickness: 0.002,
        bevelSize: 0.002,
        bevelSegments: 2,
        curveSegments: 14,
      });
      coverGeom.translate(0, 0, coverZ1);
      const coverMesh = new THREE.Mesh(coverGeom, primaryMat);
      coverMesh.castShadow = true;
      coverMesh.receiveShadow = true;
      g.add(coverMesh);

      // Dessous grille métallique beige/ocre visible à l'arrière (-Z), légèrement retraitée
      const meshZ1 = coverZ1 - meshD - 0.002;
      const meshCenterY = (boardBotY + boardTopY) / 2;
      const meshGeom = new THREE.ExtrudeGeometry(deckShape, {
        depth: meshD,
        bevelEnabled: false,
        curveSegments: 12,
      });
      meshGeom.translate(0, -meshCenterY, 0);
      meshGeom.scale(0.92, 0.96, 1);
      meshGeom.translate(0, meshCenterY, meshZ1);
      const meshPlate = new THREE.Mesh(meshGeom, MAT.pinWood);
      meshPlate.castShadow = true;
      meshPlate.receiveShadow = true;
      g.add(meshPlate);

      // Repose-fer ovale blanc prolongeant le haut du plateau
      const restBottomY = boardTopY - 0.02;
      const restTopY = h - 0.006;
      const restCenterY = (restBottomY + restTopY) / 2;
      const restRx = Math.max(0.055, hw * 0.88);
      const restRy = Math.max(0.04, (restTopY - restBottomY) * 0.48);
      const restZ = meshZ1 - legR * 0.6;
      const loopR = Math.max(0.004, Math.min(0.007, legR * 0.68));
      const loopLocalR = loopR / Math.max(0.04, Math.min(restRx, restRy));
      const loopGeom = new THREE.TorusGeometry(1.0, loopLocalR, 8, 24);
      loopGeom.scale(
        restRx / (1 + loopLocalR),
        restRy / (1 + loopLocalR),
        loopR / loopLocalR
      );
      const loopMesh = new THREE.Mesh(loopGeom, MAT.whiteFrame);
      loopMesh.position.set(0, restCenterY, restZ);
      loopMesh.castShadow = true;
      g.add(loopMesh);

      [-restRx * 0.42, restRx * 0.42].forEach((px) => {
        const pad = cyl(restRy * 0.46, restRy * 0.46, 0.006, 14, px, restCenterY, restZ, MAT.whiteFrame);
        pad.rotation.x = Math.PI / 2;
        pad.scale.set(0.75, 1, 1.15);
        g.add(pad);
        addStrut(
          g,
          new THREE.Vector3(px, restCenterY - restRy * 0.2, restZ - 0.003),
          new THREE.Vector3(px, boardTopY - 0.05, restZ - 0.003),
          loopR * 0.85,
          MAT.whiteFrame,
          8
        );
      });

      // Rails longitudinaux gris sous le plateau arrière
      const railZ = meshZ1 - legR * 0.9;
      [-hw * 0.24, hw * 0.24].forEach((rx) => {
        addStrut(
          g,
          new THREE.Vector3(rx, boardBotY + boardH * 0.16, railZ),
          new THREE.Vector3(rx, boardTopY - boardH * 0.08, railZ),
          legR * 0.68,
          MAT.rearFurniture,
          8
        );
      });

      // Piètement tubulaire blanc replié et croisé en X vers les pieds posés au sol (y = 0)
      const backLegZ = Math.max(-d / 2 + legR * 1.4, railZ - legR * 2.2);
      const crossLegZ = Math.max(-d / 2 + legR * 1.4, backLegZ - legR * 1.8);
      const footSpreadX = Math.max(0.08, w * 0.34);
      const yokeY = boardTopY - boardH * 0.06;
      const crossStartY = boardBotY + boardH * 0.16;
      const footY = legR;

      // Deux tubes parallèles centraux descendant jusqu'au croisement
      addStrut(g, new THREE.Vector3(-hw * 0.34, restTopY - restRy * 0.55, backLegZ), new THREE.Vector3(-hw * 0.12, crossStartY, backLegZ), legR, MAT.whiteFrame);
      addStrut(g, new THREE.Vector3(hw * 0.34, restTopY - restRy * 0.55, backLegZ), new THREE.Vector3(hw * 0.12, crossStartY, backLegZ), legR, MAT.whiteFrame);
      addStrut(g, new THREE.Vector3(-hw * 0.10, yokeY, crossLegZ), new THREE.Vector3(-hw * 0.10, crossStartY, crossLegZ), legR * 0.92, MAT.whiteFrame);
      addStrut(g, new THREE.Vector3(hw * 0.10, yokeY, crossLegZ), new THREE.Vector3(hw * 0.10, crossStartY, crossLegZ), legR * 0.92, MAT.whiteFrame);

      // Croisement inférieur vers les pieds écartés au sol
      addStrut(g, new THREE.Vector3(-hw * 0.12, crossStartY, backLegZ), new THREE.Vector3(footSpreadX, footY, backLegZ), legR, MAT.whiteFrame);
      addStrut(g, new THREE.Vector3(hw * 0.12, crossStartY, backLegZ), new THREE.Vector3(-footSpreadX, footY, backLegZ), legR, MAT.whiteFrame);

      // Traverse de maintien et patins gris antidérapants au sol (y = 0)
      addStrut(g, new THREE.Vector3(-footSpreadX * 0.72, legR * 2.2, backLegZ), new THREE.Vector3(footSpreadX * 0.72, legR * 2.2, backLegZ), legR * 0.72, MAT.whiteFrame, 8);
      [-footSpreadX, footSpreadX].forEach((fx) => {
        const cap = cyl(legR * 1.25, legR * 1.25, 0.024, 10, fx, footY, backLegZ, MAT.sofaGray);
        cap.rotation.z = Math.PI / 2;
        g.add(cap);
      });

      // Deux étriers gris latéraux de blocage
      const bracketY = boardBotY + boardH * 0.56;
      [-1, 1].forEach((side) => {
        addStrut(
          g,
          new THREE.Vector3(side * hw * 0.16, bracketY, railZ),
          new THREE.Vector3(side * hw * 0.52, bracketY - 0.04, railZ),
          legR * 0.48,
          MAT.silver,
          6
        );
      });

      return g;
    }
  },

  robot_aspirateur: {
    type: 'robot_aspirateur',
    name: 'Robot aspirateur',
    category: 'salon',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 0.36, h: 0.11, d: 0.42 },
    defaultColor: 'ceramicWhite',
    desc: 'Robot aspirateur rond plat avec tourelle LiDAR, pare-chocs gris anthracite et station de charge blanche discrète.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const dockBodyD = Math.max(0.032, Math.min(0.055, d * 0.15));
      const dockBaseD = Math.max(0.06, Math.min(0.11, d * 0.25));
      const dockW = Math.max(0.10, Math.min(0.16, w * 0.44));
      const dockH = Math.max(0.055, Math.min(0.105, h * 0.96));
      const backZ = -d / 2;

      // Station de charge discrète adossée au mur (-Z)
      g.add(box(-dockW / 2, dockW / 2, 0, 0.008, backZ, backZ + dockBaseD, MAT.whiteFrame));
      g.add(box(-dockW / 2, dockW / 2, 0.008, dockH, backZ, backZ + dockBodyD, MAT.whiteFrame));
      // Bandeau capteur infrarouge sombre en façade de la base (+2 mm)
      g.add(box(-dockW * 0.40, dockW * 0.40, dockH * 0.48, dockH * 0.78, backZ + dockBodyD + 0.001, backZ + dockBodyD + 0.006, MAT.charcoal));

      // Corps cylindrique plat du robot posé devant sa station
      const availD = Math.max(0.14, d - dockBodyD - 0.008);
      const r = Math.max(0.06, Math.min(w * 0.48, availD * 0.49));
      const robotCZ = backZ + dockBodyD + 0.008 + r;
      const bodyTop = Math.max(0.045, Math.min(0.088, h * 0.80));
      const chassisBot = 0.006;
      const chassisTop = chassisBot + Math.min(0.016, bodyTop * 0.24);

      // Châssis sombre et roues basses (dégagement au-dessus du socle)
      g.add(cyl(r * 0.96, r * 0.92, chassisTop - chassisBot, 28, 0, (chassisBot + chassisTop) / 2, robotCZ, MAT.charcoal));
      // Coque principale pilotée par primaryMat
      g.add(cyl(r, r * 0.99, bodyTop - chassisTop, 32, 0, (chassisTop + bodyTop) / 2, robotCZ, primaryMat));
      // Fin joint de séparation du capot supérieur (anti Z-fighting)
      const capH = 0.008;
      g.add(cyl(r * 0.96, r * 0.96, 0.003, 28, 0, bodyTop + 0.001, robotCZ, MAT.rearFurniture));
      g.add(cyl(r * 0.94, r * 0.94, capH, 28, 0, bodyTop + 0.002 + capH / 2, robotCZ, primaryMat));

      // Pare-chocs avant incurvé gris anthracite (+Z)
      const bumperR = r + 0.003;
      const bumperH = Math.max(0.022, (bodyTop - chassisTop) * 0.86);
      const bumperGeom = new THREE.CylinderGeometry(bumperR, bumperR, bumperH, 24, 1, true, -Math.PI * 0.46, Math.PI * 0.92);
      const bumper = new THREE.Mesh(bumperGeom, MAT.carSlate);
      bumper.position.set(0, chassisTop + bumperH / 2, robotCZ);
      bumper.castShadow = true;
      g.add(bumper);

      // Petites grilles d'évacuation latérales discrètes (±X)
      [-1, 1].forEach((side) => {
        const x1 = side > 0 ? r * 0.94 : -r * 0.96;
        const x2 = side > 0 ? r * 0.96 : -r * 0.94;
        g.add(box(x1, x2, chassisTop + 0.010, bodyTop - 0.010, robotCZ - r * 0.30, robotCZ - r * 0.08, MAT.rearFurniture));
      });

      // Tourelle LiDAR surélevée centrée légèrement vers l'arrière (plafonnée à h)
      const lidTop = bodyTop + 0.002 + capH;
      const turretH = Math.max(0.012, h - lidTop);
      const turretR = Math.max(0.022, r * 0.24);
      const turretZ = robotCZ - r * 0.22;
      g.add(cyl(turretR, turretR * 1.06, turretH * 0.82, 20, 0, lidTop + turretH * 0.41, turretZ, MAT.charcoal));
      g.add(cyl(turretR * 0.88, turretR * 0.88, Math.max(0.004, turretH * 0.18), 20, 0, lidTop + turretH * 0.91, turretZ, MAT.silver));

      // Deux petits boutons de commande ronds de part et d'autre de la tourelle
      const btnR = Math.max(0.008, r * 0.068);
      const btnOffsetX = turretR + btnR * 2.1;
      [-btnOffsetX, btnOffsetX].forEach((bx) => {
        g.add(cyl(btnR, btnR, 0.006, 12, bx, lidTop + 0.003, turretZ, MAT.softYellow));
      });

      return g;
    }
  },

  caisson_bureau: {
    type: 'caisson_bureau',
    name: 'Caisson de bureau',
    category: 'salon',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 0.42, h: 0.56, d: 0.52 },
    defaultColor: 'darkWood',
    desc: 'Petit caisson de bureau bois foncé sur roulettes basses à 2 tiroirs superposés, poignées encastrées inox et serrure chromée.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const wheelH = Math.min(0.032, h * 0.08);
      const wheelR = Math.max(0.010, wheelH * 0.50);
      const frontT = Math.min(0.022, d * 0.06);
      const bodyFrontZ = d / 2 - frontT - 0.004;

      // 4 petites roulettes discrètes sous les angles (y = 0..wheelH)
      const wxOff = Math.max(0.02, w * 0.36);
      const wzOff = Math.max(0.02, d * 0.34);
      [[-wxOff, -wzOff], [wxOff, -wzOff], [-wxOff, wzOff], [wxOff, wzOff]].forEach(([wx, wz]) => {
        const wCyl = cyl(wheelR, wheelR, Math.min(0.024, w * 0.08), 12, wx, wheelR, wz, MAT.charcoal);
        wCyl.rotation.z = Math.PI / 2;
        g.add(wCyl);
      });

      // Caisson principal piloté par primaryMat
      g.add(box(-w / 2, w / 2, wheelH, h, -d / 2, bodyFrontZ, primaryMat));

      // Fond de joint sombre derrière les tiroirs (contraste propre sans Z-fighting)
      g.add(box(-w / 2 + 0.008, w / 2 - 0.008, wheelH + 0.008, h - 0.014, bodyFrontZ, bodyFrontZ + 0.004, MAT.charcoal));

      // 2 tiroirs superposés en façade (+Z)
      const drawerZ1 = bodyFrontZ + 0.004;
      const drawerZ2 = d / 2;
      const stackBot = wheelH + 0.012;
      const stackTop = h - 0.022;
      const stackH = Math.max(0.12, stackTop - stackBot);
      const gap = 0.008;
      const splitY = stackBot + stackH * 0.52;

      const drawerRanges: Array<[number, number]> = [
        [stackBot, splitY - gap / 2],
        [splitY + gap / 2, stackTop],
      ];

      const handleW = Math.min(0.105, w * 0.32);
      const handleH = Math.min(0.028, stackH * 0.08);
      for (const [y1, y2] of drawerRanges) {
        g.add(box(-w / 2 + 0.010, w / 2 - 0.010, y1, y2, drawerZ1, drawerZ2 - 0.008, primaryMat));
        // Poignée encastrée rectangulaire inox centrée (cadre + fond creux sombre décalé +2 mm)
        const hCY = (y1 + y2) / 2 + (y2 - y1) * 0.06;
        g.add(box(-handleW / 2, handleW / 2, hCY - handleH / 2, hCY + handleH / 2, drawerZ2 - 0.008, drawerZ2 - 0.002, MAT.silver));
        g.add(box(-handleW * 0.36, handleW * 0.36, hCY - handleH * 0.28, hCY + handleH * 0.28, drawerZ2 - 0.002, drawerZ2, MAT.charcoal));
      }

      // Serrure ronde chromée centrée en haut du tiroir supérieur + clé discrète
      const lockY = Math.max(splitY + gap, stackTop - Math.min(0.036, (stackTop - splitY) * 0.22));
      const lockCyl = cyl(0.010, 0.010, 0.008, 14, 0, lockY, drawerZ2 - 0.004, MAT.chrome);
      lockCyl.rotation.x = Math.PI / 2;
      g.add(lockCyl);
      g.add(box(-0.002, 0.002, lockY - 0.014, lockY - 0.002, drawerZ2 - 0.001, drawerZ2 + 0.014, MAT.silver));

      return g;
    }
  },

  sol_carrelage_60: {
    type: 'sol_carrelage_60',
    name: 'Sol carrelage 60×60',
    category: 'archi',
    layer: 'plan',
    defaultY: -0.04,
    defaultDims: { w: 2.40, h: 0.04, d: 2.40 },
    defaultColor: 'floorTile',
    desc: 'Dalle de sol intérieure modulaire à l\'échelle stricte 60×60 cm sans étirement (dessus affleurant à y = 0).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const geom = new THREE.BoxGeometry(Math.max(0.005, w), Math.max(0.005, h), Math.max(0.005, d));
      // Calcul des UVs à l'échelle réelle (1 carreau = 0,60 m × 0,60 m) sans cloner la texture
      applyBoxTileUVs(geom, w, h, d, TILE_SIZE_M);
      const mesh = new THREE.Mesh(geom, primaryMat);
      mesh.position.set(0, h / 2, 0);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
      return g;
    }
  },

  custom_box: {
    type: 'custom_box',
    name: 'Volume sur mesure',
    category: 'archi',
    defaultDims: { w: 1.00, h: 0.80, d: 0.60 },
    defaultColor: 'lightOak',
    desc: 'Cube libre redimensionnable pour tout meuble spécifique.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      return g;
    }
  }
};
