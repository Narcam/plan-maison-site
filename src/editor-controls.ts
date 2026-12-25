// =========================================================================
// Editor Controls: TransformControls Gizmo, Selection Raycaster,
// Snap-to-Grid, Undo/Redo History, LocalStorage Persistence & Zod JSON I/O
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
import type { SceneManager } from './scene-manager.ts';

const STORAGE_KEY = 'plan_maison_modulable_v9';
const MAX_HISTORY = 50;

export interface EditorCallbacks {
  onSelect?: (item: PlanItem | null) => void;
  onItemChanged?: (item: PlanItem) => void;
  onModeChange?: (mode: 'translate' | 'rotate') => void;
  onHistoryChange?: (canUndo: boolean, canRedo: boolean) => void;
  onItemsCountChange?: (count: number) => void;
  onCursorMove?: (x: number, z: number) => void;
  onPlanLoaded?: (plan: PlanMaison) => void;
}

export interface ImportJSONResult {
  kind: 'full' | 'legacy';
  plan: PlanMaison;
}

export interface EditorControls {
  transformControls: TransformControls;
  selectItem: (id: string | null) => void;
  getSelectedId: () => string | null;
  setEditLayer: (layer: PlanItemLayer) => void;
  getEditLayer: () => PlanItemLayer;
  setMode: (mode: 'translate' | 'rotate') => void;
  setAllowMoveY: (allow: boolean) => void;
  setSnap: (val: string) => void;
  setGizmoVisible: (visible: boolean) => void;
  setEnabled: (enabled: boolean) => void;
  addNewItem: (data: Omit<PlanItem, 'id'>) => PlanItem;
  duplicateSelected: () => PlanItem | null;
  deleteSelected: () => boolean;
  updateSelectedData: (patch: Partial<PlanItem>, rebuildMesh?: boolean) => void;
  undo: () => boolean;
  redo: () => boolean;
  exportJSON: () => void;
  importJSON: (jsonText: string) => ImportJSONResult;
  loadFromLocalStorage: () => PlanMaison | null;
  saveToLocalStorage: () => void;
  dispose: () => void;
}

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

  let selectedId: string | null = null;
  let editLayer: PlanItemLayer = 'furniture';
  let currentMode: 'translate' | 'rotate' = 'translate';
  let allowMoveY = false;
  let snapValue = 0.05;
  let isEnabled = true;
  let isDraggingGizmo = false;
  let pointerDownPos = { x: 0, y: 0 };
  let justFinishedDrag = false;

  const undoStack: string[] = [];
  const redoStack: string[] = [];
  let seqCounter = 1000;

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
    if (currentMode === 'translate') {
      transformControls.showX = true;
      transformControls.showY = allowMoveY;
      transformControls.showZ = true;
    } else {
      transformControls.showX = false;
      transformControls.showY = true;
      transformControls.showZ = false;
    }
  }

  function setMode(mode: 'translate' | 'rotate'): void {
    currentMode = mode === 'rotate' ? 'rotate' : 'translate';
    transformControls.setMode(currentMode);
    applyAxisVisibility();
    callbacks.onModeChange?.(currentMode);
  }

  function setEditLayer(layer: PlanItemLayer): void {
    editLayer = layer === 'plan' ? 'plan' : 'furniture';
    selectItem(null);
  }

  function setAllowMoveY(allow: boolean): void {
    allowMoveY = allow;
    applyAxisVisibility();
  }

  function setSnap(val: string): void {
    snapValue = parseFloat(val) || 0;
    transformControls.setTranslationSnap(snapValue > 0 ? snapValue : null);
    transformControls.setRotationSnap(snapValue > 0 ? THREE.MathUtils.degToRad(15) : null);
  }

  function selectItem(id: string | null): void {
    selectedId = id;
    sceneManager.setSelectedVisual(id);
    if (!id) {
      transformControls.detach();
      callbacks.onSelect?.(null);
      return;
    }
    const data = sceneManager.getItem(id);
    const group = sceneManager.getItemGroup(id);
    if (!data || !group) {
      transformControls.detach();
      callbacks.onSelect?.(null);
      return;
    }
    if (data.locked) {
      transformControls.detach();
    } else {
      transformControls.attach(group);
      applyAxisVisibility();
    }
    callbacks.onSelect?.(data);
  }

  function setGizmoVisible(visible: boolean): void {
    transformControls.enabled = visible && isEnabled;
    transformControls.getHelper().visible = visible && isEnabled;
    if (!visible) {
      sceneManager.selectionHelper.visible = false;
    } else if (selectedId && isEnabled) {
      sceneManager.setSelectedVisual(selectedId);
    }
  }

  function setEnabled(enabled: boolean): void {
    isEnabled = enabled;
    if (!enabled) {
      selectItem(null);
      setGizmoVisible(false);
    } else {
      transformControls.enabled = true;
      transformControls.getHelper().visible = true;
    }
  }

  transformControls.addEventListener('dragging-changed', (event) => {
    const dragging = Boolean(event.value);
    controls.enabled = !dragging;
    if (dragging) {
      isDraggingGizmo = true;
      pushUndoSnapshot();
    } else {
      isDraggingGizmo = false;
      justFinishedDrag = true;
      window.setTimeout(() => {
        justFinishedDrag = false;
      }, 120);
      saveToLocalStorage();
    }
  });

  const _fwd = new THREE.Vector3();
  transformControls.addEventListener('objectChange', () => {
    if (!selectedId) return;
    const group = sceneManager.getItemGroup(selectedId);
    const data = sceneManager.getItem(selectedId);
    if (!group || !data) return;
    const round = (v: number): number => Math.round(v * 100) / 100;
    _fwd.set(0, 0, 1).applyQuaternion(group.quaternion);
    const rotDeg = Math.round(THREE.MathUtils.radToDeg(Math.atan2(_fwd.x, _fwd.z)) * 10) / 10;
    sceneManager.updateItemTransform(selectedId, {
      x: round(group.position.x),
      y: round(group.position.y),
      z: round(group.position.z),
      rotY: rotDeg,
    });
    callbacks.onItemChanged?.(data);
  });

  // Selection Raycaster
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const groundHit = new THREE.Vector3();

  function handlePointerDown(e: PointerEvent): void {
    if (!isEnabled) return;
    pointerDownPos = { x: e.clientX, y: e.clientY };
  }

  function handlePointerMove(e: PointerEvent): void {
    if (!isEnabled || !callbacks.onCursorMove) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    if (raycaster.ray.intersectPlane(groundPlane, groundHit)) {
      callbacks.onCursorMove(groundHit.x, groundHit.z);
    }
  }

  function handlePointerUp(e: PointerEvent): void {
    if (!isEnabled || e.button !== 0 || isDraggingGizmo || justFinishedDrag) return;
    const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
    if (moved > 6) return;

    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);

    const hits = raycaster.intersectObjects(sceneManager.getPickableMeshes(editLayer), false);
    const firstId = hits[0]?.object.userData['itemId'];
    if (typeof firstId === 'string') {
      selectItem(firstId);
    } else {
      selectItem(null);
    }
  }

  renderer.domElement.addEventListener('pointerdown', handlePointerDown);
  renderer.domElement.addEventListener('pointermove', handlePointerMove);
  renderer.domElement.addEventListener('pointerup', handlePointerUp);

  function generateId(): string {
    return `item_${Date.now()}_${seqCounter++}`;
  }

  function addNewItem(data: Omit<PlanItem, 'id'>): PlanItem {
    pushUndoSnapshot();
    const newItem = sceneManager.addItem({ ...data, id: generateId() });
    selectItem(newItem.id);
    saveToLocalStorage();
    callbacks.onItemsCountChange?.(sceneManager.itemsMap.size);
    return newItem;
  }

  function duplicateSelected(): PlanItem | null {
    if (!selectedId) return null;
    const data = sceneManager.getItem(selectedId);
    if (!data) return null;
    pushUndoSnapshot();
    const copy = sceneManager.addItem({
      ...data,
      id: generateId(),
      name: `${data.name} (copie)`,
      x: Math.round((data.x + 0.4) * 100) / 100,
      z: Math.round((data.z + 0.4) * 100) / 100,
      locked: false,
    });
    selectItem(copy.id);
    saveToLocalStorage();
    callbacks.onItemsCountChange?.(sceneManager.itemsMap.size);
    return copy;
  }

  function deleteSelected(): boolean {
    if (!selectedId) return false;
    const data = sceneManager.getItem(selectedId);
    if (!data || data.locked) return false;
    pushUndoSnapshot();
    transformControls.detach();
    sceneManager.removeItem(selectedId);
    selectedId = null;
    callbacks.onSelect?.(null);
    saveToLocalStorage();
    callbacks.onItemsCountChange?.(sceneManager.itemsMap.size);
    return true;
  }

  function updateSelectedData(patch: Partial<PlanItem>, rebuildMesh = false): void {
    if (!selectedId) return;
    pushUndoSnapshot();
    if (rebuildMesh) {
      sceneManager.rebuildItemMesh(selectedId, patch);
    } else {
      sceneManager.updateItemTransform(selectedId, patch);
    }
    const data = sceneManager.getItem(selectedId);
    const group = sceneManager.getItemGroup(selectedId);
    if (!data) return;
    if (data.locked) {
      transformControls.detach();
    } else if (group) {
      transformControls.attach(group);
      applyAxisVisibility();
    }
    saveToLocalStorage();
    callbacks.onItemChanged?.(data);
  }

  function undo(): boolean {
    const prevRaw = undoStack.pop();
    if (!prevRaw) return false;
    redoStack.push(JSON.stringify(sceneManager.serializeItems()));
    const prev = JSON.parse(prevRaw) as PlanItem[];
    transformControls.detach();
    sceneManager.clearAndLoadItems(prev);
    selectItem(null);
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
    selectItem(null);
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
        selectItem(null);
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
    selectItem(null);
    saveToLocalStorage();
    callbacks.onItemsCountChange?.(sceneManager.itemsMap.size);
    return { kind: 'legacy', plan: loadedPlan };
  }

  function handleKeyDown(e: KeyboardEvent): void {
    if (!isEnabled) return;
    const tag = (document.activeElement?.tagName ?? '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      duplicateSelected();
    } else if (e.key.toLowerCase() === 'g') {
      setMode('translate');
    } else if (e.key.toLowerCase() === 'r') {
      setMode('rotate');
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (selectedId) {
        e.preventDefault();
        deleteSelected();
      }
    } else if (e.key === 'Escape') {
      selectItem(null);
    }
  }

  window.addEventListener('keydown', handleKeyDown);

  function dispose(): void {
    isEnabled = false;
    selectItem(null);
    transformControls.detach();
    scene.remove(transformControls.getHelper());
    transformControls.dispose();
    renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
    renderer.domElement.removeEventListener('pointermove', handlePointerMove);
    renderer.domElement.removeEventListener('pointerup', handlePointerUp);
    window.removeEventListener('keydown', handleKeyDown);
  }

  return {
    transformControls,
    selectItem,
    getSelectedId: () => selectedId,
    setEditLayer,
    getEditLayer: () => editLayer,
    setMode,
    setAllowMoveY,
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
