import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { app, BrowserWindow, protocol } from 'electron';
import { IPC_CHANNELS } from '@shared/ipc';
import { MEDIA_PROTOCOL_SCHEME } from '@shared/mediaUrl';
import { mediaRepository } from './database/mediaRepository';
import { registerDialogHandlers } from './ipc/dialogHandlers';
import { registerExportHandlers } from './ipc/exportHandlers';
import { registerMediaHandlers } from './ipc/mediaHandlers';
import { registerProjectHandlers } from './ipc/projectHandlers';
import { registerSystemHandlers } from './ipc/systemHandlers';
import { buildWindowState, registerWindowHandlers } from './ipc/windowHandlers';
import { isAllowedSenderUrl } from './ipc/validators';
import { waveformService } from './services/audio/waveformService';
import { probeMediaCapabilities } from './services/ffmpeg/capabilityProbe';
import { mediaRegistry } from './services/media/mediaRegistry';
import { recoveryService } from './services/projects/recoveryService';
import { proxyService } from './services/proxies/proxyService';
import { jobScheduler } from './services/system/jobScheduler';
import { thumbnailService } from './services/thumbnails/thumbnailService';

protocol.registerSchemesAsPrivileged([
  {
    scheme: MEDIA_PROTOCOL_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
    },
  },
]);

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.tiff': 'image/tiff',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.m4a': 'audio/mp4',
};

const devServerUrl = process.env.STUDIOFORGE_DEV_URL;
let mainWindow: BrowserWindow | null = null;

function emitWindowState(win: BrowserWindow): void {
  if (win.isDestroyed()) return;
  win.webContents.send(IPC_CHANNELS.WINDOW_STATE_CHANGED, buildWindowState(win));
}

function registerMediaProtocol(): void {
  protocol.handle(MEDIA_PROTOCOL_SCHEME, (request) => {
    try {
      const parsed = new URL(request.url);
      const rawPath = parsed.searchParams.get('path');
      if (!rawPath) {
        return new Response('Missing path', { status: 400 });
      }

      const resolved = path.resolve(rawPath);
      if (!mediaRegistry.isAllowed(resolved)) {
        return new Response('Forbidden', { status: 403 });
      }

      if (!fs.existsSync(resolved)) {
        return new Response('Not Found', { status: 404 });
      }

      const stat = fs.statSync(resolved);
      if (!stat.isFile()) {
        return new Response('Not Found', { status: 404 });
      }

      const ext = path.extname(resolved).toLowerCase();
      const contentType = MIME_BY_EXT[ext] ?? 'application/octet-stream';
      const fileSize = stat.size;
      const rangeHeader = request.headers.get('range');

      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
        if (match) {
          const start = Math.min(Number(match[1]), Math.max(0, fileSize - 1));
          const requestedEnd = match[2] ? Number(match[2]) : fileSize - 1;
          const end = Math.min(requestedEnd, Math.max(0, fileSize - 1));

          if (start <= end && fileSize > 0) {
            const nodeStream = fs.createReadStream(resolved, { start, end });
            const webStream = Readable.toWeb(
              nodeStream,
            ) as unknown as ConstructorParameters<typeof Response>[0];
            return new Response(webStream, {
              status: 206,
              headers: {
                'Content-Type': contentType,
                'Content-Range': `bytes ${start}-${end}/${fileSize}`,
                'Accept-Ranges': 'bytes',
                'Content-Length': String(end - start + 1),
              },
            });
          }
        }
      }

      const nodeStream = fs.createReadStream(resolved);
      const webStream = Readable.toWeb(
        nodeStream,
      ) as unknown as ConstructorParameters<typeof Response>[0];
      return new Response(webStream, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Accept-Ranges': 'bytes',
          'Content-Length': String(fileSize),
        },
      });
    } catch {
      return new Response('Internal Media Error', { status: 500 });
    }
  });
}

function createMainWindow(): BrowserWindow {
  const preloadPath = path.join(__dirname, 'preload.cjs');

  const win = new BrowserWindow({
    width: 1440,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#121316',
    frame: false,
    titleBarStyle: 'hidden',
    show: false,
    title: 'StudioForge — Personal Video Editing Studio',
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      devTools: Boolean(devServerUrl),
    },
  });

  win.once('ready-to-show', () => {
    win.show();
    emitWindowState(win);
  });

  win.on('maximize', () => emitWindowState(win));
  win.on('unmaximize', () => emitWindowState(win));
  win.on('enter-full-screen', () => emitWindowState(win));
  win.on('leave-full-screen', () => emitWindowState(win));
  win.on('focus', () => emitWindowState(win));
  win.on('blur', () => emitWindowState(win));

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedSenderUrl(targetUrl, devServerUrl)) {
      event.preventDefault();
    }
  });

  if (devServerUrl) {
    void win.loadURL(devServerUrl);
  } else {
    const distHtml = path.join(__dirname, '..', 'dist', 'index.html');
    void win.loadFile(distHtml);
  }

  win.on('closed', () => {
    mainWindow = null;
  });

  mainWindow = win;
  return win;
}

const singleInstanceLock = app.requestSingleInstanceLock();
if (!singleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady()
    .then(async () => {
      const userDataDir = app.getPath('userData');
      const cacheDir = path.join(userDataDir, 'cache');
      thumbnailService.configure(cacheDir);
      proxyService.configure(cacheDir);
      waveformService.configure(cacheDir);
      recoveryService.configure(userDataDir);
      mediaRegistry.registerCacheDir(cacheDir);
      await mediaRepository.init(userDataDir, __dirname);

      registerMediaProtocol();
      registerWindowHandlers(() => mainWindow, devServerUrl);
      registerDialogHandlers(() => mainWindow, devServerUrl);
      registerSystemHandlers(cacheDir, devServerUrl);
      registerMediaHandlers(() => mainWindow, devServerUrl);
      registerProjectHandlers(() => mainWindow, devServerUrl);
      registerExportHandlers(() => mainWindow, devServerUrl);

      void probeMediaCapabilities(false);
      createMainWindow();

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
          createMainWindow();
        }
      });
    })
    .catch((err) => {
      console.error('Failed to initialize StudioForge main process:', err);
      app.quit();
    });

  app.on('before-quit', () => {
    jobScheduler.cancelAll();
    mediaRepository.close();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
