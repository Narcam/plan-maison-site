// =========================================================================
// Nano Banana Export Module: High-Res Clean PNG Capture & Prompt Generator
// =========================================================================
import type { Camera } from 'three';
import type { SceneManager } from './scene-manager.ts';
import type { EditorControls } from './editor-controls.ts';

const ASPECT_RESOLUTIONS: Record<string, { w: number; h: number }> = {
  '16:9': { w: 1920, h: 1080 },
  '4:3': { w: 1600, h: 1200 },
  '1:1': { w: 1440, h: 1440 },
  '9:16': { w: 1080, h: 1920 },
};

export interface CaptureOptions {
  mode?: string;
  aspect?: string;
  fullWalls?: boolean;
  showCeiling?: boolean;
  clayMode?: boolean;
  hideLabels?: boolean;
}

export interface PromptOptions {
  style?: string;
  lang?: string;
  mode?: string;
  fullWalls?: boolean;
  clayMode?: boolean;
}

export function captureNanoBananaPNG(
  sceneManager: SceneManager,
  editorControls: EditorControls,
  opts: CaptureOptions = {}
): string {
  const {
    mode = 'current',
    aspect = '16:9',
    fullWalls = false,
    showCeiling = false,
    clayMode = false,
    hideLabels = true,
  } = opts;

  const { renderer, camera, orthoCamera } = sceneManager;
  const res = ASPECT_RESOLUTIONS[aspect] ?? ASPECT_RESOLUTIONS['16:9'];
  const { grid } = sceneManager.getCurrentPlan().structure;
  const centerX = (grid.minX + grid.maxX) / 2;
  const centerZ = (grid.minZ + grid.maxZ) / 2;
  const spanX = Math.max(4, grid.maxX - grid.minX);
  const spanZ = Math.max(4, grid.maxZ - grid.minZ);

  const prevState = sceneManager.getState();
  const prevWidth = renderer.domElement.width / renderer.getPixelRatio();
  const prevHeight = renderer.domElement.height / renderer.getPixelRatio();
  const prevPixelRatio = renderer.getPixelRatio();
  const prevCamPos = camera.position.clone();
  const prevCamAspect = camera.aspect;
  const prevCamQuat = camera.quaternion.clone();

  editorControls.setGizmoVisible(false);
  if (hideLabels) {
    sceneManager.setLabelsVisible(false);
    sceneManager.setItemLabelsVisible(false);
  }

  sceneManager.setWallMode(mode === 'plan2d' ? false : fullWalls);
  sceneManager.setCeilingVisible(mode === 'plan2d' ? false : showCeiling);
  sceneManager.setClayMode(clayMode);

  let exportCam: Camera = camera;
  if (mode === 'plan2d') {
    const aspectRatio = res.w / res.h;
    const halfH = Math.max(spanZ / 2, spanX / (2 * aspectRatio)) * 1.1;
    const halfW = halfH * aspectRatio;
    orthoCamera.left = -halfW;
    orthoCamera.right = halfW;
    orthoCamera.top = halfH;
    orthoCamera.bottom = -halfH;
    orthoCamera.position.set(centerX, 38, centerZ);
    orthoCamera.up.set(0, 0, -1);
    orthoCamera.lookAt(centerX, 0, centerZ);
    orthoCamera.updateProjectionMatrix();
    exportCam = orthoCamera;
  } else if (mode === 'iso') {
    const dist = Math.max(spanX, spanZ) * 0.95;
    camera.position.set(centerX + dist * 0.7, dist * 0.75, centerZ + dist * 0.75);
    camera.lookAt(centerX, 0.2, centerZ);
    camera.aspect = res.w / res.h;
    camera.updateProjectionMatrix();
    exportCam = camera;
  } else {
    camera.aspect = res.w / res.h;
    camera.updateProjectionMatrix();
    exportCam = camera;
  }

  renderer.setPixelRatio(1);
  renderer.setSize(res.w, res.h, false);
  sceneManager.renderOnce(exportCam);

  const dataUrl = renderer.domElement.toDataURL('image/png');
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
  const filename = `nano_banana_${mode}_${aspect.replace(':', 'x')}_${stamp}.png`;
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  a.click();

  renderer.setPixelRatio(prevPixelRatio);
  renderer.setSize(prevWidth, prevHeight, true);
  camera.position.copy(prevCamPos);
  camera.quaternion.copy(prevCamQuat);
  camera.aspect = prevCamAspect;
  camera.updateProjectionMatrix();

  sceneManager.setWallMode(prevState.isFullWalls);
  sceneManager.setCeilingVisible(prevState.showCeiling);
  sceneManager.setClayMode(prevState.clayMode);
  sceneManager.setLabelsVisible(prevState.showLabels);
  sceneManager.setItemLabelsVisible(prevState.showItemLabels);
  editorControls.setGizmoVisible(true);
  sceneManager.renderOnce(camera);

  return filename;
}

export function generateNanoBananaPrompt(
  sceneManager: SceneManager,
  opts: PromptOptions = {}
): string {
  const {
    style = 'photo',
    lang = 'fr',
    mode = 'current',
    fullWalls = false,
    clayMode = false,
  } = opts;

  const visible = sceneManager.getVisibleItemsInFrustum(mode);
  const zoneCounts = new Map<string, number>();
  for (const item of visible) {
    zoneCounts.set(item.zone, (zoneCounts.get(item.zone) ?? 0) + 1);
  }
  const topZones = Array.from(zoneCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([z]) => z);

  const itemsList = visible.slice(0, 26).map((it) => {
    const wCm = Math.round(it.w * 100);
    const dCm = Math.round(it.d * 100);
    const hCm = Math.round(it.h * 100);
    if (lang === 'en') {
      return `- ${it.name} (${it.zone}, ${it.hPosEn}): ${wCm}×${dCm}×${hCm} cm, ${it.colorLabel}`;
    }
    return `- ${it.name} (${it.zone}, ${it.hPos}) : ${wCm}×${dCm}×${hCm} cm, ${it.colorLabel}`;
  });

  if (lang === 'en') {
    const styleMap: Record<string, string> = {
      photo: 'Ultra-realistic architectural photography, natural daylight coming through the windows, authentic materials (oak wood, matte black steel, gray porcelain tile, soft fabrics), global illumination, 24mm architectural lens, no distortion.',
      scandi: 'Warm contemporary Scandinavian interior photography, soft natural morning light, oak wood textures, clean white plaster walls, cozy realistic shadows, editorial design magazine quality.',
      cutaway: 'High-end architectural 3D cutaway visualization, clean sunlit softbox lighting, crisp geometry, realistic material textures on floors, walls and furniture, professional real-estate presentation.',
      studio: 'Clean minimalist architectural scale model photography in a bright daylight studio, subtle soft shadows, refined matte wood and neutral plaster materials.',
    };
    const modeDesc =
      mode === 'plan2d'
        ? 'Strict top-down orthographic floor plan view (no perspective distortion).'
        : mode === 'iso'
          ? 'Isometric 3/4 architectural overview of the floor plan and outdoor area.'
          : `Exact camera angle matching the reference 3D capture${fullWalls ? ' with full-height 2.50 m walls' : ' in cutaway view'}.`;

    return [
      'Using the attached 3D layout image as strict structural and spatial reference, create a photorealistic render.',
      'CRITICAL: Keep exact room proportions, wall openings, door/window placements, and every furniture position and orientation identical to the reference image.',
      '',
      `Viewpoint: ${modeDesc}`,
      `Main visible areas: ${topZones.join(', ') || 'Main living space'}.`,
      clayMode ? 'Note: Reference image is a neutral clay massing model; apply realistic architectural finishes matching the materials list below.' : '',
      '',
      'Visible furniture and fixtures to render accurately:',
      itemsList.join('\n') || '- Render strictly what appears in the reference image.',
      '',
      `Style & Lighting: ${styleMap[style] ?? styleMap['photo']}`,
      'Negative constraints: No text labels, no watermarks, no extra rooms, no invented furniture blocking doorways or walkways.',
    ]
      .filter(Boolean)
      .join('\n');
  }

  const styleMapFr: Record<string, string> = {
    photo: 'Photographie d\'architecture ultra-réaliste, lumière naturelle traversant les baies vitrées, matériaux authentiques (chêne clair/moyen, acier noir mat, carrelage gris, tissus doux), ombres réalistes, objectif 24 mm sans déformation.',
    scandi: 'Photo d\'intérieur contemporaine et chaleureuse d\'inspiration scandinave, lumière douce du matin, boiseries chêne naturel, murs enduits blanc cassé, ambiance magazine de décoration.',
    cutaway: 'Rendu 3D d\'architecte en coupe haut de gamme, éclairage naturel équilibré, arêtes nettes, textures réalistes sur les sols, murs et meubles, présentation immobilière professionnelle.',
    studio: 'Photographie de maquette d\'architecte minimaliste en studio lumineux, ombres douces, matériaux mats raffinés bois clair et plâtre neutre.',
  };
  const modeDescFr =
    mode === 'plan2d'
      ? 'Vue de dessus strictement orthographique en plan 2D (sans déformation de perspective).'
      : mode === 'iso'
        ? 'Vue axonométrique 3/4 d\'ensemble du logement et des extérieurs.'
        : `Angle de caméra strictement identique à la capture 3D fournie${fullWalls ? ' avec murs complets hauteur 2,50 m' : ' en vue en coupe'}.`;

  return [
    'À partir de l\'image 3D ci-jointe utilisée comme référence géométrique stricte, génère un visuel réaliste.',
    'IMPORTANT : conserve exactement les proportions des pièces, l\'emplacement des murs/ouvertures/fenêtres et la position ainsi que l\'orientation de chaque meuble visibles sur la référence.',
    '',
    `Point de vue : ${modeDescFr}`,
    `Zones principales visibles : ${topZones.join(', ') || 'Pièce principale'}.`,
    clayMode ? 'Note : la référence est une maquette neutre (clay) ; applique les finitions et matériaux réalistes indiqués ci-dessous.' : '',
    '',
    'Éléments visibles à respecter fidèlement :',
    itemsList.join('\n') || '- Respecter strictement tous les éléments présents sur l\'image de référence.',
    '',
    `Style & Lumière : ${styleMapFr[style] ?? styleMapFr['photo']}`,
    'À éviter : aucune étiquette texte, aucun filigrane, aucune pièce ajoutée, aucun meuble inventé bloquant les passages.',
  ]
    .filter(Boolean)
    .join('\n');
}
