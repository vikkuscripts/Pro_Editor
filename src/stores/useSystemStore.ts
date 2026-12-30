import { create } from 'zustand';
import type {
  JobQueueSnapshot,
  MediaCapabilities,
  SystemMetrics,
  WindowState,
} from '@shared/ipc';
import { getStudioForgeAPI, isElectronRuntime } from '@/utils/electronBridge';

interface SystemStoreState {
  isElectron: boolean;
  windowState: WindowState;
  capabilities: MediaCapabilities | null;
  metrics: SystemMetrics | null;
  jobs: JobQueueSnapshot | null;
  loadingCapabilities: boolean;

  bootstrap: () => Promise<() => void>;
  refreshCapabilities: () => Promise<void>;
  refreshMetrics: () => Promise<void>;
}

export const useSystemStore = create<SystemStoreState>((set) => ({
  isElectron: isElectronRuntime(),
  windowState: { isMaximized: false, isFullScreen: false, isFocused: true },
  capabilities: null,
  metrics: null,
  jobs: null,
  loadingCapabilities: false,

  bootstrap: async () => {
    const api = getStudioForgeAPI();
    set({ isElectron: Boolean(api) });
    if (!api) {
      return () => {};
    }

    set({ loadingCapabilities: true });
    try {
      const [winState, capabilities, metrics, jobs] = await Promise.all([
        api.window.getState(),
        api.system.getCapabilities(),
        api.system.getMetrics(),
        api.system.getJobs(),
      ]);
      set({
        windowState: winState,
        capabilities,
        metrics,
        jobs,
        loadingCapabilities: false,
      });
    } catch {
      set({ loadingCapabilities: false });
    }

    const unsubscribe = api.window.onStateChanged((windowState) => {
      set({ windowState });
    });

    return unsubscribe;
  },

  refreshCapabilities: async () => {
    const api = getStudioForgeAPI();
    if (!api) return;
    set({ loadingCapabilities: true });
    try {
      const capabilities = await api.system.refreshCapabilities();
      set({ capabilities, loadingCapabilities: false });
    } catch {
      set({ loadingCapabilities: false });
    }
  },

  refreshMetrics: async () => {
    const api = getStudioForgeAPI();
    if (!api) return;
    try {
      const [metrics, jobs] = await Promise.all([
        api.system.getMetrics(),
        api.system.getJobs(),
      ]);
      set({ metrics, jobs });
    } catch {
      // Non-fatal telemetry failure
    }
  },
}));
