import type { StudioForgeAPI } from '@shared/ipc';

declare global {
  interface Window {
    studioforge?: StudioForgeAPI;
  }
}

export function isElectronRuntime(): boolean {
  return typeof window !== 'undefined' && typeof window.studioforge !== 'undefined';
}

export function getStudioForgeAPI(): StudioForgeAPI | null {
  if (!isElectronRuntime()) return null;
  return window.studioforge ?? null;
}
