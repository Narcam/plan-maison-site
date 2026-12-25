// =========================================================================
// Pure Unilateral Resize Math Helper (no DOM / WebGL dependencies)
// Computes new position and dimensions while keeping the opposite face fixed.
// =========================================================================

export type ResizeHandleId = '+x' | '-x' | '+z' | '-z' | '+y';

export interface ResizeItemState {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  rotY: number;
}

export interface ResizeOptions {
  snapStep?: number;
  minSize?: number;
}

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function getHandleWorldDirection(handle: ResizeHandleId, rotYDeg: number): Vec3Tuple {
  const rad = (rotYDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  switch (handle) {
    case '+x':
      return { x: cos, y: 0, z: -sin };
    case '-x':
      return { x: -cos, y: 0, z: sin };
    case '+z':
      return { x: sin, y: 0, z: cos };
    case '-z':
      return { x: -sin, y: 0, z: -cos };
    case '+y':
      return { x: 0, y: 1, z: 0 };
  }
}

export function computeUnilateralResize(
  start: ResizeItemState,
  handle: ResizeHandleId,
  rawDelta: number,
  options: ResizeOptions = {}
): ResizeItemState {
  const minSize = Math.max(0.05, options.minSize ?? 0.05);
  const snapStep = options.snapStep ?? 0.05;

  const isX = handle === '+x' || handle === '-x';
  const isZ = handle === '+z' || handle === '-z';
  const startDim = isX ? start.w : isZ ? start.d : start.h;

  let nextDim = startDim + rawDelta;
  if (snapStep > 0) {
    nextDim = Math.round(nextDim / snapStep) * snapStep;
  }
  nextDim = round4(Math.max(minSize, nextDim));

  const appliedDelta = nextDim - startDim;

  if (handle === '+y') {
    return {
      ...start,
      h: nextDim,
    };
  }

  const dir = getHandleWorldDirection(handle, start.rotY);
  const nextX = round4(start.x + (appliedDelta / 2) * dir.x);
  const nextZ = round4(start.z + (appliedDelta / 2) * dir.z);

  return {
    ...start,
    x: nextX,
    z: nextZ,
    w: isX ? nextDim : start.w,
    d: isZ ? nextDim : start.d,
  };
}
