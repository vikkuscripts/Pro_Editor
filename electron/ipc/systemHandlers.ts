import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc';
import { probeMediaCapabilities } from '../services/ffmpeg/capabilityProbe';
import { clearAllCache, getCacheInfo } from '../services/system/cacheManager';
import { jobScheduler } from '../services/system/jobScheduler';
import { getSystemMetrics } from '../services/system/resourceMonitor';
import { assertTrustedSender } from './validators';

export function registerSystemHandlers(cacheRootDir: string, devServerUrl?: string): void {
  ipcMain.handle(IPC_CHANNELS.SYSTEM_GET_CAPABILITIES, async (event) => {
    assertTrustedSender(event, devServerUrl);
    return probeMediaCapabilities(false);
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_REFRESH_CAPABILITIES, async (event) => {
    assertTrustedSender(event, devServerUrl);
    return probeMediaCapabilities(true);
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_GET_METRICS, (event) => {
    assertTrustedSender(event, devServerUrl);
    return getSystemMetrics();
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_GET_JOBS, (event) => {
    assertTrustedSender(event, devServerUrl);
    return jobScheduler.getSnapshot();
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_GET_CACHE_INFO, (event) => {
    assertTrustedSender(event, devServerUrl);
    return getCacheInfo(cacheRootDir);
  });

  ipcMain.handle(IPC_CHANNELS.SYSTEM_CLEAR_CACHE, (event) => {
    assertTrustedSender(event, devServerUrl);
    return clearAllCache(cacheRootDir);
  });
}
