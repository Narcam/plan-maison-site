// =========================================================================
// Read-Only Viewer Controls (no TransformControls, no editing shortcuts,
// no localStorage writes). Distinguishes short tap/click from camera drag.
// =========================================================================
import * as THREE from 'three';
import type { PlanItem } from './contracts/planSchema.ts';
import type { SceneManager } from './scene-manager.ts';

const TAP_MAX_MOVE_PX = 8;

export interface ViewerCallbacks {
  onSelect?: (item: PlanItem | null) => void;
}

export interface ViewerControls {
  selectItem: (id: string | null) => void;
  getSelectedId: () => string | null;
  dispose: () => void;
}

export function createViewerControls(
  sceneManager: SceneManager,
  callbacks: ViewerCallbacks = {}
): ViewerControls {
  const { camera, renderer } = sceneManager;
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  let selectedId: string | null = null;
  const activePointers = new Set<number>();
  let pointerDownPos: { x: number; y: number } | null = null;
  let hadMultiTouch = false;

  function selectItem(id: string | null): void {
    selectedId = id;
    sceneManager.setSelectedVisual(id);
    if (!id) {
      callbacks.onSelect?.(null);
      return;
    }
    const item = sceneManager.getItem(id);
    if (!item) {
      selectedId = null;
      sceneManager.setSelectedVisual(null);
      callbacks.onSelect?.(null);
      return;
    }
    callbacks.onSelect?.(item);
  }

  function handlePointerDown(e: PointerEvent): void {
    activePointers.add(e.pointerId);
    if (activePointers.size > 1) {
      hadMultiTouch = true;
      pointerDownPos = null;
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) {
      pointerDownPos = null;
      return;
    }
    hadMultiTouch = false;
    pointerDownPos = { x: e.clientX, y: e.clientY };
  }

  function handlePointerCancel(e: PointerEvent): void {
    activePointers.delete(e.pointerId);
    if (activePointers.size === 0) {
      hadMultiTouch = false;
      pointerDownPos = null;
    }
  }

  function handlePointerUp(e: PointerEvent): void {
    activePointers.delete(e.pointerId);
    if (hadMultiTouch || activePointers.size > 0) {
      if (activePointers.size === 0) {
        hadMultiTouch = false;
      }
      pointerDownPos = null;
      return;
    }

    if (e.pointerType === 'mouse' && e.button !== 0) {
      pointerDownPos = null;
      return;
    }

    if (!pointerDownPos) return;
    const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
    pointerDownPos = null;

    if (moved > TAP_MAX_MOVE_PX) return;

    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);

    const hits = raycaster.intersectObjects(sceneManager.getPickableMeshes(null), false);
    if (hits.length === 0) {
      selectItem(null);
      return;
    }

    // Prefer furniture over architectural walls when overlapping
    let chosenId: string | null = null;
    for (const hit of hits) {
      const candidateId = hit.object.userData['itemId'];
      if (typeof candidateId !== 'string') continue;
      const item = sceneManager.getItem(candidateId);
      if (!item) continue;
      if (item.layer === 'furniture') {
        chosenId = candidateId;
        break;
      }
      if (chosenId === null) {
        chosenId = candidateId;
      }
    }

    selectItem(chosenId);
  }

  function handleKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      selectItem(null);
    }
  }

  const dom = renderer.domElement;
  dom.addEventListener('pointerdown', handlePointerDown);
  dom.addEventListener('pointerup', handlePointerUp);
  dom.addEventListener('pointercancel', handlePointerCancel);
  window.addEventListener('keydown', handleKeyDown);

  return {
    selectItem,
    getSelectedId: () => selectedId,
    dispose: () => {
      dom.removeEventListener('pointerdown', handlePointerDown);
      dom.removeEventListener('pointerup', handlePointerUp);
      dom.removeEventListener('pointercancel', handlePointerCancel);
      window.removeEventListener('keydown', handleKeyDown);
    },
  };
}
