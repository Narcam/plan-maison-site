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
import { computeCompassRotationDeg } from './scene-manager.ts';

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
