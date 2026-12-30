import fs from 'node:fs/promises';
import path from 'node:path';
import { BrowserWindow, dialog, ipcMain, type FileFilter } from 'electron';
import { IPC_CHANNELS, type MediaDialogCategory } from '@shared/ipc';
import {
  PROJECT_FILE_EXTENSION,
  SUPPORTED_AUDIO_EXTENSIONS,
  SUPPORTED_IMAGE_EXTENSIONS,
  SUPPORTED_VIDEO_EXTENSIONS,
} from '@shared/hardware';
import {
  assertTrustedSender,
  getAllowedMediaExtensions,
  isSupportedMediaFile,
  validateOpenMediaRequest,
  validateSaveDialogRequest,
} from './validators';

function buildMediaFilters(category: MediaDialogCategory): FileFilter[] {
  if (category === 'video') {
    return [{ name: 'Video Files', extensions: [...SUPPORTED_VIDEO_EXTENSIONS] }];
  }
  if (category === 'audio') {
    return [{ name: 'Audio Files', extensions: [...SUPPORTED_AUDIO_EXTENSIONS] }];
  }
  if (category === 'image') {
    return [{ name: 'Image Files', extensions: [...SUPPORTED_IMAGE_EXTENSIONS] }];
  }
  return [
    { name: 'All Supported Media', extensions: getAllowedMediaExtensions('all') },
    { name: 'Video Files', extensions: [...SUPPORTED_VIDEO_EXTENSIONS] },
    { name: 'Audio Files', extensions: [...SUPPORTED_AUDIO_EXTENSIONS] },
    { name: 'Image Files', extensions: [...SUPPORTED_IMAGE_EXTENSIONS] },
  ];
}

async function discoverMediaInFolder(folderPath: string, limit = 500): Promise<string[]> {
  const discovered: string[] = [];
  const entries = await fs.readdir(folderPath, { withFileTypes: true });
  for (const entry of entries) {
    if (discovered.length >= limit) break;
    if (entry.isFile()) {
      const fullPath = path.join(folderPath, entry.name);
      if (isSupportedMediaFile(fullPath, 'all')) {
        discovered.push(fullPath);
      }
    }
  }
  return discovered.sort((a, b) => a.localeCompare(b));
}

export function registerDialogHandlers(
  getWindow: () => BrowserWindow | null,
  devServerUrl?: string,
): void {
  ipcMain.handle(IPC_CHANNELS.DIALOG_OPEN_MEDIA, async (event, rawOptions: unknown) => {
    assertTrustedSender(event, devServerUrl);
    const options = validateOpenMediaRequest(rawOptions);
    const win = getWindow();
    const properties: Array<'openFile' | 'multiSelections'> = options.multiSelect
      ? ['openFile', 'multiSelections']
      : ['openFile'];

    const dialogConfig = {
      title: 'Import Media into StudioForge',
      filters: buildMediaFilters(options.category),
      properties,
    };

    const result = win
      ? await dialog.showOpenDialog(win, dialogConfig)
      : await dialog.showOpenDialog(dialogConfig);

    if (result.canceled) {
      return { canceled: true, filePaths: [], rejectedCount: 0 };
    }

    const accepted = result.filePaths.filter((p) => isSupportedMediaFile(p, options.category));
    return {
      canceled: false,
      filePaths: accepted,
      rejectedCount: result.filePaths.length - accepted.length,
    };
  });

  ipcMain.handle(IPC_CHANNELS.DIALOG_OPEN_FOLDER, async (event) => {
    assertTrustedSender(event, devServerUrl);
    const win = getWindow();
    const dialogConfig = {
      title: 'Import Media Folder',
      properties: ['openDirectory' as const],
    };

    const result = win
      ? await dialog.showOpenDialog(win, dialogConfig)
      : await dialog.showOpenDialog(dialogConfig);

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true, folderPath: null, discoveredFiles: [] };
    }

    const folderPath = result.filePaths[0];
    try {
      const discoveredFiles = await discoverMediaInFolder(folderPath);
      return { canceled: false, folderPath, discoveredFiles };
    } catch (error) {
      return {
        canceled: false,
        folderPath,
        discoveredFiles: [],
        error: error instanceof Error ? error.message : 'Unable to scan selected folder.',
      };
    }
  });

  ipcMain.handle(IPC_CHANNELS.DIALOG_OPEN_PROJECT, async (event) => {
    assertTrustedSender(event, devServerUrl);
    const win = getWindow();
    const dialogConfig = {
      title: 'Open StudioForge Project',
      filters: [{ name: 'StudioForge Project', extensions: [PROJECT_FILE_EXTENSION] }],
      properties: ['openFile' as const],
    };

    const result = win
      ? await dialog.showOpenDialog(win, dialogConfig)
      : await dialog.showOpenDialog(dialogConfig);

    if (result.canceled) {
      return { canceled: true, filePaths: [], rejectedCount: 0 };
    }

    const accepted = result.filePaths.filter(
      (p) => path.extname(p).toLowerCase() === `.${PROJECT_FILE_EXTENSION}`,
    );

    return {
      canceled: false,
      filePaths: accepted,
      rejectedCount: result.filePaths.length - accepted.length,
    };
  });

  ipcMain.handle(IPC_CHANNELS.DIALOG_SAVE_PROJECT, async (event, rawOptions: unknown) => {
    assertTrustedSender(event, devServerUrl);
    const { defaultName } = validateSaveDialogRequest(rawOptions, 'sfproj');
    const win = getWindow();
    const dialogConfig = {
      title: 'Save StudioForge Project',
      defaultPath: `${defaultName}.${PROJECT_FILE_EXTENSION}`,
      filters: [{ name: 'StudioForge Project', extensions: [PROJECT_FILE_EXTENSION] }],
    };

    const result = win
      ? await dialog.showSaveDialog(win, dialogConfig)
      : await dialog.showSaveDialog(dialogConfig);

    return {
      canceled: result.canceled,
      filePath: result.canceled ? null : result.filePath ?? null,
    };
  });

  ipcMain.handle(IPC_CHANNELS.DIALOG_SELECT_EXPORT_FILE, async (event, rawOptions: unknown) => {
    assertTrustedSender(event, devServerUrl);
    const { defaultName, extension } = validateSaveDialogRequest(rawOptions, 'mp4');
    const win = getWindow();
    const dialogConfig = {
      title: 'Select Export Output File',
      defaultPath: `${defaultName}.${extension}`,
      filters: [{ name: `${extension.toUpperCase()} File`, extensions: [extension] }],
    };

    const result = win
      ? await dialog.showSaveDialog(win, dialogConfig)
      : await dialog.showSaveDialog(dialogConfig);

    return {
      canceled: result.canceled,
      filePath: result.canceled ? null : result.filePath ?? null,
    };
  });
}
