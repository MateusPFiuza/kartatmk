// Loads Playwright from the project (npm i) or from a global install.
import { createRequire } from 'node:module';
export async function playwright() {
  try { return await import('playwright'); } catch { return createRequire(import.meta.url)('playwright'); }
}
