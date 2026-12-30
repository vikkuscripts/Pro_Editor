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
    if (api) {
      cleanupThumb = api.media.onThumbnailReady((ev) => {
        useProjectStore.getState().updateAssetThumbnail(ev.assetId, ev.thumbnailPath);
      });
      void api.project.getRecent().then((recent) => {
        useProjectStore.getState().setRecentProjects(recent);
      });
    }

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshMetrics();
      }
    }, HARDWARE_OPTIMIZATION_DEFAULTS.metricsPollIntervalMs);

    return () => {
      cleanupSystem();
      cleanupThumb();
      window.clearInterval(interval);
    };
  }, [bootstrap, refreshMetrics]);
}
