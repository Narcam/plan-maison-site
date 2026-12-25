// =========================================================================
// Zod Schema Contract CD-01 — Versioned plan_maison.json (schemaVersion: 1)
// =========================================================================
import { z } from 'zod';
import { ensureZodJitless } from './zodBootstrap.ts';

ensureZodJitless();

export const PlanItemLayerSchema = z.enum(['plan', 'furniture']);

export const PlanItemSchema = z.object({
  id: z.string().min(1),
  layer: PlanItemLayerSchema,
  type: z.string().min(1),
  name: z.string().min(1),
  zone: z.string().min(1),
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
  rotY: z.number().finite(),
  w: z.number().finite().positive(),
  h: z.number().finite().positive(),
  d: z.number().finite().positive(),
  color: z.string().min(1),
  locked: z.boolean().default(false),
  isRear: z.boolean().default(false),
  sillH: z.number().finite().nonnegative().optional(),
  hasBars: z.boolean().optional(),
  hasShutters: z.boolean().optional(),
  hasMirror: z.boolean().optional(),
  baseY: z.number().finite().optional(),
});

export const PlanSlabGroupSchema = z.enum([
  'static',
  'rear',
  'terrace',
  'ceiling',
  'fullOnly',
]);

export const PlanSlabSchema = z.object({
  id: z.string().min(1).optional(),
  x1: z.number().finite(),
  x2: z.number().finite(),
  y1: z.number().finite(),
  y2: z.number().finite(),
  z1: z.number().finite(),
  z2: z.number().finite(),
  material: z.string().min(1),
  group: PlanSlabGroupSchema,
  rotX: z.number().finite().optional(),
});

export const PendantLightSchema = z.object({
  x: z.number().finite(),
  z: z.number().finite(),
  ceilingY: z.number().finite().optional(),
});

export const PlanStructureSchema = z.object({
  ground: z.object({
    centerX: z.number().finite(),
    centerZ: z.number().finite(),
    y: z.number().finite(),
    size: z.number().finite().positive(),
    color: z.string().min(1),
  }),
  grid: z.object({
    minX: z.number().finite(),
    maxX: z.number().finite(),
    minZ: z.number().finite(),
    maxZ: z.number().finite(),
    step: z.number().finite().positive(),
    y: z.number().finite(),
  }),
  slabs: z.array(PlanSlabSchema),
  pendantLights: z.array(PendantLightSchema).default([]),
});

export const PlanRoomBoundsSchema = z.object({
  x1: z.number().finite(),
  x2: z.number().finite(),
  z1: z.number().finite(),
  z2: z.number().finite(),
  floorY: z.number().finite().optional(),
});

export const PlanRoomSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
  isRear: z.boolean().default(false),
  bounds: PlanRoomBoundsSchema.optional(),
});

export const CameraPresetSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  pos: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
  target: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
});

export const PlanMetadataSchema = z.object({
  name: z.string().min(1),
  updatedAt: z.string().datetime(),
  unit: z.literal('m'),
  gridStep: z.number().finite().positive().default(0.5),
  description: z.string().optional(),
});

export const PlanMaisonSchema = z.object({
  schemaVersion: z.literal(1),
  metadata: PlanMetadataSchema,
  structure: PlanStructureSchema,
  rooms: z.array(PlanRoomSchema).min(1),
  cameraPresets: z.array(CameraPresetSchema).min(1),
  items: z.array(PlanItemSchema),
});

export const LegacyPlanExportSchema = z.union([
  z.object({
    version: z.literal(1).optional(),
    exportedAt: z.string().optional(),
    items: z.array(PlanItemSchema),
  }),
  z.array(PlanItemSchema),
]);

export type PlanItemLayer = z.infer<typeof PlanItemLayerSchema>;
export type PlanItem = z.infer<typeof PlanItemSchema>;
export type PlanSlabGroup = z.infer<typeof PlanSlabGroupSchema>;
export type PlanSlab = z.infer<typeof PlanSlabSchema>;
export type PendantLight = z.infer<typeof PendantLightSchema>;
export type PlanStructure = z.infer<typeof PlanStructureSchema>;
export type PlanRoomBounds = z.infer<typeof PlanRoomBoundsSchema>;
export type PlanRoom = z.infer<typeof PlanRoomSchema>;
export type CameraPreset = z.infer<typeof CameraPresetSchema>;
export type PlanMetadata = z.infer<typeof PlanMetadataSchema>;
export type PlanMaison = z.infer<typeof PlanMaisonSchema>;

export type ImportedPlanResult =
  | { kind: 'full'; plan: PlanMaison }
  | { kind: 'legacy'; items: PlanItem[] };

export function parsePlanMaison(raw: unknown): PlanMaison {
  ensureZodJitless();
  const res = PlanMaisonSchema.safeParse(raw);
  if (!res.success) {
    const first = res.error.issues[0];
    const path = first ? first.path.join('.') : 'racine';
    const msg = first ? first.message : 'Schéma invalide';
    throw new Error(`Plan invalide (${path}) : ${msg}`);
  }
  return res.data;
}

export function parseImportedPlan(raw: unknown): ImportedPlanResult {
  ensureZodJitless();
  if (typeof raw === 'object' && raw !== null && 'schemaVersion' in raw) {
    return { kind: 'full', plan: parsePlanMaison(raw) };
  }
  const legacy = LegacyPlanExportSchema.safeParse(raw);
  if (!legacy.success) {
    const first = legacy.error.issues[0];
    const path = first ? first.path.join('.') : 'racine';
    const msg = first ? first.message : 'Format JSON invalide';
    throw new Error(`Import JSON invalide (${path}) : ${msg}`);
  }
  const items = Array.isArray(legacy.data) ? legacy.data : legacy.data.items;
  return { kind: 'legacy', items };
}
