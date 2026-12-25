// =========================================================================
// Zod Bootstrap — Enables jitless mode for strict CSP (no 'unsafe-eval')
// =========================================================================
import { z } from 'zod';

let configured = false;

export function ensureZodJitless(): void {
  if (configured) return;
  z.config({ jitless: true });
  configured = true;
}
