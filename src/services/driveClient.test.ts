import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  DRIVE_READONLY_SCOPE,
  DriveClientError,
  createSafeFetch,
  extractDriveFolderId,
  fetchPlanFromDrive,
  type FetchLike,
} from './driveClient.ts';
import { createDemoPlan } from '../data/demoPlan.ts';

const VALID_FOLDER_ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz012345';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('driveClient ([ARCH-06] & drive.readonly)', () => {
  it('utilise exclusivement le scope drive.readonly', () => {
    expect(DRIVE_READONLY_SCOPE).toBe('https://www.googleapis.com/auth/drive.readonly');
  });

  it('encapsule fetch pour garantir this === globalThis et éviter Illegal invocation', async () => {
    let receivedThis: unknown;
    const strictFetch: FetchLike = async function (this: unknown, _input, _init) {
      receivedThis = this;
      if (this !== globalThis) {
        throw new TypeError('Illegal invocation');
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const safeCustom = createSafeFetch(strictFetch);
    // Simulate calling the wrapper detached from any object
    const detached: { fn: FetchLike } = { fn: safeCustom };
    const { fn } = detached;
    const res = await fn('https://example.test', { method: 'GET' });
    expect(res.ok).toBe(true);
    expect(receivedThis).toBe(globalThis);

    // Also verify default wrapper delegates to globalThis.fetch with globalThis as receiver
    const origFetch = globalThis.fetch;
    let defaultThis: unknown;
    const spy = vi.fn(async function (this: unknown) {
      defaultThis = this;
      return new Response('{}', { status: 200 });
    });
    globalThis.fetch = spy as unknown as typeof globalThis.fetch;
    try {
      const safeDefault = createSafeFetch();
      await safeDefault('https://example.test/default', { method: 'GET' });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(defaultThis).toBe(globalThis);
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('extrait proprement un ID dossier Drive depuis un ID brut ou une URL', () => {
    expect(extractDriveFolderId(VALID_FOLDER_ID)).toBe(VALID_FOLDER_ID);
    expect(
      extractDriveFolderId(`https://drive.google.com/drive/folders/${VALID_FOLDER_ID}?usp=sharing`)
    ).toBe(VALID_FOLDER_ID);
    expect(
      extractDriveFolderId(`  https://drive.google.com/drive/u/0/folders/${VALID_FOLDER_ID}/  `)
    ).toBe(VALID_FOLDER_ID);
  });

  it('rejette explicitement les adresses e-mail (@) et les identifiants invalides', () => {
    expect(() => extractDriveFolderId('utilisateur@example.com')).toThrowError(DriveClientError);
    expect(() => extractDriveFolderId('utilisateur@example.com')).toThrow(/e-mail/);
    expect(() => extractDriveFolderId('')).toThrowError(DriveClientError);
    expect(() => extractDriveFolderId('abc')).toThrowError(DriveClientError);
    expect(() => extractDriveFolderId('https://example.com/folders/1234567890')).toThrowError(
      DriveClientError
    );
  });

  it('gère les erreurs HTTP 404, 403, 401 et fichier absent', async () => {
    const fetch404: FetchLike = async () => new Response('Not Found', { status: 404 });
    await expect(
      fetchPlanFromDrive({
        accessToken: 'tok-test',
        folderId: VALID_FOLDER_ID,
        fetchImpl: fetch404,
      })
    ).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });

    const fetch403: FetchLike = async () => new Response('Forbidden', { status: 403 });
    await expect(
      fetchPlanFromDrive({
        accessToken: 'tok-test',
        folderId: VALID_FOLDER_ID,
        fetchImpl: fetch403,
      })
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });

    const fetch401: FetchLike = async () => new Response('Unauthorized', { status: 401 });
    await expect(
      fetchPlanFromDrive({
        accessToken: 'tok-test',
        folderId: VALID_FOLDER_ID,
        fetchImpl: fetch401,
      })
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED', status: 401 });

    const fetchEmpty: FetchLike = async () =>
      new Response(JSON.stringify({ files: [] }), { status: 200 });
    await expect(
      fetchPlanFromDrive({
        accessToken: 'tok-test',
        folderId: VALID_FOLDER_ID,
        fetchImpl: fetchEmpty,
      })
    ).rejects.toMatchObject({ code: 'FILE_NOT_FOUND' });
  });

  it('charge et valide un plan_maison.json conforme via Zod (GET uniquement)', async () => {
    const demoPlan = createDemoPlan();
    const methods: string[] = [];
    const urls: string[] = [];

    const mockFetch: FetchLike = async function (this: unknown, input, init) {
      if (this !== globalThis) {
        throw new TypeError('Illegal invocation');
      }
      const url = typeof input === 'string' ? input : input.toString();
      urls.push(url);
      methods.push(init?.method ?? 'GET');

      if (url.includes('/files?q=')) {
        return new Response(
          JSON.stringify({
            files: [
              {
                id: 'file_plan_12345',
                name: 'plan_maison.json',
                modifiedTime: '2026-12-25T10:30:00.000Z',
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/files/file_plan_12345?alt=media')) {
        return new Response(JSON.stringify(demoPlan), { status: 200 });
      }
      return new Response('Unexpected URL', { status: 500 });
    };

    const result = await fetchPlanFromDrive({
      accessToken: 'tok-valid',
      folderId: `https://drive.google.com/drive/folders/${VALID_FOLDER_ID}`,
      fetchImpl: mockFetch,
    });

    expect(methods).toEqual(['GET', 'GET']);
    expect(urls[0]).toContain(encodeURIComponent("trashed = false"));
    expect(urls[1]).toContain('alt=media');
    expect(result.fileId).toBe('file_plan_12345');
    expect(result.modifiedTime).toBe('2026-12-25T10:30:00.000Z');
    expect(result.plan.schemaVersion).toBe(1);
    expect(result.plan.items.length).toBe(demoPlan.items.length);
  });

  it('rejette un payload plan_maison.json invalide (schemaVersion ou dimension)', async () => {
    const demoPlan = createDemoPlan();
    const invalidPlan = {
      ...demoPlan,
      items: demoPlan.items.map((it, idx) => (idx === 0 ? { ...it, w: -2 } : it)),
    };

    const mockFetch: FetchLike = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/files?q=')) {
        return new Response(
          JSON.stringify({
            files: [{ id: 'file_bad_999', name: 'plan_maison.json' }],
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify(invalidPlan), { status: 200 });
    };

    await expect(
      fetchPlanFromDrive({
        accessToken: 'tok-valid',
        folderId: VALID_FOLDER_ID,
        fetchImpl: mockFetch,
      })
    ).rejects.toMatchObject({ code: 'INVALID_PLAN' });
  });
});
