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
import { COLOR_PALETTE, MAT, getMaterial } from './materials.ts';
import { computeCompassRotationDeg, GROUND_SUPPORT_TYPES } from './scene-manager.ts';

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

  it('kitchen_upper pilote le caisson et les étagères via primaryMat (lightOak) avec portes noires fixes décalées en Z', () => {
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

    // 1 caisson + 2 étagères ouvertes pilotés par primaryMat
    expect(woodMeshes.length).toBe(3);
    expect(doorMeshes.length).toBeGreaterThanOrEqual(2);

    const carcassBox = new THREE.Box3().setFromObject(woodMeshes[0]);
    for (const door of doorMeshes) {
      const doorBox = new THREE.Box3().setFromObject(door);
      expect(doorBox.min.z - carcassBox.max.z).toBeGreaterThanOrEqual(0.004);
    }

    // Changement de couleur via primaryMat : portes restent MAT.charcoal
    const gCustom = def.buildMesh(
      def.defaultDims.w,
      def.defaultDims.h,
      def.defaultDims.d,
      MAT.mediumOak,
      MAT
    );
    const customMeshes = gCustom.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
    expect(customMeshes.filter((m) => m.material === MAT.mediumOak).length).toBe(3);
    expect(customMeshes.filter((m) => m.material === MAT.charcoal).length).toBe(doorMeshes.length);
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

describe('computeCompassRotationDeg (N=-Z, E=+X, S=+Z, O=-X)', () => {
  it('oriente correctement les 4 points cardinaux en sens horaire', () => {
    // Regard vers le Nord (-Z) -> N en haut (0°)
    expect(computeCompassRotationDeg(0, -1, 0, 0)).toBeCloseTo(0, 4);
    // Regard vers l'Est (+X) -> N à gauche (-90°)
    expect(computeCompassRotationDeg(1, 0, 0, 0)).toBeCloseTo(-90, 4);
    // Regard vers le Sud (+Z) -> N en bas (-180° ou +180°)
    expect(Math.abs(computeCompassRotationDeg(0, 1, 0, 0))).toBeCloseTo(180, 4);
    // Regard vers l'Ouest (-X) -> N à droite (+90°)
    expect(computeCompassRotationDeg(-1, 0, 0, 0)).toBeCloseTo(90, 4);
  });

  it('utilise le vecteur up en vue verticale 2D', () => {
    expect(computeCompassRotationDeg(0, 0, 0, -1)).toBeCloseTo(0, 4);
    expect(computeCompassRotationDeg(0, 0, 1, 0)).toBeCloseTo(-90, 4);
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
