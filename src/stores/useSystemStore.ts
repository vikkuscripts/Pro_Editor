import { create } from 'zustand';
import type {
  CacheInfo,
  ExportProgressEvent,
  JobQueueSnapshot,
  MediaCapabilities,
  ProxyStatusEvent,
  RecoveryCheckResult,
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
  cacheInfo: CacheInfo | null;
  loadingCapabilities: boolean;
  proxyProgress: Record<string, ProxyStatusEvent>;
  exportProgress: ExportProgressEvent | null;
  recoveryPrompt: RecoveryCheckResult | null;
  audioLevels: { left: number; right: number };

  bootstrap: () => Promise<() => void>;
  refreshCapabilities: () => Promise<void>;
  refreshMetrics: () => Promise<void>;
  refreshCacheInfo: () => Promise<void>;
  clearCache: () => Promise<void>;
  setProxyEvent: (ev: ProxyStatusEvent) => void;
  setExportEvent: (ev: ExportProgressEvent | null) => void;
  setRecoveryPrompt: (rec: RecoveryCheckResult | null) => void;
  setAudioLevels: (left: number, right: number) => void;
}

export const useSystemStore = create<SystemStoreState>((set) => ({
  isElectron: isElectronRuntime(),
  windowState: { isMaximized: false, isFullScreen: false, isFocused: true },
  capabilities: null,
  metrics: null,
  jobs: null,
  cacheInfo: null,
  loadingCapabilities: false,
  proxyProgress: {},
  exportProgress: null,
  recoveryPrompt: null,
  audioLevels: { left: 0, right: 0 },

  bootstrap: async () => {
    const api = getStudioForgeAPI();
    set({ isElectron: Boolean(api) });
    if (!api) {
      return () => {};
    }

    set({ loadingCapabilities: true });
    try {
      const [winState, capabilities, metrics, jobs, cacheInfo, recovery] = await Promise.all([
        api.window.getState(),
        api.system.getCapabilities(),
        api.system.getMetrics(),
        api.system.getJobs(),
        api.system.getCacheInfo(),
        api.project.checkRecovery(),
      ]);
      set({
        windowState: winState,
        capabilities,
        metrics,
        jobs,
        cacheInfo,
        recoveryPrompt: recovery.hasRecovery ? recovery : null,
        loadingCapabilities: false,
      });
    } catch {
      set({ loadingCapabilities: false });
    }

    const unsubWin = api.window.onStateChanged((windowState) => set({ windowState }));
    const unsubExport = api.export.onProgress((ev) => set({ exportProgress: ev }));

    return () => {
      unsubWin();
      unsubExport();
    };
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
      // Non-fatal
    }
  },

  refreshCacheInfo: async () => {
    const api = getStudioForgeAPI();
    if (!api) return;
    try {
      const cacheInfo = await api.system.getCacheInfo();
      set({ cacheInfo });
    } catch {
      // Non-fatal
    }
  },

  clearCache: async () => {
    const api = getStudioForgeAPI();
    if (!api) return;
    const cacheInfo = await api.system.clearCache();
    set({ cacheInfo });
  },

  setProxyEvent: (ev) =>
    set((s) => ({
      proxyProgress: { ...s.proxyProgress, [ev.assetId]: ev },
    })),

  setExportEvent: (exportProgress) => set({ exportProgress }),
  setRecoveryPrompt: (recoveryPrompt) => set({ recoveryPrompt }),
  setAudioLevels: (left, right) => set({ audioLevels: { left, right } }),
}));
