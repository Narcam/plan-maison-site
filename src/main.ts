// =========================================================================
// Main Application Bootstrap & UI Wiring (Zod jitless active at startup)
// Strictly gates editor DOM & controls behind build-time IS_READONLY flag.
// =========================================================================
import { ensureZodJitless } from './contracts/zodBootstrap.ts';
ensureZodJitless();

import './styles.css';
import { IS_READONLY } from './config.ts';
import { CATALOG, CATEGORIES } from './catalog.ts';
import { COLOR_PALETTE, getColorHex, getColorLabel } from './materials.ts';
import { createDemoPlan } from './data/demoPlan.ts';
import {
  PlanMaisonSchema,
  type CameraPreset,
  type PlanItem,
  type PlanItemLayer,
  type PlanMaison,
} from './contracts/planSchema.ts';
import { createSceneManager, type SceneManager } from './scene-manager.ts';
import { createViewerControls } from './viewer-controls.ts';
import {
  DriveClientError,
  extractDriveFolderId,
  fetchPlanFromDrive,
  getStoredAccessToken,
  requestDriveAccessToken,
  resolveDriveFolderId,
  resolveGoogleClientId,
  saveDriveFolderIdOverride,
} from './services/driveClient.ts';

const EDITOR_STORAGE_KEY = 'plan_maison_modulable_v9';

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Élément DOM manquant : #${id}`);
  return el as T;
}

function mountTemplate(templateId: string, targetId: string, replace = false): void {
  const tpl = document.getElementById(templateId) as HTMLTemplateElement | null;
  const target = document.getElementById(targetId);
  if (!tpl || !target) return;
  const fragment = tpl.content.cloneNode(true);
  if (replace) {
    target.replaceChildren(fragment);
  } else {
    target.appendChild(fragment);
  }
}

function formatDateFr(iso?: string): string {
  if (!iso) return 'À l’instant';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Inconnue';
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function loadInitialPlanForEditor(): { plan: PlanMaison; restored: boolean } {
  try {
    const raw = localStorage.getItem(EDITOR_STORAGE_KEY);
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

const errorReloadBtn = document.getElementById('btn-error-reload');
if (errorReloadBtn) {
  errorReloadBtn.addEventListener('click', () => window.location.reload());
}

function wireCommonDisplayControls(
  sceneManager: SceneManager,
  headerEl: HTMLElement | null,
  leftPanelEl: HTMLElement,
  leftPanelBody: HTMLElement,
  btnToggleDisplay: HTMLButtonElement,
  btnToggleLeft: HTMLButtonElement,
  btnCloseDisplayMobile: HTMLButtonElement,
  onSyncOffsets?: (topPx: number) => void
): { updateWallButtons: (full: boolean) => void; setDisplayOpen: (open: boolean) => void } {
  const btnWallsCut = getEl<HTMLButtonElement>('btn-walls-cut');
  const btnWallsFull = getEl<HTMLButtonElement>('btn-walls-full');

  function updateWallButtons(full: boolean): void {
    const activeCls =
      'py-1.5 px-2 rounded-lg text-[11px] font-semibold bg-white text-slate-900 shadow-sm transition';
    const idleCls =
      'py-1.5 px-2 rounded-lg text-[11px] font-medium text-slate-600 hover:text-slate-900 transition';
    btnWallsCut.className = !full ? activeCls : idleCls;
    btnWallsFull.className = full ? activeCls : idleCls;
  }

  function setDisplayOpen(open: boolean): void {
    leftPanelBody.classList.toggle('hidden', !open);
    btnToggleDisplay.setAttribute('aria-expanded', open ? 'true' : 'false');
    btnToggleLeft.textContent = open ? '«' : '»';
  }

  btnWallsCut.addEventListener('click', () => {
    sceneManager.setWallMode(false);
    updateWallButtons(false);
  });
  btnWallsFull.addEventListener('click', () => {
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
  getEl<HTMLInputElement>('toggle-rear').addEventListener('change', (e) => {
    sceneManager.setRearVisible((e.currentTarget as HTMLInputElement).checked);
  });
  getEl<HTMLInputElement>('toggle-clay').addEventListener('change', (e) => {
    sceneManager.setClayMode((e.currentTarget as HTMLInputElement).checked);
  });

  btnToggleDisplay.addEventListener('click', () => {
    const isHidden = leftPanelBody.classList.contains('hidden');
    setDisplayOpen(isHidden);
  });
  btnToggleLeft.addEventListener('click', () => {
    const isHidden = leftPanelBody.classList.contains('hidden');
    setDisplayOpen(isHidden);
  });
  btnCloseDisplayMobile.addEventListener('click', () => setDisplayOpen(false));

  function syncHeaderOffset(): void {
    if (!headerEl) return;
    const h = Math.ceil(headerEl.getBoundingClientRect().bottom + 8);
    leftPanelEl.style.top = `${h}px`;
    onSyncOffsets?.(h);
  }
  syncHeaderOffset();
  window.addEventListener('resize', syncHeaderOffset);
  if (typeof ResizeObserver !== 'undefined' && headerEl) {
    new ResizeObserver(syncHeaderOffset).observe(headerEl);
  }

  return { updateWallButtons, setDisplayOpen };
}

function wireDriveControls(options: {
  readOnly: boolean;
  onPlanLoaded: (plan: PlanMaison, modifiedTime?: string) => void;
  showToast: (msg: string) => void;
}): void {
  const { readOnly, onPlanLoaded, showToast } = options;
  const statusBadge = getEl<HTMLSpanElement>('drive-status-badge');
  const btnConnect = getEl<HTMLButtonElement>('btn-drive-connect');
  const btnRefresh = getEl<HTMLButtonElement>('btn-drive-refresh');
  const updatedRow = getEl<HTMLDivElement>('drive-updated-row');
  const updatedStat = getEl<HTMLSpanElement>('stat-drive-updated');

  const welcomeOverlay = getEl<HTMLDivElement>('drive-welcome-overlay');
  const welcomeDesc = getEl<HTMLParagraphElement>('drive-welcome-desc');
  const welcomeError = getEl<HTMLDivElement>('drive-error-box');
  const btnWelcomeConnect = getEl<HTMLButtonElement>('btn-drive-welcome-connect');
  const btnWelcomeDemo = getEl<HTMLButtonElement>('btn-drive-welcome-demo');
  const btnWelcomeDismiss = getEl<HTMLButtonElement>('btn-drive-welcome-dismiss');
  const folderInput = getEl<HTMLInputElement>('drive-folder-input');
  const btnFolderSave = getEl<HTMLButtonElement>('btn-drive-folder-save');
  const folderFeedback = getEl<HTMLParagraphElement>('drive-folder-feedback');

  let isBusy = false;

  const existingFolderId = resolveDriveFolderId();
  if (existingFolderId) {
    folderInput.value = existingFolderId;
  }

  function setStatus(label: string, tone: 'neutral' | 'loading' | 'ok' | 'error'): void {
    statusBadge.textContent = label;
    const base = 'hidden md:inline-flex items-center px-2 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap';
    if (tone === 'ok') {
      statusBadge.className = `${base} bg-emerald-100 text-emerald-800`;
    } else if (tone === 'loading') {
      statusBadge.className = `${base} bg-amber-100 text-amber-800`;
    } else if (tone === 'error') {
      statusBadge.className = `${base} bg-red-100 text-red-700`;
    } else {
      statusBadge.className = `${base} bg-slate-100 text-slate-600`;
    }
  }

  function setWelcomeError(msg: string | null): void {
    if (!msg) {
      welcomeError.textContent = '';
      welcomeError.classList.add('hidden');
      return;
    }
    welcomeError.textContent = msg;
    welcomeError.classList.remove('hidden');
  }

  function setBusy(busy: boolean): void {
    isBusy = busy;
    btnConnect.disabled = busy;
    btnRefresh.disabled = busy;
    btnWelcomeConnect.disabled = busy;
    btnWelcomeConnect.textContent = busy ? 'Chargement en cours…' : 'Se connecter avec Google';
    welcomeOverlay.setAttribute('aria-busy', busy ? 'true' : 'false');
  }

  async function loadWithToken(accessToken: string): Promise<void> {
    const folderId = resolveDriveFolderId();
    if (!folderId) {
      setStatus('ID dossier manquant', 'error');
      const msg = 'ID de dossier Google Drive manquant. Renseignez-le dans « Paramètres du dossier Drive (secours) ».';
      setWelcomeError(msg);
      welcomeOverlay.classList.remove('hidden');
      const details = document.getElementById('drive-fallback-details') as HTMLDetailsElement | null;
      if (details) details.open = true;
      showToast(msg);
      return;
    }

    setBusy(true);
    setWelcomeError(null);
    setStatus('Chargement Drive…', 'loading');

    try {
      const result = await fetchPlanFromDrive({ accessToken, folderId });
      onPlanLoaded(result.plan, result.modifiedTime);
      const formattedDate = formatDateFr(result.modifiedTime || result.plan.metadata.updatedAt);
      setStatus(`Drive à jour (${formattedDate})`, 'ok');
      updatedRow.classList.remove('hidden');
      updatedStat.textContent = formattedDate;
      btnConnect.classList.add('hidden');
      btnRefresh.classList.remove('hidden');
      welcomeOverlay.classList.add('hidden');
      showToast(`Plan chargé depuis Drive (${result.plan.items.length} éléments)`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors du chargement Google Drive.';
      setStatus('Erreur Drive', 'error');
      setWelcomeError(msg);
      welcomeOverlay.classList.remove('hidden');
      if (err instanceof DriveClientError && err.code === 'UNAUTHORIZED') {
        btnConnect.classList.remove('hidden');
        btnRefresh.classList.add('hidden');
      }
      showToast(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleConnect(): Promise<void> {
    if (isBusy) return;
    const clientId = resolveGoogleClientId();
    if (!clientId) {
      const msg = 'Identifiant OAuth Google non configuré (VITE_GOOGLE_CLIENT_ID).';
      setStatus('OAuth non configuré', 'error');
      setWelcomeError(msg);
      welcomeOverlay.classList.remove('hidden');
      showToast(msg);
      return;
    }

    setWelcomeError(null);
    setStatus('Connexion Google…', 'loading');
    try {
      const token = await requestDriveAccessToken(clientId, '');
      await loadWithToken(token);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connexion Google interrompue.';
      setStatus('Non connecté', 'error');
      setWelcomeError(msg);
      welcomeOverlay.classList.remove('hidden');
      showToast(msg);
    }
  }

  async function handleRefresh(): Promise<void> {
    if (isBusy) return;
    const cached = getStoredAccessToken();
    if (cached) {
      await loadWithToken(cached);
    } else {
      await handleConnect();
    }
  }

  btnConnect.addEventListener('click', () => {
    void handleConnect();
  });
  btnWelcomeConnect.addEventListener('click', () => {
    void handleConnect();
  });
  btnRefresh.addEventListener('click', () => {
    void handleRefresh();
  });
  btnWelcomeDemo.addEventListener('click', () => {
    welcomeOverlay.classList.add('hidden');
  });
  btnWelcomeDismiss.addEventListener('click', () => {
    welcomeOverlay.classList.add('hidden');
  });

  btnFolderSave.addEventListener('click', () => {
    try {
      const validId = saveDriveFolderIdOverride(folderInput.value);
      folderInput.value = validId;
      folderFeedback.textContent = `Dossier enregistré : ${validId}`;
      folderFeedback.className = 'text-[10.5px] text-emerald-700';
      setWelcomeError(null);
      showToast('Dossier Google Drive mis à jour');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ID dossier invalide.';
      folderFeedback.textContent = msg;
      folderFeedback.className = 'text-[10.5px] text-red-700';
    }
  });

  folderInput.addEventListener('input', () => {
    const val = folderInput.value.trim();
    if (!val) {
      folderFeedback.className = 'hidden text-[10.5px]';
      return;
    }
    try {
      const extracted = extractDriveFolderId(val);
      folderFeedback.textContent = `ID détecté : ${extracted}`;
      folderFeedback.className = 'text-[10.5px] text-slate-500';
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Format invalide';
      folderFeedback.textContent = msg;
      folderFeedback.className = 'text-[10.5px] text-amber-700';
    }
  });

  // Auto-load if a valid cached OAuth token exists; in readonly mode show welcome banner otherwise
  const cachedToken = getStoredAccessToken();
  if (cachedToken && resolveDriveFolderId()) {
    void loadWithToken(cachedToken);
  } else if (readOnly) {
    if (!resolveGoogleClientId()) {
      welcomeDesc.textContent =
        'Mode visionneuse lecture seule. Configurez VITE_GOOGLE_CLIENT_ID pour activer la connexion Google Drive.';
    }
    welcomeOverlay.classList.remove('hidden');
  }
}

async function bootstrap(): Promise<void> {
  const container = getEl<HTMLDivElement>('canvas-container');
  const labelsLayer = getEl<HTMLDivElement>('labels-layer');
  const toastEl = getEl<HTMLDivElement>('toast');
  const planTitleEl = getEl<HTMLHeadingElement>('plan-title');
  const planSubtitleEl = getEl<HTMLParagraphElement>('plan-subtitle');
  const cameraButtonsEl = getEl<HTMLDivElement>('camera-buttons');
  const statItemCount = getEl<HTMLSpanElement>('stat-item-count');
  const headerEl = document.querySelector('header');
  const leftPanelEl = getEl<HTMLElement>('left-panel');
  const leftPanelBody = getEl<HTMLDivElement>('left-panel-body');
  const btnToggleDisplay = getEl<HTMLButtonElement>('btn-toggle-display');
  const btnToggleLeft = getEl<HTMLButtonElement>('btn-toggle-left');
  const btnCloseDisplayMobile = getEl<HTMLButtonElement>('btn-close-display-mobile');
  const btnRecenter = getEl<HTMLButtonElement>('btn-recenter');
  const statusHint = getEl<HTMLSpanElement>('status-hint');

  let toastTimer: number | undefined;
  function showToast(msg: string): void {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    if (toastTimer !== undefined) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.add('hidden'), 2600);
  }

  function getInitialPresetId(presets: CameraPreset[]): string | null {
    if (presets.length === 0) return null;
    const globalPreset = presets.find((p) => p.id === 'global');
    return (globalPreset ?? presets[0]).id;
  }

  function renderCameraButtons(
    sceneManager: SceneManager,
    presets: CameraPreset[],
    onPresetSelected?: () => void
  ): void {
    const activeId = getInitialPresetId(presets);
    cameraButtonsEl.innerHTML = '';
    presets.forEach((preset) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset['preset'] = preset.id;
      btn.className = `btn-preset ${preset.id === activeId ? 'active' : ''} px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white/80 text-slate-700 hover:bg-slate-100 border border-slate-200/80`;
      btn.textContent = preset.label;
      btn.addEventListener('click', () => {
        sceneManager.goToPreset(preset.id);
        cameraButtonsEl.querySelectorAll('.btn-preset').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        onPresetSelected?.();
      });
      cameraButtonsEl.appendChild(btn);
    });
  }

  function setActivePresetButton(presetId: string | null): void {
    cameraButtonsEl.querySelectorAll<HTMLButtonElement>('.btn-preset').forEach((b) => {
      b.classList.toggle('active', presetId !== null && b.dataset['preset'] === presetId);
    });
  }

  let planHooks: {
    sceneManager: SceneManager;
    clearSelection: () => void;
    onPresetSelected?: () => void;
    onAfterApply?: () => void;
  } | null = null;

  function syncPlanHeaderUI(
    sceneManager: SceneManager,
    plan: PlanMaison,
    onPresetSelected?: () => void
  ): void {
    planTitleEl.textContent = plan.metadata.name;
    renderCameraButtons(sceneManager, plan.cameraPresets, onPresetSelected);
    statItemCount.textContent = String(sceneManager.itemsMap.size);
  }

  // Central full-plan application shared by Google Drive, JSON ↑ import and Reset
  function applyFullPlan(plan: PlanMaison): void {
    if (!planHooks) return;
    planHooks.clearSelection();
    planHooks.sceneManager.loadPlan(plan, true);
    syncPlanHeaderUI(planHooks.sceneManager, plan, planHooks.onPresetSelected);
    planHooks.onAfterApply?.();
  }

  // =========================================================================
  // READ-ONLY VIEWER MODE (build-time locked — zero editor DOM, zero gizmo)
  // =========================================================================
  if (IS_READONLY) {
    document.title = 'Plan Maison — Visionneuse Lecture Seule';
    planSubtitleEl.textContent = 'Visionneuse lecture seule • 1 car. = 50 cm';

    const initialPlan = createDemoPlan();
    const sceneManager = createSceneManager(container, labelsLayer, initialPlan, {
      readOnly: true,
    });

    const infoSheet = getEl<HTMLElement>('readonly-info-sheet');
    const infoTypeBadge = getEl<HTMLSpanElement>('info-type-badge');
    const infoName = getEl<HTMLHeadingElement>('info-name');
    const infoZone = getEl<HTMLElement>('info-zone');
    const infoDimensions = getEl<HTMLElement>('info-dimensions');
    const infoMaterial = getEl<HTMLElement>('info-material');
    const infoColorSwatch = getEl<HTMLSpanElement>('info-color-swatch');
    const infoClose = getEl<HTMLButtonElement>('info-close');

    function renderInfoSheet(data: PlanItem | null): void {
      if (!data) {
        infoSheet.classList.add('hidden');
        return;
      }
      const def = CATALOG[data.type];
      infoTypeBadge.textContent = def ? def.name : data.layer === 'plan' ? 'Structure' : 'Élément';
      infoName.textContent = data.name;
      infoZone.textContent = data.zone;
      const wCm = Math.round(data.w * 100);
      const dCm = Math.round(data.d * 100);
      const hCm = Math.round(data.h * 100);
      infoDimensions.textContent = `${wCm} × ${dCm} × ${hCm} cm`;
      infoMaterial.textContent = getColorLabel(data.color);
      infoColorSwatch.style.backgroundColor = getColorHex(data.color);
      infoSheet.classList.remove('hidden');
    }

    const viewerControls = createViewerControls(sceneManager, {
      onSelect: renderInfoSheet,
    });

    infoClose.addEventListener('click', () => viewerControls.selectItem(null));

    planHooks = {
      sceneManager,
      clearSelection: () => viewerControls.selectItem(null),
    };

    const { setDisplayOpen } = wireCommonDisplayControls(
      sceneManager,
      headerEl,
      leftPanelEl,
      leftPanelBody,
      btnToggleDisplay,
      btnToggleLeft,
      btnCloseDisplayMobile,
      (topPx) => {
        if (window.innerWidth >= 768) {
          infoSheet.style.top = `${topPx}px`;
        } else {
          infoSheet.style.top = '';
        }
      }
    );

    // Closed by default on mobile (< 768px) to maximize plan area
    if (window.innerWidth < 768) {
      setDisplayOpen(false);
    } else {
      setDisplayOpen(true);
    }

    btnRecenter.addEventListener('click', () => {
      sceneManager.recenterCamera();
      setActivePresetButton(getInitialPresetId(sceneManager.getCameraPresets()));
    });

    syncPlanHeaderUI(sceneManager, initialPlan);
    statusHint.textContent =
      'Vue 3D : 1 doigt tourner • Plan 2D : 1 doigt déplacer • 2 doigts zoomer • Tap : fiche élément';

    wireDriveControls({
      readOnly: true,
      onPlanLoaded: (loadedPlan) => {
        applyFullPlan(loadedPlan);
      },
      showToast,
    });

    sceneManager.startLoop();
    return;
  }

  // =========================================================================
  // FULL EDITOR MODE (local PC only — IS_READONLY === false)
  // =========================================================================
  document.title = 'Éditeur 3D Modulable — Plan Maison';
  planSubtitleEl.textContent = 'Éditeur modulable • 1 car. = 50 cm';

  // Mount editor-only templates into DOM
  mountTemplate('tpl-editor-hidden-input', 'editor-hidden-slot');
  mountTemplate('tpl-editor-toolbar', 'editor-toolbar-slot');
  mountTemplate('tpl-editor-left-tabs', 'left-panel-header', true);
  mountTemplate('tpl-editor-add-tab', 'editor-add-tab-slot');
  mountTemplate('tpl-editor-snap', 'editor-snap-slot');
  mountTemplate('tpl-editor-reset', 'editor-reset-slot');
  mountTemplate('tpl-editor-inspector', 'editor-inspector-slot');
  mountTemplate('tpl-editor-nano-modal', 'editor-nano-slot');

  const [{ createEditorControls }, { captureNanoBananaPNG, generateNanoBananaPrompt }] =
    await Promise.all([import('./editor-controls.ts'), import('./nano-banana-export.ts')]);

  const { plan: initialPlan, restored } = loadInitialPlanForEditor();
  const sceneManager = createSceneManager(container, labelsLayer, initialPlan, {
    readOnly: false,
  });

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
  const statusCoords = getEl<HTMLSpanElement>('status-coords');
  const eyeBtn = getEl<HTMLButtonElement>('btn-eye-level');

  statusCoords.classList.remove('hidden');
  let isUpdatingInspectorUI = false;

  const EDITOR_DEFAULT_HINT =
    'Clic : sélectionner • <b>G</b> Déplacer • <b>R</b> Tourner • <b>Ctrl+D</b> Dupliquer • <b>Suppr</b> Supprimer • <b>Ctrl+Z</b> Annuler';

  function resetEyeLevelButtonUI(): void {
    eyeBtn.classList.remove('bg-slate-900', 'text-white');
    eyeBtn.classList.add('bg-white/90', 'text-slate-700');
    statusHint.innerHTML = EDITOR_DEFAULT_HINT;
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
    const activeCls =
      'py-1.5 rounded-lg text-[11px] font-semibold bg-white text-slate-900 shadow-sm';
    const idleCls =
      'py-1.5 rounded-lg text-[11px] font-medium text-slate-600 hover:text-slate-900';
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
      applyFullPlan(loadedPlan);
    },
  });

  planHooks = {
    sceneManager,
    clearSelection: () => editorControls.selectItem(null),
    onPresetSelected: resetEyeLevelButtonUI,
    onAfterApply: () => {
      resetEyeLevelButtonUI();
      editorControls.saveToLocalStorage();
    },
  };

  syncPlanHeaderUI(sceneManager, initialPlan, resetEyeLevelButtonUI);
  statusHint.innerHTML = EDITOR_DEFAULT_HINT;

  if (restored) {
    showToast(`Plan sauvegardé restauré (${initialPlan.items.length} éléments)`);
  } else {
    showToast(`Plan de démonstration chargé (${initialPlan.metadata.name})`);
  }

  btnRecenter.addEventListener('click', () => {
    sceneManager.recenterCamera();
    resetEyeLevelButtonUI();
    setActivePresetButton(getInitialPresetId(sceneManager.getCameraPresets()));
  });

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

  // Catalog UI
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
      statusHint.innerHTML =
        '<b>Mode Plan</b> : cliquez un mur, une cloison ou une fenêtre pour le déplacer, tourner ou redimensionner';
      showToast('Mode Plan (Murs & Fenêtres) activé');
    } else {
      statusHint.innerHTML =
        'Clic : sélectionner • <b>G</b> Déplacer • <b>R</b> Tourner • <b>Ctrl+D</b> Dupliquer • <b>Suppr</b> Supprimer • <b>Ctrl+Z</b> Annuler';
    }
  }

  function renderCatalog(): void {
    const q = catSearchEl.value.trim().toLowerCase();
    catListEl.innerHTML = '';
    const entries = Object.values(CATALOG).filter((item) => {
      if (activeCategory !== 'all' && item.category !== activeCategory) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.desc.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    if (entries.length === 0) {
      catListEl.innerHTML =
        '<div class="text-center text-[11px] text-slate-400 py-6">Aucun élément trouvé.</div>';
      return;
    }

    for (const def of entries) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className =
        'w-full text-left p-2 rounded-xl bg-white/85 hover:bg-white border border-slate-200/80 hover:border-amber-400 transition shadow-sm flex items-center justify-between gap-2';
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

  // Left panel tabs
  const tabAdd = getEl<HTMLButtonElement>('tab-add');
  const tabDisplay = getEl<HTMLButtonElement>('tab-display');
  const panelTabAdd = getEl<HTMLDivElement>('panel-tab-add');
  const panelTabDisplay = getEl<HTMLDivElement>('panel-tab-display');
  panelTabDisplay.classList.add('hidden');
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

  const { updateWallButtons } = wireCommonDisplayControls(
    sceneManager,
    headerEl,
    leftPanelEl,
    leftPanelBody,
    btnToggleDisplay,
    btnToggleLeft,
    btnCloseDisplayMobile,
    (topPx) => {
      inspPanel.style.top = `${topPx}px`;
    }
  );

  // Inspector events
  getEl<HTMLButtonElement>('insp-close').addEventListener('click', () => editorControls.selectItem(null));
  toolTranslateBtn.addEventListener('click', () => editorControls.setMode('translate'));
  toolRotateBtn.addEventListener('click', () => editorControls.setMode('rotate'));
  getEl<HTMLInputElement>('toggle-move-y').addEventListener('change', (e) => {
    editorControls.setAllowMoveY((e.currentTarget as HTMLInputElement).checked);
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

  eyeBtn.addEventListener('click', () => {
    const next = !sceneManager.getState().eyeLevelMode;
    sceneManager.setEyeLevelMode(next);
    eyeBtn.classList.toggle('bg-slate-900', next);
    eyeBtn.classList.toggle('text-white', next);
    eyeBtn.classList.toggle('bg-white/90', !next);
    eyeBtn.classList.toggle('text-slate-700', !next);
    updateWallButtons(sceneManager.getState().isFullWalls);
    if (next) {
      statusHint.innerHTML =
        'Mode 1,60 m : <b>ZQSD / Flèches</b> marcher • <b>Glisser</b> regarder • Idéal pour capture Nano Banana';
      showToast("Mode Hauteur d'œil activé (murs complets 2,50 m)");
    } else {
      statusHint.innerHTML =
        'Clic : sélectionner • <b>G</b> Déplacer • <b>R</b> Tourner • <b>Ctrl+D</b> Dupliquer • <b>Suppr</b> Supprimer • <b>Ctrl+Z</b> Annuler';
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
        const imported = editorControls.importJSON(String(reader.result));
        if (imported.kind === 'full') {
          showToast(
            `Plan complet chargé : ${imported.plan.metadata.name} (${sceneManager.itemsMap.size} éléments)`
          );
        } else {
          showToast(
            `Import legacy (items uniquement) : structure actuelle conservée (${sceneManager.itemsMap.size} éléments)`
          );
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Format JSON invalide';
        showToast(`Erreur JSON : ${msg}`);
      }
      jsonFileInput.value = '';
    };
    reader.readAsText(file);
  });

  getEl<HTMLSelectElement>('select-snap').addEventListener('change', (e) => {
    editorControls.setSnap((e.currentTarget as HTMLSelectElement).value);
  });

  getEl<HTMLButtonElement>('btn-reset-plan').addEventListener('click', () => {
    if (
      !window.confirm(
        'Recharger le plan de démonstration neutre ? Les modifications non exportées en JSON seront perdues.'
      )
    ) {
      return;
    }
    const demo = createDemoPlan();
    applyFullPlan(demo);
    showToast('Plan de démonstration rechargé');
  });

  // Nano Banana Export Modal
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

  getEl<HTMLButtonElement>('nano-close').addEventListener('click', () =>
    nanoModal.classList.add('hidden')
  );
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

  // Optional Google Drive loader in local editor mode
  wireDriveControls({
    readOnly: false,
    onPlanLoaded: (loadedPlan) => {
      applyFullPlan(loadedPlan);
    },
    showToast,
  });

  sceneManager.startLoop();
}

void bootstrap().catch((err) => {
  const errorBox = document.getElementById('error-box');
  const errorMessage = document.getElementById('error-message');
  if (errorBox) errorBox.classList.remove('hidden');
  if (errorMessage) {
    errorMessage.textContent = err instanceof Error ? err.message : 'Erreur inconnue.';
  }
});
