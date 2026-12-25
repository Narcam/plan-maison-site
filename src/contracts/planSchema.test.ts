import { describe, it, expect } from 'vitest';
import { PlanMaisonSchema, parseImportedPlan, parsePlanMaison } from './planSchema.ts';
import { createDemoPlan } from '../data/demoPlan.ts';

describe('PlanMaisonSchema (CD-01)', () => {
  it('valide le plan de démonstration neutre', () => {
    const demo = createDemoPlan();
    const result = PlanMaisonSchema.safeParse(demo);
    expect(result.success).toBe(true);
    if (!result.success) return;

    expect(result.data.schemaVersion).toBe(1);
    expect(result.data.items.some((it) => it.layer === 'plan')).toBe(true);
    expect(result.data.items.some((it) => it.layer === 'furniture')).toBe(true);

    const serialized = JSON.stringify(result.data);
    expect(serialized).not.toMatch(/[A-Za-z]:\\\\/);
    expect(serialized).not.toMatch(/Références/i);
  });

  it('rejette une version de schéma invalide ou une dimension négative', () => {
    const demo = createDemoPlan();
    const badVersion = { ...demo, schemaVersion: 2 };
    expect(PlanMaisonSchema.safeParse(badVersion).success).toBe(false);

    const badDim = {
      ...demo,
      items: demo.items.map((it, idx) => (idx === 0 ? { ...it, w: -1 } : it)),
    };
    expect(PlanMaisonSchema.safeParse(badDim).success).toBe(false);
    expect(() => parsePlanMaison(badDim)).toThrow(/Plan invalide/);

    const badDate = {
      ...demo,
      metadata: { ...demo.metadata, updatedAt: 'pas-une-date' },
    };
    expect(PlanMaisonSchema.safeParse(badDate).success).toBe(false);
  });

  it('accepte un import legacy { version: 1, items } et rejette une entrée invalide', () => {
    const demo = createDemoPlan();
    const legacy = {
      version: 1,
      exportedAt: '2026-12-24T17:15:02.815Z',
      items: demo.items.slice(0, 2),
    };
    const parsed = parseImportedPlan(legacy);
    expect(parsed.kind).toBe('legacy');
    if (parsed.kind === 'legacy') {
      expect(parsed.items).toHaveLength(2);
    }

    expect(() => parseImportedPlan({ foo: 'bar' })).toThrow(/Import JSON invalide/);
  });

  it('distingue un plan complet v1 (structure/titre/caméras) et rejette un v1 incomplet', () => {
    const demo = createDemoPlan();
    const customFull = {
      ...demo,
      metadata: { ...demo.metadata, name: 'Maison Test' },
      structure: {
        ...demo.structure,
        slabs: [...demo.structure.slabs],
      },
      rooms: [{ id: 'r1', label: 'Salon Test', x: 1, y: 1.4, z: -1, isRear: false }],
      cameraPresets: [
        { id: 'global', label: 'Vue Test', pos: [5, 10, 10] as [number, number, number], target: [1, 0, -1] as [number, number, number] },
      ],
    };

    const parsed = parseImportedPlan(customFull);
    expect(parsed.kind).toBe('full');
    if (parsed.kind === 'full') {
      expect(parsed.plan.metadata.name).toBe('Maison Test');
      expect(parsed.plan.rooms[0]?.label).toBe('Salon Test');
      expect(parsed.plan.cameraPresets[0]?.label).toBe('Vue Test');
    }

    const incompleteV1 = { schemaVersion: 1, items: demo.items };
    expect(() => parseImportedPlan(incompleteV1)).toThrow(/Plan invalide/);
  });
});
