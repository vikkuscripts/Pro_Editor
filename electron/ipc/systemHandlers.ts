import { ipcMain } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc';
import { probeMediaCapabilities } from '../services/ffmpeg/capabilityProbe';
import { getSystemMetrics } from '../services/system/resourceMonitor';
import { jobScheduler } from '../services/system/jobScheduler';
import { assertTrustedSender } from './validators';

export function registerSystemHandlers(devServerUrl?: string): void {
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
}
