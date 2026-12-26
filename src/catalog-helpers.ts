// =========================================================================
// Lightweight Realistic Three.js Primitives for Anti-Cubic Furniture Assets
// Low-poly segment budgets (6-12 max), clean planar UVs, strict (w, h, d)
// bounding boxes and zero Z-fighting frame panels.
// =========================================================================
import * as THREE from 'three';

export interface RoundedBoxOptions {
  centeredY?: boolean;
  bevel?: number;
  segments?: number;
}

export interface CushionOptions {
  centeredY?: boolean;
  segsW?: number;
  segsH?: number;
}

export interface TaperedLegOptions {
  segments?: number;
  centeredY?: boolean;
  square?: boolean;
}

export interface HandleOptions {
  style?: 'bar' | 'knob' | 'lip';
  orientation?: 'horizontal' | 'vertical';
}

export interface FramePanelOptions {
  recess?: number;
}

function buildRoundedRectShape(width: number, depth: number, radius: number): THREE.Shape {
  const hw = width / 2;
  const hd = depth / 2;
  const r = Math.max(0.001, Math.min(radius, hw * 0.9, hd * 0.9));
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

function applyPlanarBoxUVs(
  geom: THREE.BufferGeometry,
  w: number,
  h: number,
  d: number,
  minY: number
): void {
  const pos = geom.attributes.position;
  const norm = geom.attributes.normal;
  const uv = geom.attributes.uv;
  if (!pos || !norm || !uv) return;
  const safeW = Math.max(0.001, w);
  const safeH = Math.max(0.001, h);
  const safeD = Math.max(0.001, d);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const x = pos.getX(i);
    const y = pos.getY(i) - minY;
    const z = pos.getZ(i);
    if (ny >= nx && ny >= Math.abs(norm.getZ(i))) {
      uv.setXY(i, (x + safeW / 2) / safeW, (z + safeD / 2) / safeD);
    } else if (nx >= Math.abs(norm.getZ(i))) {
      uv.setXY(i, (z + safeD / 2) / safeD, y / safeH);
    } else {
      uv.setXY(i, (x + safeW / 2) / safeW, y / safeH);
    }
  }
  uv.needsUpdate = true;
}

/**
 * Chamfered/rounded box extruded with clean planar UVs.
 * By default rests on y = 0 spanning [-w/2..+w/2, 0..h, -d/2..+d/2].
 */
export function createRoundedBox(
  w: number,
  h: number,
  d: number,
  radius: number,
  mat: THREE.Material,
  options?: RoundedBoxOptions
): THREE.Mesh {
  const sw = Math.max(0.005, w);
  const sh = Math.max(0.005, h);
  const sd = Math.max(0.005, d);
  const r = Math.max(0.002, Math.min(radius, sw * 0.42, sd * 0.42));
  const rawBevel = options?.bevel ?? Math.min(r * 0.45, sh * 0.2, sw * 0.12, sd * 0.12, 0.014);
  const bt = Math.max(0.001, Math.min(rawBevel, sh * 0.25));
  const bs = Math.max(0.001, Math.min(rawBevel, sw * 0.22, sd * 0.22));
  const innerW = Math.max(0.004, sw - bs * 2);
  const innerD = Math.max(0.004, sd - bs * 2);
  const depth = Math.max(0.002, sh - bt * 2);
  const curveSegments = Math.max(2, Math.min(8, options?.segments ?? 6));

  const shape = buildRoundedRectShape(
    innerW,
    innerD,
    Math.min(r, innerW * 0.45, innerD * 0.45)
  );
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bt,
    bevelSize: bs,
    bevelSegments: 2,
    curveSegments,
  });
  geom.rotateX(-Math.PI / 2);
  const minY = options?.centeredY ? -sh / 2 : 0;
  geom.translate(0, options?.centeredY ? -depth / 2 : bt, 0);
  geom.computeVertexNormals();
  applyPlanarBoxUVs(geom, sw, sh, sd, minY);

  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Plump rounded cushion / seat / mattress using a low-poly superellipsoid.
 * Fits strictly inside [-w/2..+w/2, 0..h, -d/2..+d/2] (or centered on Y).
 */
export function createCushion(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  options?: CushionOptions
): THREE.Mesh {
  const sw = Math.max(0.005, w);
  const sh = Math.max(0.005, h);
  const sd = Math.max(0.005, d);
  const segsW = Math.min(12, Math.max(6, options?.segsW ?? 12));
  const segsH = Math.min(12, Math.max(6, options?.segsH ?? 8));

  const geom = new THREE.SphereGeometry(0.5, segsW, segsH);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i) * 2;
    const vy = pos.getY(i) * 2;
    const vz = pos.getZ(i) * 2;
    const sx = Math.sign(vx) * Math.pow(Math.abs(vx), 0.48);
    const sy = Math.sign(vy) * Math.pow(Math.abs(vy), 0.56);
    const sz = Math.sign(vz) * Math.pow(Math.abs(vz), 0.48);
    const yOut = options?.centeredY ? sy * (sh * 0.5) : (sy * 0.5 + 0.5) * sh;
    pos.setXYZ(i, sx * (sw * 0.5), yOut, sz * (sd * 0.5));
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();

  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Tapered round or square furniture leg.
 * By default rests on y = 0 spanning [0..h].
 */
export function createTaperedLeg(
  rTop: number,
  rBot: number,
  h: number,
  mat: THREE.Material,
  options?: TaperedLegOptions
): THREE.Mesh {
  const sh = Math.max(0.005, h);
  const segs = options?.square ? 4 : Math.max(6, Math.min(12, options?.segments ?? 8));
  const geom = new THREE.CylinderGeometry(
    Math.max(0.002, rTop),
    Math.max(0.002, rBot),
    sh,
    segs
  );
  if (options?.square) {
    geom.rotateY(Math.PI / 4);
  }
  if (!options?.centeredY) {
    geom.translate(0, sh / 2, 0);
  }
  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Profiled door/drawer handle centered in (X=0, Y=0) protruding toward +Z in [0..d].
 */
export function createHandle(
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  options?: HandleOptions
): THREE.Group {
  const g = new THREE.Group();
  const sw = Math.max(0.006, w);
  const sh = Math.max(0.006, h);
  const sd = Math.max(0.006, d);
  const style = options?.style ?? 'bar';
  const orientation = options?.orientation ?? 'horizontal';

  if (style === 'knob') {
    const headR = Math.max(0.005, Math.min(sw, sh) * 0.5);
    const stemR = Math.max(0.003, headR * 0.52);
    const stemLen = sd * 0.55;
    const headLen = sd - stemLen;

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(stemR, stemR * 0.9, stemLen, 8), mat);
    stem.rotation.x = Math.PI / 2;
    stem.position.set(0, 0, stemLen / 2);
    stem.castShadow = true;
    g.add(stem);

    const head = new THREE.Mesh(new THREE.CylinderGeometry(headR, headR * 0.86, headLen, 10), mat);
    head.rotation.x = Math.PI / 2;
    head.position.set(0, 0, stemLen + headLen / 2);
    head.castShadow = true;
    g.add(head);
    return g;
  }

  if (style === 'lip') {
    const topThick = Math.max(0.003, Math.min(sh * 0.35, 0.006));
    const lipPlate = new THREE.Mesh(new THREE.BoxGeometry(sw, topThick, sd), mat);
    lipPlate.position.set(0, sh * 0.5 - topThick * 0.5, sd / 2);
    lipPlate.castShadow = true;
    g.add(lipPlate);

    const frontThick = Math.max(0.003, Math.min(sd * 0.32, 0.006));
    const dropH = Math.max(0.004, sh - topThick);
    const frontLip = new THREE.Mesh(new THREE.BoxGeometry(sw, dropH, frontThick), mat);
    frontLip.position.set(0, -topThick * 0.5, sd - frontThick * 0.5);
    frontLip.castShadow = true;
    g.add(frontLip);
    return g;
  }

  // Default: 'bar' handle with 2 standoffs
  const standoffLen = sd * 0.72;
  const barZ1 = sd * 0.58;
  const barThick = sd - barZ1;
  if (orientation === 'vertical') {
    const sect = Math.max(0.004, Math.min(sw, sd * 0.42));
    const offsetY = Math.max(0.008, sh * 0.34);
    for (const sy of [-offsetY, offsetY]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(sect * 0.85, sect * 0.85, standoffLen), mat);
      post.position.set(0, sy, standoffLen / 2);
      post.castShadow = true;
      g.add(post);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(Math.max(sect, sw), sh, barThick), mat);
    bar.position.set(0, 0, barZ1 + barThick / 2);
    bar.castShadow = true;
    g.add(bar);
  } else {
    const sect = Math.max(0.004, Math.min(sh, sd * 0.42));
    const offsetX = Math.max(0.008, sw * 0.34);
    for (const sx of [-offsetX, offsetX]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(sect * 0.85, sect * 0.85, standoffLen), mat);
      post.position.set(sx, 0, standoffLen / 2);
      post.castShadow = true;
      g.add(post);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(sw, Math.max(sect, sh), barThick), mat);
    bar.position.set(0, 0, barZ1 + barThick / 2);
    bar.castShadow = true;
    g.add(bar);
  }
  return g;
}

/**
 * Molded door or glazed frame panel centered at (0, 0, 0) spanning
 * [-w/2..+w/2, -h/2..+h/2, -d/2..+d/2] with recessed inner panel (no Z-fighting).
 */
export function createFramePanel(
  w: number,
  h: number,
  d: number,
  border: number,
  frameMat: THREE.Material,
  innerMat: THREE.Material,
  options?: FramePanelOptions
): THREE.Group {
  const g = new THREE.Group();
  const sw = Math.max(0.015, w);
  const sh = Math.max(0.015, h);
  const sd = Math.max(0.008, d);
  const b = Math.max(0.005, Math.min(border, sw * 0.38, sh * 0.38));
  const innerW = Math.max(0.004, sw - b * 2);
  const innerH = Math.max(0.004, sh - b * 2);
  const recess = Math.min(options?.recess ?? Math.max(0.003, sd * 0.24), sd * 0.38);
  const innerD = Math.max(0.003, sd - recess * 2);

  // Left & right vertical stiles (full height)
  const left = new THREE.Mesh(new THREE.BoxGeometry(b, sh, sd), frameMat);
  left.position.set(-sw / 2 + b / 2, 0, 0);
  left.castShadow = true;
  left.receiveShadow = true;
  g.add(left);

  const right = new THREE.Mesh(new THREE.BoxGeometry(b, sh, sd), frameMat);
  right.position.set(sw / 2 - b / 2, 0, 0);
  right.castShadow = true;
  right.receiveShadow = true;
  g.add(right);

  // Top & bottom horizontal rails (between stiles, zero overlap)
  const top = new THREE.Mesh(new THREE.BoxGeometry(innerW, b, sd), frameMat);
  top.position.set(0, sh / 2 - b / 2, 0);
  top.castShadow = true;
  top.receiveShadow = true;
  g.add(top);

  const bot = new THREE.Mesh(new THREE.BoxGeometry(innerW, b, sd), frameMat);
  bot.position.set(0, -sh / 2 + b / 2, 0);
  bot.castShadow = true;
  bot.receiveShadow = true;
  g.add(bot);

  // Recessed inner panel (guaranteed non-coplanar with outer frame faces)
  const inner = new THREE.Mesh(new THREE.BoxGeometry(innerW, innerH, innerD), innerMat);
  inner.castShadow = true;
  inner.receiveShadow = true;
  g.add(inner);

  return g;
}
