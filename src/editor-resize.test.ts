import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three';

vi.hoisted(() => {
  if (typeof globalThis.document === 'undefined') {
    const noop = (): void => {};
    const fakeCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      fillRect: noop,
      strokeRect: noop,
      beginPath: noop,
      moveTo: noop,
      lineTo: noop,
      arc: noop,
      closePath: noop,
      fill: noop,
      stroke: noop,
    };
    globalThis.document = {
      createElement: () => ({
        width: 256,
        height: 256,
        getContext: () => fakeCtx,
      }),
    } as unknown as Document;
  }
});
import {
  computeUnilateralResize,
  getHandleWorldDirection,
  type ResizeHandleId,
  type ResizeItemState,
} from './editor-resize.ts';
import { CATALOG } from './catalog.ts';
import { COLOR_PALETTE, MAT, getColorLabel } from './materials.ts';

function getFaceCenter(state: ResizeItemState, handle: ResizeHandleId): { x: number; y: number; z: number } {
  if (handle === '+y') {
    return { x: state.x, y: state.y + state.h, z: state.z };
  }
  const dir = getHandleWorldDirection(handle, state.rotY);
  const half = handle === '+x' || handle === '-x' ? state.w / 2 : state.d / 2;
  return {
    x: state.x + dir.x * half,
    y: state.y,
    z: state.z + dir.z * half,
  };
}

function oppositeHandle(handle: Exclude<ResizeHandleId, '+y'>): ResizeHandleId {
  switch (handle) {
    case '+x':
      return '-x';
    case '-x':
      return '+x';
    case '+z':
      return '-z';
    case '-z':
      return '+z';
  }
}

describe('computeUnilateralResize', () => {
  const base: ResizeItemState = {
    x: 2.0,
    y: 0.0,
    z: -1.5,
    w: 1.2,
    h: 2.0,
    d: 0.6,
    rotY: 0,
  };

  const angles = [0, 90, 180, 45];
  const lateralHandles: Array<Exclude<ResizeHandleId, '+y'>> = ['+x', '-x', '+z', '-z'];

  for (const rotY of angles) {
    it(`maintient la face opposée fixe à rotY=${rotY}°`, () => {
      const start: ResizeItemState = { ...base, rotY };
      for (const handle of lateralHandles) {
        const opp = oppositeHandle(handle);
        const oppBefore = getFaceCenter(start, opp);

        const next = computeUnilateralResize(start, handle, 0.4, { snapStep: 0.05 });
        const oppAfter = getFaceCenter(next, opp);

        expect(oppAfter.x).toBeCloseTo(oppBefore.x, 4);
        expect(oppAfter.z).toBeCloseTo(oppBefore.z, 4);
        expect(next.y).toBe(start.y);
      }
    });
  }

  it('étire la hauteur (+Y) en gardant la base Y fixe au sol', () => {
    const next = computeUnilateralResize(base, '+y', 0.35, { snapStep: 0.05 });
    expect(next.y).toBe(base.y);
    expect(next.x).toBe(base.x);
    expect(next.z).toBe(base.z);
    expect(next.h).toBeCloseTo(2.35, 4);
  });

  it('respecte la borne minimale de 0.05 m tout en gardant la face opposée fixe', () => {
    const start: ResizeItemState = { ...base, rotY: 45 };
    const oppBefore = getFaceCenter(start, '-x');
    const next = computeUnilateralResize(start, '+x', -5.0, { snapStep: 0.05, minSize: 0.05 });
    const oppAfter = getFaceCenter(next, '-x');

    expect(next.w).toBe(0.05);
    expect(oppAfter.x).toBeCloseTo(oppBefore.x, 4);
    expect(oppAfter.z).toBeCloseTo(oppBefore.z, 4);
  });

  it('applique un snap à 0.05 m par défaut et 0.01 m avec Alt', () => {
    const snapped5 = computeUnilateralResize(base, '+x', 0.123, { snapStep: 0.05 });
    expect(snapped5.w).toBeCloseTo(1.3, 4);

    const snapped1 = computeUnilateralResize(base, '+x', 0.123, { snapStep: 0.01 });
    expect(snapped1.w).toBeCloseTo(1.32, 4);
  });
});

describe('Lot 4 palette et catalogue', () => {
  it('inclut wallExt ("Beige façade") dans COLOR_PALETTE', () => {
    const entry = COLOR_PALETTE.find((c) => c.key === 'wallExt');
    expect(entry).toBeDefined();
    expect(entry?.label).toBe('Beige façade');
    expect(getColorLabel('wallExt')).toBe('Beige façade');
  });

  it('déclare fenetre_volets avec allège 1.0 et volets bois', () => {
    const def = CATALOG['fenetre_volets'];
    expect(def).toBeDefined();
    expect(def.category).toBe('archi');
    expect(def.layer).toBe('plan');
    expect(def.defaultSillH).toBe(1.0);

    const group = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      MAT.wallExt,
      MAT,
      { sillH: 1.0 },
      true
    );
    expect(group).toBeInstanceOf(THREE.Group);
    expect(group.children.length).toBeGreaterThanOrEqual(7);
  });
});
