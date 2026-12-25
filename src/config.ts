// =========================================================================
// Build-time Configuration Flags (non-bypassable via URL query or hash)
// =========================================================================

export const IS_READONLY: boolean = import.meta.env.VITE_READONLY_MODE === 'true';

export const ENV_GOOGLE_CLIENT_ID: string = (
  import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ''
).trim();

export const ENV_DRIVE_FOLDER_ID: string = (
  import.meta.env.VITE_DRIVE_FOLDER_ID ?? ''
).trim();
