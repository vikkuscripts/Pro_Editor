import type { MediaType, ProjectDocument } from './project';

export const IPC_CHANNELS = {
  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_MAXIMIZE_TOGGLE: 'window:maximize-toggle',
  WINDOW_CLOSE: 'window:close',
  WINDOW_GET_STATE: 'window:get-state',
  WINDOW_SET_FULLSCREEN: 'window:set-fullscreen',
  WINDOW_STATE_CHANGED: 'window:state-changed',

  DIALOG_OPEN_MEDIA: 'dialog:open-media',
  DIALOG_OPEN_FOLDER: 'dialog:open-folder',
  DIALOG_OPEN_PROJECT: 'dialog:open-project',
  DIALOG_SAVE_PROJECT: 'dialog:save-project',
  DIALOG_SELECT_EXPORT_FILE: 'dialog:select-export-file',

  SYSTEM_GET_CAPABILITIES: 'system:get-capabilities',
  SYSTEM_REFRESH_CAPABILITIES: 'system:refresh-capabilities',
  SYSTEM_GET_METRICS: 'system:get-metrics',
  SYSTEM_GET_JOBS: 'system:get-jobs',

  MEDIA_IMPORT_PATHS: 'media:import-paths',
  MEDIA_VERIFY_ASSETS: 'media:verify-assets',
  MEDIA_RELINK_ASSET: 'media:relink-asset',
  MEDIA_THUMBNAIL_READY: 'media:thumbnail-ready',

  PROJECT_SAVE: 'project:save',
  PROJECT_OPEN: 'project:open',
  PROJECT_GET_RECENT: 'project:get-recent',
} as const;

export interface WindowState {
  isMaximized: boolean;
  isFullScreen: boolean;
  isFocused: boolean;
}

export type MediaDialogCategory = 'all' | 'video' | 'audio' | 'image';

export interface OpenMediaDialogRequest {
  category?: MediaDialogCategory;
  multiSelect?: boolean;
}

export interface OpenDialogResult {
  canceled: boolean;
  filePaths: string[];
  rejectedCount: number;
  error?: string;
}

export interface OpenFolderResult {
  canceled: boolean;
  folderPath: string | null;
  discoveredFiles: string[];
  error?: string;
}

export interface SaveDialogRequest {
  defaultName?: string;
  extension?: 'sfproj' | 'mp4' | 'mov' | 'mkv' | 'webm' | 'mp3' | 'wav' | 'aac';
}

export interface SaveDialogResult {
  canceled: boolean;
  filePath: string | null;
  error?: string;
}

export interface ImportMediaRequest {
  filePaths: string[];
  projectFps: number;
}

export interface ImportMediaError {
  filePath: string;
  reason: string;
}

export interface ImportMediaResult {
  assets: import('./project').MediaAsset[];
  errors: ImportMediaError[];
}

export interface VerifyAssetsResult {
  missingPaths: string[];
}

export interface RelinkAssetRequest {
  assetId: string;
  expectedType: MediaType;
  projectFps: number;
}

export interface RelinkAssetResult {
  canceled: boolean;
  asset: import('./project').MediaAsset | null;
  error?: string;
}

export interface ThumbnailReadyEvent {
  assetId: string;
  thumbnailPath: string;
}

export interface SaveProjectRequest {
  project: ProjectDocument;
  saveAs?: boolean;
}

export interface SaveProjectResult {
  canceled: boolean;
  filePath: string | null;
  updatedAt?: string;
  error?: string;
}

export interface OpenProjectRequest {
  filePath?: string;
}

export interface OpenProjectResult {
  canceled: boolean;
  project: ProjectDocument | null;
  missingCount: number;
  error?: string;
}

export interface RecentProjectEntry {
  id: string;
  name: string;
  filePath: string;
  lastOpenedAt: string;
}

export interface MediaCapabilities {
  ffmpegAvailable: boolean;
  ffmpegPath: string | null;
  ffmpegVersion: string | null;
  ffprobeAvailable: boolean;
  ffprobePath: string | null;
  ffprobeVersion: string | null;
  hwAccelMethods: string[];
  availableEncoders: string[];
  qsvSupported: boolean;
  qsvEncoderUsable: boolean;
  d3d11vaSupported: boolean;
  mfSupported: boolean;
  recommendedVideoEncoder: string;
  recommendedEncoderLabel: string;
  probeNotes: string[];
  checkedAt: string;
}

export type MemoryPressureLevel = 'normal' | 'elevated' | 'high';

export interface SystemMetrics {
  processRssMb: number;
  heapUsedMb: number;
  totalRamMb: number;
  freeRamMb: number;
  ramUsagePercent: number;
  cpuModel: string;
  cpuCores: number;
  cpuLoadPercent: number;
  memoryPressure: MemoryPressureLevel;
  activeJobCount: number;
  queuedJobCount: number;
  platform: string;
  arch: string;
  nodeVersion: string;
  electronVersion: string;
}

export type BackgroundJobKind =
  | 'probe'
  | 'thumbnail'
  | 'waveform'
  | 'proxy'
  | 'preview'
  | 'export';

export type BackgroundJobStatus = 'queued' | 'running' | 'completed' | 'canceled' | 'failed';

export interface BackgroundJobSummary {
  id: string;
  kind: BackgroundJobKind;
  label: string;
  status: BackgroundJobStatus;
  progress: number;
  priority: number;
  createdAt: string;
}

export interface JobQueueSnapshot {
  maxConcurrentHeavyJobs: number;
  pausedForMemoryPressure: boolean;
  activeJobs: BackgroundJobSummary[];
  queuedJobs: BackgroundJobSummary[];
}

export interface StudioForgeAPI {
  window: {
    minimize: () => Promise<void>;
    toggleMaximize: () => Promise<WindowState>;
    close: () => Promise<void>;
    getState: () => Promise<WindowState>;
    setFullScreen: (flag: boolean) => Promise<WindowState>;
    onStateChanged: (callback: (state: WindowState) => void) => () => void;
  };
  dialogs: {
    openMedia: (options?: OpenMediaDialogRequest) => Promise<OpenDialogResult>;
    openFolder: () => Promise<OpenFolderResult>;
    openProject: () => Promise<OpenDialogResult>;
    saveProject: (options?: SaveDialogRequest) => Promise<SaveDialogResult>;
    selectExportFile: (options?: SaveDialogRequest) => Promise<SaveDialogResult>;
  };
  media: {
    importPaths: (request: ImportMediaRequest) => Promise<ImportMediaResult>;
    verifyAssets: (filePaths: string[]) => Promise<VerifyAssetsResult>;
    relinkAsset: (request: RelinkAssetRequest) => Promise<RelinkAssetResult>;
    onThumbnailReady: (callback: (event: ThumbnailReadyEvent) => void) => () => void;
  };
  project: {
    save: (request: SaveProjectRequest) => Promise<SaveProjectResult>;
    open: (request?: OpenProjectRequest) => Promise<OpenProjectResult>;
    getRecent: () => Promise<RecentProjectEntry[]>;
  };
  files: {
    getPathForFile: (file: File) => string;
  };
  system: {
    getCapabilities: () => Promise<MediaCapabilities>;
    refreshCapabilities: () => Promise<MediaCapabilities>;
    getMetrics: () => Promise<SystemMetrics>;
    getJobs: () => Promise<JobQueueSnapshot>;
  };
}
