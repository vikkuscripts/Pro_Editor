import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import type { CollectAssetsResult, RecoveryCheckResult } from '@shared/ipc';
import { PROJECT_SCHEMA_VERSION, type MediaAsset, type ProjectDocument } from '@shared/project';
import { validateProjectDocument } from './projectService';

export class RecoveryService {
  private recoveryPath: string | null = null;

  configure(userDataDir: string): void {
    const dir = path.join(userDataDir, 'recovery');
    fsSync.mkdirSync(dir, { recursive: true });
    this.recoveryPath = path.join(dir, 'autosave.sfproj');
  }

  async writeAutosave(project: ProjectDocument): Promise<boolean> {
    if (!this.recoveryPath) return false;
    const payload = {
      ...project,
      schemaVersion: PROJECT_SCHEMA_VERSION,
      updatedAt: new Date().toISOString(),
    };
    const tmp = `${this.recoveryPath}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(payload, null, 2), 'utf8');
    await fs.rename(tmp, this.recoveryPath);
    return true;
  }

  async checkRecovery(): Promise<RecoveryCheckResult> {
    if (!this.recoveryPath || !fsSync.existsSync(this.recoveryPath)) {
      return { hasRecovery: false, project: null, savedAt: null };
    }
    try {
      const stat = await fs.stat(this.recoveryPath);
      const raw = await fs.readFile(this.recoveryPath, 'utf8');
      const project = validateProjectDocument(JSON.parse(raw));
      return {
        hasRecovery: true,
        project,
        savedAt: stat.mtime.toISOString(),
      };
    } catch {
      return { hasRecovery: false, project: null, savedAt: null };
    }
  }

  async discardRecovery(): Promise<void> {
    if (!this.recoveryPath) return;
    try {
      await fs.unlink(this.recoveryPath);
    } catch {
      // ignore if absent
    }
  }
}

export async function collectProjectAssetsToFolder(
  project: ProjectDocument,
  targetFolder: string,
): Promise<CollectAssetsResult> {
  const resolvedFolder = path.resolve(targetFolder);
  const mediaFolder = path.join(resolvedFolder, 'media');
  await fs.mkdir(mediaFolder, { recursive: true });

  let copiedCount = 0;
  const usedNames = new Set<string>();
  const updatedAssets: MediaAsset[] = [];

  for (const asset of project.assets) {
    if (asset.missing || !fsSync.existsSync(asset.filePath)) {
      updatedAssets.push(asset);
      continue;
    }

    let fileName = asset.fileName;
    if (usedNames.has(fileName.toLowerCase())) {
      const ext = path.extname(fileName);
      const base = path.basename(fileName, ext);
      fileName = `${base}_${asset.id.slice(-4)}${ext}`;
    }
    usedNames.add(fileName.toLowerCase());

    const destPath = path.join(mediaFolder, fileName);
    if (path.resolve(asset.filePath).toLowerCase() !== destPath.toLowerCase()) {
      await fs.copyFile(asset.filePath, destPath);
      copiedCount += 1;
    }

    updatedAssets.push({
      ...asset,
      filePath: destPath,
      fileName,
      missing: false,
    });
  }

  const portableProjectFile = path.join(
    resolvedFolder,
    `${project.name.replace(/[<>:"/\\|?*]/g, '_') || 'project'}.sfproj`,
  );
  const portableDoc: ProjectDocument = {
    ...project,
    filePath: portableProjectFile,
    assets: updatedAssets,
    updatedAt: new Date().toISOString(),
  };

  await fs.writeFile(portableProjectFile, JSON.stringify(portableDoc, null, 2), 'utf8');

  return {
    canceled: false,
    targetFolder: resolvedFolder,
    copiedCount,
    projectFilePath: portableProjectFile,
    project: portableDoc,
  };
}

export const recoveryService = new RecoveryService();
