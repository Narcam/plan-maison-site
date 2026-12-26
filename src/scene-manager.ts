// =========================================================================
// Three.js Scene Manager: Renderer, Cameras, Lights, Editable Items,
// Selection Box, Clay Mode, Eye-Level Walk Mode & Projected Labels
// =========================================================================
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { CameraPreset, PlanItem, PlanMaison, PlanRoom } from './contracts/planSchema.ts';
import { MAT, getMaterial, getColorLabel } from './materials.ts';
import { CATALOG } from './catalog.ts';
import { buildHouseStructure, type HouseStructure } from './structure.ts';

export interface SceneItemEntry {
  data: PlanItem;
  group: THREE.Group;
  labelEl: HTMLDivElement;
}

export interface VisibleFrustumItem extends PlanItem {
  colorLabel: string;
  hPos: string;
  hPosEn: string;
  dist: number;
}

export interface SceneStateSnapshot {
  isFullWalls: boolean;
  showRear: boolean;
  showCeiling: boolean;
  showLabels: boolean;
  showItemLabels: boolean;
  clayMode: boolean;
  eyeLevelMode: boolean;
}

export const GROUND_SUPPORT_TYPES = new Set<string>([
  'sol_exterieur',
  'sol_carrelage_60',
  'zone_pelouse',
  'zone_parking',
  'talus_pente',
  'garden_lawn',
  'garden_slab',
  'stairs_wood',
  'stairs_terracotta',
  'stairs_concrete',
  'escalier_terrasse_inverse',
  'escalier_parpaing',
  'escalier_exterieur_dalle',
  'caillebotis_bois',
]);

/**
 * Computes the CSS clockwise rotation (in degrees) for the N/E/S/O compass dial
 * given the camera's forward vector and up vector on the horizontal (X, Z) plane.
 * Mapping: North = -X, East = -Z, South = +X, West = +Z (clockwise N -> E -> S -> O).
 */
export function computeCompassRotationDeg(
  dirX: number,
  dirZ: number,
  upX: number,
  upZ: number
): number {
  const horizLen = Math.hypot(dirX, dirZ);
  const hx = horizLen >= 0.05 ? dirX : upX;
  const hz = horizLen >= 0.05 ? dirZ : upZ;
  if (Math.hypot(hx, hz) < 1e-6) return 0;
  // Screen-up component of North (-1, 0, 0) is -hx; screen-right is +hz.
  const deg = THREE.MathUtils.radToDeg(Math.atan2(hz, -hx));
  // Normalize to (-180, 180] and avoid -0
  if (deg === -180) return 180;
  return deg === 0 ? 0 : deg;
}

export interface RoomLabelRenameResult {
  changed: boolean;
  oldLabel: string;
  newLabel: string;
}

/**
 * Pure helper to rename a room label by ID in place.
 * Rejects unknown IDs and empty/whitespace-only labels.
 */
export function renameRoomLabelInList(
  rooms: PlanRoom[],
  roomId: string,
  nextLabel: string
): RoomLabelRenameResult {
  const trimmed = nextLabel.trim();
  const room = rooms.find((r) => r.id === roomId);
  if (!room || !trimmed) {
    return { changed: false, oldLabel: room?.label ?? '', newLabel: room?.label ?? '' };
  }
  const oldLabel = room.label;
  if (oldLabel === trimmed) {
    return { changed: false, oldLabel, newLabel: trimmed };
  }
  room.label = trimmed;
  return { changed: true, oldLabel, newLabel: trimmed };
}

/**
 * Pure idempotent migration converting legacy static corridor mirror slabs
 * (corridor_mirror_frame / corridor_mirror_glass) into an editable furniture item.
 */
export function migrateLegacyCorridorMirror(plan: PlanMaison): PlanMaison {
  const mirrorSlabIds = new Set(['corridor_mirror_frame', 'corridor_mirror_glass']);
  const legacySlabs = plan.structure.slabs.filter((s) => s.id && mirrorSlabIds.has(s.id));
  if (legacySlabs.length === 0) return plan;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const s of legacySlabs) {
    minX = Math.min(minX, s.x1, s.x2);
    maxX = Math.max(maxX, s.x1, s.x2);
    minY = Math.min(minY, s.y1, s.y2);
    maxY = Math.max(maxY, s.y1, s.y2);
    minZ = Math.min(minZ, s.z1, s.z2);
    maxZ = Math.max(maxZ, s.z1, s.z2);
  }

  const remainingSlabs = plan.structure.slabs.filter((s) => !s.id || !mirrorSlabIds.has(s.id));
  const alreadyMigrated = plan.items.some(
    (it) => it.id === 'item_corridor_mirror' || it.type === 'miroir_couloir'
  );

  const frameSlab = legacySlabs.find((s) => s.id === 'corridor_mirror_frame');
  const glassSlab = legacySlabs.find((s) => s.id === 'corridor_mirror_glass');
  const refSlab = frameSlab ?? glassSlab ?? legacySlabs[0];

  const nextItems = alreadyMigrated
    ? plan.items
    : [
        ...plan.items,
        {
          id: 'item_corridor_mirror',
          layer: 'furniture' as const,
          type: 'miroir_couloir',
          name: 'Miroir du couloir',
          zone: 'Couloir',
          x: Math.round(((minX + maxX) / 2) * 100) / 100,
          y: Math.round(minY * 100) / 100,
          z: Math.round(((minZ + maxZ) / 2) * 100) / 100,
          rotY: 0,
          w: Math.round(Math.max(0.05, maxX - minX) * 100) / 100,
          h: Math.round(Math.max(0.05, maxY - minY) * 100) / 100,
          d: Math.round(Math.max(0.05, maxZ - minZ) * 100) / 100,
          color: frameSlab?.material || 'blackMetal',
          locked: false,
          isRear: refSlab.group === 'rear',
        },
      ];

  return {
    ...plan,
    structure: {
      ...plan.structure,
      slabs: remainingSlabs,
    },
    items: nextItems,
  };
}

export interface SceneManager {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  orthoCamera: THREE.OrthographicCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  structure: HouseStructure;
  itemsMap: Map<string, SceneItemEntry>;
  loadPlan: (plan: PlanMaison, resetCamera?: boolean) => void;
  getCurrentPlan: () => PlanMaison;
  getCameraPresets: () => CameraPreset[];
  getRooms: () => PlanRoom[];
  updateRoomLabel: (roomId: string, label: string) => boolean;
  addItem: (data: PlanItem) => PlanItem;
  updateItemTransform: (id: string, patch: Partial<PlanItem>) => void;
  rebuildItemMesh: (id: string, patch: Partial<PlanItem>) => void;
  removeItem: (id: string) => void;
  clearAndLoadItems: (itemsList: PlanItem[]) => void;
  serializeItems: () => PlanItem[];
  getItem: (id: string | null) => PlanItem | null;
  getItemGroup: (id: string | null) => THREE.Group | null;
  setSelectedVisual: (id: string | null) => void;
  setSelectedVisuals: (ids: string[]) => void;
  setSelectionHelpersVisible: (visible: boolean) => void;
  refreshSelectionBox: () => void;
  getPickableMeshes: (layerFilter?: 'plan' | 'furniture' | null) => THREE.Mesh[];
  setWallMode: (full: boolean) => void;
  setRearVisible: (visible: boolean) => void;
  setCeilingVisible: (visible: boolean) => void;
  setGridVisible: (visible: boolean) => void;
  setLabelsVisible: (visible: boolean) => void;
  setItemLabelsVisible: (visible: boolean) => void;
  setKeyboardWalkEnabled: (enabled: boolean) => void;
  setClayMode: (enable: boolean) => void;
  goToPreset: (presetId: string) => void;
  setEyeLevelMode: (enabled: boolean) => void;
  recenterCamera: () => void;
  getSupportHeightAt: (x: number, z: number, excludeIds?: Set<string>) => number | null;
  getCompassRotationDeg: () => number;
  getViewportCenterPoint: () => { x: number; y: number; z: number; zone: string; isRear: boolean };
  getVisibleItemsInFrustum: (viewMode?: string) => VisibleFrustumItem[];
  getState: () => SceneStateSnapshot;
  renderOnce: (cam?: THREE.Camera) => void;
  startLoop: (onTick?: () => void) => void;
}

interface RoomLabelRef {
  id: string;
  el: HTMLDivElement;
  pos: THREE.Vector3;
  rear: boolean;
}

interface CameraAnimation {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  t: number;
}

function getOriginalMaterial(mesh: THREE.Mesh): THREE.Material | THREE.Material[] | null {
  const mat = mesh.userData['_origMat'];
  if (mat instanceof THREE.Material || Array.isArray(mat)) {
    return mat;
  }
  return null;
}

function applyClayToMeshTree(root: THREE.Object3D, enable: boolean): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    if (enable) {
      if (!getOriginalMaterial(obj)) {
        obj.userData['_origMat'] = obj.material;
      }
      obj.material = MAT.clayNeutral;
    } else {
      const orig = getOriginalMaterial(obj);
      if (orig) {
        obj.material = orig;
        delete obj.userData['_origMat'];
      }
    }
  });
}

export interface SceneManagerOptions {
  readOnly?: boolean;
}

export function createSceneManager(
  container: HTMLElement,
  labelsLayer: HTMLElement,
  initialPlan: PlanMaison,
  options: SceneManagerOptions = {}
): SceneManager {
  const isReadOnly = options.readOnly === true;
  let activePlan: PlanMaison = migrateLegacyCorridorMirror(structuredClone(initialPlan));
  let activeRooms: PlanRoom[] = activePlan.rooms;
  let activePresets: CameraPreset[] = activePlan.cameraPresets;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdce8f2);
  scene.fog = new THREE.Fog(0xdce8f2, 42, 95);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.3, 180);
  const orthoCamera = new THREE.OrthographicCamera(-12, 12, 12, -12, 0.1, 100);
  orthoCamera.up.set(0, 0, -1);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.minDistance = 0.4;
  controls.maxDistance = 48;
  controls.screenSpacePanning = false;
  controls.mouseButtons = {
    LEFT: THREE.MOUSE.ROTATE,
    MIDDLE: THREE.MOUSE.PAN,
    RIGHT: THREE.MOUSE.PAN,
  };
  controls.touches = {
    ONE: THREE.TOUCH.ROTATE,
    TWO: THREE.TOUCH.DOLLY_PAN,
  };

  function applyNavigationMode(is2D: boolean): void {
    if (is2D) {
      controls.enableRotate = false;
      controls.touches = {
        ONE: THREE.TOUCH.PAN,
        TWO: THREE.TOUCH.DOLLY_PAN,
      };
      controls.mouseButtons = {
        LEFT: THREE.MOUSE.PAN,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: THREE.MOUSE.PAN,
      };
    } else {
      controls.enableRotate = true;
      controls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      };
      controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.PAN,
        RIGHT: THREE.MOUSE.PAN,
      };
    }
  }

  // Lighting
  const hemiLight = new THREE.HemisphereLight(0xf6faff, 0x9aa68f, 0.9);
  hemiLight.position.set(5, 22, 0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff7e8, 1.32);
  sunLight.position.set(16, 25, 18);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 70;
  const sd = 24;
  sunLight.shadow.camera.left = -sd;
  sunLight.shadow.camera.right = sd;
  sunLight.shadow.camera.top = sd;
  sunLight.shadow.camera.bottom = -sd;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.35);
  fillLight.position.set(-14, 12, -16);
  scene.add(fillLight);

  // Build data-driven house structure
  const structure = buildHouseStructure(scene, activePlan.structure);

  // Editable items container
  const itemsRoot = new THREE.Group();
  scene.add(itemsRoot);

  const itemsMap = new Map<string, SceneItemEntry>();
  const roomLabelEls: RoomLabelRef[] = [];

  // Selection BoxHelpers (supports single and multi-selection)
  const selectionHelpersGroup = new THREE.Group();
  scene.add(selectionHelpersGroup);
  const selectionHelpers = new Map<string, THREE.BoxHelper>();
  const selectedIds = new Set<string>();
  let selectionHelpersVisible = true;
  let showLabels = false;
  let showItemLabels = false;
  let keyboardWalkEnabled = !isReadOnly;
  let isFullWalls = false;
  let showRear = true;
  let showCeiling = false;
  let clayMode = false;
  let eyeLevelMode = false;
  let camAnim: CameraAnimation | null = null;

  function syncLabelsLayerDisplay(): void {
    labelsLayer.style.display = showLabels || showItemLabels || selectedIds.size > 0 ? 'block' : 'none';
  }

  function clearSelectionHelpers(): void {
    for (const helper of selectionHelpers.values()) {
      selectionHelpersGroup.remove(helper);
      helper.dispose();
    }
    selectionHelpers.clear();
  }

  function rebuildRoomLabels(rooms: PlanRoom[]): void {
    for (const ref of roomLabelEls) {
      ref.el.remove();
    }
    roomLabelEls.length = 0;
    for (const r of rooms) {
      const el = document.createElement('div');
      el.className = 'label-badge label-room';
      el.textContent = r.label;
      el.style.opacity = '0';
      labelsLayer.appendChild(el);
      roomLabelEls.push({
        id: r.id,
        el,
        pos: new THREE.Vector3(r.x, r.y, r.z),
        rear: r.isRear,
      });
    }
  }

  function buildItemGroup(data: PlanItem): THREE.Group {
    const def = CATALOG[data.type] ?? CATALOG['custom_box'];
    const primaryMat = getMaterial(data.color || def.defaultColor);
    const group = def.buildMesh(data.w, data.h, data.d, primaryMat, MAT, data, isFullWalls);
    group.name = data.id;
    group.userData['itemId'] = data.id;
    group.position.set(data.x, data.y, data.z);
    group.rotation.order = 'YXZ';
    group.rotation.set(0, THREE.MathUtils.degToRad(data.rotY || 0), 0, 'YXZ');
    group.visible = data.isRear ? showRear : true;
    group.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.userData['itemId'] = data.id;
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    if (clayMode) applyClayToMeshTree(group, true);
    return group;
  }

  function addItem(data: PlanItem): PlanItem {
    if (itemsMap.has(data.id)) removeItem(data.id);
    const copy: PlanItem = { ...data };
    const group = buildItemGroup(copy);
    itemsRoot.add(group);

    const labelEl = document.createElement('div');
    labelEl.className = 'label-badge label-item';
    labelEl.textContent = copy.name;
    labelEl.style.opacity = '0';
    labelsLayer.appendChild(labelEl);

    itemsMap.set(copy.id, { data: copy, group, labelEl });
    return copy;
  }

  function updateItemTransform(id: string, patch: Partial<PlanItem>): void {
    const entry = itemsMap.get(id);
    if (!entry) return;
    Object.assign(entry.data, patch);
    entry.group.position.set(entry.data.x, entry.data.y, entry.data.z);
    entry.group.rotation.order = 'YXZ';
    entry.group.rotation.set(0, THREE.MathUtils.degToRad(entry.data.rotY || 0), 0, 'YXZ');
    entry.group.visible = entry.data.isRear ? showRear : true;
    entry.labelEl.textContent = entry.data.name;
    const helper = selectionHelpers.get(id);
    if (helper) {
      helper.setFromObject(entry.group);
    }
  }

  function rebuildItemMesh(id: string, patch: Partial<PlanItem>): void {
    const entry = itemsMap.get(id);
    if (!entry) return;
    Object.assign(entry.data, patch);
    itemsRoot.remove(entry.group);
    const newGroup = buildItemGroup(entry.data);
    itemsRoot.add(newGroup);
    entry.group = newGroup;
    entry.labelEl.textContent = entry.data.name;
    const helper = selectionHelpers.get(id);
    if (helper) {
      helper.setFromObject(newGroup);
    }
  }

  function removeItem(id: string): void {
    const entry = itemsMap.get(id);
    if (!entry) return;
    itemsRoot.remove(entry.group);
    entry.labelEl.remove();
    itemsMap.delete(id);
    if (selectedIds.delete(id)) {
      const helper = selectionHelpers.get(id);
      if (helper) {
        selectionHelpersGroup.remove(helper);
        helper.dispose();
        selectionHelpers.delete(id);
      }
      selectionHelpersGroup.visible = selectionHelpersVisible && selectedIds.size > 0;
    }
  }

  function clearAndLoadItems(itemsList: PlanItem[]): void {
    for (const id of Array.from(itemsMap.keys())) {
      removeItem(id);
    }
    for (const d of itemsList) {
      addItem(d);
    }
  }

  function serializeItems(): PlanItem[] {
    return Array.from(itemsMap.values()).map((e) => ({ ...e.data }));
  }

  function getItem(id: string | null): PlanItem | null {
    if (!id) return null;
    const e = itemsMap.get(id);
    return e ? e.data : null;
  }

  function getItemGroup(id: string | null): THREE.Group | null {
    if (!id) return null;
    const e = itemsMap.get(id);
    return e ? e.group : null;
  }

  function applyCameraPresetImmediate(preset: CameraPreset): void {
    camAnim = null;
    camera.position.set(preset.pos[0], preset.pos[1], preset.pos[2]);
    controls.target.set(preset.target[0], preset.target[1], preset.target[2]);
    controls.update();
  }

  function loadPlan(plan: PlanMaison, resetCamera = true): void {
    activePlan = migrateLegacyCorridorMirror(structuredClone(plan));
    activeRooms = activePlan.rooms;
    activePresets = activePlan.cameraPresets;

    structure.rebuild(activePlan.structure);
    structure.fullOnlyGroup.visible = isFullWalls;
    structure.fullOnlyRearGroup.visible = isFullWalls && showRear;
    structure.ceilingGroup.visible = showCeiling;
    structure.rearHouseGroup.visible = showRear;

    rebuildRoomLabels(activeRooms);
    clearAndLoadItems(activePlan.items);

    if (clayMode) {
      [
        structure.staticFloorsGroup,
        structure.fullOnlyGroup,
        structure.fullOnlyRearGroup,
        structure.rearHouseGroup,
        structure.ceilingGroup,
        structure.terraceGardenGroup,
        itemsRoot,
      ].forEach((grp) => applyClayToMeshTree(grp, true));
    }

    const { grid } = activePlan.structure;
    const centerX = (grid.minX + grid.maxX) / 2;
    const centerZ = (grid.minZ + grid.maxZ) / 2;
    orthoCamera.position.set(centerX, 38, centerZ);
    orthoCamera.lookAt(centerX, 0, centerZ);

    if (resetCamera && activePresets.length > 0) {
      if (eyeLevelMode) {
        setEyeLevelMode(false);
      }
      const initial = activePresets.find((p) => p.id === 'global') ?? activePresets[0];
      applyNavigationMode(initial.id === 'top2d');
      applyCameraPresetImmediate(initial);
    }
    syncLabelsLayerDisplay();
    updateLabels();
  }

  function getCurrentPlan(): PlanMaison {
    return {
      ...structuredClone(activePlan),
      metadata: {
        ...activePlan.metadata,
        updatedAt: new Date().toISOString(),
      },
      items: serializeItems(),
    };
  }

  function getRooms(): PlanRoom[] {
    return activeRooms.map((r) => ({ ...r }));
  }

  function updateRoomLabel(roomId: string, label: string): boolean {
    const res = renameRoomLabelInList(activeRooms, roomId, label);
    if (!res.changed) return false;
    const ref = roomLabelEls.find((r) => r.id === roomId);
    if (ref) {
      ref.el.textContent = res.newLabel;
    }
    for (const entry of itemsMap.values()) {
      if (entry.data.zone === res.oldLabel) {
        entry.data.zone = res.newLabel;
      }
    }
    updateLabels();
    return true;
  }

  function setSelectedVisuals(ids: string[]): void {
    for (const prevId of selectedIds) {
      itemsMap.get(prevId)?.labelEl.classList.remove('selected');
    }
    selectedIds.clear();
    clearSelectionHelpers();

    for (const id of ids) {
      const entry = itemsMap.get(id);
      if (!entry || selectedIds.has(id)) continue;
      selectedIds.add(id);
      const helper = new THREE.BoxHelper(entry.group, 0xf59e0b);
      selectionHelpersGroup.add(helper);
      selectionHelpers.set(id, helper);
      entry.labelEl.classList.add('selected');
    }
    selectionHelpersGroup.visible = selectionHelpersVisible && selectedIds.size > 0;
    syncLabelsLayerDisplay();
    updateLabels();
  }

  function setSelectedVisual(id: string | null): void {
    setSelectedVisuals(id ? [id] : []);
  }

  function setSelectionHelpersVisible(visible: boolean): void {
    selectionHelpersVisible = visible;
    selectionHelpersGroup.visible = visible && selectedIds.size > 0;
  }

  function refreshSelectionBox(): void {
    for (const [id, helper] of selectionHelpers.entries()) {
      const entry = itemsMap.get(id);
      if (entry) {
        helper.setFromObject(entry.group);
        helper.update();
      }
    }
  }

  function getPickableMeshes(layerFilter: 'plan' | 'furniture' | null = null): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    for (const entry of itemsMap.values()) {
      if (!entry.group.visible) continue;
      if (layerFilter && entry.data.layer !== layerFilter) continue;
      entry.group.traverse((child) => {
        if (child instanceof THREE.Mesh) meshes.push(child);
      });
    }
    return meshes;
  }

  function setWallMode(full: boolean): void {
    isFullWalls = full;
    structure.fullOnlyGroup.visible = full;
    structure.fullOnlyRearGroup.visible = full && showRear;
    for (const entry of itemsMap.values()) {
      const def = CATALOG[entry.data.type];
      if (def?.respectsWallCut) {
        rebuildItemMesh(entry.data.id, {});
      }
    }
  }

  function setRearVisible(visible: boolean): void {
    showRear = visible;
    structure.rearHouseGroup.visible = visible;
    structure.fullOnlyRearGroup.visible = isFullWalls && visible;
    for (const entry of itemsMap.values()) {
      if (entry.data.isRear) entry.group.visible = visible;
    }
  }

  function setCeilingVisible(visible: boolean): void {
    showCeiling = visible;
    structure.ceilingGroup.visible = visible;
  }

  function setGridVisible(visible: boolean): void {
    structure.grid50Group.visible = visible;
  }

  function setLabelsVisible(visible: boolean): void {
    showLabels = visible;
    syncLabelsLayerDisplay();
    updateLabels();
  }

  function setItemLabelsVisible(visible: boolean): void {
    showItemLabels = visible;
    syncLabelsLayerDisplay();
    updateLabels();
  }

  function setKeyboardWalkEnabled(enabled: boolean): void {
    keyboardWalkEnabled = enabled;
    if (!enabled) {
      pressedKeys.clear();
    }
  }

  function setClayMode(enable: boolean): void {
    clayMode = enable;
    [
      structure.staticFloorsGroup,
      structure.fullOnlyGroup,
      structure.fullOnlyRearGroup,
      structure.rearHouseGroup,
      structure.ceilingGroup,
      structure.terraceGardenGroup,
      itemsRoot,
    ].forEach((grp) => applyClayToMeshTree(grp, enable));
  }

  function goToPreset(presetId: string): void {
    const p = activePresets.find((preset) => preset.id === presetId);
    if (!p) return;
    if (eyeLevelMode) setEyeLevelMode(false);
    applyNavigationMode(presetId === 'top2d');
    camAnim = {
      startPos: camera.position.clone(),
      endPos: new THREE.Vector3(p.pos[0], p.pos[1], p.pos[2]),
      startTarget: controls.target.clone(),
      endTarget: new THREE.Vector3(p.target[0], p.target[1], p.target[2]),
      t: 0,
    };
  }

  function recenterCamera(): void {
    if (activePresets.length === 0) return;
    const targetPreset = activePresets.find((p) => p.id === 'global') ?? activePresets[0];
    goToPreset(targetPreset.id);
  }

  function setEyeLevelMode(enabled: boolean): void {
    eyeLevelMode = enabled;
    if (enabled) {
      camAnim = null;
      const t = controls.target.clone();
      const { grid } = activePlan.structure;
      const clampedX = THREE.MathUtils.clamp(t.x, grid.minX + 0.5, grid.maxX - 0.5);
      const clampedZ = THREE.MathUtils.clamp(t.z, grid.minZ + 0.5, grid.maxZ - 0.5);
      camera.position.set(clampedX, 1.6, Math.min(clampedZ + 2.8, grid.maxZ - 0.5));
      controls.target.set(clampedX, 1.5, clampedZ);
      controls.maxPolarAngle = Math.PI - 0.15;
      controls.minDistance = 0.2;
      controls.update();
      setWallMode(true);
    } else {
      controls.maxPolarAngle = Math.PI / 2 - 0.02;
      controls.minDistance = 0.4;
    }
  }

  // Keyboard walk in Eye-Level mode (ZQSD / WASD / Arrow keys) — dynamically gated
  const pressedKeys = new Set<string>();
  window.addEventListener('keydown', (e) => {
    if (!keyboardWalkEnabled) return;
    const tag = (document.activeElement?.tagName ?? '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    pressedKeys.add(e.key.toLowerCase());
  });
  window.addEventListener('keyup', (e) => {
    pressedKeys.delete(e.key.toLowerCase());
  });

  const walkForward = new THREE.Vector3();
  const walkRight = new THREE.Vector3();
  function updateEyeLevelWalk(): void {
    if (!keyboardWalkEnabled || !eyeLevelMode || pressedKeys.size === 0) return;
    const speed = 0.065;
    camera.getWorldDirection(walkForward);
    walkForward.y = 0;
    if (walkForward.lengthSq() < 1e-6) return;
    walkForward.normalize();
    walkRight.crossVectors(walkForward, new THREE.Vector3(0, 1, 0)).normalize();
    const move = new THREE.Vector3();
    if (pressedKeys.has('z') || pressedKeys.has('w') || pressedKeys.has('arrowup')) move.add(walkForward);
    if (pressedKeys.has('s') || pressedKeys.has('arrowdown')) move.sub(walkForward);
    if (pressedKeys.has('d') || pressedKeys.has('arrowright')) move.add(walkRight);
    if (pressedKeys.has('q') || pressedKeys.has('a') || pressedKeys.has('arrowleft')) move.sub(walkRight);
    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(speed);
      camera.position.add(move);
      controls.target.add(move);
      camera.position.y = 1.6;
    }
  }

  // Projected labels update
  const tempV = new THREE.Vector3();
  function updateLabels(): void {
    if (!showLabels && !showItemLabels && selectedIds.size === 0) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (const r of roomLabelEls) {
      if (!showLabels || (r.rear && !showRear)) {
        r.el.style.opacity = '0';
        continue;
      }
      tempV.copy(r.pos).project(camera);
      if (tempV.z > 1 || tempV.z < -1) {
        r.el.style.opacity = '0';
        continue;
      }
      r.el.style.left = `${(tempV.x * 0.5 + 0.5) * w}px`;
      r.el.style.top = `${(-tempV.y * 0.5 + 0.5) * h}px`;
      r.el.style.opacity = '1';
    }
    for (const entry of itemsMap.values()) {
      const isPlan = entry.data.layer === 'plan';
      const isSelected = selectedIds.has(entry.data.id);
      const shouldShow = isPlan ? isSelected : showItemLabels || isSelected;
      if (!shouldShow || !entry.group.visible) {
        entry.labelEl.style.opacity = '0';
        continue;
      }
      tempV.set(
        entry.data.x,
        entry.data.y + Math.max(0.45, entry.data.h) + 0.12,
        entry.data.z
      ).project(camera);
      if (tempV.z > 1 || tempV.z < -1) {
        entry.labelEl.style.opacity = '0';
        continue;
      }
      const px = (tempV.x * 0.5 + 0.5) * w;
      const py = (-tempV.y * 0.5 + 0.5) * h;
      const inView = px >= -40 && px <= w + 40 && py >= -20 && py <= h + 20;
      entry.labelEl.style.left = `${px}px`;
      entry.labelEl.style.top = `${py}px`;
      entry.labelEl.style.opacity = inView ? '1' : '0';
    }
  }

  // Collect visible ground/slab/slope/stairs meshes for support height detection
  function getGroundSupportMeshes(excludeIds?: Set<string>): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = [];
    const structureGroups = [
      structure.staticFloorsGroup,
      structure.terraceGardenGroup,
      structure.rearHouseGroup,
    ];
    for (const grp of structureGroups) {
      if (!grp.visible) continue;
      grp.traverse((child) => {
        if (child instanceof THREE.Mesh && child.visible) {
          meshes.push(child);
        }
      });
    }
    for (const entry of itemsMap.values()) {
      if (!entry.group.visible) continue;
      if (excludeIds?.has(entry.data.id)) continue;
      if (!GROUND_SUPPORT_TYPES.has(entry.data.type)) continue;
      entry.group.traverse((child) => {
        if (child instanceof THREE.Mesh && child.visible) {
          meshes.push(child);
        }
      });
    }
    return meshes;
  }

  const downRaycaster = new THREE.Raycaster();
  const downOrigin = new THREE.Vector3();
  const downDir = new THREE.Vector3(0, -1, 0);
  const hitNormalWorld = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();

  function getSupportHeightAt(x: number, z: number, excludeIds?: Set<string>): number | null {
    const meshes = getGroundSupportMeshes(excludeIds);
    if (meshes.length === 0) return null;
    downOrigin.set(x, 10, z);
    downRaycaster.set(downOrigin, downDir);
    const hits = downRaycaster.intersectObjects(meshes, false);
    let bestY: number | null = null;
    for (const hit of hits) {
      if (hit.point.y > 1.5) continue;
      if (hit.face) {
        normalMat.getNormalMatrix(hit.object.matrixWorld);
        hitNormalWorld.copy(hit.face.normal).applyMatrix3(normalMat).normalize();
        if (hitNormalWorld.y <= 0.35) continue;
      }
      if (bestY === null || hit.point.y > bestY) {
        bestY = hit.point.y;
      }
    }
    return bestY !== null ? Math.round(bestY * 100) / 100 : null;
  }

  const compassDir = new THREE.Vector3();
  const compassUp = new THREE.Vector3();
  function getCompassRotationDeg(): number {
    camera.getWorldDirection(compassDir);
    compassUp.copy(camera.up).applyQuaternion(camera.quaternion);
    return computeCompassRotationDeg(compassDir.x, compassDir.z, compassUp.x, compassUp.z);
  }

  // Get ground point under center of screen using support meshes + dynamic room bounds
  const raycaster = new THREE.Raycaster();
  function getViewportCenterPoint(): { x: number; y: number; z: number; zone: string; isRear: boolean } {
    const { grid } = activePlan.structure;
    const defaultRoom = activeRooms[0];
    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);

    const supportMeshes = getGroundSupportMeshes();
    let hitPoint: THREE.Vector3 | null = null;
    if (supportMeshes.length > 0) {
      const supportHits = raycaster.intersectObjects(supportMeshes, false);
      for (const h of supportHits) {
        if (h.point.y > 1.5) continue;
        if (h.face) {
          normalMat.getNormalMatrix(h.object.matrixWorld);
          hitNormalWorld.copy(h.face.normal).applyMatrix3(normalMat).normalize();
          if (hitNormalWorld.y <= 0.35) continue;
        }
        hitPoint = h.point;
        break;
      }
    }

    if (!hitPoint) {
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const fallbackHit = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(plane, fallbackHit)) {
        hitPoint = fallbackHit;
      }
    }

    if (hitPoint) {
      const x = THREE.MathUtils.clamp(hitPoint.x, grid.minX, grid.maxX);
      const z = THREE.MathUtils.clamp(hitPoint.z, grid.minZ, grid.maxZ);
      let zone = defaultRoom?.label ?? 'Pièce principale';
      let roomFloorY = 0;
      let isRear = false;

      for (const room of activeRooms) {
        const b = room.bounds;
        if (!b) continue;
        const minX = Math.min(b.x1, b.x2);
        const maxX = Math.max(b.x1, b.x2);
        const minZ = Math.min(b.z1, b.z2);
        const maxZ = Math.max(b.z1, b.z2);
        if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
          zone = room.label;
          roomFloorY = b.floorY ?? 0;
          isRear = room.isRear;
          break;
        }
      }
      const detectedY = getSupportHeightAt(x, z);
      return {
        x: Math.round(x * 20) / 20,
        y: detectedY !== null ? detectedY : roomFloorY,
        z: Math.round(z * 20) / 20,
        zone,
        isRear,
      };
    }
    return {
      x: defaultRoom?.x ?? (grid.minX + grid.maxX) / 2,
      y: 0,
      z: defaultRoom?.z ?? (grid.minZ + grid.maxZ) / 2,
      zone: defaultRoom?.label ?? 'Pièce principale',
      isRear: false,
    };
  }

  function getVisibleItemsInFrustum(viewMode = 'current'): VisibleFrustumItem[] {
    const cam = viewMode === 'plan2d' ? orthoCamera : camera;
    const frustum = new THREE.Frustum();
    const matrix = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(matrix);

    const visible: VisibleFrustumItem[] = [];
    for (const entry of itemsMap.values()) {
      if (!entry.group.visible) continue;
      if (entry.data.layer === 'plan') continue;
      const box = new THREE.Box3().setFromObject(entry.group);
      if (frustum.intersectsBox(box)) {
        const center = new THREE.Vector3();
        box.getCenter(center);
        const ndc = center.clone().project(cam);
        const hPos = ndc.x < -0.33 ? 'gauche' : ndc.x > 0.33 ? 'droite' : 'centre';
        const hPosEn = ndc.x < -0.33 ? 'left' : ndc.x > 0.33 ? 'right' : 'center';
        const dist = cam.position.distanceTo(center);
        visible.push({
          ...entry.data,
          colorLabel: getColorLabel(entry.data.color),
          hPos,
          hPosEn,
          dist,
        });
      }
    }
    visible.sort((a, b) => a.dist - b.dist);
    return visible;
  }

  loadPlan(activePlan, true);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  function renderFrame(): void {
    if (camAnim) {
      camAnim.t = Math.min(1, camAnim.t + 0.06);
      const ease = 1 - Math.pow(1 - camAnim.t, 3);
      camera.position.lerpVectors(camAnim.startPos, camAnim.endPos, ease);
      controls.target.lerpVectors(camAnim.startTarget, camAnim.endTarget, ease);
      if (camAnim.t >= 1) camAnim = null;
    }
    updateEyeLevelWalk();
    controls.update();
    if (selectionHelpersGroup.visible) {
      for (const helper of selectionHelpers.values()) {
        helper.update();
      }
    }
    renderer.render(scene, camera);
    updateLabels();
  }

  function startLoop(onTick?: () => void): void {
    function loop(): void {
      requestAnimationFrame(loop);
      if (onTick) onTick();
      renderFrame();
    }
    loop();
  }

  return {
    scene,
    camera,
    orthoCamera,
    renderer,
    controls,
    structure,
    itemsMap,
    loadPlan,
    getCurrentPlan,
    getCameraPresets: () => [...activePresets],
    getRooms,
    updateRoomLabel,
    addItem,
    updateItemTransform,
    rebuildItemMesh,
    removeItem,
    clearAndLoadItems,
    serializeItems,
    getItem,
    getItemGroup,
    setSelectedVisual,
    setSelectedVisuals,
    setSelectionHelpersVisible,
    refreshSelectionBox,
    getPickableMeshes,
    setWallMode,
    setRearVisible,
    setCeilingVisible,
    setGridVisible,
    setLabelsVisible,
    setItemLabelsVisible,
    setKeyboardWalkEnabled,
    setClayMode,
    goToPreset,
    setEyeLevelMode,
    recenterCamera,
    getSupportHeightAt,
    getCompassRotationDeg,
    getViewportCenterPoint,
    getVisibleItemsInFrustum,
    getState: () => ({
      isFullWalls,
      showRear,
      showCeiling,
      showLabels,
      showItemLabels,
      clayMode,
      eyeLevelMode,
    }),
    renderOnce: (cam?: THREE.Camera) => renderer.render(scene, cam ?? camera),
    startLoop,
  };
}
