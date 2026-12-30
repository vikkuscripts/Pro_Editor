import fs from 'node:fs';
import { BrowserWindow, dialog, ipcMain } from 'electron';
import {
  IPC_CHANNELS,
  type ImportMediaRequest,
  type RelinkAssetRequest,
} from '@shared/ipc';
import {
  SUPPORTED_AUDIO_EXTENSIONS,
  SUPPORTED_IMAGE_EXTENSIONS,
  SUPPORTED_VIDEO_EXTENSIONS,
} from '@shared/hardware';
import { importMediaFiles } from '../services/media/mediaImportService';
import {
  assertTrustedSender,
  validatePositiveNumber,
  validateStringArray,
} from './validators';

export function registerMediaHandlers(
  getWindow: () => BrowserWindow | null,
  devServerUrl?: string,
): void {
  const emitThumbnailReady = (assetId: string, thumbnailPath: string) => {
    const win = getWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send(IPC_CHANNELS.MEDIA_THUMBNAIL_READY, { assetId, thumbnailPath });
    }
  };

  ipcMain.handle(IPC_CHANNELS.MEDIA_IMPORT_PATHS, async (event, rawReq: unknown) => {
    assertTrustedSender(event, devServerUrl);
    if (!rawReq || typeof rawReq !== 'object' || Array.isArray(rawReq)) {
      throw new Error('Invalid media import payload.');
    }
    const req = rawReq as Partial<ImportMediaRequest>;
    const filePaths = validateStringArray(req.filePaths, 'filePaths');
    const projectFps = validatePositiveNumber(req.projectFps, 30, 1, 240);
    return importMediaFiles(filePaths, projectFps, emitThumbnailReady);
  });

  ipcMain.handle(IPC_CHANNELS.MEDIA_VERIFY_ASSETS, (event, rawPaths: unknown) => {
    assertTrustedSender(event, devServerUrl);
    const filePaths = validateStringArray(rawPaths, 'filePaths');
    const missingPaths = filePaths.filter((filePath) => !fs.existsSync(filePath));
    return { missingPaths };
  });

  ipcMain.handle(IPC_CHANNELS.MEDIA_RELINK_ASSET, async (event, rawReq: unknown) => {
    assertTrustedSender(event, devServerUrl);
    if (!rawReq || typeof rawReq !== 'object' || Array.isArray(rawReq)) {
      throw new Error('Invalid relink payload.');
    }
    const req = rawReq as Partial<RelinkAssetRequest>;
    const expectedType = req.expectedType === 'audio' || req.expectedType === 'image' ? req.expectedType : 'video';
    const projectFps = validatePositiveNumber(req.projectFps, 30, 1, 240);

    const extensions =
      expectedType === 'video'
        ? [...SUPPORTED_VIDEO_EXTENSIONS]
        : expectedType === 'audio'
          ? [...SUPPORTED_AUDIO_EXTENSIONS]
          : [...SUPPORTED_IMAGE_EXTENSIONS];

    const win = getWindow();
    const dialogConfig = {
      title: `Relink Missing ${expectedType.toUpperCase()} Media`,
      filters: [{ name: `${expectedType.toUpperCase()} Files`, extensions }],
      properties: ['openFile' as const],
    };

    const pick = win
      ? await dialog.showOpenDialog(win, dialogConfig)
      : await dialog.showOpenDialog(dialogConfig);

    if (pick.canceled || pick.filePaths.length === 0) {
      return { canceled: true, asset: null };
    }

    const imported = await importMediaFiles([pick.filePaths[0]], projectFps, emitThumbnailReady);
    if (imported.assets.length === 0) {
      return {
        canceled: false,
        asset: null,
        error: imported.errors[0]?.reason ?? 'Failed to inspect replacement file.',
      };
    }

    return {
      canceled: false,
      asset: {
        ...imported.assets[0],
        id: typeof req.assetId === 'string' && req.assetId ? req.assetId : imported.assets[0].id,
      },
    };
  });
}
