// =========================================================================
// Google Identity Services + Drive API v3 Connector
// Compliant with [ARCH-06]: safe fetch binding, folder ID hardening,
// Zod jitless validation, 60s token expiration margin.
// =========================================================================
import {
  ENV_DRIVE_FOLDER_ID,
  ENV_GOOGLE_CLIENT_ID,
  IS_READONLY,
  isDesktopPointer,
} from '../config.ts';
import {
  PlanMaisonSchema,
  parsePlanMaison,
  type PlanMaison,
} from '../contracts/planSchema.ts';

export const DRIVE_READONLY_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
export const DRIVE_WRITE_SCOPE = 'https://www.googleapis.com/auth/drive';

export function resolveDriveScope(desktop = isDesktopPointer()): string {
  return IS_READONLY || !desktop ? DRIVE_READONLY_SCOPE : DRIVE_WRITE_SCOPE;
}

const TOKEN_STORAGE_KEY = 'plan_maison_drive_token_v1';
const FOLDER_ID_STORAGE_KEY = 'plan_maison_drive_folder_id_v1';
const CLIENT_ID_STORAGE_KEY = 'plan_maison_google_client_id_v1';
const TOKEN_EXPIRY_MARGIN_MS = 60_000;
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API_BASE = 'https://www.googleapis.com/upload/drive/v3';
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
  scope?: string;
}

export function getStoredAccessToken(requiredScope?: string): string | null {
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
    if (requiredScope && payload.scope !== requiredScope) {
      return null;
    }
    return payload.accessToken;
  } catch {
    storage.removeItem(TOKEN_STORAGE_KEY);
    return null;
  }
}

export function saveAccessToken(accessToken: string, expiresInSec: number, scope?: string): void {
  const storage = getSafeStorage();
  if (!storage) return;
  const safeExpiresIn = Number.isFinite(expiresInSec) && expiresInSec > 0 ? expiresInSec : 3600;
  const payload: StoredTokenPayload = {
    accessToken,
    expiresAt: Date.now() + safeExpiresIn * 1000,
    ...(scope ? { scope } : {}),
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
 * Uses `drive.readonly` on mobile / readonly builds and `drive` on desktop pointer devices.
 */
export function requestDriveAccessToken(
  clientId: string,
  prompt: '' | 'consent' = '',
  scopeOverride?: string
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

  const scope = scopeOverride ?? resolveDriveScope();

  return new Promise<string>((resolve, reject) => {
    try {
      const tokenClient = oauth2.initTokenClient({
        client_id: trimmedClientId,
        scope,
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
          saveAccessToken(response.access_token, expiresIn, scope);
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

function handleDriveHttpError(
  status: number,
  context: 'list' | 'download' | 'upload'
): DriveClientError {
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
      context === 'upload'
        ? 'Écriture refusée par Google Drive (HTTP 403). Vérifiez vos droits d’édition sur ce fichier.'
        : 'Accès refusé par Google Drive (HTTP 403). Vérifiez que ce compte Google a bien accès en lecture au dossier cible.',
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
  capabilities?: {
    canEdit?: boolean;
  };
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
  canEdit: boolean;
}

export interface SavePlanToDriveOptions {
  accessToken: string;
  canEdit: boolean;
  fetchImpl?: FetchLike;
}

export interface SavePlanToDriveResult {
  fileId: string;
  modifiedTime?: string;
}

const FILE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

/**
 * Finds `plan_maison.json` (trashed = false) inside the target Drive folder,
 * downloads its content (`alt=media`), and validates it strictly with PlanMaisonSchema.
 * Exposes `capabilities.canEdit` as `canEdit`.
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
    '&fields=files(id,name,modifiedTime,capabilities(canEdit))&pageSize=5&orderBy=modifiedTime%20desc';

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
    canEdit: targetFile.capabilities?.canEdit === true,
  };
}

/**
 * Updates `plan_maison.json` on Google Drive using PATCH uploadType=media.
 * Validates the payload with PlanMaisonSchema and checks `options.canEdit` before any network call.
 */
export async function savePlanToDrive(
  fileId: string,
  plan: PlanMaison,
  options: SavePlanToDriveOptions
): Promise<SavePlanToDriveResult> {
  if (!options.canEdit) {
    throw new DriveClientError(
      'FORBIDDEN',
      'Écriture refusée : droits d’édition Drive absents.',
      403
    );
  }

  const trimmedFileId = fileId.trim();
  if (!trimmedFileId || !FILE_ID_REGEX.test(trimmedFileId)) {
    throw new DriveClientError(
      'NOT_FOUND',
      'Identifiant de fichier Google Drive invalide pour la sauvegarde.'
    );
  }

  const accessToken = options.accessToken.trim();
  if (!accessToken) {
    throw new DriveClientError(
      'UNAUTHORIZED',
      'Session Google manquante. Veuillez vous connecter.'
    );
  }

  const validated = PlanMaisonSchema.safeParse(plan);
  if (!validated.success) {
    const firstIssue = validated.error.issues[0];
    const path = firstIssue ? firstIssue.path.join('.') : 'root';
    const detail = firstIssue ? firstIssue.message : 'Données non conformes';
    throw new DriveClientError(
      'INVALID_PLAN',
      `Plan invalide avant sauvegarde Drive (${path}) : ${detail}`
    );
  }

  const safeFetch = createSafeFetch(options.fetchImpl);
  const uploadUrl = `${DRIVE_UPLOAD_API_BASE}/files/${encodeURIComponent(trimmedFileId)}?uploadType=media`;

  let response: Response;
  try {
    response = await safeFetch(uploadUrl, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify(validated.data, null, 2),
    });
  } catch (err) {
    if (err instanceof DriveClientError) throw err;
    throw new DriveClientError(
      'NETWORK_ERROR',
      'Impossible d’enregistrer plan_maison.json sur Google Drive. Vérifiez votre connexion internet.'
    );
  }

  if (!response.ok) {
    throw handleDriveHttpError(response.status, 'upload');
  }

  let modifiedTime: string | undefined;
  try {
    const payload = (await response.json()) as { modifiedTime?: unknown };
    if (typeof payload.modifiedTime === 'string' && payload.modifiedTime.length > 0) {
      modifiedTime = payload.modifiedTime;
    }
  } catch {
    // Some responses may omit JSON body; fallback to metadata timestamp
  }

  return {
    fileId: trimmedFileId,
    modifiedTime: modifiedTime ?? validated.data.metadata.updatedAt,
  };
}
