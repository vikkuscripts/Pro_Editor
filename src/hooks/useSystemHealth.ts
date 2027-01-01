import { useEffect } from 'react';
import { HARDWARE_OPTIMIZATION_DEFAULTS } from '@shared/hardware';
import { useProjectStore } from '@/stores/useProjectStore';
import { useSystemStore } from '@/stores/useSystemStore';
import { getStudioForgeAPI } from '@/utils/electronBridge';

export function useSystemHealth() {
  const bootstrap = useSystemStore((s) => s.bootstrap);
  const refreshMetrics = useSystemStore((s) => s.refreshMetrics);

  useEffect(() => {
    let cleanupSystem: () => void = () => {};
    void bootstrap().then((unsub) => {
      cleanupSystem = unsub;
    });

    const api = getStudioForgeAPI();
    let cleanupThumb: () => void = () => {};
    let cleanupProxy: () => void = () => {};

    if (api) {
      cleanupThumb = api.media.onThumbnailReady((ev) => {
        useProjectStore.getState().updateAssetThumbnail(ev.assetId, ev.thumbnailPath);
      });
      cleanupProxy = api.media.onProxyStatus((ev) => {
        useSystemStore.getState().setProxyEvent(ev);
        useProjectStore
          .getState()
          .updateAssetProxyStatus(ev.assetId, ev.status, ev.proxyPath);
      });
      void api.project.getRecent().then((recent) => {
        useProjectStore.getState().setRecentProjects(recent);
      });
    }

    const metricsInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshMetrics();
      }
    }, HARDWARE_OPTIMIZATION_DEFAULTS.metricsPollIntervalMs);

    const autosaveInterval = window.setInterval(() => {
      if (!api) return;
      const projState = useProjectStore.getState();
      if (projState.isDirty) {
        void api.project.autosave(projState.project);
      }
    }, 60_000);

    return () => {
      cleanupSystem();
      cleanupThumb();
      cleanupProxy();
      window.clearInterval(metricsInterval);
      window.clearInterval(autosaveInterval);
    };
  }, [bootstrap, refreshMetrics]);
}
