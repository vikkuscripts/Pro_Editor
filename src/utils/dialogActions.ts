import type { MediaDialogCategory } from '@shared/ipc';
import type { MediaAsset, MediaType } from '@shared/project';
import { exportTextClipsToSrt } from '@/features/subtitles/srtParser';
import { useProjectStore } from '@/stores/useProjectStore';
import { useWorkspaceStore } from '@/stores/useWorkspaceStore';
import { getStudioForgeAPI } from '@/utils/electronBridge';

function requireElectronApi() {
  const api = getStudioForgeAPI();
  if (!api) {
    useWorkspaceStore
      .getState()
      .showNotice('warning', 'Native file and media operations require the Electron desktop runtime.');
    return null;
  }
  return api;
}

export async function generateProxyForAsset(asset: MediaAsset): Promise<void> {
  const api = requireElectronApi();
  if (!api || asset.type !== 'video' || asset.missing) return;
  const settings = useProjectStore.getState().project.settings;
  if (settings.proxyProfile === 'original') return;

  await api.media.generateProxy({
    assetId: asset.id,
    filePath: asset.filePath,
    profile: settings.proxyProfile,
    useHardwareEncoder: settings.hardwareAcceleration,
  });
}

export async function importMediaFromPaths(
  filePaths: string[],
  addFirstToTimeline = false,
): Promise<void> {
  const api = requireElectronApi();
  if (!api || filePaths.length === 0) return;

  const projectStore = useProjectStore.getState();
  const workspaceStore = useWorkspaceStore.getState();
  const result = await api.media.importPaths({
    filePaths,
    projectFps: projectStore.project.settings.fps,
  });

  if (result.assets.length > 0) {
    useProjectStore.getState().addAssets(result.assets);
    if (addFirstToTimeline) {
      useProjectStore.getState().addAssetToTimeline(result.assets[0].id);
    }

    // Fetch waveform peaks in background for audio & video-with-audio assets
    for (const asset of result.assets) {
      if (asset.type === 'audio' || (asset.type === 'video' && (asset.audioChannels ?? 0) > 0)) {
        void api.media
          .getWaveform(asset.id, asset.filePath)
          .then((wf) => {
            if (wf.peaks.length > 0) {
              useProjectStore.getState().setWaveform(asset.id, wf);
            }
          })
          .catch(() => {});
      }

      // Auto-queue 540p proxy for non-browser video containers (MKV/AVI) or >720p videos
      const ext = asset.fileName.split('.').pop()?.toLowerCase() ?? '';
      const needsProxy =
        asset.type === 'video' &&
        (['mkv', 'avi', 'mov'].includes(ext) || (asset.height ?? 0) > 720);
      if (needsProxy && projectStore.project.settings.proxyProfile !== 'original') {
        void generateProxyForAsset(asset);
      }
    }
  }

  if (result.errors.length > 0 && result.assets.length === 0) {
    workspaceStore.showNotice('error', result.errors[0].reason);
  } else if (result.errors.length > 0) {
    workspaceStore.showNotice(
      'warning',
      `Imported ${result.assets.length} file(s); ${result.errors.length} skipped (${result.errors[0].reason}).`,
    );
  } else if (result.assets.length > 0) {
    workspaceStore.showNotice('success', `Imported ${result.assets.length} media file(s).`);
  }
}

export async function promptImportMedia(category: MediaDialogCategory = 'all'): Promise<void> {
  const api = requireElectronApi();
  if (!api) return;
  const res = await api.dialogs.openMedia({ category, multiSelect: true });
  if (!res.canceled && res.filePaths.length > 0) {
    await importMediaFromPaths(res.filePaths);
  }
}

export async function promptImportFolder(): Promise<void> {
  const api = requireElectronApi();
  if (!api) return;
  const res = await api.dialogs.openFolder();
  if (res.canceled) return;
  if (res.error) {
    useWorkspaceStore.getState().showNotice('error', res.error);
    return;
  }
  if (res.discoveredFiles.length === 0) {
    useWorkspaceStore.getState().showNotice('info', 'No supported media files found in folder.');
    return;
  }
  await importMediaFromPaths(res.discoveredFiles);
}

export async function promptRelinkAsset(assetId: string, expectedType: MediaType): Promise<void> {
  const api = requireElectronApi();
  if (!api) return;
  const fps = useProjectStore.getState().project.settings.fps;
  const res = await api.media.relinkAsset({ assetId, expectedType, projectFps: fps });
  if (res.canceled) return;
  if (res.error || !res.asset) {
    useWorkspaceStore.getState().showNotice('error', res.error ?? 'Unable to relink asset.');
    return;
  }
  useProjectStore.getState().replaceAsset(assetId, res.asset);
  useWorkspaceStore.getState().showNotice('success', `Relinked ${res.asset.fileName}.`);
}

export async function promptOpenProject(filePath?: string): Promise<void> {
  const api = requireElectronApi();
  if (!api) return;
  const res = await api.project.open(filePath ? { filePath } : undefined);
  if (res.canceled) return;
  if (res.error || !res.project) {
    useWorkspaceStore.getState().showNotice('error', res.error ?? 'Failed to open project.');
    return;
  }
  useProjectStore.getState().setLoadedProject(res.project);
  const recent = await api.project.getRecent();
  useProjectStore.getState().setRecentProjects(recent);

  // Hydrate waveform peaks for reopened assets
  for (const asset of res.project.assets) {
    if (!asset.missing && (asset.type === 'audio' || (asset.audioChannels ?? 0) > 0)) {
      void api.media
        .getWaveform(asset.id, asset.filePath)
        .then((wf) => {
          if (wf.peaks.length > 0) useProjectStore.getState().setWaveform(asset.id, wf);
        })
        .catch(() => {});
    }
  }

  if (res.missingCount > 0) {
    useWorkspaceStore
      .getState()
      .showNotice(
        'warning',
        `Opened "${res.project.name}" (${res.missingCount} missing media asset(s) need relinking).`,
      );
  } else {
    useWorkspaceStore.getState().showNotice('success', `Opened "${res.project.name}".`);
  }
}

export async function promptSaveProject(saveAs = false): Promise<void> {
  const api = requireElectronApi();
  if (!api) return;
  const project = useProjectStore.getState().project;
  const res = await api.project.save({ project, saveAs });
  if (res.canceled) return;
  if (res.error || !res.filePath || !res.updatedAt) {
    useWorkspaceStore.getState().showNotice('error', res.error ?? 'Failed to save project.');
    return;
  }
  useProjectStore.getState().markProjectSaved(res.filePath, res.updatedAt);
  const recent = await api.project.getRecent();
  useProjectStore.getState().setRecentProjects(recent);
  useWorkspaceStore.getState().showNotice('success', `Saved to ${res.filePath}`);
}

export async function promptCollectProjectAssets(): Promise<void> {
  const api = requireElectronApi();
  if (!api) return;
  const project = useProjectStore.getState().project;
  const res = await api.project.collectAssets(project);
  if (res.canceled) return;
  if (res.error || !res.project) {
    useWorkspaceStore.getState().showNotice('error', res.error ?? 'Failed to collect assets.');
    return;
  }
  useProjectStore.getState().setLoadedProject(res.project);
  useWorkspaceStore
    .getState()
    .showNotice(
      'success',
      `Copied ${res.copiedCount} asset(s) and saved portable project to ${res.projectFilePath}`,
    );
}

export async function promptImportSrt(): Promise<void> {
  const api = requireElectronApi();
  if (!api) return;
  const res = await api.dialogs.openSrt();
  if (res.canceled) return;
  if (res.error || !res.content) {
    useWorkspaceStore.getState().showNotice('error', res.error ?? 'Unable to read SRT file.');
    return;
  }
  const count = useProjectStore.getState().importSrtSubtitles(res.content);
  if (count === 0) {
    useWorkspaceStore.getState().showNotice('warning', 'No valid SRT cues found in file.');
  } else {
    useWorkspaceStore.getState().showNotice('success', `Imported ${count} subtitle cue(s).`);
  }
}

export async function promptExportSrt(): Promise<void> {
  const api = requireElectronApi();
  if (!api) return;
  const state = useProjectStore.getState();
  const allClips = state.project.tracks.flatMap((t) => t.clips);
  const content = exportTextClipsToSrt(allClips, state.project.settings.fps);
  if (!content) {
    useWorkspaceStore.getState().showNotice('info', 'No text/subtitle clips on timeline to export.');
    return;
  }
  const res = await api.dialogs.saveSrt(content, state.project.name);
  if (!res.canceled && res.filePath) {
    useWorkspaceStore.getState().showNotice('success', `Exported subtitles to ${res.filePath}`);
  }
}
