import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { PROJECT_SCHEMA_VERSION, type ProjectDocument } from '@shared/project';
import { mediaRepository } from '../../database/mediaRepository';
import { mediaRegistry } from '../media/mediaRegistry';

export function validateProjectDocument(raw: unknown): ProjectDocument {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Project file is not a valid JSON object.');
  }

  const doc = raw as Partial<ProjectDocument>;
  if (typeof doc.schemaVersion !== 'number' || doc.schemaVersion > PROJECT_SCHEMA_VERSION) {
    throw new Error(`Unsupported project schema version: ${String(doc.schemaVersion)}`);
  }
  if (!doc.settings || !Array.isArray(doc.assets) || !Array.isArray(doc.tracks)) {
    throw new Error('Project file is missing required settings, assets, or tracks.');
  }

  return {
    schemaVersion: doc.schemaVersion,
    id: typeof doc.id === 'string' ? doc.id : `proj_${Date.now().toString(36)}`,
    name: typeof doc.name === 'string' ? doc.name : 'Untitled Sequence',
    filePath: typeof doc.filePath === 'string' ? doc.filePath : null,
    createdAt: typeof doc.createdAt === 'string' ? doc.createdAt : new Date().toISOString(),
    updatedAt: typeof doc.updatedAt === 'string' ? doc.updatedAt : new Date().toISOString(),
    settings: doc.settings,
    assets: doc.assets,
    tracks: doc.tracks,
    markers: Array.isArray(doc.markers) ? doc.markers : [],
  };
}

export async function saveProjectToFile(
  project: ProjectDocument,
  targetPath: string,
): Promise<{ filePath: string; updatedAt: string }> {
  const resolvedPath = path.resolve(targetPath);
  const updatedAt = new Date().toISOString();
  const payload: ProjectDocument = {
    ...project,
    schemaVersion: PROJECT_SCHEMA_VERSION,
    filePath: resolvedPath,
    updatedAt,
  };

  await fs.mkdir(path.dirname(resolvedPath), { recursive: true });
  const tmpPath = `${resolvedPath}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  await fs.rename(tmpPath, resolvedPath);

  mediaRepository.upsertRecentProject({
    id: payload.id,
    name: payload.name,
    filePath: resolvedPath,
    lastOpenedAt: updatedAt,
  });

  return { filePath: resolvedPath, updatedAt };
}

export async function openProjectFromFile(
  filePath: string,
): Promise<{ project: ProjectDocument; missingCount: number }> {
  const resolvedPath = path.resolve(filePath);
  const content = await fs.readFile(resolvedPath, 'utf8');
  const parsed = JSON.parse(content) as unknown;
  const project = validateProjectDocument(parsed);
  project.filePath = resolvedPath;

  let missingCount = 0;
  project.assets = project.assets.map((asset) => {
    const exists = fsSync.existsSync(asset.filePath);
    if (exists) {
      mediaRegistry.allowFile(asset.filePath);
    } else {
      missingCount += 1;
    }
    const thumbExists = Boolean(asset.thumbnailPath && fsSync.existsSync(asset.thumbnailPath));
    return {
      ...asset,
      missing: !exists,
      thumbnailPath: thumbExists ? asset.thumbnailPath : null,
    };
  });

  mediaRepository.upsertRecentProject({
    id: project.id,
    name: project.name,
    filePath: resolvedPath,
    lastOpenedAt: new Date().toISOString(),
  });

  return { project, missingCount };
}
