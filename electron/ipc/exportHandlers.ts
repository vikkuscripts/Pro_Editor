import fs from 'node:fs';
import { BrowserWindow, ipcMain } from 'electron';
import {
  IPC_CHANNELS,
  type ExportJobConfig,
  type ExportProgressEvent,
} from '@shared/ipc';
import { validateProjectDocument } from '../services/projects/projectService';
import { exportService } from '../services/rendering/exportService';
import { assertTrustedSender } from './validators';

export function registerExportHandlers(
  getWindow: () => BrowserWindow | null,
  devServerUrl?: string,
): void {
  ipcMain.handle(IPC_CHANNELS.EXPORT_CHECK_EXISTS, (event, filePath: unknown) => {
    assertTrustedSender(event, devServerUrl);
    if (typeof filePath !== 'string' || !filePath.trim()) return false;
    return fs.existsSync(filePath);
  });

  ipcMain.handle(
    IPC_CHANNELS.EXPORT_START,
    async (event, rawProject: unknown, rawConfig: unknown) => {
      assertTrustedSender(event, devServerUrl);
      const project = validateProjectDocument(rawProject);
      if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
        throw new Error('Invalid export configuration.');
      }
      const config = rawConfig as ExportJobConfig;
      if (typeof config.jobId !== 'string' || typeof config.outputPath !== 'string') {
        throw new Error('Export config missing jobId or outputPath.');
      }

      const emitProgress = (payload: ExportProgressEvent) => {
        const win = getWindow();
        if (win && !win.isDestroyed()) {
          win.webContents.send(IPC_CHANNELS.EXPORT_PROGRESS, payload);
        }
      };

      return exportService.startExport(project, config, emitProgress);
    },
  );

  ipcMain.handle(IPC_CHANNELS.EXPORT_CANCEL, (event, jobId: unknown) => {
    assertTrustedSender(event, devServerUrl);
    if (typeof jobId !== 'string') return false;
    return exportService.cancelExport(jobId);
  });
}
