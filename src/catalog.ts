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
import {
  createRoundedBox,
  createCushion,
  createTaperedLeg,
  createHandle,
  createFramePanel,
} from './catalog-helpers.ts';

const BOOK_MATS: THREE.MeshStandardMaterial[] = [
  0x3b82f6,
  0xef4444,
  0xf59e0b,
  0x10b981,
  0x8b5cf6,
  0xe2e8f0,
  0x334155,
].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.78 }));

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

function roundedBox(
  w: number,
  h: number,
  d: number,
  radius: number,
  bevel: number,
  mat: THREE.Material,
  curveSegments = 8
): THREE.Mesh {
  const bt = Math.max(0.002, Math.min(bevel, h * 0.25));
  const bs = Math.max(0.002, Math.min(bevel, w * 0.2, d * 0.2));
  const innerW = Math.max(0.008, w - bs * 2);
  const innerD = Math.max(0.008, d - bs * 2);
  const depth = Math.max(0.004, h - bt * 2);
  const shape = createRoundedRectShape(innerW, innerD, Math.min(radius, innerW * 0.45, innerD * 0.45));
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bt,
    bevelSize: bs,
    bevelSegments: 3,
    curveSegments,
  });
  geom.rotateX(-Math.PI / 2);
  geom.translate(0, bt, 0);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createPillowMesh(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  const geom = new THREE.SphereGeometry(0.5, 16, 12);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i) * 2;
    const vy = pos.getY(i) * 2;
    const vz = pos.getZ(i) * 2;
    const sx = Math.sign(vx) * Math.pow(Math.abs(vx), 0.56);
    const sy = Math.sign(vy) * Math.pow(Math.abs(vy), 0.56);
    const pinch = Math.max(0.28, 1 - 0.32 * (sx * sx * sy * sy));
    const sz = Math.sign(vz) * Math.pow(Math.abs(vz), 0.85) * pinch;
    pos.setXYZ(i, sx * (w * 0.5), (sy * 0.5 + 0.5) * h, sz * (d * 0.5));
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createThickDomeGeom(outerR: number, wallT: number): THREE.LatheGeometry {
  const innerR = Math.max(0.008, outerR - wallT);
  const pts: THREE.Vector2[] = [];
  const steps = 10;
  // Outer profile from top pole (theta = 0) down to lip (theta = 0.56 * PI)
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * (Math.PI * 0.56);
    pts.push(new THREE.Vector2(Math.max(0.002, Math.sin(t) * outerR), Math.cos(t) * outerR));
  }
  // Inner profile back up to top inside pole
  for (let i = steps; i >= 0; i--) {
    const t = (i / steps) * (Math.PI * 0.56);
    pts.push(new THREE.Vector2(Math.max(0.002, Math.sin(t) * innerR), Math.cos(t) * innerR));
  }
  pts.push(pts[0].clone());
  const geom = new THREE.LatheGeometry(pts, 18);
  geom.computeVertexNormals();
  return geom;
}

function addGatePost(
  g: THREE.Group,
  cx: number,
  h: number,
  postW: number,
  postD: number,
  mat: THREE.Material
): void {
  const capH = Math.min(0.045, postW * 0.55, h * 0.04);
  const shaftH = Math.max(0.05, h - capH);
  g.add(box(cx - postW / 2, cx + postW / 2, 0, shaftH, -postD / 2, postD / 2, mat));
  const capW = postW * 1.02;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(Math.SQRT1_2 * capW, capH, 4), mat);
  cap.rotation.y = Math.PI / 4;
  cap.position.set(cx, shaftH + capH / 2, 0);
  cap.castShadow = true;
  cap.receiveShadow = true;
  g.add(cap);
}

function addFleurDeLisFinial(
  g: THREE.Group,
  x: number,
  baseY: number,
  width: number,
  height: number,
  mat: THREE.Material
): void {
  const spear = new THREE.Mesh(new THREE.OctahedronGeometry(width * 0.42, 0), mat);
  spear.scale.set(0.75, Math.max(1.2, height / Math.max(0.01, width * 0.72)), 0.55);
  spear.position.set(x, baseY + height * 0.56, 0);
  spear.castShadow = true;
  g.add(spear);

  const collar = cyl(width * 0.34, width * 0.28, height * 0.14, 6, x, baseY + height * 0.09, 0, mat);
  g.add(collar);

  // Two angled side barbs forming the fleur-de-lis silhouette
  [-1, 1].forEach((side) => {
    const barb = new THREE.Mesh(new THREE.ConeGeometry(width * 0.20, height * 0.44, 5), mat);
    barb.position.set(x + side * width * 0.46, baseY + height * 0.28, 0);
    barb.rotation.z = -side * 0.88;
    barb.castShadow = true;
    g.add(barb);
  });
}

function addScrollBand(
  g: THREE.Group,
  x1: number,
  x2: number,
  y1: number,
  y2: number,
  radius: number,
  scrollCount: number,
  mat: THREE.Material
): void {
  const bandW = x2 - x1;
  const bandH = y2 - y1;
  if (bandW < 0.08 || bandH < 0.04) return;
  const n = Math.max(1, scrollCount);
  const segW = bandW / n;
  const midY = (y1 + y2) / 2;
  const ampY = Math.max(0.012, bandH * 0.40);
  for (let i = 0; i < n; i++) {
    const cx = x1 + segW * (i + 0.5);
    const dir = i % 2 === 0 ? 1 : -1;
    const pts = [
      new THREE.Vector3(cx - segW * 0.36, midY + dir * ampY * 0.35, 0),
      new THREE.Vector3(cx - segW * 0.44, midY - dir * ampY * 0.55, 0),
      new THREE.Vector3(cx - segW * 0.22, midY - dir * ampY, 0),
      new THREE.Vector3(cx, midY, 0),
      new THREE.Vector3(cx + segW * 0.22, midY + dir * ampY, 0),
      new THREE.Vector3(cx + segW * 0.44, midY + dir * ampY * 0.55, 0),
      new THREE.Vector3(cx + segW * 0.36, midY - dir * ampY * 0.35, 0),
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 14, radius, 6, false), mat);
    mesh.castShadow = true;
    g.add(mesh);
  }
}

function addGateLockBox(
  g: THREE.Group,
  x: number,
  y: number,
  stileD: number,
  handleDir: number,
  mat: THREE.Material,
  silverMat: THREE.Material
): void {
  const bw = 0.095;
  const bh = 0.115;
  const bd = Math.max(0.052, stileD + 0.024);
  g.add(box(x - bw / 2, x + bw / 2, y - bh / 2, y + bh / 2, -bd / 2, bd / 2, mat));
  // Lever handles on both faces (+Z / -Z)
  [-1, 1].forEach((zSide) => {
    const hz = zSide * (bd / 2 + 0.014);
    const spindle = cyl(0.008, 0.008, 0.024, 8, x, y + bh * 0.12, zSide * (bd / 2 + 0.006), mat);
    spindle.rotation.x = Math.PI / 2;
    g.add(spindle);
    const lever = cyl(0.007, 0.007, 0.092, 8, x + handleDir * 0.040, y + bh * 0.12, hz, mat);
    lever.rotation.z = Math.PI / 2;
    g.add(lever);
    // Silver keyhole cylinder
    const cylLock = cyl(0.010, 0.010, 0.008, 10, x, y - bh * 0.18, zSide * (bd / 2 + 0.003), silverMat);
    cylLock.rotation.x = Math.PI / 2;
    g.add(cylLock);
  });
}

function buildGateLeafSection(
  g: THREE.Group,
  x1: number,
  x2: number,
  h: number,
  d: number,
  hasSoubassement: boolean,
  topYFn: (t: number) => number,
  mat: THREE.Material,
  options?: {
    scrollCount?: number;
    barSpacing?: number;
    finialReserve?: number;
    bottomY?: number;
  }
): void {
  const leafW = x2 - x1;
  if (leafW < 0.08) return;
  const railH = Math.min(0.036, h * 0.032);
  const stileW = Math.min(0.038, leafW * 0.06);
  const railD = Math.max(0.022, Math.min(0.042, d * 0.52));
  const barR = Math.max(0.007, Math.min(0.011, leafW * 0.015));
  const sheetD = Math.max(0.006, railD * 0.30);
  const bottomY = options?.bottomY ?? Math.min(0.045, h * 0.03);
  const panelTopY = hasSoubassement ? h * 0.34 : Math.max(bottomY + railH * 2, h * 0.24);
  const friezeH = Math.max(0.075, Math.min(0.115, h * 0.07));
  const friezeTopY = panelTopY + friezeH;
  const innerX1 = x1 + stileW;
  const innerX2 = x2 - stileW;
  const finialH = options?.finialReserve ?? Math.max(0.075, Math.min(0.115, h * 0.07));

  // Side vertical stiles spanning up to the curved top rail
  g.add(box(x1, innerX1, bottomY, topYFn(0), -railD / 2, railD / 2, mat));
  g.add(box(innerX2, x2, bottomY, topYFn(1), -railD / 2, railD / 2, mat));

  // Horizontal lower rail, frieze bottom rail, frieze top rail
  g.add(box(innerX1, innerX2, bottomY, bottomY + railH, -railD / 2, railD / 2, mat));
  g.add(box(innerX1, innerX2, panelTopY - railH, panelTopY, -railD / 2, railD / 2, mat));
  g.add(box(innerX1, innerX2, friezeTopY - railH, friezeTopY, -railD / 2, railD / 2, mat));

  // Solid lower sheet panel with subtle X-embossed stiffening ribs (anti Z-fighting offset)
  if (hasSoubassement) {
    g.add(box(innerX1, innerX2, bottomY + railH, panelTopY - railH, -sheetD / 2, sheetD / 2, mat));
    const ribY1 = bottomY + railH + 0.015;
    const ribY2 = panelTopY - railH - 0.015;
    const ribX1 = innerX1 + 0.015;
    const ribX2 = innerX2 - 0.015;
    if (ribX2 > ribX1 + 0.05 && ribY2 > ribY1 + 0.05) {
      [-1, 1].forEach((zSide) => {
        const rz = zSide * (sheetD / 2 + 0.0025);
        addStrut(g, new THREE.Vector3(ribX1, ribY1, rz), new THREE.Vector3(ribX2, ribY2, rz), 0.003, mat, 4);
        addStrut(g, new THREE.Vector3(ribX1, ribY2, rz), new THREE.Vector3(ribX2, ribY1, rz), 0.003, mat, 4);
      });
    }
  }

  // Wrought-iron S-scroll frieze band
  const innerW = Math.max(0.05, innerX2 - innerX1);
  const scrolls = options?.scrollCount ?? Math.max(2, Math.round(innerW / 0.24));
  addScrollBand(
    g,
    innerX1 + 0.005,
    innerX2 - 0.005,
    panelTopY + 0.002,
    friezeTopY - railH - 0.002,
    Math.max(0.0045, barR * 0.72),
    scrolls,
    mat
  );

  // Curved top rail tube following topYFn(t)
  const curvePts: THREE.Vector3[] = [];
  const curveSamples = 16;
  for (let i = 0; i <= curveSamples; i++) {
    const t = i / curveSamples;
    const px = innerX1 - stileW * 0.2 + (innerX2 - innerX1 + stileW * 0.4) * t;
    curvePts.push(new THREE.Vector3(px, topYFn(t), 0));
  }
  const topCurve = new THREE.CatmullRomCurve3(curvePts);
  const topRailMesh = new THREE.Mesh(
    new THREE.TubeGeometry(topCurve, 22, Math.max(0.012, railD * 0.42), 8, false),
    mat
  );
  topRailMesh.castShadow = true;
  topRailMesh.receiveShadow = true;
  g.add(topRailMesh);

  // Vertical bars piercing up to the curved top rail + fleur-de-lis spear finials
  const spacing = options?.barSpacing ?? 0.135;
  const barCount = Math.max(3, Math.round(innerW / spacing));
  const barStartY = hasSoubassement ? friezeTopY : bottomY + railH;
  for (let i = 1; i < barCount; i++) {
    const t = i / barCount;
    const bx = innerX1 + t * innerW;
    const barEndY = topYFn(t) + 0.018;
    g.add(box(bx - barR, bx + barR, barStartY, barEndY, -barR, barR, mat));
    addFleurDeLisFinial(g, bx, barEndY, barR * 3.8, finialH, mat);
  }
}

function addPortalParkingContent(
  g: THREE.Group,
  x1: number,
  x2: number,
  h: number,
  d: number,
  mat: THREE.Material,
  silverMat: THREE.Material,
  includeRightPost: boolean
): void {
  const span = x2 - x1;
  const postW = Math.min(0.095, span * 0.06, Math.max(0.055, d * 0.9));
  const postD = Math.max(0.055, Math.min(d, postW));
  const postLeftH = h * 0.80;
  addGatePost(g, x1 + postW / 2, postLeftH, postW, postD, mat);
  if (includeRightPost) {
    addGatePost(g, x2 - postW / 2, h * 0.96, postW, postD, mat);
  }
  const leafX1 = x1 + postW + 0.010;
  const leafX2 = includeRightPost ? x2 - postW - 0.010 : x2 - 0.010;
  const finialH = Math.max(0.075, Math.min(0.11, h * 0.065));
  // Smooth rising curve from low hinge side (-X) to high latch side (+X) — photo 20261226_132056
  const topYFn = (t: number): number => {
    const baseLow = h * 0.66;
    const rise = h - finialH - 0.025 - baseLow;
    const s = t * t * (3 - 2 * t);
    return baseLow + rise * (0.20 * t + 0.80 * s);
  };
  buildGateLeafSection(g, leafX1, leafX2, h, d, true, topYFn, mat, {
    scrollCount: Math.max(4, Math.round((leafX2 - leafX1) / 0.28)),
    barSpacing: 0.145,
    finialReserve: finialH,
  });
  // Right edge latch box & lever handle
  addGateLockBox(g, leafX2 - 0.035, h * 0.48, d * 0.52, -1, mat, silverMat);
}

function addPortalDoubleContent(
  g: THREE.Group,
  x1: number,
  x2: number,
  h: number,
  d: number,
  mat: THREE.Material,
  silverMat: THREE.Material,
  includeLeftPost: boolean,
  includeRightPost: boolean
): void {
  const span = x2 - x1;
  const postW = Math.min(0.10, span * 0.055, Math.max(0.055, d * 0.95));
  const postD = Math.max(0.055, Math.min(d, postW));
  if (includeLeftPost) {
    addGatePost(g, x1 + postW / 2, h, postW, postD, mat);
  }
  if (includeRightPost) {
    addGatePost(g, x2 - postW / 2, h * 0.96, postW, postD, mat);
  }
  const openX1 = includeLeftPost ? x1 + postW + 0.010 : x1 + 0.010;
  const openX2 = includeRightPost ? x2 - postW - 0.010 : x2 - 0.010;
  const midX = (openX1 + openX2) / 2;
  const finialH = Math.max(0.075, Math.min(0.11, h * 0.065));
  // Concave sweeping valley across the 2 leaves — photo 20261226_132049
  const overallTopY = (u: number): number => {
    const lowY = h * 0.68;
    const highLeft = h - finialH - 0.025;
    const highRight = h * 0.78;
    const troughU = 0.66;
    if (u <= troughU) {
      const k = 1 - u / troughU;
      return lowY + (highLeft - lowY) * (k * k);
    }
    const k = (u - troughU) / (1 - troughU);
    return lowY + (highRight - lowY) * (k * k);
  };
  buildGateLeafSection(g, openX1, midX - 0.008, h, d, true, (t) => overallTopY(t * 0.5), mat, {
    scrollCount: Math.max(3, Math.round((midX - openX1) / 0.25)),
    barSpacing: 0.135,
    finialReserve: finialH,
  });
  buildGateLeafSection(g, midX + 0.008, openX2, h, d, true, (t) => overallTopY(0.5 + t * 0.5), mat, {
    scrollCount: Math.max(3, Math.round((openX2 - midX) / 0.25)),
    barSpacing: 0.135,
    finialReserve: finialH,
  });
  // Prominent central lock housing + outer left latch box
  addGateLockBox(g, midX - 0.025, h * 0.45, d * 0.52, 1, mat, silverMat);
  addGateLockBox(g, openX1 + 0.032, h * 0.46, d * 0.52, 1, mat, silverMat);
}

function addPortalFixedGrilleContent(
  g: THREE.Group,
  x1: number,
  x2: number,
  h: number,
  d: number,
  mat: THREE.Material,
  includeLeftPost: boolean
): void {
  const span = x2 - x1;
  const postW = Math.min(0.085, span * 0.10, Math.max(0.05, d * 0.85));
  const postD = Math.max(0.05, Math.min(d, postW));
  if (includeLeftPost) {
    addGatePost(g, x1 + postW / 2, h, postW, postD, mat);
  }
  addGatePost(g, x2 - postW / 2, h * 0.72, postW * 0.75, postD * 0.75, mat);
  const gx1 = includeLeftPost ? x1 + postW + 0.008 : x1 + 0.008;
  const gx2 = x2 - postW * 0.875 - 0.006;
  const finialH = Math.max(0.07, Math.min(0.105, h * 0.07));
  // Convex arch top rail with open lower bars (no solid soubassement) — photo 20261226_132039
  const topYFn = (t: number): number => {
    const edgeY = h * 0.68;
    const peakY = h - finialH - 0.025;
    return edgeY + (peakY - edgeY) * Math.sin(t * Math.PI);
  };
  buildGateLeafSection(g, gx1, gx2, h, d, false, topYFn, mat, {
    scrollCount: Math.max(2, Math.round((gx2 - gx1) / 0.28)),
    barSpacing: 0.125,
    finialReserve: finialH,
  });
}

// =========================================================================
// Shared Anti-Cubic Helpers (Passe 5 — Bedroom / SDB / WC / Outdoor / Joinery)
// =========================================================================
function addShowerColumn(
  g: THREE.Group,
  mountX: number,
  mountZ: number,
  dirX: number,
  dirZ: number,
  maxH: number,
  colMat: THREE.Material,
  MAT: MaterialMap
): void {
  const colG = new THREE.Group();
  colG.position.set(mountX, 0, mountZ);
  colG.rotation.y = Math.atan2(dirX, dirZ);

  const mixerY = Math.min(1.00, maxH * 0.52);
  const barHalfW = 0.125;
  const barZ = 0.068;

  // Two wall rosettes and offset mounts
  [-barHalfW * 0.62, barHalfW * 0.62].forEach((rx) => {
    const ros = cyl(0.024, 0.024, 0.010, 12, rx, mixerY, 0.006, colMat);
    ros.rotation.x = Math.PI / 2;
    colG.add(ros);
    const stem = cyl(0.010, 0.010, 0.056, 8, rx, mixerY, 0.036, colMat);
    stem.rotation.x = Math.PI / 2;
    colG.add(stem);
  });

  // Thermostatic mixer bar + 2 end knobs
  const mixerBar = cyl(0.017, 0.017, barHalfW * 2, 12, 0, mixerY, barZ, colMat);
  mixerBar.rotation.z = Math.PI / 2;
  colG.add(mixerBar);
  [-barHalfW, barHalfW].forEach((kx) => {
    const knob = cyl(0.020, 0.020, 0.024, 10, kx, mixerY, barZ, colMat);
    knob.rotation.z = Math.PI / 2;
    colG.add(knob);
  });

  // Vertical riser pipe + upper wall bracket
  const riserTop = Math.max(mixerY + 0.30, maxH - 0.08);
  const riserH = riserTop - mixerY;
  colG.add(cyl(0.012, 0.012, riserH, 10, 0, mixerY + riserH / 2, barZ - 0.008, colMat));
  const brZ = barZ - 0.008;
  colG.add(box(-0.014, 0.014, riserTop - 0.14, riserTop - 0.11, 0.002, brZ, colMat));

  // Overhead horizontal arm + slim rain shower head with white nozzle face
  const armLen = 0.28;
  colG.add(box(-0.012, 0.012, riserTop - 0.022, riserTop, brZ, brZ + armLen, colMat));
  colG.add(cyl(0.105, 0.105, 0.016, 14, 0, riserTop - 0.030, brZ + armLen - 0.02, colMat));
  colG.add(cyl(0.092, 0.092, 0.005, 14, 0, riserTop - 0.040, brZ + armLen - 0.02, MAT.ceramicWhite));

  // Sliding holder + handheld wand + curved silver hose
  const wandY = Math.min(riserTop - 0.22, mixerY + 0.42);
  const holder = box(-0.022, 0.022, wandY - 0.018, wandY + 0.018, brZ - 0.014, brZ + 0.042, colMat);
  colG.add(holder);
  addStrut(
    colG,
    new THREE.Vector3(0.042, wandY - 0.075, brZ + 0.022),
    new THREE.Vector3(0.042, wandY + 0.060, brZ + 0.056),
    0.009,
    colMat,
    8
  );
  const head = cyl(0.040, 0.032, 0.014, 12, 0.042, wandY + 0.076, brZ + 0.062, colMat);
  head.rotation.x = Math.PI * 0.42;
  colG.add(head);
  const face = cyl(0.032, 0.032, 0.005, 12, 0.042, wandY + 0.074, brZ + 0.070, MAT.ceramicWhite);
  face.rotation.x = Math.PI * 0.42;
  colG.add(face);

  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.035, mixerY - 0.022, barZ),
    new THREE.Vector3(-0.020, Math.max(0.45, mixerY - 0.34), barZ + 0.075),
    new THREE.Vector3(0.045, Math.max(0.46, mixerY - 0.32), brZ + 0.070),
    new THREE.Vector3(0.042, wandY - 0.075, brZ + 0.022),
  ]);
  const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 14, 0.006, 6, false), MAT.silver);
  hose.castShadow = true;
  colG.add(hose);

  g.add(colG);
}

function addHollowVanityTop(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  topH: number,
  basinCentersX: number[],
  basinW: number,
  MAT: MaterialMap
): void {
  const outerW = w;
  const outerD = d;
  const rimT = Math.min(0.036, outerD * 0.10);
  const backRimD = Math.min(0.10, outerD * 0.25);
  const deckY = h - topH;
  const wellBottomY = deckY + 0.012;
  const basinD = Math.max(0.18, outerD - backRimD - rimT * 1.25);
  const basinCZ = -outerD / 2 + backRimD + basinD / 2;
  const basinZ1 = basinCZ - basinD / 2;
  const basinZ2 = basinCZ + basinD / 2;

  // Thick flush ceramic countertop (zero raised lip above y = h)
  const rearLedge = createRoundedBox(outerW, topH, backRimD, 0.008, MAT.ceramicWhite, { bevel: 0.003, segments: 4 });
  rearLedge.position.set(0, deckY, -outerD / 2 + backRimD / 2);
  g.add(rearLedge);

  const frontRimD = Math.max(0.016, outerD / 2 - basinZ2);
  const frontRim = createRoundedBox(outerW, topH, frontRimD, 0.008, MAT.ceramicWhite, { bevel: 0.003, segments: 4 });
  frontRim.position.set(0, deckY, basinZ2 + frontRimD / 2);
  g.add(frontRim);

  // Inner basin bottom slab
  g.add(box(-outerW / 2 + 0.006, outerW / 2 - 0.006, deckY, wellBottomY, basinZ1, basinZ2, MAT.ceramicWhite));

  // Flush side decks and dividers between recessed basins
  const sorted = [...basinCentersX].sort((a, b) => a - b);
  let cursorX = -outerW / 2;
  for (const bx of sorted) {
    const bw = Math.min(basinW, (outerW - 0.08) / sorted.length);
    const x1 = bx - bw / 2;
    const x2 = bx + bw / 2;
    if (x1 > cursorX + 0.004) {
      const strip = createRoundedBox(x1 - cursorX, topH, basinD, 0.006, MAT.ceramicWhite, { bevel: 0.003, segments: 4 });
      strip.position.set((cursorX + x1) / 2, deckY, basinCZ);
      g.add(strip);
    }

    // Recessed basin inner floor contrast + chrome drain + rear overflow
    const innerFloorY = wellBottomY + 0.004;
    g.add(box(x1 + 0.002, x2 - 0.002, wellBottomY, innerFloorY, basinZ1 + 0.002, basinZ2 - 0.002, MAT.marbleLight));
    g.add(cyl(0.022, 0.022, 0.008, 12, bx, innerFloorY + 0.004, basinCZ, MAT.chrome));
    const overflow = cyl(0.014, 0.014, 0.006, 10, bx, h - 0.022, basinZ1 + 0.003, MAT.chrome);
    overflow.rotation.x = Math.PI / 2;
    g.add(overflow);

    // Chrome mixer faucet on rear ledge
    const fz = -outerD / 2 + backRimD * 0.50;
    g.add(cyl(0.020, 0.024, 0.008, 12, bx, h + 0.004, fz, MAT.chrome));
    g.add(cyl(0.015, 0.017, 0.145, 10, bx, h + 0.078, fz, MAT.chrome));
    addStrut(
      g,
      new THREE.Vector3(bx, h + 0.125, fz),
      new THREE.Vector3(bx, h + 0.105, fz + Math.min(0.125, outerD * 0.28)),
      0.009,
      MAT.chrome,
      8
    );
    addStrut(
      g,
      new THREE.Vector3(bx, h + 0.152, fz),
      new THREE.Vector3(bx, h + 0.168, fz + 0.048),
      0.006,
      MAT.chrome,
      6
    );
    cursorX = x2;
  }
  if (outerW / 2 > cursorX + 0.004) {
    const strip = createRoundedBox(outerW / 2 - cursorX, topH, basinD, 0.006, MAT.ceramicWhite, { bevel: 0.003, segments: 4 });
    strip.position.set((cursorX + outerW / 2) / 2, deckY, basinCZ);
    g.add(strip);
  }
}

function addSculptedToiletBowl(
  g: THREE.Group,
  cx: number,
  yBot: number,
  yTop: number,
  cz: number,
  halfW: number,
  halfD: number,
  bowlMat: THREE.Material,
  MAT: MaterialMap
): void {
  const bowlH = Math.max(0.14, yTop - yBot);
  const pts = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(halfW * 0.56, 0),
    new THREE.Vector2(halfW * 0.68, bowlH * 0.26),
    new THREE.Vector2(halfW * 0.88, bowlH * 0.62),
    new THREE.Vector2(halfW * 0.99, bowlH * 0.92),
    new THREE.Vector2(halfW * 0.96, bowlH),
    new THREE.Vector2(0.001, bowlH),
  ];
  const bowlGeom = new THREE.LatheGeometry(pts, 18);
  bowlGeom.scale(1, 1, Math.max(0.8, halfD / Math.max(0.05, halfW)));
  bowlGeom.computeVertexNormals();
  const bowl = new THREE.Mesh(bowlGeom, bowlMat);
  bowl.position.set(cx, yBot, cz);
  bowl.castShadow = true;
  bowl.receiveShadow = true;
  g.add(bowl);

  // Slim seat + lid overhanging slightly with twin silver hinges
  const seatH = Math.min(0.028, bowlH * 0.14);
  const lid = cyl(halfW * 0.98, halfW * 1.00, seatH, 18, cx, yTop + seatH * 0.5 + 0.002, cz, bowlMat);
  lid.scale.set(1, 1, Math.max(0.8, (halfD * 0.98) / Math.max(0.05, halfW)));
  g.add(lid);

  const rim = cyl(halfW * 0.99, halfW * 0.99, 0.012, 18, cx, yTop + 0.006, cz, bowlMat);
  rim.scale.set(1, 1, Math.max(0.8, (halfD * 0.99) / Math.max(0.05, halfW)));
  g.add(rim);

  [-halfW * 0.42, halfW * 0.42].forEach((hx) => {
    const hinge = cyl(0.009, 0.009, 0.026, 8, cx + hx, yTop + seatH + 0.005, cz - halfD * 0.72, MAT.silver);
    hinge.rotation.z = Math.PI / 2;
    g.add(hinge);
  });
}

interface WardrobeDoorSpec {
  frac: number;
  mirror?: boolean;
  handleSide?: 'left' | 'right';
  handleMat?: THREE.Material;
}

interface WardrobeBuildOptions {
  flushFullHeight?: boolean;
  handleHeightFrac?: number;
  handleCenterFrac?: number;
  handleInsetFrac?: number;
}

function addWardrobeCarcassAndDoors(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  doors: WardrobeDoorSpec[],
  primaryMat: THREE.Material,
  MAT: MaterialMap,
  options?: WardrobeBuildOptions
): void {
  const flush = options?.flushFullHeight === true;
  const plinthH = flush ? 0 : Math.min(0.06, h * 0.04);
  const doorThick = Math.min(0.022, Math.max(0.010, d * 0.42));
  const shadowD = Math.min(0.003, Math.max(0.001, d * 0.06));
  const carcassD = Math.max(0.008, d - doorThick - shadowD - 0.002);
  const carcassCZ = -d / 2 + carcassD / 2;
  const carcassFrontZ = carcassCZ + carcassD / 2;

  // Recessed plinth (only when not flush full-height)
  if (plinthH > 0) {
    const plinthFrontZ = Math.max(-d / 2 + 0.012, carcassFrontZ - Math.min(0.025, carcassD * 0.35));
    g.add(box(-w / 2 + 0.015, w / 2 - 0.015, 0, plinthH, -d / 2 + 0.01, plinthFrontZ, MAT.charcoal));
  }

  // Chamfered carcass body
  const bodyH = Math.max(0.20, h - plinthH);
  const body = createRoundedBox(w, bodyH, carcassD, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
  body.position.set(0, plinthH, carcassCZ);
  g.add(body);

  // Dark shadow plane behind detached doors (prevents Z-fighting gaps)
  const shadowMat = flush ? MAT.darkWood : MAT.charcoal;
  g.add(box(-w / 2 + 0.006, w / 2 - 0.006, plinthH + 0.004, h - 0.004, carcassFrontZ, carcassFrontZ + shadowD, shadowMat));

  const gap = flush ? 0.004 : 0.005;
  const doorY = flush ? 0.002 : plinthH + 0.005;
  const doorH = Math.max(0.15, flush ? h - 0.004 : h - plinthH - 0.010);
  const doorCZ = d / 2 - doorThick / 2;
  const handleHeightFrac = options?.handleHeightFrac ?? 0.16;
  const handleCenterFrac = options?.handleCenterFrac ?? 0.48;
  const handleInsetFrac = options?.handleInsetFrac ?? 0.38;
  let cursorX = -w / 2 + gap;
  const totalFrac = doors.reduce((sum, s) => sum + s.frac, 0) || 1;
  const usableW = Math.max(0.10, w - gap * (doors.length + 1));

  doors.forEach((spec) => {
    const dw = Math.max(0.06, (spec.frac / totalFrac) * usableW);
    const cx = cursorX + dw / 2;

    if (spec.mirror) {
      const mPanel = createFramePanel(dw, doorH, doorThick, Math.min(0.018, dw * 0.06), MAT.charcoal, MAT.mirror, {
        recess: Math.min(0.005, doorThick * 0.28),
      });
      mPanel.position.set(cx, doorY + doorH / 2, doorCZ);
      g.add(mPanel);
    } else {
      const dMesh = createRoundedBox(dw, doorH, doorThick, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
      dMesh.position.set(cx, doorY, doorCZ);
      g.add(dMesh);
    }

    if (spec.handleSide) {
      const hx = spec.handleSide === 'left' ? cx - dw * handleInsetFrac : cx + dw * handleInsetFrac;
      const handle = createHandle(0.016, Math.min(0.42, doorH * handleHeightFrac), 0.022, spec.handleMat ?? MAT.blackMetal, {
        style: 'bar',
        orientation: 'vertical',
      });
      handle.position.set(hx, plinthH + bodyH * handleCenterFrac, doorCZ + doorThick / 2);
      g.add(handle);
    }

    cursorX += dw + gap;
  });
}

function addWoodenShutterLeaf(
  g: THREE.Group,
  x1: number,
  x2: number,
  y1: number,
  y2: number,
  z1: number,
  z2: number,
  strapCount: number,
  MAT: MaterialMap
): void {
  const leafW = Math.max(0.08, x2 - x1);
  const leafH = Math.max(0.15, y2 - y1);
  const thick = Math.max(0.016, z2 - z1);
  const planks = Math.max(4, Math.min(8, Math.round(leafW / 0.10)));
  const gap = 0.003;
  const plankW = (leafW - gap * (planks - 1)) / planks;

  // Backing dark seam strip (recessed from outer face)
  g.add(box(x1 + 0.004, x2 - 0.004, y1 + 0.004, y2 - 0.004, z1, z1 + thick * 0.45, MAT.darkWood));

  for (let i = 0; i < planks; i++) {
    const px = x1 + i * (plankW + gap) + plankW / 2;
    const plank = createRoundedBox(plankW, leafH, thick, 0.004, MAT.shutterWood, { bevel: 0.002, segments: 4 });
    plank.position.set(px, y1, (z1 + z2) / 2);
    g.add(plank);
  }

  // Horizontal black iron hinge straps on exterior (+Z) face
  const nStraps = Math.max(2, strapCount);
  for (let i = 0; i < nStraps; i++) {
    const frac = nStraps === 2 ? (i === 0 ? 0.18 : 0.82) : 0.14 + (i / (nStraps - 1)) * 0.72;
    const sy = y1 + leafH * frac;
    g.add(box(x1 + 0.012, x2 - 0.012, sy - 0.016, sy + 0.016, z2 + 0.002, z2 + 0.007, MAT.blackMetal));
  }
}

function addTerracottaStaircase(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  parapetSide: 1 | -1,
  primaryMat: THREE.Material,
  MAT: MaterialMap
): void {
  const paraW = Math.min(0.25, d * 0.14);
  const capH = Math.min(0.052, h * 0.12);
  const overhang = 0.020;

  const pz1 = parapetSide === 1 ? d / 2 - paraW : -d / 2;
  const pz2 = parapetSide === 1 ? d / 2 : -d / 2 + paraW;
  const pcz = (pz1 + pz2) / 2;

  // Rendered parapet wall + chamfered terracotta coping stones
  g.add(box(-w / 2, w / 2, 0, h - capH, pz1, pz2, MAT.wallExt));
  const cap = createRoundedBox(w + overhang * 2, capH, paraW + overhang * 2, 0.008, primaryMat, { bevel: 0.005, segments: 4 });
  cap.position.set(0, h - capH, pcz);
  g.add(cap);

  // 4 steps descending toward -X with rendered risers and bullnose terracotta treads
  const sz1 = parapetSide === 1 ? -d / 2 : -d / 2 + paraW;
  const sz2 = parapetSide === 1 ? d / 2 - paraW : d / 2;
  const stepD = Math.max(0.10, sz2 - sz1);
  const scz = (sz1 + sz2) / 2;
  const steps = 4;
  const sw = w / steps;
  const treadH = Math.min(0.040, h * 0.09);

  for (let i = 0; i < steps; i++) {
    const sh = ((i + 1) / steps) * (h - 0.14);
    const x1 = -w / 2 + i * sw;
    const x2 = x1 + sw;
    const riserH = Math.max(0.02, sh - treadH);
    g.add(box(x1 + 0.008, x2, 0, riserH, sz1, sz2, MAT.wallExt));
    const tread = createRoundedBox(sw + 0.018, treadH, stepD, 0.008, primaryMat, { bevel: 0.005, segments: 4 });
    tread.position.set((x1 + x2) / 2 - 0.006, riserH, scz);
    g.add(tread);
  }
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
    desc: 'Receveur plat chanfreiné, caniveau chromé, paroi vitrée à profilés fins noirs et colonne de douche complète.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const trayH = 0.06;
      // Chamfered flat shower tray + linear drain
      const tray = createRoundedBox(w, trayH, d, 0.016, primaryMat, { bevel: 0.006, segments: 4 });
      g.add(tray);
      g.add(box(-w / 2 + 0.07, -w / 2 + 0.16, trayH - 0.004, trayH + 0.006, -d * 0.30, d * 0.30, MAT.chrome));

      // Fixed glass panel along front (+Z), leaving entry gap
      const glassEnd = w * 0.22;
      g.add(box(-w / 2 + 0.022, glassEnd, trayH, h - 0.022, d / 2 - 0.018, d / 2 - 0.004, MAT.glass));
      // Slim black metal wall channel, top rail & stabilizer bar
      g.add(box(-w / 2, -w / 2 + 0.024, trayH, h, d / 2 - 0.026, d / 2 + 0.004, MAT.blackMetal));
      g.add(box(-w / 2, glassEnd + 0.004, h - 0.024, h, d / 2 - 0.026, d / 2 + 0.004, MAT.blackMetal));
      g.add(box(glassEnd - 0.024, glassEnd + 0.004, h - 0.024, h - 0.002, -d / 2 + 0.004, d / 2 - 0.02, MAT.blackMetal));

      // Full chrome shower column on -X wall facing +X
      addShowerColumn(g, -w / 2 + 0.004, 0, 1, 0, h, MAT.chrome, MAT);
      return g;
    }
  },

  shower_cabin: {
    type: 'shower_cabin',
    name: 'Cabine de douche',
    category: 'sdb',
    defaultDims: { w: 0.90, h: 2.00, d: 0.90 },
    defaultColor: 'ceramicWhite',
    desc: 'Receveur carré chanfreiné, deux parois vitrées à profilés chromés, poignée et colonne de douche.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const trayH = 0.09;
      const tray = createRoundedBox(w, trayH, d, 0.020, primaryMat, { bevel: 0.008, segments: 5 });
      g.add(tray);
      g.add(cyl(0.032, 0.032, 0.008, 12, -w * 0.18, trayH + 0.002, -d * 0.18, MAT.chrome));

      // Glass walls on +Z and +X
      g.add(box(-w / 2 + 0.024, w / 2 - 0.024, trayH, h - 0.026, d / 2 - 0.018, d / 2 - 0.004, MAT.glass));
      g.add(box(w / 2 - 0.018, w / 2 - 0.004, trayH, h - 0.026, -d / 2 + 0.024, d / 2 - 0.024, MAT.glass));

      // Slim chrome framing strips + door pull handle
      g.add(box(-w / 2, w / 2, h - 0.026, h, d / 2 - 0.026, d / 2, MAT.chrome));
      g.add(box(w / 2 - 0.026, w / 2, h - 0.026, h, -d / 2, d / 2, MAT.chrome));
      g.add(box(w / 2 - 0.026, w / 2, trayH, h, d / 2 - 0.026, d / 2, MAT.chrome));
      g.add(box(-w / 2, -w / 2 + 0.024, trayH, h, d / 2 - 0.026, d / 2, MAT.chrome));
      g.add(box(w / 2 - 0.026, w / 2, trayH, h, -d / 2, -d / 2 + 0.024, MAT.chrome));
      const pull = createHandle(0.018, 0.24, 0.026, MAT.chrome, { style: 'bar', orientation: 'vertical' });
      pull.position.set(w * 0.26, h * 0.50, d / 2 - 0.002);
      g.add(pull);

      // Chrome shower column in -X / -Z corner facing +X/+Z
      addShowerColumn(g, -w / 2 + 0.02, -d / 2 + 0.02, 0.707, 0.707, h, MAT.chrome, MAT);
      return g;
    }
  },

  vanity_single: {
    type: 'vanity_single',
    name: 'Meuble simple vasque',
    category: 'sdb',
    defaultDims: { w: 0.80, h: 0.85, d: 0.48 },
    defaultColor: 'lightOak',
    desc: 'Meuble sous-vasque sur pieds carrés fins à patins argentés, plan vasque céramique affleurant creusé (SDD: 1 porte + barre noire; SDB: 2 tiroirs sans poignée).',
    buildMesh(w, h, d, primaryMat, MAT, data) {
      const g = new THREE.Group();
      const legH = 0.18;
      const frameH = 0.028;
      const topH = 0.068;
      const doorThick = 0.020;
      const cabBot = legH + frameH;
      const cabH = Math.max(0.24, h - cabBot - topH);
      const bodyD = Math.max(0.14, d - doorThick - 0.004);
      const bodyCZ = -d / 2 + bodyD / 2;
      const frontZ = bodyCZ + bodyD / 2;

      // 4 slim tapered square wood legs with small silver floor glides
      const lxOff = Math.max(0.05, w / 2 - 0.032);
      const lzBack = -d / 2 + 0.032;
      const lzFront = d / 2 - 0.042;
      [
        [-lxOff, lzBack],
        [lxOff, lzBack],
        [-lxOff, lzFront],
        [lxOff, lzFront],
      ].forEach(([lx, lz]) => {
        g.add(cyl(0.011, 0.012, 0.006, 8, lx, 0.003, lz, MAT.silver));
        const leg = createTaperedLeg(0.018, 0.011, legH - 0.006, primaryMat, { square: true });
        leg.position.set(lx, 0.006, lz);
        g.add(leg);
      });

      // Horizontal wood support apron frame directly under cabinet
      const apron = createRoundedBox(w, frameH, d - 0.004, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
      apron.position.set(0, legH, -0.002);
      g.add(apron);

      // Cabinet carcass recessed behind flush front + subtle darkWood seam plane
      const carcass = createRoundedBox(w, cabH, bodyD, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
      carcass.position.set(0, cabBot, bodyCZ);
      g.add(carcass);
      g.add(box(-w / 2 + 0.008, w / 2 - 0.008, cabBot + 0.004, cabBot + cabH - 0.004, frontZ, frontZ + 0.002, MAT.darkWood));

      const doorCZ = d / 2 - doorThick / 2;
      const frontH = Math.max(0.18, cabH - 0.004);
      if (w <= 0.68) {
        // SDD style (photo): single flush full-height door + horizontal black towel/bar handle near top
        const door = createRoundedBox(w, frontH, doorThick, 0.005, primaryMat, { bevel: 0.002, segments: 4 });
        door.position.set(0, cabBot + 0.001, doorCZ);
        g.add(door);
        const barW = Math.min(0.36, w * 0.60);
        const hnd = createHandle(barW, 0.018, 0.028, MAT.blackMetal, {
          style: 'bar',
          orientation: 'horizontal',
        });
        hnd.position.set(0, h - topH - 0.068, d / 2 - 0.001);
        g.add(hnd);
      } else {
        // SDB style (photo Salle de bain.jpg): 2 flush wood drawers with fine seam, zero protruding black handles
        const gap = 0.005;
        const dh = Math.max(0.08, (frontH - gap) / 2);
        for (let i = 0; i < 2; i++) {
          const dy = cabBot + 0.001 + i * (dh + gap);
          const dr = createRoundedBox(w, dh, doorThick, 0.005, primaryMat, { bevel: 0.002, segments: 4 });
          dr.position.set(0, dy, doorCZ);
          g.add(dr);
        }
      }

      // Thick flush ceramic countertop with recessed rectangular basin + chrome faucet
      addHollowVanityTop(g, w, h, d, topH, [0], Math.min(w - 0.10, w * 0.78), MAT);

      // Wall mirror above (can be disabled via hasMirror: false when paired with a mirror cabinet)
      if (data?.hasMirror !== false) {
        const mw = w * 0.90;
        const mh = 0.70;
        const mPanel = createFramePanel(mw, mh, 0.028, 0.020, MAT.blackMetal, MAT.mirror, { recess: 0.006 });
        mPanel.position.set(0, h + 0.28 + mh / 2, -d / 2 + 0.014);
        g.add(mPanel);
        // Slim LED bar on top of mirror (emissive diffuser only, no THREE.Light)
        g.add(box(-mw * 0.28, mw * 0.28, h + 0.99, h + 1.015, -d / 2 + 0.005, -d / 2 + 0.068, MAT.blackMetal));
        g.add(box(-mw * 0.24, mw * 0.24, h + 0.985, h + 0.992, -d / 2 + 0.032, -d / 2 + 0.062, MAT.ledDiffuser));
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
    desc: 'Meuble double vasque céramique affleurante sur pieds carrés fins, 4 tiroirs détachés et grand miroir LED.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const legH = 0.18;
      const frameH = 0.028;
      const topH = 0.068;
      const doorThick = 0.020;
      const cabBot = legH + frameH;
      const cabH = Math.max(0.24, h - cabBot - topH);
      const bodyD = Math.max(0.14, d - doorThick - 0.004);
      const bodyCZ = -d / 2 + bodyD / 2;
      const frontZ = bodyCZ + bodyD / 2;

      // 4 slim tapered square wood legs with small silver floor glides
      const lxOff = Math.max(0.06, w / 2 - 0.036);
      const lzBack = -d / 2 + 0.032;
      const lzFront = d / 2 - 0.042;
      [
        [-lxOff, lzBack],
        [lxOff, lzBack],
        [-lxOff, lzFront],
        [lxOff, lzFront],
      ].forEach(([lx, lz]) => {
        g.add(cyl(0.011, 0.012, 0.006, 8, lx, 0.003, lz, MAT.silver));
        const leg = createTaperedLeg(0.018, 0.011, legH - 0.006, primaryMat, { square: true });
        leg.position.set(lx, 0.006, lz);
        g.add(leg);
      });

      // Horizontal wood support apron frame directly under cabinet
      const apron = createRoundedBox(w, frameH, d - 0.004, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
      apron.position.set(0, legH, -0.002);
      g.add(apron);

      // Cabinet carcass + subtle darkWood seam plane
      const carcass = createRoundedBox(w, cabH, bodyD, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
      carcass.position.set(0, cabBot, bodyCZ);
      g.add(carcass);
      g.add(box(-w / 2 + 0.008, w / 2 - 0.008, cabBot + 0.004, cabBot + cabH - 0.004, frontZ, frontZ + 0.002, MAT.darkWood));

      // 2 columns × 2 flush chamfered drawers
      const gap = 0.005;
      const dw = Math.max(0.18, (w - gap) / 2);
      const dh = Math.max(0.08, (cabH - gap - 0.004) / 2);
      const drawerCZ = d / 2 - doorThick / 2;
      [-1, 1].forEach((side) => {
        const cx = side * (dw / 2 + gap / 2);
        for (let i = 0; i < 2; i++) {
          const dy = cabBot + 0.001 + i * (dh + gap);
          const dr = createRoundedBox(dw, dh, doorThick, 0.005, primaryMat, { bevel: 0.002, segments: 4 });
          dr.position.set(cx, dy, drawerCZ);
          g.add(dr);
        }
      });

      // Thick flush double ceramic basin top + 2 chrome faucets
      addHollowVanityTop(g, w, h, d, topH, [-w * 0.26, w * 0.26], Math.min(0.46, w * 0.38), MAT);

      // Large framed wall mirror + 2 slim LED bars
      const mw = w * 0.92;
      const mh = 0.70;
      const mPanel = createFramePanel(mw, mh, 0.028, 0.022, MAT.blackMetal, MAT.mirror, { recess: 0.006 });
      mPanel.position.set(0, h + 0.28 + mh / 2, -d / 2 + 0.014);
      g.add(mPanel);
      [-w * 0.26, w * 0.26].forEach((lx) => {
        g.add(box(lx - 0.14, lx + 0.14, h + 0.99, h + 1.015, -d / 2 + 0.005, -d / 2 + 0.068, MAT.blackMetal));
        g.add(box(lx - 0.12, lx + 0.12, h + 0.985, h + 0.992, -d / 2 + 0.032, -d / 2 + 0.062, MAT.ledDiffuser));
      });
      return g;
    }
  },

  bath_column: {
    type: 'bath_column',
    name: 'Colonne rangement SDB',
    category: 'sdb',
    defaultDims: { w: 0.40, h: 1.80, d: 0.35 },
    defaultColor: 'lightOak',
    desc: 'Colonne haute étroite sur pieds fuselés avec 2 portes détachées et poignées noires.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const legH = 0.08;
      const doorThick = 0.020;
      const cabH = Math.max(0.40, h - legH);
      const bodyD = Math.max(0.12, d - doorThick - 0.004);
      const bodyCZ = -d / 2 + bodyD / 2;
      const frontZ = bodyCZ + bodyD / 2;

      [
        [-w / 2 + 0.045, -d / 2 + 0.045],
        [w / 2 - 0.045, -d / 2 + 0.045],
        [-w / 2 + 0.045, d / 2 - 0.055],
        [w / 2 - 0.045, d / 2 - 0.055],
      ].forEach(([lx, lz]) => {
        const leg = createTaperedLeg(0.020, 0.014, legH, MAT.darkWood, { segments: 8 });
        leg.position.set(lx, 0, lz);
        g.add(leg);
      });

      const carcass = createRoundedBox(w, cabH, bodyD, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
      carcass.position.set(0, legH, bodyCZ);
      g.add(carcass);
      g.add(box(-w / 2 + 0.012, w / 2 - 0.012, legH + 0.008, h - 0.008, frontZ, frontZ + 0.003, MAT.charcoal));

      const gap = 0.005;
      const dw = Math.max(0.10, w - gap * 2);
      const dh = Math.max(0.15, (cabH - gap * 3) / 2);
      const doorCZ = d / 2 - doorThick / 2;
      for (let i = 0; i < 2; i++) {
        const dy = legH + gap + i * (dh + gap);
        const dr = createRoundedBox(dw, dh, doorThick, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        dr.position.set(0, dy, doorCZ);
        g.add(dr);
        const hnd = createHandle(0.016, Math.min(0.18, dh * 0.24), 0.020, MAT.blackMetal, {
          style: 'bar',
          orientation: 'vertical',
        });
        hnd.position.set(w * 0.30, i === 0 ? dy + dh - 0.14 : dy + 0.14, d / 2 - 0.001);
        g.add(hnd);
      }
      return g;
    }
  },

  towel_warmer: {
    type: 'towel_warmer',
    name: 'Sèche-serviettes',
    category: 'sdb',
    defaultDims: { w: 0.50, h: 1.20, d: 0.10 },
    defaultColor: 'ceramicWhite',
    desc: 'Radiateur sèche-serviettes tubulaire mural à 3 groupes de barreaux ronds et vanne thermostatique chromée.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const yMin = 0.25;
      const colR = Math.min(0.018, w * 0.045, d * 0.22);
      const colX = w / 2 - colR - 0.006;
      const colZ = Math.min(0, -d / 2 + colR + 0.026);
      const barR = Math.min(0.010, colR * 0.62);

      // 4 wall mounting brackets
      [-colX, colX].forEach((bx) => {
        [yMin + h * 0.16, yMin + h * 0.84].forEach((by) => {
          const br = cyl(0.010, 0.010, Math.max(0.025, colZ - (-d / 2)), 8, bx, by, (-d / 2 + colZ) / 2, MAT.silver);
          br.rotation.x = Math.PI / 2;
          g.add(br);
        });
      });

      // 2 vertical tubular collectors
      [-colX, colX].forEach((cx) => {
        g.add(cyl(colR, colR, h, 10, cx, yMin + h / 2, colZ, primaryMat));
        g.add(cyl(colR * 1.05, colR * 1.05, 0.012, 10, cx, yMin + h + 0.004, colZ, primaryMat));
      });

      // 12 horizontal round rungs arranged in 3 airy towel-hanging groups
      const barZ = colZ + colR * 0.85;
      const groups = [
        [0.08, 0.15, 0.22, 0.29],
        [0.42, 0.49, 0.56, 0.63],
        [0.75, 0.82, 0.89, 0.94],
      ];
      for (const grp of groups) {
        for (const frac of grp) {
          const by = yMin + h * frac;
          const rung = cyl(barR, barR, colX * 2, 8, 0, by, barZ, primaryMat);
          rung.rotation.z = Math.PI / 2;
          g.add(rung);
        }
      }

      // Chrome air bleed valve (top) & bottom thermostatic valve
      g.add(cyl(0.009, 0.009, 0.024, 8, colX, yMin + h + 0.016, colZ, MAT.chrome));
      const valve = cyl(0.013, 0.013, 0.036, 8, colX, yMin - 0.018, colZ, MAT.chrome);
      g.add(valve);
      const knob = cyl(0.011, 0.011, 0.026, 8, colX - 0.018, yMin - 0.022, colZ + 0.012, MAT.chrome);
      knob.rotation.z = Math.PI / 2;
      g.add(knob);
      return g;
    }
  },

  washing_machine: {
    type: 'washing_machine',
    name: 'Lave-linge / Sèche-linge',
    category: 'sdb',
    defaultDims: { w: 0.60, h: 0.85, d: 0.60 },
    defaultColor: 'ceramicWhite',
    desc: 'Machine à laver standard 60×60 chanfreinée avec bandeau de commande, bac lessive et hublot sculpté.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const footH = 0.022;
      const topT = 0.026;
      const bodyH = Math.max(0.25, h - footH - topT);

      // 4 adjustable dark feet
      [
        [-w / 2 + 0.06, -d / 2 + 0.06],
        [w / 2 - 0.06, -d / 2 + 0.06],
        [-w / 2 + 0.06, d / 2 - 0.06],
        [w / 2 - 0.06, d / 2 - 0.06],
      ].forEach(([lx, lz]) => {
        g.add(cyl(0.022, 0.024, footH, 8, lx, footH / 2, lz, MAT.charcoal));
      });

      // Chamfered body & beveled top lid
      const body = createRoundedBox(w - 0.008, bodyH, d - 0.012, 0.018, primaryMat, { bevel: 0.006, segments: 5 });
      body.position.set(0, footH, -0.004);
      g.add(body);
      const topLid = createRoundedBox(w, topT, d, 0.014, primaryMat, { bevel: 0.005, segments: 5 });
      topLid.position.set(0, h - topT, 0);
      g.add(topLid);

      // Control panel fascia (detergent drawer, central dial, dark display)
      const fasciaY1 = h - topT - 0.12;
      const fasciaY2 = h - topT - 0.012;
      const fasciaCY = (fasciaY1 + fasciaY2) / 2;
      const fz = d / 2 - 0.008;
      g.add(box(-w / 2 + 0.022, w / 2 - 0.022, fasciaY1, fasciaY2, fz, fz + 0.006, MAT.rearFurniture));
      // Detergent drawer seam on left
      g.add(box(-w / 2 + 0.036, -w * 0.16, fasciaY1 + 0.018, fasciaY2 - 0.018, fz + 0.006, fz + 0.011, primaryMat));
      // Rotary selector dial
      const dial = cyl(0.028, 0.030, 0.020, 14, 0, fasciaCY, fz + 0.014, MAT.charcoal);
      dial.rotation.x = Math.PI / 2;
      g.add(dial);
      const dialCap = cyl(0.020, 0.020, 0.006, 12, 0, fasciaCY, fz + 0.024, MAT.chrome);
      dialCap.rotation.x = Math.PI / 2;
      g.add(dialCap);
      // Display strip on right
      g.add(box(w * 0.14, w / 2 - 0.04, fasciaCY - 0.022, fasciaCY + 0.022, fz + 0.006, fz + 0.012, MAT.blackMetal));

      // Sculpted porthole door ring + recessed dark drum + glass dome + handle
      const doorR = Math.min(w, h) * 0.28;
      const doorY = footH + bodyH * 0.44;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(doorR, 0.024, 8, 22), MAT.charcoal);
      ring.position.set(0, doorY, fz + 0.016);
      ring.castShadow = true;
      g.add(ring);

      const drum = cyl(doorR * 0.90, doorR * 0.90, 0.014, 18, 0, doorY, fz + 0.004, MAT.blackMetal);
      drum.rotation.x = Math.PI / 2;
      g.add(drum);

      const glassDome = new THREE.Mesh(new THREE.SphereGeometry(doorR * 0.88, 16, 10), MAT.glass);
      glassDome.scale.set(1, 1, 0.24);
      glassDome.position.set(0, doorY, fz + 0.014);
      g.add(glassDome);

      g.add(box(doorR - 0.024, doorR + 0.018, doorY - 0.036, doorY + 0.036, fz + 0.026, fz + 0.042, MAT.silver));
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
    desc: 'WC classique au sol avec réservoir chanfreiné, bouton double chasse chromé, cuvette galbée et abattant.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const cisternD = Math.min(0.19, d * 0.30);
      const cisternY = Math.min(0.38, h * 0.48);
      const cisternH = Math.max(0.24, h - cisternY - 0.028);
      const cisternCZ = -d / 2 + cisternD / 2;

      // Chamfered cistern + overhanging beveled lid + chrome dual-flush button
      const cistern = createRoundedBox(w - 0.02, cisternH, cisternD, 0.022, primaryMat, { bevel: 0.008, segments: 5 });
      cistern.position.set(0, cisternY, cisternCZ);
      g.add(cistern);
      const lid = createRoundedBox(w, 0.030, cisternD + 0.014, 0.020, primaryMat, { bevel: 0.006, segments: 5 });
      lid.position.set(0, h - 0.030, cisternCZ + 0.004);
      g.add(lid);
      g.add(cyl(0.024, 0.024, 0.014, 12, 0, h + 0.005, cisternCZ + 0.004, MAT.chrome));
      g.add(box(-0.002, 0.002, h + 0.011, h + 0.014, cisternCZ - 0.016, cisternCZ + 0.024, MAT.silver));

      // Pedestal foot connecting cistern to bowl
      const foot = createRoundedBox(w * 0.56, 0.24, d * 0.62, 0.04, primaryMat, { bevel: 0.010, segments: 5 });
      foot.position.set(0, 0, -d * 0.05);
      g.add(foot);

      // Sculpted oval bowl & seat/lid with hinges
      addSculptedToiletBowl(g, 0, 0.14, Math.min(0.41, h * 0.54), d * 0.14, w * 0.46, d * 0.34, primaryMat, MAT);
      return g;
    }
  },

  wc_wall: {
    type: 'wc_wall',
    name: 'WC suspendu + bâti',
    category: 'wc',
    defaultDims: { w: 0.50, h: 1.15, d: 0.68 },
    defaultColor: 'wcGeoBlue',
    desc: 'Bâti-support carrelé géométrique, tablette bois chanfreinée, plaque double chasse chromée et cuvette suspendue galbée.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const boxD = Math.min(0.20, d * 0.32);
      const topT = 0.032;
      const frontZ = -d / 2 + boxD;

      // Tiled concealed frame box + chamfered oak shelf
      g.add(box(-w / 2, w / 2, 0, h - topT, -d / 2, frontZ, primaryMat));
      const shelf = createRoundedBox(w + 0.01, topT, boxD + 0.016, 0.008, MAT.lightOak, { bevel: 0.004, segments: 4 });
      shelf.position.set(0, h - topT, -d / 2 + (boxD + 0.016) / 2);
      g.add(shelf);

      // Dual-flush satin silver plate — flat and vertical against the concealed cistern wall
      const plateCY = h - 0.19;
      const plateW = 0.22;
      const plateH = 0.145;
      const plateD = 0.006;
      const plate = box(-plateW / 2, plateW / 2, plateCY - plateH / 2, plateCY + plateH / 2, frontZ, frontZ + plateD, MAT.silver);
      g.add(plate);
      // Subtle near-flush dual button outlines & buttons (large left, small right) in lower half
      g.add(box(-0.054, -0.004, plateCY - 0.044, plateCY - 0.002, frontZ + plateD, frontZ + plateD + 0.001, MAT.charcoal));
      g.add(box(-0.051, -0.007, plateCY - 0.041, plateCY - 0.005, frontZ + plateD + 0.001, frontZ + plateD + 0.0025, MAT.rearFurniture));
      g.add(box(0.006, 0.046, plateCY - 0.044, plateCY - 0.002, frontZ + plateD, frontZ + plateD + 0.001, MAT.charcoal));
      g.add(box(0.009, 0.043, plateCY - 0.041, plateCY - 0.005, frontZ + plateD + 0.001, frontZ + plateD + 0.0025, MAT.rearFurniture));

      // Suspended sculpted ceramic bowl + lid + chrome hinges
      addSculptedToiletBowl(g, 0, 0.16, 0.41, -d / 2 + boxD + d * 0.34, Math.min(0.18, w * 0.38), d * 0.33, MAT.ceramicWhite, MAT);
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
    desc: 'Placard mural compact à 2 portes détachées et poignées noires à placer au-dessus des WC.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const baseY = 1.25;
      const doorThick = 0.018;
      const bodyD = Math.max(0.08, d - doorThick - 0.004);
      const bodyCZ = -d / 2 + bodyD / 2;
      const frontZ = bodyCZ + bodyD / 2;

      const carcass = createRoundedBox(w, h, bodyD, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
      carcass.position.set(0, baseY, bodyCZ);
      g.add(carcass);
      g.add(box(-w / 2 + 0.012, w / 2 - 0.012, baseY + 0.008, baseY + h - 0.008, frontZ, frontZ + 0.003, MAT.charcoal));

      const gap = 0.005;
      const dw = Math.max(0.10, (w - gap * 3) / 2);
      const dh = Math.max(0.15, h - gap * 2);
      const doorCZ = d / 2 - doorThick / 2;
      [-1, 1].forEach((side) => {
        const cx = side * (dw / 2 + gap / 2);
        const dr = createRoundedBox(dw, dh, doorThick, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        dr.position.set(cx, baseY + gap, doorCZ);
        g.add(dr);
        const hnd = createHandle(0.014, Math.min(0.14, dh * 0.25), 0.018, MAT.blackMetal, {
          style: 'bar',
          orientation: 'vertical',
        });
        hnd.position.set(cx - side * (dw * 0.34), baseY + h * 0.30, d / 2 - 0.001);
        g.add(hnd);
      });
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
    desc: 'Lit double (140/160/180 cm modifiable) avec tête de lit bois encadrée métal noir, matelas bombé, couette souple et 2 oreillers galbés.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const legH = Math.min(0.10, h * 0.14);
      const frameH = Math.min(0.22, h * 0.24);
      const frameTop = legH + frameH;
      const matH = Math.min(0.19, h * 0.22);
      const matTop = frameTop + matH;
      const headD = Math.min(0.065, d * 0.045);

      // 4 tapered dark wood legs
      [
        [-w / 2 + 0.07, -d / 2 + 0.07],
        [w / 2 - 0.07, -d / 2 + 0.07],
        [-w / 2 + 0.07, d / 2 - 0.07],
        [w / 2 - 0.07, d / 2 - 0.07],
      ].forEach(([lx, lz]) => {
        const leg = createTaperedLeg(0.032, 0.022, legH, MAT.darkWood, { segments: 8 });
        leg.position.set(lx, 0, lz);
        g.add(leg);
      });

      // Chamfered oak bed frame
      const frame = createRoundedBox(w - 0.01, frameH, d - headD * 0.35, 0.018, MAT.lightOak, { bevel: 0.006, segments: 5 });
      frame.position.set(0, legH, headD * 0.17);
      g.add(frame);

      // Headboard: black metal frame with recessed mediumOak panel + horizontal seam + 2 rivets (photo Chambre parentale 2)
      const headH = Math.max(0.32, h - 0.22);
      const headPanel = createFramePanel(w, headH, headD, 0.026, MAT.blackMetal, MAT.mediumOak, { recess: 0.008 });
      headPanel.position.set(0, 0.22 + headH / 2, -d / 2 + headD / 2);
      g.add(headPanel);
      // Subtle seam + rivets inside oak panel
      g.add(box(-w / 2 + 0.035, w / 2 - 0.035, 0.22 + headH * 0.50, 0.22 + headH * 0.506, -d / 2 + headD - 0.009, -d / 2 + headD - 0.005, MAT.darkWood));
      [-w * 0.28, w * 0.28].forEach((rx) => {
        const rivet = cyl(0.009, 0.009, 0.008, 8, rx, 0.22 + headH * 0.68, -d / 2 + headD - 0.006, MAT.blackMetal);
        rivet.rotation.x = Math.PI / 2;
        g.add(rivet);
      });

      // Plump mattress
      const matD = Math.max(0.40, d - headD - 0.05);
      const matCZ = -d / 2 + headD + 0.01 + matD / 2;
      const mattress = createCushion(w - 0.05, matH, matD, MAT.ceramicWhite, { segsW: 10, segsH: 8 });
      mattress.position.set(0, frameTop - 0.01, matCZ);
      g.add(mattress);

      // Soft draped duvet covering lower 68% of bed
      const duvetD = Math.max(0.35, d * 0.68);
      const duvetCZ = d / 2 - duvetD / 2;
      const duvetH = matH + 0.085;
      const duvet = createCushion(w, duvetH, duvetD, primaryMat, { segsW: 10, segsH: 8 });
      duvet.position.set(0, frameTop - 0.025, duvetCZ);
      g.add(duvet);

      // Folded white sheet cuff at duvet head edge
      const cuff = createCushion(w - 0.04, 0.055, Math.min(0.18, d * 0.10), MAT.ceramicWhite, { segsW: 10, segsH: 6 });
      cuff.position.set(0, matTop - 0.02, duvetCZ - duvetD / 2 + 0.05);
      g.add(cuff);

      // 2 plump pillows resting cleanly on the mattress
      const pw = Math.min(0.62, w * 0.40);
      const pd = Math.min(0.36, d * 0.20);
      [-w * 0.23, w * 0.23].forEach((px, idx) => {
        const pillow = createPillowMesh(pw, 0.13, pd, MAT.ceramicWhite);
        pillow.position.set(px, matTop - 0.035, -d / 2 + headD + pd * 0.56);
        pillow.rotation.set(0.12, idx === 0 ? 0.04 : -0.04, 0);
        g.add(pillow);
      });

      return g;
    }
  },

  bed_single: {
    type: 'bed_single',
    name: 'Lit simple',
    category: 'chambres',
    defaultDims: { w: 0.90, h: 0.85, d: 1.90 },
    defaultColor: 'fabricBlue',
    desc: 'Lit simple 90×190 en bois avec tête de lit à lattes, matelas bombé, couette souple et oreiller galbé.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const postR = Math.min(0.028, w * 0.04);
      const frameY = Math.min(0.14, h * 0.18);
      const frameH = Math.min(0.16, h * 0.20);
      const frameTop = frameY + frameH;
      const matH = Math.min(0.16, h * 0.22);
      const matTop = frameTop + matH;
      const footPostH = Math.min(0.56, h * 0.68);

      // 4 rounded wooden corner posts (headboard taller, footboard medium)
      const headZ = -d / 2 + postR;
      const footZ = d / 2 - postR;
      [-w / 2 + postR, w / 2 - postR].forEach((px) => {
        const hPost = createTaperedLeg(postR, postR * 0.9, h - 0.02, MAT.lightOak, { segments: 8 });
        hPost.position.set(px, 0, headZ);
        g.add(hPost);
        const hCap = new THREE.Mesh(new THREE.SphereGeometry(postR * 1.12, 8, 6), MAT.lightOak);
        hCap.position.set(px, h - 0.02, headZ);
        hCap.castShadow = true;
        g.add(hCap);

        const fPost = createTaperedLeg(postR, postR * 0.9, footPostH, MAT.lightOak, { segments: 8 });
        fPost.position.set(px, 0, footZ);
        g.add(fPost);
        const fCap = new THREE.Mesh(new THREE.SphereGeometry(postR * 1.12, 8, 6), MAT.lightOak);
        fCap.position.set(px, footPostH, footZ);
        fCap.castShadow = true;
        g.add(fCap);
      });

      // Chamfered wooden rails / frame
      const frame = createRoundedBox(w - 0.01, frameH, d - postR * 2, 0.014, MAT.lightOak, { bevel: 0.005, segments: 5 });
      frame.position.set(0, frameY, 0);
      g.add(frame);

      // Headboard 2 horizontal slats + footboard crossbar
      const slatW = Math.max(0.20, w - postR * 2);
      const hSlat1 = createRoundedBox(slatW, 0.09, 0.032, 0.008, MAT.lightOak, { bevel: 0.003, segments: 4 });
      hSlat1.position.set(0, h - 0.14, headZ);
      g.add(hSlat1);
      const hSlat2 = createRoundedBox(slatW, 0.08, 0.028, 0.008, MAT.lightOak, { bevel: 0.003, segments: 4 });
      hSlat2.position.set(0, Math.max(frameTop + 0.04, h - 0.30), headZ);
      g.add(hSlat2);

      const fBar = createRoundedBox(slatW, 0.06, 0.030, 0.008, MAT.lightOak, { bevel: 0.003, segments: 4 });
      fBar.position.set(0, footPostH - 0.08, footZ);
      g.add(fBar);

      // Plump mattress
      const matD = Math.max(0.35, d - postR * 4 - 0.02);
      const mattress = createCushion(w - 0.06, matH, matD, MAT.ceramicWhite, { segsW: 10, segsH: 8 });
      mattress.position.set(0, frameTop - 0.01, 0);
      g.add(mattress);

      // Soft draped duvet
      const duvetD = Math.max(0.35, d * 0.66);
      const duvetCZ = footZ - postR - duvetD / 2;
      const duvet = createCushion(w - 0.02, matH + 0.075, duvetD, primaryMat, { segsW: 10, segsH: 8 });
      duvet.position.set(0, frameTop - 0.015, duvetCZ);
      g.add(duvet);

      // Single plump pillow
      const pw = Math.min(0.60, w * 0.68);
      const pd = Math.min(0.34, d * 0.19);
      const pillow = createPillowMesh(pw, 0.125, pd, MAT.ceramicWhite);
      pillow.position.set(0, matTop - 0.035, headZ + postR + pd * 0.56);
      pillow.rotation.x = 0.12;
      g.add(pillow);

      return g;
    }
  },

  nightstand: {
    type: 'nightstand',
    name: 'Table de chevet',
    category: 'chambres',
    defaultDims: { w: 0.42, h: 0.52, d: 0.38 },
    defaultColor: 'lightOak',
    desc: 'Chevet scandinave bois sur pieds fuselés, 2 tiroirs détachés (bleu canard & gris) et lampe de chevet.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const legH = Math.min(0.16, h * 0.32);
      const cabH = Math.max(0.18, h - legH);
      const doorThick = 0.020;
      const bodyD = Math.max(0.12, d - doorThick - 0.004);
      const bodyCZ = -d / 2 + bodyD / 2;
      const frontZ = bodyCZ + bodyD / 2;
      const offX = Math.max(0.06, w / 2 - 0.045);
      const offZ = Math.max(0.05, d / 2 - 0.055);
      const up = new THREE.Vector3(0, 1, 0);

      // 4 slightly splayed tapered Scandinavian legs
      [
        [-offX, -offZ, -0.018, -0.018],
        [offX, -offZ, 0.018, -0.018],
        [-offX, offZ, -0.018, 0.018],
        [offX, offZ, 0.018, 0.018],
      ].forEach(([lx, lz, dx, dz]) => {
        const topPt = new THREE.Vector3(lx, legH + 0.008, lz);
        const botPt = new THREE.Vector3(lx + dx, 0, lz + dz);
        const dir = new THREE.Vector3().subVectors(topPt, botPt);
        const mid = new THREE.Vector3().addVectors(topPt, botPt).multiplyScalar(0.5);
        const leg = createTaperedLeg(0.018, 0.012, dir.length(), primaryMat, { segments: 8, centeredY: true });
        leg.position.copy(mid);
        leg.quaternion.setFromUnitVectors(up, dir.normalize());
        g.add(leg);
      });

      // Chamfered wood cabinet shell recessed behind drawers
      const body = createRoundedBox(w, cabH, bodyD, 0.010, primaryMat, { bevel: 0.004, segments: 4 });
      body.position.set(0, legH, bodyCZ);
      g.add(body);
      // Dark shadow recess behind drawers
      g.add(box(-w / 2 + 0.014, w / 2 - 0.014, legH + 0.014, h - 0.014, frontZ, frontZ + 0.003, MAT.charcoal));

      // 2 detached chamfered drawers (top teal, bottom gray) + lip handles
      const inset = 0.016;
      const gap = 0.006;
      const drawerW = Math.max(0.10, w - inset * 2);
      const drawerH = Math.max(0.06, (cabH - inset * 2 - gap) / 2);
      const drawerCZ = d / 2 - doorThick / 2;

      const topDrawer = createRoundedBox(drawerW, drawerH, doorThick, 0.006, MAT.teal, { bevel: 0.003, segments: 4 });
      topDrawer.position.set(0, legH + inset + drawerH + gap, drawerCZ);
      g.add(topDrawer);
      const topHnd = createHandle(Math.min(0.09, drawerW * 0.28), 0.014, 0.016, primaryMat, { style: 'lip' });
      topHnd.position.set(0, legH + inset + drawerH * 1.88 + gap, d / 2 - 0.002);
      g.add(topHnd);

      const botDrawer = createRoundedBox(drawerW, drawerH, doorThick, 0.006, MAT.sofaGray, { bevel: 0.003, segments: 4 });
      botDrawer.position.set(0, legH + inset, drawerCZ);
      g.add(botDrawer);
      const botHnd = createHandle(Math.min(0.09, drawerW * 0.28), 0.014, 0.016, primaryMat, { style: 'lip' });
      botHnd.position.set(0, legH + inset + drawerH * 0.88, d / 2 - 0.002);
      g.add(botHnd);

      // Bedside lamp (turned wood + ceramic base + tapered cream shade)
      const lampPts = [
        new THREE.Vector2(0.001, 0),
        new THREE.Vector2(0.056, 0),
        new THREE.Vector2(0.052, 0.055),
        new THREE.Vector2(0.036, 0.12),
        new THREE.Vector2(0.018, 0.14),
        new THREE.Vector2(0.001, 0.14),
      ];
      const lampBase = new THREE.Mesh(new THREE.LatheGeometry(lampPts, 10), MAT.lightOak);
      lampBase.position.set(0, h, -0.02);
      lampBase.castShadow = true;
      g.add(lampBase);
      g.add(cyl(0.058, 0.102, 0.125, 12, 0, h + 0.195, -0.02, MAT.wallInt));

      return g;
    }
  },

  wardrobe: {
    type: 'wardrobe',
    name: 'Armoire / Dressing',
    category: 'chambres',
    defaultDims: { w: 1.60, h: 2.10, d: 0.58 },
    defaultColor: 'lightOak',
    desc: 'Grande armoire à portes battantes détachées, plinthe en retrait et longues poignées noires.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const count = Math.max(2, Math.round(w / 0.55));
      const doors: WardrobeDoorSpec[] = [];
      for (let i = 0; i < count; i++) {
        const pairLeft = i % 2 === 0;
        doors.push({
          frac: 1,
          handleSide: pairLeft ? 'right' : 'left',
          handleMat: MAT.blackMetal,
        });
      }
      addWardrobeCarcassAndDoors(g, w, h, d, doors, primaryMat, MAT);
      return g;
    }
  },

  wardrobe_mirror: {
    type: 'wardrobe_mirror',
    name: 'Armoire gris brillant + miroir',
    category: 'chambres',
    defaultDims: { w: 1.95, h: 2.15, d: 0.58 },
    defaultColor: 'wardrobeGlossGray',
    desc: 'Grande armoire gris brillant 3 portes détachées avec porte miroir centrale.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      addWardrobeCarcassAndDoors(
        g,
        w,
        h,
        d,
        [
          { frac: 0.34, handleSide: 'right', handleMat: MAT.silver },
          { frac: 0.32, mirror: true },
          { frac: 0.34, handleSide: 'left', handleMat: MAT.silver },
        ],
        primaryMat,
        MAT
      );
      return g;
    }
  },

  kallax_2x2: {
    type: 'kallax_2x2',
    name: 'Étagère Kallax 2×2',
    category: 'chambres',
    defaultDims: { w: 0.78, h: 0.78, d: 0.40 },
    defaultColor: 'lightOak',
    desc: 'Meuble ajouré 2×2 chêne clair avec 2 bacs blancs arrondis en bas et livres en haut.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const outerT = Math.min(0.036, w * 0.06, h * 0.06);
      const innerT = 0.018;
      const innerW = Math.max(0.16, w - outerT * 2);
      const innerH = Math.max(0.16, h - outerT * 2);
      const cellW = (innerW - innerT) / 2;
      const cellH = (innerH - innerT) / 2;

      // Outer chamfered frame (4 panels)
      const top = createRoundedBox(w, outerT, d, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
      top.position.set(0, h - outerT, 0);
      g.add(top);
      const bot = createRoundedBox(w, outerT, d, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
      g.add(bot);
      g.add(box(-w / 2, -w / 2 + outerT, outerT, h - outerT, -d / 2, d / 2, primaryMat));
      g.add(box(w / 2 - outerT, w / 2, outerT, h - outerT, -d / 2, d / 2, primaryMat));

      // Cross dividers
      const midY = outerT + cellH;
      g.add(box(-innerW / 2, innerW / 2, midY, midY + innerT, -d / 2 + 0.004, d / 2 - 0.004, primaryMat));
      g.add(box(-innerT / 2, innerT / 2, outerT, h - outerT, -d / 2 + 0.004, d / 2 - 0.004, primaryMat));

      // 2 rounded white storage boxes in bottom row with dark grip cutouts
      [-1, 1].forEach((side) => {
        const cx = side * (cellW / 2 + innerT / 2);
        const bw = Math.max(0.08, cellW - 0.022);
        const bh = Math.max(0.08, cellH - 0.022);
        const bin = createRoundedBox(bw, bh, Math.max(0.10, d - 0.04), 0.016, MAT.ceramicWhite, { bevel: 0.005, segments: 4 });
        bin.position.set(cx, outerT + 0.004, 0.004);
        g.add(bin);
        g.add(box(cx - 0.036, cx + 0.036, outerT + bh * 0.72, outerT + bh * 0.84, d / 2 - 0.018, d / 2 - 0.010, MAT.charcoal));
      });

      // Row of books in top right cell using shared BOOK_MATS
      let bx = innerT / 2 + 0.024;
      const bEnd = w / 2 - outerT - 0.024;
      let idx = 0;
      while (bx < bEnd - 0.028) {
        const bw = 0.024 + (idx % 3) * 0.009;
        if (bx + bw > bEnd) break;
        const bh = Math.min(cellH - 0.035, 0.18 + (idx % 3) * 0.03);
        g.add(box(bx, bx + bw - 0.003, midY + innerT + 0.002, midY + innerT + 0.002 + bh, -d * 0.28, d * 0.28, BOOK_MATS[idx % BOOK_MATS.length]));
        bx += bw + 0.003;
        idx++;
      }
      return g;
    }
  },

  desk_kids: {
    type: 'desk_kids',
    name: 'Bureau enfant bois & blanc',
    category: 'chambres',
    defaultDims: { w: 1.22, h: 0.75, d: 0.56 },
    defaultColor: 'lightOak',
    desc: 'Bureau chêne clair chanfreiné avec tiroir blanc détaché et 4 pieds fuselés blancs.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const topT = Math.min(0.034, h * 0.06);
      const apronH = Math.min(0.105, h * 0.16);
      const legH = Math.max(0.20, h - topT - apronH);
      const offX = Math.max(0.08, w / 2 - 0.055);
      const offZ = Math.max(0.06, d / 2 - 0.055);
      const up = new THREE.Vector3(0, 1, 0);

      // 4 tapered splayed white legs
      [
        [-offX, -offZ, -0.022, -0.015],
        [offX, -offZ, 0.022, -0.015],
        [-offX, offZ, -0.022, 0.015],
        [offX, offZ, 0.022, 0.015],
      ].forEach(([lx, lz, dx, dz]) => {
        const topPt = new THREE.Vector3(lx, legH + 0.01, lz);
        const botPt = new THREE.Vector3(lx + dx, 0, lz + dz);
        const dir = new THREE.Vector3().subVectors(topPt, botPt);
        const mid = new THREE.Vector3().addVectors(topPt, botPt).multiplyScalar(0.5);
        const leg = createTaperedLeg(0.020, 0.013, dir.length(), MAT.ceramicWhite, { segments: 8, centeredY: true });
        leg.position.copy(mid);
        leg.quaternion.setFromUnitVectors(up, dir.normalize());
        g.add(leg);
      });

      // Chamfered wood apron + recessed front
      const apron = createRoundedBox(w - 0.04, apronH, d - 0.05, 0.010, primaryMat, { bevel: 0.004, segments: 4 });
      apron.position.set(0, legH, -0.01);
      g.add(apron);

      // Detached white drawer front + silver lip handle
      const dw = Math.min(w * 0.56, w - 0.14);
      const dh = Math.max(0.05, apronH - 0.018);
      const drawer = createRoundedBox(dw, dh, 0.020, 0.006, MAT.ceramicWhite, { bevel: 0.003, segments: 4 });
      drawer.position.set(0, legH + 0.009, d / 2 - 0.024);
      g.add(drawer);
      const hnd = createHandle(Math.min(0.11, dw * 0.24), 0.014, 0.016, MAT.silver, { style: 'lip' });
      hnd.position.set(0, legH + 0.009 + dh * 0.86, d / 2 - 0.014);
      g.add(hnd);

      // Chamfered oak tabletop
      const top = createRoundedBox(w, topT, d, 0.014, primaryMat, { bevel: 0.005, segments: 5 });
      top.position.set(0, h - topT, 0);
      g.add(top);

      return g;
    }
  },

  rug_round: {
    type: 'rug_round',
    name: 'Tapis rond',
    category: 'chambres',
    defaultDims: { w: 1.20, h: 0.02, d: 1.20 },
    defaultColor: 'sofaGray',
    desc: 'Tapis rond moelleux à bord arrondi souple pour chambre ou salon.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const rx = Math.max(0.10, w / 2);
      const rz = Math.max(0.10, d / 2);
      const r = Math.min(rx, rz);
      const thickness = Math.max(0.012, h);
      const yOffset = 0.005;
      const pts = [
        new THREE.Vector2(0.001, yOffset),
        new THREE.Vector2(r * 0.96, yOffset),
        new THREE.Vector2(r, yOffset + thickness * 0.42),
        new THREE.Vector2(r * 0.985, yOffset + thickness * 0.82),
        new THREE.Vector2(r * 0.93, yOffset + thickness),
        new THREE.Vector2(0.001, yOffset + thickness),
      ];
      const geom = new THREE.LatheGeometry(pts, 24);
      geom.scale(rx / r, 1, rz / r);
      geom.computeVertexNormals();
      const mesh = new THREE.Mesh(geom, primaryMat);
      mesh.receiveShadow = true;
      g.add(mesh);
      return g;
    }
  },

  dresser: {
    type: 'dresser',
    name: 'Commode 3 tiroirs',
    category: 'chambres',
    defaultDims: { w: 0.90, h: 0.80, d: 0.46 },
    defaultColor: 'lightOak',
    desc: 'Commode chambre posée au sol (sans pieds) avec plinthe affleurante, plateau chanfreiné, 3 tiroirs détachés et poignées noires.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const plinthH = Math.min(0.04, h * 0.06);
      const topT = Math.min(0.032, h * 0.05);
      const doorThick = 0.020;
      const bodyH = Math.max(0.20, h - plinthH - topT);
      const bodyD = Math.max(0.12, d - doorThick - 0.004);
      const bodyCZ = -d / 2 + bodyD / 2;
      const frontZ = bodyCZ + bodyD / 2;

      // Flush plinth resting directly on floor (y = 0, no legs)
      const plinth = createRoundedBox(w - 0.016, plinthH, d - 0.012, 0.006, primaryMat, { bevel: 0.002, segments: 4 });
      plinth.position.set(0, 0, -0.004);
      g.add(plinth);

      // Chamfered carcass + dark recess shadow + chamfered overhanging top
      const body = createRoundedBox(w - 0.016, bodyH, bodyD, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
      body.position.set(0, plinthH, bodyCZ);
      g.add(body);
      g.add(box(-w / 2 + 0.018, w / 2 - 0.018, plinthH + 0.006, plinthH + bodyH - 0.008, frontZ, frontZ + 0.003, MAT.charcoal));

      const top = createRoundedBox(w, topT, d, 0.012, primaryMat, { bevel: 0.005, segments: 5 });
      top.position.set(0, h - topT, 0);
      g.add(top);

      // 3 detached chamfered drawers + black bar handles
      const gap = 0.005;
      const dw = Math.max(0.12, w - 0.044);
      const dh = Math.max(0.06, (bodyH - gap * 4) / 3);
      const drawerCZ = d / 2 - doorThick / 2;
      for (let i = 0; i < 3; i++) {
        const dy = plinthH + gap + i * (dh + gap);
        const dr = createRoundedBox(dw, dh, doorThick, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        dr.position.set(0, dy, drawerCZ);
        g.add(dr);
        const hnd = createHandle(Math.min(0.16, dw * 0.28), 0.018, 0.020, MAT.blackMetal, {
          style: 'bar',
          orientation: 'horizontal',
        });
        hnd.position.set(0, dy + dh * 0.5, d / 2 - 0.001);
        g.add(hnd);
      }
      return g;
    }
  },

  desk_simple: {
    type: 'desk_simple',
    name: 'Bureau droit',
    category: 'chambres',
    defaultDims: { w: 1.20, h: 0.75, d: 0.60 },
    defaultColor: 'lightOak',
    desc: 'Bureau rectangulaire chanfreiné sur piètement cadre métal noir ajouré avec entretoise arrière.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const topT = Math.min(0.036, h * 0.06);
      const legH = Math.max(0.20, h - topT);
      const frameT = 0.028;

      // Chamfered top
      const top = createRoundedBox(w, topT, d, 0.012, primaryMat, { bevel: 0.005, segments: 5 });
      top.position.set(0, h - topT, 0);
      g.add(top);

      // Open tubular black metal frame legs on -X and +X
      const zFront = d / 2 - 0.045;
      const zBack = -d / 2 + 0.045;
      [-1, 1].forEach((side) => {
        const px = side * (w / 2 - 0.055);
        g.add(box(px - frameT / 2, px + frameT / 2, 0, legH, zBack - frameT / 2, zBack + frameT / 2, MAT.blackMetal));
        g.add(box(px - frameT / 2, px + frameT / 2, 0, legH, zFront - frameT / 2, zFront + frameT / 2, MAT.blackMetal));
        g.add(box(px - frameT / 2, px + frameT / 2, 0.01, 0.038, zBack, zFront, MAT.blackMetal));
        g.add(box(px - frameT / 2, px + frameT / 2, legH - 0.032, legH, zBack, zFront, MAT.blackMetal));
      });
      // Rear modesty crossbar
      g.add(box(-w / 2 + 0.055, w / 2 - 0.055, legH - 0.14, legH - 0.105, zBack - frameT / 2, zBack + frameT / 2, MAT.blackMetal));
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
    defaultDims: { w: 2.70, h: 0.92, d: 1.65 },
    defaultColor: 'sofaGray',
    desc: 'Canapé d\'angle 3 assises bombées avec méridienne droite (+X, côté Est / radiateur carte du monde), dossiers inclinés moelleux et accoudoirs arrondis à liseré beige.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const footH = Math.min(0.048, h * 0.06);
      const seatH = Math.min(0.45, h * 0.49);
      const baseH = Math.max(0.14, (seatH - footH) * 0.56);
      const cushionH = Math.max(0.12, seatH - footH - baseH);
      const mainD = Math.min(1.02, d * 0.60);
      const backD = Math.min(0.30, mainD * 0.30);
      const leftArmW = Math.min(0.24, w * 0.095);
      const rightArmW = Math.min(0.18, w * 0.072);
      const seatSpanW = Math.max(0.45, w - leftArmW - rightArmW);
      const meridW = Math.max(0.30, seatSpanW * 0.40);
      const stdSeatW = Math.max(0.15, (seatSpanW - meridW) * 0.5);
      const seam = 0.012;

      const backZ = -d / 2;
      const mainFrontZ = backZ + mainD;
      const innerLeftX = -w / 2 + leftArmW;
      const seatStartZ = backZ + backD - 0.04;

      // Pieds cylindriques bas discrets (chromés devant, foncés derrière)
      const shortArmD = Math.min(mainD * 0.62, d * 0.36);
      const meridSeatX = innerLeftX + stdSeatW * 2 + meridW * 0.5;
      const footCoords: Array<[number, number, THREE.Material]> = [
        [-w / 2 + 0.08, backZ + 0.10, MAT.blackMetal],
        [-w / 2 + 0.08, mainFrontZ - 0.09, MAT.chrome],
        [innerLeftX + stdSeatW * 2 - 0.08, mainFrontZ - 0.09, MAT.chrome],
        [w / 2 - rightArmW - meridW + 0.09, d / 2 - 0.09, MAT.chrome],
        [w / 2 - rightArmW - 0.08, d / 2 - 0.09, MAT.chrome],
        [w / 2 - rightArmW / 2, backZ + shortArmD, MAT.chrome],
        [w / 2 - 0.08, backZ + 0.10, MAT.blackMetal],
      ];
      for (const [fx, fz, fmat] of footCoords) {
        g.add(cyl(0.022, 0.018, footH, 10, fx, footH / 2, fz, fmat));
      }

      // Châssis / socle rembourré en L avec décroché net côté méridienne (+X)
      const mainBaseW = Math.max(0.40, w - rightArmW);
      const mainBase = roundedBox(mainBaseW, baseH, mainD - 0.03, 0.04, 0.012, primaryMat, 6);
      mainBase.position.set(-rightArmW / 2, footH, backZ + (mainD - 0.03) / 2);
      g.add(mainBase);

      // Socle sous l'accoudoir court droit (+X arrière uniquement)
      const rightArmBaseD = Math.max(0.20, shortArmD + 0.04);
      const rightArmBase = roundedBox(rightArmW + 0.02, baseH, rightArmBaseD, 0.04, 0.012, primaryMat, 6);
      rightArmBase.position.set(w / 2 - rightArmW / 2 - 0.01, footH, backZ + rightArmBaseD / 2);
      g.add(rightArmBase);

      // Socle avant de la méridienne (aligné sur meridW, sans dépasser sous l'accoudoir court)
      const meridBaseD = Math.max(0.20, d - mainD + 0.08);
      const meridBase = roundedBox(meridW, baseH, meridBaseD, 0.05, 0.012, primaryMat, 6);
      meridBase.position.set(meridSeatX, footH, d / 2 - meridBaseD / 2);
      g.add(meridBase);

      // 3 assises séparées bombées (2 assises standard à -X + 1 longue méridienne à +X)
      const seatY = footH + baseH;
      const stdSeatD = Math.max(0.25, mainFrontZ - seatStartZ);
      const seat1 = roundedBox(stdSeatW - seam, cushionH, stdSeatD, 0.06, 0.028, primaryMat, 10);
      seat1.position.set(innerLeftX + stdSeatW * 0.5, seatY, seatStartZ + stdSeatD * 0.5);
      g.add(seat1);

      const seat2 = roundedBox(stdSeatW - seam, cushionH, stdSeatD, 0.06, 0.028, primaryMat, 10);
      seat2.position.set(innerLeftX + stdSeatW * 1.5, seatY, seatStartZ + stdSeatD * 0.5);
      g.add(seat2);

      const meridSeatD = Math.max(0.35, d / 2 - seatStartZ);
      const seatMerid = roundedBox(meridW - seam, cushionH, meridSeatD, 0.08, 0.030, primaryMat, 10);
      seatMerid.position.set(meridSeatX, seatY, seatStartZ + meridSeatD * 0.5);
      g.add(seatMerid);

      // Structure dorsale basse arrière
      const frameBackH = Math.max(0.18, h * 0.66 - footH);
      const backFrame = roundedBox(w, frameBackH, Math.max(0.14, backD * 0.62), 0.04, 0.016, primaryMat, 6);
      backFrame.position.set(0, footH, backZ + backD * 0.31);
      g.add(backFrame);

      // 3 dossiers / appuie-têtes inclinés moelleux et arrondis (légèrement penchés vers -Z)
      const backCushH = Math.max(0.28, h - seatY + 0.02);
      const backCushD = Math.max(0.16, backD * 0.80);
      const backConfigs: Array<[number, number]> = [
        [innerLeftX + stdSeatW * 0.5, stdSeatW - seam * 1.2],
        [innerLeftX + stdSeatW * 1.5, stdSeatW - seam * 1.2],
        [meridSeatX, meridW - seam * 1.2],
      ];
      for (const [bx, bw] of backConfigs) {
        const backCush = roundedBox(bw, backCushH, backCushD, 0.075, 0.036, primaryMat, 10);
        backCush.position.set(bx, seatY - 0.01, backZ + backD * 0.66);
        backCush.rotation.x = -0.18;
        g.add(backCush);

        // Léger renflement appuie-tête supérieur (couture horizontale visible sur les photos)
        const headPad = roundedBox(
          Math.max(0.12, bw - 0.02),
          backCushH * 0.42,
          backCushD * 0.88,
          0.065,
          0.028,
          primaryMat,
          8
        );
        headPad.position.set(bx, seatY + backCushH * 0.55, backZ + backD * 0.54);
        headPad.rotation.x = -0.10;
        g.add(headPad);
      }

      // Accoudoir gauche (-X) : pleine profondeur, arrondi avec liseré crème/beige (photos Salon 2/3)
      const armH = Math.min(0.25, h * 0.28);
      const leftArm = roundedBox(leftArmW, armH, mainD - 0.02, 0.065, 0.025, primaryMat, 8);
      leftArm.position.set(-w / 2 + leftArmW / 2, seatY - 0.03, backZ + (mainD - 0.02) / 2);
      g.add(leftArm);
      const leftTrim = roundedBox(leftArmW * 0.88, 0.045, mainD - 0.14, 0.035, 0.012, MAT.fabricBeige, 8);
      leftTrim.position.set(-w / 2 + leftArmW * 0.54, seatY + armH - 0.055, backZ + (mainD - 0.02) / 2 + 0.04);
      g.add(leftTrim);

      // Accoudoir droit (+X, le long de la méridienne) : court et bas avec liseré beige (photo 131656)
      const rightArm = roundedBox(rightArmW, armH * 0.90, shortArmD, 0.055, 0.022, primaryMat, 8);
      rightArm.position.set(w / 2 - rightArmW / 2, seatY - 0.03, backZ + shortArmD / 2 + 0.04);
      g.add(rightArm);
      const rightTrim = roundedBox(rightArmW * 0.86, 0.042, shortArmD - 0.10, 0.03, 0.010, MAT.fabricBeige, 8);
      rightTrim.position.set(w / 2 - rightArmW * 0.56, seatY + armH * 0.90 - 0.055, backZ + shortArmD / 2 + 0.04);
      g.add(rightTrim);

      return g;
    }
  },

  sofa_straight: {
    type: 'sofa_straight',
    name: 'Canapé droit 3 places',
    category: 'salon',
    defaultDims: { w: 2.20, h: 0.88, d: 0.95 },
    defaultColor: 'sofaGray',
    desc: 'Canapé droit confortable 3 assises bombées, dossiers inclinés, accoudoirs arrondis et coussins sur pieds fuselés.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const footH = Math.min(0.11, h * 0.13);
      const seatH = Math.min(0.44, h * 0.50);
      const baseH = Math.max(0.12, (seatH - footH) * 0.54);
      const cushionH = Math.max(0.11, seatH - footH - baseH);
      const armW = Math.min(0.18, w * 0.09);
      const backD = Math.min(0.24, d * 0.26);
      const innerW = Math.max(0.40, w - armW * 2);
      const seatStartZ = -d / 2 + backD - 0.02;
      const seatD = Math.max(0.25, d / 2 - seatStartZ);
      const seatY = footH + baseH;

      // 4 pieds fuselés bois foncé
      [
        [-w / 2 + 0.10, -d / 2 + 0.10],
        [w / 2 - 0.10, -d / 2 + 0.10],
        [-w / 2 + 0.10, d / 2 - 0.10],
        [w / 2 - 0.10, d / 2 - 0.10],
      ].forEach(([lx, lz]) => {
        const leg = createTaperedLeg(0.026, 0.017, footH, MAT.darkWood, { segments: 8 });
        leg.position.set(lx, 0, lz);
        g.add(leg);
      });

      // Socle arrondi
      const base = createRoundedBox(w, baseH, d - 0.03, 0.04, primaryMat, { bevel: 0.010, segments: 6 });
      base.position.set(0, footH, -0.01);
      g.add(base);

      // 3 coussins d'assise bombés
      const seam = 0.012;
      const cw = Math.max(0.12, (innerW - seam * 2) / 3);
      for (let i = 0; i < 3; i++) {
        const cx = -innerW / 2 + cw / 2 + i * (cw + seam);
        const cush = createCushion(cw, cushionH, seatD, primaryMat, { segsW: 10, segsH: 8 });
        cush.position.set(cx, seatY, seatStartZ + seatD / 2);
        g.add(cush);
      }

      // Structure dorsale + 3 coussins dossier inclinés
      const backFrameH = Math.max(0.18, h * 0.68 - footH);
      const backFrame = createRoundedBox(w, backFrameH, backD * 0.60, 0.035, primaryMat, { bevel: 0.010, segments: 6 });
      backFrame.position.set(0, footH, -d / 2 + backD * 0.30);
      g.add(backFrame);

      const backCushH = Math.max(0.24, h - seatY);
      for (let i = 0; i < 3; i++) {
        const cx = -innerW / 2 + cw / 2 + i * (cw + seam);
        const bc = createCushion(cw, backCushH, Math.max(0.14, backD * 0.72), primaryMat, { segsW: 10, segsH: 8 });
        bc.position.set(cx, seatY, -d / 2 + backD * 0.72);
        bc.rotation.x = -0.15;
        g.add(bc);
      }

      // 2 accoudoirs arrondis
      const armH = Math.max(0.16, h * 0.66 - seatY + 0.04);
      [-1, 1].forEach((side) => {
        const arm = createRoundedBox(armW, armH, d - 0.04, 0.045, primaryMat, { bevel: 0.014, segments: 6 });
        arm.position.set(side * (w / 2 - armW / 2), seatY - 0.02, -0.01);
        g.add(arm);
      });

      // 2 coussins décoratifs posés proprement sur l'assise (sans cisaillement)
      const cYellow = createPillowMesh(Math.min(0.32, cw * 0.56), Math.min(0.28, backCushH * 0.62), 0.10, MAT.softYellow);
      cYellow.position.set(-w * 0.28, seatY + cushionH, seatStartZ + 0.16);
      cYellow.rotation.set(-0.20, 0.30, 0.04);
      g.add(cYellow);

      const cBeige = createPillowMesh(Math.min(0.34, cw * 0.58), Math.min(0.29, backCushH * 0.64), 0.10, MAT.fabricBeige);
      cBeige.position.set(w * 0.28, seatY + cushionH, seatStartZ + 0.16);
      cBeige.rotation.set(-0.18, -0.26, -0.04);
      g.add(cBeige);

      return g;
    }
  },

  armchair: {
    type: 'armchair',
    name: 'Fauteuil salon',
    category: 'salon',
    defaultDims: { w: 0.78, h: 0.82, d: 0.78 },
    defaultColor: 'teal',
    desc: 'Fauteuil d\'appoint rembourré bombé sur pieds fuselés bois clair avec coussin lombaire.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const footH = Math.min(0.18, h * 0.22);
      const seatH = Math.min(0.44, h * 0.54);
      const baseH = Math.max(0.10, (seatH - footH) * 0.52);
      const cushionH = Math.max(0.10, seatH - footH - baseH);
      const armW = Math.min(0.12, w * 0.16);
      const backD = Math.min(0.20, d * 0.26);
      const innerW = Math.max(0.24, w - armW * 2);
      const seatY = footH + baseH;

      // 4 pieds fuselés bois clair légèrement écartés
      [
        [-w / 2 + 0.09, -d / 2 + 0.09],
        [w / 2 - 0.09, -d / 2 + 0.09],
        [-w / 2 + 0.09, d / 2 - 0.09],
        [w / 2 - 0.09, d / 2 - 0.09],
      ].forEach(([lx, lz]) => {
        const leg = createTaperedLeg(0.025, 0.015, footH, MAT.lightOak, { segments: 8 });
        leg.position.set(lx, 0, lz);
        g.add(leg);
      });

      // Socle arrondi + coussin d'assise bombé
      const base = createRoundedBox(w - 0.02, baseH, d - 0.02, 0.05, primaryMat, { bevel: 0.012, segments: 6 });
      base.position.set(0, footH, 0);
      g.add(base);

      const seatD = Math.max(0.24, d - backD - 0.02);
      const seatCush = createCushion(innerW, cushionH, seatD, primaryMat, { segsW: 10, segsH: 8 });
      seatCush.position.set(0, seatY, -d / 2 + backD + seatD / 2);
      g.add(seatCush);

      // Dossier bombé incliné (reculé proprement pour rester dans -d/2..+d/2)
      const backH = Math.max(0.24, h - seatY);
      const backCush = createCushion(innerW + armW * 0.2, backH, backD * 0.86, primaryMat, { segsW: 10, segsH: 8 });
      backCush.position.set(0, seatY - 0.01, -d / 2 + backD * 0.68);
      backCush.rotation.x = -0.14;
      g.add(backCush);

      // 2 accoudoirs arrondis
      const armH = Math.max(0.14, h * 0.26);
      [-1, 1].forEach((side) => {
        const arm = createRoundedBox(armW, armH, d - 0.04, 0.04, primaryMat, { bevel: 0.012, segments: 6 });
        arm.position.set(side * (w / 2 - armW / 2 - 0.005), seatY - 0.01, 0);
        g.add(arm);
      });

      // Coussin lombaire beige
      const pillow = createPillowMesh(Math.min(0.32, innerW * 0.70), 0.20, 0.085, MAT.fabricBeige);
      pillow.position.set(0, seatY + cushionH * 0.85, -d / 2 + backD + 0.09);
      pillow.rotation.x = -0.22;
      g.add(pillow);

      return g;
    }
  },

  coffee_table: {
    type: 'coffee_table',
    name: 'Table basse',
    category: 'salon',
    defaultDims: { w: 1.20, h: 0.42, d: 0.60 },
    defaultColor: 'lightOak',
    desc: 'Table basse rectangulaire bois clair à caisson rangement, plateau relevable chanfreiné et pieds métal noir.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const legH = Math.max(0.08, h * 0.42);
      const topT = Math.min(0.036, h * 0.12);
      const gapH = 0.008;
      const bodyH = Math.max(0.10, h - legH - topT - gapH);
      const bodyY = legH;

      // 4 pieds fins métal noir en retrait des angles + patins bas
      const offX = Math.max(0.08, w / 2 - 0.09);
      const offZ = Math.max(0.06, d / 2 - 0.08);
      [
        [-offX, -offZ],
        [offX, -offZ],
        [-offX, offZ],
        [offX, offZ],
      ].forEach(([lx, lz]) => {
        const leg = createTaperedLeg(0.020, 0.016, legH, MAT.blackMetal, { segments: 8 });
        leg.position.set(lx, 0, lz);
        g.add(leg);
        g.add(cyl(0.020, 0.021, 0.008, 8, lx, 0.004, lz, MAT.charcoal));
      });

      // Cadre/ceinture basse métal discrète
      g.add(box(-offX, offX, legH - 0.018, legH, -offZ + 0.01, -offZ + 0.026, MAT.blackMetal));
      g.add(box(-offX, offX, legH - 0.018, legH, offZ - 0.026, offZ - 0.01, MAT.blackMetal));

      // Caisson bois clair chanfreiné
      const chest = createRoundedBox(w - 0.012, bodyH, d - 0.012, 0.014, primaryMat, { bevel: 0.005, segments: 6 });
      chest.position.set(0, bodyY, 0);
      g.add(chest);

      // Fine gorge sombre horizontale sous le plateau relevable (en retrait anti Z-fighting)
      g.add(box(-w / 2 + 0.022, w / 2 - 0.022, bodyY + bodyH - 0.002, h - topT + 0.002, -d / 2 + 0.022, d / 2 - 0.022, MAT.charcoal));

      // Petites équerres/ferrures noires aux angles du caisson
      [-1, 1].forEach((sx) => {
        [-1, 1].forEach((sz) => {
          g.add(
            box(
              sx * (w / 2 - 0.020) - 0.012,
              sx * (w / 2 - 0.020) + 0.012,
              h - topT - 0.018,
              h - topT - 0.004,
              sz * (d / 2 - 0.020) - 0.012,
              sz * (d / 2 - 0.020) + 0.012,
              MAT.charcoal
            )
          );
        });
      });

      // Plateau supérieur relevable chanfreiné
      const top = createRoundedBox(w, topT, d, 0.016, primaryMat, { bevel: 0.006, segments: 6 });
      top.position.set(0, h - topT, 0);
      g.add(top);

      return g;
    }
  },

  tv_unit: {
    type: 'tv_unit',
    name: 'Meuble TV noir',
    category: 'salon',
    defaultDims: { w: 1.10, h: 0.75, d: 0.44 },
    defaultColor: 'blackMetal',
    desc: 'Console TV noire à 2 tiroirs moulurés, poignées profilées et tablette basse ouverte.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const legR = Math.min(0.024, w * 0.03, d * 0.06);
      const topT = Math.min(0.036, h * 0.06);
      const boxH = Math.min(0.21, h * 0.30);
      const boxY1 = h - topT - boxH;
      const boxY2 = h - topT;
      const offX = Math.max(0.08, w / 2 - legR - 0.02);
      const offZ = Math.max(0.06, d / 2 - legR - 0.02);

      // 4 pieds carrés fuselés
      [
        [-offX, -offZ],
        [offX, -offZ],
        [-offX, offZ],
        [offX, offZ],
      ].forEach(([lx, lz]) => {
        const leg = createTaperedLeg(legR * 1.15, legR * 0.85, boxY2, primaryMat, { square: true });
        leg.position.set(lx, 0, lz);
        g.add(leg);
      });

      // Plateau supérieur chanfreiné débordant
      const top = createRoundedBox(w, topT, d, 0.012, primaryMat, { bevel: 0.005, segments: 5 });
      top.position.set(0, h - topT, 0);
      g.add(top);

      // Caisson supérieur (en retrait de 0.02 m en façade pour les tiroirs)
      const bodyD = d - 0.05;
      const bodyCenterZ = -0.015;
      const body = createRoundedBox(w - 0.06, boxH, bodyD, 0.008, primaryMat, { bevel: 0.003, segments: 4 });
      body.position.set(0, boxY1, bodyCenterZ);
      g.add(body);

      // Fond d'ombre sombre derrière les façades tiroirs
      const bodyFrontZ = bodyCenterZ + bodyD / 2;
      g.add(box(-w / 2 + 0.04, w / 2 - 0.04, boxY1 + 0.008, boxY2 - 0.008, bodyFrontZ, bodyFrontZ + 0.004, MAT.charcoal));

      // 2 façades tiroirs moulurées + poignées profilées argent
      const drawerZ = bodyFrontZ + 0.014;
      const drawerW = Math.max(0.14, (w - 0.11) / 2);
      const drawerH = Math.max(0.08, boxH - 0.028);
      const drawerCY = (boxY1 + boxY2) / 2;
      [-1, 1].forEach((side) => {
        const dx = side * (drawerW / 2 + 0.008);
        const panel = createFramePanel(drawerW, drawerH, 0.018, 0.022, primaryMat, primaryMat, { recess: 0.005 });
        panel.position.set(dx, drawerCY, drawerZ);
        g.add(panel);

        const handle = createHandle(Math.min(0.11, drawerW * 0.28), 0.024, 0.018, MAT.silver, {
          style: 'bar',
          orientation: 'horizontal',
        });
        handle.position.set(dx, drawerCY, drawerZ + 0.009);
        g.add(handle);
      });

      // Tablette basse ouverte vide
      const shelfY = Math.max(0.14, h * 0.22);
      const shelf = createRoundedBox(w - 0.06, 0.028, d - 0.07, 0.008, primaryMat, { bevel: 0.003, segments: 4 });
      shelf.position.set(0, shelfY, 0);
      g.add(shelf);

      return g;
    }
  },

  ecran_tv: {
    type: 'ecran_tv',
    name: 'Télévision écran plat',
    category: 'salon',
    layer: 'furniture',
    defaultY: 1.00,
    defaultDims: { w: 0.95, h: 0.56, d: 0.08 },
    defaultColor: 'blackMetal',
    desc: 'Écran plat mural fin avec support VESA arrière, cadre biseauté et dalle sombre.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const mountD = Math.max(0.016, Math.min(0.032, d * 0.34));
      const rearD = Math.max(0.014, Math.min(0.026, d * 0.26));
      const frontD = Math.max(0.020, d - mountD - rearD * 0.55);
      const bezel = Math.max(0.012, Math.min(0.026, Math.min(w, h) * 0.045));

      // Platine murale + 2 rails VESA arrière
      const plateW = Math.min(0.24, w * 0.30);
      const plateH = Math.min(0.22, h * 0.42);
      g.add(box(-plateW / 2, plateW / 2, h / 2 - plateH / 2, h / 2 + plateH / 2, -d / 2, -d / 2 + mountD, MAT.charcoal));
      [-plateW * 0.34, plateW * 0.34].forEach((rx) => {
        g.add(box(rx - 0.012, rx + 0.012, h / 2 - plateH * 0.62, h / 2 + plateH * 0.62, -d / 2 + mountD * 0.4, -d / 2 + mountD + 0.008, MAT.charcoal));
      });

      // Capot électronique arrière profilé
      const rearCZ = -d / 2 + mountD + rearD / 2 - 0.004;
      const rearCap = createRoundedBox(w * 0.72, h * 0.64, rearD, 0.014, primaryMat, {
        bevel: 0.004,
        segments: 4,
      });
      rearCap.position.set(0, h * 0.18, rearCZ);
      g.add(rearCap);

      // Cadre fin biseauté + dalle sombre en retrait (face +Z)
      const screenCZ = d / 2 - frontD / 2;
      const tvFrame = createFramePanel(w, h, frontD, bezel, primaryMat, MAT.tintedGlass, {
        recess: Math.min(0.008, frontD * 0.25),
      });
      tvFrame.position.set(0, h / 2, screenCZ);
      g.add(tvFrame);

      // Discret badge/LED veille argent centré en bas
      g.add(
        box(
          -Math.min(0.03, w * 0.04),
          Math.min(0.03, w * 0.04),
          bezel * 0.28,
          bezel * 0.68,
          d / 2 - 0.002,
          d / 2 + 0.001,
          MAT.silver
        )
      );

      return g;
    }
  },

  ampli_guitare: {
    type: 'ampli_guitare',
    name: 'Ampli de guitare',
    category: 'salon',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 0.36, h: 0.34, d: 0.22 },
    defaultColor: 'blackMetal',
    desc: 'Amplificateur combo de guitare compact avec grille haut-parleur, bandeau de réglages, potentiomètres et poignée.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const footH = Math.min(0.012, h * 0.05);
      const handleH = Math.min(0.034, h * 0.11);
      const cabH = Math.max(0.12, h - footH - handleH);
      const cabBot = footH;
      const cabTop = footH + cabH;

      // 4 patins caoutchouc
      const fx = Math.max(0.04, w / 2 - 0.04);
      const fz = Math.max(0.03, d / 2 - 0.035);
      [
        [-fx, -fz],
        [fx, -fz],
        [-fx, fz],
        [fx, fz],
      ].forEach(([px, pz]) => {
        g.add(cyl(0.014, 0.016, footH, 8, px, footH / 2, pz, MAT.charcoal));
      });

      // Caisson chanfreiné
      const cab = createRoundedBox(w, cabH, d - 0.008, 0.016, primaryMat, { bevel: 0.006, segments: 5 });
      cab.position.set(0, cabBot, -0.004);
      g.add(cab);

      // Bandeau de commande supérieur en façade (+Z)
      const panelH = Math.max(0.044, cabH * 0.22);
      const panelY1 = cabTop - panelH - 0.014;
      const panelY2 = cabTop - 0.014;
      const panelCY = (panelY1 + panelY2) / 2;
      const frontZ = d / 2 - 0.008;
      g.add(box(-w / 2 + 0.018, w / 2 - 0.018, panelY1, panelY2, frontZ, frontZ + 0.004, MAT.silver));

      // 5 potentiomètres cylindriques + prise jack + voyant rouge
      const knobCount = 5;
      const spanW = Math.max(0.12, w - 0.12);
      for (let i = 0; i < knobCount; i++) {
        const kx = -w / 2 + 0.045 + (i / (knobCount - 1)) * spanW * 0.80;
        const knob = cyl(0.010, 0.011, 0.012, 8, kx, panelCY, frontZ + 0.009, MAT.charcoal);
        knob.rotation.x = Math.PI / 2;
        g.add(knob);
        const cap = cyl(0.005, 0.005, 0.003, 8, kx, panelCY, frontZ + 0.015, MAT.chrome);
        cap.rotation.x = Math.PI / 2;
        g.add(cap);
      }
      const jackX = w / 2 - 0.056;
      const jack = cyl(0.007, 0.007, 0.008, 8, jackX, panelCY, frontZ + 0.007, MAT.chrome);
      jack.rotation.x = Math.PI / 2;
      g.add(jack);
      const ledX = w / 2 - 0.032;
      const led = cyl(0.005, 0.005, 0.006, 8, ledX, panelCY, frontZ + 0.007, MAT.ornamentRed);
      led.rotation.x = Math.PI / 2;
      g.add(led);

      // Grille haut-parleur basse en retrait avec liseré argent + anneau HP + logo
      const grilleH = Math.max(0.06, panelY1 - cabBot - 0.024);
      const grilleCY = cabBot + 0.014 + grilleH / 2;
      const grilleW = Math.max(0.10, w - 0.036);
      const grilleFrame = createFramePanel(grilleW, grilleH, 0.010, 0.008, MAT.silver, MAT.charcoal, { recess: 0.003 });
      grilleFrame.position.set(0, grilleCY, frontZ + 0.001);
      g.add(grilleFrame);

      const speakerR = Math.min(grilleW, grilleH) * 0.34;
      const speakerRing = new THREE.Mesh(new THREE.TorusGeometry(speakerR, 0.005, 6, 14), MAT.blackMetal);
      speakerRing.position.set(0, grilleCY, frontZ + 0.005);
      g.add(speakerRing);

      // Petit badge logo centré en haut de la grille
      g.add(box(-0.036, 0.036, grilleCY + grilleH * 0.32, grilleCY + grilleH * 0.40, frontZ + 0.005, frontZ + 0.008, MAT.silver));

      // Poignée de transport arquée sur le dessus
      const strapHalfW = Math.min(0.085, w * 0.28);
      [-strapHalfW, strapHalfW].forEach((sx) => {
        g.add(box(sx - 0.016, sx + 0.016, cabTop, cabTop + 0.010, -0.018, 0.018, MAT.chrome));
      });
      const handleCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-strapHalfW + 0.006, cabTop + 0.008, 0),
        new THREE.Vector3(-strapHalfW * 0.5, h - 0.008, 0),
        new THREE.Vector3(strapHalfW * 0.5, h - 0.008, 0),
        new THREE.Vector3(strapHalfW - 0.006, cabTop + 0.008, 0),
      ]);
      const grip = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 10, 0.008, 6, false), MAT.charcoal);
      grip.castShadow = true;
      g.add(grip);

      return g;
    }
  },

  bookcase: {
    type: 'bookcase',
    name: 'Bibliothèque noir & bois',
    category: 'salon',
    defaultDims: { w: 1.00, h: 2.00, d: 0.40 },
    defaultColor: 'lightOak',
    desc: 'Bibliothèque structure métal noir sur pieds bas, chapeau bois clair chanfreiné, fond bois et livres variés.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const postW = Math.min(0.042, w * 0.06);
      const footH = Math.min(0.09, h * 0.055);
      const topCapH = Math.min(0.032, h * 0.025);
      const frameTop = h - topCapH;
      const innerW = Math.max(0.20, w - postW * 2);

      // 4 montants verticaux noirs (pieds bas visibles jusqu'à la tablette basse)
      [
        [-w / 2 + postW / 2, -d / 2 + postW / 2],
        [w / 2 - postW / 2, -d / 2 + postW / 2],
        [-w / 2 + postW / 2, d / 2 - postW / 2],
        [w / 2 - postW / 2, d / 2 - postW / 2],
      ].forEach(([px, pz]) => {
        g.add(box(px - postW / 2, px + postW / 2, 0, frameTop, pz - postW / 2, pz + postW / 2, MAT.blackMetal));
      });
      // Panneaux latéraux noirs au-dessus des pieds
      g.add(box(-w / 2, -w / 2 + 0.024, footH, frameTop, -d / 2 + 0.01, d / 2 - 0.01, MAT.blackMetal));
      g.add(box(w / 2 - 0.024, w / 2, footH, frameTop, -d / 2 + 0.01, d / 2 - 0.01, MAT.blackMetal));
      // Bandeau frontal haut noir
      g.add(box(-w / 2 + postW, w / 2 - postW, frameTop - 0.046, frameTop, d / 2 - 0.032, d / 2, MAT.blackMetal));

      // Chapeau supérieur bois clair chanfreiné
      const topCap = createRoundedBox(w, topCapH, d, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
      topCap.position.set(0, frameTop, 0);
      g.add(topCap);

      // Panneau dorsal bois clair (y = footH..frameTop)
      g.add(box(-innerW / 2, innerW / 2, footH, frameTop, -d / 2 + 0.008, -d / 2 + 0.026, primaryMat));

      // 6 tablettes bois chanfreinées + livres variés (palette BOOK_MATS partagée)
      const levels = 6;
      const shelfT = 0.026;
      const startY = footH;
      const endY = frameTop - 0.068;
      const stepH = (endY - startY) / (levels - 1);

      for (let s = 0; s < levels; s++) {
        const sy = startY + s * stepH;
        const shelf = createRoundedBox(innerW + 0.004, shelfT, d - 0.038, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        shelf.position.set(0, sy, 0.005);
        g.add(shelf);

        if (s < levels - 1) {
          const maxBookH = Math.max(0.12, stepH - shelfT - 0.04);
          let cursorX = -innerW / 2 + 0.035;
          const endX = innerW / 2 - 0.035;
          let idx = 0;
          while (cursorX < endX - 0.06) {
            const bw = s === 0 ? 0.038 + ((idx * 7) % 3) * 0.012 : 0.028 + ((s + idx * 3) % 4) * 0.011;
            if (cursorX + bw > endX) break;
            // Petit vide naturel ou pile horizontale
            if (s === 2 && idx === 4 && cursorX + 0.16 < endX) {
              for (let p = 0; p < 3; p++) {
                const ph = 0.028;
                const bm = BOOK_MATS[(s * 3 + idx + p) % BOOK_MATS.length];
                g.add(box(cursorX, cursorX + 0.15, sy + shelfT + p * (ph + 0.002), sy + shelfT + p * (ph + 0.002) + ph, -d * 0.28, d * 0.26, bm));
              }
              cursorX += 0.18;
              idx++;
              continue;
            }
            const bh = s === 0
              ? Math.min(maxBookH, 0.24 + ((idx + 1) % 3) * 0.03)
              : Math.min(maxBookH, 0.16 + ((s * 2 + idx) % 4) * 0.028);
            const bm = BOOK_MATS[(s * 3 + idx) % BOOK_MATS.length];
            const bookD = Math.min(d * 0.62, 0.17 + ((idx + s) % 3) * 0.024);
            const bMesh = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.004, bh, bookD), bm);
            bMesh.position.set(cursorX + bw / 2, sy + shelfT + bh / 2, -d * 0.02);
            if (idx === 2 && s % 2 === 1 && cursorX + bw + 0.05 < endX) {
              bMesh.rotation.z = -0.14;
              bMesh.position.x += 0.014;
            }
            bMesh.castShadow = true;
            bMesh.receiveShadow = true;
            g.add(bMesh);
            cursorX += bw + (idx % 5 === 3 ? 0.045 : 0.005);
            idx++;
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
    desc: 'Étagère Kallax ajourée 4×2 avec 2 portes encastrées à boutons argent, paniers osier et livres.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const outerT = Math.min(0.038, w * 0.04, h * 0.07);
      const innerT = 0.018;
      const cells = Math.max(2, Math.round(w / 0.38));
      const innerW = Math.max(0.20, w - outerT * 2);
      const innerH = Math.max(0.20, h - outerT * 2);
      const cellW = (innerW - innerT * (cells - 1)) / cells;
      const cellH = (innerH - innerT) / 2;

      // Cadre extérieur épais chanfreiné (4 panneaux)
      const top = createRoundedBox(w, outerT, d, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
      top.position.set(0, h - outerT, 0);
      g.add(top);
      const bot = createRoundedBox(w, outerT, d, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
      bot.position.set(0, 0, 0);
      g.add(bot);
      g.add(box(-w / 2, -w / 2 + outerT, outerT, h - outerT, -d / 2, d / 2, primaryMat));
      g.add(box(w / 2 - outerT, w / 2, outerT, h - outerT, -d / 2, d / 2, primaryMat));

      // Tablette horizontale centrale
      const midY = outerT + cellH;
      g.add(box(-w / 2 + outerT, w / 2 - outerT, midY, midY + innerT, -d / 2 + 0.004, d / 2 - 0.004, primaryMat));

      // Séparateurs verticaux fins
      for (let i = 1; i < cells; i++) {
        const sx = -w / 2 + outerT + i * cellW + (i - 0.5) * innerT;
        g.add(box(sx - innerT / 2, sx + innerT / 2, outerT, h - outerT, -d / 2 + 0.004, d / 2 - 0.004, primaryMat));
      }

      // Contenu des cases
      for (let i = 0; i < cells; i++) {
        const cx = -w / 2 + outerT + i * (cellW + innerT) + cellW / 2;
        const botCY = outerT + cellH / 2;
        const topCY = midY + innerT + cellH / 2;

        if (i === 0 && cells >= 4) {
          // 2 portes encastrées sur la colonne gauche avec boutons argent
          [botCY, topCY].forEach((cy) => {
            g.add(box(cx - cellW / 2 + 0.004, cx + cellW / 2 - 0.004, cy - cellH / 2 + 0.004, cy + cellH / 2 - 0.004, d / 2 - 0.024, d / 2 - 0.004, primaryMat));
            const knob = createHandle(0.022, 0.022, 0.020, MAT.silver, { style: 'knob' });
            knob.position.set(cx + cellW * 0.30, cy, d / 2 - 0.004);
            g.add(knob);
          });
          continue;
        }

        // Panier osier en bas avec encoche poignée sombre côté +Z
        const basketW = Math.max(0.10, cellW - 0.028);
        const basketH = Math.max(0.10, cellH - 0.028);
        const basketD = Math.max(0.12, d - 0.045);
        const basket = createRoundedBox(basketW, basketH, basketD, 0.018, MAT.wicker, { bevel: 0.006, segments: 5 });
        basket.position.set(cx, outerT + 0.004, 0.006);
        g.add(basket);
        g.add(box(cx - 0.042, cx + 0.042, outerT + basketH * 0.68, outerT + basketH * 0.80, d / 2 - 0.020, d / 2 - 0.012, MAT.darkWood));

        // Case haute : livres / albums variés ou petit coffre bois foncé
        if (i === cells - 1 && cells >= 4) {
          const chest = createRoundedBox(cellW * 0.66, cellH * 0.62, d * 0.62, 0.012, MAT.darkWood, { bevel: 0.005, segments: 4 });
          chest.position.set(cx, midY + innerT + 0.004, 0);
          g.add(chest);
        } else {
          let bx = cx - cellW / 2 + 0.022;
          const bEnd = cx + cellW / 2 - 0.022;
          let bIdx = 0;
          while (bx < bEnd - 0.03) {
            const bw = 0.024 + ((i + bIdx) % 3) * 0.008;
            if (bx + bw > bEnd) break;
            const bh = Math.min(cellH - 0.035, 0.19 + ((i * 2 + bIdx) % 3) * 0.032);
            const bm = BOOK_MATS[(i * 2 + bIdx) % BOOK_MATS.length];
            g.add(box(bx, bx + bw - 0.003, midY + innerT + 0.002, midY + innerT + 0.002 + bh, -d * 0.30, d * 0.30, bm));
            bx += bw + 0.003;
            bIdx++;
          }
        }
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
    desc: 'Module 1×2 bois clair ouvert vers -Z avec panier osier, albums et échiquier détaillé posé dessus.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const outerT = Math.min(0.032, w * 0.08, h * 0.06);
      const innerT = 0.018;
      const innerW = Math.max(0.14, w - outerT * 2);
      const innerH = Math.max(0.18, h - outerT * 2);
      const cellH = (innerH - innerT) / 2;

      // Cadre extérieur bois clair chanfreiné (ouvert sur -Z pour compatibilité orientation plan)
      const top = createRoundedBox(w, outerT, d, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
      top.position.set(0, h - outerT, 0);
      g.add(top);
      const bot = createRoundedBox(w, outerT, d, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
      bot.position.set(0, 0, 0);
      g.add(bot);
      g.add(box(-w / 2, -w / 2 + outerT, outerT, h - outerT, -d / 2, d / 2, primaryMat));
      g.add(box(w / 2 - outerT, w / 2, outerT, h - outerT, -d / 2, d / 2, primaryMat));

      // Tablette centrale
      const midY = outerT + cellH;
      g.add(box(-innerW / 2, innerW / 2, midY, midY + innerT, -d / 2 + 0.004, d / 2 - 0.004, primaryMat));

      // Panier osier dans la case basse avec encoche sombre vers -Z
      const basket = createRoundedBox(innerW - 0.032, cellH - 0.030, d - 0.06, 0.018, MAT.wicker, { bevel: 0.006, segments: 5 });
      basket.position.set(0, outerT + 0.004, -0.006);
      g.add(basket);
      g.add(box(-0.048, 0.048, outerT + (cellH - 0.03) * 0.66, outerT + (cellH - 0.03) * 0.78, -d / 2 + 0.020, -d / 2 + 0.028, MAT.darkWood));

      // Albums / livres dans la case haute
      let bx = -innerW / 2 + 0.025;
      const bEnd = innerW / 2 - 0.025;
      let idx = 0;
      while (bx < bEnd - 0.03) {
        const bw = 0.026 + (idx % 3) * 0.009;
        if (bx + bw > bEnd) break;
        const bh = Math.min(cellH - 0.035, 0.21 + (idx % 3) * 0.028);
        const bm = BOOK_MATS[(idx * 2 + 1) % BOOK_MATS.length];
        g.add(box(bx, bx + bw - 0.003, midY + innerT + 0.002, midY + innerT + 0.002 + bh, -d * 0.30, d * 0.28, bm));
        bx += bw + 0.004;
        idx++;
      }

      // Échiquier bois détaillé sur le dessus (cadre bois foncé + plateau crème + cases + 8 pièces)
      const boardSize = Math.min(0.34, w * 0.72, d * 0.80);
      const boardFrame = createRoundedBox(boardSize, 0.022, boardSize, 0.008, MAT.darkWood, { bevel: 0.003, segments: 4 });
      boardFrame.position.set(0, h, 0);
      g.add(boardFrame);

      const gridSize = boardSize - 0.044;
      g.add(box(-gridSize / 2, gridSize / 2, h + 0.022, h + 0.026, -gridSize / 2, gridSize / 2, MAT.wallInt));

      const sq = gridSize / 4;
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          if ((r + c) % 2 === 0) continue;
          const sx = -gridSize / 2 + (c + 0.5) * sq;
          const sz = -gridSize / 2 + (r + 0.5) * sq;
          g.add(box(sx - sq / 2, sx + sq / 2, h + 0.026, h + 0.029, sz - sq / 2, sz + sq / 2, MAT.darkWood));
        }
      }

      // 8 pions/pièces cylindriques (4 claires, 4 foncées)
      for (let p = 0; p < 4; p++) {
        const px = -gridSize / 2 + (p + 0.5) * sq;
        const ph1 = p === 1 || p === 2 ? 0.042 : 0.028;
        const ph2 = p === 1 || p === 2 ? 0.042 : 0.028;
        g.add(cyl(0.008, 0.012, ph1, 8, px, h + 0.029 + ph1 / 2, -gridSize * 0.36, MAT.lightOak));
        g.add(cyl(0.008, 0.012, ph2, 8, px, h + 0.029 + ph2 / 2, gridSize * 0.36, MAT.darkWood));
      }

      return g;
    }
  },

  piano: {
    type: 'piano',
    name: 'Piano numérique',
    category: 'salon',
    defaultDims: { w: 1.36, h: 0.78, d: 0.42 },
    defaultColor: 'blackMetal',
    desc: 'Piano numérique noir avec clavier blanc/noir 2+3, pupitre à partition, flancs profilés et 3 pédales laiton.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const legT = Math.min(0.044, w * 0.04);
      const keybedY = h - 0.14;
      const keybedH = 0.065;
      const backZ = -d / 2 + 0.02;

      // 2 flancs / pieds latéraux profilés + patins sol
      [-1, 1].forEach((side) => {
        const px = side * (w / 2 - legT / 2);
        const leg = createRoundedBox(legT, keybedY, d - 0.08, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
        leg.position.set(px, 0.008, -0.02);
        g.add(leg);
        // Patin/pied avant discret
        g.add(box(px - legT * 0.48, px + legT * 0.48, 0, 0.010, -d / 2 + 0.04, d / 2 - 0.02, MAT.charcoal));
      });

      // Panneau arrière modeste + traverse basse avec 3 pédales laiton
      g.add(box(-w / 2 + legT, w / 2 - legT, keybedY - 0.18, keybedY, backZ, backZ + 0.025, primaryMat));
      g.add(box(-w / 2 + legT, w / 2 - legT, 0.035, 0.10, backZ, backZ + 0.075, primaryMat));
      // Boîtier central des pédales
      g.add(box(-0.11, 0.11, 0.025, 0.11, backZ + 0.05, backZ + 0.14, primaryMat));
      [-0.062, 0, 0.062].forEach((px) => {
        g.add(box(px - 0.012, px + 0.012, 0.036, 0.052, backZ + 0.13, backZ + 0.21, MAT.brass));
      });

      // Caisson clavier inférieur + capot supérieur chanfreiné
      const bed = createRoundedBox(w, keybedH, d - 0.01, 0.010, primaryMat, { bevel: 0.004, segments: 4 });
      bed.position.set(0, keybedY, 0);
      g.add(bed);

      const hoodD = d * 0.44;
      const hood = createRoundedBox(w, h - keybedY - keybedH, hoodD, 0.012, primaryMat, { bevel: 0.005, segments: 4 });
      hood.position.set(0, keybedY + keybedH, -d / 2 + hoodD / 2);
      g.add(hood);

      // Joues latérales encadrant le clavier
      [-1, 1].forEach((side) => {
        const jx = side * (w / 2 - 0.024);
        g.add(box(jx - 0.024, jx + 0.024, keybedY + keybedH, h - 0.02, -d / 2 + hoodD - 0.02, d / 2 - 0.008, primaryMat));
      });

      // Bandeau de commande discret + 2 micro-LEDs
      const stripZ = -d / 2 + hoodD;
      g.add(box(-w / 2 + 0.06, w / 2 - 0.06, keybedY + keybedH + 0.012, keybedY + keybedH + 0.044, stripZ - 0.004, stripZ + 0.006, MAT.charcoal));
      g.add(cyl(0.005, 0.005, 0.006, 8, -w * 0.34, keybedY + keybedH + 0.028, stripZ + 0.008, MAT.ledDiffuser).rotateX(Math.PI / 2));
      g.add(cyl(0.005, 0.005, 0.006, 8, -w * 0.30, keybedY + keybedH + 0.028, stripZ + 0.008, MAT.ledDiffuser).rotateX(Math.PI / 2));

      // Clavier blanc + 15 touches noires en rythme 2+3 nettement surélevées
      const kbW = Math.max(0.40, w - 0.11);
      const kbZ1 = -d / 2 + hoodD + 0.008;
      const kbZ2 = d / 2 - 0.010;
      const kbY = keybedY + keybedH;
      g.add(box(-kbW / 2, kbW / 2, kbY, kbY + 0.018, kbZ1, kbZ2, MAT.ceramicWhite));

      const whiteSlots = 21;
      const slotW = kbW / whiteSlots;
      const blackPattern = [1, 1, 0, 1, 1, 1, 0]; // 2+3 par octave
      let placed = 0;
      for (let i = 0; i < whiteSlots - 1 && placed < 15; i++) {
        if (blackPattern[i % 7] === 1) {
          const kx = -kbW / 2 + (i + 1) * slotW;
          g.add(box(kx - slotW * 0.28, kx + slotW * 0.28, kbY + 0.018, kbY + 0.032, kbZ1 + 0.002, kbZ1 + (kbZ2 - kbZ1) * 0.62, MAT.charcoal));
          placed++;
        }
      }

      // Pupitre incliné portant une partition blanche ouverte
      const stand = new THREE.Group();
      stand.position.set(0, h + 0.002, -d / 2 + hoodD * 0.68);
      stand.rotation.x = -0.22;
      const standW = Math.min(0.44, w * 0.34);
      stand.add(box(-standW / 2, standW / 2, 0, 0.22, -0.010, 0.008, primaryMat));
      stand.add(box(-standW / 2, standW / 2, 0, 0.018, 0.008, 0.042, primaryMat));
      // Partition ouverte blanche
      stand.add(box(-standW * 0.44, -0.005, 0.020, 0.24, 0.010, 0.020, MAT.ceramicWhite));
      stand.add(box(0.005, standW * 0.44, 0.020, 0.24, 0.010, 0.020, MAT.ceramicWhite));
      g.add(stand);

      return g;
    }
  },

  piano_bench: {
    type: 'piano_bench',
    name: 'Tabouret de piano',
    category: 'salon',
    defaultDims: { w: 0.56, h: 0.50, d: 0.30 },
    defaultColor: 'blackMetal',
    desc: 'Banquette piano assortie à coussin bombé, 4 pieds carrés fuselés et molettes de réglage latérales.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const cushH = Math.min(0.075, h * 0.17);
      const apronH = Math.min(0.055, h * 0.12);
      const legH = Math.max(0.15, h - cushH - apronH);
      const offX = Math.max(0.08, w / 2 - 0.048);
      const offZ = Math.max(0.06, d / 2 - 0.045);

      // 4 pieds carrés fuselés
      [
        [-offX, -offZ],
        [offX, -offZ],
        [-offX, offZ],
        [offX, offZ],
      ].forEach(([lx, lz]) => {
        const leg = createTaperedLeg(0.026, 0.019, legH + apronH, primaryMat, { square: true });
        leg.position.set(lx, 0, lz);
        g.add(leg);
      });

      // Ceinture d'assise horizontale
      const apron = createRoundedBox(w - 0.028, apronH, d - 0.028, 0.008, primaryMat, { bevel: 0.003, segments: 4 });
      apron.position.set(0, legH, 0);
      g.add(apron);

      // 2 molettes de réglage de hauteur sur ±X
      [-1, 1].forEach((side) => {
        const knobX = side * (w / 2 - 0.006);
        const knob = cyl(0.024, 0.024, 0.022, 10, knobX, legH + apronH * 0.5, 0, MAT.charcoal);
        knob.rotation.z = Math.PI / 2;
        g.add(knob);
        const cap = cyl(0.009, 0.009, 0.026, 8, knobX, legH + apronH * 0.5, 0, MAT.chrome);
        cap.rotation.z = Math.PI / 2;
        g.add(cap);
      });

      // Coussin rembourré bombé
      const cush = createCushion(w, cushH, d, primaryMat, { segsW: 10, segsH: 8 });
      cush.position.set(0, legH + apronH, 0);
      g.add(cush);

      return g;
    }
  },

  floor_lamp: {
    type: 'floor_lamp',
    name: 'Lampadaire 5 branches',
    category: 'salon',
    defaultDims: { w: 0.78, h: 1.90, d: 0.62 },
    defaultColor: 'chrome',
    desc: 'Lampadaire arqué chromé à 5 bras souples, socle rond lesté, coupoles métalliques creuses et ampoules chaudes (sans PointLight).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const baseR = Math.max(0.09, Math.min(w, d) * 0.24);
      const baseH = Math.min(0.048, h * 0.035);
      const baseX = Math.max(0, w * 0.5 - baseR - 0.01) * 0.78;
      const baseZ = -Math.max(0, d * 0.5 - baseR - 0.01) * 0.78;

      // Patin inférieur noir antidérapant + socle rond lourd chanfreiné
      g.add(cyl(baseR, baseR * 1.02, 0.010, 24, baseX, 0.005, baseZ, MAT.blackMetal));
      g.add(cyl(baseR * 0.86, baseR, baseH - 0.010, 24, baseX, 0.010 + (baseH - 0.010) / 2, baseZ, primaryMat));
      g.add(cyl(baseR * 0.24, baseR * 0.34, 0.022, 16, baseX, baseH + 0.011, baseZ, primaryMat));

      // Mât vertical inférieur gainé sombre jusqu'à la bague de distribution (~40 % de h)
      const collarY = Math.max(baseH + 0.20, h * 0.40);
      g.add(cyl(0.015, 0.018, collarY - baseH - 0.02, 14, baseX, baseH + 0.02 + (collarY - baseH - 0.02) / 2, baseZ, MAT.charcoal));
      // Bague chromée étagée de répartition des 5 branches
      g.add(cyl(0.024, 0.020, 0.036, 16, baseX, collarY, baseZ, primaryMat));
      g.add(cyl(0.019, 0.024, 0.016, 16, baseX, collarY + 0.026, baseZ, primaryMat));

      // 5 bras tubulaires arqués regroupés au départ puis déployés vers -X / +Z (paramétriques dans [-w/2..+w/2, -d/2..+d/2])
      const domeR = Math.max(0.038, Math.min(0.068, Math.min(w, d) * 0.092));
      const domeGeom = createThickDomeGeom(domeR, Math.max(0.005, domeR * 0.14));
      const reachLeftX = -w * 0.5 + domeR + 0.01;
      const reachFrontZ = d * 0.5 - domeR - 0.01;
      const reachBackZ = -d * 0.5 + domeR + 0.01;
      const branches = [
        { fx: 0.96, fz: -0.18, fy: 0.95, tiltZ: 0.42, tiltX: -0.06 },
        { fx: 0.78, fz: 0.18, fy: 0.90, tiltZ: 0.46, tiltX: 0.10 },
        { fx: 0.56, fz: 0.58, fy: 0.83, tiltZ: 0.36, tiltX: 0.24 },
        { fx: 0.38, fz: 0.86, fy: 0.76, tiltZ: 0.24, tiltX: 0.36 },
        { fx: 0.62, fz: -0.52, fy: 0.80, tiltZ: 0.38, tiltX: -0.22 },
      ];

      for (const b of branches) {
        const tx = baseX + (reachLeftX - baseX) * b.fx;
        const tz = b.fz >= 0 ? baseZ + (reachFrontZ - baseZ) * b.fz : baseZ + (reachBackZ - baseZ) * (-b.fz);
        const ty = Math.min(h - domeR - 0.01, h * b.fy);
        const p0 = new THREE.Vector3(baseX, collarY + 0.025, baseZ);
        const p1 = new THREE.Vector3(baseX + (tx - baseX) * 0.05, collarY + (ty - collarY) * 0.40, baseZ + (tz - baseZ) * 0.05);
        const p2 = new THREE.Vector3(baseX + (tx - baseX) * 0.36, ty + (h - ty) * 0.55, baseZ + (tz - baseZ) * 0.36);
        const p3 = new THREE.Vector3(tx, ty + domeR * 0.95, tz);
        const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, Math.max(0.0045, domeR * 0.10), 8, false), primaryMat);
        tube.castShadow = true;
        g.add(tube);

        // Ensemble coupole orientable + rotule + ampoule chaude émissive (zéro PointLight)
        const headGroup = new THREE.Group();
        headGroup.position.set(tx, ty, tz);
        headGroup.rotation.set(b.tiltX, 0, b.tiltZ);

        const swivel = cyl(domeR * 0.18, domeR * 0.24, domeR * 0.42, 10, 0, domeR * 1.05, 0, primaryMat);
        headGroup.add(swivel);

        const shade = new THREE.Mesh(domeGeom, primaryMat);
        shade.castShadow = true;
        shade.receiveShadow = true;
        headGroup.add(shade);

        const bulb = new THREE.Mesh(new THREE.SphereGeometry(domeR * 0.42, 12, 10), MAT.warmBulb);
        bulb.position.set(0, -domeR * 0.12, 0);
        headGroup.add(bulb);

        g.add(headGroup);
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
    desc: 'Grand bureau d\'angle en L chanfreiné sur piètement cadre métal avec écran PC encadré et clavier.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const topT = Math.min(0.036, h * 0.06);
      const topD = Math.min(0.65, d * 0.36);
      const wingW = Math.min(0.65, w * 0.48);

      // Plateau principal Nord chanfreiné (-Z)
      const northTop = createRoundedBox(w, topT, topD, 0.014, primaryMat, { bevel: 0.005, segments: 5 });
      northTop.position.set(0, h - topT, -d / 2 + topD / 2);
      g.add(northTop);

      // Aile Est (+X) légèrement décalée de 1 mm en Y/Z pour éviter tout Z-fighting
      const wingD = Math.max(0.20, d - topD - 0.002);
      const eastTop = createRoundedBox(wingW, topT, wingD, 0.014, primaryMat, { bevel: 0.005, segments: 5 });
      eastTop.position.set(w / 2 - wingW / 2, h - topT, -d / 2 + topD + 0.002 + wingD / 2);
      g.add(eastTop);

      // Piètement cadre métal gauche (-X) avec patins et barre basse
      const frameT = 0.032;
      const legH = h - topT;
      g.add(box(-w / 2 + 0.04, -w / 2 + 0.04 + frameT, 0, legH, -d / 2 + 0.05, -d / 2 + 0.05 + frameT, primaryMat));
      g.add(box(-w / 2 + 0.04, -w / 2 + 0.04 + frameT, 0, legH, -d / 2 + topD - 0.08, -d / 2 + topD - 0.08 + frameT, primaryMat));
      g.add(box(-w / 2 + 0.04, -w / 2 + 0.04 + frameT, 0.04, 0.075, -d / 2 + 0.05, -d / 2 + topD - 0.05, primaryMat));

      // Piètement cadre métal extrémité aile Est (+Z)
      const ex1 = w / 2 - wingW + 0.04;
      const ex2 = w / 2 - 0.04;
      g.add(box(ex1, ex1 + frameT, 0, legH, d / 2 - 0.08, d / 2 - 0.08 + frameT, primaryMat));
      g.add(box(ex2 - frameT, ex2, 0, legH, d / 2 - 0.08, d / 2 - 0.08 + frameT, primaryMat));
      g.add(box(ex1, ex2, 0.04, 0.075, d / 2 - 0.08, d / 2 - 0.08 + frameT, primaryMat));

      // Pied d'angle arrière droit
      const cxLeg = createTaperedLeg(0.022, 0.018, legH, MAT.charcoal, { segments: 8 });
      cxLeg.position.set(w / 2 - 0.06, 0, -d / 2 + 0.06);
      g.add(cxLeg);

      // Écran PC fin encadré sur l'aile Est orienté vers -X
      const monZ = Math.min(d / 2 - 0.34, 0.30);
      const monX = w / 2 - 0.17;
      g.add(box(monX - 0.06, monX + 0.06, h, h + 0.012, monZ - 0.10, monZ + 0.10, MAT.charcoal));
      g.add(box(monX - 0.014, monX + 0.022, h + 0.012, h + 0.16, monZ - 0.026, monZ + 0.026, primaryMat));
      const monFrame = createFramePanel(0.56, 0.34, 0.028, 0.018, MAT.charcoal, MAT.tintedGlass, { recess: 0.006 });
      monFrame.rotation.y = -Math.PI / 2;
      monFrame.position.set(monX, h + 0.26, monZ);
      g.add(monFrame);

      // Clavier fin et tapis de souris
      const kbX = w / 2 - wingW + 0.16;
      g.add(box(kbX - 0.07, kbX + 0.07, h, h + 0.014, monZ - 0.18, monZ + 0.18, MAT.charcoal));
      g.add(box(kbX - 0.08, kbX + 0.08, h + 0.001, h + 0.004, monZ + 0.20, monZ + 0.36, MAT.blackMetal));

      return g;
    }
  },

  office_chair: {
    type: 'office_chair',
    name: 'Chaise de bureau',
    category: 'salon',
    defaultDims: { w: 0.50, h: 1.02, d: 0.50 },
    defaultColor: 'charcoal',
    desc: 'Fauteuil de bureau pivotant ergonomique sur pied étoile 5 branches à roulettes, dossier haut galbé et accoudoirs.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const wheelR = 0.024;
      const baseRadius = Math.max(0.18, Math.min(w, d) * 0.48);
      const hubY = 0.075;
      const seatY = 0.42;
      const seatH = 0.082;

      // Étoile 5 branches + 5 roulettes doubles
      g.add(cyl(0.036, 0.042, 0.055, 10, 0, hubY, 0, MAT.blackMetal));
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const ax = Math.cos(ang) * baseRadius;
        const az = Math.sin(ang) * baseRadius;
        addStrut(g, new THREE.Vector3(0, hubY, 0), new THREE.Vector3(ax, wheelR * 1.45, az), 0.014, MAT.blackMetal, 6);
        // Roulette double cylindrique
        const wheel = cyl(wheelR, wheelR, 0.032, 10, ax, wheelR, az, MAT.charcoal);
        wheel.rotation.x = Math.PI / 2;
        wheel.rotation.y = ang;
        g.add(wheel);
      }

      // Vérin pneumatique + boîtier bascule + manette
      g.add(cyl(0.024, 0.028, (seatY - hubY) * 0.55, 10, 0, hubY + (seatY - hubY) * 0.28, 0, MAT.blackMetal));
      g.add(cyl(0.016, 0.018, (seatY - hubY) * 0.52, 10, 0, hubY + (seatY - hubY) * 0.76, 0, MAT.chrome));
      g.add(box(-0.08, 0.08, seatY - 0.045, seatY + 0.005, -0.09, 0.08, MAT.blackMetal));
      addStrut(g, new THREE.Vector3(0.07, seatY - 0.025, 0), new THREE.Vector3(w * 0.36, seatY - 0.04, 0.04), 0.006, MAT.blackMetal, 6);

      // Assise coussin ergonomique bombé
      const seat = createCushion(w * 0.88, seatH, d * 0.86, primaryMat, { segsW: 10, segsH: 8 });
      seat.position.set(0, seatY, 0.02);
      g.add(seat);

      // Montant dorsal noir courbe reliant le mécanisme au dossier
      const backZ = -d * 0.28;
      addStrut(g, new THREE.Vector3(0, seatY - 0.02, -0.08), new THREE.Vector3(0, seatY + 0.06, backZ - 0.02), 0.020, MAT.blackMetal, 6);
      addStrut(g, new THREE.Vector3(0, seatY + 0.06, backZ - 0.02), new THREE.Vector3(0, h * 0.74, backZ - 0.04), 0.018, MAT.blackMetal, 6);

      // Dossier haut galbé incliné (plafonné à h)
      const headH = Math.min(0.14, h * 0.14);
      const backH = Math.max(0.28, h - (seatY + seatH * 0.4) - headH * 0.55);
      const back = createCushion(w * 0.84, backH, Math.min(0.11, d * 0.22), primaryMat, { segsW: 10, segsH: 8 });
      back.position.set(0, seatY + seatH * 0.45, backZ);
      back.rotation.x = -0.14;
      g.add(back);

      // Appuie-tête intégré
      const headPadY = Math.min(h - headH, seatY + seatH * 0.45 + backH - headH * 0.32);
      const headPad = createCushion(w * 0.52, headH, Math.min(0.09, d * 0.18), primaryMat, { segsW: 10, segsH: 6 });
      headPad.position.set(0, headPadY, backZ - 0.02);
      headPad.rotation.x = -0.08;
      g.add(headPad);

      // 2 accoudoirs boucles noirs incurvés avec manchettes rembourrées
      const armX = w * 0.45;
      const armY = seatY + seatH + 0.14;
      [-1, 1].forEach((side) => {
        const ax = side * armX;
        addStrut(g, new THREE.Vector3(ax * 0.78, seatY + 0.01, -0.06), new THREE.Vector3(ax, armY - 0.02, -0.09), 0.014, MAT.blackMetal, 6);
        addStrut(g, new THREE.Vector3(ax * 0.78, seatY + 0.01, 0.10), new THREE.Vector3(ax, armY - 0.02, 0.11), 0.014, MAT.blackMetal, 6);
        const pad = createRoundedBox(0.064, 0.030, Math.min(0.26, d * 0.54), 0.014, primaryMat, { bevel: 0.008, segments: 5 });
        pad.position.set(ax, armY - 0.01, 0.01);
        g.add(pad);
      });

      return g;
    }
  },

  radiator: {
    type: 'radiator',
    name: 'Radiateur mural',
    category: 'salon',
    defaultDims: { w: 1.00, h: 0.70, d: 0.12 },
    defaultColor: 'whiteFrame',
    desc: 'Radiateur panneau mural blanc à lames verticales profilées, grille supérieure et tête thermostatique.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const yMin = 0.16;
      const yMax = yMin + h;
      const valveSpace = Math.min(0.06, w * 0.08);
      const radW = Math.max(0.20, w - valveSpace);
      const radCX = -valveSpace / 2;
      const bodyD = Math.max(0.04, d * 0.72);
      const backZ = -d / 2 + 0.014;
      const frontZ = backZ + bodyD;

      // 2 pattes murales arrière
      [-radW * 0.34, radW * 0.34].forEach((bx) => {
        g.add(box(radCX + bx - 0.018, radCX + bx + 0.018, yMin + h * 0.18, yMax - h * 0.18, -d / 2, backZ, MAT.rearFurniture));
      });

      // Corps convecteur arrière en retrait
      g.add(box(radCX - radW / 2 + 0.006, radCX + radW / 2 - 0.006, yMin + 0.01, yMax - 0.01, backZ, frontZ - 0.014, MAT.rearFurniture));

      // Lames/colonnes verticales blanches en relief
      const cols = Math.max(6, Math.min(18, Math.round(radW / 0.065)));
      const step = radW / cols;
      const colW = step * 0.78;
      for (let i = 0; i < cols; i++) {
        const cx = radCX - radW / 2 + (i + 0.5) * step;
        const slat = createRoundedBox(colW, h, bodyD * 0.42, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        slat.position.set(cx, yMin, frontZ - bodyD * 0.21);
        g.add(slat);
      }

      // Grille supérieure fine
      g.add(box(radCX - radW / 2, radCX + radW / 2, yMax - 0.018, yMax, backZ, frontZ + 0.002, primaryMat));

      // Tête thermostatique droite contenue dans w/2
      const vy = yMax - 0.075;
      const vz = (backZ + frontZ) / 2;
      const stem = cyl(0.010, 0.010, Math.max(0.018, valveSpace * 0.58), 8, radCX + radW / 2 + valveSpace * 0.26, vy, vz, MAT.chrome);
      stem.rotation.z = Math.PI / 2;
      g.add(stem);
      const head = cyl(0.020, 0.018, 0.036, 10, w / 2 - 0.020, vy, vz, MAT.ceramicWhite);
      head.rotation.x = Math.PI / 2;
      g.add(head);

      return g;
    }
  },

  rug: {
    type: 'rug',
    name: 'Tapis',
    category: 'salon',
    defaultDims: { w: 2.00, h: 0.02, d: 1.40 },
    defaultColor: 'fabricBeige',
    desc: 'Tapis rectangulaire à coins arrondis, bord adouci et fin galon périphérique.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const thickness = Math.max(0.012, h);
      const yOffset = 0.005;
      const radius = Math.min(0.08, w * 0.06, d * 0.06);
      const bevel = Math.min(0.005, thickness * 0.35);

      const trim = createRoundedBox(w, thickness * 0.72, d, radius, MAT.charcoal, { bevel: bevel * 0.8, segments: 6 });
      trim.position.set(0, yOffset, 0);
      g.add(trim);

      const top = createRoundedBox(Math.max(0.05, w - 0.04), thickness, Math.max(0.05, d - 0.04), Math.max(0.02, radius - 0.015), primaryMat, { bevel, segments: 6 });
      top.position.set(0, yOffset + 0.002, 0);
      g.add(top);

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
    desc: 'Caisson bas cuisine avec plinthe anthracite en retrait, portes distinctes, poignées gorges, plan chanfreiné et crédence.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const plinthH = Math.min(0.10, h * 0.12);
      const topT = Math.min(0.038, h * 0.05);
      const doorT = 0.020;
      const bodyFrontZ = d / 2 - doorT - 0.006;

      // Plinthe basse anthracite en retrait
      g.add(box(-w / 2 + 0.01, w / 2 - 0.01, 0, plinthH, -d / 2, bodyFrontZ - 0.055, MAT.charcoal));
      // Caisson principal + fond de joint sombre derrière les portes
      g.add(box(-w / 2, w / 2, plinthH, h - topT, -d / 2, bodyFrontZ, primaryMat));
      g.add(box(-w / 2 + 0.006, w / 2 - 0.006, plinthH + 0.006, h - topT - 0.006, bodyFrontZ, bodyFrontZ + 0.005, MAT.blackMetal));

      // Portes battantes distinctes avec poignées gorges profilées
      const doors = Math.max(1, Math.round(w / 0.58));
      const gap = 0.006;
      const dw = (w - gap * (doors + 1)) / doors;
      const dh = Math.max(0.10, h - topT - plinthH - 0.012);
      for (let i = 0; i < doors; i++) {
        const cx = -w / 2 + gap + i * (dw + gap) + dw / 2;
        const door = createRoundedBox(dw, dh, doorT, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        door.position.set(cx, plinthH + 0.006, bodyFrontZ + 0.006 + doorT / 2);
        g.add(door);

        const handle = createHandle(Math.min(0.22, dw * 0.42), 0.014, 0.012, MAT.charcoal, { style: 'lip' });
        handle.position.set(cx, plinthH + dh - 0.004, bodyFrontZ + 0.006 + doorT - 0.004);
        g.add(handle);
      }

      // Plan de travail ardoise gris moyen chanfreiné + crédence
      const worktop = createRoundedBox(w, topT, d, 0.010, MAT.worktopSlate, { bevel: 0.004, segments: 4 });
      worktop.position.set(0, h - topT, 0);
      g.add(worktop);
      g.add(box(-w / 2, w / 2, h, h + 0.15, -d / 2, -d / 2 + 0.026, MAT.worktopSlate));

      return g;
    }
  },

  kitchen_sink_counter: {
    type: 'kitchen_sink_counter',
    name: 'Linéaire cuisine + Évier',
    category: 'cuisine',
    defaultDims: { w: 3.40, h: 0.90, d: 0.63 },
    defaultColor: 'lightOak',
    desc: 'Linéaire bas avec plinthe en retrait, casseroliers sous évier, plan ardoise découpé, évier composite noir creusé et robinet col de cygne.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const plinthH = Math.min(0.10, h * 0.12);
      const topT = Math.min(0.038, h * 0.05);
      const doorT = 0.020;
      const bodyFrontZ = d / 2 - doorT - 0.006;
      const sw = Math.min(0.74, w * 0.42);
      const sinkD = Math.min(0.42, d * 0.68);
      const sinkFrontZ = sinkD / 2 + 0.02;
      const sinkBackZ = -sinkD / 2 + 0.02;
      const drainerW = sw * 0.34;
      const bowlLeft = -sw / 2 + drainerW;
      const bowlRight = sw / 2 - 0.022;
      const bowlBottomY = h - 0.14;

      // Plinthe basse anthracite en retrait
      g.add(box(-w / 2 + 0.01, w / 2 - 0.01, 0, plinthH, -d / 2, bodyFrontZ - 0.055, MAT.charcoal));
      // Caisson principal découpé autour de la cuve d'évier (zéro traversée bois dans le fond noir)
      const carcassCutY = Math.max(plinthH + 0.02, bowlBottomY - 0.004);
      g.add(box(-w / 2, w / 2, plinthH, carcassCutY, -d / 2, bodyFrontZ, primaryMat));
      if (bowlLeft - 0.01 > -w / 2 + 0.02) {
        g.add(box(-w / 2, bowlLeft - 0.01, carcassCutY, h - topT - 0.01, -d / 2, bodyFrontZ, primaryMat));
      }
      if (w / 2 > bowlRight + 0.03) {
        g.add(box(bowlRight + 0.01, w / 2, carcassCutY, h - topT - 0.01, -d / 2, bodyFrontZ, primaryMat));
      }
      g.add(box(-w / 2 + 0.006, w / 2 - 0.006, plinthH + 0.006, h - topT - 0.006, bodyFrontZ, bodyFrontZ + 0.005, MAT.blackMetal));

      // Façades : portes latérales + 2 grands tiroirs casseroliers centraux si w >= 2.2
      const stackH = Math.max(0.16, h - topT - plinthH - 0.012);
      const gap = 0.006;
      if (w >= 2.2) {
        const centerW = Math.min(1.00, w * 0.36);
        const sideW = (w - centerW - gap * 4) / 2;
        const bays: Array<{ x1: number; x2: number; isDrawers: boolean }> = [
          { x1: -w / 2 + gap, x2: -w / 2 + gap + sideW, isDrawers: false },
          { x1: -centerW / 2, x2: centerW / 2, isDrawers: true },
          { x1: w / 2 - gap - sideW, x2: w / 2 - gap, isDrawers: false },
        ];
        for (const bay of bays) {
          const bw = bay.x2 - bay.x1;
          const cx = (bay.x1 + bay.x2) / 2;
          if (bay.isDrawers) {
            const dh = (stackH - gap) / 2;
            [0, 1].forEach((row) => {
              const dy = plinthH + 0.006 + row * (dh + gap);
              const front = createRoundedBox(bw, dh, doorT, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
              front.position.set(cx, dy, bodyFrontZ + 0.006 + doorT / 2);
              g.add(front);
              const handle = createHandle(Math.min(0.28, bw * 0.34), 0.014, 0.012, MAT.charcoal, { style: 'lip' });
              handle.position.set(cx, dy + dh - 0.006, bodyFrontZ + 0.006 + doorT - 0.004);
              g.add(handle);
            });
          } else {
            const subDoors = bw >= 0.85 ? 2 : 1;
            const sdw = (bw - gap * (subDoors - 1)) / subDoors;
            for (let s = 0; s < subDoors; s++) {
              const scx = bay.x1 + s * (sdw + gap) + sdw / 2;
              const door = createRoundedBox(sdw, stackH, doorT, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
              door.position.set(scx, plinthH + 0.006, bodyFrontZ + 0.006 + doorT / 2);
              g.add(door);
              const handle = createHandle(Math.min(0.20, sdw * 0.40), 0.014, 0.012, MAT.charcoal, { style: 'lip' });
              handle.position.set(scx, plinthH + stackH - 0.004, bodyFrontZ + 0.006 + doorT - 0.004);
              g.add(handle);
            }
          }
        }
      } else {
        const doors = Math.max(1, Math.round(w / 0.6));
        const dw = (w - gap * (doors + 1)) / doors;
        for (let i = 0; i < doors; i++) {
          const cx = -w / 2 + gap + i * (dw + gap) + dw / 2;
          const door = createRoundedBox(dw, stackH, doorT, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
          door.position.set(cx, plinthH + 0.006, bodyFrontZ + 0.006 + doorT / 2);
          g.add(door);
          const handle = createHandle(Math.min(0.20, dw * 0.40), 0.014, 0.012, MAT.charcoal, { style: 'lip' });
          handle.position.set(cx, plinthH + stackH - 0.004, bodyFrontZ + 0.006 + doorT - 0.004);
          g.add(handle);
        }
      }

      // Plan de travail ardoise gris moyen découpé en 4 segments autour de l'évier (zéro coplanarité)
      const wtY = h - topT;
      if (w / 2 - sw / 2 > 0.04) {
        const leftSeg = createRoundedBox(w / 2 - sw / 2, topT, d, 0.008, MAT.worktopSlate, { bevel: 0.004, segments: 4 });
        leftSeg.position.set((-w / 2 - sw / 2) / 2, wtY, 0);
        g.add(leftSeg);
        const rightSeg = createRoundedBox(w / 2 - sw / 2, topT, d, 0.008, MAT.worktopSlate, { bevel: 0.004, segments: 4 });
        rightSeg.position.set((sw / 2 + w / 2) / 2, wtY, 0);
        g.add(rightSeg);
      }
      g.add(box(-sw / 2, sw / 2, wtY, h, -d / 2, sinkBackZ, MAT.worktopSlate));
      g.add(box(-sw / 2, sw / 2, wtY, h, sinkFrontZ, d / 2, MAT.worktopSlate));

      // Crédence ardoise gris moyen
      g.add(box(-w / 2, w / 2, h, h + 0.15, -d / 2, -d / 2 + 0.026, MAT.worktopSlate));

      // Évier composite noir réellement creusé (égouttoir nervuré à gauche + cuve profonde à droite)
      const rimH = 0.010;
      // Rebord fin périphérique
      g.add(box(-sw / 2, sw / 2, h, h + rimH, sinkBackZ, sinkBackZ + 0.024, MAT.blackMetal));
      g.add(box(-sw / 2, sw / 2, h, h + rimH, sinkFrontZ - 0.024, sinkFrontZ, MAT.blackMetal));
      g.add(box(-sw / 2, -sw / 2 + 0.024, h, h + rimH, sinkBackZ + 0.024, sinkFrontZ - 0.024, MAT.blackMetal));
      g.add(box(sw / 2 - 0.024, sw / 2, h, h + rimH, sinkBackZ + 0.024, sinkFrontZ - 0.024, MAT.blackMetal));
      // Égouttoir gauche + nervures
      g.add(box(-sw / 2 + 0.022, bowlLeft, h - 0.012, h + 0.002, sinkBackZ + 0.022, sinkFrontZ - 0.022, MAT.blackMetal));
      for (let r = 0; r < 4; r++) {
        const rz = sinkBackZ + 0.065 + (r / 3) * (sinkD - 0.13);
        g.add(box(-sw / 2 + 0.04, bowlLeft - 0.02, h + 0.002, h + 0.006, rz - 0.006, rz + 0.006, MAT.charcoal));
      }
      g.add(box(bowlLeft, bowlRight, bowlBottomY, bowlBottomY + 0.018, sinkBackZ + 0.022, sinkFrontZ - 0.022, MAT.blackMetal));
      g.add(box(bowlLeft, bowlLeft + 0.016, bowlBottomY + 0.018, h, sinkBackZ + 0.022, sinkFrontZ - 0.022, MAT.blackMetal));
      g.add(box(bowlRight - 0.016, bowlRight, bowlBottomY + 0.018, h, sinkBackZ + 0.022, sinkFrontZ - 0.022, MAT.blackMetal));
      g.add(box(bowlLeft + 0.016, bowlRight - 0.016, bowlBottomY + 0.018, h, sinkBackZ + 0.022, sinkBackZ + 0.038, MAT.blackMetal));
      g.add(box(bowlLeft + 0.016, bowlRight - 0.016, bowlBottomY + 0.018, h, sinkFrontZ - 0.038, sinkFrontZ - 0.022, MAT.blackMetal));
      // Bonde chromée au fond de la cuve + trop-plein chromé sur la paroi arrière
      const bowlCX = (bowlLeft + bowlRight) / 2;
      g.add(cyl(0.028, 0.028, 0.006, 12, bowlCX, bowlBottomY + 0.021, 0.02, MAT.chrome));
      g.add(box(bowlCX - 0.038, bowlCX + 0.038, h - 0.028, h - 0.008, sinkBackZ + 0.039, sinkBackZ + 0.044, MAT.chrome));

      // Robinet mitigeur chromé col de cygne (TubeGeometry) + manette latérale
      const tapZ = -d / 2 + 0.085;
      g.add(cyl(0.018, 0.022, 0.085, 10, bowlCX, h + 0.042, tapZ, MAT.chrome));
      const spoutCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(bowlCX, h + 0.08, tapZ),
        new THREE.Vector3(bowlCX, h + 0.25, tapZ),
        new THREE.Vector3(bowlCX, h + 0.30, tapZ + 0.065),
        new THREE.Vector3(bowlCX, h + 0.24, tapZ + 0.14),
        new THREE.Vector3(bowlCX, h + 0.19, tapZ + 0.145),
      ]);
      const spout = new THREE.Mesh(new THREE.TubeGeometry(spoutCurve, 12, 0.009, 8, false), MAT.chrome);
      spout.castShadow = true;
      g.add(spout);
      addStrut(
        g,
        new THREE.Vector3(bowlCX + 0.016, h + 0.065, tapZ),
        new THREE.Vector3(bowlCX + 0.072, h + 0.115, tapZ + 0.01),
        0.005,
        MAT.chrome,
        6
      );

      return g;
    }
  },

  kitchen_hob_counter: {
    type: 'kitchen_hob_counter',
    name: 'Linéaire cuisine + Plaque',
    category: 'cuisine',
    defaultDims: { w: 1.92, h: 0.90, d: 0.63 },
    defaultColor: 'lightOak',
    desc: 'Linéaire bas avec plinthe en retrait, tiroirs casseroliers, plan chanfreiné et plaque induction 4 foyers.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const plinthH = Math.min(0.10, h * 0.12);
      const topT = Math.min(0.038, h * 0.05);
      const doorT = 0.020;
      const bodyFrontZ = d / 2 - doorT - 0.006;
      const gap = 0.006;
      const stackH = Math.max(0.16, h - topT - plinthH - 0.012);

      // Plinthe basse anthracite en retrait
      g.add(box(-w / 2 + 0.01, w / 2 - 0.01, 0, plinthH, -d / 2, bodyFrontZ - 0.055, MAT.charcoal));
      // Caisson principal + fond de joint sombre
      g.add(box(-w / 2, w / 2, plinthH, h - topT, -d / 2, bodyFrontZ, primaryMat));
      g.add(box(-w / 2 + 0.006, w / 2 - 0.006, plinthH + 0.006, h - topT - 0.006, bodyFrontZ, bodyFrontZ + 0.005, MAT.blackMetal));

      // Façades : 2 tiroirs casseroliers côté plaque (-0.25) + porte adjacente
      const hobW = Math.min(0.60, w * 0.45);
      const hobX = w >= 1.2 ? -0.25 : 0;
      if (w >= 1.25) {
        const leftW = Math.max(0.45, Math.min(0.95, w * 0.50));
        const rightW = w - leftW - gap * 3;
        const dh = (stackH - gap) / 2;
        const lx = -w / 2 + gap + leftW / 2;
        [0, 1].forEach((row) => {
          const dy = plinthH + 0.006 + row * (dh + gap);
          const front = createRoundedBox(leftW, dh, doorT, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
          front.position.set(lx, dy, bodyFrontZ + 0.006 + doorT / 2);
          g.add(front);
          const handle = createHandle(Math.min(0.26, leftW * 0.34), 0.014, 0.012, MAT.charcoal, { style: 'lip' });
          handle.position.set(lx, dy + dh - 0.006, bodyFrontZ + 0.006 + doorT - 0.004);
          g.add(handle);
        });
        if (rightW > 0.25) {
          const rx = w / 2 - gap - rightW / 2;
          const door = createRoundedBox(rightW, stackH, doorT, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
          door.position.set(rx, plinthH + 0.006, bodyFrontZ + 0.006 + doorT / 2);
          g.add(door);
          const handle = createHandle(Math.min(0.20, rightW * 0.40), 0.014, 0.012, MAT.charcoal, { style: 'lip' });
          handle.position.set(rx, plinthH + stackH - 0.004, bodyFrontZ + 0.006 + doorT - 0.004);
          g.add(handle);
        }
      } else {
        const door = createRoundedBox(w - gap * 2, stackH, doorT, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        door.position.set(0, plinthH + 0.006, bodyFrontZ + 0.006 + doorT / 2);
        g.add(door);
        const handle = createHandle(Math.min(0.22, w * 0.38), 0.014, 0.012, MAT.charcoal, { style: 'lip' });
        handle.position.set(0, plinthH + stackH - 0.004, bodyFrontZ + 0.006 + doorT - 0.004);
        g.add(handle);
      }

      // Plan de travail ardoise gris moyen chanfreiné + crédence
      const worktop = createRoundedBox(w, topT, d, 0.010, MAT.worktopSlate, { bevel: 0.004, segments: 4 });
      worktop.position.set(0, h - topT, 0);
      g.add(worktop);
      g.add(box(-w / 2, w / 2, h, h + 0.15, -d / 2, -d / 2 + 0.026, MAT.worktopSlate));

      // Plaque induction noire détaillée (cadre chanfreiné + vitre + 4 anneaux foyers + bandeau tactile)
      const hobD = Math.min(0.50, d * 0.78);
      const hobFrame = createRoundedBox(hobW, 0.010, hobD, 0.012, MAT.blackMetal, { bevel: 0.003, segments: 4 });
      hobFrame.position.set(hobX, h, 0.01);
      g.add(hobFrame);

      g.add(box(hobX - hobW / 2 + 0.014, hobX + hobW / 2 - 0.014, h + 0.010, h + 0.012, 0.01 - hobD / 2 + 0.014, 0.01 + hobD / 2 - 0.014, MAT.tintedGlass));

      const zoneOffsets: Array<[number, number, number]> = [
        [-hobW * 0.24, -hobD * 0.18, Math.min(0.085, hobW * 0.14)],
        [hobW * 0.24, -hobD * 0.18, Math.min(0.072, hobW * 0.12)],
        [-hobW * 0.24, hobD * 0.16, Math.min(0.072, hobW * 0.12)],
        [hobW * 0.24, hobD * 0.16, Math.min(0.095, hobW * 0.155)],
      ];
      for (const [zx, zz, zr] of zoneOffsets) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(zr, 0.0035, 6, 12), MAT.silver);
        ring.rotation.x = Math.PI / 2;
        ring.position.set(hobX + zx, h + 0.014, 0.01 + zz);
        g.add(ring);
      }

      // Bandeau commandes tactiles discret
      g.add(box(hobX - hobW * 0.22, hobX + hobW * 0.22, h + 0.012, h + 0.015, 0.01 + hobD / 2 - 0.052, 0.01 + hobD / 2 - 0.030, MAT.ledDiffuser));

      return g;
    }
  },

  kitchen_upper: {
    type: 'kitchen_upper',
    name: 'Meubles hauts cuisine',
    category: 'cuisine',
    defaultDims: { w: 2.05, h: 0.75, d: 0.35 },
    defaultColor: 'lightOak',
    desc: 'Ensemble haut de cuisine fidèle aux photos : 4 portes noires fixes (poignées alu en bas), niche bois ouverte sous la porte gauche et étagères bois débordantes sur panneau mural à droite.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const baseY = 1.50;
      const shelfUnitGap = 0.004;
      const cabW = w * 0.78;
      const cabX1 = -w / 2;
      const cabX2 = cabX1 + cabW;
      const handleProj = Math.min(0.012, d * 0.05);
      const doorT = Math.min(0.022, d * 0.10);
      const zGap = 0.006;
      const doorFrontZ = d / 2 - handleProj;
      const doorBackZ = doorFrontZ - doorT;
      const carcassFrontZ = doorBackZ - zGap;
      const boardT = Math.min(0.022, cabW * 0.025, h * 0.04);

      // 4 baies proportionnelles aux photos (26.5% / 26.5% / 23.5% / 23.5%)
      const bayRatios = [0.265, 0.265, 0.235, 0.235];
      const doorGap = 0.006;
      const bay1W = cabW * bayRatios[0];
      const nicheH = h * 0.36;
      const nicheTopY = baseY + nicheH;

      // Caisson principal bois (baies 2 à 4 pleine hauteur) piloté par primaryMat
      g.add(box(cabX1 + bay1W, cabX2, baseY, baseY + h, -d / 2, carcassFrontZ, primaryMat));
      // Caisson supérieur bois de la baie 1 (au-dessus de la niche livres)
      g.add(box(cabX1, cabX1 + bay1W, nicheTopY, baseY + h, -d / 2, carcassFrontZ, primaryMat));

      // Niche ouverte bois creusée sous la porte gauche (5 panneaux distincts, zéro Z-fighting)
      g.add(box(cabX1, cabX1 + bay1W, baseY, baseY + boardT, -d / 2, doorBackZ, primaryMat));
      g.add(box(cabX1, cabX1 + bay1W, nicheTopY - boardT, nicheTopY, -d / 2, doorBackZ, primaryMat));
      g.add(box(cabX1, cabX1 + boardT, baseY + boardT, nicheTopY - boardT, -d / 2, doorBackZ, primaryMat));
      g.add(box(cabX1 + bay1W - boardT, cabX1 + bay1W, baseY + boardT, nicheTopY - boardT, -d / 2, doorBackZ, primaryMat));
      g.add(box(cabX1 + boardT, cabX1 + bay1W - boardT, baseY + boardT, nicheTopY - boardT, -d / 2, -d / 2 + boardT, primaryMat));

      // Fond de joint discret sombre derrière les 4 portes fixes (crée des fentes propres)
      g.add(box(cabX1 + 0.008, cabX2 - 0.008, nicheTopY + 0.008, baseY + h - 0.008, carcassFrontZ + 0.001, carcassFrontZ + 0.004, MAT.blackMetal));
      g.add(box(cabX1 + bay1W + 0.008, cabX2 - 0.008, baseY + 0.008, nicheTopY + 0.008, carcassFrontZ + 0.001, carcassFrontZ + 0.004, MAT.blackMetal));

      // 4 portes fixes noir mat (MAT.charcoal) + poignées gorges alu horizontales (MAT.silver) centrées en bas
      let cursorX = cabX1;
      for (let i = 0; i < bayRatios.length; i++) {
        const bw = cabW * bayRatios[i];
        const dx1 = cursorX + (i === 0 ? 0.004 : doorGap * 0.5);
        const dx2 = cursorX + bw - (i === bayRatios.length - 1 ? 0.004 : doorGap * 0.5);
        const dy1 = i === 0 ? nicheTopY + 0.004 : baseY + 0.004;
        const dy2 = baseY + h - 0.004;
        g.add(box(dx1, dx2, dy1, dy2, doorBackZ, doorFrontZ, MAT.charcoal));

        // Poignée profilée alu centrée sur le chant inférieur
        const handleW = Math.max(0.06, (dx2 - dx1) * 0.34);
        const hcx = (dx1 + dx2) * 0.5;
        g.add(box(hcx - handleW * 0.5, hcx + handleW * 0.5, dy1 - 0.002, dy1 + 0.011, doorFrontZ + 0.001, d / 2, MAT.silver));
        cursorX += bw;
      }

      // Étagères murales bois à droite (+X), plus fines en profondeur, panneau mural + 2 tablettes débordantes
      const shelfStartX = cabX2 + shelfUnitGap;
      const shelfW = w / 2 - shelfStartX;
      if (shelfW > 0.05) {
        const shelfD = Math.max(0.12, Math.min(d, d * 0.64));
        const backT = Math.min(0.022, shelfD * 0.14);
        const shelfT = Math.min(0.032, h * 0.055);
        const panelY1 = baseY + h * 0.10;
        const panelY2 = baseY + h * 0.90;
        const backW = shelfW * 0.78;
        g.add(box(shelfStartX, shelfStartX + backW, panelY1, panelY2, -d / 2, -d / 2 + backT, primaryMat));

        const shelfYs = [
          panelY1 + (panelY2 - panelY1) * 0.25,
          panelY1 + (panelY2 - panelY1) * 0.76,
        ];
        for (const sy of shelfYs) {
          g.add(box(shelfStartX, w / 2, sy, sy + shelfT, -d / 2 + backT + 0.002, -d / 2 + shelfD, primaryMat));
        }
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
    desc: 'Presqu\'île snack en L bois clair chanfreiné (décroché Sud-Est libre), panneau Est anthracite et pied métal noir.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const topT = Math.min(0.046, h * 0.06);
      const backD = d * 0.44;
      const wingD = Math.max(0.15, d - backD - 0.002);
      const wingW = Math.max(0.20, w * 0.58);

      // Bandeau Nord plein chanfreiné (-w/2..+w/2, -d/2..-d/2+backD)
      const backTop = createRoundedBox(w, topT, backD, 0.010, primaryMat, { bevel: 0.004, segments: 5 });
      backTop.position.set(0, h - topT, -d / 2 + backD / 2);
      g.add(backTop);

      // Avancée Sud-Ouest chanfreinée (-w/2..w*0.08, décroché Sud-Est libre)
      const frontTop = createRoundedBox(wingW, topT, wingD, 0.012, primaryMat, { bevel: 0.004, segments: 5 });
      frontTop.position.set(-w / 2 + wingW / 2, h - topT, -d / 2 + backD + 0.002 + wingD / 2);
      g.add(frontTop);

      // Panneau de fond anthracite contre le muret Est + plinthe basse
      g.add(box(w / 2 - 0.06, w / 2, 0.06, h - topT, -d / 2, -d / 2 + backD, MAT.charcoal));
      g.add(box(w / 2 - 0.05, w / 2, 0, 0.06, -d / 2, -d / 2 + backD - 0.02, MAT.blackMetal));

      // Pied métal noir carré à l'angle Sud-Ouest avec platine haute et patin sol
      const legX = -w / 2 + 0.09;
      const legZ = d / 2 - 0.06;
      const leg = createTaperedLeg(0.042, 0.040, h - topT - 0.008, MAT.blackMetal, { square: true });
      leg.position.set(legX, 0.008, legZ);
      g.add(leg);
      g.add(box(legX - 0.042, legX + 0.042, 0, 0.010, legZ - 0.042, legZ + 0.042, MAT.charcoal));
      g.add(box(legX - 0.062, legX + 0.062, h - topT - 0.016, h - topT, legZ - 0.062, legZ + 0.062, MAT.charcoal));

      return g;
    }
  },

  oven_column: {
    type: 'oven_column',
    name: 'Colonne Four + Micro-ondes',
    category: 'cuisine',
    defaultDims: { w: 0.70, h: 2.20, d: 0.63 },
    defaultColor: 'lightOak',
    desc: 'Colonne haute bois (modifiable) avec portes noires fixes en façade (-Z), four et micro-ondes inox détaillés.',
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

      // Enfants directs THREE.Mesh conservés strictement pour la compatibilité tests :
      // 1 caisson primaryMat + 2 portes MAT.charcoal + 2 façades inox MAT.silver
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      if (ovenY1 - doorGapY > doorMargin + 0.05) {
        g.add(box(doorX1, doorX2, doorMargin, ovenY1 - doorGapY, doorZ1, doorZ2, MAT.charcoal));
      }
      if (h - doorMargin > microY2 + doorGapY + 0.05) {
        g.add(box(doorX1, doorX2, microY2 + doorGapY, h - doorMargin, doorZ1, doorZ2, MAT.charcoal));
      }
      g.add(box(-w / 2 + 0.05, w / 2 - 0.05, ovenY1, ovenY2, -d / 2 - 0.02, -d / 2 + 0.01, MAT.silver));
      g.add(box(-w / 2 + 0.05, w / 2 - 0.05, microY1, microY2, -d / 2 - 0.02, -d / 2 + 0.01, MAT.silver));

      // Détails anti-cubiques placés dans un sous-groupe (ne modifie pas le comptage direct des enfants de g)
      const details = new THREE.Group();
      // Plinthe basse noire en retrait sur la façade -Z
      details.add(box(doorX1 + 0.01, doorX2 - 0.01, 0, 0.08, -d / 2 - 0.026, -d / 2 - 0.020, MAT.blackMetal));

      // Poignées profilées discrètes sur les portes basse et haute (-Z)
      const botHandle = createHandle(Math.min(0.24, w * 0.36), 0.014, 0.012, MAT.blackMetal, { style: 'lip' });
      botHandle.rotation.y = Math.PI;
      botHandle.position.set(0, ovenY1 - doorGapY - 0.016, doorZ1);
      details.add(botHandle);

      const topHandle = createHandle(Math.min(0.24, w * 0.36), 0.014, 0.012, MAT.blackMetal, { style: 'lip' });
      topHandle.rotation.y = Math.PI;
      topHandle.position.set(0, microY2 + doorGapY + 0.016, doorZ1);
      details.add(topHandle);

      // Four détaillé (bandeau haut + 2 boutons rotatifs + afficheur LED + vitre fumée + barre poignée chromée)
      const appFrontZ = -d / 2 - 0.020;
      const appInnerW = w - 0.14;
      details.add(box(-appInnerW / 2, appInnerW / 2, ovenY1 + 0.04, ovenY2 - 0.11, appFrontZ - 0.006, appFrontZ - 0.001, MAT.tintedGlass));
      const ovenHandle = createHandle(Math.min(0.42, appInnerW * 0.80), 0.018, 0.024, MAT.chrome, { style: 'bar', orientation: 'horizontal' });
      ovenHandle.rotation.y = Math.PI;
      ovenHandle.position.set(0, ovenY2 - 0.145, appFrontZ - 0.004);
      details.add(ovenHandle);
      // Boutons rotatifs + horloge LED
      details.add(box(-0.06, 0.06, ovenY2 - 0.072, ovenY2 - 0.038, appFrontZ - 0.006, appFrontZ - 0.001, MAT.ledDiffuser));
      [-appInnerW * 0.30, appInnerW * 0.30].forEach((kx) => {
        const dial = cyl(0.016, 0.016, 0.016, 10, kx, ovenY2 - 0.055, appFrontZ - 0.008, MAT.chrome);
        dial.rotation.x = Math.PI / 2;
        details.add(dial);
      });

      // Micro-ondes détaillé (vitre gauche + clavier droit LED & molette)
      details.add(box(-appInnerW / 2, appInnerW * 0.24, microY1 + 0.04, microY2 - 0.04, appFrontZ - 0.006, appFrontZ - 0.001, MAT.tintedGlass));
      details.add(box(appInnerW * 0.30, appInnerW / 2 - 0.01, microY2 - 0.10, microY2 - 0.06, appFrontZ - 0.006, appFrontZ - 0.001, MAT.ledDiffuser));
      const mwDial = cyl(0.018, 0.018, 0.016, 10, appInnerW * 0.40, microY1 + 0.13, appFrontZ - 0.008, MAT.chrome);
      mwDial.rotation.x = Math.PI / 2;
      details.add(mwDial);

      g.add(details);
      return g;
    }
  },

  fridge: {
    type: 'fridge',
    name: 'Réfrigérateur',
    category: 'cuisine',
    defaultDims: { w: 0.80, h: 1.95, d: 0.63 },
    defaultColor: 'silver',
    desc: 'Réfrigérateur gris inox 2 portes chanfreinées avec longues poignées barres verticales (+Z), joint sombre et bandeau LED.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const footH = Math.min(0.04, h * 0.03);
      const handleProj = Math.min(0.036, d * 0.065);
      const doorD = Math.min(0.048, d * 0.09);
      const gasketD = 0.008;
      const bodyFrontZ = d / 2 - handleProj - doorD - gasketD;
      const doorZCenter = bodyFrontZ + gasketD + doorD / 2;

      // 4 pieds bas + grille ventilation sombre
      g.add(box(-w / 2 + 0.04, w / 2 - 0.04, 0, footH, -d / 2 + 0.04, bodyFrontZ - 0.02, MAT.charcoal));

      // Caisson inox chanfreiné
      const body = createRoundedBox(w, h - footH, bodyFrontZ + d / 2, 0.012, primaryMat, { bevel: 0.004, segments: 5 });
      body.position.set(0, footH, -d / 2 + (bodyFrontZ + d / 2) / 2);
      g.add(body);

      // Joint périmétrique sombre en retrait
      g.add(box(-w / 2 + 0.010, w / 2 - 0.010, footH + 0.010, h - 0.010, bodyFrontZ, bodyFrontZ + gasketD, MAT.charcoal));

      // 2 portes chanfreinées (congélateur bas ~40 %, réfrigérateur haut ~60 %)
      const splitY = footH + (h - footH) * 0.40;
      const botDoor = createRoundedBox(w - 0.008, splitY - footH - 0.016, doorD, 0.012, primaryMat, { bevel: 0.005, segments: 5 });
      botDoor.position.set(0, footH + 0.008, doorZCenter);
      g.add(botDoor);

      const topDoor = createRoundedBox(w - 0.008, h - splitY - 0.014, doorD, 0.012, primaryMat, { bevel: 0.005, segments: 5 });
      topDoor.position.set(0, splitY + 0.008, doorZCenter);
      g.add(topDoor);

      // 2 longues poignées barres verticales côté droit (+X) contenues dans d/2
      const doorFrontZ = bodyFrontZ + gasketD + doorD;
      const handleX = w / 2 - 0.068;
      const topH = Math.min(0.42, (h - splitY) * 0.44);
      const hTop = createHandle(0.020, topH, handleProj, MAT.chrome, { style: 'bar', orientation: 'vertical' });
      hTop.position.set(handleX, splitY + 0.12 + topH / 2, doorFrontZ);
      g.add(hTop);

      const botH = Math.min(0.32, (splitY - footH) * 0.46);
      const hBot = createHandle(0.020, botH, handleProj, MAT.chrome, { style: 'bar', orientation: 'vertical' });
      hBot.position.set(handleX, splitY - 0.08 - botH / 2, doorFrontZ);
      g.add(hBot);

      // Bandeau logo / affichage discret en haut de la porte supérieure
      g.add(box(-0.08, 0.08, h - 0.14, h - 0.105, doorFrontZ, doorFrontZ + 0.004, MAT.charcoal));
      g.add(box(-0.04, 0.04, h - 0.130, h - 0.115, doorFrontZ + 0.004, doorFrontZ + 0.007, MAT.ledDiffuser));

      return g;
    }
  },

  bar_stool: {
    type: 'bar_stool',
    name: 'Tabouret de bar',
    category: 'cuisine',
    defaultDims: { w: 0.38, h: 0.86, d: 0.36 },
    defaultColor: 'teal',
    desc: 'Tabouret haut scandinave à assise bombée, dossier bas enveloppant (+Z) et piètement trapézoïdal bois clair avec repose-pieds.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const seatY = 0.62;
      const legR = 0.016;
      const topX = w * 0.34;
      const botX = w * 0.42;
      const topFrontZ = -d * 0.34;
      const topBackZ = d * 0.34;
      const botFrontZ = -d * 0.44;
      const botBackZ = d * 0.44;
      const footBarY = 0.18;

      // Piètement trapézoïdal en chêne clair : 2 cadres latéraux fermés + traverses
      [-1, 1].forEach((side) => {
        const tx = side * topX;
        const bx = side * botX;
        addStrut(g, new THREE.Vector3(bx, legR, botFrontZ), new THREE.Vector3(tx, seatY, topFrontZ), legR, MAT.lightOak, 6);
        addStrut(g, new THREE.Vector3(bx, legR, botBackZ), new THREE.Vector3(tx, seatY, topBackZ), legR, MAT.lightOak, 6);
        // Patin/traverse sol joignant les deux pieds latéraux
        addStrut(g, new THREE.Vector3(bx, legR, botFrontZ), new THREE.Vector3(bx, legR, botBackZ), legR * 0.92, MAT.lightOak, 6);
        // Traverse haute sous l'assise
        addStrut(g, new THREE.Vector3(tx, seatY - 0.02, topFrontZ), new THREE.Vector3(tx, seatY - 0.02, topBackZ), legR * 0.85, MAT.lightOak, 6);
      });
      // Traverses sous assise avant/arrière
      addStrut(g, new THREE.Vector3(-topX, seatY - 0.02, topFrontZ), new THREE.Vector3(topX, seatY - 0.02, topFrontZ), legR * 0.85, MAT.lightOak, 6);
      addStrut(g, new THREE.Vector3(-topX, seatY - 0.02, topBackZ), new THREE.Vector3(topX, seatY - 0.02, topBackZ), legR * 0.85, MAT.lightOak, 6);

      // Repose-pieds horizontal avant (-Z) avec fine barre alu anti-usure
      const tFoot = (footBarY - legR) / (seatY - legR);
      const fx = botX + (topX - botX) * tFoot;
      const fz = botFrontZ + (topFrontZ - botFrontZ) * tFoot;
      addStrut(g, new THREE.Vector3(-fx, footBarY, fz), new THREE.Vector3(fx, footBarY, fz), legR * 0.85, MAT.lightOak, 6);
      addStrut(g, new THREE.Vector3(-fx + 0.02, footBarY + legR * 0.85, fz), new THREE.Vector3(fx - 0.02, footBarY + legR * 0.85, fz), 0.005, MAT.silver, 6);

      // Assise coque bombée
      const seat = createCushion(w, 0.068, d * 0.94, primaryMat, { segsW: 10, segsH: 8 });
      seat.position.set(0, seatY, -0.01);
      g.add(seat);

      // Dossier bas enveloppant galbé IMPÉRATIVEMENT à +Z (compatibilité rotY = ±90 dans plan_maison.json)
      const backH = Math.max(0.14, h - seatY - 0.03);
      const backPad = createCushion(w * 0.92, backH, 0.062, primaryMat, { segsW: 10, segsH: 6 });
      backPad.position.set(0, seatY + 0.035, d / 2 - 0.036);
      backPad.rotation.x = 0.14;
      g.add(backPad);

      // 2 joues latérales enveloppantes en retour vers -Z
      [-1, 1].forEach((side) => {
        const wing = createCushion(0.056, backH * 0.68, d * 0.34, primaryMat, { segsW: 8, segsH: 6 });
        wing.position.set(side * (w / 2 - 0.030), seatY + 0.035, d * 0.30);
        wing.rotation.y = side * 0.24;
        g.add(wing);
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
    desc: 'Table en bois massif à plateau chanfreiné, ceinture sous plateau, 2 pieds tréteaux sculptés et traverse basse.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const topT = Math.min(0.052, h * 0.08);
      const underY = h - topT;

      // Plateau chêne massif chanfreiné
      const top = createRoundedBox(w, topT, d, 0.016, primaryMat, { bevel: 0.008, segments: 6 });
      top.position.set(0, underY, 0);
      g.add(top);

      // Ceinture sous plateau en retrait
      const apronH = Math.min(0.058, underY * 0.10);
      const apron = createRoundedBox(w - 0.18, apronH, d - 0.18, 0.010, primaryMat, { bevel: 0.004, segments: 4 });
      apron.position.set(0, underY - apronH, 0);
      g.add(apron);

      // 2 pieds tréteaux sculptés symétriques (ExtrudeGeometry dans le plan YZ)
      const hd = Math.min(d * 0.42, 0.40);
      const shape = new THREE.Shape();
      shape.moveTo(-hd, 0);
      shape.lineTo(hd, 0);
      shape.lineTo(hd, 0.075);
      shape.quadraticCurveTo(hd * 0.56, 0.11, hd * 0.34, underY * 0.38);
      shape.quadraticCurveTo(hd * 0.24, underY * 0.55, hd * 0.42, underY - 0.09);
      shape.lineTo(hd * 0.78, underY - 0.045);
      shape.lineTo(hd * 0.78, underY);
      shape.lineTo(-hd * 0.78, underY);
      shape.lineTo(-hd * 0.78, underY - 0.045);
      shape.lineTo(-hd * 0.42, underY - 0.09);
      shape.quadraticCurveTo(-hd * 0.24, underY * 0.55, -hd * 0.34, underY * 0.38);
      shape.quadraticCurveTo(-hd * 0.56, 0.11, -hd, 0.075);
      shape.closePath();

      const thick = 0.085;
      const trestleGeom = new THREE.ExtrudeGeometry(shape, {
        depth: thick,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.006,
        bevelSegments: 2,
        curveSegments: 6,
      });
      trestleGeom.rotateY(Math.PI / 2);
      trestleGeom.translate(-thick / 2, 0, 0);

      const legOffsetX = w * 0.34;
      [-legOffsetX, legOffsetX].forEach((lx) => {
        const leg = new THREE.Mesh(trestleGeom, primaryMat);
        leg.position.set(lx, 0, 0);
        leg.castShadow = true;
        leg.receiveShadow = true;
        g.add(leg);
      });

      // Traverse basse centrale longitudinale avec tenons dépassants
      const beam = createRoundedBox(legOffsetX * 2 + 0.18, 0.070, 0.068, 0.010, primaryMat, { bevel: 0.004, segments: 4 });
      beam.position.set(0, 0.14, 0);
      g.add(beam);

      return g;
    }
  },

  dining_bench: {
    type: 'dining_bench',
    name: 'Banc bois',
    category: 'cuisine',
    defaultDims: { w: 1.60, h: 0.46, d: 0.34 },
    defaultColor: 'mediumOak',
    desc: 'Banc bois massif à plateau chanfreiné, pieds fuselés et traverses basses reliées.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const topT = Math.min(0.044, h * 0.12);
      const underY = h - topT;

      // Assise planche chêne chanfreinée
      const top = createRoundedBox(w, topT, d, 0.014, primaryMat, { bevel: 0.006, segments: 5 });
      top.position.set(0, underY, 0);
      g.add(top);

      // Ceinture sous assise
      const apronH = Math.min(0.042, underY * 0.12);
      const apron = createRoundedBox(w - 0.16, apronH, d - 0.12, 0.008, primaryMat, { bevel: 0.003, segments: 4 });
      apron.position.set(0, underY - apronH, 0);
      g.add(apron);

      // 4 pieds carrés légèrement fuselés + 2 traverses d'extrémité
      const legOffsetX = Math.max(0.18, w / 2 - 0.13);
      const legOffsetZ = Math.max(0.06, d / 2 - 0.062);
      [-legOffsetX, legOffsetX].forEach((lx) => {
        [-legOffsetZ, legOffsetZ].forEach((lz) => {
          const leg = createTaperedLeg(0.032, 0.025, underY, primaryMat, { square: true });
          leg.position.set(lx, 0, lz);
          g.add(leg);
        });
        const endRail = createRoundedBox(0.040, 0.042, legOffsetZ * 2, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        endRail.position.set(lx, 0.10, 0);
        g.add(endRail);
      });

      // Barre centrale longitudinale
      const centerBar = createRoundedBox(legOffsetX * 2 + 0.02, 0.044, 0.042, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
      centerBar.position.set(0, 0.10, 0);
      g.add(centerBar);

      return g;
    }
  },

  dining_chair: {
    type: 'dining_chair',
    name: 'Chaise bois',
    category: 'cuisine',
    defaultDims: { w: 0.44, h: 0.92, d: 0.44 },
    defaultColor: 'mediumOak',
    desc: 'Chaise de salle à manger bois massif avec assise chanfreinée, traverses basses et dossier en croix (X).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const seatY = 0.435;
      const seatH = 0.036;
      const seatTop = seatY + seatH;
      const offX = w * 0.42;
      const offZ = d * 0.42;

      // 4 pieds carrés légèrement fuselés
      [-offX, offX].forEach((lx) => {
        const fl = createTaperedLeg(0.024, 0.017, seatY, primaryMat, { square: true });
        fl.position.set(lx, 0, offZ);
        g.add(fl);
        const bl = createTaperedLeg(0.025, 0.018, seatY, primaryMat, { square: true });
        bl.position.set(lx, 0, -offZ);
        g.add(bl);
        // Traverses basses latérales
        g.add(box(lx - 0.012, lx + 0.012, 0.14, 0.17, -offZ, offZ, primaryMat));
      });
      // Traverse basse centrale en H
      g.add(box(-offX, offX, 0.145, 0.17, -0.012, 0.012, primaryMat));

      // Ceinture d'assise
      const apron = createRoundedBox(w - 0.05, 0.044, d - 0.05, 0.008, primaryMat, { bevel: 0.003, segments: 4 });
      apron.position.set(0, seatY - 0.040, 0);
      g.add(apron);

      // Assise chanfreinée
      const seat = createRoundedBox(w, seatH, d, 0.016, primaryMat, { bevel: 0.006, segments: 5 });
      seat.position.set(0, seatY, 0);
      g.add(seat);

      // Dossier incliné légèrement vers -Z (contenu dans [-d/2..+d/2])
      const backGroup = new THREE.Group();
      backGroup.position.set(0, seatTop - 0.01, -offZ + 0.016);
      backGroup.rotation.x = -0.06;
      const backH = Math.max(0.28, h - seatTop);

      // 2 montants verticaux profilés
      [-offX, offX].forEach((lx) => {
        const post = createRoundedBox(0.040, backH, 0.036, 0.008, primaryMat, { bevel: 0.003, segments: 4 });
        post.position.set(lx, 0, 0);
        backGroup.add(post);
      });

      // Large traverse haute galbée + traverse basse de dossier
      const topRail = createRoundedBox(w, 0.095, 0.036, 0.010, primaryMat, { bevel: 0.004, segments: 4 });
      topRail.position.set(0, backH - 0.098, 0);
      backGroup.add(topRail);

      const botRail = createRoundedBox(w - 0.05, 0.034, 0.028, 0.006, primaryMat, { bevel: 0.002, segments: 4 });
      botRail.position.set(0, 0.055, 0);
      backGroup.add(botRail);

      // 2 larges lattes croisées en X décalées de 2 mm en Z (zéro Z-fighting au croisement)
      const xSpanW = w - 0.09;
      const xSpanH = Math.max(0.16, backH - 0.19);
      const xLen = Math.hypot(xSpanW, xSpanH);
      const angle = Math.atan2(xSpanW, xSpanH);
      const midY = 0.085 + xSpanH / 2;

      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.034, xLen, 0.020), primaryMat);
      b1.position.set(0, midY, 0.002);
      b1.rotation.z = angle;
      b1.castShadow = true;
      b1.receiveShadow = true;
      backGroup.add(b1);

      const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.034, xLen, 0.020), primaryMat);
      b2.position.set(0, midY, -0.002);
      b2.rotation.z = -angle;
      b2.castShadow = true;
      b2.receiveShadow = true;
      backGroup.add(b2);

      g.add(backGroup);
      return g;
    }
  },

  buffet: {
    type: 'buffet',
    name: 'Buffet bas',
    category: 'cuisine',
    defaultDims: { w: 0.60, h: 0.90, d: 2.20 },
    defaultColor: 'lightOak',
    desc: 'Buffet bas chêne clair à 4 portes verticales (+X), plinthe en retrait, poignées profilées et plateau anthracite chanfreiné.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const plinthH = Math.min(0.085, h * 0.11);
      const topT = Math.min(0.034, h * 0.05);
      const doorT = 0.020;
      const bodyFrontX = w / 2 - doorT - 0.006;

      // Plinthe basse anthracite en retrait côté +X
      g.add(box(-w / 2, bodyFrontX - 0.048, 0, plinthH, -d / 2 + 0.01, d / 2 - 0.01, MAT.charcoal));
      // Caisson chêne + fond de joint sombre derrière les portes (+X)
      g.add(box(-w / 2, bodyFrontX, plinthH, h - topT, -d / 2, d / 2, primaryMat));
      g.add(box(bodyFrontX, bodyFrontX + 0.005, plinthH + 0.006, h - topT - 0.006, -d / 2 + 0.006, d / 2 - 0.006, MAT.charcoal));

      // Portes verticales alignées selon Z sur la face +X (compatibilité w=0.45, d=1.90, rotY=0)
      const doors = Math.max(2, Math.round(d / 0.50));
      const gap = 0.006;
      const doorW = (d - gap * (doors + 1)) / doors;
      const doorH = Math.max(0.10, h - topT - plinthH - 0.012);
      const doorCenterX = bodyFrontX + 0.006 + doorT / 2;

      for (let i = 0; i < doors; i++) {
        const cz = -d / 2 + gap + i * (doorW + gap) + doorW / 2;
        const door = createRoundedBox(doorT, doorH, doorW, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        door.position.set(doorCenterX, plinthH + 0.006, cz);
        g.add(door);

        const handle = createHandle(Math.min(0.16, doorW * 0.34), 0.014, 0.012, MAT.charcoal, { style: 'lip' });
        handle.rotation.y = Math.PI / 2;
        handle.position.set(bodyFrontX + 0.006 + doorT - 0.004, plinthH + doorH - 0.004, cz);
        g.add(handle);
      }

      // Plateau supérieur anthracite chanfreiné
      const top = createRoundedBox(w, topT, d, 0.010, MAT.charcoal, { bevel: 0.004, segments: 4 });
      top.position.set(0, h - topT, 0);
      g.add(top);

      return g;
    }
  },

  wine_cellar: {
    type: 'wine_cellar',
    name: 'Cave à vin',
    category: 'cuisine',
    defaultDims: { w: 0.62, h: 0.90, d: 0.64 },
    defaultColor: 'blackMetal',
    desc: 'Cave à vin noire/inox sous plan avec porte vitrée encadrée (+X), poignée verticale, bandeau température discret, 4 clayettes bois et bouteilles couchées.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const footH = Math.min(0.026, h * 0.04);
      const wallT = Math.min(0.036, w * 0.075, d * 0.075);
      const topH = Math.min(0.042, h * 0.06);
      const fasciaH = Math.min(0.062, h * 0.085);
      const handleProj = Math.min(0.036, w * 0.07);
      const doorT = Math.min(0.030, w * 0.06);
      const doorGap = 0.006;

      const doorOuterX = w / 2 - handleProj;
      const doorInnerX = doorOuterX - doorT;
      const shellFrontX = doorInnerX - doorGap;
      const shellBotY = footH;
      const shellTopY = h - topH;

      // 4 pieds réglables discrets
      const fCoords: Array<[number, number]> = [
        [-w / 2 + 0.06, -d / 2 + 0.06],
        [shellFrontX - 0.06, -d / 2 + 0.06],
        [-w / 2 + 0.06, d / 2 - 0.06],
        [shellFrontX - 0.06, d / 2 - 0.06],
      ];
      for (const [fx, fz] of fCoords) {
        g.add(cyl(0.020, 0.022, footH, 10, fx, footH / 2, fz, MAT.charcoal));
      }

      // Caisson creux (dos, flancs gauche/droite, fond, dessus) — zéro superposition avec la vitre
      g.add(box(-w / 2, -w / 2 + wallT, shellBotY, shellTopY, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + wallT, shellFrontX, shellBotY, shellTopY, -d / 2, -d / 2 + wallT, primaryMat));
      g.add(box(-w / 2 + wallT, shellFrontX, shellBotY, shellTopY, d / 2 - wallT, d / 2, primaryMat));
      g.add(box(-w / 2 + wallT, shellFrontX, shellBotY, shellBotY + wallT, -d / 2 + wallT, d / 2 - wallT, primaryMat));
      g.add(box(-w / 2 + wallT, shellFrontX, shellTopY - wallT, shellTopY, -d / 2 + wallT, d / 2 - wallT, primaryMat));

      // Intérieur sombre de la cuve (légèrement décalé vers l'intérieur)
      const inBackX = -w / 2 + wallT + 0.004;
      const inZ1 = -d / 2 + wallT + 0.004;
      const inZ2 = d / 2 - wallT - 0.004;
      const inBotY = shellBotY + wallT + 0.004;
      const inTopY = shellTopY - wallT - fasciaH;
      g.add(box(-w / 2 + wallT, inBackX, inBotY, shellTopY - wallT, inZ1, inZ2, MAT.charcoal));

      // Tablette / plan supérieur fin anthracite débordant légèrement
      g.add(box(-w / 2, doorOuterX + 0.008, shellTopY, h, -d / 2, d / 2, MAT.charcoal));

      // Bandeau de commande supérieur (thermostat + afficheur LED discret)
      const fasciaY2 = shellTopY - 0.004;
      const fasciaY1 = fasciaY2 - fasciaH;
      g.add(box(doorInnerX, doorOuterX, fasciaY1, fasciaY2, -d / 2 + 0.008, d / 2 - 0.008, MAT.charcoal));
      // Afficheur numérique température centré (MAT.ledDiffuser, proud de 3 mm)
      const dispMidY = (fasciaY1 + fasciaY2) * 0.5;
      g.add(box(doorOuterX + 0.001, doorOuterX + 0.005, dispMidY - 0.011, dispMidY + 0.011, -0.055, 0.045, MAT.ledDiffuser));
      // Petite molette de réglage inox à droite du bandeau + badge gauche
      const dial = cyl(0.013, 0.013, 0.010, 12, doorOuterX + 0.005, dispMidY, -0.10, MAT.silver);
      dial.rotation.z = Math.PI / 2;
      g.add(dial);
      g.add(box(doorOuterX + 0.001, doorOuterX + 0.004, dispMidY - 0.007, dispMidY + 0.007, d * 0.25, d * 0.42, MAT.silver));

      // Porte vitrée encadrée (+X) : 4 montants indépendants autour d'une vitre libre (anti Z-fighting)
      const doorBotY = shellBotY + 0.008;
      const doorTopY = fasciaY1 - 0.008;
      const doorZ1 = -d / 2 + 0.008;
      const doorZ2 = d / 2 - 0.008;
      const frameT = Math.min(0.052, (doorZ2 - doorZ1) * 0.14, (doorTopY - doorBotY) * 0.12);

      g.add(box(doorInnerX, doorOuterX, doorBotY, doorBotY + frameT, doorZ1, doorZ2, primaryMat));
      g.add(box(doorInnerX, doorOuterX, doorTopY - frameT, doorTopY, doorZ1, doorZ2, primaryMat));
      g.add(box(doorInnerX, doorOuterX, doorBotY + frameT, doorTopY - frameT, doorZ1, doorZ1 + frameT, primaryMat));
      g.add(box(doorInnerX, doorOuterX, doorBotY + frameT, doorTopY - frameT, doorZ2 - frameT, doorZ2, primaryMat));

      // Vitre transparente centrée dans l'ouverture de la porte (zéro face coplanaire)
      const glassMidX = (doorInnerX + doorOuterX) * 0.5;
      const glassThick = Math.max(0.006, doorT * 0.24);
      g.add(
        box(
          glassMidX - glassThick * 0.5,
          glassMidX + glassThick * 0.5,
          doorBotY + frameT + 0.002,
          doorTopY - frameT - 0.002,
          doorZ1 + frameT + 0.002,
          doorZ2 - frameT - 0.002,
          MAT.glass
        )
      );

      // Poignée barre verticale inox/noire côté gauche en regardant la façade +X (donc +Z)
      const handleZ = doorZ2 - frameT * 0.5;
      const handleY1 = doorBotY + (doorTopY - doorBotY) * 0.54;
      const handleY2 = doorTopY - (doorTopY - doorBotY) * 0.08;
      const handleX = Math.min(w / 2 - 0.008, doorOuterX + handleProj - 0.010);
      [handleY1 + 0.032, handleY2 - 0.032].forEach((sy) => {
        const standoff = cyl(0.007, 0.007, Math.max(0.014, handleX - doorOuterX), 8, (doorOuterX + handleX) * 0.5, sy, handleZ, MAT.silver);
        standoff.rotation.z = Math.PI / 2;
        g.add(standoff);
      });
      g.add(cyl(0.009, 0.009, Math.max(0.10, handleY2 - handleY1), 10, handleX, (handleY1 + handleY2) * 0.5, handleZ, MAT.silver));

      // 4 clayettes bois / fils métalliques + silhouettes de bouteilles couchées visibles à travers la vitre
      const shelfCount = 4;
      const innerSpanH = Math.max(0.24, inTopY - inBotY);
      const innerSpanZ = Math.max(0.18, inZ2 - inZ1);
      const bottleCols = Math.max(3, Math.min(6, Math.round(innerSpanZ / 0.095)));
      const bottleColors = [MAT.pineTree, MAT.burgundy, MAT.olive];
      const bottleLen = Math.max(0.14, (shellFrontX - inBackX) * 0.62);
      const bodyR = Math.min(0.030, (innerSpanZ / bottleCols) * 0.34);

      for (let s = 0; s < shelfCount; s++) {
        const sy = inBotY + ((s + 0.32) / shelfCount) * innerSpanH;
        // Fronteau bois chêne clair + étiquette blanche discrète
        g.add(box(shellFrontX - 0.042, shellFrontX - 0.022, sy, sy + 0.018, inZ1 + 0.01, inZ2 - 0.01, MAT.lightOak));
        g.add(box(shellFrontX - 0.021, shellFrontX - 0.018, sy + 0.003, sy + 0.015, inZ1 + 0.03, inZ1 + 0.09, MAT.ceramicWhite));
        // Barreaux métalliques fins
        for (let r = 0; r < 3; r++) {
          const rz = inZ1 + ((r + 0.5) / 3) * innerSpanZ;
          g.add(box(inBackX + 0.015, shellFrontX - 0.042, sy + 0.005, sy + 0.011, rz - 0.004, rz + 0.004, MAT.silver));
        }
        // Bouteilles couchées orientées goulot vers la porte vitrée (+X)
        for (let c = 0; c < bottleCols; c++) {
          const bz = inZ1 + ((c + 0.5) / bottleCols) * innerSpanZ;
          const bMat = bottleColors[(s + c) % bottleColors.length];
          const bStartX = inBackX + 0.035;
          const bodyLen = bottleLen * 0.72;
          const neckLen = bottleLen * 0.28;
          const body = cyl(bodyR, bodyR, bodyLen, 10, bStartX + bodyLen * 0.5, sy + 0.014 + bodyR, bz, bMat);
          body.rotation.z = Math.PI / 2;
          g.add(body);
          const neck = cyl(bodyR * 0.36, bodyR * 0.78, neckLen, 10, bStartX + bodyLen + neckLen * 0.5, sy + 0.014 + bodyR, bz, bMat);
          neck.rotation.z = Math.PI / 2;
          g.add(neck);
          const foil = cyl(bodyR * 0.39, bodyR * 0.39, 0.016, 10, bStartX + bodyLen + neckLen - 0.006, sy + 0.014 + bodyR, bz, s % 2 === 0 ? MAT.ceramicWhite : MAT.ornamentGold);
          foil.rotation.z = Math.PI / 2;
          g.add(foil);
        }
      }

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
    desc: 'Table aluminium de terrasse à plateau à lames chanfreinées et 4 pieds fuselés.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const topT = Math.min(0.036, h * 0.06);
      const legH = Math.max(0.20, h - topT);
      const frameT = 0.045;

      // Perimeter frame apron slightly recessed
      g.add(box(-w / 2 + 0.02, w / 2 - 0.02, legH - 0.03, legH, -d / 2 + 0.02, d / 2 - 0.02, primaryMat));

      // Slatted chamfered tabletop (7 longitudinal slats with crisp gaps)
      const slats = 7;
      const gap = 0.008;
      const slatD = Math.max(0.04, (d - gap * (slats - 1)) / slats);
      for (let i = 0; i < slats; i++) {
        const cz = -d / 2 + slatD / 2 + i * (slatD + gap);
        const slat = createRoundedBox(w, topT, slatD, 0.010, primaryMat, { bevel: 0.004, segments: 4 });
        slat.position.set(0, h - topT, cz);
        g.add(slat);
      }

      // 4 tapered square legs + dark floor glides
      const ox = Math.max(0.08, w / 2 - 0.08);
      const oz = Math.max(0.06, d / 2 - 0.08);
      [
        [-ox, -oz],
        [ox, -oz],
        [-ox, oz],
        [ox, oz],
      ].forEach(([lx, lz]) => {
        const leg = createTaperedLeg(frameT * 0.65, frameT * 0.48, legH, primaryMat, { square: true });
        leg.position.set(lx, 0.006, lz);
        g.add(leg);
        g.add(cyl(0.022, 0.024, 0.008, 8, lx, 0.004, lz, MAT.charcoal));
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

      // Assise composée de 4 lattes horizontales chanfreinées (selon X)
      const seatD = Math.max(0.10, frontZ - backZ - 0.04);
      const seatSlats = 4;
      const slatGap = Math.min(0.018, (seatD / seatSlats) * 0.24);
      const slatDepth = Math.max(0.02, (seatD - slatGap * (seatSlats - 1)) / seatSlats);
      for (let i = 0; i < seatSlats; i++) {
        const sz1 = backZ + 0.02 + i * (slatDepth + slatGap);
        const slat = createRoundedBox(lx * 2 - legR * 2 - 0.008, 0.018, slatDepth, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        slat.position.set(0, seatY + 0.002, sz1 + slatDepth / 2);
        g.add(slat);
      }

      // Dossier composé de 3 lattes horizontales chanfreinées légèrement inclinées
      const backSlats = 3;
      const yStart = seatY + (h - seatY) * 0.30;
      const yEnd = h - 0.05;
      const slatH = Math.max(0.03, ((yEnd - yStart) / backSlats) * 0.72);
      const tiltAngle = Math.atan2(backTilt, h - legR);
      for (let i = 0; i < backSlats; i++) {
        const sy = yStart + (i / (backSlats - 1)) * (yEnd - yStart - slatH * 0.5);
        const t = sy / Math.max(0.1, h - legR);
        const sz = backZ - backTilt * t;
        const slat = createRoundedBox(lx * 2 - legR * 2 - 0.008, slatH, 0.018, 0.006, primaryMat, { bevel: 0.003, segments: 4, centeredY: true });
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
    desc: 'Chaise de terrasse aluminium à lattes chanfreinées et montants tubulaires fins.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const legR = Math.min(0.014, w * 0.035, d * 0.035);
      const seatY = h * 0.50;
      const backTilt = Math.min(0.075, d * 0.16);
      const lx = Math.max(0.08, w / 2 - legR - 0.008);
      const frontZ = Math.max(0.08, d / 2 - legR - 0.012);
      const backZ = -Math.max(0.08, d / 2 - legR - 0.012) + backTilt * 0.45;

      [-lx, lx].forEach((px) => {
        const fLeg = createTaperedLeg(legR, legR * 0.82, seatY, primaryMat, { segments: 8 });
        fLeg.position.set(px, 0.004, frontZ);
        g.add(fLeg);
        g.add(cyl(legR * 0.86, legR * 0.90, 0.008, 8, px, 0.004, frontZ, MAT.charcoal));

        addStrut(g, new THREE.Vector3(px, 0.004, backZ), new THREE.Vector3(px, h - legR, backZ - backTilt), legR * 0.92, primaryMat, 8);
        g.add(cyl(legR * 0.86, legR * 0.90, 0.008, 8, px, 0.004, backZ, MAT.charcoal));

        g.add(box(px - legR * 0.85, px + legR * 0.85, seatY - 0.020, seatY, backZ + 0.01, frontZ - 0.01, primaryMat));
      });

      // Top rail + 4 seat slats + 3 angled backrest slats
      g.add(box(-lx + legR, lx - legR, h - 0.026, h, backZ - backTilt - legR, backZ - backTilt + legR, primaryMat));
      const seatD = Math.max(0.12, frontZ - backZ - 0.03);
      const gap = 0.010;
      const slatD = Math.max(0.02, (seatD - gap * 3) / 4);
      for (let i = 0; i < 4; i++) {
        const cz = backZ + 0.015 + slatD / 2 + i * (slatD + gap);
        const slat = createRoundedBox(lx * 2 - legR * 2, 0.016, slatD, 0.005, primaryMat, { bevel: 0.003, segments: 4 });
        slat.position.set(0, seatY, cz);
        g.add(slat);
      }

      const tiltAngle = Math.atan2(backTilt, h - legR);
      for (let i = 0; i < 3; i++) {
        const sy = seatY + (h - seatY) * (0.34 + i * 0.25);
        const t = sy / Math.max(0.1, h - legR);
        const sz = backZ - backTilt * t;
        const slat = createRoundedBox(lx * 2 - legR * 2, 0.052, 0.016, 0.005, primaryMat, { bevel: 0.003, segments: 4, centeredY: true });
        slat.position.set(0, sy, sz);
        slat.rotation.x = -tiltAngle;
        g.add(slat);
      }
      return g;
    }
  },

  lounge_table: {
    type: 'lounge_table',
    name: 'Table basse jardin',
    category: 'exterieur',
    defaultDims: { w: 0.43, h: 0.40, d: 0.44 },
    defaultColor: 'sageGreen',
    desc: 'Petite table basse carrée de salon de jardin à coins arrondis et pieds tubulaires fuselés.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const topT = Math.min(0.026, h * 0.08);
      const legH = Math.max(0.12, h - topT);
      const top = createRoundedBox(w, topT, d, 0.024, primaryMat, { bevel: 0.005, segments: 5 });
      top.position.set(0, h - topT, 0);
      g.add(top);
      // Recessed under-frame lip
      const apron = createRoundedBox(w - 0.05, 0.020, d - 0.05, 0.012, primaryMat, { bevel: 0.003, segments: 4 });
      apron.position.set(0, h - topT - 0.018, 0);
      g.add(apron);

      const ox = Math.max(0.06, w / 2 - 0.048);
      const oz = Math.max(0.06, d / 2 - 0.048);
      const up = new THREE.Vector3(0, 1, 0);
      [
        [-ox, -oz, -0.016, -0.016],
        [ox, -oz, 0.016, -0.016],
        [-ox, oz, -0.016, 0.016],
        [ox, oz, 0.016, 0.016],
      ].forEach(([lx, lz, dx, dz]) => {
        const topPt = new THREE.Vector3(lx, legH, lz);
        const botPt = new THREE.Vector3(lx + dx, 0.004, lz + dz);
        const dir = new THREE.Vector3().subVectors(topPt, botPt);
        const mid = new THREE.Vector3().addVectors(topPt, botPt).multiplyScalar(0.5);
        const leg = createTaperedLeg(0.015, 0.011, dir.length(), primaryMat, { segments: 8, centeredY: true });
        leg.position.copy(mid);
        leg.quaternion.setFromUnitVectors(up, dir.normalize());
        g.add(leg);
        g.add(cyl(0.012, 0.013, 0.008, 8, botPt.x, 0.004, botPt.z, MAT.charcoal));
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
    desc: 'Socle de parasol rond bombé lesté avec manchon central métallique et molette de serrage.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const r = Math.min(w, d) / 2;
      const pts = [
        new THREE.Vector2(0.001, 0),
        new THREE.Vector2(r, 0),
        new THREE.Vector2(r * 0.98, h * 0.42),
        new THREE.Vector2(r * 0.80, h * 0.80),
        new THREE.Vector2(r * 0.32, h * 0.96),
        new THREE.Vector2(r * 0.14, h),
        new THREE.Vector2(0.001, h),
      ];
      const base = new THREE.Mesh(new THREE.LatheGeometry(pts, 18), primaryMat);
      base.castShadow = true;
      base.receiveShadow = true;
      g.add(base);
      // Central pole collar + thumbscrew
      g.add(cyl(r * 0.13, r * 0.15, h * 0.85, 12, 0, h + h * 0.25, 0, MAT.silver));
      const screw = cyl(0.010, 0.010, 0.04, 8, r * 0.14, h + h * 0.35, 0, MAT.blackMetal);
      screw.rotation.z = Math.PI / 2;
      g.add(screw);
      return g;
    }
  },

  parasol_closed: {
    type: 'parasol_closed',
    name: 'Parasol fermé',
    category: 'exterieur',
    defaultDims: { w: 0.36, h: 2.30, d: 0.36 },
    defaultColor: 'parasolBlue',
    desc: 'Parasol droit fermé plissé sur mât anthracite avec sangle et boîtier manivelle.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const r = Math.min(w, d) * 0.46;
      // Anthracite mast + crank box
      g.add(cyl(0.022, 0.024, h * 0.96, 10, 0, h * 0.48, 0, MAT.charcoal));
      g.add(createRoundedBox(0.075, 0.09, 0.065, 0.012, MAT.charcoal, { bevel: 0.004, segments: 4 }).translateY(h * 0.42));
      // Pleated tapered closed canopy (LatheGeometry)
      const canopyH = h * 0.56;
      const canopyBot = h * 0.40;
      const pts = [
        new THREE.Vector2(0.028, 0),
        new THREE.Vector2(r * 0.96, canopyH * 0.06),
        new THREE.Vector2(r * 0.86, canopyH * 0.28),
        new THREE.Vector2(r * 0.62, canopyH * 0.58),
        new THREE.Vector2(r * 0.38, canopyH * 0.85),
        new THREE.Vector2(0.026, canopyH),
      ];
      const canopy = new THREE.Mesh(new THREE.LatheGeometry(pts, 12), primaryMat);
      canopy.position.y = canopyBot;
      canopy.castShadow = true;
      canopy.receiveShadow = true;
      g.add(canopy);
      // Tie strap + top finial cap
      g.add(cyl(r * 0.64, r * 0.64, 0.045, 12, 0, canopyBot + canopyH * 0.56, 0, MAT.charcoal));
      g.add(cyl(0.020, 0.032, 0.07, 10, 0, h - 0.035, 0, MAT.charcoal));
      return g;
    }
  },

  bbq: {
    type: 'bbq',
    name: 'Barbecue',
    category: 'exterieur',
    defaultDims: { w: 0.80, h: 1.09, d: 0.60 },
    defaultColor: 'blackMetal',
    desc: 'Barbecue chariot sur 2 roues avec cuve arrondie, couvercle bombé, poignée inox, tablettes latérales et boutons.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const wheelR = Math.min(0.095, h * 0.11, d * 0.18);
      const cartW = Math.min(w * 0.66, Math.max(0.38, w - 0.24));
      const shelfY = Math.max(0.18, h * 0.22);
      const tubBot = Math.max(0.56, h * 0.54);
      const tubH = Math.min(0.22, h * 0.22);
      const lidH = Math.max(0.12, h - tubBot - tubH);

      // Tubular cart legs (2 wheels on -X, 2 feet on +X)
      const lx = cartW / 2 - 0.024;
      const lz = Math.max(0.12, d * 0.36);
      [-lz, lz].forEach((pz) => {
        g.add(cyl(0.015, 0.015, tubBot - wheelR, 8, -lx, wheelR + (tubBot - wheelR) / 2, pz, MAT.charcoal));
        g.add(cyl(0.015, 0.015, tubBot, 8, lx, tubBot / 2, pz, MAT.charcoal));
        // Wheel + silver hubcap on -X side
        const wheel = cyl(wheelR, wheelR, 0.038, 12, -lx - 0.024, wheelR, pz, MAT.charcoal);
        wheel.rotation.x = Math.PI / 2;
        g.add(wheel);
        const hub = cyl(wheelR * 0.48, wheelR * 0.48, 0.042, 10, -lx - 0.024, wheelR, pz, MAT.silver);
        hub.rotation.x = Math.PI / 2;
        g.add(hub);
      });
      // Lower shelf
      const lowerShelf = createRoundedBox(cartW - 0.02, 0.024, lz * 2, 0.010, MAT.charcoal, { bevel: 0.004, segments: 4 });
      lowerShelf.position.set(0, shelfY, 0);
      g.add(lowerShelf);

      // Side fold-down shelves kept within w
      const sideW = Math.max(0.08, (w - cartW) / 2 - 0.012);
      [-1, 1].forEach((side) => {
        const sx = side * (cartW / 2 + sideW / 2 + 0.004);
        const sShelf = createRoundedBox(sideW, 0.024, d * 0.68, 0.008, MAT.silver, { bevel: 0.004, segments: 4 });
        sShelf.position.set(sx, tubBot + tubH * 0.72, 0);
        g.add(sShelf);
      });

      // Rounded firebowl + domed lid
      const tub = createRoundedBox(cartW, tubH, d * 0.78, 0.04, primaryMat, { bevel: 0.014, segments: 5 });
      tub.position.set(0, tubBot, 0);
      g.add(tub);
      const lid = createRoundedBox(cartW - 0.012, lidH, d * 0.76, 0.06, primaryMat, { bevel: 0.024, segments: 6 });
      lid.position.set(0, tubBot + tubH - 0.006, 0);
      g.add(lid);

      // Front control knobs + chrome lid handle + thermometer gauge
      [-cartW * 0.24, 0, cartW * 0.24].forEach((kx) => {
        const knob = cyl(0.018, 0.020, 0.022, 10, kx, tubBot + tubH * 0.48, d * 0.39 + 0.008, MAT.silver);
        knob.rotation.x = Math.PI / 2;
        g.add(knob);
      });
      const hnd = createHandle(Math.min(0.28, cartW * 0.56), 0.020, 0.042, MAT.chrome, { style: 'bar', orientation: 'horizontal' });
      hnd.position.set(0, tubBot + tubH + lidH * 0.32, d * 0.38);
      g.add(hnd);
      const gauge = cyl(0.022, 0.022, 0.012, 10, 0, tubBot + tubH + lidH * 0.68, d * 0.34, MAT.silver);
      gauge.rotation.x = Math.PI / 3;
      g.add(gauge);

      return g;
    }
  },

  side_table_bbq: {
    type: 'side_table_bbq',
    name: 'Table desserte BBQ',
    category: 'exterieur',
    defaultDims: { w: 0.45, h: 0.85, d: 0.90 },
    defaultColor: 'blackMetal',
    desc: 'Table d\'appoint extérieure métal noir à plateau chanfreiné, étagère à lattes et barre porte-ustensiles.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const topT = 0.032;
      const top = createRoundedBox(w, topT, d, 0.010, primaryMat, { bevel: 0.004, segments: 4 });
      top.position.set(0, h - topT, 0);
      g.add(top);

      // Slatted lower shelf
      const slats = 4;
      const gap = 0.012;
      const innerW = Math.max(0.12, w - 0.08);
      const slatW = (innerW - gap * (slats - 1)) / slats;
      for (let i = 0; i < slats; i++) {
        const sx = -innerW / 2 + slatW / 2 + i * (slatW + gap);
        const slat = createRoundedBox(slatW, 0.022, d - 0.08, 0.004, primaryMat, { bevel: 0.002, segments: 4 });
        slat.position.set(sx, 0.18, 0);
        g.add(slat);
      }

      // 4 square tubular legs + utensil rail
      const ox = Math.max(0.06, w / 2 - 0.025);
      const oz = Math.max(0.08, d / 2 - 0.025);
      [
        [-ox, -oz],
        [ox, -oz],
        [-ox, oz],
        [ox, oz],
      ].forEach(([lx, lz]) => {
        g.add(box(lx - 0.016, lx + 0.016, 0, h - topT, lz - 0.016, lz + 0.016, primaryMat));
      });
      const rail = cyl(0.008, 0.008, d * 0.65, 8, w / 2 + 0.002, h - 0.12, 0, MAT.silver);
      rail.rotation.x = Math.PI / 2;
      g.add(rail);
      return g;
    }
  },

  claustra: {
    type: 'claustra',
    name: 'Claustra bois',
    category: 'exterieur',
    defaultDims: { w: 1.70, h: 1.80, d: 0.08 },
    defaultColor: 'claustra',
    desc: 'Panneau claustra en bois à lames horizontales chanfreinées et sommet cintré.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const postW = Math.min(0.075, w * 0.08);
      const archH = Math.min(0.28, h * 0.18);
      const bodyH = Math.max(0.45, h - archH);
      const innerW = Math.max(0.20, w - postW * 2);

      // 2 vertical side posts
      g.add(box(-w / 2, -w / 2 + postW, 0, bodyH, -d / 2, d / 2, primaryMat));
      g.add(box(w / 2 - postW, w / 2, 0, bodyH, -d / 2, d / 2, primaryMat));

      // Horizontal chamfered slats with subtle gaps
      const slatCount = Math.max(6, Math.round(bodyH / 0.12));
      const gap = 0.006;
      const slatH = Math.max(0.04, (bodyH - gap * (slatCount - 1)) / slatCount);
      for (let i = 0; i < slatCount; i++) {
        const sy = i * (slatH + gap);
        const slat = createRoundedBox(innerW, slatH, d * 0.56, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        slat.position.set(0, sy, 0);
        g.add(slat);
      }

      // Stepped arched upper cap + smooth curved top rail
      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-w / 2 + postW * 0.4, bodyH, 0),
        new THREE.Vector3(-w * 0.25, bodyH + archH * 0.72, 0),
        new THREE.Vector3(0, h - 0.025, 0),
        new THREE.Vector3(w * 0.25, bodyH + archH * 0.72, 0),
        new THREE.Vector3(w / 2 - postW * 0.4, bodyH, 0),
      ]);
      const topArc = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 18, Math.max(0.022, d * 0.36), 8, false), primaryMat);
      topArc.castShadow = true;
      topArc.receiveShadow = true;
      g.add(topArc);

      // Fill arch interior with 2 slim horizontal slats
      [0.34, 0.68].forEach((f) => {
        const halfSpan = innerW * 0.5 * Math.sqrt(Math.max(0.05, 1 - f * f));
        const fill = createRoundedBox(halfSpan * 2, Math.max(0.03, archH * 0.22), d * 0.48, 0.005, primaryMat, { bevel: 0.002, segments: 4 });
        fill.position.set(0, bodyH + archH * f * 0.85, 0);
        g.add(fill);
      });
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
    desc: 'Arbre de jardin à tronc organique branchu et feuillage multi-couronnes irrégulières.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const trunkH = h * 0.44;
      const crownR = Math.min(w, d) * 0.48;
      // Tapered organic trunk with slight flare at roots
      g.add(cyl(Math.min(0.065, crownR * 0.12), Math.min(0.115, crownR * 0.18), trunkH, 8, 0, trunkH / 2, 0, MAT.darkWood));
      // 3 forked limbs radiating up into canopy
      const limbs: Array<[number, number, number]> = [
        [-crownR * 0.34, trunkH + h * 0.14, crownR * 0.18],
        [crownR * 0.32, trunkH + h * 0.16, -crownR * 0.16],
        [crownR * 0.08, trunkH + h * 0.18, crownR * 0.28],
      ];
      for (const [bx, by, bz] of limbs) {
        addStrut(g, new THREE.Vector3(0, trunkH * 0.80, 0), new THREE.Vector3(bx, by, bz), Math.max(0.025, crownR * 0.06), MAT.darkWood, 6);
      }

      // 7 overlapping irregular foliage crowns bounded inside (w, h, d)
      const clusters: Array<[number, number, number, number, number]> = [
        [0, trunkH + (h - trunkH) * 0.56, 0, 0.58, 0.90],
        [-crownR * 0.44, trunkH + (h - trunkH) * 0.38, crownR * 0.20, 0.46, 0.86],
        [crownR * 0.42, trunkH + (h - trunkH) * 0.42, -crownR * 0.20, 0.45, 0.88],
        [crownR * 0.24, trunkH + (h - trunkH) * 0.34, crownR * 0.38, 0.42, 0.84],
        [-crownR * 0.26, trunkH + (h - trunkH) * 0.40, -crownR * 0.36, 0.40, 0.82],
        [crownR * 0.08, trunkH + (h - trunkH) * 0.78, -crownR * 0.08, 0.36, 0.80],
        [-crownR * 0.18, trunkH + (h - trunkH) * 0.68, crownR * 0.16, 0.34, 0.82],
      ];
      for (const [cx, cy, cz, fracR, scaleY] of clusters) {
        const rad = Math.max(0.08, Math.min(crownR * fracR, (h - cy) / scaleY, w / 2 - Math.abs(cx), d / 2 - Math.abs(cz)));
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), primaryMat);
        puff.position.set(cx, cy, cz);
        puff.scale.set(1.06, scaleY, 0.96);
        puff.castShadow = true;
        puff.receiveShadow = true;
        g.add(puff);
      }
      return g;
    }
  },

  arbre_laurier_sauce: {
    type: 'arbre_laurier_sauce',
    name: 'Laurier-sauce',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 1.40, h: 2.20, d: 1.40 },
    defaultColor: 'foliageDark',
    defaultY: 0,
    desc: 'Laurier-sauce multi-troncs à feuillage dense ovoïde-conique étagé.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const baseR = Math.min(w, d) * 0.48;
      const stemH = h * 0.42;
      const stemOffsets: Array<[number, number, number]> = [
        [0, 0, stemH],
        [-baseR * 0.14, baseR * 0.08, stemH * 0.92],
        [baseR * 0.12, -baseR * 0.10, stemH * 0.88],
      ];
      for (const [sx, sz, sh] of stemOffsets) {
        addStrut(g, new THREE.Vector3(sx * 0.5, 0, sz * 0.5), new THREE.Vector3(sx, sh, sz), Math.max(0.022, baseR * 0.052), MAT.darkWood, 6);
      }
      const layers: Array<[number, number, number, number, number]> = [
        [0, h * 0.36, 0, 0.62, 0.88],
        [-baseR * 0.34, h * 0.40, baseR * 0.22, 0.44, 0.90],
        [baseR * 0.34, h * 0.42, -baseR * 0.20, 0.44, 0.88],
        [baseR * 0.16, h * 0.46, baseR * 0.32, 0.42, 0.86],
        [-baseR * 0.18, h * 0.48, -baseR * 0.30, 0.40, 0.86],
        [0, h * 0.58, 0, 0.54, 0.94],
        [-baseR * 0.24, h * 0.64, -baseR * 0.14, 0.36, 0.92],
        [baseR * 0.22, h * 0.66, baseR * 0.14, 0.35, 0.92],
        [0, h * 0.82, 0, 0.34, 0.98],
      ];
      for (const [cx, cy, cz, fracR, scaleY] of layers) {
        const rad = Math.max(0.06, Math.min(baseR * fracR, (h - cy) / scaleY, w / 2 - Math.abs(cx), d / 2 - Math.abs(cz)));
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), primaryMat);
        puff.position.set(cx, cy, cz);
        puff.scale.set(0.96, scaleY, 0.96);
        puff.castShadow = true;
        puff.receiveShadow = true;
        g.add(puff);
      }
      return g;
    }
  },

  arbre_laurier_fleur: {
    type: 'arbre_laurier_fleur',
    name: 'Laurier-fleur',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 1.60, h: 2.00, d: 1.60 },
    defaultColor: 'foliageDark',
    defaultY: 0,
    desc: 'Laurier-fleur buissonnant à 4 tiges divergentes, feuillage sombre et bouquets de fleurs roses.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const baseR = Math.min(w, d) * 0.48;
      const stems: Array<[number, number, number]> = [
        [-baseR * 0.34, h * 0.52, -baseR * 0.20],
        [baseR * 0.36, h * 0.56, -baseR * 0.18],
        [-baseR * 0.24, h * 0.50, baseR * 0.34],
        [baseR * 0.26, h * 0.54, baseR * 0.32],
      ];
      for (const [sx, sy, sz] of stems) {
        addStrut(g, new THREE.Vector3(sx * 0.18, 0, sz * 0.18), new THREE.Vector3(sx, sy, sz), Math.max(0.018, baseR * 0.042), MAT.darkWood, 6);
      }
      const foliage: Array<[number, number, number, number]> = [
        [0, h * 0.52, 0, 0.48],
        [-baseR * 0.38, h * 0.54, -baseR * 0.20, 0.42],
        [baseR * 0.38, h * 0.58, -baseR * 0.18, 0.40],
        [-baseR * 0.28, h * 0.52, baseR * 0.34, 0.40],
        [baseR * 0.28, h * 0.56, baseR * 0.32, 0.42],
        [-baseR * 0.16, h * 0.72, baseR * 0.10, 0.36],
        [baseR * 0.18, h * 0.74, -baseR * 0.08, 0.35],
        [0, h * 0.80, 0, 0.32],
      ];
      for (const [cx, cy, cz, fracR] of foliage) {
        const rad = Math.max(0.06, Math.min(baseR * fracR, h - cy, w / 2 - Math.abs(cx), d / 2 - Math.abs(cz)));
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), primaryMat);
        puff.position.set(cx, cy, cz);
        puff.scale.set(1.04, 0.86, 1.0);
        puff.castShadow = true;
        puff.receiveShadow = true;
        g.add(puff);
      }
      // 12 pink flower clusters nestled around the outer crown
      const flowerR = Math.max(0.032, Math.min(0.078, baseR * 0.11));
      const blooms: Array<[number, number, number]> = [
        [-baseR * 0.52, h * 0.62, -baseR * 0.18],
        [baseR * 0.50, h * 0.66, -baseR * 0.16],
        [-baseR * 0.34, h * 0.64, baseR * 0.46],
        [baseR * 0.36, h * 0.62, baseR * 0.44],
        [-baseR * 0.18, h * 0.82, baseR * 0.24],
        [baseR * 0.20, h * 0.84, -baseR * 0.20],
        [0, h * 0.90, 0.04 * baseR],
        [-baseR * 0.42, h * 0.48, baseR * 0.18],
        [baseR * 0.44, h * 0.50, baseR * 0.16],
        [0.06 * baseR, h * 0.72, -baseR * 0.38],
        [-0.08 * baseR, h * 0.68, baseR * 0.40],
        [baseR * 0.16, h * 0.78, baseR * 0.22],
      ];
      for (const [fx, fy, fz] of blooms) {
        const clampedY = Math.min(fy, h - flowerR);
        const bloom = new THREE.Mesh(new THREE.DodecahedronGeometry(flowerR, 0), MAT.wallPink);
        bloom.position.set(fx, clampedY, fz);
        bloom.castShadow = true;
        g.add(bloom);
      }
      return g;
    }
  },

  arbre_olivier: {
    type: 'arbre_olivier',
    name: 'Olivier',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 2.20, h: 2.50, d: 2.20 },
    defaultColor: 'olive',
    defaultY: 0,
    desc: 'Olivier méditerranéen à tronc noueux évasé, 4 branches charpentières et houppier gris-vert étalé.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const baseR = Math.min(w, d) * 0.48;
      const trunkH = h * 0.46;
      // Flared gnarled base + slightly curved upper trunk
      g.add(cyl(Math.min(0.11, baseR * 0.12), Math.min(0.18, baseR * 0.20), trunkH * 0.58, 7, 0, trunkH * 0.29, 0, MAT.darkWood));
      addStrut(g, new THREE.Vector3(0, trunkH * 0.46, 0), new THREE.Vector3(0.05, trunkH, -0.04), Math.max(0.05, baseR * 0.085), MAT.darkWood, 7);
      // 4 spreading scaffold limbs
      const limbs: Array<[number, number, number]> = [
        [-baseR * 0.44, h * 0.62, -baseR * 0.18],
        [baseR * 0.46, h * 0.64, baseR * 0.14],
        [-baseR * 0.16, h * 0.66, baseR * 0.42],
        [baseR * 0.18, h * 0.64, -baseR * 0.40],
      ];
      for (const [bx, by, bz] of limbs) {
        addStrut(g, new THREE.Vector3(0.04, trunkH * 0.88, -0.03), new THREE.Vector3(bx, by, bz), Math.max(0.03, baseR * 0.048), MAT.darkWood, 6);
      }
      // Broad flattened silvery-olive Mediterranean crown
      const puffs: Array<[number, number, number, number, number]> = [
        [0, h * 0.72, 0, 0.52, 0.62],
        [-baseR * 0.46, h * 0.64, -baseR * 0.18, 0.44, 0.64],
        [baseR * 0.46, h * 0.66, baseR * 0.16, 0.44, 0.62],
        [-baseR * 0.18, h * 0.68, baseR * 0.44, 0.42, 0.60],
        [baseR * 0.20, h * 0.66, -baseR * 0.42, 0.42, 0.60],
        [-baseR * 0.34, h * 0.74, baseR * 0.22, 0.36, 0.58],
        [baseR * 0.34, h * 0.76, -baseR * 0.22, 0.36, 0.58],
        [-baseR * 0.08, h * 0.84, -baseR * 0.06, 0.38, 0.52],
        [baseR * 0.10, h * 0.82, baseR * 0.10, 0.34, 0.54],
      ];
      for (const [cx, cy, cz, fracR, scaleY] of puffs) {
        const rad = Math.max(0.08, Math.min(baseR * fracR, (h - cy) / scaleY, w / 2 - Math.abs(cx), d / 2 - Math.abs(cz)));
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), primaryMat);
        puff.position.set(cx, cy, cz);
        puff.scale.set(1.08, scaleY, 1.02);
        puff.castShadow = true;
        puff.receiveShadow = true;
        g.add(puff);
      }
      return g;
    }
  },

  arbre_citronnier: {
    type: 'arbre_citronnier',
    name: 'Citronnier',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 1.30, h: 1.80, d: 1.30 },
    defaultColor: 'foliageLight',
    defaultY: 0,
    desc: 'Citronnier à tronc fin, couronne arrondie dense et citrons jaunes.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const baseR = Math.min(w, d) * 0.48;
      const trunkH = h * 0.44;
      g.add(cyl(Math.min(0.045, baseR * 0.085), Math.min(0.072, baseR * 0.12), trunkH, 8, 0, trunkH / 2, 0, MAT.darkWood));
      const branches: Array<[number, number, number]> = [
        [-baseR * 0.28, h * 0.58, baseR * 0.14],
        [baseR * 0.26, h * 0.60, -baseR * 0.16],
        [0, h * 0.64, baseR * 0.22],
      ];
      for (const [bx, by, bz] of branches) {
        addStrut(g, new THREE.Vector3(0, trunkH * 0.84, 0), new THREE.Vector3(bx, by, bz), Math.max(0.018, baseR * 0.04), MAT.darkWood, 6);
      }
      const crown: Array<[number, number, number, number]> = [
        [0, h * 0.64, 0, 0.54],
        [-baseR * 0.36, h * 0.58, baseR * 0.16, 0.40],
        [baseR * 0.36, h * 0.60, -baseR * 0.16, 0.40],
        [baseR * 0.18, h * 0.56, baseR * 0.34, 0.38],
        [-baseR * 0.20, h * 0.60, -baseR * 0.32, 0.38],
        [0, h * 0.82, 0, 0.36],
        [-baseR * 0.16, h * 0.74, baseR * 0.14, 0.32],
      ];
      for (const [cx, cy, cz, fracR] of crown) {
        const rad = Math.max(0.06, Math.min(baseR * fracR, h - cy, w / 2 - Math.abs(cx), d / 2 - Math.abs(cz)));
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), primaryMat);
        puff.position.set(cx, cy, cz);
        puff.scale.set(1.02, 0.90, 1.0);
        puff.castShadow = true;
        puff.receiveShadow = true;
        g.add(puff);
      }
      // 10 oval yellow lemons dotting the outer canopy
      const lemonR = Math.max(0.024, Math.min(0.044, baseR * 0.072));
      const lemons: Array<[number, number, number]> = [
        [-baseR * 0.48, h * 0.56, baseR * 0.22],
        [baseR * 0.46, h * 0.60, -baseR * 0.12],
        [baseR * 0.24, h * 0.52, baseR * 0.44],
        [-baseR * 0.26, h * 0.54, -baseR * 0.40],
        [baseR * 0.34, h * 0.72, baseR * 0.20],
        [-baseR * 0.34, h * 0.74, -baseR * 0.16],
        [-baseR * 0.06, h * 0.64, baseR * 0.48],
        [baseR * 0.08, h * 0.66, -baseR * 0.44],
        [baseR * 0.14, h * 0.84, -baseR * 0.14],
        [-baseR * 0.12, h * 0.86, baseR * 0.14],
      ];
      for (const [lx, ly, lz] of lemons) {
        const lemon = new THREE.Mesh(new THREE.SphereGeometry(lemonR, 8, 6), MAT.binYellow);
        lemon.scale.set(0.85, 1.25, 0.85);
        lemon.position.set(lx, Math.min(ly, h - lemonR * 1.2), lz);
        lemon.castShadow = true;
        g.add(lemon);
      }
      return g;
    }
  },

  potted_plant: {
    type: 'potted_plant',
    name: 'Plante en pot',
    category: 'exterieur',
    defaultDims: { w: 0.45, h: 1.10, d: 0.45 },
    defaultColor: 'foliageDark',
    desc: 'Plante verte décorative en pot terre cuite tourné avec soucoupe, tiges ligneuses et feuillage en grappe.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const baseR = Math.min(w, d) * 0.48;
      const potH = Math.max(0.14, h * 0.34);

      // Pot terre cuite tourné avec soucoupe et rebord roulé (LatheGeometry 12 segs)
      const potPts = [
        new THREE.Vector2(0.001, 0),
        new THREE.Vector2(baseR * 0.62, 0),
        new THREE.Vector2(baseR * 0.66, potH * 0.08),
        new THREE.Vector2(baseR * 0.56, potH * 0.09),
        new THREE.Vector2(baseR * 0.72, potH * 0.86),
        new THREE.Vector2(baseR * 0.78, potH * 0.88),
        new THREE.Vector2(baseR * 0.78, potH),
        new THREE.Vector2(baseR * 0.68, potH),
        new THREE.Vector2(baseR * 0.64, potH * 0.88),
        new THREE.Vector2(0.001, potH * 0.86),
      ];
      const potMesh = new THREE.Mesh(new THREE.LatheGeometry(potPts, 12), MAT.terracotta);
      potMesh.castShadow = true;
      potMesh.receiveShadow = true;
      g.add(potMesh);

      // Disque terreau sombre
      g.add(cyl(baseR * 0.64, baseR * 0.62, 0.016, 10, 0, potH * 0.90, 0, MAT.darkWood));

      // 3 tiges ligneuses ramifiées
      const stemTopY = potH + (h - potH) * 0.48;
      const stems: Array<[number, number, number]> = [
        [0, stemTopY + 0.05, 0],
        [-baseR * 0.28, stemTopY - 0.04, baseR * 0.16],
        [baseR * 0.26, stemTopY - 0.02, -baseR * 0.18],
      ];
      for (const [sx, sy, sz] of stems) {
        addStrut(g, new THREE.Vector3(0, potH * 0.90, 0), new THREE.Vector3(sx, sy, sz), Math.max(0.012, baseR * 0.065), MAT.darkWood, 6);
      }

      // Feuillage organique en grappe (7 volumes DodecahedronGeometry contenus dans w, h, d)
      const leafSpecs: Array<[number, number, number, number]> = [
        [0, potH + (h - potH) * 0.68, 0, Math.min(baseR * 0.56, (h - potH) * 0.28)],
        [-baseR * 0.34, potH + (h - potH) * 0.52, baseR * 0.20, Math.min(baseR * 0.44, (h - potH) * 0.22)],
        [baseR * 0.32, potH + (h - potH) * 0.56, -baseR * 0.20, Math.min(baseR * 0.42, (h - potH) * 0.22)],
        [baseR * 0.24, potH + (h - potH) * 0.42, baseR * 0.30, Math.min(baseR * 0.38, (h - potH) * 0.20)],
        [-baseR * 0.24, potH + (h - potH) * 0.44, -baseR * 0.28, Math.min(baseR * 0.38, (h - potH) * 0.20)],
        [0.06 * baseR, potH + (h - potH) * 0.80, -0.05 * baseR, Math.min(baseR * 0.34, (h - potH) * 0.18)],
        [-0.08 * baseR, potH + (h - potH) * 0.64, 0.28 * baseR, Math.min(baseR * 0.32, (h - potH) * 0.17)],
      ];
      for (const [lx, ly, lz, lr] of leafSpecs) {
        const clampedR = Math.max(0.03, Math.min(lr, h - ly, baseR * 0.92));
        const cluster = new THREE.Mesh(new THREE.DodecahedronGeometry(clampedR, 1), primaryMat);
        cluster.position.set(lx, ly, lz);
        cluster.scale.set(1.05, 0.92, 1.0);
        cluster.castShadow = true;
        cluster.receiveShadow = true;
        g.add(cluster);
      }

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
    desc: 'Fenêtre blanche à dormant profilé, meneau, poignée chromée, appui chanfreiné et linteau auto.',
    buildMesh(w, h, d, primaryMat, MAT, data, isFullWalls) {
      const g = new THREE.Group();
      const wallTop = isFullWalls ? 2.50 : 1.30;
      const sillH = data && data.sillH !== undefined ? data.sillH : 0.95;
      const winTop = Math.min(h, wallTop);
      // Solid sill below window (strict wall thickness d)
      g.add(box(-w / 2, w / 2, -0.5, Math.min(sillH, wallTop), -d / 2, d / 2, primaryMat));
      if (winTop > sillH) {
        const sill = createRoundedBox(w, 0.050, Math.min(d * 0.80, d - 0.02), 0.006, MAT.whiteFrame, { bevel: 0.004, segments: 4 });
        sill.position.set(0, sillH, 0);
        g.add(sill);

        const openY1 = sillH + 0.050;
        const openH = Math.max(0.05, winTop - openY1);
        const frameD = Math.min(0.09, d * 0.42);
        const border = Math.min(0.052, w * 0.12, openH * 0.18);
        const winFrame = createFramePanel(w, openH, frameD, border, MAT.whiteFrame, MAT.glass, { recess: 0.018 });
        winFrame.position.set(0, openY1 + openH / 2, 0);
        g.add(winFrame);

        if (w >= 0.85) {
          // Center mullion + discrete interior chrome handle
          g.add(box(-0.024, 0.024, openY1 + border, winTop - border, -frameD * 0.48, frameD * 0.48, MAT.whiteFrame));
          if (openH > 0.25) {
            const hy = Math.min(winTop - 0.06, openY1 + openH * 0.48);
            g.add(box(-0.010, 0.010, hy - 0.05, hy + 0.02, -frameD * 0.62, -frameD * 0.44, MAT.chrome));
          }
        }
        if (data && data.hasBars) {
          const bars = Math.max(2, Math.floor(w / 0.22));
          for (let i = 0; i <= bars; i++) {
            const bx = -w / 2 + 0.08 + (i / bars) * Math.max(0.1, w - 0.16);
            g.add(box(bx - 0.010, bx + 0.010, sillH, winTop, -d * 0.44, -d * 0.38, MAT.blackMetal));
          }
          if (openH > 0.40) {
            g.add(box(-w / 2 + 0.06, w / 2 - 0.06, sillH + openH * 0.50, sillH + openH * 0.50 + 0.020, -d * 0.44, -d * 0.38, MAT.blackMetal));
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
    desc: 'Fenêtre blanche à dormant profilé, meneau, poignée, linteau auto et 2 volets bois à lames et pentures noires.',
    buildMesh(w, h, d, primaryMat, MAT, data, isFullWalls) {
      const g = new THREE.Group();
      const wallTop = isFullWalls ? h : Math.min(1.30, h);
      const sillH = data && data.sillH !== undefined ? data.sillH : 1.0;
      const yMin = data && data.baseY !== undefined ? data.baseY : -0.5;
      const lintelH = h > sillH + 0.50 ? Math.min(0.35, h * 0.14) : 0;
      const openTop = h - lintelH;
      const winTop = Math.min(openTop, wallTop);

      // Allège pleine (suit primaryMat, épaisseur stricte d)
      g.add(box(-w / 2, w / 2, yMin, Math.min(sillH, wallTop), -d / 2, d / 2, primaryMat));

      if (winTop > sillH) {
        const sill = createRoundedBox(w, 0.050, Math.min(d * 0.78, d - 0.02), 0.006, MAT.whiteFrame, { bevel: 0.004, segments: 4 });
        sill.position.set(0, sillH, 0);
        g.add(sill);

        const openY1 = sillH + 0.050;
        const openH = Math.max(0.05, winTop - openY1);
        const frameD = Math.min(0.09, d * 0.44);
        const border = Math.min(0.050, w * 0.12, openH * 0.18);
        const winFrame = createFramePanel(w, openH, frameD, border, MAT.whiteFrame, MAT.glass, { recess: 0.016 });
        winFrame.position.set(0, openY1 + openH / 2, 0);
        g.add(winFrame);

        if (w >= 0.80) {
          g.add(box(-0.024, 0.024, openY1 + border, winTop - border, -frameD * 0.46, frameD * 0.46, MAT.whiteFrame));
          if (openH > 0.22) {
            const hy = Math.min(winTop - 0.05, openY1 + openH * 0.48);
            g.add(box(-0.010, 0.010, hy - 0.05, hy + 0.02, -frameD * 0.62, -frameD * 0.44, MAT.chrome));
          }
        }

        // 2 detailed planked wooden shutters on exterior (+Z) face with black iron hinge straps
        const sw = Math.min(0.60, w * 0.48);
        addWoodenShutterLeaf(g, -w / 2 - sw - 0.02, -w / 2 - 0.02, sillH, winTop, d / 2 + 0.015, d / 2 + 0.055, 2, MAT);
        addWoodenShutterLeaf(g, w / 2 + 0.02, w / 2 + sw + 0.02, sillH, winTop, d / 2 + 0.015, d / 2 + 0.055, 2, MAT);
      }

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
    desc: 'Baie vitrée double vantaux coulissants à profilés fins, seuil alu, poignées et volets bois optionnels.',
    buildMesh(w, h, d, primaryMat, MAT, data, isFullWalls) {
      const g = new THREE.Group();
      const wallTop = isFullWalls ? 2.50 : 1.30;
      const top = Math.min(h, wallTop);
      const frameD = Math.min(0.11, d * 0.48);
      const stileW = 0.055;

      // Slim aluminum threshold
      g.add(box(-w / 2, w / 2, 0, 0.032, -frameD * 0.52, frameD * 0.52, MAT.silver));

      // Outer white frame stiles
      g.add(box(-w / 2, -w / 2 + stileW, 0.032, top, -frameD / 2, frameD / 2, MAT.whiteFrame));
      g.add(box(w / 2 - stileW, w / 2, 0.032, top, -frameD / 2, frameD / 2, MAT.whiteFrame));

      // 2 slightly offset sliding glass leaves (anti Z-fighting)
      const leafW = Math.max(0.20, (w - stileW * 2) / 2 + 0.02);
      const leafH = Math.max(0.08, top - 0.032 - (isFullWalls && h < 2.50 ? 0.05 : 0));
      const leafBorder = Math.min(0.048, leafW * 0.14);
      const leftLeaf = createFramePanel(leafW, leafH, frameD * 0.42, leafBorder, MAT.whiteFrame, MAT.glass, { recess: 0.010 });
      leftLeaf.position.set(-w / 2 + stileW + leafW / 2 - 0.01, 0.032 + leafH / 2, -frameD * 0.16);
      g.add(leftLeaf);

      const rightLeaf = createFramePanel(leafW, leafH, frameD * 0.42, leafBorder, MAT.whiteFrame, MAT.glass, { recess: 0.010 });
      rightLeaf.position.set(w / 2 - stileW - leafW / 2 + 0.01, 0.032 + leafH / 2, frameD * 0.16);
      g.add(rightLeaf);

      // Center meeting stile & vertical pull handles (inside ±d*0.38)
      g.add(box(-0.024, 0.024, 0.032, top, -frameD * 0.36, frameD * 0.36, MAT.whiteFrame));
      if (top > 1.05) {
        g.add(box(-0.046, -0.032, 0.96, 1.14, -frameD * 0.56, -frameD * 0.38, MAT.chrome));
        g.add(box(0.032, 0.046, 0.96, 1.14, frameD * 0.38, frameD * 0.56, MAT.chrome));
      }

      if (isFullWalls && h < 2.50) {
        g.add(box(-w / 2, w / 2, h - 0.055, h, -frameD / 2, frameD / 2, MAT.whiteFrame));
        g.add(box(-w / 2, w / 2, h, 2.50, -d / 2, d / 2, primaryMat));
      }
      if (data && data.hasShutters) {
        const sw = Math.min(0.68, w * 0.44);
        addWoodenShutterLeaf(g, -w / 2 - sw - 0.02, -w / 2 - 0.02, 0.04, top, d / 2 + 0.01, d / 2 + 0.05, 3, MAT);
        addWoodenShutterLeaf(g, w / 2 + 0.02, w / 2 + sw + 0.02, 0.04, top, d / 2 + 0.01, d / 2 + 0.05, 3, MAT);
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
    desc: 'Porte d\'entrée bois foncé moulurée à rainures verticales, seuil alu et béquilles chromées.',
    buildMesh(w, h, d, primaryMat, MAT, _data, isFullWalls) {
      const g = new THREE.Group();
      const top = Math.min(h, isFullWalls ? 2.50 : 1.30);
      const frameD = Math.min(d * 0.60, d - 0.04);
      const jambW = 0.065;

      // Molded door jambs & aluminum threshold
      g.add(box(-w / 2, -w / 2 + jambW, 0, top, -frameD / 2, frameD / 2, primaryMat));
      g.add(box(w / 2 - jambW, w / 2, 0, top, -frameD / 2, frameD / 2, primaryMat));
      g.add(box(-w / 2, w / 2, 0, 0.028, -frameD * 0.56, frameD * 0.56, MAT.silver));
      if (isFullWalls && top >= h) {
        g.add(box(-w / 2, w / 2, h - jambW, h, -frameD / 2, frameD / 2, primaryMat));
      }

      // Recessed vertical-grooved door leaf
      const leafW = Math.max(0.20, w - jambW * 2);
      const leafH = Math.max(0.20, top - 0.028 - (isFullWalls && top >= h ? jambW : 0));
      const leafD = Math.min(0.056, frameD * 0.45);
      const leaf = createFramePanel(leafW, leafH, leafD, 0.085, primaryMat, primaryMat, { recess: 0.008 });
      leaf.position.set(0, 0.028 + leafH / 2, 0);
      g.add(leaf);

      // Subtle vertical plank grooves on both faces
      const grooves = 5;
      const grooveSpan = leafW - 0.24;
      if (grooveSpan > 0.15) {
        for (let i = 0; i < grooves; i++) {
          const gx = -grooveSpan / 2 + (i / (grooves - 1)) * grooveSpan;
          [-1, 1].forEach((zSide) => {
            g.add(box(gx - 0.004, gx + 0.004, 0.14, Math.max(0.20, leafH - 0.10), zSide * (leafD * 0.36), zSide * (leafD * 0.40), MAT.charcoal));
          });
        }
      }

      // Chrome lever handles & lock cylinder on both faces (strictly inside ±d*0.44)
      if (top > 1.05) {
        const hx = w / 2 - jambW - 0.095;
        const hzMax = Math.min(d * 0.42, leafD * 0.5 + 0.048);
        [-1, 1].forEach((zSide) => {
          g.add(box(hx - 0.018, hx + 0.018, 0.90, 1.08, zSide * (leafD / 2), zSide * (leafD / 2 + 0.008), MAT.chrome));
          g.add(box(hx - 0.11, hx + 0.012, 1.01, 1.032, zSide * (hzMax - 0.014), zSide * hzMax, MAT.chrome));
          const key = cyl(0.010, 0.010, 0.010, 8, hx, 0.94, zSide * (leafD / 2 + 0.010), MAT.silver);
          key.rotation.x = Math.PI / 2;
          g.add(key);
        });
      }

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
    desc: 'Bloc-porte intérieur mouluré 3 panneaux avec huisserie et béquilles chromées.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const jambW = 0.052;
      g.add(box(-w / 2, -w / 2 + jambW, 0, h, -d / 2, d / 2, MAT.wallInt));
      g.add(box(w / 2 - jambW, w / 2, 0, h, -d / 2, d / 2, MAT.wallInt));
      g.add(box(-w / 2, w / 2, h - jambW, h, -d / 2, d / 2, MAT.wallInt));

      const leafW = Math.max(0.20, w - jambW * 2);
      const leafH = Math.max(0.40, h - jambW);
      const leafD = Math.min(0.044, d * 0.48);
      // 3-panel molded door leaf (top tall + 2 lower panels recessed via frame strips)
      g.add(box(-leafW / 2, leafW / 2, 0, leafH, -leafD * 0.36, leafD * 0.36, primaryMat));
      [-1, 1].forEach((zSide) => {
        const z1 = zSide > 0 ? leafD * 0.36 : -leafD / 2;
        const z2 = zSide > 0 ? leafD / 2 : -leafD * 0.36;
        // Side stiles + bottom/mid/top rails
        g.add(box(-leafW / 2, -leafW / 2 + 0.08, 0, leafH, z1, z2, primaryMat));
        g.add(box(leafW / 2 - 0.08, leafW / 2, 0, leafH, z1, z2, primaryMat));
        g.add(box(-leafW / 2 + 0.08, leafW / 2 - 0.08, 0, 0.14, z1, z2, primaryMat));
        g.add(box(-leafW / 2 + 0.08, leafW / 2 - 0.08, leafH * 0.38, leafH * 0.45, z1, z2, primaryMat));
        g.add(box(-leafW / 2 + 0.08, leafW / 2 - 0.08, leafH - 0.11, leafH, z1, z2, primaryMat));
      });

      // Chrome lever handles on rosettes (strictly inside ±d/2)
      const hx = w / 2 - jambW - 0.085;
      const hzMax = Math.min(d / 2 - 0.004, leafD / 2 + 0.036);
      [-1, 1].forEach((zSide) => {
        const ros = cyl(0.022, 0.022, 0.008, 10, hx, 1.01, zSide * (leafD / 2 + 0.004), MAT.chrome);
        ros.rotation.x = Math.PI / 2;
        g.add(ros);
        g.add(box(hx - 0.095, hx + 0.012, 1.00, 1.022, zSide * (hzMax - 0.012), zSide * hzMax, MAT.chrome));
      });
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
    desc: 'Muret de soutènement enduit coiffé de chaperons débordants chanfreinés en terre cuite (Mode Plan).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const capH = Math.min(0.055, h * 0.16);
      const overhang = Math.min(0.025, d * 0.14);
      const bodyH = Math.max(0.04, h - capH);
      g.add(box(-w / 2, w / 2, 0, bodyH, -d / 2, d / 2, primaryMat));
      // Segmented chamfered terracotta coping stones
      const stones = Math.max(2, Math.round(w / 0.52));
      const totalW = w + overhang * 2;
      const gap = 0.004;
      const stoneW = Math.max(0.08, (totalW - gap * (stones - 1)) / stones);
      for (let i = 0; i < stones; i++) {
        const cx = -totalW / 2 + stoneW / 2 + i * (stoneW + gap);
        const cap = createRoundedBox(stoneW, capH, d + overhang * 2, 0.008, MAT.terracotta, { bevel: 0.005, segments: 4 });
        cap.position.set(cx, bodyH + 0.002, 0);
        g.add(cap);
      }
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
    desc: 'Bordure béton ou pierre chanfreinée et segmentée délimitant pelouse, gravier ou allée (Mode Plan).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const segs = Math.max(2, Math.round(w / 0.50));
      const gap = 0.004;
      const segW = Math.max(0.08, (w - gap * (segs - 1)) / segs);
      for (let i = 0; i < segs; i++) {
        const cx = -w / 2 + segW / 2 + i * (segW + gap);
        const block = createRoundedBox(segW, h, d, 0.008, primaryMat, { bevel: 0.005, segments: 4 });
        block.position.set(cx, 0, 0);
        g.add(block);
      }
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
    desc: 'Escalier extérieur carrelé à marches chanfreinées descendant vers +Z (Mode Plan).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const steps = Math.max(2, Math.round(h / 0.17));
      const sd = d / steps;
      const treadH = Math.min(0.036, h / steps * 0.28);
      for (let i = 0; i < steps; i++) {
        const sh = ((steps - i) / steps) * h;
        const z1 = -d / 2 + i * sd;
        const riserH = Math.max(0.02, sh - treadH);
        g.add(box(-w / 2, w / 2, 0, riserH, z1, z1 + sd - 0.008, primaryMat));
        const tread = createRoundedBox(w, treadH, sd + 0.014, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
        tread.position.set(0, riserH, z1 + sd / 2 + 0.005);
        g.add(tread);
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
    defaultDims: { w: 1.00, h: 0.42, d: 0.42 },
    defaultColor: 'charcoal',
    desc: 'Bac jardinière rectangulaire vide chanfreiné anthracite à rebord roulé et terreau.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const potH = h;
      const rimH = Math.min(0.045, potH * 0.14);
      const rimT = Math.min(0.032, w * 0.06, d * 0.08);
      // Chamfered planter body + rolled top collar
      const body = createRoundedBox(w - 0.016, Math.max(0.04, potH - rimH), d - 0.016, 0.018, primaryMat, { bevel: 0.006, segments: 5 });
      g.add(body);
      const rim = createRoundedBox(w, rimH, d, 0.020, primaryMat, { bevel: 0.006, segments: 5 });
      rim.position.set(0, potH - rimH, 0);
      g.add(rim);
      // Recessed dark soil (strictly empty planter — user places trees separately)
      g.add(box(-w / 2 + rimT, w / 2 - rimT, Math.max(0.02, potH - 0.028), potH + 0.003, -d / 2 + rimT, d / 2 - rimT, MAT.darkWood));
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
    desc: 'Cuve murale verticale chanfreinée à nervures horizontales, bouchon et robinet laiton.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const body = createRoundedBox(w, h - 0.02, d, 0.028, primaryMat, { bevel: 0.008, segments: 5 });
      g.add(body);
      const ribs = 6;
      for (let i = 1; i < ribs; i++) {
        const ry = (i / ribs) * (h - 0.04);
        const rib = createRoundedBox(w - 0.03, 0.026, 0.016, 0.006, MAT.fabricBeige, { bevel: 0.003, segments: 4 });
        rib.position.set(0, ry, d / 2 + 0.006);
        g.add(rib);
      }
      // Brass spigot + handle
      const tapY = Math.min(0.28, h * 0.16);
      const tap = cyl(0.018, 0.020, 0.085, 10, 0, tapY, d / 2 + 0.042, MAT.brass);
      tap.rotation.x = Math.PI / 2;
      g.add(tap);
      g.add(cyl(0.010, 0.010, 0.042, 8, 0, tapY + 0.025, d / 2 + 0.055, MAT.brass));
      g.add(cyl(0.075, 0.082, 0.026, 12, 0, h - 0.01, 0, MAT.fabricBeige));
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
    desc: 'Groupe extérieur clim/PAC chanfreiné avec grille ventilateur à lames et pieds supports.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const footH = Math.min(0.08, h * 0.14);
      const bodyH = Math.max(0.15, h - footH);
      [-w * 0.36, w * 0.36].forEach((fx) => {
        const foot = createRoundedBox(0.07, footH, d - 0.04, 0.010, MAT.charcoal, { bevel: 0.004, segments: 4 });
        foot.position.set(fx, 0, 0);
        g.add(foot);
      });
      const body = createRoundedBox(w, bodyH, d, 0.018, primaryMat, { bevel: 0.006, segments: 5 });
      body.position.set(0, footH, 0);
      g.add(body);
      // Fan recess + concentric grille ring + 3 blades
      const fanR = Math.min(bodyH * 0.36, w * 0.24);
      const fanX = -w * 0.14;
      const fanY = footH + bodyH * 0.50;
      const fan = cyl(fanR, fanR, 0.012, 16, fanX, fanY, d / 2 + 0.006, MAT.charcoal);
      fan.rotation.x = Math.PI / 2;
      g.add(fan);
      const guard = new THREE.Mesh(new THREE.TorusGeometry(fanR * 0.96, 0.008, 6, 16), MAT.silver);
      guard.position.set(fanX, fanY, d / 2 + 0.014);
      g.add(guard);
      const guardInner = new THREE.Mesh(new THREE.TorusGeometry(fanR * 0.52, 0.005, 6, 14), MAT.silver);
      guardInner.position.set(fanX, fanY, d / 2 + 0.014);
      g.add(guardInner);
      g.add(box(w * 0.20, w * 0.46, footH + 0.06, h - 0.06, d / 2 + 0.002, d / 2 + 0.010, MAT.rearFurniture));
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
    desc: 'Bac composteur carré chanfreiné à nervures ventilées, couvercle débordant et trappe basse.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const lidH = Math.min(0.06, h * 0.08);
      const bodyH = Math.max(0.20, h - lidH);
      const body = createRoundedBox(w - 0.02, bodyH, d - 0.02, 0.022, primaryMat, { bevel: 0.006, segments: 5 });
      g.add(body);
      const lid = createRoundedBox(w + 0.02, lidH, d + 0.02, 0.024, MAT.charcoal, { bevel: 0.006, segments: 5 });
      lid.position.set(0, bodyH + 0.002, 0);
      g.add(lid);
      // Ventilation ribs & lower extraction hatch
      const hatch = createRoundedBox(w * 0.62, bodyH * 0.28, 0.016, 0.010, MAT.charcoal, { bevel: 0.004, segments: 4 });
      hatch.position.set(0, 0.06, d / 2 - 0.004);
      g.add(hatch);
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
    desc: 'Panneau de clôture brise-vue sombre avec poteaux métalliques coiffés de chapeaux (Mode Plan).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const postW = Math.min(0.05, d);
      const panel = createRoundedBox(w, h - 0.03, Math.max(0.018, d * 0.50), 0.006, primaryMat, { bevel: 0.003, segments: 4 });
      g.add(panel);
      const posts = Math.max(2, Math.round(w / 2.0));
      for (let i = 0; i <= posts; i++) {
        const px = -w / 2 + (i / posts) * w;
        const cx = i === 0 ? -w / 2 + postW / 2 : i === posts ? w / 2 - postW / 2 : px;
        g.add(box(cx - postW / 2, cx + postW / 2, 0, h - 0.015, -postW / 2, postW / 2, MAT.silver));
        const cap = createRoundedBox(postW + 0.010, 0.020, postW + 0.010, 0.005, MAT.charcoal, { bevel: 0.004, segments: 4 });
        cap.position.set(cx, h - 0.020, 0);
        g.add(cap);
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
    desc: 'Massif de lauriers multi-troncs à tiges inclinées et feuillage étagé organique.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const stems = Math.max(3, Math.round(w / 0.65));
      for (let i = 0; i < stems; i++) {
        const frac = stems === 1 ? 0.5 : i / (stems - 1);
        const sx = -w * 0.36 + frac * (w * 0.72);
        const stemH = h * (0.38 + (i % 2) * 0.08);
        const leanX = (i % 2 === 0 ? -1 : 1) * 0.06;
        addStrut(g, new THREE.Vector3(sx, 0, 0), new THREE.Vector3(sx + leanX, stemH, (i % 2 === 0 ? -1 : 1) * d * 0.06), 0.028, MAT.darkWood, 6);

        const r = Math.min(d * 0.44, (w / stems) * 0.68, h * 0.30);
        const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), i % 2 === 0 ? primaryMat : MAT.foliageLight);
        c1.position.set(sx + leanX, stemH + r * 0.55, (i % 2 === 0 ? -1 : 1) * d * 0.08);
        c1.scale.set(1.06, 1.08, 0.92);
        c1.castShadow = true;
        c1.receiveShadow = true;
        g.add(c1);

        const r2 = r * 0.72;
        const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(r2, 1), i % 2 === 0 ? MAT.foliageLight : primaryMat);
        c2.position.set(sx - leanX * 0.6, Math.min(h - r2, stemH + r * 1.10), (i % 2 === 0 ? 1 : -1) * d * 0.08);
        c2.scale.set(1.02, 0.90, 0.95);
        c2.castShadow = true;
        c2.receiveShadow = true;
        g.add(c2);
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
    desc: 'Bandeau végétal bas organique longeant une retombée de terrasse ou un muret (Mode Plan).',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      // Rounded hedge core + organic leaf tufts along the top
      const core = createRoundedBox(w, h * 0.78, d * 0.88, 0.03, primaryMat, { bevel: 0.010, segments: 4 });
      g.add(core);
      const tufts = Math.max(4, Math.round(w / 0.28));
      const tr = Math.min(d * 0.48, h * 0.36);
      for (let i = 0; i < tufts; i++) {
        const fx = -w / 2 + tr + (i / Math.max(1, tufts - 1)) * Math.max(0.05, w - tr * 2);
        const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(tr, 1), primaryMat);
        tuft.position.set(fx, h * 0.62 + (i % 2) * (h * 0.08), (i % 2 === 0 ? -1 : 1) * d * 0.08);
        tuft.scale.set(1.18, 0.80, 0.92);
        tuft.castShadow = true;
        tuft.receiveShadow = true;
        g.add(tuft);
      }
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
    desc: 'Banc bois d\'entrée à 2 étagères à lattes chanfreinées et coussin bombé bleu canard.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const legT = 0.034;
      const cushionH = Math.min(0.068, h * 0.16);
      const seatTop = h - cushionH;
      [
        [-w / 2 + legT / 2, -d / 2 + legT / 2],
        [w / 2 - legT / 2, -d / 2 + legT / 2],
        [-w / 2 + legT / 2, d / 2 - legT / 2],
        [w / 2 - legT / 2, d / 2 - legT / 2],
      ].forEach(([lx, lz]) => {
        const leg = createRoundedBox(legT, seatTop, legT, 0.008, primaryMat, { bevel: 0.003, segments: 4 });
        leg.position.set(lx, 0, lz);
        g.add(leg);
      });
      [0.10, 0.25].forEach((sy) => {
        const slats = 4;
        const innerD = d - legT * 2;
        const gap = 0.012;
        const sd = Math.max(0.02, (innerD - gap * (slats - 1)) / slats);
        for (let i = 0; i < slats; i++) {
          const cz = -innerD / 2 + sd / 2 + i * (sd + gap);
          const slat = createRoundedBox(w - legT * 2, 0.018, sd, 0.004, primaryMat, { bevel: 0.002, segments: 4 });
          slat.position.set(0, sy, cz);
          g.add(slat);
        }
      });
      const deck = createRoundedBox(w - 0.01, 0.024, d - 0.01, 0.008, primaryMat, { bevel: 0.003, segments: 4 });
      deck.position.set(0, seatTop - 0.024, 0);
      g.add(deck);
      const cush = createCushion(w - 0.016, cushionH, d - 0.016, MAT.teal, { segsW: 10, segsH: 6 });
      cush.position.set(0, seatTop, 0);
      g.add(cush);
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
    desc: 'Table de terrasse recouverte de sa housse de protection grise arrondie à cordon élastique.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const cover = createRoundedBox(w, h - 0.04, d, 0.06, primaryMat, { bevel: 0.018, segments: 5 });
      cover.position.set(0, 0.04, 0);
      g.add(cover);
      const hem = createRoundedBox(w - 0.02, 0.042, d - 0.02, 0.04, MAT.charcoal, { bevel: 0.008, segments: 4 });
      g.add(hem);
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
    desc: 'Segment de grillage vert avec poteaux à chapeaux et lisse supérieure (Mode Plan).',
    buildMesh(w, h, _d, primaryMat, MAT) {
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
      // Slim top wire rail
      const rail = cyl(0.010, 0.010, w, 6, 0, h - 0.015, 0, primaryMat);
      rail.rotation.z = Math.PI / 2;
      g.add(rail);
      const posts = Math.max(2, Math.round(w / 2.0));
      for (let i = 0; i <= posts; i++) {
        const px = -w / 2 + (i / posts) * w;
        g.add(cyl(0.025, 0.025, h + 0.04, 8, px, (h + 0.04) / 2, 0, primaryMat));
        g.add(cyl(0.028, 0.028, 0.018, 8, px, h + 0.046, 0, MAT.charcoal));
      }
      return g;
    }
  },

  stairs_wood: {
    type: 'stairs_wood',
    name: 'Escalier bois jardin',
    category: 'archi',
    layer: 'plan',
    defaultDims: { w: 2.10, h: 0.43, d: 1.45 },
    defaultColor: 'deckWood',
    defaultY: -0.48,
    desc: '5 marches en bois à lames rainurées descendant vers le jardin (+Z), 2 spots LED inox sur la 3e marche et bordure végétale latérale en escalier.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const steps = 5;
      const sd = d / steps;
      const treadH = Math.min(0.032, (h / (steps + 1)) * 0.42);
      const plankGap = 0.004;
      const noseOverhang = 0.014;
      const plankD = Math.max(0.02, (sd + noseOverhang - plankGap) / 2);

      // Contremarche haute de raccord terrasse (z = -d/2) jusqu'à y = h
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, -d / 2 + 0.024, primaryMat));

      // 5 marches fermées descendantes (-Z -> +Z), girons en 2 lames chanfreinées
      for (let i = 0; i < steps; i++) {
        const topY = h * ((steps - i) / (steps + 1));
        const z1 = -d / 2 + i * sd;
        const riserH = Math.max(0.016, topY - treadH);

        // Contremarche fermée légèrement en retrait sous le nez de marche
        g.add(box(-w / 2, w / 2, 0, riserH, z1, z1 + sd - 0.012, primaryMat));

        // 2 lames parallèles à X avec joint fin et nez débordant vers +Z
        const treadBackZ = createRoundedBox(w, treadH, plankD, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        treadBackZ.position.set(0, riserH, z1 + plankD / 2);
        g.add(treadBackZ);

        const treadFrontZ = createRoundedBox(w, treadH, plankD, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        treadFrontZ.position.set(0, riserH, z1 + plankD + plankGap + plankD / 2);
        g.add(treadFrontZ);

        // Bordure végétale latérale en escalier (joue droite +X)
        const hedgeW = 0.065;
        const hedgeH = Math.max(0.02, topY - 0.004);
        const hedgeX = w / 2 + 0.028;
        const hedgeBlock = createRoundedBox(hedgeW, hedgeH, sd + 0.01, 0.018, MAT.foliageDark, {
          bevel: 0.006,
          segments: 3,
        });
        hedgeBlock.position.set(hedgeX, 0, z1 + sd / 2);
        g.add(hedgeBlock);

        // 2 petites touffes organiques le long de la marche
        for (let t = 0; t < 2; t++) {
          const tz = z1 + (t === 0 ? sd * 0.28 : sd * 0.72);
          const tr = Math.min(0.032, sd * 0.14);
          const tuftMat = (i + t) % 2 === 0 ? MAT.foliageDark : MAT.foliageLight;
          const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(tr, 0), tuftMat);
          tuft.position.set(hedgeX + (t === 0 ? 0.010 : -0.006), Math.max(tr, hedgeH - 0.008), tz);
          tuft.scale.set(1.0, 0.72, 1.15);
          tuft.castShadow = true;
          tuft.receiveShadow = true;
          g.add(tuft);
        }

        // 2 minuscules touches fleuries blanches
        for (let b = 0; b < 2; b++) {
          const bz = z1 + (b === 0 ? sd * 0.36 : sd * 0.78);
          const bloom = new THREE.Mesh(new THREE.OctahedronGeometry(0.010, 0), MAT.ceramicWhite);
          bloom.position.set(hedgeX + (b === 0 ? 0.022 : 0.014), Math.max(0.012, hedgeH * (b === 0 ? 0.96 : 0.62)), bz);
          bloom.castShadow = false;
          bloom.receiveShadow = true;
          g.add(bloom);
        }
      }

      // 2 spots LED ronds inox encastrés sur la 3e marche (i = 2, marche centrale)
      const midTopY = h * ((steps - 2) / (steps + 1));
      const midZ = -d / 2 + 2.5 * sd;
      [-w / 2 + 0.12, w / 2 - 0.12].forEach((lx) => {
        g.add(cyl(0.044, 0.048, 0.008, 12, lx, midTopY + 0.003, midZ, MAT.chrome));
        g.add(cyl(0.033, 0.033, 0.010, 12, lx, midTopY + 0.004, midZ, MAT.ledDiffuser));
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
    desc: '4 marches terre cuite à nez chanfreiné descendant vers -X avec muret latéral coiffé de chaperons.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      addTerracottaStaircase(g, w, h, d, 1, primaryMat, MAT);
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
    desc: '4 marches béton extérieures à nez chanfreiné descendant vers -X.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const steps = 4;
      const sw = w / steps;
      const treadH = Math.min(0.036, (h / steps) * 0.34);
      for (let i = 0; i < steps; i++) {
        const sh = ((i + 1) / steps) * h;
        const x1 = -w / 2 + i * sw;
        const riserH = Math.max(0.02, sh - treadH);
        g.add(box(x1 + 0.006, x1 + sw, 0, riserH, -d / 2, d / 2, primaryMat));
        const tread = createRoundedBox(sw + 0.014, treadH, d, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
        tread.position.set(x1 + sw / 2 - 0.004, riserH, 0);
        g.add(tread);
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
    desc: 'Sapin de Noël naturel à branches étagées, guirlande dorée, micro-lumières, boules rouges/or/blanches et étoile.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const rBase = Math.min(w, d) / 2;

      // Socle bois arrondi + tronc fuselé
      const base = createRoundedBox(Math.min(0.38, rBase * 0.72), 0.11, Math.min(0.38, rBase * 0.72), 0.04, MAT.mediumOak, { bevel: 0.008, segments: 5 });
      g.add(base);
      const trunk = createTaperedLeg(0.036, 0.072, h * 0.36, MAT.darkWood, { segments: 8 });
      trunk.position.set(0, 0.08, 0);
      g.add(trunk);

      // 6 étages de feuillage naturel + branches radiales évasées
      const tiers = 6;
      const startY = h * 0.22;
      const usableH = h - startY - 0.12;
      for (let i = 0; i < tiers; i++) {
        const frac = i / (tiers - 1);
        const tr = rBase * (0.94 - frac * 0.74);
        const th = Math.max(0.24, usableH * (0.34 - frac * 0.14));
        const ty = startY + frac * (usableH * 0.88);

        const cone = new THREE.Mesh(new THREE.ConeGeometry(tr * 0.90, th, 9), primaryMat);
        cone.position.set(0, ty + th * 0.28, 0);
        cone.rotation.y = i * 0.55;
        cone.castShadow = true;
        cone.receiveShadow = true;
        g.add(cone);

        // Branches/touffes radiales pour casser l'aspect cône lisse
        const branches = Math.max(4, 8 - i);
        for (let b = 0; b < branches; b++) {
          const ang = (b / branches) * Math.PI * 2 + i * 0.65;
          const brLen = tr * 0.95;
          const bx = Math.cos(ang) * brLen * 0.52;
          const bz = Math.sin(ang) * brLen * 0.52;
          const tuft = new THREE.Mesh(new THREE.ConeGeometry(Math.max(0.055, tr * 0.22), Math.max(0.14, brLen * 0.65), 6), primaryMat);
          tuft.position.set(bx, ty + 0.02, bz);
          tuft.rotation.set(0, -ang + Math.PI / 2, -1.25);
          tuft.castShadow = true;
          g.add(tuft);
        }

        // Boules décoratives rouges, or et blanches
        const ornCount = Math.max(2, 6 - Math.floor(i * 0.8));
        for (let o = 0; o < ornCount; o++) {
          const ang = (o / ornCount) * Math.PI * 2 + i * 0.85;
          const ox = Math.cos(ang) * tr * 0.84;
          const oz = Math.sin(ang) * tr * 0.84;
          const oy = ty + 0.01;
          const matOrn = o % 3 === 0 ? MAT.ornamentRed : o % 3 === 1 ? MAT.ornamentGold : MAT.ceramicWhite;
          const ball = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), matOrn);
          ball.position.set(ox, oy, oz);
          g.add(ball);
        }
      }

      // Guirlande hélicoïdale dorée + micro-lumières émissives (zéro PointLight)
      const garlandPts: THREE.Vector3[] = [];
      const turns = 3.2;
      const samples = 24;
      for (let s = 0; s <= samples; s++) {
        const t = s / samples;
        const ang = t * Math.PI * 2 * turns;
        const gr = rBase * (0.90 - t * 0.72);
        const gy = startY + t * (usableH * 0.84);
        garlandPts.push(new THREE.Vector3(Math.cos(ang) * gr, gy, Math.sin(ang) * gr));
      }
      const garlandCurve = new THREE.CatmullRomCurve3(garlandPts);
      const garland = new THREE.Mesh(new THREE.TubeGeometry(garlandCurve, 28, 0.014, 6, false), MAT.ornamentGold);
      g.add(garland);

      for (let s = 1; s < samples; s += 2) {
        const pt = garlandPts[s];
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), MAT.warmBulb);
        bulb.position.set(pt.x * 1.03, pt.y + 0.012, pt.z * 1.03);
        g.add(bulb);
      }

      // Étoile rouge multi-pointes au sommet (y <= h)
      const starY = h - 0.075;
      const star1 = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), MAT.ornamentRed);
      star1.scale.set(0.45, 1.0, 0.45);
      star1.position.set(0, starY, 0);
      g.add(star1);
      const star2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.070, 0), MAT.ornamentRed);
      star2.scale.set(1.0, 0.45, 0.45);
      star2.position.set(0, starY, 0);
      g.add(star2);

      return g;
    }
  },

  desk_pc: {
    type: 'desk_pc',
    name: 'Bureau droit PC + Imprimante',
    category: 'salon',
    defaultDims: { w: 1.25, h: 0.75, d: 0.65 },
    defaultColor: 'blackMetal',
    desc: 'Bureau droit noir chanfreiné avec caisson 3 tiroirs, imprimante, grand écran PC encadré, clavier et enceintes.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const topT = Math.min(0.036, h * 0.06);
      const underY = h - topT;

      // Plateau chanfreiné
      const top = createRoundedBox(w, topT, d, 0.014, primaryMat, { bevel: 0.005, segments: 5 });
      top.position.set(0, underY, 0);
      g.add(top);

      // Caisson gauche à 3 tiroirs distincts + poignées argent
      const pedW = Math.min(0.36, w * 0.30);
      const pedD = d - 0.06;
      const pedX = -w / 2 + 0.02 + pedW / 2;
      const ped = createRoundedBox(pedW, underY, pedD, 0.008, MAT.charcoal, { bevel: 0.003, segments: 4 });
      ped.position.set(pedX, 0, -0.01);
      g.add(ped);

      const dGap = 0.008;
      const dh = (underY - 0.06 - dGap * 2) / 3;
      for (let i = 0; i < 3; i++) {
        const dy = 0.04 + i * (dh + dGap);
        const front = createRoundedBox(pedW - 0.02, dh, 0.016, 0.005, primaryMat, { bevel: 0.002, segments: 4 });
        front.position.set(pedX, dy, pedD / 2 - 0.002);
        g.add(front);
        const handle = createHandle(Math.min(0.11, pedW * 0.36), 0.014, 0.016, MAT.silver, { style: 'bar', orientation: 'horizontal' });
        handle.position.set(pedX, dy + dh / 2, pedD / 2 + 0.006);
        g.add(handle);
      }

      // Pied panneau droit + traverse arrière discrète
      const rightLeg = createRoundedBox(0.04, underY, d - 0.06, 0.008, primaryMat, { bevel: 0.003, segments: 4 });
      rightLeg.position.set(w / 2 - 0.04, 0, 0);
      g.add(rightLeg);
      g.add(box(-w / 2 + pedW + 0.02, w / 2 - 0.06, underY - 0.24, underY - 0.02, -d / 2 + 0.04, -d / 2 + 0.065, primaryMat));

      // Imprimante multifonction sculptée à gauche
      const prW = Math.min(0.36, w * 0.30);
      const prD = Math.min(0.30, d * 0.48);
      const prX = -w / 2 + 0.06 + prW / 2;
      const prZ = -d / 2 + 0.06 + prD / 2;
      const printer = createRoundedBox(prW, 0.17, prD, 0.016, MAT.charcoal, { bevel: 0.006, segments: 5 });
      printer.position.set(prX, h, prZ);
      g.add(printer);
      g.add(box(prX - prW * 0.36, prX + prW * 0.36, h + 0.17, h + 0.20, prZ - prD * 0.42, prZ - prD * 0.26, MAT.ceramicWhite));
      g.add(box(prX - prW * 0.30, prX + prW * 0.30, h + 0.05, h + 0.062, prZ + prD / 2 - 0.01, prZ + prD / 2 + 0.015, MAT.ceramicWhite));

      // Grand écran PC fin encadré + pied + webcam
      const monX = w * 0.14;
      const monZ = -d / 2 + 0.16;
      const monW = Math.min(0.58, w * 0.46);
      const monH = 0.34;
      g.add(box(monX - 0.09, monX + 0.09, h, h + 0.012, monZ - 0.07, monZ + 0.07, MAT.charcoal));
      g.add(box(monX - 0.025, monX + 0.025, h + 0.012, h + 0.14, monZ - 0.022, monZ + 0.010, primaryMat));
      const monFrame = createFramePanel(monW, monH, 0.026, 0.018, MAT.charcoal, MAT.tintedGlass, { recess: 0.006 });
      monFrame.position.set(monX, h + 0.08 + monH / 2, monZ);
      g.add(monFrame);
      g.add(box(monX - 0.032, monX + 0.032, h + 0.08 + monH, h + 0.105 + monH, monZ - 0.016, monZ + 0.014, MAT.blackMetal));

      // Clavier incliné + tapis de souris + souris
      const kb = createRoundedBox(Math.min(0.40, w * 0.34), 0.016, 0.14, 0.006, MAT.charcoal, { bevel: 0.003, segments: 4 });
      kb.position.set(monX - 0.04, h, d / 2 - 0.16);
      kb.rotation.x = 0.06;
      g.add(kb);

      const padX = Math.min(w / 2 - 0.14, monX + 0.28);
      g.add(box(padX - 0.10, padX + 0.10, h + 0.001, h + 0.004, d / 2 - 0.24, d / 2 - 0.06, MAT.blackMetal));
      const mouse = createCushion(0.06, 0.030, 0.105, MAT.charcoal, { segsW: 8, segsH: 6 });
      mouse.position.set(padX, h + 0.004, d / 2 - 0.15);
      g.add(mouse);
      g.add(cyl(0.006, 0.006, 0.005, 6, padX, h + 0.034, d / 2 - 0.15, MAT.aluBlue));

      // 2 enceintes compactes
      [monX - monW / 2 - 0.065, monX + monW / 2 + 0.065].forEach((sx) => {
        if (sx < -w / 2 + 0.06 || sx > w / 2 - 0.06) return;
        const spk = createRoundedBox(0.082, 0.17, 0.10, 0.012, MAT.charcoal, { bevel: 0.004, segments: 4 });
        spk.position.set(sx, h, monZ + 0.02);
        g.add(spk);
        const cone = cyl(0.026, 0.022, 0.006, 10, sx, h + 0.065, monZ + 0.071, MAT.silver);
        cone.rotation.x = Math.PI / 2;
        g.add(cone);
      });

      return g;
    }
  },

  shoe_rack: {
    type: 'shoe_rack',
    name: 'Étagère d\'entrée',
    category: 'salon',
    defaultDims: { w: 0.95, h: 0.95, d: 0.28 },
    defaultColor: 'mediumOak',
    desc: 'Étagère bois 3 niveaux d\'entrée à tablettes chanfreinées avec paniers de rangement et sac.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const t = Math.min(0.028, w * 0.07);
      const footH = 0.035;

      // Petits patins bas
      [
        [-w / 2 + t / 2, -d / 2 + 0.04],
        [w / 2 - t / 2, -d / 2 + 0.04],
        [-w / 2 + t / 2, d / 2 - 0.04],
        [w / 2 - t / 2, d / 2 - 0.04],
      ].forEach(([fx, fz]) => {
        g.add(box(fx - t / 2, fx + t / 2, 0, footH, fz - 0.025, fz + 0.025, MAT.charcoal));
      });

      // Flancs bois chanfreinés + fond bois
      const sideL = createRoundedBox(t, h - footH, d, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
      sideL.position.set(-w / 2 + t / 2, footH, 0);
      g.add(sideL);
      const sideR = createRoundedBox(t, h - footH, d, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
      sideR.position.set(w / 2 - t / 2, footH, 0);
      g.add(sideR);
      g.add(box(-w / 2 + t, w / 2 - t, footH, h - t, -d / 2, -d / 2 + 0.016, primaryMat));

      // Plateau supérieur + 3 tablettes bois chanfreinées
      const innerW = Math.max(0.08, w - t * 2);
      const shelfYs = [footH + 0.04, h * 0.39, h * 0.69, h - t];
      shelfYs.forEach((sy) => {
        const shelf = createRoundedBox(innerW, t, d - 0.012, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        shelf.position.set(0, sy, 0.004);
        g.add(shelf);
      });

      // Panier blanc tressé bas + petit sac bleu canard + petit panier osier haut
      const lowY = shelfYs[0] + t;
      const basketW = Math.max(0.10, innerW * 0.44);
      const basketH = Math.max(0.08, (shelfYs[1] - lowY) * 0.78);
      const whiteBasket = createRoundedBox(basketW, basketH, d - 0.055, 0.018, MAT.ceramicWhite, { bevel: 0.006, segments: 5 });
      whiteBasket.position.set(-innerW / 2 + basketW / 2 + 0.025, lowY, 0.006);
      g.add(whiteBasket);
      g.add(box(-innerW / 2 + basketW / 2 - 0.015, -innerW / 2 + basketW / 2 + 0.065, lowY + basketH * 0.68, lowY + basketH * 0.80, d / 2 - 0.026, d / 2 - 0.018, MAT.rearFurniture));

      const bag = createRoundedBox(Math.max(0.08, innerW * 0.24), Math.max(0.08, basketH * 0.92), d * 0.54, 0.016, MAT.teal, { bevel: 0.005, segments: 4 });
      bag.position.set(innerW / 2 - innerW * 0.16 - 0.025, lowY, 0.01);
      g.add(bag);

      const topShelfY = shelfYs[2] + t;
      const smallBasket = createRoundedBox(Math.max(0.10, innerW * 0.36), Math.max(0.08, (shelfYs[3] - topShelfY) * 0.62), d - 0.065, 0.016, MAT.wicker, { bevel: 0.005, segments: 5 });
      smallBasket.position.set(innerW * 0.20, topShelfY, 0.006);
      g.add(smallBasket);

      return g;
    }
  },

  bath_curtain_closet: {
    type: 'bath_curtain_closet',
    name: 'Placard rideau SDB',
    category: 'sdb',
    defaultDims: { w: 0.66, h: 2.10, d: 0.48 },
    defaultColor: 'curtainBath',
    desc: 'Placard étagères SDB fermé par un rideau géométrique vert d\'eau plissé avec anneaux.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      // White alcove box
      g.add(box(-w / 2, w / 2, 0, h, -d / 2, -d / 2 + 0.04, MAT.wallInt));
      g.add(box(-w / 2, -w / 2 + 0.04, 0, h, -d / 2, d / 2, MAT.wallInt));
      g.add(box(w / 2 - 0.04, w / 2, 0, h, -d / 2, d / 2, MAT.wallInt));

      const innerW = Math.max(0.20, w - 0.08);
      [0.45, 0.90, 1.35, 1.75].forEach((sy, idx) => {
        const sh = createRoundedBox(innerW, 0.028, d - 0.09, 0.005, MAT.ceramicWhite, { bevel: 0.003, segments: 4 });
        sh.position.set(0, sy, -0.01);
        g.add(sh);
        // Folded towel stacks on middle shelves
        if (idx === 1 || idx === 2) {
          const stackMat = idx === 1 ? MAT.fabricBeige : MAT.sofaGray;
          const tw = createRoundedBox(innerW * 0.44, 0.065, d * 0.56, 0.016, stackMat, { bevel: 0.008, segments: 4 });
          tw.position.set(innerW * 0.18, sy + 0.028, -0.02);
          g.add(tw);
          const tw2 = createRoundedBox(innerW * 0.40, 0.055, d * 0.52, 0.016, MAT.ceramicWhite, { bevel: 0.008, segments: 4 });
          tw2.position.set(innerW * 0.18, sy + 0.093, -0.02);
          g.add(tw2);
        }
      });

      // Curtain rod + 7 rings + pleated curtain slightly pulled to the left
      const rodY = h - 0.06;
      const rodZ = d / 2 - 0.032;
      const rod = cyl(0.013, 0.013, w, 10, 0, rodY, rodZ, MAT.whiteFrame);
      rod.rotation.z = Math.PI / 2;
      g.add(rod);

      const curX1 = -w / 2 + 0.025;
      const curX2 = w * 0.34;
      const folds = 6;
      const foldW = (curX2 - curX1) / folds;
      for (let i = 0; i < folds; i++) {
        const fx = curX1 + (i + 0.5) * foldW;
        const zOff = (i % 2 === 0 ? 1 : -1) * 0.012;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.004, 6, 10), MAT.silver);
        ring.rotation.y = Math.PI / 2;
        ring.position.set(fx, rodY, rodZ);
        g.add(ring);

        const panel = createRoundedBox(foldW + 0.006, h - 0.11, 0.022, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
        panel.position.set(fx, 0.03, rodZ + zOff);
        g.add(panel);
      }
      return g;
    }
  },

  wardrobe_half_mirror: {
    type: 'wardrobe_half_mirror',
    name: 'Armoire chêne + 1 porte miroir',
    category: 'chambres',
    defaultDims: { w: 1.05, h: 2.10, d: 0.56 },
    defaultColor: 'lightOak',
    desc: 'Armoire 2 portes détachées (1 porte miroir pleine hauteur à gauche + 1 porte bois à droite).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      addWardrobeCarcassAndDoors(
        g,
        w,
        h,
        d,
        [
          { frac: 0.50, mirror: true },
          { frac: 0.50, handleSide: 'left', handleMat: MAT.silver },
        ],
        primaryMat,
        MAT
      );
      return g;
    }
  },

  trofast_unit: {
    type: 'trofast_unit',
    name: 'Meuble rangement 9 bacs',
    category: 'chambres',
    defaultDims: { w: 0.94, h: 0.54, d: 0.44 },
    defaultColor: 'pinWood',
    desc: 'Meuble bas ouvert en pin à 3 colonnes × 3 bacs plastiques blancs arrondis.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const topT = Math.min(0.028, h * 0.06);
      const sideT = 0.020;
      const divT = 0.016;
      const cols = 3;
      const rows = 3;
      const innerW = Math.max(0.20, w - sideT * 2);
      const colW = (innerW - divT * (cols - 1)) / cols;
      const innerH = Math.max(0.18, h - topT - 0.02);
      const rowH = innerH / rows;

      // Chamfered top plate, side cheeks, back rails & 2 internal dividers
      const top = createRoundedBox(w, topT, d, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
      top.position.set(0, h - topT, 0);
      g.add(top);
      g.add(box(-w / 2, -w / 2 + sideT, 0, h - topT, -d / 2, d / 2, primaryMat));
      g.add(box(w / 2 - sideT, w / 2, 0, h - topT, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + sideT, w / 2 - sideT, 0, 0.022, -d / 2 + 0.01, d / 2 - 0.01, primaryMat));

      for (let i = 1; i < cols; i++) {
        const sx = -w / 2 + sideT + i * colW + (i - 0.5) * divT;
        g.add(box(sx - divT / 2, sx + divT / 2, 0.022, h - topT, -d / 2 + 0.01, d / 2 - 0.01, primaryMat));
      }

      // 9 rounded white storage tubs with protruding top lip & grip cutout
      for (let c = 0; c < cols; c++) {
        const cx = -w / 2 + sideT + c * (colW + divT) + colW / 2;
        for (let r = 0; r < rows; r++) {
          const ry = 0.026 + r * rowH;
          const bw = Math.max(0.08, colW - 0.016);
          const bh = Math.max(0.06, rowH - 0.018);
          const bd = Math.max(0.12, d - 0.036);
          const bin = createRoundedBox(bw, bh, bd, 0.018, MAT.ceramicWhite, { bevel: 0.005, segments: 4 });
          bin.position.set(cx, ry, 0.004);
          g.add(bin);
          // Front lip overhang & dark recessed grip slot
          const lip = createRoundedBox(bw + 0.008, 0.014, 0.018, 0.004, MAT.ceramicWhite, { bevel: 0.002, segments: 4 });
          lip.position.set(cx, ry + bh - 0.014, d / 2 - 0.008);
          g.add(lip);
          g.add(box(cx - 0.028, cx + 0.028, ry + bh - 0.030, ry + bh - 0.018, d / 2 - 0.016, d / 2 - 0.010, MAT.charcoal));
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
    desc: 'Bibliothèque tout bois à tablettes chanfreinées, plinthe et livres variés.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const sideT = 0.026;
      const topT = 0.028;
      const plinthH = Math.min(0.055, h * 0.05);
      const innerW = Math.max(0.14, w - sideT * 2);

      // Side panels, recessed plinth & back panel
      g.add(box(-w / 2, -w / 2 + sideT, 0, h - topT, -d / 2, d / 2, primaryMat));
      g.add(box(w / 2 - sideT, w / 2, 0, h - topT, -d / 2, d / 2, primaryMat));
      g.add(box(-innerW / 2, innerW / 2, 0, plinthH, -d / 2 + 0.015, d / 2 - 0.02, primaryMat));
      g.add(box(-innerW / 2, innerW / 2, plinthH, h - topT, -d / 2 + 0.004, -d / 2 + 0.020, primaryMat));

      const topCap = createRoundedBox(w, topT, d, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
      topCap.position.set(0, h - topT, 0);
      g.add(topCap);

      const levels = Math.max(3, Math.round(h / 0.34) + 1);
      const spanY = Math.max(0.20, h - topT - plinthH - 0.024);
      const stepH = spanY / (levels - 1);
      for (let s = 0; s < levels; s++) {
        const sy = plinthH + s * stepH;
        const shelf = createRoundedBox(innerW, 0.024, d - 0.024, 0.005, primaryMat, { bevel: 0.003, segments: 4 });
        shelf.position.set(0, sy, 0.008);
        g.add(shelf);
        if (s < levels - 1) {
          let bx = -innerW / 2 + 0.024;
          const bEnd = innerW / 2 - 0.024;
          let idx = 0;
          while (bx < bEnd - 0.03) {
            const bw = 0.024 + ((s + idx) % 3) * 0.010;
            if (bx + bw > bEnd) break;
            const bh = Math.min(stepH - 0.048, 0.17 + ((s * 2 + idx) % 4) * 0.026);
            const bd = Math.min(d * 0.64, 0.16 + ((s + idx) % 3) * 0.02);
            const bm = BOOK_MATS[(s * 3 + idx) % BOOK_MATS.length];
            g.add(box(bx, bx + bw - 0.003, sy + 0.024, sy + 0.024 + bh, -bd / 2, bd / 2, bm));
            bx += bw + (idx % 4 === 2 ? 0.032 : 0.004);
            idx++;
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
    desc: 'Paire de petites étagères murales bois chanfreinées (12 cm) avec rebord arrière et petits flacons.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const t = 0.024;
      [0, Math.max(0.18, h - t)].forEach((sy, idx) => {
        const board = createRoundedBox(w, t, d, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        board.position.set(0, sy, 0);
        g.add(board);
        const lip = createRoundedBox(w, 0.030, 0.016, 0.004, primaryMat, { bevel: 0.002, segments: 4 });
        lip.position.set(0, sy + t - 0.002, -d / 2 + 0.008);
        g.add(lip);
        // Small decorative spa bottles/buddha-style figurines kept within bounds
        if (idx === 0) {
          g.add(cyl(0.020, 0.022, 0.075, 10, -w * 0.24, sy + t + 0.038, 0.01, MAT.charcoal));
          g.add(cyl(0.018, 0.020, 0.065, 10, w * 0.22, sy + t + 0.032, 0.01, MAT.terracotta));
        }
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
    desc: 'Placard mural toute hauteur à 4 portes bois jointives et 2 paires de longues poignées noires verticales.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      addWardrobeCarcassAndDoors(
        g,
        w,
        h,
        d,
        [
          { frac: 1, handleSide: 'right', handleMat: MAT.blackMetal },
          { frac: 1, handleSide: 'left', handleMat: MAT.blackMetal },
          { frac: 1, handleSide: 'right', handleMat: MAT.blackMetal },
          { frac: 1, handleSide: 'left', handleMat: MAT.blackMetal },
        ],
        primaryMat,
        MAT,
        {
          flushFullHeight: true,
          handleHeightFrac: 0.18,
          handleCenterFrac: 0.45,
          handleInsetFrac: 0.41,
        }
      );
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
    desc: 'Bassin rectangulaire à margelles pierre claire chanfreinées, liner bleu, eau turquoise et échelle inox.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const copingW = Math.min(0.28, w * 0.12, d * 0.16);
      const innerW = Math.max(0.2, w - copingW * 2);
      const innerD = Math.max(0.2, d - copingW * 2);
      const linerTop = h * 0.35;
      const waterY = Math.max(linerTop + 0.02, h - 0.06);

      // Chamfered coping slabs around perimeter
      const cNorth = createRoundedBox(w, h, copingW, 0.012, primaryMat, { bevel: 0.006, segments: 4 });
      cNorth.position.set(0, 0, -d / 2 + copingW / 2);
      g.add(cNorth);
      const cSouth = createRoundedBox(w, h, copingW, 0.012, primaryMat, { bevel: 0.006, segments: 4 });
      cSouth.position.set(0, 0, d / 2 - copingW / 2);
      g.add(cSouth);
      const cWest = createRoundedBox(copingW, h, innerD, 0.012, primaryMat, { bevel: 0.006, segments: 4 });
      cWest.position.set(-w / 2 + copingW / 2, 0, 0);
      g.add(cWest);
      const cEast = createRoundedBox(copingW, h, innerD, 0.012, primaryMat, { bevel: 0.006, segments: 4 });
      cEast.position.set(w / 2 - copingW / 2, 0, 0);
      g.add(cEast);

      // Inner liner
      g.add(box(-innerW / 2, innerW / 2, 0, 0.04, -innerD / 2, innerD / 2, MAT.poolLiner));
      const linerT = 0.03;
      g.add(box(-innerW / 2, innerW / 2, 0.04, h - 0.01, -innerD / 2, -innerD / 2 + linerT, MAT.poolLiner));
      g.add(box(-innerW / 2, innerW / 2, 0.04, h - 0.01, innerD / 2 - linerT, innerD / 2, MAT.poolLiner));
      g.add(box(-innerW / 2, -innerW / 2 + linerT, 0.04, h - 0.01, -innerD / 2 + linerT, innerD / 2 - linerT, MAT.poolLiner));
      g.add(box(innerW / 2 - linerT, innerW / 2, 0.04, h - 0.01, -innerD / 2 + linerT, innerD / 2 - linerT, MAT.poolLiner));

      // Semi-transparent turquoise water surface
      g.add(box(-innerW / 2 + linerT, innerW / 2 - linerT, waterY - 0.02, waterY, -innerD / 2 + linerT, innerD / 2 - linerT, MAT.poolWater));

      // Subtle chrome pool ladder rails on -Z edge
      if (w >= 2.0 && d >= 1.5) {
        [-0.22, 0.22].forEach((lx) => {
          g.add(cyl(0.016, 0.016, 0.22, 8, lx, h + 0.11, -d / 2 + copingW * 0.6, MAT.chrome));
          g.add(cyl(0.016, 0.016, 0.22, 8, lx, h + 0.11, -d / 2 + copingW + 0.08, MAT.chrome));
          const rail = cyl(0.016, 0.016, copingW * 0.4 + 0.08, 8, lx, h + 0.22, -d / 2 + copingW * 0.8 + 0.04, MAT.chrome);
          rail.rotation.x = Math.PI / 2;
          g.add(rail);
        });
      }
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
    desc: 'Meuble mural en bois chanfreiné avec double porte miroir décalée en façade et languettes chromées.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const frontRecess = Math.min(0.022, d * 0.30);
      const bodyD = Math.max(0.08, d - frontRecess);
      const bodyFrontZ = -d / 2 + bodyD;

      const carcass = createRoundedBox(w, h, bodyD, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
      carcass.position.set(0, 0, -d / 2 + bodyD / 2);
      g.add(carcass);

      // Twin mirror doors clearly offset forward from carcass (anti Z-fighting)
      const zGap = Math.min(0.005, frontRecess * 0.28);
      const doorBackZ = bodyFrontZ + zGap;
      const doorThick = Math.max(0.010, d - doorBackZ);
      const doorCZ = doorBackZ + doorThick / 2;
      const margin = Math.min(0.008, w * 0.05, h * 0.05);
      const gap = 0.006;
      const dw = Math.max(0.06, (w - margin * 2 - gap) / 2);
      const dh = Math.max(0.10, h - margin * 2);

      [-1, 1].forEach((side) => {
        const cx = side * (dw / 2 + gap / 2);
        const door = createFramePanel(dw, dh, doorThick, 0.008, MAT.charcoal, MAT.mirror, { recess: 0.003 });
        door.position.set(cx, h / 2, doorCZ);
        g.add(door);
        // Subtle bottom chrome pull tab
        g.add(box(cx - side * dw * 0.26 - 0.024, cx - side * dw * 0.26 + 0.024, 0.002, 0.014, doorBackZ, d / 2, MAT.chrome));
      });
      return g;
    }
  },

  douche_italienne_droite: {
    type: 'douche_italienne_droite',
    name: 'Douche italienne (paroi droite)',
    category: 'sdb',
    defaultDims: { w: 1.20, h: 2.00, d: 0.90 },
    defaultColor: 'ceramicWhite',
    desc: 'Receveur plat chanfreiné, caniveau chromé, colonne noire complète au fond et paroi vitrée fixe à droite.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const trayH = 0.06;
      const tray = createRoundedBox(w, trayH, d, 0.016, primaryMat, { bevel: 0.006, segments: 4 });
      g.add(tray);
      // Linear drain along rear wall (-Z)
      g.add(box(-w * 0.34, w * 0.34, trayH - 0.004, trayH + 0.006, -d / 2 + 0.07, -d / 2 + 0.14, MAT.chrome));

      // Fixed glass panel along RIGHT (+X) side across full depth (-d/2..+d/2)
      g.add(box(w / 2 - 0.018, w / 2 - 0.004, trayH, h - 0.022, -d / 2 + 0.022, d / 2 - 0.022, MAT.glass));
      // Slim black metal framing channels + top stabilizer bar
      g.add(box(w / 2 - 0.026, w / 2 + 0.004, h - 0.024, h, -d / 2, d / 2, MAT.blackMetal));
      g.add(box(w / 2 - 0.026, w / 2 + 0.004, trayH, h, -d / 2, -d / 2 + 0.026, MAT.blackMetal));
      g.add(box(w / 2 - 0.026, w / 2 + 0.004, trayH, h, d / 2 - 0.026, d / 2, MAT.blackMetal));
      g.add(box(-w / 2 + 0.004, w / 2 - 0.024, h - 0.024, h - 0.002, d / 2 - 0.026, d / 2 - 0.004, MAT.blackMetal));

      // Matte black complete shower column on rear wall (-Z) facing +Z
      addShowerColumn(g, 0, -d / 2 + 0.004, 0, 1, h, MAT.blackMetal, MAT);
      return g;
    }
  },

  armoire_3p_miroir_gauche: {
    type: 'armoire_3p_miroir_gauche',
    name: 'Armoire 3 portes (miroir gauche)',
    category: 'chambres',
    defaultDims: { w: 1.25, h: 2.10, d: 0.60 },
    defaultColor: 'lightOak',
    desc: 'Armoire 3 portes détachées asymétrique : miroir gauche (40 %), bois centre (40 %), bois droite (20 %).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      addWardrobeCarcassAndDoors(
        g,
        w,
        h,
        d,
        [
          { frac: 0.40, mirror: true, handleSide: 'right', handleMat: MAT.blackMetal },
          { frac: 0.40, handleSide: 'left', handleMat: MAT.blackMetal },
          { frac: 0.20, handleSide: 'left', handleMat: MAT.blackMetal },
        ],
        primaryMat,
        MAT
      );
      return g;
    }
  },

  lit_double_sans_tete: {
    type: 'lit_double_sans_tete',
    name: 'Lit double sans tête',
    category: 'chambres',
    defaultDims: { w: 1.60, h: 0.55, d: 2.00 },
    defaultColor: 'fabricBeige',
    desc: 'Lit double avec cadre bois chanfreiné, pieds fuselés, matelas bombé, couette souple et 2 oreillers galbés, sans tête de lit.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const legH = Math.min(0.10, h * 0.18);
      const frameTop = Math.min(0.30, h * 0.54);
      const frameH = Math.max(0.06, frameTop - legH);
      const mattressTop = Math.min(0.46, h * 0.84);
      const matH = Math.max(0.08, mattressTop - frameTop);

      // 4 tapered dark wood legs
      [
        [-w / 2 + 0.06, -d / 2 + 0.06],
        [w / 2 - 0.06, -d / 2 + 0.06],
        [-w / 2 + 0.06, d / 2 - 0.06],
        [w / 2 - 0.06, d / 2 - 0.06],
      ].forEach(([lx, lz]) => {
        const leg = createTaperedLeg(0.030, 0.020, legH, MAT.darkWood, { segments: 8 });
        leg.position.set(lx, 0, lz);
        g.add(leg);
      });

      // Chamfered wood frame
      const frame = createRoundedBox(w - 0.01, frameH, d - 0.01, 0.016, MAT.lightOak, { bevel: 0.005, segments: 5 });
      frame.position.set(0, legH, 0);
      g.add(frame);

      // Plump mattress (strictly no headboard)
      const mattress = createCushion(w - 0.05, matH, d - 0.05, MAT.ceramicWhite, { segsW: 10, segsH: 8 });
      mattress.position.set(0, frameTop, 0);
      g.add(mattress);

      // Draped duvet
      const duvetD = Math.max(0.30, d * 0.70);
      const duvetH = Math.max(0.08, Math.min(h, mattressTop + 0.055) - (frameTop + 0.01));
      const duvet = createCushion(w, duvetH, duvetD, primaryMat, { segsW: 10, segsH: 8 });
      duvet.position.set(0, frameTop + 0.01, d / 2 - duvetD / 2);
      g.add(duvet);

      // 2 plump pillows strictly bounded by h
      const pw = Math.min(0.60, w * 0.38);
      const pd = Math.min(0.34, d * 0.18);
      const pillowH = Math.max(0.04, h - mattressTop + 0.01);
      [-w * 0.23, w * 0.23].forEach((px, idx) => {
        const pillow = createPillowMesh(pw, pillowH, pd, MAT.ceramicWhite);
        pillow.position.set(px, h - pillowH, -d / 2 + 0.08 + pd * 0.5);
        pillow.rotation.set(0.08, idx === 0 ? 0.04 : -0.04, 0);
        g.add(pillow);
      });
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
    desc: 'Lit simple 1 place avec cadre bois chanfreiné, pieds fuselés, matelas bombé, couette souple et 1 oreiller galbé, strictement sans tête de lit.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const legH = Math.min(0.10, h * 0.20);
      const frameTop = Math.min(0.28, h * 0.56);
      const mattressTop = Math.min(0.43, h * 0.86);
      const legOffX = Math.min(0.06, w * 0.12);
      const legOffZ = Math.min(0.06, d * 0.08);
      const legR = Math.min(0.028, w * 0.055, d * 0.038);

      // 4 tapered dark wood legs (count: 4 MAT.darkWood)
      [
        [-w / 2 + legOffX, -d / 2 + legOffZ],
        [w / 2 - legOffX, -d / 2 + legOffZ],
        [-w / 2 + legOffX, d / 2 - legOffZ],
        [w / 2 - legOffX, d / 2 - legOffZ],
      ].forEach(([lx, lz]) => {
        const leg = createTaperedLeg(legR, legR * 0.72, legH, MAT.darkWood, { segments: 8 });
        leg.position.set(lx, 0, lz);
        g.add(leg);
      });

      // 1 chamfered lightOak frame (count: 1 MAT.lightOak) spanning exact [-d/2..+d/2]
      const frameInset = Math.min(0.01, w * 0.03, d * 0.02);
      const frame = createRoundedBox(
        w - frameInset * 2,
        Math.max(0.05, frameTop - legH),
        d,
        0.016,
        MAT.lightOak,
        { bevel: 0.005, segments: 5 }
      );
      frame.position.set(0, legH, 0);
      g.add(frame);

      // 1 plump mattress (MAT.ceramicWhite #1)
      const matInset = Math.min(0.03, w * 0.07, d * 0.05);
      const mattress = createCushion(
        w - matInset * 2,
        Math.max(0.06, mattressTop - frameTop - 0.002),
        d - matInset * 2,
        MAT.ceramicWhite,
        { segsW: 10, segsH: 8 }
      );
      mattress.position.set(0, frameTop + 0.002, 0);
      g.add(mattress);

      // 1 draped duvet (count: 1 primaryMat)
      const duvetTop = Math.min(h, mattressTop + 0.05);
      const duvetD = d * 0.70;
      const duvet = createCushion(w, Math.max(0.06, duvetTop - (frameTop + 0.02)), duvetD, primaryMat, {
        segsW: 10,
        segsH: 8,
      });
      duvet.position.set(0, frameTop + 0.02, d / 2 - duvetD / 2);
      g.add(duvet);

      // 1 plump pillow (MAT.ceramicWhite #2)
      const pw = Math.min(w * 0.72, 0.65);
      const pillowTop = Math.min(h, mattressTop + 0.085);
      const pZ1 = -d / 2 + Math.min(0.10, d * 0.08);
      const pZ2 = -d / 2 + Math.min(0.42, d * 0.26);
      const pd = Math.max(0.04, pZ2 - pZ1);
      const pillow = createPillowMesh(pw, Math.max(0.03, pillowTop - mattressTop - 0.003), pd, MAT.ceramicWhite);
      pillow.position.set(0, mattressTop + 0.003, pZ1 + pd / 2);
      g.add(pillow);

      return g;
    }
  },

  etagere_chevet_simple: {
    type: 'etagere_chevet_simple',
    name: 'Étagère chevet simple',
    category: 'chambres',
    defaultDims: { w: 0.35, h: 0.85, d: 0.30 },
    defaultColor: 'lightOak',
    desc: 'Petite étagère chevet ouverte en bois chanfreinée posée au sol avec 3 niches et livres.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const t = 0.022;
      const innerW = Math.max(0.08, w - t * 2);
      // Side panels & back
      g.add(box(-w / 2, -w / 2 + t, 0, h, -d / 2, d / 2, primaryMat));
      g.add(box(w / 2 - t, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      g.add(box(-innerW / 2, innerW / 2, 0, h, -d / 2, -d / 2 + 0.016, primaryMat));

      const shelves = 4;
      const stepH = (h - t) / (shelves - 1);
      for (let i = 0; i < shelves; i++) {
        const sy = i * stepH;
        const sh = createRoundedBox(innerW, t, d - 0.018, 0.005, primaryMat, { bevel: 0.002, segments: 4 });
        sh.position.set(0, sy, 0.008);
        g.add(sh);
      }
      // Small books in middle niche using BOOK_MATS
      const midY = stepH + t;
      for (let b = 0; b < 3; b++) {
        const bx = -innerW / 2 + 0.02 + b * 0.032;
        if (bx + 0.026 > innerW / 2 - 0.02) break;
        g.add(box(bx, bx + 0.024, midY, midY + Math.min(stepH - t - 0.03, 0.17 + b * 0.02), -d * 0.24, d * 0.30, BOOK_MATS[b % BOOK_MATS.length]));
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
    desc: 'Double porte de placard blanche chanfreinée avec rainure centrale et 2 poignées profilées.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const frameT = 0.028;
      g.add(box(-w / 2, -w / 2 + frameT, 0, h, -d / 2, d / 2, MAT.wallInt));
      g.add(box(w / 2 - frameT, w / 2, 0, h, -d / 2, d / 2, MAT.wallInt));
      g.add(box(-w / 2, w / 2, h - frameT, h, -d / 2, d / 2, MAT.wallInt));

      const leafW = Math.max(0.10, (w - frameT * 2 - 0.008) / 2);
      const leafH = Math.max(0.20, h - frameT - 0.006);
      const leafD = Math.min(0.028, d * 0.52);
      [-1, 1].forEach((side) => {
        const cx = side * (leafW / 2 + 0.004);
        const leaf = createRoundedBox(leafW, leafH, leafD, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        leaf.position.set(cx, 0.004, 0);
        g.add(leaf);
        const hnd = createHandle(0.014, Math.min(0.22, leafH * 0.14), Math.min(0.014, d / 2 - leafD / 2), MAT.silver, {
          style: 'bar',
          orientation: 'vertical',
        });
        hnd.position.set(side * 0.044, h * 0.50, leafD / 2);
        g.add(hnd);
      });
      // Shadow seam between leaves
      g.add(box(-0.004, 0.004, 0.004, h - frameT, -leafD * 0.42, leafD * 0.42, MAT.rearFurniture));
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
    desc: 'Porte de garage blanche à lames verticales chanfreinées, encadrement anthracite, joint bas et serrure noire.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const frameT = 0.06;
      g.add(box(-w / 2, -w / 2 + frameT, 0, h, -d / 2, d / 2, MAT.charcoal));
      g.add(box(w / 2 - frameT, w / 2, 0, h, -d / 2, d / 2, MAT.charcoal));
      g.add(box(-w / 2, w / 2, h - frameT, h, -d / 2, d / 2, MAT.charcoal));

      const innerW = Math.max(0.20, w - frameT * 2);
      const innerH = Math.max(0.20, h - frameT);
      const panelD = Math.min(0.046, d * 0.54);

      // Backing seam plane + bottom rubber weather seal
      g.add(box(-innerW / 2, innerW / 2, 0.024, innerH, -panelD * 0.40, panelD * 0.24, MAT.rearFurniture));
      g.add(box(-innerW / 2, innerW / 2, 0, 0.024, -panelD * 0.46, panelD * 0.46, MAT.blackMetal));

      // Chamfered vertical slats on exterior (+Z) face
      const slatCount = Math.max(6, Math.round(innerW / 0.16));
      const gap = 0.005;
      const slatW = (innerW - gap * (slatCount - 1)) / slatCount;
      for (let i = 0; i < slatCount; i++) {
        const cx = -innerW / 2 + slatW / 2 + i * (slatW + gap);
        const slat = createRoundedBox(slatW, innerH - 0.026, panelD * 0.72, 0.004, primaryMat, { bevel: 0.002, segments: 4 });
        slat.position.set(cx, 0.026, panelD * 0.12);
        g.add(slat);
      }

      // Centered black lock escutcheon + chrome cylinder (inside ±d/2)
      const lockZ = Math.min(d / 2 - 0.012, panelD * 0.48 + 0.012);
      const handle = cyl(0.028, 0.030, 0.020, 12, 0, innerH * 0.24, lockZ, MAT.blackMetal);
      handle.rotation.x = Math.PI / 2;
      g.add(handle);
      const key = cyl(0.009, 0.009, 0.006, 8, 0, innerH * 0.24, lockZ + 0.010, MAT.chrome);
      key.rotation.x = Math.PI / 2;
      g.add(key);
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
    desc: '4 marches terre cuite à nez chanfreiné avec muret latéral placé de l’autre côté (symétrie X).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      addTerracottaStaircase(g, w, h, d, -1, primaryMat, MAT);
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
    desc: 'Escalier extérieur de 3 marches en parpaing gris brut à nez chanfreiné.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      const steps = 3;
      const sd = d / steps;
      const treadH = Math.min(0.036, (h / steps) * 0.30);
      for (let i = 0; i < steps; i++) {
        const sh = ((steps - i) / steps) * h;
        const z1 = -d / 2 + i * sd;
        const riserH = Math.max(0.02, sh - treadH);
        g.add(box(-w / 2, w / 2, 0, riserH, z1, z1 + sd - 0.006, primaryMat));
        const tread = createRoundedBox(w, treadH, sd + 0.010, 0.006, primaryMat, { bevel: 0.004, segments: 4 });
        tread.position.set(0, riserH, z1 + sd / 2 + 0.003);
        g.add(tread);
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
    desc: 'Petit arbre à chat arrondi avec niche basse à coussin, poteau griffoir corde, plateforme bombée et pompon.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const nicheH = h * 0.42;
      const platT = Math.min(0.046, h * 0.08);
      const wallT = Math.min(0.030, w * 0.11, d * 0.11, nicheH * 0.14);

      // Base arrondie + plafond de la niche arrondi
      const basePad = createRoundedBox(w, wallT, d, 0.03, primaryMat, { bevel: 0.006, segments: 5 });
      g.add(basePad);
      const topPad = createRoundedBox(w, wallT, d, 0.03, primaryMat, { bevel: 0.006, segments: 5 });
      topPad.position.set(0, nicheH - wallT, 0);
      g.add(topPad);

      // Parois latérales et fond de la niche
      g.add(box(-w / 2, w / 2, wallT, nicheH - wallT, -d / 2, -d / 2 + wallT, primaryMat));
      g.add(box(-w / 2, -w / 2 + wallT, wallT, nicheH - wallT, -d / 2 + wallT, d / 2, primaryMat));
      g.add(box(w / 2 - wallT, w / 2, wallT, nicheH - wallT, -d / 2 + wallT, d / 2, primaryMat));
      // Montants frontaux encadrant l'ouverture
      const openingHalfW = w * 0.28;
      const openingTop = nicheH * 0.78;
      g.add(box(-w / 2 + wallT, -openingHalfW, wallT, nicheH - wallT, d / 2 - wallT, d / 2, primaryMat));
      g.add(box(openingHalfW, w / 2 - wallT, wallT, nicheH - wallT, d / 2 - wallT, d / 2, primaryMat));
      g.add(box(-openingHalfW, openingHalfW, openingTop, nicheH - wallT, d / 2 - wallT, d / 2, primaryMat));

      // Intérieur sombre + coussin beige moelleux
      g.add(box(-w / 2 + wallT + 0.004, w / 2 - wallT - 0.004, wallT + 0.002, nicheH - wallT - 0.002, -d / 2 + wallT + 0.004, d / 2 - wallT - 0.015, MAT.charcoal));
      const innerCush = createCushion(w - wallT * 2.6, 0.038, d - wallT * 2.6, MAT.fabricBeige, { segsW: 8, segsH: 6 });
      innerCush.position.set(0, wallT + 0.002, -0.006);
      g.add(innerCush);

      // Poteau griffoir sisal ceinturé de 5 anneaux corde
      const postH = Math.max(0.05, h - nicheH - platT);
      const postR = Math.min(0.044, w * 0.14, d * 0.14);
      g.add(cyl(postR, postR, postH, 10, 0, nicheH + postH / 2, 0, MAT.fabricBeige));
      for (let i = 0; i < 5; i++) {
        const ry = nicheH + 0.04 + (i / 4) * Math.max(0.04, postH - 0.08);
        const rope = new THREE.Mesh(new THREE.TorusGeometry(postR + 0.002, 0.006, 6, 10), MAT.wicker);
        rope.rotation.x = Math.PI / 2;
        rope.position.set(0, ry, 0);
        g.add(rope);
      }

      // Plateforme haute arrondie avec coussin rebord + petit pompon suspendu dessous
      const plat = createRoundedBox(w * 0.94, platT * 0.65, d * 0.94, 0.04, primaryMat, { bevel: 0.008, segments: 5 });
      plat.position.set(0, h - platT, 0);
      g.add(plat);
      const topCush = createCushion(w * 0.88, platT * 0.55, d * 0.88, primaryMat, { segsW: 10, segsH: 6 });
      topCush.position.set(0, h - platT * 0.55, 0);
      g.add(topCush);

      addStrut(g, new THREE.Vector3(w * 0.28, h - platT, d * 0.22), new THREE.Vector3(w * 0.28, h - platT - 0.11, d * 0.22), 0.003, MAT.fabricBeige, 6);
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), MAT.fabricBeige);
      pom.position.set(w * 0.28, h - platT - 0.12, d * 0.22);
      g.add(pom);

      return g;
    }
  },

  tabouret_rond: {
    type: 'tabouret_rond',
    name: 'Tabouret rond scandinave',
    category: 'salon',
    defaultDims: { w: 0.36, h: 0.45, d: 0.36 },
    defaultColor: 'teal',
    desc: 'Tabouret rond à assise bombée moelleuse, sous-assise bois clair et 4 pieds scandinaves fuselés inclinés.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const seatH = Math.min(0.11, h * 0.26);
      const r = Math.min(w, d) / 2;
      const underSeatY = h - seatH;

      // Sous-assise bois clair
      const baseDisc = cyl(r * 0.88, r * 0.84, 0.024, 12, 0, underSeatY + 0.012, 0, MAT.lightOak);
      if (r > 0) baseDisc.scale.set(w / (r * 2), 1, d / (r * 2));
      g.add(baseDisc);

      // Assise ronde bombée moelleuse (superellipsoïde lissé)
      const seatGeom = new THREE.SphereGeometry(0.5, 12, 8);
      const sPos = seatGeom.attributes.position;
      for (let i = 0; i < sPos.count; i++) {
        const vx = sPos.getX(i);
        const vy = sPos.getY(i);
        const vz = sPos.getZ(i);
        const rad = Math.hypot(vx, vz) * 2;
        const rScale = rad > 0.001 ? Math.pow(rad, 0.62) / rad : 1;
        const sy = Math.sign(vy) * Math.pow(Math.abs(vy * 2), 0.64);
        sPos.setXYZ(i, vx * rScale * w, (sy * 0.5 + 0.5) * (seatH - 0.014) + underSeatY + 0.014, vz * rScale * d);
      }
      sPos.needsUpdate = true;
      seatGeom.computeVertexNormals();
      const seat = new THREE.Mesh(seatGeom, primaryMat);
      seat.castShadow = true;
      seat.receiveShadow = true;
      g.add(seat);

      // 4 pieds scandinaves fuselés inclinés avec patins sombres
      const legTopY = underSeatY + 0.018;
      const up = new THREE.Vector3(0, 1, 0);
      const legRadTop = Math.max(0.016, Math.min(0.025, r * 0.13));
      const legRadBot = Math.max(0.011, legRadTop * 0.64);

      for (let i = 0; i < 4; i++) {
        const ang = Math.PI / 4 + (i * Math.PI) / 2;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const topPt = new THREE.Vector3(cosA * (w * 0.28), legTopY, sinA * (d * 0.28));
        const botPt = new THREE.Vector3(cosA * (w * 0.425), 0.008, sinA * (d * 0.425));
        const dir = new THREE.Vector3().subVectors(topPt, botPt);
        const len = dir.length();
        const mid = new THREE.Vector3().addVectors(topPt, botPt).multiplyScalar(0.5);
        const leg = createTaperedLeg(legRadTop, legRadBot, len, MAT.lightOak, { segments: 8, centeredY: true });
        leg.position.copy(mid);
        leg.quaternion.setFromUnitVectors(up, dir.normalize());
        g.add(leg);

        g.add(cyl(legRadBot * 1.02, legRadBot * 1.06, 0.012, 8, botPt.x, 0.006, botPt.z, MAT.charcoal));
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
      const rim = createRoundedBox(w * 0.96, rimH, d * 0.91, 0.022, MAT.charcoal, { bevel: 0.006, segments: 4 });
      rim.position.set(0, bodyTop - rimH, 0.01);
      g.add(rim);
      const bar = cyl(0.013, 0.013, w * 0.78, 8, 0, bodyTop - rimH * 0.6, -d * 0.46, MAT.blackMetal);
      bar.rotation.z = Math.PI / 2;
      g.add(bar);

      // Couvercle teinté chanfreiné via primaryMat (avec jeu vertical anti Z-fighting)
      const lidGap = 0.004;
      const lidBaseY = bodyTop + lidGap;
      const lidBot = createRoundedBox(w * 0.98, lidH * 0.56, d * 0.92, 0.028, primaryMat, { bevel: 0.008, segments: 5 });
      lidBot.position.set(0, lidBaseY, 0.01);
      g.add(lidBot);
      const lidTop = createRoundedBox(w * 0.84, Math.max(0.014, lidH * 0.44 - lidGap), d * 0.72, 0.032, primaryMat, { bevel: 0.008, segments: 5 });
      lidTop.position.set(0, lidBaseY + lidH * 0.56, 0);
      g.add(lidTop);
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
        const cz = -d / 2 + slatD / 2 + i * (slatD + gap);
        const slat = createRoundedBox(w, Math.max(0.008, h - battenH), slatD, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        slat.position.set(0, battenH, cz);
        g.add(slat);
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
        const slat = createRoundedBox(slatT, innerH, slatD, 0.003, primaryMat, { bevel: 0.002, segments: 4 });
        slat.position.set(vx, frameW, -slatD / 2);
        g.add(slat);
      }
      for (let j = 1; j < hCount; j++) {
        const hy = frameW + (j / hCount) * innerH;
        const slat = createRoundedBox(innerW, slatT, slatD, 0.003, primaryMat, { bevel: 0.002, segments: 4 });
        slat.position.set(0, hy - slatT / 2, slatD / 2 + 0.001);
        g.add(slat);
      }
      return g;
    }
  },

  portail_fer_noir: {
    type: 'portail_fer_noir',
    name: 'Portail fer forgé noir (3 parties)',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 5.40, h: 1.75, d: 0.10 },
    defaultColor: 'blackMetal',
    desc: 'Ensemble complet du portail extérieur en 3 parties : vantail parking montant à gauche, portail double battant concave au centre, grille fixe cintrée ajourée à droite (volutes, fers de lance et serrures).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const s1End = -w / 2 + w * 0.36;
      const s2End = s1End + w * 0.45;
      addPortalParkingContent(g, -w / 2, s1End, h, d, primaryMat, MAT.silver, false);
      addPortalDoubleContent(g, s1End, s2End, h, d, primaryMat, MAT.silver, true, true);
      addPortalFixedGrilleContent(g, s2End, w / 2, h, d, primaryMat, false);
      return g;
    }
  },

  portail_vantail_parking: {
    type: 'portail_vantail_parking',
    name: 'Vantail portail parking (fer noir)',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 1.95, h: 1.75, d: 0.10 },
    defaultColor: 'blackMetal',
    desc: 'Section gauche du portail : vantail battant montant vers la droite avec soubassement tôle nervuré, frise à volutes, barreaux à pointes fleur de lys et serrure.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      addPortalParkingContent(g, -w / 2, w / 2, h, d, primaryMat, MAT.silver, false);
      return g;
    }
  },

  portail_double_fer_noir: {
    type: 'portail_double_fer_noir',
    name: 'Portail double battant (fer noir)',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 2.40, h: 1.75, d: 0.10 },
    defaultColor: 'blackMetal',
    desc: 'Section centrale du portail : double battant à courbe concave, 2 poteaux carrés, soubassements nervurés, frise à volutes, pointes fleur de lys et boîtiers de serrure.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      addPortalDoubleContent(g, -w / 2, w / 2, h, d, primaryMat, MAT.silver, true, true);
      return g;
    }
  },

  portail_grille_fixe: {
    type: 'portail_grille_fixe',
    name: 'Grille fixe cintrée portail (fer noir)',
    category: 'exterieur',
    layer: 'furniture',
    defaultDims: { w: 1.00, h: 1.55, d: 0.10 },
    defaultColor: 'blackMetal',
    desc: 'Section droite fixe du portail : grille cintrée convexe ajourée (sans soubassement plein), frise à volutes, barreaux et pointes fleur de lys.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      addPortalFixedGrilleContent(g, -w / 2, w / 2, h, d, primaryMat, true);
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

  miroir_couloir: {
    type: 'miroir_couloir',
    name: 'Miroir de couloir',
    category: 'salon',
    layer: 'furniture',
    defaultY: 0.10,
    defaultDims: { w: 0.70, h: 1.15, d: 0.06 },
    defaultColor: 'blackMetal',
    desc: 'Miroir mural rectangulaire à cadre noir mat, fond sombre et glace réfléchissante sans Z-fighting.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const border = Math.max(0.015, Math.min(0.05, w * 0.072, h * 0.072));

      // 4 barres de cadre non chevauchantes pilotées par primaryMat
      g.add(box(-w / 2, -w / 2 + border, 0, h, -d / 2, d / 2, primaryMat));
      g.add(box(w / 2 - border, w / 2, 0, h, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + border, w / 2 - border, h - border, h, -d / 2, d / 2, primaryMat));
      g.add(box(-w / 2 + border, w / 2 - border, 0, border, -d / 2, d / 2, primaryMat));

      const innerX1 = -w / 2 + border;
      const innerX2 = w / 2 - border;
      const innerY1 = border;
      const innerY2 = h - border;

      if (innerX2 > innerX1 + 0.005 && innerY2 > innerY1 + 0.005) {
        const backT = Math.max(0.004, Math.min(0.012, d * 0.22));
        const backZ1 = -d / 2;
        const backZ2 = -d / 2 + backT;
        g.add(box(innerX1, innerX2, innerY1, innerY2, backZ1, backZ2, MAT.charcoal));

        const mirT = Math.max(0.004, Math.min(0.010, d * 0.16));
        let mirZ2 = d / 2 - Math.max(0.002, Math.min(0.005, d * 0.08));
        const mirZ1 = Math.max(backZ2 + 0.004, mirZ2 - mirT);
        if (mirZ1 >= mirZ2 - 0.002) {
          mirZ2 = Math.min(d / 2, mirZ1 + 0.004);
        }
        g.add(box(innerX1, innerX2, innerY1, innerY2, mirZ1, mirZ2, MAT.mirror));
      }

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

  // =======================================================================
  // NOUVEAUX ASSETS — LUMINAIRES, NARGUILÉ, GARAGE, ÉQUIPEMENTS & TOITURE
  // (100 % paramétriques, zéro lumière dynamique, zéro Z-fighting)
  // =======================================================================

  // --- A. LUMINAIRES (10 modèles distincts) ---
  luminaire_suspension_disque_noir: {
    type: 'luminaire_suspension_disque_noir',
    name: 'Suspension disque noir',
    category: 'salon',
    layer: 'furniture',
    defaultY: 2.08,
    defaultDims: { w: 0.38, h: 0.42, d: 0.38 },
    defaultColor: 'blackMetal',
    desc: 'Suspension minimaliste à large disque plat noir mat, douille laiton et ampoule Edison chaude.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const r = Math.max(0.08, Math.min(w, d) * 0.5);
      const canopyH = Math.min(0.036, h * 0.14);
      const canopyR = Math.min(0.05, r * 0.30);
      const discY = Math.max(h * 0.24, 0.08);
      const socketH = Math.min(0.048, h * 0.15);

      // Rosace plafond
      g.add(cyl(canopyR, canopyR * 0.96, canopyH, 14, 0, h - canopyH / 2, 0, MAT.blackMetal));
      // Fil de suspension vertical
      const cordTop = h - canopyH;
      const cordBot = discY + socketH * 0.4;
      if (cordTop > cordBot + 0.01) {
        g.add(cyl(0.004, 0.004, cordTop - cordBot, 10, 0, (cordTop + cordBot) / 2, 0, MAT.blackMetal));
      }
      // Disque abat-jour profilé (LatheGeometry 16 segs)
      const lathePts = [
        new THREE.Vector2(0.018, 0.018),
        new THREE.Vector2(r * 0.42, 0.012),
        new THREE.Vector2(r * 0.85, 0.003),
        new THREE.Vector2(r, 0),
        new THREE.Vector2(r, 0.008),
        new THREE.Vector2(r * 0.85, 0.011),
        new THREE.Vector2(r * 0.42, 0.020),
        new THREE.Vector2(0.018, 0.026),
      ];
      const discGeom = new THREE.LatheGeometry(lathePts, 16);
      if (w !== d) discGeom.scale(w / (r * 2), 1, d / (r * 2));
      const disc = new THREE.Mesh(discGeom, primaryMat);
      disc.position.y = discY;
      disc.castShadow = true;
      disc.receiveShadow = true;
      g.add(disc);

      // Douille laiton sous la jonction
      g.add(cyl(0.018, 0.021, socketH, 12, 0, discY - socketH * 0.25, 0, MAT.brass));

      // Ampoule Edison allongée émissive + enveloppe verre
      const bulbR = Math.min(0.028, r * 0.16, h * 0.09);
      const bulbY = Math.max(bulbR + 0.004, discY - socketH * 0.72 - bulbR * 1.15);
      const bulbCore = new THREE.Mesh(new THREE.SphereGeometry(bulbR * 0.72, 12, 10), MAT.warmBulb);
      bulbCore.scale.set(0.85, 1.35, 0.85);
      bulbCore.position.y = bulbY;
      g.add(bulbCore);
      const bulbGlass = new THREE.Mesh(new THREE.SphereGeometry(bulbR, 12, 10), MAT.glass);
      bulbGlass.scale.set(0.92, 1.45, 0.92);
      bulbGlass.position.y = bulbY;
      g.add(bulbGlass);

      return g;
    }
  },

  luminaire_suspension_cage_bambou: {
    type: 'luminaire_suspension_cage_bambou',
    name: 'Suspension cage bambou',
    category: 'salon',
    layer: 'furniture',
    defaultY: 2.06,
    defaultDims: { w: 0.34, h: 0.44, d: 0.34 },
    defaultColor: 'wicker',
    desc: 'Suspension dôme ajourée associant anneaux filaires noirs et croisillons bambou naturels.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const rx = w * 0.48;
      const rz = d * 0.48;
      const baseR = Math.max(0.07, Math.min(rx, rz));
      const domeH = Math.max(0.10, h * 0.56);
      const canopyH = Math.min(0.048, h * 0.14);
      const canopyR = Math.min(0.042, baseR * 0.28);

      // Rosace plafond noire arrondie
      g.add(cyl(canopyR * 0.82, canopyR, canopyH, 12, 0, h - canopyH / 2, 0, MAT.blackMetal));
      // Fil de suspension
      const cordTop = h - canopyH;
      const cordBot = domeH;
      if (cordTop > cordBot + 0.01) {
        g.add(cyl(0.004, 0.004, cordTop - cordBot, 10, 0, (cordTop + cordBot) / 2, 0, MAT.blackMetal));
      }

      // 3 anneaux filaires noirs horizontaux
      const ringSpecs = [
        { y: 0.006, s: 1.0 },
        { y: domeH * 0.40, s: 0.90 },
        { y: domeH * 0.78, s: 0.62 },
        { y: domeH * 0.98, s: 0.24 },
      ];
      for (const spec of ringSpecs) {
        const ringGeom = new THREE.TorusGeometry(baseR * spec.s, 0.0038, 6, 14);
        ringGeom.rotateX(Math.PI / 2);
        if (Math.abs(w - d) > 0.005) ringGeom.scale(w / (baseR * 2), 1, d / (baseR * 2));
        const ring = new THREE.Mesh(ringGeom, MAT.blackMetal);
        ring.position.y = spec.y;
        ring.castShadow = true;
        g.add(ring);
      }

      // 8 brins croisés en bambou / rotin (primaryMat) formant le dôme ajouré
      const strands = 8;
      const scaleX = rx / baseR;
      const scaleZ = rz / baseR;
      for (let i = 0; i < strands; i++) {
        const a0 = (i / strands) * Math.PI * 2;
        const a1 = a0 + 0.72;
        const a2 = a0 - 0.72;
        for (const targetA of [a1, a2]) {
          const pBot = new THREE.Vector3(Math.cos(a0) * baseR * scaleX, 0.008, Math.sin(a0) * baseR * scaleZ);
          const pMid = new THREE.Vector3(
            Math.cos((a0 + targetA) * 0.5) * baseR * 0.90 * scaleX,
            domeH * 0.44,
            Math.sin((a0 + targetA) * 0.5) * baseR * 0.90 * scaleZ
          );
          const pTop = new THREE.Vector3(Math.cos(targetA) * baseR * 0.25 * scaleX, domeH * 0.97, Math.sin(targetA) * baseR * 0.25 * scaleZ);
          addStrut(g, pBot, pMid, 0.0035, primaryMat, 6);
          addStrut(g, pMid, pTop, 0.0035, primaryMat, 6);
        }
      }

      // Douille noire + ampoule opaline chaude
      g.add(cyl(0.022, 0.022, Math.min(0.055, domeH * 0.28), 12, 0, domeH * 0.84, 0, MAT.blackMetal));
      const bulbR = Math.min(0.036, baseR * 0.24, domeH * 0.22);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(bulbR, 12, 10), MAT.warmBulb);
      bulb.position.y = domeH * 0.52;
      g.add(bulb);

      return g;
    }
  },

  luminaire_suspension_filaire_bois: {
    type: 'luminaire_suspension_filaire_bois',
    name: 'Suspension filaire bois & noir',
    category: 'salon',
    layer: 'furniture',
    defaultY: 2.05,
    defaultDims: { w: 0.42, h: 0.45, d: 0.42 },
    defaultColor: 'blackMetal',
    desc: 'Suspension cage conique en fil métallique noir avec chapeau cylindrique en bois clair.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const baseR = Math.max(0.08, Math.min(w, d) * 0.49);
      const sx = (w * 0.49) / baseR;
      const sz = (d * 0.49) / baseR;
      const cageH = Math.max(0.10, h * 0.46);
      const woodH = Math.min(0.058, h * 0.16);
      const woodR = Math.max(0.038, baseR * 0.34);
      const canopyH = Math.min(0.038, h * 0.12);

      // Rosace noire
      g.add(cyl(0.044, 0.044, canopyH, 12, 0, h - canopyH / 2, 0, MAT.blackMetal));
      // Fil vertical
      const cordTop = h - canopyH;
      const cordBot = cageH + woodH;
      if (cordTop > cordBot + 0.01) {
        g.add(cyl(0.004, 0.004, cordTop - cordBot, 10, 0, (cordTop + cordBot) / 2, 0, MAT.blackMetal));
      }
      // Chapeau cylindrique en bois clair
      const cap = cyl(woodR, woodR, woodH, 16, 0, cageH + woodH / 2, 0, MAT.lightOak);
      if (Math.abs(sx - sz) > 0.01) cap.scale.set(sx, 1, sz);
      g.add(cap);
      // Platine noire sous le bois
      const plate = cyl(woodR * 0.92, woodR * 0.92, 0.008, 14, 0, cageH - 0.004, 0, primaryMat);
      if (Math.abs(sx - sz) > 0.01) plate.scale.set(sx, 1, sz);
      g.add(plate);

      // Anneaux horizontaux de la cage conique évasée
      const rings = [
        { y: 0.006, r: baseR * 0.96 },
        { y: cageH * 0.45, r: baseR * 0.80 },
        { y: cageH * 0.92, r: woodR * 0.95 },
      ];
      for (const ringDef of rings) {
        const tg = new THREE.TorusGeometry(ringDef.r, 0.0036, 6, 14);
        tg.rotateX(Math.PI / 2);
        if (Math.abs(sx - sz) > 0.01) tg.scale(sx, 1, sz);
        const rm = new THREE.Mesh(tg, primaryMat);
        rm.position.y = ringDef.y;
        rm.castShadow = true;
        g.add(rm);
      }

      // 12 tiges radiales inclinées
      const spokes = 12;
      for (let i = 0; i < spokes; i++) {
        const ang = (i / spokes) * Math.PI * 2;
        const p1 = new THREE.Vector3(Math.cos(ang) * baseR * 0.96 * sx, 0.006, Math.sin(ang) * baseR * 0.96 * sz);
        const p2 = new THREE.Vector3(Math.cos(ang) * baseR * 0.80 * sx, cageH * 0.45, Math.sin(ang) * baseR * 0.80 * sz);
        const p3 = new THREE.Vector3(Math.cos(ang) * woodR * 0.95 * sx, cageH * 0.92, Math.sin(ang) * woodR * 0.95 * sz);
        addStrut(g, p1, p2, 0.003, primaryMat, 6);
        addStrut(g, p2, p3, 0.003, primaryMat, 6);
      }

      // Ampoule chaude
      const bulbR = Math.min(0.032, baseR * 0.18, cageH * 0.22);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(bulbR, 12, 10), MAT.warmBulb);
      bulb.scale.set(0.9, 1.25, 0.9);
      bulb.position.y = cageH * 0.52;
      g.add(bulb);

      return g;
    }
  },

  luminaire_lampadaire_arc_5: {
    type: 'luminaire_lampadaire_arc_5',
    name: 'Lampadaire 5 branches arc',
    category: 'salon',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 0.95, h: 2.05, d: 0.75 },
    defaultColor: 'chrome',
    desc: 'Lampadaire arqué chromé à 5 branches flexibles en éventail et réflecteurs demi-sphériques.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const baseR = Math.max(0.11, Math.min(w, d) * 0.22);
      const baseH = Math.min(0.045, h * 0.04);
      const baseX = -w * 0.22;
      const baseZ = -d * 0.18;

      // Socle rond lourd chanfreiné
      g.add(cyl(baseR * 0.92, baseR, baseH, 16, baseX, baseH / 2, baseZ, primaryMat));
      // Fût inférieur gainé noir
      const stemTopY = h * 0.42;
      g.add(cyl(0.018, 0.022, stemTopY - baseH, 12, baseX, (baseH + stemTopY) / 2, baseZ, MAT.blackMetal));
      // Collier chromé de répartition
      g.add(cyl(0.024, 0.024, 0.032, 12, baseX, stemTopY, baseZ, primaryMat));

      // 5 branches arquées en éventail vers +X / +Z
      const domeR = Math.max(0.042, Math.min(w, d) * 0.075);
      const branchConfigs = [
        { tx: w * 0.42, ty: h - domeR * 0.9, tz: -d * 0.10 },
        { tx: w * 0.34, ty: h * 0.91, tz: d * 0.16 },
        { tx: w * 0.20, ty: h * 0.84, tz: d * 0.36 },
        { tx: w * 0.14, ty: h * 0.78, tz: -d * 0.24 },
        { tx: w * 0.06, ty: h * 0.73, tz: d * 0.08 },
      ];
      for (const bc of branchConfigs) {
        const start = new THREE.Vector3(baseX, stemTopY, baseZ);
        const ctrl = new THREE.Vector3((baseX + bc.tx) * 0.35, bc.ty + h * 0.02, (baseZ + bc.tz) * 0.45);
        const end = new THREE.Vector3(bc.tx, bc.ty, bc.tz);
        const curve = new THREE.QuadraticBezierCurve3(start, ctrl, end);
        const tubeGeom = new THREE.TubeGeometry(curve, 12, 0.006, 6, false);
        const tube = new THREE.Mesh(tubeGeom, primaryMat);
        tube.castShadow = true;
        g.add(tube);

        // Réflecteur demi-sphérique chromé
        const shadeGeom = new THREE.SphereGeometry(domeR, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6);
        const shade = new THREE.Mesh(shadeGeom, primaryMat);
        shade.position.copy(end);
        shade.rotation.z = -0.35;
        shade.castShadow = true;
        g.add(shade);

        // Ampoule chaude logée dans la cloche
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(domeR * 0.48, 10, 8), MAT.warmBulb);
        bulb.position.set(end.x, end.y - domeR * 0.18, end.z);
        g.add(bulb);
      }

      return g;
    }
  },

  luminaire_plafonnier_3_spots_bois: {
    type: 'luminaire_plafonnier_3_spots_bois',
    name: 'Plafonnier 3 spots bois & noir',
    category: 'cuisine',
    layer: 'furniture',
    defaultY: 2.30,
    defaultDims: { w: 0.54, h: 0.20, d: 0.16 },
    defaultColor: 'charcoal',
    desc: 'Rampe plafond en bois clair équipée de 3 spots orientables noirs en cloche.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const barH = Math.min(0.032, h * 0.22);
      const barD = Math.min(0.085, d * 0.65);

      // Barre plafond en bois clair
      g.add(box(-w / 2, w / 2, h - barH, h, -barD / 2, barD / 2, MAT.lightOak));

      // 3 spots orientables
      const spotR = Math.max(0.036, Math.min(w * 0.11, d * 0.36));
      const spotH = Math.max(0.055, h - barH - 0.03);
      const tiltAngles = [-0.28, 0.0, 0.28];
      const offsetsX = [-w * 0.32, 0, w * 0.32];

      for (let i = 0; i < 3; i++) {
        const sx = offsetsX[i];
        // Platine & tige d'articulation noire
        g.add(cyl(0.012, 0.012, 0.032, 10, sx, h - barH - 0.016, 0, MAT.blackMetal));
        const headGroup = new THREE.Group();
        headGroup.position.set(sx, h - barH - 0.038, 0);
        headGroup.rotation.z = tiltAngles[i];
        headGroup.rotation.x = i === 1 ? 0.30 : 0.18;

        // Douille bois
        headGroup.add(cyl(spotR * 0.42, spotR * 0.42, spotH * 0.30, 10, 0, -spotH * 0.12, 0, MAT.lightOak));
        // Cloche spot (primaryMat)
        headGroup.add(cyl(spotR * 0.48, spotR, spotH * 0.72, 14, 0, -spotH * 0.56, 0, primaryMat));
        // Disque lumineux intérieur (légèrement en retrait pour éviter Z-fighting)
        const lens = cyl(spotR * 0.78, spotR * 0.78, 0.008, 12, 0, -spotH * 0.89, 0, MAT.warmBulb);
        headGroup.add(lens);

        g.add(headGroup);
      }

      return g;
    }
  },

  luminaire_suspension_4_cages: {
    type: 'luminaire_suspension_4_cages',
    name: 'Suspension 4 cages bois & noir',
    category: 'cuisine',
    layer: 'furniture',
    defaultY: 2.00,
    defaultDims: { w: 0.98, h: 0.50, d: 0.20 },
    defaultColor: 'blackMetal',
    desc: 'Suspension linéaire industrielle à barre noire, 4 douilles bois et cages filaires diamant.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const plateW = Math.max(0.22, w * 0.38);
      const plateD = Math.min(0.11, d * 0.60);
      const plateH = Math.min(0.024, h * 0.08);
      const barY = h * 0.48;
      const barHalfW = Math.max(0.18, w * 0.43);

      // Platine plafond oblongue (rounded rect)
      const plateShape = createRoundedRectShape(plateW, plateD, plateD * 0.48);
      const plateGeom = new THREE.ExtrudeGeometry(plateShape, {
        depth: plateH,
        bevelEnabled: false,
        curveSegments: 10,
      });
      plateGeom.rotateX(-Math.PI / 2);
      plateGeom.translate(0, h - plateH, 0);
      const plateMesh = new THREE.Mesh(plateGeom, primaryMat);
      plateMesh.castShadow = true;
      g.add(plateMesh);

      // 2 tiges verticales
      const rodTop = h - plateH;
      const rodHalf = Math.max(0.06, plateW * 0.32);
      [-rodHalf, rodHalf].forEach((rx) => {
        g.add(cyl(0.006, 0.006, Math.max(0.04, rodTop - barY), 10, rx, (rodTop + barY) / 2, 0, primaryMat));
      });

      // Barre horizontale principale
      const hBar = cyl(0.008, 0.008, barHalfW * 2, 10, 0, barY, 0, primaryMat);
      hBar.rotation.z = Math.PI / 2;
      g.add(hBar);

      // 4 cages diamant suspendues
      const cageR = Math.max(0.045, Math.min(d * 0.46, w * 0.095));
      const cageH = Math.max(0.08, h * 0.28);
      const socketH = Math.min(0.056, h * 0.14);
      const socketR = cageR * 0.44;
      const xs = [-barHalfW, -barHalfW * 0.33, barHalfW * 0.33, barHalfW];

      for (const cx of xs) {
        // Coude / descente depuis la barre
        const dropTop = barY;
        const dropBot = cageH + socketH;
        if (dropTop > dropBot) {
          g.add(cyl(0.007, 0.007, dropTop - dropBot, 10, cx, (dropTop + dropBot) / 2, 0, primaryMat));
        }
        // Douille cylindrique bois clair
        g.add(cyl(socketR, socketR, socketH, 12, cx, cageH + socketH / 2, 0, MAT.lightOak));

        // 2 anneaux filaires + 6 arêtes cage diamant
        const topRingY = cageH * 0.94;
        const midRingY = cageH * 0.46;
        const botRingY = 0.006;
        [
          { y: topRingY, r: socketR * 1.05 },
          { y: midRingY, r: cageR },
          { y: botRingY, r: cageR * 0.88 },
        ].forEach((rd) => {
          const tg = new THREE.TorusGeometry(rd.r, 0.003, 6, 12);
          tg.rotateX(Math.PI / 2);
          const rm = new THREE.Mesh(tg, primaryMat);
          rm.position.set(cx, rd.y, 0);
          g.add(rm);
        });
        const ribs = 6;
        for (let k = 0; k < ribs; k++) {
          const a = (k / ribs) * Math.PI * 2;
          const pTop = new THREE.Vector3(cx + Math.cos(a) * socketR * 1.05, topRingY, Math.sin(a) * socketR * 1.05);
          const pMid = new THREE.Vector3(cx + Math.cos(a) * cageR, midRingY, Math.sin(a) * cageR);
          const pBot = new THREE.Vector3(cx + Math.cos(a) * cageR * 0.88, botRingY, Math.sin(a) * cageR * 0.88);
          addStrut(g, pTop, pMid, 0.0028, primaryMat, 6);
          addStrut(g, pMid, pBot, 0.0028, primaryMat, 6);
        }

        // Ampoule Edison chaude
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(cageR * 0.30, 10, 8), MAT.warmBulb);
        bulb.scale.set(0.85, 1.35, 0.85);
        bulb.position.set(cx, cageH * 0.50, 0);
        g.add(bulb);
      }

      return g;
    }
  },

  luminaire_suspension_rubans_bleu: {
    type: 'luminaire_suspension_rubans_bleu',
    name: 'Suspension rubans bleu canard',
    category: 'chambres',
    layer: 'furniture',
    defaultY: 2.05,
    defaultDims: { w: 0.36, h: 0.45, d: 0.36 },
    defaultColor: 'teal',
    desc: 'Suspension sculpturale à rubans entrelacés bleu canard et noyau diffuseur lumineux.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const baseR = Math.max(0.08, Math.min(w, d) * 0.48);
      const sx = (w * 0.48) / baseR;
      const sz = (d * 0.48) / baseR;
      const shadeH = Math.max(0.11, h * 0.42);
      const bandH = Math.max(0.04, shadeH * 0.36);
      const centerY = shadeH * 0.52;
      const canopyH = Math.min(0.052, h * 0.14);

      // Rosace conique anthracite
      g.add(cyl(0.018, 0.044, canopyH, 12, 0, h - canopyH / 2, 0, MAT.charcoal));
      // Fil fin
      const cordTop = h - canopyH;
      const cordBot = shadeH * 0.72;
      if (cordTop > cordBot + 0.01) {
        g.add(cyl(0.004, 0.004, cordTop - cordBot, 10, 0, (cordTop + cordBot) / 2, 0, MAT.charcoal));
      }

      // 4 rubans courbes entrelacés (cylindres ouverts inclinés autour de Y)
      const tilts: Array<[number, number, number]> = [
        [0.36, 0.0, 0.08],
        [-0.36, Math.PI * 0.5, 0.08],
        [0.24, Math.PI * 0.25, -0.32],
        [-0.24, Math.PI * 0.75, 0.32],
      ];
      for (const [rx, ry, rz] of tilts) {
        const bg = new THREE.CylinderGeometry(baseR, baseR, bandH, 16, 1, true);
        if (Math.abs(sx - sz) > 0.01) bg.scale(sx, 1, sz);
        const bm = new THREE.Mesh(bg, primaryMat);
        bm.position.y = centerY;
        bm.rotation.set(rx, ry, rz);
        bm.castShadow = true;
        g.add(bm);
      }

      // Noyau diffuseur lumineux interne + ampoule chaude
      const diff = cyl(baseR * 0.42, baseR * 0.42, shadeH * 0.38, 12, 0, centerY, 0, MAT.ledDiffuser);
      g.add(diff);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(Math.min(0.032, baseR * 0.22), 10, 8), MAT.warmBulb);
      bulb.position.y = centerY;
      g.add(bulb);

      return g;
    }
  },

  luminaire_plafonnier_rond_bois: {
    type: 'luminaire_plafonnier_rond_bois',
    name: 'Plafonnier LED rond bois',
    category: 'sdb',
    layer: 'furniture',
    defaultY: 2.42,
    defaultDims: { w: 0.36, h: 0.08, d: 0.36 },
    defaultColor: 'lightOak',
    desc: 'Plafonnier LED rond extra-plat avec cerclage bois clair, liseré noir et diffuseur opalin.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const r = Math.max(0.08, Math.min(w, d) * 0.5);
      const sx = (w * 0.5) / r;
      const sz = (d * 0.5) / r;
      const bodyH = Math.max(0.03, h * 0.88);

      // Boîtier rond bois clair (primaryMat)
      const body = cyl(r, r * 0.99, bodyH, 16, 0, h - bodyH / 2, 0, primaryMat);
      if (Math.abs(sx - sz) > 0.01) body.scale.set(sx, 1, sz);
      g.add(body);

      // Liseré noir en retrait sous le bord (décalé verticalement, anti Z-fighting)
      const bezelY = h - bodyH - 0.004;
      const bezel = cyl(r * 0.94, r * 0.94, 0.008, 16, 0, Math.max(0.004, bezelY), 0, MAT.blackMetal);
      if (Math.abs(sx - sz) > 0.01) bezel.scale.set(sx, 1, sz);
      g.add(bezel);

      // Diffuseur LED dépoli (décalé de 0.004 m sous le liseré)
      const diff = cyl(r * 0.89, r * 0.89, 0.006, 16, 0, Math.max(0.003, bezelY - 0.004), 0, MAT.ledDiffuser);
      if (Math.abs(sx - sz) > 0.01) diff.scale.set(sx, 1, sz);
      g.add(diff);

      return g;
    }
  },

  luminaire_suspension_tambour_blanc: {
    type: 'luminaire_suspension_tambour_blanc',
    name: 'Suspension tambour blanc',
    category: 'chambres',
    layer: 'furniture',
    defaultY: 2.05,
    defaultDims: { w: 0.38, h: 0.45, d: 0.38 },
    defaultColor: 'wallInt',
    desc: 'Suspension cylindrique tambour textile écru/blanc avec diffuseur lumineux interne.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const r = Math.max(0.08, Math.min(w, d) * 0.5);
      const sx = (w * 0.5) / r;
      const sz = (d * 0.5) / r;
      const shadeH = Math.max(0.10, h * 0.42);
      const canopyH = Math.min(0.045, h * 0.14);

      // Rosace blanche arrondie
      g.add(cyl(0.036, 0.042, canopyH, 12, 0, h - canopyH / 2, 0, MAT.ceramicWhite));
      // Fil blanc
      const cordTop = h - canopyH;
      const cordBot = shadeH * 0.88;
      if (cordTop > cordBot + 0.01) {
        g.add(cyl(0.004, 0.004, cordTop - cordBot, 10, 0, (cordTop + cordBot) / 2, 0, MAT.whiteFrame));
      }

      // Tambour textile (primaryMat)
      const drumGeom = new THREE.CylinderGeometry(r, r, shadeH, 16, 1, false);
      if (Math.abs(sx - sz) > 0.01) drumGeom.scale(sx, 1, sz);
      const drum = new THREE.Mesh(drumGeom, primaryMat);
      drum.position.y = shadeH / 2 + 0.004;
      drum.castShadow = true;
      drum.receiveShadow = true;
      g.add(drum);

      // Disque diffuseur inférieur lumineux (décalé sous le tambour)
      const diff = cyl(r * 0.94, r * 0.94, 0.006, 16, 0, 0.003, 0, MAT.ledDiffuser);
      if (Math.abs(sx - sz) > 0.01) diff.scale.set(sx, 1, sz);
      g.add(diff);

      // Liseré haut fin
      const topRim = cyl(r * 0.95, r * 0.95, 0.005, 16, 0, shadeH + 0.006, 0, MAT.warmBulb);
      if (Math.abs(sx - sz) > 0.01) topRim.scale.set(sx, 1, sz);
      g.add(topRim);

      return g;
    }
  },

  luminaire_suspension_chambre_parentale: {
    type: 'luminaire_suspension_chambre_parentale',
    name: 'Suspension tambour chambre parentale',
    category: 'chambres',
    layer: 'furniture',
    defaultY: 2.02,
    defaultDims: { w: 0.50, h: 0.48, d: 0.50 },
    defaultColor: 'fabricBeige',
    desc: 'Large suspension tambour cylindrique beige/écru à rosace et câble noirs mats, doublure intérieure blanche et ampoule chaude.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const r = Math.max(0.10, Math.min(w, d) * 0.5);
      const sx = (w * 0.5) / r;
      const sz = (d * 0.5) / r;
      const shadeH = Math.max(0.14, h * 0.44);
      const canopyH = Math.min(0.036, h * 0.10);
      const canopyR = Math.min(0.058, r * 0.28);

      // Rosace cylindrique noire mate au plafond + serre-câble
      g.add(cyl(canopyR, canopyR, canopyH, 16, 0, h - canopyH / 2, 0, MAT.blackMetal));
      g.add(cyl(0.010, 0.010, 0.012, 8, 0, h - canopyH - 0.006, 0, MAT.blackMetal));

      // Câble fin noir mat descendant jusqu'à l'intérieur du tambour
      const cordTop = h - canopyH - 0.010;
      const cordBot = shadeH * 0.62;
      if (cordTop > cordBot + 0.01) {
        g.add(cyl(0.004, 0.004, cordTop - cordBot, 8, 0, (cordTop + cordBot) / 2, 0, MAT.blackMetal));
      }

      // Grand tambour ouvert : enveloppe extérieure textile (primaryMat) + doublure blanche (anti Z-fighting)
      const outerGeom = new THREE.CylinderGeometry(r, r, shadeH, 24, 1, true);
      if (Math.abs(sx - sz) > 0.01) outerGeom.scale(sx, 1, sz);
      const outer = new THREE.Mesh(outerGeom, primaryMat);
      outer.position.y = shadeH / 2 + 0.004;
      outer.castShadow = true;
      outer.receiveShadow = true;
      g.add(outer);

      const innerGeom = new THREE.CylinderGeometry(r * 0.96, r * 0.96, shadeH - 0.004, 24, 1, true);
      innerGeom.scale(-1, 1, 1);
      if (Math.abs(sx - sz) > 0.01) innerGeom.scale(sx, 1, sz);
      const inner = new THREE.Mesh(innerGeom, MAT.ceramicWhite);
      inner.position.y = shadeH / 2 + 0.004;
      g.add(inner);

      // Fins liserés roulés haut et bas
      const botRim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.98, 0.005, 6, 24), MAT.ceramicWhite);
      botRim.rotation.x = Math.PI / 2;
      botRim.position.y = 0.006;
      if (Math.abs(sx - sz) > 0.01) botRim.scale.set(sx, sz, 1);
      g.add(botRim);

      const topRim = new THREE.Mesh(new THREE.TorusGeometry(r * 0.98, 0.005, 6, 24), MAT.ceramicWhite);
      topRim.rotation.x = Math.PI / 2;
      topRim.position.y = shadeH + 0.002;
      if (Math.abs(sx - sz) > 0.01) topRim.scale.set(sx, sz, 1);
      g.add(topRim);

      // Douille noire interne + ampoule chaude visible par dessous (zéro THREE.Light)
      g.add(cyl(0.018, 0.018, 0.048, 10, 0, cordBot - 0.018, 0, MAT.blackMetal));
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 8), MAT.warmBulb);
      bulb.position.y = cordBot - 0.062;
      g.add(bulb);

      return g;
    }
  },

  luminaire_applique_ext: {
    type: 'luminaire_applique_ext',
    name: 'Applique murale extérieure',
    category: 'exterieur',
    layer: 'furniture',
    defaultY: 1.80,
    defaultDims: { w: 0.24, h: 0.10, d: 0.12 },
    defaultColor: 'wallExt',
    desc: 'Applique murale extérieure trapézoïdale biseautée à éclairage chaud haut et bas.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      // Platine murale adossée à -d/2
      g.add(box(-w * 0.42, w * 0.42, h * 0.14, h * 0.86, -d / 2, -d / 2 + Math.min(0.018, d * 0.22), MAT.rearFurniture));

      // Corps trapézoïdal biseauté extrudé selon la profondeur
      const hw = w * 0.5;
      const shape = new THREE.Shape();
      shape.moveTo(-hw * 0.82, 0.004);
      shape.lineTo(hw * 0.82, 0.004);
      shape.lineTo(hw, h * 0.72);
      shape.lineTo(hw * 0.96, h - 0.004);
      shape.lineTo(-hw * 0.96, h - 0.004);
      shape.lineTo(-hw, h * 0.72);
      shape.closePath();

      const bodyDepth = Math.max(0.03, d - 0.018);
      const bodyGeom = new THREE.ExtrudeGeometry(shape, {
        depth: bodyDepth,
        bevelEnabled: true,
        bevelThickness: 0.003,
        bevelSize: 0.003,
        bevelSegments: 2,
      });
      bodyGeom.translate(0, 0, -d / 2 + 0.018);
      const body = new THREE.Mesh(bodyGeom, primaryMat);
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      // Fentes lumineuses chaudes haut et bas (décalées anti Z-fighting)
      g.add(box(-w * 0.36, w * 0.36, h - 0.003, h, -d / 2 + 0.024, d / 2 - 0.016, MAT.warmBulb));
      g.add(box(-w * 0.32, w * 0.32, 0, 0.004, -d / 2 + 0.024, d / 2 - 0.018, MAT.warmBulb));

      return g;
    }
  },

  // --- B. NARGUILÉ ---
  narguile: {
    type: 'narguile',
    name: 'Narguilé',
    category: 'salon',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 0.30, h: 0.72, d: 0.30 },
    defaultColor: 'fabricBlue',
    desc: 'Narguilé décoratif avec vase profilé, colonne laiton à sphère céramique, cendrier, foyer terre cuite et tuyau souple.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const baseR = Math.max(0.055, Math.min(w, d) * 0.34);

      // Vase en poire profilé (LatheGeometry 14 segs, y = 0..0.34*h)
      const vaseH = h * 0.34;
      const vasePts = [
        new THREE.Vector2(0.001, 0),
        new THREE.Vector2(baseR * 0.88, 0),
        new THREE.Vector2(baseR * 1.0, vaseH * 0.22),
        new THREE.Vector2(baseR * 0.86, vaseH * 0.52),
        new THREE.Vector2(baseR * 0.52, vaseH * 0.78),
        new THREE.Vector2(baseR * 0.34, vaseH * 0.96),
        new THREE.Vector2(baseR * 0.38, vaseH),
      ];
      const vase = new THREE.Mesh(new THREE.LatheGeometry(vasePts, 14), primaryMat);
      vase.castShadow = true;
      vase.receiveShadow = true;
      g.add(vase);

      // Bandeaux décoratifs sur le vase
      g.add(cyl(baseR * 0.88, baseR * 0.90, vaseH * 0.14, 14, 0, vaseH * 0.42, 0, MAT.ceramicWhite));
      g.add(cyl(baseR * 0.37, baseR * 0.37, 0.018, 12, 0, vaseH + 0.008, 0, MAT.brass));

      // Colonne tournée en laiton vieilli (y = vaseH..0.82*h)
      const stemBot = vaseH + 0.016;
      const stemTop = h * 0.82;
      const stemPts = [
        new THREE.Vector2(baseR * 0.28, stemBot),
        new THREE.Vector2(baseR * 0.34, stemBot + (stemTop - stemBot) * 0.12),
        new THREE.Vector2(baseR * 0.18, stemBot + (stemTop - stemBot) * 0.24),
        new THREE.Vector2(baseR * 0.20, stemBot + (stemTop - stemBot) * 0.56),
        new THREE.Vector2(baseR * 0.28, stemBot + (stemTop - stemBot) * 0.72),
        new THREE.Vector2(baseR * 0.17, stemBot + (stemTop - stemBot) * 0.88),
        new THREE.Vector2(baseR * 0.24, stemTop),
      ];
      const stem = new THREE.Mesh(new THREE.LatheGeometry(stemPts, 12), MAT.brass);
      stem.castShadow = true;
      g.add(stem);

      // Sphère décorative céramique au milieu de la colonne
      const orbR = Math.max(0.028, baseR * 0.44);
      const orbY = stemBot + (stemTop - stemBot) * 0.44;
      const orb = new THREE.Mesh(new THREE.SphereGeometry(orbR, 12, 10), MAT.ceramicWhite);
      orb.position.y = orbY;
      orb.castShadow = true;
      g.add(orb);
      g.add(cyl(orbR * 1.02, orbR * 1.02, orbR * 0.34, 12, 0, orbY, 0, MAT.aluBlue));

      // Cendrier soucoupe laiton
      const trayR = Math.min(Math.min(w, d) * 0.46, baseR * 1.25);
      const trayPts = [
        new THREE.Vector2(baseR * 0.18, stemTop),
        new THREE.Vector2(trayR * 0.72, stemTop - 0.004),
        new THREE.Vector2(trayR, stemTop + 0.012),
        new THREE.Vector2(trayR, stemTop + 0.018),
        new THREE.Vector2(baseR * 0.18, stemTop + 0.006),
      ];
      g.add(new THREE.Mesh(new THREE.LatheGeometry(trayPts, 14), MAT.brass));

      // Foyer conique en terre cuite (y = stemTop..h)
      const bowlH = Math.max(0.05, h - stemTop - 0.006);
      g.add(cyl(baseR * 0.32, baseR * 0.18, bowlH, 12, 0, stemTop + 0.006 + bowlH / 2, 0, MAT.terracotta));
      g.add(cyl(baseR * 0.25, baseR * 0.25, 0.008, 12, 0, h - 0.002, 0, MAT.charcoal));

      // Sortie tuyau latérale + tuyau souple bouclé + manche turquoise
      const portY = stemBot + 0.025;
      const hoseCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(baseR * 0.28, portY, 0),
        new THREE.Vector3(w * 0.42, portY + 0.06, d * 0.12),
        new THREE.Vector3(w * 0.40, h * 0.62, -d * 0.14),
        new THREE.Vector3(w * 0.16, h * 0.70, d * 0.24),
        new THREE.Vector3(w * 0.26, h * 0.48, d * 0.36),
      ]);
      const hose = new THREE.Mesh(new THREE.TubeGeometry(hoseCurve, 16, 0.012, 6, false), MAT.wicker);
      hose.castShadow = true;
      g.add(hose);

      // Manche long turquoise + embout bois sombre
      const handleBot = new THREE.Vector3(w * 0.26, h * 0.48, d * 0.36);
      const handleTop = new THREE.Vector3(w * 0.20, h * 0.72, d * 0.28);
      addStrut(g, handleBot, handleTop, 0.015, MAT.turquoise, 10);
      addStrut(
        g,
        handleTop,
        new THREE.Vector3(w * 0.18, h * 0.78, d * 0.26),
        0.009,
        MAT.darkWood,
        8
      );

      return g;
    }
  },

  // --- C. CHAUDIÈRE & RÉFRIGÉRATEUR GARAGE ---
  chaudiere_garage: {
    type: 'chaudiere_garage',
    name: 'Chaudière',
    category: 'exterieur',
    layer: 'furniture',
    defaultY: 1.20,
    defaultDims: { w: 0.44, h: 0.78, d: 0.34 },
    defaultColor: 'ceramicWhite',
    desc: 'Chaudière murale à carrosserie avant galbée, panneau de commande, conduit d\'évacuation et tubulures cuivre dessous.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const pipesH = h * 0.14;
      const flueH = h * 0.18;
      const bodyH = Math.max(0.24, h - pipesH - flueH);
      const bodyY1 = pipesH;
      const bodyY2 = pipesH + bodyH;

      // Carrosserie avant galbée (face +Z légèrement bombée)
      const hw = w / 2;
      const hd = d / 2;
      const shape = new THREE.Shape();
      shape.moveTo(-hw, -hd);
      shape.lineTo(hw, -hd);
      shape.lineTo(hw, hd - 0.028);
      shape.quadraticCurveTo(0, hd + 0.006, -hw, hd - 0.028);
      shape.closePath();

      const bodyGeom = new THREE.ExtrudeGeometry(shape, {
        depth: bodyH,
        bevelEnabled: false,
        curveSegments: 10,
      });
      bodyGeom.rotateX(-Math.PI / 2);
      bodyGeom.translate(0, bodyY1, 0);
      const body = new THREE.Mesh(bodyGeom, primaryMat);
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);

      // Ligne de séparation du volet inférieur de commande (décalé +0.004 m)
      const panelY = bodyY1 + bodyH * 0.24;
      g.add(box(-hw + 0.006, hw - 0.006, panelY - 0.003, panelY + 0.003, hd - 0.012, hd + 0.002, MAT.rearFurniture));
      // Voyant LED bleu discret en façade
      g.add(cyl(0.007, 0.007, 0.008, 10, 0, bodyY1 + bodyH * 0.11, hd + 0.001, MAT.aluBlue).rotateX(Math.PI / 2));
      // Petit badge inox centré en haut
      g.add(box(-0.042, 0.042, bodyY2 - 0.068, bodyY2 - 0.050, hd - 0.006, hd + 0.004, MAT.silver));

      // Conduit d'évacuation vertical blanc + coude vers l'arrière (-Z)
      const flueR = Math.min(0.052, w * 0.14, d * 0.18);
      const flueCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, bodyY2 - 0.005, -hd * 0.12),
        new THREE.Vector3(0, bodyY2 + flueH * 0.62, -hd * 0.12),
        new THREE.Vector3(0, h - flueR, -hd * 0.35),
        new THREE.Vector3(0, h - flueR, -hd),
      ]);
      const flue = new THREE.Mesh(new THREE.TubeGeometry(flueCurve, 12, flueR, 12, false), MAT.whiteFrame);
      flue.castShadow = true;
      g.add(flue);

      // 4 tubulures verticales cuivre / inox dessous avec vannes laiton
      const pipeXs = [-w * 0.30, -w * 0.10, w * 0.10, w * 0.30];
      pipeXs.forEach((px, idx) => {
        const pMat = idx % 2 === 0 ? MAT.copperPipe : MAT.silver;
        g.add(cyl(0.011, 0.011, pipesH, 10, px, pipesH / 2, -hd * 0.25, pMat));
        g.add(cyl(0.016, 0.016, 0.022, 10, px, pipesH * 0.45, -hd * 0.25, MAT.brass));
      });

      return g;
    }
  },

  frigo_garage: {
    type: 'frigo_garage',
    name: 'Réfrigérateur garage',
    category: 'cuisine',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 0.60, h: 1.85, d: 0.65 },
    defaultColor: 'ceramicWhite',
    desc: 'Réfrigérateur-congélateur blanc 2 portes avec joints sombres et longues poignées verticales.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const footH = Math.min(0.032, h * 0.03);
      const doorD = Math.min(0.052, d * 0.10);
      const gasketD = 0.008;
      const bodyFrontZ = d / 2 - doorD - gasketD;

      // 4 petits pieds sombres
      const fx = w * 0.40;
      const fz = d * 0.38;
      [[-fx, -fz], [fx, -fz], [-fx, fz], [fx, fz]].forEach(([px, pz]) => {
        g.add(cyl(0.022, 0.025, footH, 10, px, footH / 2, pz, MAT.charcoal));
      });

      // Caisson principal
      g.add(box(-w / 2, w / 2, footH, h, -d / 2, bodyFrontZ, primaryMat));
      // Joint périmétrique sombre
      g.add(box(-w / 2 + 0.008, w / 2 - 0.008, footH + 0.008, h - 0.008, bodyFrontZ, bodyFrontZ + gasketD, MAT.charcoal));

      // 2 portes (congélateur bas ~38 %, réfrigérateur haut ~62 %)
      const splitY = footH + (h - footH) * 0.38;
      const doorZ1 = bodyFrontZ + gasketD;
      const doorZ2 = d / 2 - 0.018;
      g.add(box(-w / 2 + 0.004, w / 2 - 0.004, footH + 0.008, splitY - 0.006, doorZ1, doorZ2, primaryMat));
      g.add(box(-w / 2 + 0.004, w / 2 - 0.004, splitY + 0.006, h - 0.006, doorZ1, doorZ2, primaryMat));

      // 2 longues poignées verticales arceaux côté droit (+X)
      const hx = w * 0.36;
      const hz = doorZ2 + 0.016;
      const handlePairs: Array<[number, number]> = [
        [splitY + 0.14, Math.min(h - 0.24, splitY + 0.56)],
        [Math.max(footH + 0.14, splitY - 0.42), splitY - 0.08],
      ];
      for (const [y1, y2] of handlePairs) {
        if (y2 <= y1 + 0.04) continue;
        g.add(cyl(0.009, 0.009, y2 - y1, 10, hx, (y1 + y2) / 2, hz, MAT.whiteFrame));
        g.add(box(hx - 0.008, hx + 0.008, y1 - 0.006, y1 + 0.012, doorZ2 - 0.004, hz, MAT.whiteFrame));
        g.add(box(hx - 0.008, hx + 0.008, y2 - 0.012, y2 + 0.006, doorZ2 - 0.004, hz, MAT.whiteFrame));
      }

      // Petit logo inox discret en haut de la porte haute
      g.add(box(-0.045, 0.045, h - 0.12, h - 0.10, doorZ2, doorZ2 + 0.005, MAT.silver));

      return g;
    }
  },

  // --- D. MEUBLES DU GARAGE (STRICTEMENT VIDES, ZÉRO OBJET DESSUS) ---
  meuble_garage_3_portes: {
    type: 'meuble_garage_3_portes',
    name: 'Meuble bas garage 3 tiroirs',
    category: 'exterieur',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 1.05, h: 0.85, d: 0.40 },
    defaultColor: 'rearFurniture',
    desc: 'Commode basse de rangement garage vide à caisson bois et 3 grands tiroirs blancs superposés avec poignées argent.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const sideT = Math.min(0.024, w * 0.05);
      const topT = Math.min(0.026, h * 0.05);
      const plinthH = Math.min(0.050, h * 0.09);
      const doorT = 0.020;
      const bodyFrontZ = d / 2 - doorT - 0.006;

      // Joues latérales pleine hauteur, plateau supérieur affleurant, fond & plinthe en retrait
      g.add(box(-w / 2, -w / 2 + sideT, 0, h - topT, -d / 2, d / 2 - 0.002, primaryMat));
      g.add(box(w / 2 - sideT, w / 2, 0, h - topT, -d / 2, d / 2 - 0.002, primaryMat));
      const top = createRoundedBox(w, topT, d, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
      top.position.set(0, h - topT, 0);
      g.add(top);

      const innerW = Math.max(0.18, w - sideT * 2);
      g.add(box(-innerW / 2, innerW / 2, 0, plinthH, -d / 2 + 0.01, bodyFrontZ - 0.02, primaryMat));
      g.add(box(-innerW / 2, innerW / 2, plinthH, h - topT, -d / 2, bodyFrontZ, primaryMat));
      // Fond d'ombre sombre derrière les tiroirs
      g.add(box(-innerW / 2 + 0.004, innerW / 2 - 0.004, plinthH + 0.004, h - topT - 0.004, bodyFrontZ, bodyFrontZ + 0.004, MAT.charcoal));

      // 3 grands tiroirs blancs horizontaux superposés + 3 poignées barres argent centrées
      const gap = 0.006;
      const stackH = Math.max(0.24, h - topT - plinthH - gap * 4);
      const drawerH = stackH / 3;
      const drawerW = Math.max(0.16, innerW - gap * 2);
      const drawerCZ = bodyFrontZ + 0.006 + doorT / 2;

      for (let i = 0; i < 3; i++) {
        const y1 = plinthH + gap + i * (drawerH + gap);
        const drawer = createRoundedBox(drawerW, drawerH, doorT, 0.006, MAT.ceramicWhite, { bevel: 0.003, segments: 4 });
        drawer.position.set(0, y1, drawerCZ);
        g.add(drawer);

        const hnd = createHandle(Math.min(0.16, drawerW * 0.30), 0.018, 0.022, MAT.silver, {
          style: 'bar',
          orientation: 'horizontal',
        });
        hnd.position.set(0, y1 + drawerH * 0.70, drawerCZ + doorT / 2);
        g.add(hnd);
      }

      return g;
    }
  },

  etagere_garage_ouverte: {
    type: 'etagere_garage_ouverte',
    name: 'Étagère ouverte garage',
    category: 'exterieur',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 0.80, h: 1.60, d: 0.35 },
    defaultColor: 'rearFurniture',
    desc: 'Étagère ouverte modulaire de garage en bois gris à cases en quinconce (totalement vide).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const boardT = Math.min(0.024, w * 0.04, h * 0.03);
      const footH = 0.016;
      const backT = 0.012;

      // Patins discrets
      [[-w * 0.44, -d * 0.38], [w * 0.44, -d * 0.38], [-w * 0.44, d * 0.38], [w * 0.44, d * 0.38]].forEach(([fx, fz]) => {
        g.add(box(fx - 0.022, fx + 0.022, 0, footH, fz - 0.022, fz + 0.022, MAT.charcoal));
      });

      // Montants latéraux
      g.add(box(-w / 2, -w / 2 + boardT, footH, h, -d / 2, d / 2, primaryMat));
      g.add(box(w / 2 - boardT, w / 2, footH, h, -d / 2, d / 2, primaryMat));
      // Panneau arrière
      g.add(box(-w / 2 + boardT, w / 2 - boardT, footH + boardT, h - boardT, -d / 2, -d / 2 + backT, primaryMat));

      // 5 tablettes horizontales (bas + 3 intermédiaires + haut)
      const levels = 4;
      const usableH = h - footH - boardT;
      for (let i = 0; i <= levels; i++) {
        const y1 = footH + (i / levels) * usableH;
        const y2 = y1 + boardT;
        g.add(box(-w / 2 + boardT, w / 2 - boardT, y1, Math.min(h, y2), -d / 2 + backT, d / 2, primaryMat));

        // Séparateurs verticaux en quinconce pour casser la symétrie
        if (i < levels) {
          const divX = i % 2 === 0 ? -w * 0.14 : w * 0.14;
          const nextY1 = footH + ((i + 1) / levels) * usableH;
          g.add(box(divX - boardT / 2, divX + boardT / 2, y2, nextY1, -d / 2 + backT, d / 2 - 0.004, primaryMat));
        }
      }

      return g;
    }
  },

  armoire_garage_miroir: {
    type: 'armoire_garage_miroir',
    name: 'Armoire garage bois & miroir',
    category: 'exterieur',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 1.00, h: 2.00, d: 0.55 },
    defaultColor: 'shutterWood',
    desc: 'Armoire de rangement garage en bois chaud avec 2 portes miroirs (totalement vide).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const plinthH = Math.min(0.065, h * 0.05);
      const crownH = Math.min(0.045, h * 0.04);
      const doorT = 0.022;
      const bodyFrontZ = d / 2 - doorT - 0.008;

      // Plinthe
      g.add(box(-w / 2 + 0.02, w / 2 - 0.02, 0, plinthH, -d / 2 + 0.01, bodyFrontZ - 0.02, primaryMat));
      // Caisson principal
      g.add(box(-w / 2, w / 2, plinthH, h - crownH, -d / 2, bodyFrontZ, primaryMat));
      // Corniche haute débordante
      g.add(box(-w / 2 - 0.012, w / 2 + 0.012, h - crownH, h, -d / 2, d / 2 + 0.006, primaryMat));
      // Fond de joint sombre
      g.add(box(-w / 2 + 0.008, w / 2 - 0.008, plinthH + 0.006, h - crownH - 0.006, bodyFrontZ, bodyFrontZ + 0.006, MAT.charcoal));

      // 2 portes bois avec miroirs centraux décalés +0.006 m
      const doorZ1 = bodyFrontZ + 0.006;
      const doorZ2 = doorZ1 + doorT;
      const gap = 0.008;
      const doorW = (w - gap * 3) / 2;
      for (let i = 0; i < 2; i++) {
        const x1 = -w / 2 + gap + i * (doorW + gap);
        const x2 = x1 + doorW;
        g.add(box(x1, x2, plinthH + 0.008, h - crownH - 0.008, doorZ1, doorZ2, primaryMat));
        // Miroir intégré sur chaque vantail
        const pad = Math.min(0.032, doorW * 0.12);
        g.add(box(x1 + pad, x2 - pad, plinthH + 0.06, h - crownH - 0.06, doorZ2 + 0.002, doorZ2 + 0.008, MAT.mirror));
        // Poignée verticale chromée
        const hx = i === 0 ? x2 - 0.026 : x1 + 0.026;
        g.add(cyl(0.007, 0.007, Math.min(0.18, h * 0.12), 10, hx, h * 0.50, doorZ2 + 0.020, MAT.chrome));
      }

      return g;
    }
  },

  meuble_garage_portes_bois: {
    type: 'meuble_garage_portes_bois',
    name: 'Meuble rangement garage bois',
    category: 'exterieur',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 1.20, h: 1.35, d: 0.45 },
    defaultColor: 'shutterWood',
    desc: 'Meuble modulaire de garage en bois chaud à 4 portes battantes et boutons noirs (totalement vide).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const plinthH = Math.min(0.055, h * 0.06);
      const topT = Math.min(0.028, h * 0.04);
      const doorT = 0.020;
      const bodyFrontZ = d / 2 - doorT - 0.006;

      // Plinthe basse
      g.add(box(-w / 2 + 0.02, w / 2 - 0.02, 0, plinthH, -d / 2 + 0.01, bodyFrontZ - 0.015, primaryMat));
      // Caisson
      g.add(box(-w / 2, w / 2, plinthH, h - topT, -d / 2, bodyFrontZ, primaryMat));
      // Plateau supérieur
      g.add(box(-w / 2 - 0.006, w / 2 + 0.006, h - topT, h, -d / 2, d / 2, primaryMat));
      // Fond d'ombre sombre
      g.add(box(-w / 2 + 0.008, w / 2 - 0.008, plinthH + 0.006, h - topT - 0.006, bodyFrontZ, bodyFrontZ + 0.006, MAT.charcoal));

      // 2 × 2 portes battantes avec boutons ronds noirs
      const doorZ1 = bodyFrontZ + 0.006;
      const doorZ2 = d / 2 - 0.004;
      const gap = 0.009;
      const doorW = (w - gap * 3) / 2;
      const doorH = (h - topT - plinthH - gap * 3) / 2;

      for (let row = 0; row < 2; row++) {
        const y1 = plinthH + gap + row * (doorH + gap);
        const y2 = y1 + doorH;
        for (let col = 0; col < 2; col++) {
          const x1 = -w / 2 + gap + col * (doorW + gap);
          const x2 = x1 + doorW;
          g.add(box(x1, x2, y1, y2, doorZ1, doorZ2, primaryMat));
          const kx = col === 0 ? x2 - 0.036 : x1 + 0.036;
          const ky = row === 0 ? y2 - 0.055 : y1 + 0.055;
          const knob = cyl(0.010, 0.008, 0.018, 10, kx, ky, doorZ2 + 0.009, MAT.blackMetal);
          knob.rotation.x = Math.PI / 2;
          g.add(knob);
        }
      }

      return g;
    }
  },

  buffet_garage_bois: {
    type: 'buffet_garage_bois',
    name: 'Buffet bas garage bois',
    category: 'exterieur',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 1.50, h: 0.90, d: 0.48 },
    defaultColor: 'mediumOak',
    desc: 'Buffet bas en chêne chanfreiné à 3 tiroirs et 3 portes avec boutons argentés (sans partie haute).',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const plinthH = Math.min(0.06, h * 0.09);
      const topT = Math.min(0.032, h * 0.05);
      const doorT = 0.020;
      const bodyFrontZ = d / 2 - doorT - 0.006;

      // Plinthe en retrait + caisson chanfreiné + plateau supérieur débordant chanfreiné
      g.add(box(-w / 2 + 0.02, w / 2 - 0.02, 0, plinthH, -d / 2 + 0.01, bodyFrontZ - 0.018, primaryMat));
      const carcass = createRoundedBox(w - 0.012, h - topT - plinthH, bodyFrontZ + d / 2, 0.008, primaryMat, { bevel: 0.004, segments: 4 });
      carcass.position.set(0, plinthH, (-d / 2 + bodyFrontZ) / 2);
      g.add(carcass);

      const top = createRoundedBox(w, topT, d, 0.010, primaryMat, { bevel: 0.004, segments: 4 });
      top.position.set(0, h - topT, 0);
      g.add(top);

      // Fond d'ombre sombre derrière portes et tiroirs
      g.add(box(-w / 2 + 0.012, w / 2 - 0.012, plinthH + 0.006, h - topT - 0.006, bodyFrontZ, bodyFrontZ + 0.004, MAT.charcoal));

      // 3 colonnes : tiroir haut chanfreiné + porte basse chanfreinée + boutons argentés
      const doorCZ = bodyFrontZ + 0.006 + doorT / 2;
      const gap = 0.006;
      const colW = Math.max(0.16, (w - gap * 4) / 3);
      const stackH = Math.max(0.24, h - topT - plinthH - gap * 3);
      const drawerH = stackH * 0.24;
      const doorH = stackH - drawerH;

      for (let i = 0; i < 3; i++) {
        const x1 = -w / 2 + gap + i * (colW + gap);
        const cx = x1 + colW / 2;

        // Porte basse chanfreinée
        const dy1 = plinthH + gap;
        const door = createRoundedBox(colW, doorH, doorT, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        door.position.set(cx, dy1, doorCZ);
        g.add(door);
        const dkx = i === 2 ? x1 + 0.042 : x1 + colW - 0.042;
        const dKnob = createHandle(0.022, 0.022, 0.020, MAT.silver, { style: 'knob' });
        dKnob.position.set(dkx, dy1 + doorH - 0.08, doorCZ + doorT / 2);
        g.add(dKnob);

        // Tiroir haut chanfreiné
        const ty1 = dy1 + doorH + gap;
        const drawer = createRoundedBox(colW, drawerH, doorT, 0.006, primaryMat, { bevel: 0.003, segments: 4 });
        drawer.position.set(cx, ty1, doorCZ);
        g.add(drawer);
        const tKnob = createHandle(0.022, 0.022, 0.020, MAT.silver, { style: 'knob' });
        tKnob.position.set(cx, ty1 + drawerH / 2, doorCZ + doorT / 2);
        g.add(tKnob);
      }

      return g;
    }
  },

  // --- E. AUTRES ÉQUIPEMENTS DEMANDÉS ---
  thermomix: {
    type: 'thermomix',
    name: 'Thermomix',
    category: 'cuisine',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 0.33, h: 0.34, d: 0.33 },
    defaultColor: 'ceramicWhite',
    desc: 'Robot culinaire profilé avec écran tactile incliné, molette inox, bol conique, poignée et gobelet doseur.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const footH = 0.008;
      const baseH = h * 0.56;
      const hw = w * 0.48;
      const hd = d * 0.48;

      // 4 petits patins antidérapants
      [[-hw * 0.65, -hd * 0.55], [hw * 0.65, -hd * 0.55], [-hw * 0.65, hd * 0.62], [hw * 0.65, hd * 0.62]].forEach(([fx, fz]) => {
        g.add(cyl(0.016, 0.018, footH, 10, fx, footH / 2, fz, MAT.charcoal));
      });

      // Socle profilé arrondi en fer à cheval (ExtrudeGeometry)
      const shape = new THREE.Shape();
      shape.moveTo(-hw * 0.72, -hd);
      shape.quadraticCurveTo(0, -hd * 1.04, hw * 0.72, -hd);
      shape.quadraticCurveTo(hw * 1.04, -hd * 0.32, hw * 0.96, hd * 0.35);
      shape.quadraticCurveTo(hw * 0.84, hd, 0, hd);
      shape.quadraticCurveTo(-hw * 0.84, hd, -hw * 0.96, hd * 0.35);
      shape.quadraticCurveTo(-hw * 1.04, -hd * 0.32, -hw * 0.72, -hd);

      const baseGeom = new THREE.ExtrudeGeometry(shape, {
        depth: baseH,
        bevelEnabled: true,
        bevelThickness: 0.010,
        bevelSize: 0.008,
        bevelSegments: 2,
        curveSegments: 12,
      });
      baseGeom.rotateX(-Math.PI / 2);
      baseGeom.translate(0, footH + 0.010, 0);
      const baseMesh = new THREE.Mesh(baseGeom, primaryMat);
      baseMesh.castShadow = true;
      baseMesh.receiveShadow = true;
      g.add(baseMesh);

      // Console avant inclinée avec écran tactile + molette inox
      const consoleGroup = new THREE.Group();
      consoleGroup.position.set(0, footH + baseH * 0.52, hd * 0.82);
      consoleGroup.rotation.x = -0.35;
      const scrW = w * 0.42;
      const scrH = h * 0.24;
      consoleGroup.add(box(-scrW / 2 - 0.008, scrW / 2 + 0.008, -scrH / 2 - 0.008, scrH / 2 + 0.008, 0, 0.016, MAT.rearFurniture));
      consoleGroup.add(box(-scrW / 2, scrW / 2, -scrH / 2, scrH / 2, 0.016, 0.022, MAT.charcoal));
      // Molette rotative inox à droite
      const dial = cyl(0.022, 0.022, 0.022, 14, scrW / 2 + 0.036, 0, 0.018, MAT.silver);
      dial.rotation.x = Math.PI / 2;
      consoleGroup.add(dial);
      const dialCap = cyl(0.016, 0.016, 0.006, 14, scrW / 2 + 0.036, 0, 0.030, MAT.chrome);
      dialCap.rotation.x = Math.PI / 2;
      consoleGroup.add(dialCap);
      g.add(consoleGroup);

      // Bol inox conique logé au centre du socle
      const bowlBotY = footH + baseH * 0.35;
      const bowlTopY = h * 0.84;
      const bowlRTop = Math.min(w, d) * 0.28;
      const bowlRBot = bowlRTop * 0.72;
      const bowlZ = -hd * 0.16;
      g.add(cyl(bowlRTop, bowlRBot, Math.max(0.08, bowlTopY - bowlBotY), 16, 0, (bowlBotY + bowlTopY) / 2, bowlZ, MAT.silver));

      // Poignée verticale anthracite du bol côté face (+Z)
      g.add(box(-0.014, 0.014, bowlBotY + 0.03, bowlTopY - 0.01, bowlZ + bowlRTop * 0.92, bowlZ + bowlRTop * 1.24, MAT.charcoal));

      // Couvercle anthracite bombé
      const lidH = Math.max(0.022, h * 0.08);
      g.add(cyl(bowlRTop * 0.86, bowlRTop * 1.06, lidH, 16, 0, bowlTopY + lidH / 2, bowlZ, MAT.charcoal));

      // Gobelet doseur transparent en haut
      const cupTop = h;
      const cupBot = bowlTopY + lidH - 0.004;
      if (cupTop > cupBot + 0.008) {
        g.add(cyl(bowlRTop * 0.34, bowlRTop * 0.24, cupTop - cupBot, 12, 0, (cupBot + cupTop) / 2, bowlZ, MAT.glass));
      }

      return g;
    }
  },

  table_ping_pong: {
    type: 'table_ping_pong',
    name: 'Table de ping-pong',
    category: 'exterieur',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 2.74, h: 0.91, d: 1.525 },
    defaultColor: 'aluBlue',
    desc: 'Table de ping-pong extérieure bi-partie avec lignes blanches, filet central et piètement pliant à roulettes.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const topH = Math.min(0.048, h * 0.06);
      const tableY = h * (0.76 / 0.91);
      const halfW = w / 2;
      const gap = 0.012;
      const lineT = 0.006;
      const lineW = Math.min(0.024, d * 0.02);

      // Deux demi-plateaux bleus séparés au centre (X = 0)
      g.add(box(-halfW, -gap / 2, tableY - topH, tableY, -d / 2, d / 2, primaryMat));
      g.add(box(gap / 2, halfW, tableY - topH, tableY, -d / 2, d / 2, primaryMat));

      // Bandeaux périphériques gris alu sous le chant
      const railH = Math.min(0.036, topH * 0.8);
      g.add(box(-halfW + 0.01, halfW - 0.01, tableY - topH - railH, tableY - topH, -d / 2 + 0.02, -d / 2 + 0.045, MAT.silver));
      g.add(box(-halfW + 0.01, halfW - 0.01, tableY - topH - railH, tableY - topH, d / 2 - 0.045, d / 2 - 0.02, MAT.silver));

      // Lignes blanches de jeu relevées (+0.002 m min, épaisseur 0.006 m anti Z-fighting)
      const ly1 = tableY + 0.002;
      const ly2 = ly1 + lineT;
      g.add(box(-halfW, halfW, ly1, ly2, -d / 2, -d / 2 + lineW, MAT.ceramicWhite));
      g.add(box(-halfW, halfW, ly1, ly2, d / 2 - lineW, d / 2, MAT.ceramicWhite));
      g.add(box(-halfW, -halfW + lineW, ly1, ly2, -d / 2 + lineW, d / 2 - lineW, MAT.ceramicWhite));
      g.add(box(halfW - lineW, halfW, ly1, ly2, -d / 2 + lineW, d / 2 - lineW, MAT.ceramicWhite));
      // Ligne centrale longitudinale
      g.add(box(-halfW + lineW, -gap / 2, ly1, ly2, -lineW * 0.4, lineW * 0.4, MAT.ceramicWhite));
      g.add(box(gap / 2, halfW - lineW, ly1, ly2, -lineW * 0.4, lineW * 0.4, MAT.ceramicWhite));

      // Filet central + bande supérieure blanche + 2 poteaux pinces
      const netTopY = h;
      const netH = Math.max(0.06, netTopY - tableY);
      const netOverhang = Math.min(0.14, d * 0.10);
      const netZ1 = -d / 2 - netOverhang;
      const netZ2 = d / 2 + netOverhang;
      const netMesh = box(-0.003, 0.003, tableY + 0.008, netTopY - 0.012, netZ1, netZ2, MAT.netMesh);
      g.add(netMesh);
      g.add(box(-0.005, 0.005, netTopY - 0.012, netTopY, netZ1, netZ2, MAT.ceramicWhite));
      [netZ1, netZ2].forEach((pz) => {
        g.add(cyl(0.012, 0.014, netH + 0.06, 10, 0, tableY + netH / 2 - 0.02, pz, MAT.charcoal));
      });

      // Piètement pliant tubulaire argenté + 4 roulettes doubles à y = 0
      const wheelR = Math.min(0.055, h * 0.07);
      const underY = tableY - topH;
      const zLeg = d * 0.36;
      const xOuter = w * 0.36;
      const xInner = w * 0.14;

      [-zLeg, zLeg].forEach((lz) => {
        // Pieds centraux sur roulettes
        [-xInner, xInner].forEach((cx) => {
          addStrut(g, new THREE.Vector3(cx, wheelR * 2, lz), new THREE.Vector3(cx * 0.85, underY, lz), 0.018, MAT.silver, 8);
          const wheel = cyl(wheelR, wheelR, 0.036, 10, cx, wheelR, lz, MAT.charcoal);
          wheel.rotation.x = Math.PI / 2;
          g.add(wheel);
        });
        // Pieds extérieurs pliants
        [-xOuter, xOuter].forEach((ox) => {
          addStrut(g, new THREE.Vector3(ox, 0.01, lz), new THREE.Vector3(ox, underY, lz), 0.018, MAT.silver, 8);
          g.add(cyl(0.022, 0.022, 0.02, 10, ox, 0.01, lz, MAT.charcoal));
          // Jambe diagonale de contreventement
          const dir = ox > 0 ? 1 : -1;
          addStrut(
            g,
            new THREE.Vector3(dir * xInner, wheelR * 2 + 0.08, lz),
            new THREE.Vector3(ox, underY * 0.72, lz),
            0.013,
            MAT.silver,
            8
          );
        });
      });

      // Traverses longitudinales basses reliant les chariots
      [-xInner, xInner].forEach((cx) => {
        addStrut(g, new THREE.Vector3(cx, wheelR * 2 + 0.05, -zLeg), new THREE.Vector3(cx, wheelR * 2 + 0.05, zLeg), 0.016, MAT.silver, 8);
      });

      return g;
    }
  },

  table_ping_pong_pliee: {
    type: 'table_ping_pong_pliee',
    name: 'Table de ping-pong repliée',
    category: 'exterieur',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 1.55, h: 1.60, d: 0.72 },
    defaultColor: 'aluBlue',
    desc: 'Table de ping-pong repliée à la verticale sur chariot central à roulettes avec lignes blanches et filet rangé.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const wheelR = Math.min(0.055, h * 0.045, d * 0.12);
      const axleY = wheelR;
      const baseH = wheelR * 2 + 0.04;
      const leafT = Math.min(0.036, d * 0.06);
      const leafH = Math.max(0.60, h - baseH - 0.02);
      const leafW = Math.max(0.40, w - 0.06);
      const lineW = Math.min(0.024, leafW * 0.025);

      // Chariot central argenté + 4 roulettes doubles posées à y = 0
      const wx = Math.max(0.18, leafW * 0.40);
      const wz = Math.max(0.16, d * 0.40);
      [-wx, wx].forEach((cx) => {
        [-wz, wz].forEach((cz) => {
          const wheel = cyl(wheelR, wheelR, 0.032, 10, cx, axleY, cz, MAT.charcoal);
          wheel.rotation.x = Math.PI / 2;
          g.add(wheel);
        });
        // Base horizontale du chariot + 2 montants verticaux
        addStrut(g, new THREE.Vector3(cx, wheelR * 2, -wz), new THREE.Vector3(cx, wheelR * 2, wz), 0.018, MAT.silver, 8);
        addStrut(g, new THREE.Vector3(cx, wheelR * 2, -wz * 0.55), new THREE.Vector3(cx, baseH + leafH * 0.54, -wz * 0.22), 0.015, MAT.silver, 8);
        addStrut(g, new THREE.Vector3(cx, wheelR * 2, wz * 0.55), new THREE.Vector3(cx, baseH + leafH * 0.54, wz * 0.22), 0.015, MAT.silver, 8);
      });
      // Traverse basse centrale entre les 2 flancs du chariot
      addStrut(g, new THREE.Vector3(-wx, wheelR * 2 + 0.01, 0), new THREE.Vector3(wx, wheelR * 2 + 0.01, 0), 0.018, MAT.silver, 8);

      // 2 demi-plateaux bleus relevés verticalement en V étroit (±0.05 rad)
      [-1, 1].forEach((side) => {
        const panelG = new THREE.Group();
        panelG.position.set(0, baseH, side * Math.min(0.10, d * 0.16));
        panelG.rotation.x = side * -0.05;

        // Plateau bleu + cadre périmétrique argent
        panelG.add(box(-leafW / 2, leafW / 2, 0, leafH, -leafT / 2, leafT / 2, primaryMat));
        panelG.add(box(-leafW / 2 - 0.012, -leafW / 2, 0, leafH, -leafT * 0.65, leafT * 0.65, MAT.silver));
        panelG.add(box(leafW / 2, leafW / 2 + 0.012, 0, leafH, -leafT * 0.65, leafT * 0.65, MAT.silver));
        panelG.add(box(-leafW / 2 - 0.012, leafW / 2 + 0.012, leafH, leafH + 0.014, -leafT * 0.65, leafT * 0.65, MAT.silver));

        // Lignes blanches de jeu décalées sur la face extérieure (anti Z-fighting)
        const lz1 = side > 0 ? leafT / 2 + 0.002 : -leafT / 2 - 0.006;
        const lz2 = side > 0 ? leafT / 2 + 0.006 : -leafT / 2 - 0.002;
        panelG.add(box(-leafW / 2, leafW / 2, leafH - lineW, leafH, lz1, lz2, MAT.ceramicWhite));
        panelG.add(box(-leafW / 2, -leafW / 2 + lineW, 0, leafH - lineW, lz1, lz2, MAT.ceramicWhite));
        panelG.add(box(leafW / 2 - lineW, leafW / 2, 0, leafH - lineW, lz1, lz2, MAT.ceramicWhite));
        panelG.add(box(-lineW * 0.45, lineW * 0.45, 0, leafH - lineW, lz1, lz2, MAT.ceramicWhite));

        g.add(panelG);
      });

      // Poteaux et filet replié rangé au centre entre les plateaux
      const netH = Math.min(0.16, leafH * 0.14);
      [-leafW / 2 - 0.012, leafW / 2 + 0.012].forEach((px) => {
        g.add(cyl(0.010, 0.012, netH, 8, px, baseH + netH / 2 + 0.02, 0, MAT.charcoal));
      });
      g.add(box(-leafW / 2, leafW / 2, baseH + 0.02, baseH + netH, -0.004, 0.004, MAT.netMesh));
      g.add(box(-leafW / 2, leafW / 2, baseH + netH - 0.012, baseH + netH, -0.005, 0.005, MAT.ceramicWhite));

      return g;
    }
  },

  coffre_exterieur: {
    type: 'coffre_exterieur',
    name: 'Coffre extérieur',
    category: 'exterieur',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 1.25, h: 0.62, d: 0.58 },
    defaultColor: 'charcoal',
    desc: 'Coffre de rangement de jardin à panneaux rainurés, couvercle débordant et poignées latérales.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const lidH = Math.min(0.068, h * 0.14);
      const bodyH = Math.max(0.18, h - lidH);
      const postW = Math.min(0.048, w * 0.06);

      // Corps principal
      g.add(box(-w / 2 + 0.01, w / 2 - 0.01, 0, bodyH, -d / 2 + 0.01, d / 2 - 0.01, primaryMat));
      // 4 poteaux d'angle + montant central avant
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
        const px = sx * (w / 2 - postW / 2);
        const pz = sz * (d / 2 - postW / 2);
        g.add(box(px - postW / 2, px + postW / 2, 0, bodyH, pz - postW / 2, pz + postW / 2, primaryMat));
      });
      g.add(box(-postW * 0.45, postW * 0.45, 0, bodyH, d / 2 - 0.018, d / 2 + 0.004, primaryMat));

      // Lames horizontales en relief (décalées anti Z-fighting)
      const slats = 7;
      for (let i = 0; i < slats; i++) {
        const sy1 = 0.03 + (i / slats) * (bodyH - 0.06);
        const sy2 = sy1 + (bodyH - 0.06) / slats * 0.72;
        g.add(box(-w / 2 + postW, -postW * 0.5, sy1, sy2, d / 2 - 0.010, d / 2 + 0.002, primaryMat));
        g.add(box(postW * 0.5, w / 2 - postW, sy1, sy2, d / 2 - 0.010, d / 2 + 0.002, primaryMat));
        g.add(box(-w / 2 + postW, w / 2 - postW, sy1, sy2, -d / 2 - 0.002, -d / 2 + 0.010, primaryMat));
        g.add(box(-w / 2 - 0.002, -w / 2 + 0.010, sy1, sy2, -d / 2 + postW, d / 2 - postW, primaryMat));
        g.add(box(w / 2 - 0.010, w / 2 + 0.002, sy1, sy2, -d / 2 + postW, d / 2 - postW, primaryMat));
      }

      // Couvercle arrondi débordant
      const lidShape = createRoundedRectShape(w + 0.024, d + 0.024, 0.028);
      const lidGeom = new THREE.ExtrudeGeometry(lidShape, {
        depth: Math.max(0.02, lidH - 0.008),
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.006,
        bevelSegments: 2,
        curveSegments: 10,
      });
      lidGeom.rotateX(-Math.PI / 2);
      lidGeom.translate(0, bodyH + 0.004, 0);
      const lid = new THREE.Mesh(lidGeom, primaryMat);
      lid.castShadow = true;
      lid.receiveShadow = true;
      g.add(lid);

      // Liseré joint sombre sous le couvercle
      g.add(box(-w / 2 - 0.002, w / 2 + 0.002, bodyH - 0.006, bodyH + 0.004, -d / 2 - 0.002, d / 2 + 0.002, MAT.blackMetal));

      // Poignées latérales encastrées sur ±X
      [-w / 2, w / 2].forEach((hx) => {
        const s = hx > 0 ? 1 : -1;
        g.add(box(hx, hx + s * 0.012, bodyH * 0.66, bodyH * 0.80, -0.07, 0.07, MAT.blackMetal));
      });

      return g;
    }
  },

  couverture_muret: {
    type: 'couverture_muret',
    name: 'Couverture muret extérieur',
    category: 'exterieur',
    layer: 'plan',
    defaultY: 0.90,
    defaultDims: { w: 2.00, h: 0.05, d: 0.28 },
    defaultColor: 'darkWood',
    desc: 'Chaperon / couvertine modulaire de muret extérieur à profil chanfreiné et goutte d\'eau.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const segCount = w > 0.95 ? Math.max(2, Math.round(w / 1.0)) : 1;
      const gap = segCount > 1 ? 0.008 : 0;
      const segW = (w - gap * (segCount - 1)) / segCount;

      // Profil en coupe (YZ) à double léger chanfrein et goutte d'eau
      const hd = d / 2;
      const lipH = h * 0.28;
      const shape = new THREE.Shape();
      shape.moveTo(-hd, lipH);
      shape.lineTo(-hd + 0.018, 0);
      shape.lineTo(hd - 0.018, 0);
      shape.lineTo(hd, lipH);
      shape.lineTo(hd, h * 0.82);
      shape.lineTo(hd - 0.014, h);
      shape.lineTo(-hd + 0.014, h);
      shape.lineTo(-hd, h * 0.82);
      shape.closePath();

      for (let i = 0; i < segCount; i++) {
        const x1 = -w / 2 + i * (segW + gap);
        const geom = new THREE.ExtrudeGeometry(shape, {
          depth: Math.max(0.05, segW),
          bevelEnabled: false,
        });
        geom.rotateY(Math.PI / 2);
        geom.translate(x1, 0, 0);
        const mesh = new THREE.Mesh(geom, primaryMat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        g.add(mesh);

        if (i < segCount - 1) {
          g.add(box(x1 + segW, x1 + segW + gap, 0.004, h * 0.72, -hd + 0.02, hd - 0.02, MAT.charcoal));
        }
      }

      return g;
    }
  },

  radiateur_carte_monde: {
    type: 'radiateur_carte_monde',
    name: 'Radiateur carte du monde',
    category: 'salon',
    layer: 'furniture',
    defaultY: 0.15,
    defaultDims: { w: 1.40, h: 0.75, d: 0.11 },
    defaultColor: 'ceramicWhite',
    desc: 'Radiateur plat mural blanc habillé d\'une carte du monde procédurale et robinet thermostatique.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const bodyD = Math.max(0.045, d * 0.78);
      const backZ = -d / 2 + 0.014;
      const frontZ = backZ + bodyD;
      const valveSpace = Math.min(0.075, w * 0.07);
      const radW = Math.max(0.24, w - valveSpace);
      const radCX = -valveSpace / 2;

      // 2 pattes de fixation murale
      [-radW * 0.34, radW * 0.34].forEach((bx) => {
        g.add(box(radCX + bx - 0.018, radCX + bx + 0.018, h * 0.18, h * 0.82, -d / 2, backZ, MAT.rearFurniture));
      });

      // Corps plat principal blanc (primaryMat)
      g.add(box(radCX - radW / 2, radCX + radW / 2, 0, h, backZ, frontZ, primaryMat));
      // Grille supérieure
      g.add(box(radCX - radW / 2 + 0.012, radCX + radW / 2 - 0.012, h - 0.008, h + 0.002, backZ + 0.01, frontZ - 0.01, MAT.rearFurniture));

      // Lames verticales blanches apparentes sur le bas
      const slats = Math.max(6, Math.min(18, Math.round(radW / 0.08)));
      for (let i = 0; i < slats; i++) {
        const sx = radCX - radW / 2 + (i + 0.5) * (radW / slats);
        g.add(box(sx - 0.005, sx + 0.005, 0.01, h * 0.18, frontZ, frontZ + 0.004, MAT.rearFurniture));
      }

      // Panneau décoratif carte du monde décalé en +Z (anti Z-fighting)
      const mapZ1 = frontZ + 0.005;
      const mapZ2 = mapZ1 + 0.006;
      const mapY1 = h * 0.12;
      const mapY2 = h - 0.014;
      const mapPadX = Math.min(0.036, radW * 0.03);
      const mapMesh = box(radCX - radW / 2 + mapPadX, radCX + radW / 2 - mapPadX, mapY1, mapY2, mapZ1, mapZ2, MAT.worldMapRadiator);
      g.add(mapMesh);
      // Fines baguettes de maintien haut et bas bleu marine
      g.add(box(radCX - radW / 2 + mapPadX, radCX + radW / 2 - mapPadX, mapY2 - 0.014, mapY2, mapZ2, mapZ2 + 0.004, MAT.aluBlue));
      g.add(box(radCX - radW / 2 + mapPadX, radCX + radW / 2 - mapPadX, mapY1, mapY1 + 0.010, mapZ2, mapZ2 + 0.004, MAT.aluBlue));

      // Robinet thermostatique chromé + tête blanche en haut à droite (+X)
      const valveX = radCX + radW / 2;
      const valveY = h - 0.075;
      const stem = cyl(0.012, 0.012, valveSpace * 0.65, 10, valveX + valveSpace * 0.30, valveY, (backZ + frontZ) / 2, MAT.chrome);
      stem.rotation.z = Math.PI / 2;
      g.add(stem);
      const head = cyl(0.024, 0.022, 0.042, 12, w / 2 - 0.022, valveY, (backZ + frontZ) / 2, MAT.ceramicWhite);
      head.rotation.x = Math.PI / 2;
      g.add(head);

      return g;
    }
  },

  etageres_suspendues_cuisine: {
    type: 'etageres_suspendues_cuisine',
    name: 'Étagères suspendues cuisine',
    category: 'cuisine',
    layer: 'furniture',
    defaultY: 1.45,
    defaultDims: { w: 0.55, h: 0.65, d: 0.22 },
    defaultColor: 'lightOak',
    desc: 'Étagères murales de cuisine à panneau dorsal bois, 2 tablettes débordantes et équerres discrètes.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const backT = Math.min(0.022, d * 0.14);
      const shelfT = Math.min(0.032, h * 0.07);
      // Panneau mural bois légèrement moins large pour le débord à droite
      const backW = w * 0.76;
      g.add(box(-w / 2, -w / 2 + backW, 0, h, -d / 2, -d / 2 + backT, primaryMat));

      // 2 tablettes horizontales épaisses + équerres métalliques discrètes dessous
      const shelfYs = [h * 0.28, h * 0.78];
      for (const sy of shelfYs) {
        g.add(box(-w / 2, w / 2, sy, sy + shelfT, -d / 2 + backT, d / 2, primaryMat));
        [-w * 0.34, -w * 0.02].forEach((bx) => {
          g.add(box(bx - 0.009, bx + 0.009, sy - 0.045, sy, -d / 2 + backT, -d / 2 + backT + 0.012, MAT.charcoal));
          g.add(box(bx - 0.009, bx + 0.009, sy - 0.010, sy, -d / 2 + backT + 0.012, -d / 2 + d * 0.62, MAT.charcoal));
        });
      }

      return g;
    }
  },

  coussin_canape: {
    type: 'coussin_canape',
    name: 'Coussin de canapé',
    category: 'salon',
    layer: 'furniture',
    defaultY: 0,
    defaultDims: { w: 0.45, h: 0.36, d: 0.15 },
    defaultColor: 'fabricBeige',
    desc: 'Coussin décoratif bombé et arrondi à passepoil discret, librement redimensionnable.',
    buildMesh(w, h, d, primaryMat) {
      const g = new THREE.Group();
      // Sphère déformée en superellipsoïde doux (non cubique)
      const geom = new THREE.SphereGeometry(0.5, 16, 12);
      const pos = geom.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i) * 2;
        const vy = pos.getY(i) * 2;
        const vz = pos.getZ(i) * 2;
        const sx = Math.sign(vx) * Math.pow(Math.abs(vx), 0.56);
        const sy = Math.sign(vy) * Math.pow(Math.abs(vy), 0.56);
        // Légère pincée sur les bords en Z pour un aspect coussin réaliste
        const pinch = Math.max(0.28, 1 - 0.32 * (sx * sx * sy * sy));
        const sz = Math.sign(vz) * Math.pow(Math.abs(vz), 0.85) * pinch;
        pos.setXYZ(i, sx * (w * 0.5), (sy * 0.5 + 0.5) * h, sz * (d * 0.5));
      }
      pos.needsUpdate = true;
      geom.computeVertexNormals();
      const cushion = new THREE.Mesh(geom, primaryMat);
      cushion.castShadow = true;
      cushion.receiveShadow = true;
      g.add(cushion);

      return g;
    }
  },

  toit_abri_jardin: {
    type: 'toit_abri_jardin',
    name: 'Toit abri de jardin',
    category: 'exterieur',
    layer: 'plan',
    defaultY: 2.10,
    defaultDims: { w: 4.20, h: 0.55, d: 3.10 },
    defaultColor: 'terracotta',
    desc: 'Toit monopente d\'abri de jardin à tuiles canal profilées, charpente bois dessous et gouttière blanche.',
    buildMesh(w, h, d, primaryMat, MAT) {
      const g = new THREE.Group();
      const slopeRise = Math.max(0.10, h - 0.22);
      const slopeAngle = Math.atan2(slopeRise, d);
      const slopeLen = Math.hypot(d, slopeRise);
      const deckMidY = Math.max(0.18, h * 0.50);

      // Muralière arrière (-Z) et panne avant (+Z) en bois
      g.add(box(-w / 2, w / 2, h - 0.14, h - 0.04, -d / 2, -d / 2 + 0.10, MAT.mediumOak));
      g.add(box(-w / 2, w / 2, 0.04, 0.13, d / 2 - 0.14, d / 2 - 0.04, MAT.mediumOak));

      // Groupe incliné (charpente + voligeage + tuiles canal)
      const roofPlane = new THREE.Group();
      roofPlane.position.set(0, deckMidY, 0);
      roofPlane.rotation.x = slopeAngle;

      // Chevrons bois dessous
      const rafterCount = Math.max(4, Math.min(10, Math.round(w / 0.58) + 1));
      for (let i = 0; i < rafterCount; i++) {
        const rx = -w / 2 + 0.10 + (i / (rafterCount - 1)) * (w - 0.20);
        roofPlane.add(box(rx - 0.032, rx + 0.032, -0.068, -0.012, -slopeLen / 2, slopeLen / 2, MAT.mediumOak));
      }

      // Support / voligeage
      roofPlane.add(box(-w / 2, w / 2, -0.012, 0.016, -slopeLen / 2, slopeLen / 2, MAT.darkWood));

      // Couverture en tuiles canal profilées (plafonnée à 16 rangs pour performances WebGL)
      const tileRows = Math.max(6, Math.min(16, Math.round(w / 0.26)));
      const rowStep = w / tileRows;
      const tileR = Math.min(0.11, rowStep * 0.44);
      for (let i = 0; i < tileRows; i++) {
        const tx = -w / 2 + (i + 0.5) * rowStep;
        const tGeom = new THREE.CylinderGeometry(tileR, tileR, slopeLen, 8, 1, false, 0, Math.PI);
        tGeom.rotateX(Math.PI / 2);
        const tile = new THREE.Mesh(tGeom, primaryMat);
        tile.position.set(tx, 0.018, 0);
        tile.rotation.z = -Math.PI / 2;
        tile.castShadow = true;
        tile.receiveShadow = true;
        roofPlane.add(tile);
      }

      g.add(roofPlane);

      // Gouttière demi-ronde blanche en rive avant (+Z)
      const gutterR = Math.min(0.065, h * 0.14);
      const gutterGeom = new THREE.CylinderGeometry(gutterR, gutterR, w + 0.06, 10, 1, false, Math.PI, Math.PI);
      gutterGeom.rotateZ(Math.PI / 2);
      const gutter = new THREE.Mesh(gutterGeom, MAT.ceramicWhite);
      gutter.position.set(0, Math.max(gutterR + 0.02, 0.08), d / 2 + gutterR * 0.65);
      gutter.castShadow = true;
      g.add(gutter);

      // Naissance descente eau pluviale côté droit (+X), strictement ancrée >= 0
      const spoutH = Math.max(0.04, Math.min(0.10, gutter.position.y - gutterR));
      g.add(cyl(gutterR * 0.45, gutterR * 0.45, spoutH, 10, w / 2 - 0.06, spoutH / 2, d / 2 + gutterR * 0.65, MAT.ceramicWhite));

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
