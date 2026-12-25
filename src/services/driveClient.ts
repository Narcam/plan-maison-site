// =========================================================================
// Google Identity Services + Drive API v3 Connector (strict drive.readonly)
// Compliant with [ARCH-06]: safe fetch binding, folder ID hardening,
// Zod jitless validation, 60s token expiration margin.
// =========================================================================
import { ENV_DRIVE_FOLDER_ID, ENV_GOOGLE_CLIENT_ID } from '../config.ts';
import { parsePlanMaison, type PlanMaison } from '../contracts/planSchema.ts';

export const DRIVE_READONLY_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';

const TOKEN_STORAGE_KEY = 'plan_maison_drive_token_v1';
const FOLDER_ID_STORAGE_KEY = 'plan_maison_drive_folder_id_v1';
const CLIENT_ID_STORAGE_KEY = 'plan_maison_google_client_id_v1';
const TOKEN_EXPIRY_MARGIN_MS = 60_000;
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const PLAN_FILENAME = 'plan_maison.json';

export type DriveClientErrorCode =
  | 'INVALID_FOLDER_ID'
  | 'MISSING_CONFIG'
  | 'GIS_UNAVAILABLE'
  | 'AUTH_CANCELLED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'FILE_NOT_FOUND'
  | 'NETWORK_ERROR'
  | 'INVALID_PLAN';

export class DriveClientError extends Error {
  readonly code: DriveClientErrorCode;
  readonly status?: number;

  constructor(code: DriveClientErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'DriveClientError';
    this.code = code;
    this.status = status;
  }
}

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/**
 * Wraps fetch to guarantee `this === globalThis` and avoid `Illegal invocation`
 * when storing or passing fetch references around ([ARCH-06]).
 */
export function createSafeFetch(customFetch?: FetchLike): FetchLike {
  if (typeof customFetch === 'function') {
    return customFetch.bind(globalThis);
  }
  return (...args: Parameters<FetchLike>) => globalThis.fetch(...args);
}

const FOLDER_ID_REGEX = /^[a-zA-Z0-9_-]{10,128}$/;
const FOLDER_URL_REGEX =
  /^https?:\/\/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([a-zA-Z0-9_-]{10,128})(?:[/?#]|$)/i;

/**
 * Extracts and validates a Google Drive folder ID from a raw ID or Drive URL.
 * Explicitly rejects email addresses containing `@`.
 */
export function extractDriveFolderId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new DriveClientError(
      'INVALID_FOLDER_ID',
      'Identifiant de dossier Google Drive manquant.'
    );
  }
  if (trimmed.includes('@')) {
    throw new DriveClientError(
      'INVALID_FOLDER_ID',
      'Identifiant invalide : saisissez un ID ou une URL de dossier Google Drive, pas une adresse e-mail.'
    );
  }

  const urlMatch = FOLDER_URL_REGEX.exec(trimmed);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  if (FOLDER_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  throw new DriveClientError(
    'INVALID_FOLDER_ID',
    'Format d’ID dossier invalide. Utilisez l’URL complète (drive.google.com/drive/folders/…) ou l’identifiant brut du dossier.'
  );
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      return globalThis.localStorage;
    }
  } catch {
    // Storage may be blocked in strict privacy contexts
  }
  return null;
}

interface StoredTokenPayload {
  accessToken: string;
  expiresAt: number;
}

export function getStoredAccessToken(): string | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('accessToken' in parsed) ||
      !('expiresAt' in parsed)
    ) {
      storage.removeItem(TOKEN_STORAGE_KEY);
      return null;
    }
    const payload = parsed as StoredTokenPayload;
    if (
      typeof payload.accessToken !== 'string' ||
      !payload.accessToken ||
      typeof payload.expiresAt !== 'number' ||
      payload.expiresAt <= Date.now() + TOKEN_EXPIRY_MARGIN_MS
    ) {
      storage.removeItem(TOKEN_STORAGE_KEY);
      return null;
    }
    return payload.accessToken;
  } catch {
    storage.removeItem(TOKEN_STORAGE_KEY);
    return null;
  }
}

export function saveAccessToken(accessToken: string, expiresInSec: number): void {
  const storage = getSafeStorage();
  if (!storage) return;
  const safeExpiresIn = Number.isFinite(expiresInSec) && expiresInSec > 0 ? expiresInSec : 3600;
  const payload: StoredTokenPayload = {
    accessToken,
    expiresAt: Date.now() + safeExpiresIn * 1000,
  };
  try {
    storage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors
  }
}

export function clearAccessToken(): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function resolveDriveFolderId(): string {
  const storage = getSafeStorage();
  if (storage) {
    try {
      const override = storage.getItem(FOLDER_ID_STORAGE_KEY)?.trim() ?? '';
      if (override) return override;
    } catch {
      // Ignore storage errors
    }
  }
  return ENV_DRIVE_FOLDER_ID;
}

export function saveDriveFolderIdOverride(raw: string): string {
  const validId = extractDriveFolderId(raw);
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(FOLDER_ID_STORAGE_KEY, validId);
    } catch {
      // Ignore storage errors
    }
  }
  return validId;
}

export function clearDriveFolderIdOverride(): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(FOLDER_ID_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function resolveGoogleClientId(): string {
  const storage = getSafeStorage();
  if (storage) {
    try {
      const override = storage.getItem(CLIENT_ID_STORAGE_KEY)?.trim() ?? '';
      if (override) return override;
    } catch {
      // Ignore storage errors
    }
  }
  return ENV_GOOGLE_CLIENT_ID;
}

// Minimal strict types for Google Identity Services (no `any`)
interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisErrorResponse {
  type?: string;
  message?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: '' | 'consent' | 'select_account' }) => void;
}

interface GisOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: GisTokenResponse) => void;
    error_callback?: (error: GisErrorResponse) => void;
  }) => GisTokenClient;
}

interface WindowWithGoogle {
  google?: {
    accounts?: {
      oauth2?: GisOAuth2;
    };
  };
}

/**
 * Triggers Google Identity Services OAuth2 token flow synchronously from a user gesture.
 * Strictly requests `drive.readonly`.
 */
export function requestDriveAccessToken(
  clientId: string,
  prompt: '' | 'consent' = ''
): Promise<string> {
  const trimmedClientId = clientId.trim();
  if (!trimmedClientId) {
    return Promise.reject(
      new DriveClientError(
        'MISSING_CONFIG',
        'Configuration Google OAuth manquante (VITE_GOOGLE_CLIENT_ID).'
      )
    );
  }

  const win = typeof window !== 'undefined' ? (window as unknown as WindowWithGoogle) : undefined;
  const oauth2 = win?.google?.accounts?.oauth2;
  if (!oauth2) {
    return Promise.reject(
      new DriveClientError(
        'GIS_UNAVAILABLE',
        'Le module de connexion Google n’est pas encore chargé. Vérifiez votre connexion et réessayez.'
      )
    );
  }

  return new Promise<string>((resolve, reject) => {
    try {
      const tokenClient = oauth2.initTokenClient({
        client_id: trimmedClientId,
        scope: DRIVE_READONLY_SCOPE,
        callback: (response: GisTokenResponse) => {
          if (response.error) {
            reject(
              new DriveClientError(
                'AUTH_CANCELLED',
                response.error_description || `Connexion Google refusée (${response.error}).`
              )
            );
            return;
          }
          if (!response.access_token) {
            reject(
              new DriveClientError(
                'AUTH_CANCELLED',
                'Aucun jeton d’accès retourné par Google.'
              )
            );
            return;
          }
          const expiresIn =
            typeof response.expires_in === 'number' ? response.expires_in : 3600;
          saveAccessToken(response.access_token, expiresIn);
          resolve(response.access_token);
        },
        error_callback: (err: GisErrorResponse) => {
          reject(
            new DriveClientError(
              'AUTH_CANCELLED',
              err.message || 'La fenêtre de connexion Google a été fermée ou bloquée.'
            )
          );
        },
      });
      tokenClient.requestAccessToken({ prompt });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la connexion Google.';
      reject(new DriveClientError('GIS_UNAVAILABLE', msg));
    }
  });
}

function handleDriveHttpError(status: number, context: 'list' | 'download'): DriveClientError {
  if (status === 401) {
    clearAccessToken();
    return new DriveClientError(
      'UNAUTHORIZED',
      'Session Google expirée. Cliquez sur « Se connecter avec Google » pour vous reconnecter.',
      401
    );
  }
  if (status === 403) {
    return new DriveClientError(
      'FORBIDDEN',
      'Accès refusé par Google Drive (HTTP 403). Vérifiez que ce compte Google a bien accès en lecture au dossier cible.',
      403
    );
  }
  if (status === 404) {
    return new DriveClientError(
      'NOT_FOUND',
      context === 'list'
        ? 'Dossier Google Drive introuvable (HTTP 404). Vérifiez l’ID du dossier et les droits de partage.'
        : 'Fichier plan_maison.json introuvable sur Google Drive (HTTP 404).',
      404
    );
  }
  return new DriveClientError(
    'NETWORK_ERROR',
    `Erreur Google Drive (HTTP ${status}). Réessayez dans quelques instants.`,
    status
  );
}

interface DriveFileEntry {
  id: string;
  name: string;
  modifiedTime?: string;
}

interface DriveFilesListResponse {
  files?: DriveFileEntry[];
}

export interface FetchPlanFromDriveOptions {
  accessToken: string;
  folderId: string;
  fetchImpl?: FetchLike;
}

export interface FetchPlanFromDriveResult {
  plan: PlanMaison;
  fileId: string;
  fileName: string;
  modifiedTime?: string;
}

/**
 * Finds `plan_maison.json` (trashed = false) inside the target Drive folder,
 * downloads its content (`alt=media`), and validates it strictly with PlanMaisonSchema.
 * Read-only: performs exclusively HTTP GET requests.
 */
export async function fetchPlanFromDrive(
  options: FetchPlanFromDriveOptions
): Promise<FetchPlanFromDriveResult> {
  const validFolderId = extractDriveFolderId(options.folderId);
  const accessToken = options.accessToken.trim();
  if (!accessToken) {
    throw new DriveClientError(
      'UNAUTHORIZED',
      'Session Google manquante. Veuillez vous connecter.'
    );
  }

  const safeFetch = createSafeFetch(options.fetchImpl);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
  };

  const query = `name = '${PLAN_FILENAME}' and '${validFolderId}' in parents and trashed = false`;
  const listUrl =
    `${DRIVE_API_BASE}/files?q=${encodeURIComponent(query)}` +
    '&fields=files(id,name,modifiedTime)&pageSize=5&orderBy=modifiedTime%20desc';

  let listResponse: Response;
  try {
    listResponse = await safeFetch(listUrl, { method: 'GET', headers });
  } catch (err) {
    if (err instanceof DriveClientError) throw err;
    throw new DriveClientError(
      'NETWORK_ERROR',
      'Impossible de joindre Google Drive. Vérifiez votre connexion internet.'
    );
  }

  if (!listResponse.ok) {
    throw handleDriveHttpError(listResponse.status, 'list');
  }

  let listPayload: DriveFilesListResponse;
  try {
    listPayload = (await listResponse.json()) as DriveFilesListResponse;
  } catch {
    throw new DriveClientError(
      'NETWORK_ERROR',
      'Réponse invalide reçue de Google Drive lors de la recherche du plan.'
    );
  }

  const files = Array.isArray(listPayload.files) ? listPayload.files : [];
  const targetFile = files.find((f) => typeof f.id === 'string' && f.id.length > 0);
  if (!targetFile) {
    throw new DriveClientError(
      'FILE_NOT_FOUND',
      `Fichier "${PLAN_FILENAME}" introuvable dans le dossier Google Drive cible.`
    );
  }

  const downloadUrl = `${DRIVE_API_BASE}/files/${encodeURIComponent(targetFile.id)}?alt=media`;
  let fileResponse: Response;
  try {
    fileResponse = await safeFetch(downloadUrl, { method: 'GET', headers });
  } catch (err) {
    if (err instanceof DriveClientError) throw err;
    throw new DriveClientError(
      'NETWORK_ERROR',
      'Impossible de télécharger plan_maison.json depuis Google Drive.'
    );
  }

  if (!fileResponse.ok) {
    throw handleDriveHttpError(fileResponse.status, 'download');
  }

  let rawPlan: unknown;
  try {
    rawPlan = await fileResponse.json();
  } catch {
    throw new DriveClientError(
      'INVALID_PLAN',
      'Le fichier plan_maison.json sur Google Drive n’est pas un JSON valide.'
    );
  }

  let plan: PlanMaison;
  try {
    plan = parsePlanMaison(rawPlan);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Schéma plan_maison.json invalide.';
    throw new DriveClientError('INVALID_PLAN', msg);
  }

  return {
    plan,
    fileId: targetFile.id,
    fileName: targetFile.name || PLAN_FILENAME,
    modifiedTime: targetFile.modifiedTime,
  };
}
