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

export function isDesktopPointer(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(min-width: 1024px) and (pointer: fine)').matches
  );
}

export function isLocalDevHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}
