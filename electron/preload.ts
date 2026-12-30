import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron';
import {
  IPC_CHANNELS,
  type ImportMediaRequest,
  type OpenMediaDialogRequest,
  type OpenProjectRequest,
  type RelinkAssetRequest,
  type SaveDialogRequest,
  type SaveProjectRequest,
  type StudioForgeAPI,
  type ThumbnailReadyEvent,
  type WindowState,
} from '@shared/ipc';

const studioForgeAPI: StudioForgeAPI = {
  window: {
    minimize: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MINIMIZE),
    toggleMaximize: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MAXIMIZE_TOGGLE),
    close: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_CLOSE),
    getState: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_GET_STATE),
    setFullScreen: (flag: boolean) => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_SET_FULLSCREEN, flag),
    onStateChanged: (callback: (state: WindowState) => void) => {
      const listener = (_event: IpcRendererEvent, state: WindowState) => {
        callback(state);
      };
      ipcRenderer.on(IPC_CHANNELS.WINDOW_STATE_CHANGED, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.WINDOW_STATE_CHANGED, listener);
      };
    },
  },
  dialogs: {
    openMedia: (options?: OpenMediaDialogRequest) =>
      ipcRenderer.invoke(IPC_CHANNELS.DIALOG_OPEN_MEDIA, options),
    openFolder: () => ipcRenderer.invoke(IPC_CHANNELS.DIALOG_OPEN_FOLDER),
    openProject: () => ipcRenderer.invoke(IPC_CHANNELS.DIALOG_OPEN_PROJECT),
    saveProject: (options?: SaveDialogRequest) =>
      ipcRenderer.invoke(IPC_CHANNELS.DIALOG_SAVE_PROJECT, options),
    selectExportFile: (options?: SaveDialogRequest) =>
      ipcRenderer.invoke(IPC_CHANNELS.DIALOG_SELECT_EXPORT_FILE, options),
  },
  media: {
    importPaths: (request: ImportMediaRequest) =>
      ipcRenderer.invoke(IPC_CHANNELS.MEDIA_IMPORT_PATHS, request),
    verifyAssets: (filePaths: string[]) =>
      ipcRenderer.invoke(IPC_CHANNELS.MEDIA_VERIFY_ASSETS, filePaths),
    relinkAsset: (request: RelinkAssetRequest) =>
      ipcRenderer.invoke(IPC_CHANNELS.MEDIA_RELINK_ASSET, request),
    onThumbnailReady: (callback: (event: ThumbnailReadyEvent) => void) => {
      const listener = (_event: IpcRendererEvent, payload: ThumbnailReadyEvent) => {
        callback(payload);
      };
      ipcRenderer.on(IPC_CHANNELS.MEDIA_THUMBNAIL_READY, listener);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.MEDIA_THUMBNAIL_READY, listener);
      };
    },
  },
  project: {
    save: (request: SaveProjectRequest) => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_SAVE, request),
    open: (request?: OpenProjectRequest) => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_OPEN, request),
    getRecent: () => ipcRenderer.invoke(IPC_CHANNELS.PROJECT_GET_RECENT),
  },
  files: {
    getPathForFile: (file: File) => webUtils.getPathForFile(file),
  },
  system: {
    getCapabilities: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_GET_CAPABILITIES),
    refreshCapabilities: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_REFRESH_CAPABILITIES),
    getMetrics: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_GET_METRICS),
    getJobs: () => ipcRenderer.invoke(IPC_CHANNELS.SYSTEM_GET_JOBS),
  },
};

contextBridge.exposeInMainWorld('studioforge', studioForgeAPI);
