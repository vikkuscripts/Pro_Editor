import { BrowserWindow, dialog, ipcMain } from 'electron';
import {
  IPC_CHANNELS,
  type OpenProjectRequest,
  type SaveProjectRequest,
} from '@shared/ipc';
import { PROJECT_FILE_EXTENSION } from '@shared/hardware';
import { mediaRepository } from '../database/mediaRepository';
import {
  openProjectFromFile,
  saveProjectToFile,
  validateProjectDocument,
} from '../services/projects/projectService';
import { assertTrustedSender, sanitizeFileName } from './validators';

export function registerProjectHandlers(
  getWindow: () => BrowserWindow | null,
  devServerUrl?: string,
): void {
  ipcMain.handle(IPC_CHANNELS.PROJECT_SAVE, async (event, rawReq: unknown) => {
    assertTrustedSender(event, devServerUrl);
    if (!rawReq || typeof rawReq !== 'object' || Array.isArray(rawReq)) {
      throw new Error('Invalid project save payload.');
    }

    const req = rawReq as Partial<SaveProjectRequest>;
    const project = validateProjectDocument(req.project);
    let targetPath = project.filePath;

    if (!targetPath || req.saveAs) {
      const win = getWindow();
      const safeName = sanitizeFileName(project.name || 'Untitled Sequence');
      const dialogConfig = {
        title: 'Save StudioForge Project',
        defaultPath: `${safeName}.${PROJECT_FILE_EXTENSION}`,
        filters: [{ name: 'StudioForge Project', extensions: [PROJECT_FILE_EXTENSION] }],
      };
      const pick = win
        ? await dialog.showSaveDialog(win, dialogConfig)
        : await dialog.showSaveDialog(dialogConfig);

      if (pick.canceled || !pick.filePath) {
        return { canceled: true, filePath: null };
      }
      targetPath = pick.filePath;
    }

    try {
      const saved = await saveProjectToFile(project, targetPath);
      return {
        canceled: false,
        filePath: saved.filePath,
        updatedAt: saved.updatedAt,
      };
    } catch (error) {
      return {
        canceled: false,
        filePath: null,
        error: error instanceof Error ? error.message : 'Failed to save project file.',
      };
    }
  });

  ipcMain.handle(IPC_CHANNELS.PROJECT_OPEN, async (event, rawReq?: unknown) => {
    assertTrustedSender(event, devServerUrl);
    const req =
      rawReq && typeof rawReq === 'object' && !Array.isArray(rawReq)
        ? (rawReq as OpenProjectRequest)
        : {};

    let targetPath = typeof req.filePath === 'string' && req.filePath.trim() ? req.filePath : null;

    if (!targetPath) {
      const win = getWindow();
      const dialogConfig = {
        title: 'Open StudioForge Project',
        filters: [{ name: 'StudioForge Project', extensions: [PROJECT_FILE_EXTENSION] }],
        properties: ['openFile' as const],
      };
      const pick = win
        ? await dialog.showOpenDialog(win, dialogConfig)
        : await dialog.showOpenDialog(dialogConfig);

      if (pick.canceled || pick.filePaths.length === 0) {
        return { canceled: true, project: null, missingCount: 0 };
      }
      targetPath = pick.filePaths[0];
    }

    try {
      const opened = await openProjectFromFile(targetPath);
      return {
        canceled: false,
        project: opened.project,
        missingCount: opened.missingCount,
      };
    } catch (error) {
      return {
        canceled: false,
        project: null,
        missingCount: 0,
        error: error instanceof Error ? error.message : 'Failed to open project file.',
      };
    }
  });

  ipcMain.handle(IPC_CHANNELS.PROJECT_GET_RECENT, (event) => {
    assertTrustedSender(event, devServerUrl);
    return mediaRepository.listRecentProjects(10);
  });
}
