// =========================================================================
// Main Application Bootstrap & UI Wiring (Zod jitless active at startup)
// =========================================================================
import { ensureZodJitless } from './contracts/zodBootstrap.ts';
ensureZodJitless();

import './styles.css';
import { CATALOG, CATEGORIES } from './catalog.ts';
import { COLOR_PALETTE, getColorLabel } from './materials.ts';
import { createDemoPlan } from './data/demoPlan.ts';
import { PlanMaisonSchema, type CameraPreset, type PlanItem, type PlanItemLayer, type PlanMaison } from './contracts/planSchema.ts';
import { createSceneManager } from './scene-manager.ts';
import { createEditorControls } from './editor-controls.ts';
import { captureNanoBananaPNG, generateNanoBananaPrompt } from './nano-banana-export.ts';

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Élément DOM manquant : #${id}`);
  return el as T;
}

const errorReloadBtn = document.getElementById('btn-error-reload');
if (errorReloadBtn) {
  errorReloadBtn.addEventListener('click', () => window.location.reload());
}

function loadInitialPlanFromStorageOrDemo(): { plan: PlanMaison; restored: boolean } {
  try {
    const raw = localStorage.getItem('plan_maison_modulable_v9');
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      const res = PlanMaisonSchema.safeParse(parsed);
      if (res.success) {
        return { plan: res.data, restored: true };
      }
    }
  } catch {
    // Fallback cleanly to demo plan
  }
  return { plan: createDemoPlan(), restored: false };
}

try {
  const container = getEl<HTMLDivElement>('canvas-container');
  const labelsLayer = getEl<HTMLDivElement>('labels-layer');
  const toastEl = getEl<HTMLDivElement>('toast');
  const planTitleEl = getEl<HTMLHeadingElement>('plan-title');
  const cameraButtonsEl = getEl<HTMLDivElement>('camera-buttons');

  let toastTimer: number | undefined;
  function showToast(msg: string): void {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    if (toastTimer !== undefined) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.add('hidden'), 2400);
  }

  const { plan: initialPlan, restored } = loadInitialPlanFromStorageOrDemo();
  const sceneManager = createSceneManager(container, labelsLayer, initialPlan);

  const inspPanel = getEl<HTMLElement>('inspector-panel');
  const inspTypeBadge = getEl<HTMLSpanElement>('insp-type-badge');
  const inspLockBadge = getEl<HTMLSpanElement>('insp-lock-badge');
  const inspNameInput = getEl<HTMLInputElement>('insp-name-input');
  const inspZoneInput = getEl<HTMLInputElement>('insp-zone-input');
  const inspX = getEl<HTMLInputElement>('insp-x');
  const inspY = getEl<HTMLInputElement>('insp-y');
  const inspZ = getEl<HTMLInputElement>('insp-z');
  const inspW = getEl<HTMLInputElement>('insp-w');
  const inspD = getEl<HTMLInputElement>('insp-d');
  const inspH = getEl<HTMLInputElement>('insp-h');
  const inspRot = getEl<HTMLInputElement>('insp-rot');
  const inspColorLabel = getEl<HTMLSpanElement>('insp-color-label');
  const inspColorPalette = getEl<HTMLDivElement>('insp-color-palette');
  const inspLockBtn = getEl<HTMLButtonElement>('insp-lock-btn');
  const toolTranslateBtn = getEl<HTMLButtonElement>('tool-translate');
  const toolRotateBtn = getEl<HTMLButtonElement>('tool-rotate');
  const btnUndo = getEl<HTMLButtonElement>('btn-undo');
  const btnRedo = getEl<HTMLButtonElement>('btn-redo');
  const statItemCount = getEl<HTMLSpanElement>('stat-item-count');
  const statusCoords = getEl<HTMLSpanElement>('status-coords');
  const statusHint = getEl<HTMLSpanElement>('status-hint');
  const eyeBtn = getEl<HTMLButtonElement>('btn-eye-level');

  let isUpdatingInspectorUI = false;

  function renderCameraButtons(presets: CameraPreset[]): void {
    cameraButtonsEl.innerHTML = '';
    presets.forEach((preset, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset['preset'] = preset.id;
      btn.className = `btn-preset ${idx === 0 ? 'active' : ''} px-2 py-1 rounded-lg text-[11px] font-medium bg-white/80 text-slate-700 hover:bg-slate-100 border border-slate-200/80`;
      btn.textContent = preset.label;
      btn.addEventListener('click', () => {
        sceneManager.goToPreset(preset.id);
        cameraButtonsEl.querySelectorAll('.btn-preset').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        eyeBtn.classList.remove('bg-slate-900', 'text-white');
        statusHint.innerHTML = 'Clic : sélectionner • <b>G</b> Déplacer • <b>R</b> Tourner • <b>Ctrl+D</b> Dupliquer • <b>Suppr</b> Supprimer • <b>Ctrl+Z</b> Annuler';
      });
      cameraButtonsEl.appendChild(btn);
    });
  }

  function syncPlanHeader(plan: PlanMaison): void {
    planTitleEl.textContent = plan.metadata.name;
    renderCameraButtons(plan.cameraPresets);
  }

  function renderInspector(data: PlanItem | null): void {
    if (!data) {
      inspPanel.classList.add('hidden');
      return;
    }
    isUpdatingInspectorUI = true;
    inspPanel.classList.remove('hidden');
    const def = CATALOG[data.type];
    inspTypeBadge.textContent = def ? def.name : data.type;
    inspLockBadge.classList.toggle('hidden', !data.locked);
    inspLockBtn.textContent = data.locked ? '🔓 Déverr.' : '🔒 Verrou';

    inspNameInput.value = data.name;
    inspZoneInput.value = data.zone;
    inspX.value = Number(data.x).toFixed(2);
    inspY.value = Number(data.y).toFixed(2);
    inspZ.value = Number(data.z).toFixed(2);
    inspW.value = String(Math.round(data.w * 100));
    inspD.value = String(Math.round(data.d * 100));
    inspH.value = String(Math.round(data.h * 100));
    inspRot.value = String(Math.round(data.rotY || 0));
    inspColorLabel.textContent = getColorLabel(data.color);

    inspColorPalette.querySelectorAll<HTMLButtonElement>('.color-swatch').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset['colorKey'] === data.color);
    });
    isUpdatingInspectorUI = false;
  }

  function updateToolButtons(mode: 'translate' | 'rotate'): void {
    const activeCls = 'py-1.5 rounded-lg text-[11px] font-semibold bg-white text-slate-900 shadow-sm';
    const idleCls = 'py-1.5 rounded-lg text-[11px] font-medium text-slate-600 hover:text-slate-900';
    toolTranslateBtn.className = mode === 'translate' ? activeCls : idleCls;
    toolRotateBtn.className = mode === 'rotate' ? activeCls : idleCls;
  }

  const editorControls = createEditorControls(sceneManager, {
    onSelect: renderInspector,
    onItemChanged: renderInspector,
    onModeChange: updateToolButtons,
    onHistoryChange: (canUndo, canRedo) => {
      btnUndo.disabled = !canUndo;
      btnRedo.disabled = !canRedo;
    },
    onItemsCountChange: (count) => {
      statItemCount.textContent = String(count);
    },
    onCursorMove: (x, z) => {
      statusCoords.textContent = `X: ${x.toFixed(2).replace('.', ',')} | Z: ${z.toFixed(2).replace('.', ',')}`;
    },
    onPlanLoaded: (loadedPlan) => {
      syncPlanHeader(loadedPlan);
    },
  });

  syncPlanHeader(initialPlan);
  statItemCount.textContent = String(sceneManager.itemsMap.size);
  if (restored) {
    showToast(`Plan sauvegardé restauré (${initialPlan.items.length} éléments)`);
  } else {
    showToast(`Plan de démonstration chargé (${initialPlan.metadata.name})`);
  }

  // Build color palette swatches
  COLOR_PALETTE.forEach((c) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'color-swatch';
    btn.dataset['colorKey'] = c.key;
    btn.title = c.label;
    btn.style.backgroundColor = c.hex;
    btn.addEventListener('click', () => {
      editorControls.updateSelectedData({ color: c.key }, true);
    });
    inspColorPalette.appendChild(btn);
  });

  // =========================================================================
  // CATALOG UI
  // =========================================================================
  const catPillsEl = getEl<HTMLDivElement>('catalog-categories');
  const catListEl = getEl<HTMLDivElement>('catalog-list');
  const catSearchEl = getEl<HTMLInputElement>('catalog-search');
  let activeCategory = 'all';

  const modeFurnitureBtn = getEl<HTMLButtonElement>('mode-furniture');
  const modePlanBtn = getEl<HTMLButtonElement>('mode-plan');

  function setEditLayerUI(layer: PlanItemLayer): void {
    editorControls.setEditLayer(layer);
    const isPlan = layer === 'plan';
    modeFurnitureBtn.classList.toggle('active', !isPlan);
    modePlanBtn.classList.toggle('active', isPlan);
    activeCategory = isPlan ? 'archi' : 'all';
    catPillsEl.querySelectorAll('.cat-pill').forEach((b) => {
      b.classList.toggle('active', b.textContent === (isPlan ? 'Plan / Murs' : 'Tout'));
    });
    renderCatalog();
    if (isPlan) {
      statusHint.innerHTML = '<b>Mode Plan</b> : cliquez un mur, une cloison ou une fenêtre pour le déplacer, tourner ou redimensionner';
      showToast('Mode Plan (Murs & Fenêtres) activé');
    } else {
      statusHint.innerHTML = 'Clic : sélectionner • <b>G</b> Déplacer • <b>R</b> Tourner • <b>Ctrl+D</b> Dupliquer • <b>Suppr</b> Supprimer • <b>Ctrl+Z</b> Annuler';
    }
  }

  function renderCatalog(): void {
    const q = catSearchEl.value.trim().toLowerCase();
    catListEl.innerHTML = '';
    const entries = Object.values(CATALOG).filter((item) => {
      if (activeCategory !== 'all' && item.category !== activeCategory) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.desc.toLowerCase().includes(q)) return false;
      return true;
    });

    if (entries.length === 0) {
      catListEl.innerHTML = '<div class="text-center text-[11px] text-slate-400 py-6">Aucun élément trouvé.</div>';
      return;
    }

    for (const def of entries) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'w-full text-left p-2 rounded-xl bg-white/85 hover:bg-white border border-slate-200/80 hover:border-amber-400 transition shadow-sm flex items-center justify-between gap-2';
      const wCm = Math.round(def.defaultDims.w * 100);
      const dCm = Math.round(def.defaultDims.d * 100);
      const hCm = Math.round(def.defaultDims.h * 100);
      card.innerHTML = `
        <div class="min-w-0">
          <div class="text-[11.5px] font-semibold text-slate-900 truncate">${def.name}</div>
          <div class="text-[10px] text-slate-500">${wCm}×${dCm}×${hCm} cm</div>
        </div>
        <span class="shrink-0 w-6 h-6 rounded-lg bg-slate-900 text-white text-xs font-bold flex items-center justify-center">＋</span>
      `;
      card.addEventListener('click', () => {
        const pt = sceneManager.getViewportCenterPoint();
        const isPlanItem = def.layer === 'plan';
        if (isPlanItem && editorControls.getEditLayer() !== 'plan') {
          setEditLayerUI('plan');
        } else if (!isPlanItem && editorControls.getEditLayer() !== 'furniture') {
          setEditLayerUI('furniture');
        }
        editorControls.addNewItem({
          type: def.type,
          layer: isPlanItem ? 'plan' : 'furniture',
          name: def.name,
          zone: pt.zone,
          x: pt.x,
          y: def.defaultY !== undefined ? def.defaultY : pt.y,
          z: pt.z,
          rotY: 0,
          w: def.defaultDims.w,
          h: def.defaultDims.h,
          d: def.defaultDims.d,
          color: def.defaultColor,
          locked: false,
          isRear: pt.isRear,
        });
        showToast(`"${def.name}" ajouté (${pt.zone})`);
      });
      catListEl.appendChild(card);
    }
  }

  CATEGORIES.forEach((cat) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `cat-pill ${cat.id === 'all' ? 'active' : ''}`;
    btn.textContent = cat.label;
    btn.addEventListener('click', () => {
      activeCategory = cat.id;
      catPillsEl.querySelectorAll('.cat-pill').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderCatalog();
    });
    catPillsEl.appendChild(btn);
  });

  catSearchEl.addEventListener('input', renderCatalog);
  renderCatalog();

  // Left panel tabs & collapse
  const tabAdd = getEl<HTMLButtonElement>('tab-add');
  const tabDisplay = getEl<HTMLButtonElement>('tab-display');
  const panelTabAdd = getEl<HTMLDivElement>('panel-tab-add');
  const panelTabDisplay = getEl<HTMLDivElement>('panel-tab-display');
  tabAdd.addEventListener('click', () => {
    tabAdd.classList.add('active');
    tabDisplay.classList.remove('active');
    panelTabAdd.classList.remove('hidden');
    panelTabDisplay.classList.add('hidden');
  });
  tabDisplay.addEventListener('click', () => {
    tabDisplay.classList.add('active');
    tabAdd.classList.remove('active');
    panelTabDisplay.classList.remove('hidden');
    panelTabAdd.classList.add('hidden');
  });

  const leftPanelBody = getEl<HTMLDivElement>('left-panel-body');
  const btnToggleLeft = getEl<HTMLButtonElement>('btn-toggle-left');
  btnToggleLeft.addEventListener('click', () => {
    const hidden = leftPanelBody.classList.toggle('hidden');
    btnToggleLeft.textContent = hidden ? '»' : '«';
  });

  // =========================================================================
  // INSPECTOR EVENTS
  // =========================================================================
  getEl<HTMLButtonElement>('insp-close').addEventListener('click', () => editorControls.selectItem(null));
  toolTranslateBtn.addEventListener('click', () => editorControls.setMode('translate'));
  toolRotateBtn.addEventListener('click', () => editorControls.setMode('rotate'));
  getEl<HTMLInputElement>('toggle-move-y').addEventListener('change', (e) => {
    const target = e.currentTarget as HTMLInputElement;
    editorControls.setAllowMoveY(target.checked);
  });

  inspNameInput.addEventListener('change', () => {
    if (!isUpdatingInspectorUI) {
      editorControls.updateSelectedData({ name: inspNameInput.value.trim() || 'Élément' }, false);
    }
  });
  inspZoneInput.addEventListener('change', () => {
    if (!isUpdatingInspectorUI) {
      editorControls.updateSelectedData({ zone: inspZoneInput.value.trim() || 'Pièce' }, false);
    }
  });

  const posFields: Array<[HTMLInputElement, 'x' | 'y' | 'z']> = [
    [inspX, 'x'],
    [inspY, 'y'],
    [inspZ, 'z'],
  ];
  posFields.forEach(([input, key]) => {
    input.addEventListener('change', () => {
      if (isUpdatingInspectorUI) return;
      const val = parseFloat(input.value);
      if (!Number.isNaN(val)) {
        editorControls.updateSelectedData({ [key]: val }, false);
      }
    });
  });

  const dimFields: Array<[HTMLInputElement, 'w' | 'd' | 'h']> = [
    [inspW, 'w'],
    [inspD, 'd'],
    [inspH, 'h'],
  ];
  dimFields.forEach(([input, key]) => {
    input.addEventListener('change', () => {
      if (isUpdatingInspectorUI) return;
      const valCm = parseFloat(input.value);
      if (!Number.isNaN(valCm) && valCm >= 1) {
        editorControls.updateSelectedData({ [key]: Math.round(valCm) / 100 }, true);
      }
    });
  });

  inspRot.addEventListener('change', () => {
    if (isUpdatingInspectorUI) return;
    const val = parseFloat(inspRot.value);
    if (!Number.isNaN(val)) {
      editorControls.updateSelectedData({ rotY: val }, false);
    }
  });

  document.querySelectorAll<HTMLButtonElement>('.rot-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = editorControls.getSelectedId();
      const data = sceneManager.getItem(id);
      if (!data) return;
      const delta = parseFloat(btn.dataset['rotDelta'] ?? '0') || 0;
      const next = ((data.rotY || 0) + delta) % 360;
      editorControls.updateSelectedData({ rotY: Math.round(next) }, false);
    });
  });

  inspLockBtn.addEventListener('click', () => {
    const id = editorControls.getSelectedId();
    const data = sceneManager.getItem(id);
    if (!data) return;
    const wasLocked = data.locked;
    editorControls.updateSelectedData({ locked: !wasLocked }, false);
    showToast(wasLocked ? 'Élément déverrouillé' : 'Élément verrouillé');
  });
  getEl<HTMLButtonElement>('insp-dup-btn').addEventListener('click', () => {
    if (editorControls.duplicateSelected()) showToast('Élément dupliqué');
  });
  getEl<HTMLButtonElement>('insp-del-btn').addEventListener('click', () => {
    if (editorControls.deleteSelected()) showToast('Élément supprimé');
    else showToast('Élément verrouillé : déverrouillez avant de supprimer');
  });

  modeFurnitureBtn.addEventListener('click', () => setEditLayerUI('furniture'));
  modePlanBtn.addEventListener('click', () => setEditLayerUI('plan'));

  // =========================================================================
  // DISPLAY OPTIONS & TOP TOOLBAR
  // =========================================================================
  function updateWallButtons(full: boolean): void {
    const activeCls = 'py-1.5 px-2 rounded-lg text-[11px] font-semibold bg-white text-slate-900 shadow-sm transition';
    const idleCls = 'py-1.5 px-2 rounded-lg text-[11px] font-medium text-slate-600 hover:text-slate-900 transition';
    getEl<HTMLButtonElement>('btn-walls-cut').className = !full ? activeCls : idleCls;
    getEl<HTMLButtonElement>('btn-walls-full').className = full ? activeCls : idleCls;
  }

  eyeBtn.addEventListener('click', () => {
    const next = !sceneManager.getState().eyeLevelMode;
    sceneManager.setEyeLevelMode(next);
    eyeBtn.classList.toggle('bg-slate-900', next);
    eyeBtn.classList.toggle('text-white', next);
    eyeBtn.classList.toggle('bg-white/90', !next);
    eyeBtn.classList.toggle('text-slate-700', !next);
    updateWallButtons(sceneManager.getState().isFullWalls);
    if (next) {
      statusHint.innerHTML = 'Mode 1,60 m : <b>ZQSD / Flèches</b> marcher • <b>Glisser</b> regarder • Idéal pour capture Nano Banana';
      showToast('Mode Hauteur d\'œil activé (murs complets 2,50 m)');
    } else {
      statusHint.innerHTML = 'Clic : sélectionner • <b>G</b> Déplacer • <b>R</b> Tourner • <b>Ctrl+D</b> Dupliquer • <b>Suppr</b> Supprimer • <b>Ctrl+Z</b> Annuler';
    }
  });

  btnUndo.addEventListener('click', () => {
    if (editorControls.undo()) showToast('Annulé');
  });
  btnRedo.addEventListener('click', () => {
    if (editorControls.redo()) showToast('Rétabli');
  });

  getEl<HTMLButtonElement>('btn-export-json').addEventListener('click', () => {
    try {
      editorControls.exportJSON();
      showToast('plan_maison.json exporté');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur inconnue';
      showToast(`Erreur export : ${msg}`);
    }
  });

  const jsonFileInput = getEl<HTMLInputElement>('json-file-input');
  getEl<HTMLButtonElement>('btn-import-json').addEventListener('click', () => jsonFileInput.click());
  jsonFileInput.addEventListener('change', (e) => {
    const target = e.currentTarget as HTMLInputElement;
    const file = target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const loaded = editorControls.importJSON(String(reader.result));
        showToast(`Import réussi : ${loaded.metadata.name} (${sceneManager.itemsMap.size} éléments)`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Format JSON invalide';
        showToast(`Erreur JSON : ${msg}`);
      }
      jsonFileInput.value = '';
    };
    reader.readAsText(file);
  });

  getEl<HTMLButtonElement>('btn-walls-cut').addEventListener('click', () => {
    sceneManager.setWallMode(false);
    updateWallButtons(false);
  });
  getEl<HTMLButtonElement>('btn-walls-full').addEventListener('click', () => {
    sceneManager.setWallMode(true);
    updateWallButtons(true);
  });

  getEl<HTMLInputElement>('toggle-ceiling').addEventListener('change', (e) => {
    sceneManager.setCeilingVisible((e.currentTarget as HTMLInputElement).checked);
  });
  getEl<HTMLInputElement>('toggle-labels').addEventListener('change', (e) => {
    sceneManager.setLabelsVisible((e.currentTarget as HTMLInputElement).checked);
  });
  getEl<HTMLInputElement>('toggle-item-labels').addEventListener('change', (e) => {
    sceneManager.setItemLabelsVisible((e.currentTarget as HTMLInputElement).checked);
  });
  getEl<HTMLInputElement>('toggle-grid').addEventListener('change', (e) => {
    sceneManager.setGridVisible((e.currentTarget as HTMLInputElement).checked);
  });

  const headerEl = document.querySelector('header');
  const leftPanelEl = getEl<HTMLElement>('left-panel');
  function syncHeaderOffset(): void {
    if (!headerEl) return;
    const h = Math.ceil(headerEl.getBoundingClientRect().bottom + 8);
    leftPanelEl.style.top = `${h}px`;
    inspPanel.style.top = `${h}px`;
  }
  syncHeaderOffset();
  window.addEventListener('resize', syncHeaderOffset);
  if (typeof ResizeObserver !== 'undefined' && headerEl) {
    new ResizeObserver(syncHeaderOffset).observe(headerEl);
  }

  getEl<HTMLInputElement>('toggle-rear').addEventListener('change', (e) => {
    sceneManager.setRearVisible((e.currentTarget as HTMLInputElement).checked);
  });
  getEl<HTMLInputElement>('toggle-clay').addEventListener('change', (e) => {
    sceneManager.setClayMode((e.currentTarget as HTMLInputElement).checked);
  });
  getEl<HTMLSelectElement>('select-snap').addEventListener('change', (e) => {
    editorControls.setSnap((e.currentTarget as HTMLSelectElement).value);
  });

  getEl<HTMLButtonElement>('btn-reset-plan').addEventListener('click', () => {
    if (!window.confirm('Recharger le plan de démonstration neutre ? Les modifications non exportées en JSON seront perdues.')) return;
    const demo = createDemoPlan();
    sceneManager.loadPlan(demo, true);
    syncPlanHeader(demo);
    editorControls.selectItem(null);
    editorControls.saveToLocalStorage();
    statItemCount.textContent = String(sceneManager.itemsMap.size);
    showToast('Plan de démonstration rechargé');
  });

  // =========================================================================
  // NANO BANANA EXPORT MODAL
  // =========================================================================
  const nanoModal = getEl<HTMLDivElement>('nano-modal');
  const nanoMode = getEl<HTMLSelectElement>('nano-mode');
  const nanoAspect = getEl<HTMLSelectElement>('nano-aspect');
  const nanoFullWalls = getEl<HTMLInputElement>('nano-full-walls');
  const nanoCeiling = getEl<HTMLInputElement>('nano-ceiling');
  const nanoClay = getEl<HTMLInputElement>('nano-clay');
  const nanoHideLabels = getEl<HTMLInputElement>('nano-hide-labels');
  const nanoStyle = getEl<HTMLSelectElement>('nano-style');
  const nanoLang = getEl<HTMLSelectElement>('nano-lang');
  const nanoPrompt = getEl<HTMLTextAreaElement>('nano-prompt');

  function refreshNanoPrompt(): void {
    nanoPrompt.value = generateNanoBananaPrompt(sceneManager, {
      style: nanoStyle.value,
      lang: nanoLang.value,
      mode: nanoMode.value,
      fullWalls: nanoFullWalls.checked,
      clayMode: nanoClay.checked,
    });
  }

  getEl<HTMLButtonElement>('btn-open-nano').addEventListener('click', () => {
    const st = sceneManager.getState();
    nanoFullWalls.checked = st.isFullWalls;
    nanoCeiling.checked = st.showCeiling;
    nanoClay.checked = st.clayMode;
    refreshNanoPrompt();
    nanoModal.classList.remove('hidden');
  });

  getEl<HTMLButtonElement>('nano-close').addEventListener('click', () => nanoModal.classList.add('hidden'));
  nanoModal.addEventListener('click', (e) => {
    if (e.target === nanoModal) nanoModal.classList.add('hidden');
  });

  [nanoMode, nanoStyle, nanoLang, nanoFullWalls, nanoClay].forEach((el) => {
    el.addEventListener('change', refreshNanoPrompt);
  });
  getEl<HTMLButtonElement>('nano-regen-prompt').addEventListener('click', () => {
    refreshNanoPrompt();
    showToast('Prompt régénéré selon la vue actuelle');
  });

  getEl<HTMLButtonElement>('nano-copy-prompt').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(nanoPrompt.value);
      showToast('Prompt copié dans le presse-papiers');
    } catch {
      nanoPrompt.select();
      document.execCommand('copy');
      showToast('Prompt copié');
    }
  });

  getEl<HTMLButtonElement>('nano-download-txt').addEventListener('click', () => {
    const blob = new Blob([nanoPrompt.value], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nano_banana_prompt_${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Prompt .txt téléchargé');
  });

  getEl<HTMLButtonElement>('nano-download-png').addEventListener('click', () => {
    const file = captureNanoBananaPNG(sceneManager, editorControls, {
      mode: nanoMode.value,
      aspect: nanoAspect.value,
      fullWalls: nanoFullWalls.checked,
      showCeiling: nanoCeiling.checked,
      clayMode: nanoClay.checked,
      hideLabels: nanoHideLabels.checked,
    });
    showToast(`Image exportée : ${file}`);
  });

  sceneManager.startLoop();
} catch (err) {
  const errorBox = document.getElementById('error-box');
  const errorMessage = document.getElementById('error-message');
  if (errorBox) errorBox.classList.remove('hidden');
  if (errorMessage) {
    errorMessage.textContent = err instanceof Error ? err.message : 'Erreur inconnue.';
  }
}
