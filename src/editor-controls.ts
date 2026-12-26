// =========================================================================
// Editor Controls: TransformControls Gizmo, Multi-Selection (Shift+Click),
// Unilateral Resize Handles (S), Selection Raycaster, Snap-to-Grid,
// Undo/Redo History, LocalStorage Persistence & Zod JSON I/O
// =========================================================================
import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import {
  PlanMaisonSchema,
  parseImportedPlan,
  type PlanItem,
  type PlanItemLayer,
  type PlanMaison,
} from './contracts/planSchema.ts';
import {
  computeUnilateralResize,
  getHandleWorldDirection,
  type ResizeHandleId,
  type ResizeItemState,
} from './editor-resize.ts';
import type { SceneManager } from './scene-manager.ts';

const STORAGE_KEY = 'plan_maison_modulable_v9';
const MAX_HISTORY = 50;
const HANDLE_OFFSET = 0.08;
const HANDLE_SIZE = 0.13;

export type EditorMode = 'translate' | 'rotate' | 'resize';

export interface EditorCallbacks {
  onSelect?: (items: PlanItem[]) => void;
  onItemChanged?: (item: PlanItem) => void;
  onModeChange?: (mode: EditorMode) => void;
  onHistoryChange?: (canUndo: boolean, canRedo: boolean) => void;
  onItemsCountChange?: (count: number) => void;
  onCursorMove?: (x: number, z: number) => void;
  onPlanLoaded?: (plan: PlanMaison) => void;
}

export interface ImportJSONResult {
  kind: 'full' | 'legacy';
  plan: PlanMaison;
}

export interface DeleteSelectedResult {
  deleted: number;
  skippedLocked: number;
}

export interface EditorControls {
  transformControls: TransformControls;
  selectItem: (id: string | null) => void;
  setSelection: (ids: string[]) => void;
  getSelectedId: () => string | null;
  getSelectedIds: () => string[];
  setEditLayer: (layer: PlanItemLayer) => void;
  getEditLayer: () => PlanItemLayer;
  setMode: (mode: EditorMode) => void;
  setAllowMoveY: (allow: boolean) => void;
  setFollowGround: (enabled: boolean) => void;
  snapSelectedToGround: () => number;
  setSnap: (val: string) => void;
  setGizmoVisible: (visible: boolean) => void;
  setEnabled: (enabled: boolean) => void;
  addNewItem: (data: Omit<PlanItem, 'id'>) => PlanItem;
  duplicateSelected: () => PlanItem | null;
  deleteSelected: () => DeleteSelectedResult;
  updateSelectedData: (patch: Partial<PlanItem>, rebuildMesh?: boolean) => void;
  undo: () => boolean;
  redo: () => boolean;
  exportJSON: () => void;
  importJSON: (jsonText: string) => ImportJSONResult;
  loadFromLocalStorage: () => PlanMaison | null;
  saveToLocalStorage: () => void;
  dispose: () => void;
}

interface ResizeHandleSpec {
  id: ResizeHandleId;
  color: number;
}

const RESIZE_HANDLE_SPECS: ResizeHandleSpec[] = [
  { id: '+x', color: 0xef4444 },
  { id: '-x', color: 0xef4444 },
  { id: '+z', color: 0x3b82f6 },
  { id: '-z', color: 0x3b82f6 },
  { id: '+y', color: 0x22c55e },
];

export function createEditorControls(
  sceneManager: SceneManager,
  callbacks: EditorCallbacks = {}
): EditorControls {
  const { scene, camera, renderer, controls } = sceneManager;

  const transformControls = new TransformControls(camera, renderer.domElement);
  transformControls.setSpace('world');
  transformControls.setSize(0.78);
  transformControls.setMode('translate');
  transformControls.showX = true;
  transformControls.showY = false;
  transformControls.showZ = true;
  transformControls.setTranslationSnap(0.05);
  transformControls.setRotationSnap(THREE.MathUtils.degToRad(15));
  scene.add(transformControls.getHelper());

  // Temporary barycentric pivot for multi-selection translation
  const groupPivot = new THREE.Group();
  scene.add(groupPivot);

  // Unilateral resize handles (local space)
  const resizeHandlesGroup = new THREE.Group();
  resizeHandlesGroup.visible = false;
  resizeHandlesGroup.rotation.order = 'YXZ';
  scene.add(resizeHandlesGroup);

  const resizeHandleMeshes: THREE.Mesh[] = [];
  const resizeHandleMap = new Map<ResizeHandleId, THREE.Mesh>();
  const handleGeometry = new THREE.BoxGeometry(HANDLE_SIZE, HANDLE_SIZE, HANDLE_SIZE);
  const handleMaterials: THREE.MeshBasicMaterial[] = [];

  for (const spec of RESIZE_HANDLE_SPECS) {
    const mat = new THREE.MeshBasicMaterial({
      color: spec.color,
      depthTest: false,
      transparent: true,
      opacity: 0.92,
    });
    handleMaterials.push(mat);
    const mesh = new THREE.Mesh(handleGeometry, mat);
    mesh.renderOrder = 999;
    mesh.userData['resizeHandle'] = spec.id;
    resizeHandlesGroup.add(mesh);
    resizeHandleMeshes.push(mesh);
    resizeHandleMap.set(spec.id, mesh);
  }

  let selectedIds: string[] = [];
  let editLayer: PlanItemLayer = 'furniture';
  let currentMode: EditorMode = 'translate';
  let allowMoveY = false;
  let followGround = true;
  let snapValue = 0.05;
  let isEnabled = true;
  let gizmoVisible = true;
  let isDraggingGizmo = false;
  let isDraggingResize = false;
  let pointerDownPos = { x: 0, y: 0 };
  let justFinishedDrag = false;

  // Group drag baseline
  const groupDragStartPivot = new THREE.Vector3();
  const groupDragStartItems = new Map<string, { x: number; y: number; z: number }>();
  const dragGroundAttached = new Map<string, boolean>();

  // Resize drag baseline
  let activeResizeHandle: ResizeHandleId | null = null;
  let resizeTargetId: string | null = null;
  let resizeStartItem: ResizeItemState | null = null;
  const resizeAxisWorld = new THREE.Vector3();
  const resizeDragPlane = new THREE.Plane();
  const resizeDragStartPoint = new THREE.Vector3();
  const resizePlaneHit = new THREE.Vector3();
  const resizeDeltaVec = new THREE.Vector3();

  const undoStack: string[] = [];
  const redoStack: string[] = [];
  let seqCounter = 1000;

  function round2(v: number): number {
    return Math.round(v * 100) / 100;
  }

  function getSelectedItems(): PlanItem[] {
    const items: PlanItem[] = [];
    for (const id of selectedIds) {
      const data = sceneManager.getItem(id);
      if (data) items.push(data);
    }
    return items;
  }

  function getUnlockedSelectedIds(): string[] {
    return selectedIds.filter((id) => {
      const data = sceneManager.getItem(id);
      return Boolean(data && !data.locked);
    });
  }

  function notifyHistory(): void {
    callbacks.onHistoryChange?.(undoStack.length > 0, redoStack.length > 0);
  }

  function pushUndoSnapshot(): void {
    const snap = JSON.stringify(sceneManager.serializeItems());
    if (undoStack.length > 0 && undoStack[undoStack.length - 1] === snap) return;
    undoStack.push(snap);
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack.length = 0;
    notifyHistory();
  }

  function saveToLocalStorage(): void {
    try {
      const plan = sceneManager.getCurrentPlan();
      const validated = PlanMaisonSchema.safeParse(plan);
      if (!validated.success) return;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(validated.data));
    } catch {
      // Ignore quota errors
    }
  }

  function loadFromLocalStorage(): PlanMaison | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      const res = PlanMaisonSchema.safeParse(parsed);
      return res.success ? res.data : null;
    } catch {
      return null;
    }
  }

  function applyAxisVisibility(): void {
    if (currentMode === 'rotate' && selectedIds.length === 1) {
      transformControls.showX = false;
      transformControls.showY = true;
      transformControls.showZ = false;
    } else {
      transformControls.showX = true;
      transformControls.showY = allowMoveY;
      transformControls.showZ = true;
    }
  }

  function updateResizeHandles(item: PlanItem): void {
    resizeHandlesGroup.position.set(item.x, item.y, item.z);
    resizeHandlesGroup.rotation.set(0, THREE.MathUtils.degToRad(item.rotY || 0), 0, 'YXZ');

    const hx = item.w / 2 + HANDLE_OFFSET;
    const hz = item.d / 2 + HANDLE_OFFSET;
    const midY = Math.max(0.08, item.h / 2);

    resizeHandleMap.get('+x')?.position.set(hx, midY, 0);
    resizeHandleMap.get('-x')?.position.set(-hx, midY, 0);
    resizeHandleMap.get('+z')?.position.set(0, midY, hz);
    resizeHandleMap.get('-z')?.position.set(0, midY, -hz);
    resizeHandleMap.get('+y')?.position.set(0, item.h + HANDLE_OFFSET, 0);
  }

  function positionGroupPivot(unlockedIds: string[]): void {
    let sumX = 0;
    let sumY = 0;
    let sumZ = 0;
    let count = 0;
    for (const id of unlockedIds) {
      const item = sceneManager.getItem(id);
      if (!item) continue;
      sumX += item.x;
      sumY += item.y;
      sumZ += item.z;
      count++;
    }
    if (count > 0) {
      groupPivot.position.set(round2(sumX / count), round2(sumY / count), round2(sumZ / count));
      groupPivot.rotation.set(0, 0, 0);
    }
  }

  function syncActiveGizmo(): void {
    if (!isEnabled || !gizmoVisible || selectedIds.length === 0) {
      transformControls.detach();
      resizeHandlesGroup.visible = false;
      return;
    }

    if (selectedIds.length === 1) {
      const id = selectedIds[0];
      const data = sceneManager.getItem(id);
      const group = sceneManager.getItemGroup(id);
      if (!data || !group || data.locked) {
        transformControls.detach();
        resizeHandlesGroup.visible = false;
        return;
      }
      if (currentMode === 'resize') {
        transformControls.detach();
        updateResizeHandles(data);
        resizeHandlesGroup.visible = true;
      } else {
        resizeHandlesGroup.visible = false;
        transformControls.setMode(currentMode);
        transformControls.attach(group);
        applyAxisVisibility();
      }
      return;
    }

    // Multi-selection (> 1): only grouped translate on unlocked items
    resizeHandlesGroup.visible = false;
    const unlockedIds = getUnlockedSelectedIds();
    if (unlockedIds.length === 0) {
      transformControls.detach();
      return;
    }
    if (currentMode !== 'translate') {
      currentMode = 'translate';
      callbacks.onModeChange?.('translate');
    }
    transformControls.setMode('translate');
    positionGroupPivot(unlockedIds);
    transformControls.attach(groupPivot);
    applyAxisVisibility();
  }

  function setSelection(ids: string[]): void {
    const deduped: string[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id) || !sceneManager.getItem(id)) continue;
      seen.add(id);
      deduped.push(id);
    }
    selectedIds = deduped;

    if (selectedIds.length !== 1 && currentMode === 'resize') {
      currentMode = 'translate';
      callbacks.onModeChange?.('translate');
    }

    sceneManager.setSelectedVisuals(selectedIds);
    syncActiveGizmo();
    callbacks.onSelect?.(getSelectedItems());
  }

  function selectItem(id: string | null): void {
    setSelection(id ? [id] : []);
  }

  function setMode(mode: EditorMode): void {
    if (mode === 'resize') {
      if (selectedIds.length !== 1) return;
      const data = sceneManager.getItem(selectedIds[0]);
      if (!data || data.locked) return;
      currentMode = 'resize';
    } else if (mode === 'rotate') {
      if (selectedIds.length > 1) return;
      currentMode = 'rotate';
    } else {
      currentMode = 'translate';
    }
    syncActiveGizmo();
    callbacks.onModeChange?.(currentMode);
  }

  function setEditLayer(layer: PlanItemLayer): void {
    editLayer = layer === 'plan' ? 'plan' : 'furniture';
    setSelection([]);
  }

  function setAllowMoveY(allow: boolean): void {
    allowMoveY = allow;
    applyAxisVisibility();
  }

  function setFollowGround(enabled: boolean): void {
    followGround = enabled;
  }

  function snapSelectedToGround(): number {
    const unlockedIds = getUnlockedSelectedIds();
    if (unlockedIds.length === 0) return 0;
    const excludeSet = new Set(unlockedIds);
    let updatedCount = 0;
    pushUndoSnapshot();
    for (const id of unlockedIds) {
      const data = sceneManager.getItem(id);
      if (!data) continue;
      const supportY = sceneManager.getSupportHeightAt(data.x, data.z, excludeSet);
      if (supportY !== null && Math.abs(data.y - supportY) > 0.001) {
        sceneManager.updateItemTransform(id, { y: supportY });
        updatedCount++;
      }
    }
    if (updatedCount > 0) {
      syncActiveGizmo();
      saveToLocalStorage();
      if (selectedIds.length === 1) {
        const updated = sceneManager.getItem(selectedIds[0]);
        if (updated) callbacks.onItemChanged?.(updated);
      } else {
        callbacks.onSelect?.(getSelectedItems());
      }
    }
    return updatedCount;
  }

  function setSnap(val: string): void {
    snapValue = parseFloat(val) || 0;
    transformControls.setTranslationSnap(snapValue > 0 ? snapValue : null);
    transformControls.setRotationSnap(snapValue > 0 ? THREE.MathUtils.degToRad(15) : null);
  }

  function setGizmoVisible(visible: boolean): void {
    gizmoVisible = visible;
    transformControls.enabled = visible && isEnabled;
    transformControls.getHelper().visible = visible && isEnabled;
    sceneManager.setSelectionHelpersVisible(visible && isEnabled);
    syncActiveGizmo();
  }

  function setEnabled(enabled: boolean): void {
    isEnabled = enabled;
    if (!enabled) {
      setSelection([]);
      setGizmoVisible(false);
    } else {
      gizmoVisible = true;
      transformControls.enabled = true;
      transformControls.getHelper().visible = true;
      sceneManager.setSelectionHelpersVisible(true);
    }
  }

  transformControls.addEventListener('dragging-changed', (event) => {
    const dragging = Boolean(event.value);
    controls.enabled = !dragging;
    if (dragging) {
      isDraggingGizmo = true;
      pushUndoSnapshot();
      dragGroundAttached.clear();
      const selectedSet = new Set(selectedIds);
      for (const id of getUnlockedSelectedIds()) {
        const item = sceneManager.getItem(id);
        if (!item || item.layer !== 'furniture') {
          dragGroundAttached.set(id, false);
          continue;
        }
        const supportY = sceneManager.getSupportHeightAt(item.x, item.z, selectedSet);
        const isOnGround = supportY !== null && Math.abs(item.y - supportY) <= 0.12;
        dragGroundAttached.set(id, isOnGround);
      }
      if (selectedIds.length > 1) {
        groupDragStartPivot.copy(groupPivot.position);
        groupDragStartItems.clear();
        for (const id of getUnlockedSelectedIds()) {
          const item = sceneManager.getItem(id);
          if (item) {
            groupDragStartItems.set(id, { x: item.x, y: item.y, z: item.z });
          }
        }
      }
    } else {
      isDraggingGizmo = false;
      dragGroundAttached.clear();
      justFinishedDrag = true;
      window.setTimeout(() => {
        justFinishedDrag = false;
      }, 120);
      if (selectedIds.length > 1) {
        positionGroupPivot(getUnlockedSelectedIds());
      }
      saveToLocalStorage();
    }
  });

  const _fwd = new THREE.Vector3();
  transformControls.addEventListener('objectChange', () => {
    if (selectedIds.length === 1) {
      const id = selectedIds[0];
      const group = sceneManager.getItemGroup(id);
      const data = sceneManager.getItem(id);
      if (!group || !data) return;
      _fwd.set(0, 0, 1).applyQuaternion(group.quaternion);
      const rotDeg = Math.round(THREE.MathUtils.radToDeg(Math.atan2(_fwd.x, _fwd.z)) * 10) / 10;
      const nextX = round2(group.position.x);
      let nextY = round2(group.position.y);
      const nextZ = round2(group.position.z);
      if (
        currentMode === 'translate' &&
        !allowMoveY &&
        followGround &&
        data.layer === 'furniture' &&
        dragGroundAttached.get(id)
      ) {
        const supportY = sceneManager.getSupportHeightAt(nextX, nextZ, new Set([id]));
        if (supportY !== null) {
          nextY = supportY;
        }
      }
      sceneManager.updateItemTransform(id, {
        x: nextX,
        y: nextY,
        z: nextZ,
        rotY: rotDeg,
      });
      callbacks.onItemChanged?.(data);
      return;
    }

    if (selectedIds.length > 1 && groupDragStartItems.size > 0) {
      const dx = groupPivot.position.x - groupDragStartPivot.x;
      const dy = allowMoveY ? groupPivot.position.y - groupDragStartPivot.y : 0;
      const dz = groupPivot.position.z - groupDragStartPivot.z;
      if (!allowMoveY) {
        groupPivot.position.y = groupDragStartPivot.y;
      }
      const selectedSet = new Set(selectedIds);
      for (const [id, startPos] of groupDragStartItems.entries()) {
        const nextX = round2(startPos.x + dx);
        let nextY = round2(startPos.y + dy);
        const nextZ = round2(startPos.z + dz);
        if (
          currentMode === 'translate' &&
          !allowMoveY &&
          followGround &&
          dragGroundAttached.get(id)
        ) {
          const supportY = sceneManager.getSupportHeightAt(nextX, nextZ, selectedSet);
          if (supportY !== null) {
            nextY = supportY;
          }
        }
        sceneManager.updateItemTransform(id, {
          x: nextX,
          y: nextY,
          z: nextZ,
        });
      }
    }
  });

  // Selection & Resize Handle Raycaster
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const groundHit = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  const planeNormal = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const handleWorldPos = new THREE.Vector3();

  function updatePointerNDC(e: PointerEvent): void {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
  }

  function handlePointerDown(e: PointerEvent): void {
    if (!isEnabled) return;
    pointerDownPos = { x: e.clientX, y: e.clientY };

    if (
      e.button === 0 &&
      currentMode === 'resize' &&
      resizeHandlesGroup.visible &&
      selectedIds.length === 1
    ) {
      updatePointerNDC(e);
      const hits = raycaster.intersectObjects(resizeHandleMeshes, false);
      const hit = hits[0];
      const handleId = hit?.object.userData['resizeHandle'] as ResizeHandleId | undefined;
      if (handleId && hit) {
        const id = selectedIds[0];
        const data = sceneManager.getItem(id);
        if (!data || data.locked) return;

        const dir = getHandleWorldDirection(handleId, data.rotY || 0);
        resizeAxisWorld.set(dir.x, dir.y, dir.z).normalize();
        hit.object.getWorldPosition(handleWorldPos);

        // Build a drag plane containing resizeAxisWorld and facing the camera
        camera.getWorldDirection(camDir);
        tangent.crossVectors(camDir, resizeAxisWorld);
        if (tangent.lengthSq() < 1e-6) {
          tangent.crossVectors(camera.up, resizeAxisWorld);
        }
        planeNormal.crossVectors(resizeAxisWorld, tangent).normalize();
        resizeDragPlane.setFromNormalAndCoplanarPoint(planeNormal, handleWorldPos);

        if (!raycaster.ray.intersectPlane(resizeDragPlane, resizeDragStartPoint)) return;

        activeResizeHandle = handleId;
        resizeTargetId = id;
        resizeStartItem = {
          x: data.x,
          y: data.y,
          z: data.z,
          w: data.w,
          h: data.h,
          d: data.d,
          rotY: data.rotY || 0,
        };
        isDraggingResize = true;
        controls.enabled = false;
        renderer.domElement.style.cursor = 'grabbing';
        pushUndoSnapshot();
        e.stopPropagation();
      }
    }
  }

  function handlePointerMove(e: PointerEvent): void {
    if (!isEnabled) return;

    if (isDraggingResize && activeResizeHandle && resizeTargetId && resizeStartItem) {
      updatePointerNDC(e);
      if (raycaster.ray.intersectPlane(resizeDragPlane, resizePlaneHit)) {
        resizeDeltaVec.subVectors(resizePlaneHit, resizeDragStartPoint);
        const rawDelta = resizeDeltaVec.dot(resizeAxisWorld);
        const step = e.altKey ? 0.01 : 0.05;
        const next = computeUnilateralResize(resizeStartItem, activeResizeHandle, rawDelta, {
          snapStep: step,
          minSize: 0.05,
        });
        sceneManager.rebuildItemMesh(resizeTargetId, {
          x: next.x,
          y: next.y,
          z: next.z,
          w: next.w,
          h: next.h,
          d: next.d,
        });
        const updated = sceneManager.getItem(resizeTargetId);
        if (updated) {
          updateResizeHandles(updated);
          callbacks.onItemChanged?.(updated);
        }
      }
      return;
    }

    if (currentMode === 'resize' && resizeHandlesGroup.visible) {
      updatePointerNDC(e);
      const hits = raycaster.intersectObjects(resizeHandleMeshes, false);
      renderer.domElement.style.cursor = hits.length > 0 ? 'grab' : '';
    } else if (renderer.domElement.style.cursor === 'grab') {
      renderer.domElement.style.cursor = '';
    }

    if (!callbacks.onCursorMove) return;
    updatePointerNDC(e);
    if (raycaster.ray.intersectPlane(groundPlane, groundHit)) {
      callbacks.onCursorMove(groundHit.x, groundHit.z);
    }
  }

  function finishResizeDrag(): void {
    if (!isDraggingResize) return;
    isDraggingResize = false;
    activeResizeHandle = null;
    resizeTargetId = null;
    resizeStartItem = null;
    controls.enabled = true;
    renderer.domElement.style.cursor = '';
    justFinishedDrag = true;
    window.setTimeout(() => {
      justFinishedDrag = false;
    }, 120);
    saveToLocalStorage();
  }

  function handlePointerUp(e: PointerEvent): void {
    if (isDraggingResize) {
      finishResizeDrag();
      return;
    }
    if (!isEnabled || e.button !== 0 || isDraggingGizmo || justFinishedDrag) return;
    const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
    if (moved > 6) return;

    updatePointerNDC(e);
    const hits = raycaster.intersectObjects(sceneManager.getPickableMeshes(editLayer), false);
    const firstId = hits[0]?.object.userData['itemId'];

    if (typeof firstId === 'string') {
      if (e.shiftKey) {
        if (selectedIds.includes(firstId)) {
          setSelection(selectedIds.filter((id) => id !== firstId));
        } else {
          setSelection([...selectedIds, firstId]);
        }
      } else {
        setSelection([firstId]);
      }
    } else if (!e.shiftKey) {
      setSelection([]);
    }
  }

  function handleWindowPointerUp(): void {
    if (isDraggingResize) {
      finishResizeDrag();
    }
  }

  renderer.domElement.addEventListener('pointerdown', handlePointerDown);
  renderer.domElement.addEventListener('pointermove', handlePointerMove);
  renderer.domElement.addEventListener('pointerup', handlePointerUp);
  window.addEventListener('pointerup', handleWindowPointerUp);

  function generateId(): string {
    return `item_${Date.now()}_${seqCounter++}`;
  }

  function addNewItem(data: Omit<PlanItem, 'id'>): PlanItem {
    pushUndoSnapshot();
    const newItem = sceneManager.addItem({ ...data, id: generateId() });
    setSelection([newItem.id]);
    saveToLocalStorage();
    callbacks.onItemsCountChange?.(sceneManager.itemsMap.size);
    return newItem;
  }

  function duplicateSelected(): PlanItem | null {
    if (selectedIds.length !== 1) return null;
    const data = sceneManager.getItem(selectedIds[0]);
    if (!data) return null;
    pushUndoSnapshot();
    const copy = sceneManager.addItem({
      ...data,
      id: generateId(),
      name: `${data.name} (copie)`,
      x: round2(data.x + 0.4),
      z: round2(data.z + 0.4),
      locked: false,
    });
    setSelection([copy.id]);
    saveToLocalStorage();
    callbacks.onItemsCountChange?.(sceneManager.itemsMap.size);
    return copy;
  }

  function deleteSelected(): DeleteSelectedResult {
    if (selectedIds.length === 0) return { deleted: 0, skippedLocked: 0 };
    const toDelete: string[] = [];
    let skippedLocked = 0;

    for (const id of selectedIds) {
      const data = sceneManager.getItem(id);
      if (!data) continue;
      if (data.locked) {
        skippedLocked++;
      } else {
        toDelete.push(id);
      }
    }

    if (toDelete.length === 0) {
      return { deleted: 0, skippedLocked };
    }

    pushUndoSnapshot();
    transformControls.detach();
    for (const id of toDelete) {
      sceneManager.removeItem(id);
    }
    setSelection([]);
    saveToLocalStorage();
    callbacks.onItemsCountChange?.(sceneManager.itemsMap.size);
    return { deleted: toDelete.length, skippedLocked };
  }

  function updateSelectedData(patch: Partial<PlanItem>, rebuildMesh = false): void {
    if (selectedIds.length === 0) return;
    pushUndoSnapshot();

    for (const id of selectedIds) {
      if (rebuildMesh) {
        sceneManager.rebuildItemMesh(id, patch);
      } else {
        sceneManager.updateItemTransform(id, patch);
      }
    }

    syncActiveGizmo();
    saveToLocalStorage();

    if (selectedIds.length === 1) {
      const data = sceneManager.getItem(selectedIds[0]);
      if (data) callbacks.onItemChanged?.(data);
    } else {
      callbacks.onSelect?.(getSelectedItems());
    }
  }

  function undo(): boolean {
    const prevRaw = undoStack.pop();
    if (!prevRaw) return false;
    redoStack.push(JSON.stringify(sceneManager.serializeItems()));
    const prev = JSON.parse(prevRaw) as PlanItem[];
    transformControls.detach();
    sceneManager.clearAndLoadItems(prev);
    setSelection([]);
    saveToLocalStorage();
    notifyHistory();
    callbacks.onItemsCountChange?.(sceneManager.itemsMap.size);
    return true;
  }

  function redo(): boolean {
    const nextRaw = redoStack.pop();
    if (!nextRaw) return false;
    undoStack.push(JSON.stringify(sceneManager.serializeItems()));
    const next = JSON.parse(nextRaw) as PlanItem[];
    transformControls.detach();
    sceneManager.clearAndLoadItems(next);
    setSelection([]);
    saveToLocalStorage();
    notifyHistory();
    callbacks.onItemsCountChange?.(sceneManager.itemsMap.size);
    return true;
  }

  function exportJSON(): void {
    const current = sceneManager.getCurrentPlan();
    const validated = PlanMaisonSchema.parse(current);
    const payload = JSON.stringify(validated, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `plan_maison_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function importJSON(jsonText: string): ImportJSONResult {
    let raw: unknown;
    try {
      raw = JSON.parse(jsonText);
    } catch {
      throw new Error('Syntaxe JSON invalide.');
    }
    const result = parseImportedPlan(raw);
    pushUndoSnapshot();
    transformControls.detach();

    let loadedPlan: PlanMaison;
    if (result.kind === 'full') {
      loadedPlan = result.plan;
      if (callbacks.onPlanLoaded) {
        callbacks.onPlanLoaded(loadedPlan);
      } else {
        setSelection([]);
        sceneManager.loadPlan(loadedPlan, true);
        saveToLocalStorage();
        callbacks.onItemsCountChange?.(sceneManager.itemsMap.size);
      }
      return { kind: 'full', plan: loadedPlan };
    }

    const hasPlan = result.items.some((it) => it.layer === 'plan');
    if (hasPlan) {
      sceneManager.clearAndLoadItems(result.items);
    } else {
      const currentPlanItems = sceneManager.serializeItems().filter((it) => it.layer === 'plan');
      sceneManager.clearAndLoadItems([...currentPlanItems, ...result.items]);
    }
    loadedPlan = sceneManager.getCurrentPlan();
    setSelection([]);
    saveToLocalStorage();
    callbacks.onItemsCountChange?.(sceneManager.itemsMap.size);
    return { kind: 'legacy', plan: loadedPlan };
  }

  function handleKeyDown(e: KeyboardEvent): void {
    if (!isEnabled) return;
    const tag = (document.activeElement?.tagName ?? '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    const key = e.key.toLowerCase();

    if ((e.ctrlKey || e.metaKey) && key === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if ((e.ctrlKey || e.metaKey) && key === 'y') {
      e.preventDefault();
      redo();
    } else if ((e.ctrlKey || e.metaKey) && key === 'd') {
      e.preventDefault();
      duplicateSelected();
    } else if (!e.ctrlKey && !e.metaKey && !e.altKey && key === 'g') {
      setMode('translate');
    } else if (!e.ctrlKey && !e.metaKey && !e.altKey && key === 'r') {
      setMode('rotate');
    } else if (
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      key === 's' &&
      !sceneManager.getState().eyeLevelMode &&
      selectedIds.length === 1
    ) {
      const data = sceneManager.getItem(selectedIds[0]);
      if (data && !data.locked) {
        setMode('resize');
      }
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (selectedIds.length > 0) {
        e.preventDefault();
        deleteSelected();
      }
    } else if (e.key === 'Escape') {
      setSelection([]);
    }
  }

  window.addEventListener('keydown', handleKeyDown);

  function dispose(): void {
    isEnabled = false;
    setSelection([]);
    transformControls.detach();
    scene.remove(transformControls.getHelper());
    transformControls.dispose();
    scene.remove(groupPivot);
    scene.remove(resizeHandlesGroup);
    handleGeometry.dispose();
    for (const mat of handleMaterials) {
      mat.dispose();
    }
    renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
    renderer.domElement.removeEventListener('pointermove', handlePointerMove);
    renderer.domElement.removeEventListener('pointerup', handlePointerUp);
    window.removeEventListener('pointerup', handleWindowPointerUp);
    window.removeEventListener('keydown', handleKeyDown);
  }

  return {
    transformControls,
    selectItem,
    setSelection,
    getSelectedId: () => (selectedIds.length === 1 ? selectedIds[0] : null),
    getSelectedIds: () => [...selectedIds],
    setEditLayer,
    getEditLayer: () => editLayer,
    setMode,
    setAllowMoveY,
    setFollowGround,
    snapSelectedToGround,
    setSnap,
    setGizmoVisible,
    setEnabled,
    addNewItem,
    duplicateSelected,
    deleteSelected,
    updateSelectedData,
    undo,
    redo,
    exportJSON,
    importJSON,
    loadFromLocalStorage,
    saveToLocalStorage,
    dispose,
  };
}
