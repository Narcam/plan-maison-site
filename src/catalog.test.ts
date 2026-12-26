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

import { CATALOG } from './catalog.ts';
import {
  createRoundedBox,
  createCushion,
  createTaperedLeg,
  createHandle,
  createFramePanel,
} from './catalog-helpers.ts';
import { buildHouseStructure } from './structure.ts';
import { createDemoPlan } from './data/demoPlan.ts';
import { COLOR_PALETTE, MAT, getMaterial } from './materials.ts';
import {
  computeCompassRotationDeg,
  GROUND_SUPPORT_TYPES,
  migrateLegacyCorridorMirror,
  renameRoomLabelInList,
} from './scene-manager.ts';

describe('Cuisine : verrière ouverte et meuble haut marron/noir', () => {
  it('verriere_module ne contient aucun panneau vitré (MAT.glass)', () => {
    const def = CATALOG['verriere_module'];
    expect(def).toBeDefined();
    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      MAT.blackMetal,
      MAT
    );
    let glassCount = 0;
    g.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material === MAT.glass) {
        glassCount++;
      }
    });
    expect(glassCount).toBe(0);
    expect(g.children.length).toBeGreaterThanOrEqual(5);
  });

  it('kitchen_upper pilote le caisson, la niche ouverte et les étagères murales via primaryMat (lightOak) avec 4 portes noires fixes et poignées alu', () => {
    const def = CATALOG['kitchen_upper'];
    expect(def).toBeDefined();
    expect(def.defaultColor).toBe('lightOak');

    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      MAT.lightOak,
      MAT
    );
    const meshes = g.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
    const woodMeshes = meshes.filter((m) => m.material === MAT.lightOak);
    const doorMeshes = meshes.filter((m) => m.material === MAT.charcoal);
    const handleMeshes = meshes.filter((m) => m.material === MAT.silver);

    // 2 caissons + 5 panneaux niche ouverte gauche + 1 panneau dorsal étagères + 2 tablettes droites
    expect(woodMeshes.length).toBe(10);
    expect(doorMeshes.length).toBe(4);
    expect(handleMeshes.length).toBe(4);

    // Porte gauche (au-dessus de la niche livres) plus courte que les 3 autres portes
    const doorBoxes = doorMeshes
      .map((m) => new THREE.Box3().setFromObject(m))
      .sort((a, b) => a.min.x - b.min.x);
    const firstDoorH = doorBoxes[0].max.y - doorBoxes[0].min.y;
    const secondDoorH = doorBoxes[1].max.y - doorBoxes[1].min.y;
    expect(firstDoorH).toBeLessThan(secondDoorH * 0.75);

    // Aucun Z-fighting entre les caissons bois et les 4 portes noires
    const carcassBox = new THREE.Box3().setFromObject(woodMeshes[0]);
    for (const db of doorBoxes) {
      expect(db.min.z - carcassBox.max.z).toBeGreaterThanOrEqual(0.004);
    }

    // Changement de couleur via primaryMat : portes restent MAT.charcoal et poignées MAT.silver
    const gCustom = def.buildMesh(
      def.defaultDims.w * 1.15,
      def.defaultDims.h,
      def.defaultDims.d,
      MAT.mediumOak,
      MAT
    );
    const customMeshes = gCustom.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
    expect(customMeshes.filter((m) => m.material === MAT.mediumOak).length).toBe(10);
    expect(customMeshes.filter((m) => m.material === MAT.charcoal).length).toBe(4);
    expect(customMeshes.filter((m) => m.material === MAT.silver).length).toBe(4);
  });

  it('oven_column pilote le caisson via primaryMat (lightOak) avec portes noires fixes décalées en -Z et façades électroménager conservées', () => {
    const def = CATALOG['oven_column'];
    expect(def).toBeDefined();
    expect(def.defaultColor).toBe('lightOak');

    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      MAT.lightOak,
      MAT
    );
    const meshes = g.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
    const carcassMeshes = meshes.filter((m) => m.material === MAT.lightOak);
    const doorMeshes = meshes.filter((m) => m.material === MAT.charcoal);
    const applianceMeshes = meshes.filter((m) => m.material === MAT.silver);

    expect(carcassMeshes.length).toBe(1);
    expect(doorMeshes.length).toBe(2);
    expect(applianceMeshes.length).toBe(2);

    const carcassBox = new THREE.Box3().setFromObject(carcassMeshes[0]);
    for (const door of doorMeshes) {
      const doorBox = new THREE.Box3().setFromObject(door);
      expect(carcassBox.min.z - doorBox.max.z).toBeGreaterThanOrEqual(0.005);
      // Aucun chevauchement vertical avec le four (0.85..1.38) ou le micro-ondes (1.42..1.78)
      for (const app of applianceMeshes) {
        const appBox = new THREE.Box3().setFromObject(app);
        const overlapsY = doorBox.min.y < appBox.max.y && doorBox.max.y > appBox.min.y;
        expect(overlapsY).toBe(false);
      }
    }

    // Changement dynamique de couleur via primaryMat : portes restent MAT.charcoal et appareils MAT.silver
    const gCustom = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      MAT.mediumOak,
      MAT
    );
    const customMeshes = gCustom.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
    expect(customMeshes.filter((m) => m.material === MAT.mediumOak).length).toBe(1);
    expect(customMeshes.filter((m) => m.material === MAT.charcoal).length).toBe(2);
    expect(customMeshes.filter((m) => m.material === MAT.silver).length).toBe(2);
  });
});

describe('Chaises vertes extérieures dissociées & nouveaux assets', () => {
  it('chaise_jardin_verte est autonome, catégorie exterieur, couche furniture', () => {
    const def = CATALOG['chaise_jardin_verte'];
    expect(def).toBeDefined();
    expect(def.category).toBe('exterieur');
    expect(def.layer).toBe('furniture');
    expect(def.defaultColor).toBe('sageGreen');

    const g = def.buildMesh(0.75, 0.90, 0.72, getMaterial(def.defaultColor), MAT);
    expect(g.children.length).toBeGreaterThanOrEqual(12);
  });

  it('déclare les sols modulaires et dénivelés sur la couche plan', () => {
    const planLayerTypes = [
      'sol_exterieur',
      'zone_pelouse',
      'zone_parking',
      'talus_pente',
      'muret_soutenement',
      'bordure_jardin',
      'escalier_exterieur_dalle',
      'brise_vue_cloture',
      'bordure_haie_basse',
    ];
    for (const type of planLayerTypes) {
      const def = CATALOG[type];
      expect(def, `Asset manquant : ${type}`).toBeDefined();
      expect(def.layer).toBe('plan');
      expect(def.category).toBe('exterieur');

      const gDefault = def.buildMesh(
        def.defaultDims.w,
        def.defaultDims.h,
        def.defaultDims.d,
        getMaterial(def.defaultColor),
        MAT
      );
      expect(gDefault.children.length).toBeGreaterThanOrEqual(1);

      const gResized = def.buildMesh(
        def.defaultDims.w * 1.4,
        Math.max(0.05, def.defaultDims.h * 0.8),
        def.defaultDims.d * 1.3,
        getMaterial(def.defaultColor),
        MAT
      );
      expect(gResized.children.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('construit tous les nouveaux mobiliers extérieurs sans erreur', () => {
    const furnitureTypes = [
      'outdoor_armchair',
      'chaise_jardin_verte',
      'trampoline_filet',
      'portique_balancoire',
      'panier_basket',
      'jardiniere_rectangulaire',
      'recuperateur_eau',
      'unite_clim_ext',
      'composteur_jardin',
      'haie_laurier',
      'banc_entree_ext',
      'table_housse_ext',
    ];
    for (const type of furnitureTypes) {
      const def = CATALOG[type];
      expect(def, `Asset manquant : ${type}`).toBeDefined();
      expect(def.category).toBe('exterieur');

      const g = def.buildMesh(
        def.defaultDims.w,
        def.defaultDims.h,
        def.defaultDims.d,
        getMaterial(def.defaultColor),
        MAT
      );
      expect(g.children.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('inclut les nouveaux matériaux extérieurs dans COLOR_PALETTE', () => {
    const requiredKeys = [
      'lawn',
      'gravel',
      'pavingBeige',
      'deckWood',
      'concreteBlock',
      'floorGarage',
      'fenceGreen',
    ];
    for (const key of requiredKeys) {
      const entry = COLOR_PALETTE.find((c) => c.key === key);
      expect(entry, `Palette manquante : ${key}`).toBeDefined();
    }
  });
});

describe('Voiture citadine refondue et 6 nouveaux assets (étendoir, panière, guitare, chat, lit simple sans tête, store banne)', () => {
  const countMeshesByMat = (root: THREE.Object3D, mat: THREE.Material): number => {
    let count = 0;
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material === mat) {
        count++;
      }
    });
    return count;
  };

  it('car conserve son ID technique, améliore le rendu citadine et réagit à primaryMat et au redimensionnement', () => {
    const def = CATALOG['car'];
    expect(def).toBeDefined();
    expect(def.type).toBe('car');
    expect(def.category).toBe('exterieur');
    expect(def.layer).toBe('furniture');
    expect(def.defaultColor).toBe('carSlate');
    expect(COLOR_PALETTE.find((c) => c.key === 'carSlate')).toBeDefined();

    const gDefault = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      getMaterial(def.defaultColor),
      MAT
    );
    const boxDefault = new THREE.Box3().setFromObject(gDefault);
    expect(boxDefault.min.y).toBeGreaterThanOrEqual(-0.01);
    expect(boxDefault.min.y).toBeLessThanOrEqual(0.02);
    expect(boxDefault.max.y).toBeLessThanOrEqual(def.defaultDims.h + 0.03);
    expect(countMeshesByMat(gDefault, MAT.carSlate)).toBeGreaterThanOrEqual(3);
    expect(countMeshesByMat(gDefault, MAT.tintedGlass)).toBe(4);
    expect(countMeshesByMat(gDefault, MAT.ornamentRed)).toBe(2);
    expect(countMeshesByMat(gDefault, MAT.ceramicWhite)).toBe(2);
    expect(countMeshesByMat(gDefault, MAT.silver)).toBeGreaterThanOrEqual(8);

    // Compatibilité dimensions existantes (3.90 × 1.30 × 1.60) et redimensionnement
    const gLegacy = def.buildMesh(3.90, 1.30, 1.60, MAT.silver, MAT);
    expect(new THREE.Box3().setFromObject(gLegacy).min.y).toBeGreaterThanOrEqual(-0.01);

    const gCustom = def.buildMesh(4.10, 1.65, 1.80, MAT.burgundy, MAT);
    expect(countMeshesByMat(gCustom, MAT.burgundy)).toBe(countMeshesByMat(gDefault, MAT.carSlate));
    expect(countMeshesByMat(gCustom, MAT.carSlate)).toBe(0);
    expect(countMeshesByMat(gCustom, MAT.tintedGlass)).toBe(4);
    expect(countMeshesByMat(gCustom, MAT.ornamentRed)).toBe(2);
  });

  it('etendoir_linge est paramétrique, layer furniture, ancré au sol et piloté par primaryMat', () => {
    const def = CATALOG['etendoir_linge'];
    expect(def).toBeDefined();
    expect(def.category).toBe('exterieur');
    expect(def.layer).toBe('furniture');
    expect(def.defaultColor).toBe('teal');

    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      getMaterial(def.defaultColor),
      MAT
    );
    const b = new THREE.Box3().setFromObject(g);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.005);
    expect(b.min.y).toBeLessThanOrEqual(0.015);
    expect(b.max.y).toBeLessThanOrEqual(def.defaultDims.h + 0.02);
    expect(countMeshesByMat(g, MAT.whiteFrame)).toBe(5);

    const gResized = def.buildMesh(2.20, 1.45, 0.55, MAT.aluBlue, MAT);
    expect(countMeshesByMat(gResized, MAT.aluBlue)).toBe(countMeshesByMat(g, MAT.teal));
    expect(countMeshesByMat(gResized, MAT.teal)).toBe(0);
    expect(new THREE.Box3().setFromObject(gResized).max.y).toBeLessThanOrEqual(1.47);
  });

  it('paniere_linge est paramétrique, layer furniture, avec couvercle, poignée noire et anses corde', () => {
    const def = CATALOG['paniere_linge'];
    expect(def).toBeDefined();
    expect(def.category).toBe('sdb');
    expect(def.layer).toBe('furniture');
    expect(def.defaultColor).toBe('lightOak');

    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      getMaterial(def.defaultColor),
      MAT
    );
    const b = new THREE.Box3().setFromObject(g);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.005);
    expect(b.min.y).toBeLessThanOrEqual(0.01);
    expect(b.max.y).toBeLessThanOrEqual(def.defaultDims.h + 0.02);
    expect(countMeshesByMat(g, MAT.blackMetal)).toBe(1);
    expect(countMeshesByMat(g, MAT.wallInt)).toBe(2);

    const gResized = def.buildMesh(0.55, 0.72, 0.40, MAT.ceramicWhite, MAT);
    // La largeur accrue génère davantage de lattes, toutes pilotées par primaryMat
    expect(countMeshesByMat(gResized, MAT.ceramicWhite)).toBeGreaterThan(
      countMeshesByMat(g, MAT.lightOak)
    );
    expect(countMeshesByMat(gResized, MAT.lightOak)).toBe(0);
  });

  it('guitare est paramétrique, layer furniture, posée sur son trépied noir et recolorable via primaryMat', () => {
    const def = CATALOG['guitare'];
    expect(def).toBeDefined();
    expect(def.category).toBe('salon');
    expect(def.layer).toBe('furniture');
    expect(def.defaultColor).toBe('guitarSunburst');

    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      getMaterial(def.defaultColor),
      MAT
    );
    const b = new THREE.Box3().setFromObject(g);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.005);
    expect(b.min.y).toBeLessThanOrEqual(0.015);
    expect(countMeshesByMat(g, MAT.guitarSunburst)).toBe(1);
    expect(countMeshesByMat(g, MAT.silver)).toBe(6);
    expect(countMeshesByMat(g, MAT.chrome)).toBeGreaterThanOrEqual(12);
    expect(countMeshesByMat(g, MAT.blackMetal)).toBeGreaterThanOrEqual(5);

    const gResized = def.buildMesh(0.50, 1.18, 0.42, MAT.burgundy, MAT);
    expect(countMeshesByMat(gResized, MAT.burgundy)).toBe(1);
    expect(countMeshesByMat(gResized, MAT.guitarSunburst)).toBe(0);
  });

  it('chat_dormant est posé à plat sans coussin (y = 0) et pelage piloté par primaryMat (charcoal par défaut)', () => {
    const def = CATALOG['chat_dormant'];
    expect(def).toBeDefined();
    expect(def.category).toBe('salon');
    expect(def.layer).toBe('furniture');
    expect(def.defaultColor).toBe('charcoal');
    expect(def.defaultDims).toEqual({ w: 0.42, h: 0.18, d: 0.36 });

    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      getMaterial(def.defaultColor),
      MAT
    );
    const b = new THREE.Box3().setFromObject(g);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.001);
    expect(b.min.y).toBeLessThanOrEqual(0.002);
    expect(b.max.y).toBeLessThanOrEqual(def.defaultDims.h + 0.02);
    expect(countMeshesByMat(g, MAT.charcoal)).toBeGreaterThanOrEqual(10);

    const gGinger = def.buildMesh(0.50, 0.22, 0.42, MAT.lightOak, MAT);
    expect(countMeshesByMat(gGinger, MAT.lightOak)).toBe(countMeshesByMat(g, MAT.charcoal));
    expect(countMeshesByMat(gGinger, MAT.charcoal)).toBe(0);
  });

  it('lit_simple_sans_tete est paramétrique, layer furniture, strictement sans tête de lit avec 1 oreiller et couette pilotée par primaryMat', () => {
    const def = CATALOG['lit_simple_sans_tete'];
    expect(def).toBeDefined();
    expect(def.category).toBe('chambres');
    expect(def.layer).toBe('furniture');
    expect(def.defaultDims).toEqual({ w: 0.90, h: 0.50, d: 1.90 });
    expect(def.defaultColor).toBe('fabricBlue');

    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      getMaterial(def.defaultColor),
      MAT
    );
    const b = new THREE.Box3().setFromObject(g);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.001);
    expect(b.min.y).toBeLessThanOrEqual(0.002);
    expect(b.max.y).toBeLessThanOrEqual(def.defaultDims.h + 0.002);
    expect(b.min.x).toBeGreaterThanOrEqual(-def.defaultDims.w / 2 - 0.002);
    expect(b.max.x).toBeLessThanOrEqual(def.defaultDims.w / 2 + 0.002);
    expect(b.min.z).toBeGreaterThanOrEqual(-def.defaultDims.d / 2 - 0.002);
    expect(b.max.z).toBeLessThanOrEqual(def.defaultDims.d / 2 + 0.002);

    // 4 pieds bois foncé + 1 cadre chêne clair + 2 volumes blancs (1 matelas + 1 oreiller) + 1 couette
    expect(countMeshesByMat(g, MAT.darkWood)).toBe(4);
    expect(countMeshesByMat(g, MAT.lightOak)).toBe(1);
    expect(countMeshesByMat(g, MAT.ceramicWhite)).toBe(2);
    expect(countMeshesByMat(g, MAT.fabricBlue)).toBe(1);

    // Redimensionnement + changement de primaryMat
    const gResized = def.buildMesh(1.00, 0.55, 2.00, MAT.fabricBeige, MAT);
    const bResized = new THREE.Box3().setFromObject(gResized);
    expect(bResized.max.y).toBeLessThanOrEqual(0.552);
    expect(bResized.max.x - bResized.min.x).toBeCloseTo(1.00, 2);
    expect(bResized.max.z - bResized.min.z).toBeCloseTo(2.00, 2);
    expect(countMeshesByMat(gResized, MAT.fabricBeige)).toBe(1);
    expect(countMeshesByMat(gResized, MAT.fabricBlue)).toBe(0);
    expect(countMeshesByMat(gResized, MAT.ceramicWhite)).toBe(2);
  });

  it('store_banne est autonome, layer plan, paramétrique, incliné vers +Z avec toile pilotée par primaryMat', () => {
    const def = CATALOG['store_banne'];
    expect(def).toBeDefined();
    expect(def.category).toBe('exterieur');
    expect(def.layer).toBe('plan');
    expect(def.defaultY).toBe(2.00);
    expect(def.defaultDims).toEqual({ w: 4.00, h: 0.35, d: 2.50 });
    expect(def.defaultColor).toBe('awning');

    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      getMaterial(def.defaultColor),
      MAT
    );
    const b = new THREE.Box3().setFromObject(g);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.002);
    expect(b.max.y).toBeLessThanOrEqual(def.defaultDims.h + 0.002);
    expect(b.min.x).toBeGreaterThanOrEqual(-def.defaultDims.w / 2 - 0.002);
    expect(b.max.x).toBeLessThanOrEqual(def.defaultDims.w / 2 + 0.002);
    expect(b.min.z).toBeGreaterThanOrEqual(-def.defaultDims.d / 2 - 0.002);
    expect(b.max.z).toBeLessThanOrEqual(def.defaultDims.d / 2 + 0.002);

    // Toile inclinée + lambrequin pilotés par primaryMat
    expect(countMeshesByMat(g, MAT.awning)).toBe(2);
    // Coffre + barre avant + 2 segments × 2 bras articulés
    expect(countMeshesByMat(g, MAT.whiteFrame)).toBeGreaterThanOrEqual(7);
    // Joues coffre + tube d'enroulement + embouts + étriers + coudes
    expect(countMeshesByMat(g, MAT.silver)).toBeGreaterThanOrEqual(11);

    // Redimensionnement (adapté au store existant 2.20 × 0.35 × 1.25) + recoloration
    const gResized = def.buildMesh(2.20, 0.35, 1.25, MAT.teal, MAT);
    const bResized = new THREE.Box3().setFromObject(gResized);
    expect(bResized.min.y).toBeGreaterThanOrEqual(-0.002);
    expect(bResized.max.y).toBeLessThanOrEqual(0.352);
    expect(bResized.max.x - bResized.min.x).toBeCloseTo(2.20, 2);
    expect(bResized.max.z - bResized.min.z).toBeCloseTo(1.25, 2);
    expect(countMeshesByMat(gResized, MAT.teal)).toBe(2);
    expect(countMeshesByMat(gResized, MAT.awning)).toBe(0);

    // Redimensionnement compact (1.50 × 0.20 × 1.00) sans débordement vertical
    const gSmall = def.buildMesh(1.50, 0.20, 1.00, MAT.burgundy, MAT);
    const bSmall = new THREE.Box3().setFromObject(gSmall);
    expect(bSmall.min.y).toBeGreaterThanOrEqual(-0.002);
    expect(bSmall.max.y).toBeLessThanOrEqual(0.202);
  });
});

describe('10 nouveaux assets catalogue (références 2026-12-26)', () => {
  const countMeshesByMat = (root: THREE.Object3D, mat: THREE.Material): number => {
    let count = 0;
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material === mat) {
        count++;
      }
    });
    return count;
  };

  const expectedAssets: Array<{
    type: string;
    category: string;
    defaultY: number;
    defaultColor: string;
    minMeshes: number;
    altColor: string;
    resizedDims: { w: number; h: number; d: number };
    smallDims: { w: number; h: number; d: number };
  }> = [
    {
      type: 'panier_chat',
      category: 'salon',
      defaultY: 0,
      defaultColor: 'wicker',
      minMeshes: 5,
      altColor: 'sofaGray',
      resizedDims: { w: 0.72, h: 0.25, d: 0.56 },
      smallDims: { w: 0.36, h: 0.12, d: 0.28 },
    },
    {
      type: 'guitare_electrique',
      category: 'salon',
      defaultY: 0,
      defaultColor: 'guitarDarkGreen',
      minMeshes: 20,
      altColor: 'burgundy',
      resizedDims: { w: 0.48, h: 1.25, d: 0.42 },
      smallDims: { w: 0.28, h: 0.80, d: 0.26 },
    },
    {
      type: 'miroir_wc',
      category: 'wc',
      defaultY: 1.15,
      defaultColor: 'blackMetal',
      minMeshes: 7,
      altColor: 'lightOak',
      resizedDims: { w: 0.65, h: 0.90, d: 0.06 },
      smallDims: { w: 0.30, h: 0.42, d: 0.03 },
    },
    {
      type: 'table_repasser',
      category: 'chambres',
      defaultY: 0,
      defaultColor: 'wallInt',
      minMeshes: 15,
      altColor: 'fabricBlue',
      resizedDims: { w: 1.75, h: 0.98, d: 0.48 },
      smallDims: { w: 1.00, h: 0.65, d: 0.30 },
    },
    {
      type: 'derouleur_pq',
      category: 'wc',
      defaultY: 0.70,
      defaultColor: 'blackMetal',
      minMeshes: 6,
      altColor: 'silver',
      resizedDims: { w: 0.22, h: 0.15, d: 0.16 },
      smallDims: { w: 0.12, h: 0.08, d: 0.09 },
    },
    {
      type: 'brosse_wc',
      category: 'wc',
      defaultY: 0,
      defaultColor: 'lightOak',
      minMeshes: 5,
      altColor: 'darkWood',
      resizedDims: { w: 0.16, h: 0.50, d: 0.16 },
      smallDims: { w: 0.08, h: 0.28, d: 0.08 },
    },
    {
      type: 'poubelle_wc',
      category: 'wc',
      defaultY: 0,
      defaultColor: 'blackMetal',
      minMeshes: 6,
      altColor: 'ceramicWhite',
      resizedDims: { w: 0.26, h: 0.35, d: 0.30 },
      smallDims: { w: 0.14, h: 0.18, d: 0.18 },
    },
    {
      type: 'porte_serviette',
      category: 'wc',
      defaultY: 1.25,
      defaultColor: 'lightOak',
      minMeshes: 13,
      altColor: 'darkWood',
      resizedDims: { w: 0.60, h: 0.12, d: 0.10 },
      smallDims: { w: 0.28, h: 0.06, d: 0.05 },
    },
    {
      type: 'gamelles_chat',
      category: 'cuisine',
      defaultY: 0,
      defaultColor: 'rearFurniture',
      minMeshes: 10,
      altColor: 'sageGreen',
      resizedDims: { w: 0.58, h: 0.09, d: 0.38 },
      smallDims: { w: 0.32, h: 0.05, d: 0.20 },
    },
    {
      type: 'tabouret_bois',
      category: 'cuisine',
      defaultY: 0,
      defaultColor: 'lightOak',
      minMeshes: 10,
      altColor: 'darkWood',
      resizedDims: { w: 0.56, h: 0.62, d: 0.48 },
      smallDims: { w: 0.32, h: 0.36, d: 0.28 },
    },
  ];

  it('enregistre les 10 nouveaux assets avec layer furniture, catégories et poses adaptées', () => {
    for (const spec of expectedAssets) {
      const def = CATALOG[spec.type];
      expect(def, `Asset manquant : ${spec.type}`).toBeDefined();
      expect(def.layer).toBe('furniture');
      expect(def.category).toBe(spec.category);
      expect(def.defaultY).toBe(spec.defaultY);
      expect(def.defaultColor).toBe(spec.defaultColor);
      expect(getMaterial(def.defaultColor)).toBeDefined();
    }
  });

  it('respecte les bornes paramétriques (w, h, d), le redimensionnement et primaryMat dynamique', () => {
    for (const spec of expectedAssets) {
      const def = CATALOG[spec.type];
      const primary = getMaterial(def.defaultColor);
      const alt = getMaterial(spec.altColor);

      const gDefault = def.buildMesh(
        def.defaultDims.w,
        def.defaultDims.h,
        def.defaultDims.d,
        primary,
        MAT
      );
      let meshCount = 0;
      gDefault.traverse((o) => {
        if (o instanceof THREE.Mesh) meshCount++;
      });
      expect(meshCount, `${spec.type} meshCount`).toBeGreaterThanOrEqual(spec.minMeshes);

      const bDefault = new THREE.Box3().setFromObject(gDefault);
      expect(bDefault.min.y, `${spec.type} min.y`).toBeGreaterThanOrEqual(-0.015);
      expect(bDefault.max.y, `${spec.type} max.y`).toBeLessThanOrEqual(def.defaultDims.h + 0.02);
      expect(bDefault.min.x, `${spec.type} min.x`).toBeGreaterThanOrEqual(-def.defaultDims.w / 2 - 0.025);
      expect(bDefault.max.x, `${spec.type} max.x`).toBeLessThanOrEqual(def.defaultDims.w / 2 + 0.025);
      expect(bDefault.min.z, `${spec.type} min.z`).toBeGreaterThanOrEqual(-def.defaultDims.d / 2 - 0.025);
      expect(bDefault.max.z, `${spec.type} max.z`).toBeLessThanOrEqual(def.defaultDims.d / 2 + 0.025);

      const origPrimaryCount = countMeshesByMat(gDefault, primary);
      expect(origPrimaryCount, `${spec.type} utilise primaryMat`).toBeGreaterThanOrEqual(1);

      // Test redimensionnement agrandi + changement dynamique de primaryMat
      const gResized = def.buildMesh(
        spec.resizedDims.w,
        spec.resizedDims.h,
        spec.resizedDims.d,
        alt,
        MAT
      );
      const bResized = new THREE.Box3().setFromObject(gResized);
      expect(bResized.min.y, `${spec.type} resized min.y`).toBeGreaterThanOrEqual(-0.02);
      expect(bResized.max.y, `${spec.type} resized max.y`).toBeLessThanOrEqual(spec.resizedDims.h + 0.03);
      expect(countMeshesByMat(gResized, alt), `${spec.type} alt primaryMat`).toBe(origPrimaryCount);
      expect(countMeshesByMat(gResized, primary), `${spec.type} zero ancien primaryMat`).toBe(0);

      // Test redimensionnement compact (mode Redim. S)
      const gSmall = def.buildMesh(
        spec.smallDims.w,
        spec.smallDims.h,
        spec.smallDims.d,
        primary,
        MAT
      );
      const bSmall = new THREE.Box3().setFromObject(gSmall);
      expect(Number.isFinite(bSmall.min.y), `${spec.type} small finite`).toBe(true);
      expect(bSmall.max.y, `${spec.type} small max.y`).toBeLessThanOrEqual(spec.smallDims.h + 0.03);
    }
  });

  it('miroir_wc décale la surface miroir vers +Z par rapport au fond (anti Z-fighting)', () => {
    const def = CATALOG['miroir_wc'];
    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      getMaterial(def.defaultColor),
      MAT
    );
    const meshes: THREE.Mesh[] = [];
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) meshes.push(o);
    });
    const backing = meshes.find((m) => m.material === MAT.charcoal);
    const mirror = meshes.find((m) => m.material === MAT.mirror);
    expect(backing).toBeDefined();
    expect(mirror).toBeDefined();
    const backBox = new THREE.Box3().setFromObject(backing!);
    const mirBox = new THREE.Box3().setFromObject(mirror!);
    expect(mirBox.min.z - backBox.max.z).toBeGreaterThanOrEqual(0.003);
  });

  it('guitare_electrique utilise le matériau flammé vert sombre et possède micros HSS, manche et trépied en A', () => {
    const def = CATALOG['guitare_electrique'];
    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      getMaterial(def.defaultColor),
      MAT
    );
    expect(countMeshesByMat(g, MAT.guitarDarkGreen)).toBe(1);
    expect(countMeshesByMat(g, MAT.clayNeutral)).toBe(1); // pickguard
    expect(countMeshesByMat(g, MAT.mediumOak)).toBeGreaterThanOrEqual(4); // binding, neck, fretboard, headstock
    expect(countMeshesByMat(g, MAT.chrome)).toBeGreaterThanOrEqual(15); // bridge, whammy, 6 tuners
    expect(countMeshesByMat(g, MAT.silver)).toBe(6); // 6 strings
  });
});

describe('computeCompassRotationDeg (N=-X, E=-Z, S=+X, O=+Z)', () => {
  it('oriente correctement les 4 points cardinaux en sens horaire', () => {
    // Regard vers le Nord (-X, parking / porte de garage) -> N en haut (0°)
    expect(computeCompassRotationDeg(-1, 0, 0, 0)).toBeCloseTo(0, 4);
    // Regard vers l'Est (-Z, fond garage / appentis) -> N à gauche (-90°)
    expect(computeCompassRotationDeg(0, -1, 0, 0)).toBeCloseTo(-90, 4);
    // Regard vers le Sud (+X, chambres des enfants) -> N en bas (180°)
    expect(computeCompassRotationDeg(1, 0, 0, 0)).toBeCloseTo(180, 4);
    // Regard vers l'Ouest (+Z, terrasse / salon) -> N à droite (+90°)
    expect(computeCompassRotationDeg(0, 1, 0, 0)).toBeCloseTo(90, 4);
  });

  it('utilise le vecteur up en vue verticale 2D', () => {
    // Plan 2D avec -Z (Est) en haut -> N à gauche (-90°)
    expect(computeCompassRotationDeg(0, 0, 0, -1)).toBeCloseTo(-90, 4);
    // Plan 2D avec -X (Nord) en haut -> N en haut (0°)
    expect(computeCompassRotationDeg(0, 0, -1, 0)).toBeCloseTo(0, 4);
    // Plan 2D avec +X (Sud) en haut -> N en bas (180°)
    expect(computeCompassRotationDeg(0, 0, 1, 0)).toBeCloseTo(180, 4);
    // Plan 2D avec +Z (Ouest) en haut -> N à droite (+90°)
    expect(computeCompassRotationDeg(0, 0, 0, 1)).toBeCloseTo(90, 4);
  });
});

describe('6 évolutions d\'assets (4 nouveaux + refonte lave-mains WC & baignoire)', () => {
  const countMeshesByMat = (root: THREE.Object3D, mat: THREE.Material): number => {
    let count = 0;
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material === mat) {
        count++;
      }
    });
    return count;
  };

  it('table_repasser_debout est vertical, paramétrique, layer furniture et piloté par primaryMat', () => {
    const def = CATALOG['table_repasser_debout'];
    expect(def).toBeDefined();
    expect(def.category).toBe('chambres');
    expect(def.layer).toBe('furniture');
    expect(def.defaultY).toBe(0);
    expect(def.defaultColor).toBe('wallInt');

    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      getMaterial(def.defaultColor),
      MAT
    );
    const b = new THREE.Box3().setFromObject(g);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.005);
    expect(b.max.y).toBeLessThanOrEqual(def.defaultDims.h + 0.015);
    expect(countMeshesByMat(g, MAT.wallInt)).toBe(1);
    expect(countMeshesByMat(g, MAT.pinWood)).toBe(1);
    expect(countMeshesByMat(g, MAT.whiteFrame)).toBeGreaterThanOrEqual(10);

    const gCustom = def.buildMesh(0.50, 1.60, 0.18, MAT.fabricBlue, MAT);
    const bCustom = new THREE.Box3().setFromObject(gCustom);
    expect(bCustom.min.y).toBeGreaterThanOrEqual(-0.005);
    expect(bCustom.max.y).toBeLessThanOrEqual(1.615);
    expect(countMeshesByMat(gCustom, MAT.fabricBlue)).toBe(1);
    expect(countMeshesByMat(gCustom, MAT.wallInt)).toBe(0);
  });

  it('robot_aspirateur inclut tourelle LiDAR, pare-chocs et station de charge discrète', () => {
    const def = CATALOG['robot_aspirateur'];
    expect(def).toBeDefined();
    expect(def.category).toBe('salon');
    expect(def.layer).toBe('furniture');
    expect(def.defaultY).toBe(0);
    expect(def.defaultColor).toBe('ceramicWhite');

    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      getMaterial(def.defaultColor),
      MAT
    );
    const b = new THREE.Box3().setFromObject(g);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.002);
    expect(b.max.y).toBeLessThanOrEqual(def.defaultDims.h + 0.01);
    expect(countMeshesByMat(g, MAT.ceramicWhite)).toBeGreaterThanOrEqual(2);
    expect(countMeshesByMat(g, MAT.carSlate)).toBe(1);
    expect(countMeshesByMat(g, MAT.whiteFrame)).toBe(2);
    expect(countMeshesByMat(g, MAT.softYellow)).toBe(2);

    const gCustom = def.buildMesh(0.42, 0.12, 0.48, MAT.charcoal, MAT);
    expect(countMeshesByMat(gCustom, MAT.ceramicWhite)).toBe(0);
    expect(new THREE.Box3().setFromObject(gCustom).max.y).toBeLessThanOrEqual(0.13);
  });

  it('caisson_bureau est paramétrique sur roulettes avec 2 tiroirs, poignées encastrées et serrure', () => {
    const def = CATALOG['caisson_bureau'];
    expect(def).toBeDefined();
    expect(def.category).toBe('salon');
    expect(def.layer).toBe('furniture');
    expect(def.defaultY).toBe(0);
    expect(def.defaultColor).toBe('darkWood');

    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      getMaterial(def.defaultColor),
      MAT
    );
    const b = new THREE.Box3().setFromObject(g);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.002);
    expect(b.max.y).toBeLessThanOrEqual(def.defaultDims.h + 0.005);
    expect(countMeshesByMat(g, MAT.darkWood)).toBe(3); // caisson + 2 façades tiroirs
    expect(countMeshesByMat(g, MAT.silver)).toBe(3); // 2 poignées + clé
    expect(countMeshesByMat(g, MAT.chrome)).toBe(1); // serrure

    const gCustom = def.buildMesh(0.50, 0.65, 0.58, MAT.lightOak, MAT);
    expect(countMeshesByMat(gCustom, MAT.lightOak)).toBe(3);
    expect(countMeshesByMat(gCustom, MAT.darkWood)).toBe(0);
  });

  it('sol_carrelage_60 respecte strictement l\'échelle UV 0,60 m × 0,60 m sans cloner la texture', () => {
    const def = CATALOG['sol_carrelage_60'];
    expect(def).toBeDefined();
    expect(def.category).toBe('archi');
    expect(def.layer).toBe('plan');
    expect(def.defaultY).toBe(-0.04);
    expect(def.defaultDims).toEqual({ w: 2.40, h: 0.04, d: 2.40 });
    expect(def.defaultColor).toBe('floorTile');
    expect(GROUND_SUPPORT_TYPES.has('sol_carrelage_60')).toBe(true);
    expect(COLOR_PALETTE.find((c) => c.key === 'floorTile')).toBeDefined();
    expect(MAT.floorTile.map?.repeat.x).toBeCloseTo(1, 5);
    expect(MAT.floorTile.map?.repeat.y).toBeCloseTo(1, 5);

    const getTopFaceUVSpan = (mesh: THREE.Mesh): { du: number; dv: number } => {
      const geom = mesh.geometry as THREE.BufferGeometry;
      const norm = geom.attributes.normal;
      const uv = geom.attributes.uv;
      let uMin = Infinity;
      let uMax = -Infinity;
      let vMin = Infinity;
      let vMax = -Infinity;
      for (let i = 0; i < norm.count; i++) {
        if (norm.getY(i) > 0.9) {
          const u = uv.getX(i);
          const v = uv.getY(i);
          uMin = Math.min(uMin, u);
          uMax = Math.max(uMax, u);
          vMin = Math.min(vMin, v);
          vMax = Math.max(vMax, v);
        }
      }
      return { du: uMax - uMin, dv: vMax - vMin };
    };

    const gDefault = def.buildMesh(2.40, 0.04, 2.40, MAT.floorTile, MAT);
    const meshDefault = gDefault.children[0] as THREE.Mesh;
    expect(meshDefault.material).toBe(MAT.floorTile);
    const bDefault = new THREE.Box3().setFromObject(gDefault);
    // Top flush with y = 0.00 when placed at defaultY = -0.04
    expect(bDefault.max.y + (def.defaultY ?? 0)).toBeCloseTo(0, 5);
    const spanDefault = getTopFaceUVSpan(meshDefault);
    expect(spanDefault.du).toBeCloseTo(2.40 / 0.60, 4);
    expect(spanDefault.dv).toBeCloseTo(2.40 / 0.60, 4);

    // Redimensionnement unilatéral : chaque carreau garde exactement 0,60 m × 0,60 m
    const gResized = def.buildMesh(3.60, 0.04, 1.80, MAT.floorTile, MAT);
    const meshResized = gResized.children[0] as THREE.Mesh;
    expect((meshResized.material as THREE.MeshStandardMaterial).map).toBe(MAT.floorTile.map);
    const spanResized = getTopFaceUVSpan(meshResized);
    expect(spanResized.du).toBeCloseTo(3.60 / 0.60, 4);
    expect(spanResized.dv).toBeCloseTo(1.80 / 0.60, 4);
  });

  it('hand_basin (refondu) supprime tout miroir et intègre vasque creusée, robinet gauche, siphon et hexagones', () => {
    const def = CATALOG['hand_basin'];
    expect(def).toBeDefined();
    expect(def.type).toBe('hand_basin');
    expect(def.category).toBe('wc');
    expect(def.defaultColor).toBe('ceramicWhite');

    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      getMaterial(def.defaultColor),
      MAT
    );
    expect(countMeshesByMat(g, MAT.mirror)).toBe(0);
    expect(countMeshesByMat(g, MAT.glass)).toBe(0);
    // Vasque creusée en plusieurs parois + barre porte-serviette
    expect(countMeshesByMat(g, MAT.ceramicWhite)).toBeGreaterThanOrEqual(7);
    // Robinet + siphon + bonde
    expect(countMeshesByMat(g, MAT.blackMetal)).toBeGreaterThanOrEqual(6);
    // Crédence hexagonale + serviette
    expect(countMeshesByMat(g, MAT.charcoal)).toBeGreaterThanOrEqual(7);

    const gCustom = def.buildMesh(0.48, 0.88, 0.28, MAT.lightOak, MAT);
    expect(countMeshesByMat(gCustom, MAT.lightOak)).toBeGreaterThanOrEqual(7);
    expect(countMeshesByMat(gCustom, MAT.ceramicWhite)).toBe(0);
    expect(countMeshesByMat(gCustom, MAT.mirror)).toBe(0);
  });

  it('bathtub (refondu) place le mitigeur chromé au centre du grand côté arrière (-Z)', () => {
    const def = CATALOG['bathtub'];
    expect(def).toBeDefined();
    expect(def.type).toBe('bathtub');
    expect(def.category).toBe('sdb');
    expect(def.defaultColor).toBe('ceramicWhite');

    const w = def.defaultDims.w;
    const h = def.defaultDims.h;
    const d = def.defaultDims.d;
    const g = def.buildMesh(w, h, d, getMaterial(def.defaultColor), MAT);

    const b = new THREE.Box3().setFromObject(g);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.002);

    // Meshes chromés situés au-dessus du rebord de la baignoire (mitigeur mural + douchette)
    const upperChromeBoxes: THREE.Box3[] = [];
    const lowerChromeBoxes: THREE.Box3[] = [];
    g.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material === MAT.chrome) {
        const mb = new THREE.Box3().setFromObject(obj);
        if (mb.min.y >= h - 0.01) {
          upperChromeBoxes.push(mb);
        } else {
          lowerChromeBoxes.push(mb);
        }
      }
    });
    expect(upperChromeBoxes.length).toBeGreaterThanOrEqual(6);
    expect(lowerChromeBoxes.length).toBeGreaterThanOrEqual(2); // bonde + trop-plein

    // Le mitigeur (barre horizontale la plus large en haut) doit être centré en X (|x| < 0.02) et côté mur arrière (-Z)
    const mixerBar = upperChromeBoxes.reduce((widest, cur) =>
      cur.max.x - cur.min.x > widest.max.x - widest.min.x ? cur : widest
    );
    const mixerCenterX = (mixerBar.min.x + mixerBar.max.x) / 2;
    const mixerCenterZ = (mixerBar.min.z + mixerBar.max.z) / 2;
    expect(Math.abs(mixerCenterX)).toBeLessThan(0.02);
    expect(mixerCenterZ).toBeLessThan(-d / 2 + 0.14);

    // Bonde et trop-plein du côté droit (+X)
    for (const lb of lowerChromeBoxes) {
      expect((lb.min.x + lb.max.x) / 2).toBeGreaterThan(0);
    }

    // Changement de couleur via primaryMat
    const gCustom = def.buildMesh(1.80, 0.58, 0.80, MAT.marbleLight, MAT);
    expect(countMeshesByMat(gCustom, MAT.ceramicWhite)).toBe(1); // uniquement la pastille de la douchette
    expect(countMeshesByMat(gCustom, MAT.marbleLight)).toBe(3); // fond + coque + fond intérieur
  });
});

describe('Nouveaux assets : luminaires, narguilé, garage, équipements & toiture', () => {
  const NEW_LUMINAIRE_TYPES = [
    'luminaire_suspension_disque_noir',
    'luminaire_suspension_cage_bambou',
    'luminaire_suspension_filaire_bois',
    'luminaire_lampadaire_arc_5',
    'luminaire_plafonnier_3_spots_bois',
    'luminaire_suspension_4_cages',
    'luminaire_suspension_rubans_bleu',
    'luminaire_plafonnier_rond_bois',
    'luminaire_suspension_tambour_blanc',
    'luminaire_applique_ext',
  ] as const;

  const OTHER_NEW_TYPES = [
    'narguile',
    'chaudiere_garage',
    'frigo_garage',
    'meuble_garage_3_portes',
    'etagere_garage_ouverte',
    'armoire_garage_miroir',
    'meuble_garage_portes_bois',
    'buffet_garage_bois',
    'thermomix',
    'table_ping_pong',
    'coffre_exterieur',
    'couverture_muret',
    'radiateur_carte_monde',
    'etageres_suspendues_cuisine',
    'coussin_canape',
    'toit_abri_jardin',
  ] as const;

  const ALL_NEW_TYPES = [...NEW_LUMINAIRE_TYPES, ...OTHER_NEW_TYPES];

  const countMeshesByMat = (root: THREE.Object3D, mat: THREE.Material): number => {
    let count = 0;
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material === mat) {
        count++;
      }
    });
    return count;
  };

  it('construit, redimensionne et recolore chacun des 26 nouveaux assets sans erreur', () => {
    for (const type of ALL_NEW_TYPES) {
      const def = CATALOG[type];
      expect(def, `Asset manquant : ${type}`).toBeDefined();
      expect(def.layer === 'furniture' || def.layer === 'plan').toBe(true);
      expect(typeof def.defaultY).toBe('number');
      expect(def.defaultColor.length).toBeGreaterThan(0);

      const { w, h, d } = def.defaultDims;
      const gDefault = def.buildMesh(w, h, d, getMaterial(def.defaultColor), MAT);
      expect(gDefault.children.length, `Groupe vide : ${type}`).toBeGreaterThanOrEqual(1);
      const bDefault = new THREE.Box3().setFromObject(gDefault);
      expect(Number.isFinite(bDefault.min.y)).toBe(true);
      expect(Number.isFinite(bDefault.max.y)).toBe(true);
      expect(bDefault.min.y, `min.y invalide : ${type}`).toBeGreaterThanOrEqual(-0.02);
      expect(bDefault.max.y, `max.y dépasse h : ${type}`).toBeLessThanOrEqual(h + 0.08);

      // Redimensionnement paramétrique (w, h, d)
      const gResized = def.buildMesh(w * 1.35, h * 1.2, d * 1.3, getMaterial(def.defaultColor), MAT);
      const bResized = new THREE.Box3().setFromObject(gResized);
      expect(Number.isFinite(bResized.min.x) && Number.isFinite(bResized.max.x)).toBe(true);
      expect(Number.isFinite(bResized.min.y) && Number.isFinite(bResized.max.y)).toBe(true);
      expect(Number.isFinite(bResized.min.z) && Number.isFinite(bResized.max.z)).toBe(true);

      // Recoloration dynamique via primaryMat
      const customMat = def.defaultColor === 'burgundy' ? MAT.turquoise : MAT.burgundy;
      const gCustom = def.buildMesh(w, h, d, customMat, MAT);
      expect(countMeshesByMat(gCustom, customMat), `primaryMat ignoré : ${type}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('aucun luminaire ne crée de THREE.Light (PointLight / SpotLight)', () => {
    for (const type of NEW_LUMINAIRE_TYPES) {
      const def = CATALOG[type];
      const g = def.buildMesh(
        def.defaultDims.w,
        def.defaultDims.h,
        def.defaultDims.d,
        getMaterial(def.defaultColor),
        MAT
      );
      let lightCount = 0;
      g.traverse((obj) => {
        if (obj instanceof THREE.Light) {
          lightCount++;
        }
      });
      expect(lightCount, `Lumière dynamique interdite dans ${type}`).toBe(0);
    }
  });

  it('radiateur_carte_monde applique MAT.worldMapRadiator décalé en +Z (anti Z-fighting)', () => {
    const def = CATALOG['radiateur_carte_monde'];
    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      getMaterial(def.defaultColor),
      MAT
    );
    const meshes: THREE.Mesh[] = [];
    g.traverse((obj) => {
      if (obj instanceof THREE.Mesh) meshes.push(obj);
    });
    const body = meshes.find((m) => m.material === MAT.ceramicWhite);
    const mapPanel = meshes.find((m) => m.material === MAT.worldMapRadiator);
    expect(body).toBeDefined();
    expect(mapPanel).toBeDefined();
    const bodyBox = new THREE.Box3().setFromObject(body!);
    const mapBox = new THREE.Box3().setFromObject(mapPanel!);
    expect(mapBox.min.z - bodyBox.max.z).toBeGreaterThanOrEqual(0.004);
  });

  it('table_ping_pong élève les lignes blanches au-dessus du plateau (anti Z-fighting)', () => {
    const def = CATALOG['table_ping_pong'];
    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      getMaterial(def.defaultColor),
      MAT
    );
    const blueMeshes: THREE.Mesh[] = [];
    const whiteMeshes: THREE.Mesh[] = [];
    g.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.material === MAT.aluBlue) blueMeshes.push(obj);
      if (obj.material === MAT.ceramicWhite) whiteMeshes.push(obj);
    });
    expect(blueMeshes.length).toBe(2);
    expect(whiteMeshes.length).toBeGreaterThanOrEqual(6);
    const topMaxY = Math.max(...blueMeshes.map((m) => new THREE.Box3().setFromObject(m).max.y));
    const lineMinY = Math.min(...whiteMeshes.map((m) => new THREE.Box3().setFromObject(m).min.y));
    expect(lineMinY - topMaxY).toBeGreaterThanOrEqual(0.0005);
  });

  it('couverture_muret et toit_abri_jardin sont sur layer plan', () => {
    expect(CATALOG['couverture_muret'].layer).toBe('plan');
    expect(CATALOG['toit_abri_jardin'].layer).toBe('plan');
  });

  it('coussin_canape utilise une géométrie bombée non cubique', () => {
    const def = CATALOG['coussin_canape'];
    const g = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      getMaterial(def.defaultColor),
      MAT
    );
    const mesh = g.children[0] as THREE.Mesh;
    expect(mesh).toBeInstanceOf(THREE.Mesh);
    expect(mesh.geometry.attributes.position.count).toBeGreaterThan(24);
  });

  it('renameRoomLabelInList gère les cas nominaux et négatifs', () => {
    const rooms = [
      { id: 'r1', label: 'Pièce A', x: 0, y: 1, z: 0, isRear: false },
      { id: 'r2', label: 'Pièce B', x: 2, y: 1, z: 0, isRear: true },
    ];
    const ok = renameRoomLabelInList(rooms, 'r1', '  Nouveau nom  ');
    expect(ok).toEqual({ changed: true, oldLabel: 'Pièce A', newLabel: 'Nouveau nom' });
    expect(rooms[0].label).toBe('Nouveau nom');

    const empty = renameRoomLabelInList(rooms, 'r2', '   ');
    expect(empty.changed).toBe(false);
    expect(rooms[1].label).toBe('Pièce B');

    const unknown = renameRoomLabelInList(rooms, 'inexistant', 'Autre');
    expect(unknown.changed).toBe(false);
  });
});

describe('Refonte 5 assets existants + 3 modules portail (références 2026-12-26)', () => {
  const countMeshesByMat = (root: THREE.Object3D, mat: THREE.Material): number => {
    let count = 0;
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material === mat) {
        count++;
      }
    });
    return count;
  };

  it('sofa_corner conserve le décroché méridienne à +X (côté Est), formes bombées non cubiques et recoloration primaryMat', () => {
    const def = CATALOG['sofa_corner'];
    expect(def).toBeDefined();
    expect(def.defaultColor).toBe('sofaGray');

    const g = def.buildMesh(2.70, 0.92, 1.65, MAT.sofaGray, MAT);
    const b = new THREE.Box3().setFromObject(g);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.002);
    expect(b.min.y).toBeLessThanOrEqual(0.01);
    expect(b.max.x - b.min.x).toBeGreaterThanOrEqual(2.60);
    expect(b.max.z - b.min.z).toBeGreaterThanOrEqual(1.60);

    // Vérifie que la partie avancée (+Z > +0.35 m) se trouve exclusivement du côté +X (méridienne)
    let frontPlusX = false;
    let frontMinusX = false;
    g.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj.material !== MAT.sofaGray) return;
      const mb = new THREE.Box3().setFromObject(obj);
      if (mb.max.z > 0.45) {
        if (mb.getCenter(new THREE.Vector3()).x > 0) frontPlusX = true;
        else frontMinusX = true;
      }
    });
    expect(frontPlusX).toBe(true);
    expect(frontMinusX).toBe(false);

    // Formes non cubiques, liserés beige et zéro coussin décoratif intégré
    expect(countMeshesByMat(g, MAT.fabricBeige)).toBe(2);
    expect(countMeshesByMat(g, MAT.turquoise)).toBe(0);
    expect(countMeshesByMat(g, MAT.softYellow)).toBe(0);
    expect(countMeshesByMat(g, MAT.chrome)).toBeGreaterThanOrEqual(4);

    // Recoloration + redimensionnement paramétrique
    const origCount = countMeshesByMat(g, MAT.sofaGray);
    const gAlt = def.buildMesh(3.00, 0.96, 1.85, MAT.fabricBlue, MAT);
    expect(countMeshesByMat(gAlt, MAT.fabricBlue)).toBe(origCount);
    expect(countMeshesByMat(gAlt, MAT.sofaGray)).toBe(0);
  });

  it('wine_cellar conserve sa façade vitrée vers +X, intègre poignée verticale, bandeau LED, clayettes bois et bouteilles', () => {
    const def = CATALOG['wine_cellar'];
    expect(def).toBeDefined();
    expect(def.defaultColor).toBe('blackMetal');

    const g = def.buildMesh(0.62, 0.90, 0.64, MAT.blackMetal, MAT);
    const b = new THREE.Box3().setFromObject(g);
    expect(b.min.y).toBeGreaterThanOrEqual(-0.002);
    expect(b.max.y).toBeLessThanOrEqual(0.905);
    expect(b.max.x).toBeLessThanOrEqual(0.315);

    const glassMeshes: THREE.Mesh[] = [];
    g.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material === MAT.glass) glassMeshes.push(obj);
    });
    expect(glassMeshes.length).toBe(1);
    const gb = new THREE.Box3().setFromObject(glassMeshes[0]);
    // La vitre doit rester orientée sur la face +X (compatibilité item_10 rotY: 0)
    expect(gb.getCenter(new THREE.Vector3()).x).toBeGreaterThan(0.20);

    // Bandeau température LED, clayettes bois et bouteilles couchées visibles
    expect(countMeshesByMat(g, MAT.ledDiffuser)).toBe(1);
    expect(countMeshesByMat(g, MAT.lightOak)).toBe(4);
    expect(countMeshesByMat(g, MAT.pineTree)).toBeGreaterThanOrEqual(1);
    expect(countMeshesByMat(g, MAT.burgundy)).toBeGreaterThanOrEqual(1);
    expect(countMeshesByMat(g, MAT.silver)).toBeGreaterThanOrEqual(10);

    // Recoloration du caisson via primaryMat
    const origCount = countMeshesByMat(g, MAT.blackMetal);
    const gAlt = def.buildMesh(0.70, 0.95, 0.68, MAT.charcoal, MAT);
    expect(countMeshesByMat(gAlt, MAT.blackMetal)).toBe(0);
    expect(countMeshesByMat(gAlt, MAT.charcoal)).toBeGreaterThanOrEqual(origCount);
  });

  it('floor_lamp modélise 5 bras arqués, coupoles creuses et ampoules chaudes sans PointLight dans les bornes (w, h, d)', () => {
    const def = CATALOG['floor_lamp'];
    expect(def).toBeDefined();
    expect(def.defaultColor).toBe('chrome');

    // Test avec les dimensions existantes dans plan_maison.json (item_24 : 0.5 × 1.9 × 0.5)
    for (const dims of [
      { w: 0.50, h: 1.90, d: 0.50 },
      def.defaultDims,
      { w: 1.00, h: 2.10, d: 0.80 },
    ]) {
      const g = def.buildMesh(dims.w, dims.h, dims.d, MAT.chrome, MAT);
      let pointLights = 0;
      g.traverse((obj) => {
        if (obj instanceof THREE.PointLight) pointLights++;
      });
      expect(pointLights).toBe(0);
      expect(countMeshesByMat(g, MAT.warmBulb)).toBe(5);

      const b = new THREE.Box3().setFromObject(g);
      expect(b.min.y).toBeGreaterThanOrEqual(-0.002);
      expect(b.max.y).toBeLessThanOrEqual(dims.h + 0.03);
      expect(b.min.x).toBeGreaterThanOrEqual(-dims.w / 2 - 0.03);
      expect(b.max.x).toBeLessThanOrEqual(dims.w / 2 + 0.03);
      expect(b.min.z).toBeGreaterThanOrEqual(-dims.d / 2 - 0.03);
      expect(b.max.z).toBeLessThanOrEqual(dims.d / 2 + 0.03);
    }

    const gDefault = def.buildMesh(def.defaultDims.w, def.defaultDims.h, def.defaultDims.d, MAT.chrome, MAT);
    const gAlt = def.buildMesh(def.defaultDims.w, def.defaultDims.h, def.defaultDims.d, MAT.brass, MAT);
    expect(countMeshesByMat(gAlt, MAT.brass)).toBe(countMeshesByMat(gDefault, MAT.chrome));
    expect(countMeshesByMat(gAlt, MAT.chrome)).toBe(0);
  });

  it('portail_fer_noir et ses 3 modules dédiés sont paramétriques, layer furniture et fidèles aux 3 sections', () => {
    const portalIds = [
      'portail_fer_noir',
      'portail_vantail_parking',
      'portail_double_fer_noir',
      'portail_grille_fixe',
    ];
    for (const id of portalIds) {
      const def = CATALOG[id];
      expect(def, `Asset manquant : ${id}`).toBeDefined();
      expect(def.category).toBe('exterieur');
      expect(def.layer).toBe('furniture');
      expect(def.defaultColor).toBe('blackMetal');

      const g = def.buildMesh(def.defaultDims.w, def.defaultDims.h, def.defaultDims.d, MAT.blackMetal, MAT);
      const b = new THREE.Box3().setFromObject(g, true);
      expect(b.min.y).toBeGreaterThanOrEqual(-0.002);
      expect(b.max.y).toBeLessThanOrEqual(def.defaultDims.h + 0.08);
      expect(b.max.x - b.min.x).toBeCloseTo(def.defaultDims.w, 1);

      const gAlt = def.buildMesh(def.defaultDims.w * 1.2, def.defaultDims.h * 0.9, def.defaultDims.d, MAT.aluBlack, MAT);
      // Un portail plus large génère davantage de barreaux/volutes, tous pilotés par primaryMat
      expect(countMeshesByMat(gAlt, MAT.aluBlack)).toBeGreaterThan(countMeshesByMat(g, MAT.blackMetal));
      expect(countMeshesByMat(gAlt, MAT.blackMetal)).toBe(0);
    }

    // L'ensemble complet + le vantail parking + le double battant possèdent des barillets de serrure argentés
    expect(
      countMeshesByMat(CATALOG['portail_fer_noir'].buildMesh(5.4, 1.75, 0.1, MAT.blackMetal, MAT), MAT.silver)
    ).toBeGreaterThanOrEqual(6);
    expect(
      countMeshesByMat(CATALOG['portail_vantail_parking'].buildMesh(1.95, 1.75, 0.1, MAT.blackMetal, MAT), MAT.silver)
    ).toBe(2);
    expect(
      countMeshesByMat(CATALOG['portail_double_fer_noir'].buildMesh(2.4, 1.75, 0.1, MAT.blackMetal, MAT), MAT.silver)
    ).toBe(4);
    // La grille fixe cintrée n'a aucune serrure ni soubassement plein
    expect(
      countMeshesByMat(CATALOG['portail_grille_fixe'].buildMesh(1.0, 1.55, 0.1, MAT.blackMetal, MAT), MAT.silver)
    ).toBe(0);
  });
});

describe('Passe 4 : helpers réalistes, suppression suspensions plafond et 30 assets pièces de vie', () => {
  const countMeshesByMat = (root: THREE.Object3D, mat: THREE.Material): number => {
    let count = 0;
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material === mat) {
        count++;
      }
    });
    return count;
  };

  it('les 5 helpers de catalog-helpers.ts respectent leurs bornes et anti-Z-fighting', () => {
    const rb = createRoundedBox(0.80, 0.12, 0.50, 0.02, MAT.lightOak);
    const rbBox = new THREE.Box3().setFromObject(rb);
    expect(rbBox.min.y).toBeCloseTo(0, 3);
    expect(rbBox.max.y).toBeCloseTo(0.12, 3);
    expect(rbBox.max.x - rbBox.min.x).toBeCloseTo(0.80, 2);
    expect(rbBox.max.z - rbBox.min.z).toBeCloseTo(0.50, 2);
    expect(rb.geometry.attributes.uv).toBeDefined();

    const rbCentered = createRoundedBox(0.40, 0.20, 0.30, 0.02, MAT.charcoal, { centeredY: true });
    const rbcBox = new THREE.Box3().setFromObject(rbCentered);
    expect(rbcBox.min.y).toBeCloseTo(-0.10, 3);
    expect(rbcBox.max.y).toBeCloseTo(0.10, 3);

    const cush = createCushion(0.60, 0.14, 0.55, MAT.sofaGray);
    const cBox = new THREE.Box3().setFromObject(cush);
    expect(cBox.min.y).toBeCloseTo(0, 3);
    expect(cBox.max.y).toBeCloseTo(0.14, 2);
    expect(cush.geometry.attributes.position.count).toBeGreaterThan(24);

    const leg = createTaperedLeg(0.03, 0.018, 0.40, MAT.darkWood);
    const legBox = new THREE.Box3().setFromObject(leg);
    expect(legBox.min.y).toBeCloseTo(0, 3);
    expect(legBox.max.y).toBeCloseTo(0.40, 3);

    const sqLeg = createTaperedLeg(0.03, 0.02, 0.45, MAT.lightOak, { square: true });
    expect(sqLeg.geometry.attributes.position.count).toBeGreaterThan(8);

    const hBar = createHandle(0.16, 0.02, 0.024, MAT.chrome, { style: 'bar', orientation: 'horizontal' });
    expect(hBar.children.length).toBe(3);
    expect(new THREE.Box3().setFromObject(hBar).max.z).toBeCloseTo(0.024, 3);

    const hVert = createHandle(0.02, 0.20, 0.03, MAT.chrome, { style: 'bar', orientation: 'vertical' });
    expect(hVert.children.length).toBe(3);

    const hKnob = createHandle(0.024, 0.024, 0.022, MAT.silver, { style: 'knob' });
    expect(hKnob.children.length).toBe(2);

    const hLip = createHandle(0.20, 0.014, 0.012, MAT.charcoal, { style: 'lip' });
    expect(hLip.children.length).toBe(2);

    const fp = createFramePanel(0.50, 0.40, 0.03, 0.025, MAT.blackMetal, MAT.tintedGlass);
    expect(fp.children.length).toBe(5);
    const inner = fp.children.find(
      (c): c is THREE.Mesh => c instanceof THREE.Mesh && c.material === MAT.tintedGlass
    );
    expect(inner).toBeDefined();
    const innerBox = new THREE.Box3().setFromObject(inner!);
    expect(innerBox.max.z).toBeLessThan(0.015 - 0.002);
    expect(innerBox.min.z).toBeGreaterThan(-0.015 + 0.002);
  });

  it('buildHouseStructure ne génère aucune suspension plafond générique à partir de pendantLights', () => {
    const scene = new THREE.Scene();
    const plan = createDemoPlan();
    plan.structure.pendantLights = [
      { x: 2.35, z: -1.65, ceilingY: 2.5 },
      { x: 6.85, z: -2.05, ceilingY: 2.5 },
      { x: 7.4, z: -4.9, ceilingY: 2.5 },
    ];
    const hs = buildHouseStructure(scene, plan.structure);
    const expectedCeilingSlabs = plan.structure.slabs.filter((s) => s.group === 'ceiling').length;
    expect(hs.ceilingGroup.children.length).toBe(expectedCeilingSlabs);
  });

  it('les 30 assets refondus conservent leurs IDs, réagissent à primaryMat, n\'ont aucune lumière et respectent leurs dimensions/orientations', () => {
    const reworkedAssets = [
      'sofa_straight',
      'armchair',
      'coffee_table',
      'tv_unit',
      'bookcase',
      'kallax',
      'cube_chess',
      'piano',
      'piano_bench',
      'desk_corner',
      'office_chair',
      'radiator',
      'rug',
      'christmas_tree',
      'desk_pc',
      'shoe_rack',
      'arbre_a_chat',
      'tabouret_rond',
      'kitchen_counter',
      'kitchen_sink_counter',
      'kitchen_hob_counter',
      'kitchen_island',
      'oven_column',
      'fridge',
      'bar_stool',
      'dining_table',
      'dining_bench',
      'dining_chair',
      'buffet',
      'potted_plant',
    ] as const;

    const realPlanDims: Record<string, { w: number; h: number; d: number }> = {
      buffet: { w: 0.45, h: 0.90, d: 1.90 },
      dining_table: { w: 2.15, h: 0.76, d: 0.90 },
      dining_bench: { w: 1.85, h: 0.46, d: 0.34 },
      kitchen_sink_counter: { w: 3.10, h: 0.90, d: 0.63 },
      kitchen_hob_counter: { w: 1.90, h: 0.90, d: 0.63 },
      kitchen_island: { w: 1.56, h: 0.91, d: 1.25 },
      fridge: { w: 0.76, h: 1.95, d: 0.80 },
      oven_column: { w: 0.70, h: 2.20, d: 0.80 },
      desk_pc: { w: 1.60, h: 0.75, d: 0.65 },
      shoe_rack: { w: 0.80, h: 0.95, d: 0.28 },
    };

    const allowedTopOverhang = new Set([
      'piano',
      'desk_corner',
      'desk_pc',
      'radiator',
      'kitchen_counter',
      'kitchen_sink_counter',
      'kitchen_hob_counter',
      'cube_chess',
    ]);

    for (const type of reworkedAssets) {
      const def = CATALOG[type];
      expect(def, `Asset manquant : ${type}`).toBeDefined();
      const baseMat = getMaterial(def.defaultColor);
      const dimsToTest = [def.defaultDims];
      if (realPlanDims[type]) dimsToTest.push(realPlanDims[type]);

      for (const dims of dimsToTest) {
        const g = def.buildMesh(dims.w, dims.h, dims.d, baseMat, MAT);
        let lights = 0;
        g.traverse((o) => {
          if (o instanceof THREE.Light) lights++;
        });
        expect(lights, `Lumière interdite dans ${type}`).toBe(0);

        const b = new THREE.Box3().setFromObject(g, true);
        expect(Number.isFinite(b.min.x) && Number.isFinite(b.max.x), `${type} X fini`).toBe(true);
        expect(Number.isFinite(b.min.y) && Number.isFinite(b.max.y), `${type} Y fini`).toBe(true);
        expect(Number.isFinite(b.min.z) && Number.isFinite(b.max.z), `${type} Z fini`).toBe(true);
        expect(b.min.y, `${type} posé >= 0`).toBeGreaterThanOrEqual(type === 'kitchen_sink_counter' ? -0.005 : -0.015);
        if (!allowedTopOverhang.has(type)) {
          expect(b.max.y, `${type} max.y <= h`).toBeLessThanOrEqual(dims.h + 0.03);
        }
        if (type !== 'oven_column' && type !== 'dining_table') {
          expect(b.min.x, `${type} min.x`).toBeGreaterThanOrEqual(-dims.w / 2 - 0.03);
          expect(b.max.x, `${type} max.x`).toBeLessThanOrEqual(dims.w / 2 + 0.03);
        }
        if (type !== 'oven_column') {
          expect(b.min.z, `${type} min.z`).toBeGreaterThanOrEqual(-dims.d / 2 - 0.03);
          expect(b.max.z, `${type} max.z`).toBeLessThanOrEqual(dims.d / 2 + 0.03);
        }
      }

      // Recoloration dynamique via primaryMat (compare deux matériaux distincts des matériaux fixes comme blackMetal)
      const gAlt1 = def.buildMesh(def.defaultDims.w, def.defaultDims.h, def.defaultDims.d, MAT.burgundy, MAT);
      const gAlt2 = def.buildMesh(def.defaultDims.w, def.defaultDims.h, def.defaultDims.d, MAT.turquoise, MAT);
      const alt1Count = countMeshesByMat(gAlt1, MAT.burgundy);
      expect(alt1Count, `${type} utilise primaryMat`).toBeGreaterThanOrEqual(1);
      expect(countMeshesByMat(gAlt2, MAT.turquoise), `${type} recoloré via primaryMat`).toBe(alt1Count);
      expect(countMeshesByMat(gAlt2, MAT.burgundy), `${type} ne conserve pas l'ancien primaryMat`).toBe(0);
    }

    // Orientations frontales critiques pour plan_maison.json
    const barStool = CATALOG['bar_stool'].buildMesh(0.38, 0.86, 0.36, MAT.teal, MAT);
    let bsBackMaxZ = -Infinity;
    barStool.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === MAT.teal) {
        const b = new THREE.Box3().setFromObject(o);
        if (b.max.y > 0.72) bsBackMaxZ = Math.max(bsBackMaxZ, b.max.z);
      }
    });
    expect(bsBackMaxZ).toBeGreaterThan(0.10);

    const buffet = CATALOG['buffet'].buildMesh(0.45, 0.90, 1.90, MAT.lightOak, MAT);
    let buffetDoorMaxX = -Infinity;
    buffet.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === MAT.lightOak) {
        buffetDoorMaxX = Math.max(buffetDoorMaxX, new THREE.Box3().setFromObject(o).max.x);
      }
    });
    expect(buffetDoorMaxX).toBeGreaterThan(0.20);

    const cubeChess = CATALOG['cube_chess'].buildMesh(0.50, 0.78, 0.42, MAT.lightOak, MAT);
    let basketMinZ = Infinity;
    cubeChess.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === MAT.wicker) {
        basketMinZ = Math.min(basketMinZ, new THREE.Box3().setFromObject(o).min.z);
      }
    });
    expect(basketMinZ).toBeLessThan(-0.14);

    const piano = CATALOG['piano'].buildMesh(1.36, 0.78, 0.42, MAT.blackMetal, MAT);
    let keysMaxZ = -Infinity;
    piano.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === MAT.ceramicWhite) {
        keysMaxZ = Math.max(keysMaxZ, new THREE.Box3().setFromObject(o).max.z);
      }
    });
    expect(keysMaxZ).toBeGreaterThan(0.16);

    const fridge = CATALOG['fridge'].buildMesh(0.76, 1.95, 0.80, MAT.silver, MAT);
    fridge.updateMatrixWorld(true);
    let handleMaxZ = -Infinity;
    fridge.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === MAT.chrome) {
        handleMaxZ = Math.max(handleMaxZ, new THREE.Box3().setFromObject(o).max.z);
      }
    });
    expect(handleMaxZ).toBeGreaterThan(0.36);
  });
});

describe('Passe 5 : canapé sans coussins, séparation TV/meuble/ampli et refonte anti-cubique Chambres/SDB/WC/Extérieur/Menuiseries', () => {
  const countMeshesByMat = (root: THREE.Object3D, mat: THREE.Material): number => {
    let count = 0;
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material === mat) {
        count++;
      }
    });
    return count;
  };

  it('désolidarise tv_unit (console seule), ecran_tv et ampli_guitare avec bornes strictes et primaryMat actif', () => {
    const tvUnit = CATALOG['tv_unit'];
    expect(tvUnit).toBeDefined();
    const gConsole = tvUnit.buildMesh(tvUnit.defaultDims.w, tvUnit.defaultDims.h, tvUnit.defaultDims.d, MAT.blackMetal, MAT);
    const bConsole = new THREE.Box3().setFromObject(gConsole, true);
    expect(bConsole.min.y).toBeGreaterThanOrEqual(-0.005);
    expect(bConsole.max.y).toBeLessThanOrEqual(tvUnit.defaultDims.h + 0.02);
    expect(countMeshesByMat(gConsole, MAT.tintedGlass)).toBe(0);
    expect(countMeshesByMat(gConsole, MAT.wicker)).toBe(0);

    const ecran = CATALOG['ecran_tv'];
    expect(ecran).toBeDefined();
    expect(ecran.category).toBe('salon');
    expect(ecran.layer).toBe('furniture');
    expect(ecran.defaultY).toBe(1.00);
    const gTv = ecran.buildMesh(ecran.defaultDims.w, ecran.defaultDims.h, ecran.defaultDims.d, MAT.blackMetal, MAT);
    const bTv = new THREE.Box3().setFromObject(gTv, true);
    expect(bTv.min.y).toBeGreaterThanOrEqual(-0.005);
    expect(bTv.max.y).toBeLessThanOrEqual(ecran.defaultDims.h + 0.02);
    expect(bTv.min.z).toBeGreaterThanOrEqual(-ecran.defaultDims.d / 2 - 0.005);
    expect(bTv.max.z).toBeLessThanOrEqual(ecran.defaultDims.d / 2 + 0.005);
    expect(countMeshesByMat(gTv, MAT.tintedGlass)).toBeGreaterThanOrEqual(1);
    const gTvAlt = ecran.buildMesh(1.20, 0.70, 0.09, MAT.burgundy, MAT);
    expect(countMeshesByMat(gTvAlt, MAT.burgundy)).toBeGreaterThanOrEqual(4);

    const ampli = CATALOG['ampli_guitare'];
    expect(ampli).toBeDefined();
    expect(ampli.category).toBe('salon');
    expect(ampli.layer).toBe('furniture');
    expect(ampli.defaultY).toBe(0);
    const gAmp = ampli.buildMesh(ampli.defaultDims.w, ampli.defaultDims.h, ampli.defaultDims.d, MAT.blackMetal, MAT);
    const bAmp = new THREE.Box3().setFromObject(gAmp, true);
    expect(bAmp.min.y).toBeGreaterThanOrEqual(-0.005);
    expect(bAmp.max.y).toBeLessThanOrEqual(ampli.defaultDims.h + 0.02);
    expect(bAmp.min.z).toBeGreaterThanOrEqual(-ampli.defaultDims.d / 2 - 0.01);
    expect(bAmp.max.z).toBeLessThanOrEqual(ampli.defaultDims.d / 2 + 0.02);
    let lights = 0;
    gAmp.traverse((o) => {
      if (o instanceof THREE.Light) lights++;
    });
    expect(lights).toBe(0);
    const gAmpAlt = ampli.buildMesh(0.42, 0.40, 0.25, MAT.turquoise, MAT);
    expect(countMeshesByMat(gAmpAlt, MAT.turquoise)).toBeGreaterThanOrEqual(1);
  });

  it('valide tous les assets refondus Chambres / SDB / WC / Extérieur (IDs, zéro lumière, bornes, primaryMat)', () => {
    const pass5Assets = [
      // Chambres
      'bed_double', 'bed_single', 'lit_double_sans_tete', 'lit_simple_sans_tete',
      'nightstand', 'wardrobe', 'wardrobe_mirror', 'wardrobe_half_mirror',
      'wardrobe_4doors', 'armoire_3p_miroir_gauche', 'kallax_2x2', 'trofast_unit',
      'dresser', 'desk_kids', 'desk_simple', 'bookcase_wood',
      'etagere_chevet_simple', 'rug_round',
      // SDB / SDD / WC
      'shower_walkin', 'douche_italienne_droite', 'shower_cabin',
      'vanity_single', 'vanity_double', 'bath_column', 'towel_warmer',
      'washing_machine', 'bath_curtain_closet', 'wall_shelves_pair',
      'armoire_toilette_miroir', 'wc_floor', 'wc_wall', 'wc_cabinet',
      // Extérieur / Jardin
      'outdoor_table', 'outdoor_armchair', 'outdoor_chair', 'lounge_table',
      'parasol_base', 'parasol_closed', 'bbq', 'side_table_bbq', 'claustra',
      'tree', 'haie_laurier', 'bordure_haie_basse', 'jardiniere_rectangulaire',
      'muret_soutenement', 'bordure_jardin', 'escalier_exterieur_dalle',
      'stairs_terracotta', 'escalier_terrasse_inverse', 'stairs_wood',
      'stairs_concrete', 'escalier_parpaing', 'banc_entree_ext',
      'table_housse_ext', 'recuperateur_eau', 'unite_clim_ext',
      'composteur_jardin', 'poubelle_roulante', 'brise_vue_cloture',
      'fence_green', 'piscine', 'caillebotis_bois', 'treillis_bois',
    ] as const;

    for (const type of pass5Assets) {
      const def = CATALOG[type];
      expect(def, `Asset manquant : ${type}`).toBeDefined();
      const { w, h, d } = def.defaultDims;
      const g = def.buildMesh(w, h, d, getMaterial(def.defaultColor), MAT);

      let lights = 0;
      g.traverse((o) => {
        if (o instanceof THREE.Light) lights++;
      });
      expect(lights, `Lumière interdite dans ${type}`).toBe(0);

      const b = new THREE.Box3().setFromObject(g, true);
      expect(Number.isFinite(b.min.x) && Number.isFinite(b.max.x), `${type} X fini`).toBe(true);
      expect(Number.isFinite(b.min.y) && Number.isFinite(b.max.y), `${type} Y fini`).toBe(true);
      expect(Number.isFinite(b.min.z) && Number.isFinite(b.max.z), `${type} Z fini`).toBe(true);
      expect(b.min.y, `${type} min.y`).toBeGreaterThanOrEqual(-0.02);

      // Recoloration dynamique via primaryMat
      const g1 = def.buildMesh(w, h, d, MAT.burgundy, MAT);
      const g2 = def.buildMesh(w, h, d, MAT.turquoise, MAT);
      const c1 = countMeshesByMat(g1, MAT.burgundy);
      expect(c1, `${type} utilise primaryMat`).toBeGreaterThanOrEqual(1);
      expect(countMeshesByMat(g2, MAT.turquoise), `${type} recoloré`).toBe(c1);
      expect(countMeshesByMat(g2, MAT.burgundy), `${type} sans ancien primaryMat`).toBe(0);
    }
  });

  it('préserve les orientations critiques (douches, escaliers symétriques, armoires miroir, vanity sans miroir, menuiseries)', () => {
    // Douches
    const sw = CATALOG['shower_walkin'].buildMesh(1.2, 2.0, 0.9, MAT.ceramicWhite, MAT);
    const swGlass: THREE.Mesh[] = [];
    sw.traverse((o) => { if (o instanceof THREE.Mesh && o.material === MAT.glass) swGlass.push(o); });
    expect(swGlass.length).toBeGreaterThanOrEqual(1);
    expect(new THREE.Box3().setFromObject(swGlass[0]).getCenter(new THREE.Vector3()).z).toBeGreaterThan(0.35);

    const sd = CATALOG['douche_italienne_droite'].buildMesh(1.2, 2.0, 0.9, MAT.ceramicWhite, MAT);
    const sdGlass: THREE.Mesh[] = [];
    sd.traverse((o) => { if (o instanceof THREE.Mesh && o.material === MAT.glass) sdGlass.push(o); });
    expect(sdGlass.length).toBeGreaterThanOrEqual(1);
    expect(new THREE.Box3().setFromObject(sdGlass[0]).getCenter(new THREE.Vector3()).x).toBeGreaterThan(0.50);

    // Escaliers terre cuite symétriques
    const st = CATALOG['stairs_terracotta'].buildMesh(0.9, 0.63, 2.2, MAT.terracotta, MAT);
    let stWallZ = 0;
    st.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === MAT.wallExt) {
        const b = new THREE.Box3().setFromObject(o);
        if (b.max.y > 0.50) stWallZ = b.getCenter(new THREE.Vector3()).z;
      }
    });
    expect(stWallZ).toBeGreaterThan(0.5);

    const si = CATALOG['escalier_terrasse_inverse'].buildMesh(0.9, 0.63, 2.2, MAT.terracotta, MAT);
    let siWallZ = 0;
    si.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === MAT.wallExt) {
        const b = new THREE.Box3().setFromObject(o);
        if (b.max.y > 0.50) siWallZ = b.getCenter(new THREE.Vector3()).z;
      }
    });
    expect(siWallZ).toBeLessThan(-0.5);

    // Armoires miroir à gauche
    for (const id of ['armoire_3p_miroir_gauche', 'wardrobe_half_mirror']) {
      const def = CATALOG[id];
      const g = def.buildMesh(def.defaultDims.w, def.defaultDims.h, def.defaultDims.d, MAT.lightOak, MAT);
      g.updateMatrixWorld(true);
      let mirrorCenterX = 0;
      g.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material === MAT.mirror) {
          mirrorCenterX = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).x;
        }
      });
      expect(mirrorCenterX, `${id} miroir à gauche`).toBeLessThan(0);
    }

    // Vanity sans miroir
    const vNoMirror = CATALOG['vanity_single'].buildMesh(0.8, 0.85, 0.48, MAT.lightOak, MAT, { hasMirror: false });
    expect(countMeshesByMat(vNoMirror, MAT.mirror)).toBe(0);

    // Menuiseries (modes coupe et murs complets, zéro erreur et épaisseur maîtrisée)
    const joinery = [
      'window_unit', 'fenetre_volets', 'french_door',
      'front_door_unit', 'interior_door', 'porte_placard_double', 'porte_garage',
    ] as const;
    for (const id of joinery) {
      const def = CATALOG[id];
      const { w, h, d } = def.defaultDims;
      for (const isFull of [false, true]) {
        const g = def.buildMesh(w, h, d, getMaterial(def.defaultColor), MAT, {}, isFull);
        const b = new THREE.Box3().setFromObject(g, true);
        expect(Number.isFinite(b.max.y), `${id} full=${String(isFull)}`).toBe(true);
        if (id !== 'fenetre_volets') {
          expect(b.min.z, `${id} min.z`).toBeGreaterThanOrEqual(-d / 2 - 0.02);
          expect(b.max.z, `${id} max.z`).toBeLessThanOrEqual(d / 2 + 0.02);
        }
      }
    }
  });

  it('wardrobe_4doors reste propre en profondeur encastrée fine (d = 0.05) sans caisson dépassant devant les portes', () => {
    const def = CATALOG['wardrobe_4doors'];
    expect(def).toBeDefined();

    for (const d of [0.56, 0.05]) {
      const g = def.buildMesh(1.24, 2.35, d, MAT.mediumOak, MAT);
      g.updateMatrixWorld(true);

      const woodBoxes: THREE.Box3[] = [];
      let shadowMaxZ = -Infinity;
      let handleMaxZ = -Infinity;
      let charcoalCount = 0;

      g.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const mb = new THREE.Box3().setFromObject(o);
        if (o.material === MAT.mediumOak) woodBoxes.push(mb);
        if (o.material === MAT.darkWood) shadowMaxZ = Math.max(shadowMaxZ, mb.max.z);
        if (o.material === MAT.blackMetal) handleMaxZ = Math.max(handleMaxZ, mb.max.z);
        if (o.material === MAT.charcoal) charcoalCount++;
      });

      // Toute hauteur sans plinthe noire
      expect(charcoalCount, `d=${d} sans plinthe noire`).toBe(0);
      // 1 caisson + 4 portes
      expect(woodBoxes.length, `d=${d} 1 caisson + 4 portes`).toBe(5);
      const maxWoodZ = Math.max(...woodBoxes.map((b) => b.max.z));
      expect(maxWoodZ, `d=${d} portes ne dépassent pas d/2`).toBeLessThanOrEqual(d / 2 + 0.002);
      expect(shadowMaxZ, `d=${d} fond sombre derrière les portes`).toBeLessThan(maxWoodZ - 0.005);
      expect(handleMaxZ, `d=${d} poignées devant les portes`).toBeGreaterThan(d / 2);

      const fullBox = new THREE.Box3().setFromObject(g);
      expect(fullBox.min.y).toBeGreaterThanOrEqual(-0.001);
      expect(fullBox.min.y).toBeLessThanOrEqual(0.005);
      expect(fullBox.max.y).toBeLessThanOrEqual(2.352);
    }

    const gAlt = def.buildMesh(1.24, 2.35, 0.05, MAT.lightOak, MAT);
    expect(countMeshesByMat(gAlt, MAT.lightOak)).toBe(5);
    expect(countMeshesByMat(gAlt, MAT.mediumOak)).toBe(0);
  });

  it('vanity_single reproduit les meubles vasques SDD (1 porte + barre noire) et SDB (2 tiroirs affleurants) à plan céramique sans rebord', () => {
    const def = CATALOG['vanity_single'];
    expect(def).toBeDefined();

    // SDD Parentale : w = 0.62, hasMirror = false
    const gSdd = def.buildMesh(0.62, 0.85, 0.44, MAT.lightOak, MAT, { hasMirror: false });
    gSdd.updateMatrixWorld(true);
    let maxWhiteY = -Infinity;
    let sddBlackCount = 0;
    gSdd.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (o.material === MAT.ceramicWhite) {
        maxWhiteY = Math.max(maxWhiteY, new THREE.Box3().setFromObject(o).max.y);
      }
      if (o.material === MAT.blackMetal) sddBlackCount++;
    });
    expect(maxWhiteY).toBeLessThanOrEqual(0.855);
    expect(countMeshesByMat(gSdd, MAT.mirror)).toBe(0);
    expect(sddBlackCount).toBeGreaterThanOrEqual(3); // poignée barre noire + 2 entretoises

    // SDB : w = 0.76, miroir actif, 2 tiroirs sans poignée noire saillante
    const gSdb = def.buildMesh(0.76, 0.85, 0.46, MAT.mediumOak, MAT);
    gSdb.updateMatrixWorld(true);
    let maxSdbWhiteY = -Infinity;
    let lowerBlackCount = 0;
    gSdb.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mb = new THREE.Box3().setFromObject(o);
      if (o.material === MAT.ceramicWhite) maxSdbWhiteY = Math.max(maxSdbWhiteY, mb.max.y);
      if (o.material === MAT.blackMetal && mb.min.y < 0.85) lowerBlackCount++;
    });
    expect(maxSdbWhiteY).toBeLessThanOrEqual(0.855);
    expect(countMeshesByMat(gSdb, MAT.mirror)).toBeGreaterThanOrEqual(1);
    expect(lowerBlackCount).toBe(0);
  });

  it('wc_wall place sa plaque de commande à plat verticalement contre le bâti (sans saillie horizontale)', () => {
    const def = CATALOG['wc_wall'];
    expect(def).toBeDefined();
    const g = def.buildMesh(0.50, 1.15, 0.68, MAT.wcGeoBlue, MAT);
    g.updateMatrixWorld(true);

    let plateBox: THREE.Box3 | null = null;
    g.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (o.material === MAT.silver) {
        const mb = new THREE.Box3().setFromObject(o);
        if (mb.min.y > 0.70) plateBox = mb;
      }
    });
    expect(plateBox).not.toBeNull();
    const pb = plateBox!;
    expect(pb.max.z - pb.min.z).toBeLessThanOrEqual(0.018);
    expect(pb.max.y - pb.min.y).toBeGreaterThanOrEqual(0.12);
    expect(pb.max.x - pb.min.x).toBeGreaterThanOrEqual(0.18);
  });
});

describe('Passe 6 : plan de travail clair, fond évier noir, décroché canapé, meubles garage, ping-pong plié, suspension parentale et miroirs argentés', () => {
  const countMeshesByMat = (root: THREE.Object3D, mat: THREE.Material): number => {
    let count = 0;
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material === mat) {
        count++;
      }
    });
    return count;
  };

  it('applique MAT.worktopSlate aux linéaires cuisine et creuse le fond noir de l\'évier sans traversée bois', () => {
    for (const id of ['kitchen_counter', 'kitchen_sink_counter', 'kitchen_hob_counter'] as const) {
      const def = CATALOG[id];
      const g = def.buildMesh(def.defaultDims.w, def.defaultDims.h, def.defaultDims.d, MAT.lightOak, MAT);
      expect(countMeshesByMat(g, MAT.worktopSlate), `${id} utilise worktopSlate`).toBeGreaterThanOrEqual(2);
    }

    const sinkDef = CATALOG['kitchen_sink_counter'];
    const gSink = sinkDef.buildMesh(3.40, 0.90, 0.63, MAT.lightOak, MAT);
    gSink.updateMatrixWorld(true);
    const sw = Math.min(0.74, 3.40 * 0.42);
    const drainerW = sw * 0.34;
    const bowlLeft = -sw / 2 + drainerW;
    const bowlRight = sw / 2 - 0.022;
    const bowlBottomY = 0.90 - 0.14;

    const sinkD = Math.min(0.42, 0.63 * 0.68);
    const sinkFrontZ = sinkD / 2 + 0.02;
    const sinkBackZ = -sinkD / 2 + 0.02;

    // Aucun mesh primaryMat (lightOak) ne doit pénétrer dans le volume creux de la cuve
    gSink.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj.material !== MAT.lightOak) return;
      const b = new THREE.Box3().setFromObject(obj);
      const overlapsX = b.max.x > bowlLeft + 0.01 && b.min.x < bowlRight - 0.01;
      const overlapsY = b.max.y > bowlBottomY + 0.005;
      const overlapsZ = b.max.z > sinkBackZ + 0.025 && b.min.z < sinkFrontZ - 0.025;
      expect(overlapsX && overlapsY && overlapsZ, 'Traversée bois détectée dans la cuve d\'évier').toBe(false);
    });
    expect(countMeshesByMat(gSink, MAT.chrome)).toBeGreaterThanOrEqual(4);
  });

  it('sofa_corner conserve le décroché côté méridienne (+X avant moins large que l\'accoudoir court)', () => {
    const def = CATALOG['sofa_corner'];
    const w = 2.70;
    const h = 0.92;
    const d = 1.65;
    const rightArmW = Math.min(0.18, w * 0.072);
    const g = def.buildMesh(w, h, d, MAT.sofaGray, MAT);
    g.updateMatrixWorld(true);
    const totalBox = new THREE.Box3().setFromObject(g);
    expect(totalBox.max.x - totalBox.min.x).toBeGreaterThanOrEqual(2.60);

    let frontChaiseFound = false;
    g.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj.material !== MAT.sofaGray) return;
      const b = new THREE.Box3().setFromObject(obj);
      if (b.max.z > d / 2 - 0.25) {
        frontChaiseFound = true;
        expect(b.max.x).toBeLessThanOrEqual(w / 2 - rightArmW + 0.02);
      }
    });
    expect(frontChaiseFound).toBe(true);
  });

  it('buffet_garage_bois n\'a plus de partie haute et meuble_garage_3_portes a 3 tiroirs blancs superposés', () => {
    const buffet = CATALOG['buffet_garage_bois'];
    expect(buffet.defaultDims.h).toBe(0.90);
    const gBuf = buffet.buildMesh(buffet.defaultDims.w, buffet.defaultDims.h, buffet.defaultDims.d, MAT.mediumOak, MAT);
    const bBuf = new THREE.Box3().setFromObject(gBuf, true);
    expect(bBuf.min.y).toBeGreaterThanOrEqual(-0.005);
    expect(bBuf.max.y).toBeLessThanOrEqual(0.905);
    expect(countMeshesByMat(gBuf, MAT.mediumOak)).toBeGreaterThanOrEqual(8);

    const chest = CATALOG['meuble_garage_3_portes'];
    const gChest = chest.buildMesh(0.55, 0.85, 0.40, MAT.mediumOak, MAT);
    gChest.updateMatrixWorld(true);
    const whiteDrawers: THREE.Box3[] = [];
    gChest.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material === MAT.ceramicWhite) {
        whiteDrawers.push(new THREE.Box3().setFromObject(obj));
      }
    });
    expect(whiteDrawers.length).toBe(3);
    whiteDrawers.sort((a, b) => a.min.y - b.min.y);
    expect(whiteDrawers[1].min.y).toBeGreaterThan(whiteDrawers[0].max.y);
    expect(whiteDrawers[2].min.y).toBeGreaterThan(whiteDrawers[1].max.y);
    expect(countMeshesByMat(gChest, MAT.silver)).toBeGreaterThanOrEqual(9);
  });

  it('ajoute table_ping_pong_pliee et luminaire_suspension_chambre_parentale conformes aux bornes sans lumière', () => {
    const folded = CATALOG['table_ping_pong_pliee'];
    expect(folded).toBeDefined();
    expect(folded.category).toBe('exterieur');
    expect(folded.layer).toBe('furniture');
    expect(folded.defaultY).toBe(0);
    const gFold = folded.buildMesh(folded.defaultDims.w, folded.defaultDims.h, folded.defaultDims.d, MAT.aluBlue, MAT);
    const bFold = new THREE.Box3().setFromObject(gFold, true);
    expect(bFold.min.y).toBeGreaterThanOrEqual(-0.005);
    expect(bFold.max.y).toBeLessThanOrEqual(folded.defaultDims.h + 0.04);
    expect(countMeshesByMat(gFold, MAT.aluBlue)).toBe(2);
    expect(countMeshesByMat(gFold, MAT.ceramicWhite)).toBeGreaterThanOrEqual(8);
    expect(countMeshesByMat(gFold, MAT.burgundy)).toBe(0);
    expect(countMeshesByMat(folded.buildMesh(1.55, 1.60, 0.72, MAT.burgundy, MAT), MAT.burgundy)).toBe(2);

    const lamp = CATALOG['luminaire_suspension_chambre_parentale'];
    expect(lamp).toBeDefined();
    expect(lamp.category).toBe('chambres');
    expect(lamp.layer).toBe('furniture');
    expect(lamp.defaultY).toBe(2.02);
    const gLamp = lamp.buildMesh(lamp.defaultDims.w, lamp.defaultDims.h, lamp.defaultDims.d, MAT.fabricBeige, MAT);
    const bLamp = new THREE.Box3().setFromObject(gLamp, true);
    expect(bLamp.min.y).toBeGreaterThanOrEqual(-0.005);
    expect(bLamp.max.y).toBeLessThanOrEqual(lamp.defaultDims.h + 0.02);
    let lights = 0;
    gLamp.traverse((o) => { if (o instanceof THREE.Light) lights++; });
    expect(lights).toBe(0);
    expect(countMeshesByMat(gLamp, MAT.blackMetal)).toBeGreaterThanOrEqual(4);
    expect(countMeshesByMat(gLamp, MAT.ceramicWhite)).toBeGreaterThanOrEqual(3);
    expect(countMeshesByMat(gLamp, MAT.warmBulb)).toBe(1);
    expect(countMeshesByMat(lamp.buildMesh(0.50, 0.48, 0.50, MAT.turquoise, MAT), MAT.turquoise)).toBe(1);
  });

  it('éclaircit et argente MAT.mirror via texture procédurale', () => {
    expect(MAT.mirror.map).toBeTruthy();
    expect(MAT.mirror.metalness).toBeLessThan(0.5);
    expect(MAT.mirror.color.getHex()).toBe(0xf4f7fa);
  });

  it('supprime l\'avancée du plan vasque, retire les pieds de dresser, vide jardiniere_rectangulaire et ajoute 4 arbres méditerranéens', () => {
    // 1. Vanity single (SDB & SDD) & double : zéro avancée céramique au-delà de ±d/2
    for (const [id, w, h, d] of [
      ['vanity_single', 0.76, 0.85, 0.46],
      ['vanity_single', 0.62, 0.85, 0.45],
      ['vanity_double', 1.20, 0.85, 0.48],
    ] as const) {
      const g = CATALOG[id].buildMesh(w, h, d, MAT.lightOak, MAT, { hasMirror: false });
      g.updateMatrixWorld(true);
      g.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material === MAT.ceramicWhite) {
          const b = new THREE.Box3().setFromObject(o);
          expect(b.min.z, `${id} (${w}) min.z`).toBeGreaterThanOrEqual(-d / 2 - 0.005);
          expect(b.max.z, `${id} (${w}) max.z`).toBeLessThanOrEqual(d / 2 + 0.005);
        }
      });
    }

    // 2. Dresser : zéro pied (aucun mesh MAT.darkWood), posé à y = 0
    const gDresser = CATALOG['dresser'].buildMesh(0.85, 0.80, 0.46, MAT.lightOak, MAT);
    expect(countMeshesByMat(gDresser, MAT.darkWood)).toBe(0);
    expect(new THREE.Box3().setFromObject(gDresser, true).min.y).toBeCloseTo(0, 3);

    // 3. Jardinière rectangulaire vide (terreau seul, zéro feuillage / tige)
    const jDef = CATALOG['jardiniere_rectangulaire'];
    expect(jDef.defaultDims.h).toBe(0.42);
    const gJard = jDef.buildMesh(jDef.defaultDims.w, jDef.defaultDims.h, jDef.defaultDims.d, MAT.charcoal, MAT);
    expect(countMeshesByMat(gJard, MAT.foliageLight)).toBe(0);
    expect(countMeshesByMat(gJard, MAT.foliageDark)).toBe(0);
    expect(countMeshesByMat(gJard, MAT.mediumOak)).toBe(0);
    expect(countMeshesByMat(gJard, MAT.darkWood)).toBe(1);

    // 4. 4 nouveaux arbres méditerranéens
    for (const id of ['arbre_laurier_sauce', 'arbre_laurier_fleur', 'arbre_olivier', 'arbre_citronnier'] as const) {
      const def = CATALOG[id];
      expect(def, `Asset manquant : ${id}`).toBeDefined();
      expect(def.category).toBe('exterieur');
      expect(def.layer).toBe('furniture');
      expect(def.defaultY).toBe(0);
      const { w, h, d } = def.defaultDims;
      const baseMat = getMaterial(def.defaultColor);
      const g = def.buildMesh(w, h, d, baseMat, MAT);
      let lights = 0;
      g.traverse((o) => { if (o instanceof THREE.Light) lights++; });
      expect(lights).toBe(0);
      const b = new THREE.Box3().setFromObject(g, true);
      expect(b.min.y).toBeGreaterThanOrEqual(-0.01);
      expect(b.max.y).toBeLessThanOrEqual(h + 0.04);
      expect(countMeshesByMat(g, baseMat)).toBeGreaterThanOrEqual(7);
      expect(countMeshesByMat(def.buildMesh(w, h, d, MAT.burgundy, MAT), MAT.burgundy)).toBe(countMeshesByMat(g, baseMat));
    }
    expect(countMeshesByMat(CATALOG['arbre_laurier_fleur'].buildMesh(1.6, 2.0, 1.6, MAT.foliageDark, MAT), MAT.wallPink)).toBe(12);
    expect(countMeshesByMat(CATALOG['arbre_citronnier'].buildMesh(1.3, 1.8, 1.3, MAT.foliageLight, MAT), MAT.binYellow)).toBe(10);
  });
});

describe('Escalier bois jardin 5 marches & prolongation des façades (Murs complets)', () => {
  it('stairs_wood comporte 5 marches descendantes (-Z -> +Z), 2 spots LED sur la 3e marche et une bordure végétale droite', () => {
    const def = CATALOG['stairs_wood'];
    expect(def).toBeDefined();
    expect(def.defaultDims).toEqual({ w: 2.1, h: 0.43, d: 1.45 });

    const { w, h, d } = def.defaultDims;
    const g = def.buildMesh(w, h, d, MAT.deckWood, MAT);
    g.updateMatrixWorld(true);

    // Aucune THREE.Light et min.y >= -0.02
    let lights = 0;
    g.traverse((o) => { if (o instanceof THREE.Light) lights++; });
    expect(lights).toBe(0);
    expect(new THREE.Box3().setFromObject(g, true).min.y).toBeGreaterThanOrEqual(-0.02);

    // 5 niveaux de marches distincts décroissants de -Z vers +Z (lames en primaryMat)
    const treadLevels = new Set<number>();
    g.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === MAT.deckWood) {
        const b = new THREE.Box3().setFromObject(o);
        const thickness = b.max.y - b.min.y;
        if (thickness < 0.035 && b.min.y > 0.01) {
          treadLevels.add(Math.round(b.max.y * 1000));
        }
      }
    });
    expect(treadLevels.size).toBe(5);
    const sortedHeights = Array.from(treadLevels).sort((a, b) => b - a);
    expect(sortedHeights[0]).toBeGreaterThan(sortedHeights[4]);

    // 2 spots LED (chrome + ledDiffuser) sur la 3e marche (Z proche de 0, aux 2 bords X)
    const chromeSpots: THREE.Box3[] = [];
    const diffuserSpots: THREE.Box3[] = [];
    g.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (o.material === MAT.chrome) chromeSpots.push(new THREE.Box3().setFromObject(o));
      if (o.material === MAT.ledDiffuser) diffuserSpots.push(new THREE.Box3().setFromObject(o));
    });
    expect(chromeSpots.length).toBe(2);
    expect(diffuserSpots.length).toBe(2);
    const spotXs = diffuserSpots.map((b) => b.getCenter(new THREE.Vector3()).x).sort((a, b) => a - b);
    expect(spotXs[0]).toBeLessThan(-w / 2 + 0.25);
    expect(spotXs[1]).toBeGreaterThan(w / 2 - 0.25);
    for (const b of diffuserSpots) {
      expect(Math.abs(b.getCenter(new THREE.Vector3()).z)).toBeLessThan(0.05);
    }

    // Bordure végétale dense sur la joue droite (+X)
    const foliageBoxes: THREE.Box3[] = [];
    g.traverse((o) => {
      if (o instanceof THREE.Mesh && o.material === MAT.foliageDark) {
        foliageBoxes.push(new THREE.Box3().setFromObject(o));
      }
    });
    expect(foliageBoxes.length).toBeGreaterThanOrEqual(5);
    for (const fb of foliageBoxes) {
      expect(fb.getCenter(new THREE.Vector3()).x).toBeGreaterThan(w / 2);
    }
  });

  it('prolonge les façades jusqu\'au faîtage uniquement pour le plan principal (ceil_living) en mode murs complets', () => {
    // 1. Plan de démonstration (sans ceil_living) : aucun pignon haut ajouté
    const demoScene = new THREE.Scene();
    const demoStruct = buildHouseStructure(demoScene, createDemoPlan().structure);
    expect(demoStruct.fullOnlyGroup.visible).toBe(false);
    expect(demoStruct.fullOnlyRearGroup.visible).toBe(false);
    expect(demoStruct.fullOnlyRearGroup.children.length).toBe(0);

    // 2. Plan principal (avec ceil_living) : pignons + rives terre cuite + cheminée > 4.0 m
    const mainPlan = createDemoPlan();
    mainPlan.structure.slabs.push({
      id: 'ceil_living',
      x1: 0,
      x2: 9.4,
      y1: 2.5,
      y2: 2.58,
      z1: -6.35,
      z2: 0,
      material: 'ceiling',
      group: 'ceiling',
    });
    const mainScene = new THREE.Scene();
    const mainStruct = buildHouseStructure(mainScene, mainPlan.structure);
    expect(mainStruct.fullOnlyGroup.visible).toBe(false);
    expect(mainStruct.fullOnlyRearGroup.visible).toBe(false);
    expect(mainStruct.fullOnlyGroup.children.length).toBeGreaterThanOrEqual(8);
    expect(mainStruct.fullOnlyRearGroup.children.length).toBeGreaterThanOrEqual(8);
    expect(new THREE.Box3().setFromObject(mainStruct.fullOnlyGroup, true).max.y).toBeGreaterThan(4.0);
    expect(new THREE.Box3().setFromObject(mainStruct.fullOnlyRearGroup, true).max.y).toBeGreaterThan(4.0);
  });
});

describe('Miroir du couloir autonome (miroir_couloir et migration)', () => {
  const countMeshesByMat = (root: THREE.Object3D, mat: THREE.Material): number => {
    let count = 0;
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material === mat) {
        count++;
      }
    });
    return count;
  };

  it('enregistre miroir_couloir avec layer furniture, catégorie salon, dimensions et matériau par défaut', () => {
    const def = CATALOG['miroir_couloir'];
    expect(def).toBeDefined();
    expect(def.type).toBe('miroir_couloir');
    expect(def.layer).toBe('furniture');
    expect(def.category).toBe('salon');
    expect(def.defaultY).toBe(0.10);
    expect(def.defaultDims).toEqual({ w: 0.70, h: 1.15, d: 0.06 });
    expect(def.defaultColor).toBe('blackMetal');
  });

  it('respecte les bornes Box3, la recoloration dynamique et l\'écart anti Z-fighting', () => {
    const def = CATALOG['miroir_couloir'];
    const cases = [
      { w: 0.70, h: 1.15, d: 0.06 },
      { w: 1.10, h: 1.80, d: 0.08 },
      { w: 0.35, h: 0.50, d: 0.05 },
    ];

    for (const c of cases) {
      const g = def.buildMesh(c.w, c.h, c.d, MAT.blackMetal, MAT);
      const box = new THREE.Box3().setFromObject(g);
      expect(box.min.x).toBeGreaterThanOrEqual(-c.w / 2 - 0.002);
      expect(box.max.x).toBeLessThanOrEqual(c.w / 2 + 0.002);
      expect(box.min.y).toBeGreaterThanOrEqual(-0.002);
      expect(box.max.y).toBeLessThanOrEqual(c.h + 0.002);
      expect(box.min.z).toBeGreaterThanOrEqual(-c.d / 2 - 0.002);
      expect(box.max.z).toBeLessThanOrEqual(c.d / 2 + 0.002);

      const meshes: THREE.Mesh[] = [];
      g.traverse((o) => {
        if (o instanceof THREE.Mesh) meshes.push(o);
      });
      const backing = meshes.find((m) => m.material === MAT.charcoal);
      const mirror = meshes.find((m) => m.material === MAT.mirror);
      expect(backing).toBeDefined();
      expect(mirror).toBeDefined();
      const backBox = new THREE.Box3().setFromObject(backing!);
      const mirBox = new THREE.Box3().setFromObject(mirror!);
      expect(mirBox.min.z - backBox.max.z).toBeGreaterThanOrEqual(0.003);
    }

    const gOak = def.buildMesh(0.70, 1.15, 0.06, MAT.lightOak, MAT);
    expect(countMeshesByMat(gOak, MAT.lightOak)).toBe(4);
    expect(countMeshesByMat(gOak, MAT.blackMetal)).toBe(0);
    expect(countMeshesByMat(gOak, MAT.charcoal)).toBe(1);
    expect(countMeshesByMat(gOak, MAT.mirror)).toBe(1);
  });

  it('migre les dalles statiques corridor_mirror_* vers item_corridor_mirror de manière idempotente', () => {
    const plan = createDemoPlan();
    plan.structure.slabs.push(
      {
        id: 'corridor_mirror_frame',
        x1: 4.98,
        x2: 5.68,
        y1: 0.1,
        y2: 1.25,
        z1: -12.49,
        z2: -12.45,
        material: 'blackMetal',
        group: 'rear',
      },
      {
        id: 'corridor_mirror_glass',
        x1: 5.03,
        x2: 5.63,
        y1: 0.15,
        y2: 1.2,
        z1: -12.45,
        z2: -12.43,
        material: 'mirror',
        group: 'rear',
      }
    );

    const migrated = migrateLegacyCorridorMirror(plan);
    expect(migrated.structure.slabs.some((s) => s.id === 'corridor_mirror_frame')).toBe(false);
    expect(migrated.structure.slabs.some((s) => s.id === 'corridor_mirror_glass')).toBe(false);

    const mirrorItem = migrated.items.find((it) => it.id === 'item_corridor_mirror');
    expect(mirrorItem).toBeDefined();
    expect(mirrorItem).toMatchObject({
      id: 'item_corridor_mirror',
      layer: 'furniture',
      type: 'miroir_couloir',
      name: 'Miroir du couloir',
      zone: 'Couloir',
      x: 5.33,
      y: 0.1,
      z: -12.46,
      rotY: 0,
      w: 0.7,
      h: 1.15,
      d: 0.06,
      color: 'blackMetal',
      locked: false,
      isRear: true,
    });

    // Idempotence : un 2e appel ne duplique pas l'item
    const migratedTwice = migrateLegacyCorridorMirror(migrated);
    expect(migratedTwice.items.filter((it) => it.id === 'item_corridor_mirror')).toHaveLength(1);
    expect(migratedTwice).toBe(migrated);

    // Cas négatif : un plan sans dalles corridor_mirror_* reste strictement inchangé
    const demo = createDemoPlan();
    expect(migrateLegacyCorridorMirror(demo)).toBe(demo);
  });
});
