import type { MediaDialogCategory } from '@shared/ipc';
import type { MediaType } from '@shared/project';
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

export async function promptExportTarget(): Promise<void> {
  const api = requireElectronApi();
  if (!api) return;
  const projectName = useProjectStore.getState().project.name;
  const res = await api.dialogs.selectExportFile({ defaultName: projectName, extension: 'mp4' });
  if (!res.canceled && res.filePath) {
    useWorkspaceStore
      .getState()
      .showNotice(
        'info',
        `Export destination selected: ${res.filePath}. FFmpeg filter graph export arrives in Milestone 7.`,
      );
  }
}
