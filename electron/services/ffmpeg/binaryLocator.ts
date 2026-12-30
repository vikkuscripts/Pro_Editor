import fs from 'node:fs';
import path from 'node:path';

export interface LocatedBinary {
  found: boolean;
  path: string | null;
  source: 'env' | 'bundled' | 'path' | 'windows-default' | 'none';
}

function isExecutableFile(candidatePath: string): boolean {
  try {
    const stat = fs.statSync(candidatePath);
    return stat.isFile();
  } catch {
    return false;
  }
}

export function locateMediaBinary(binaryBaseName: 'ffmpeg' | 'ffprobe'): LocatedBinary {
  const exeName = process.platform === 'win32' ? `${binaryBaseName}.exe` : binaryBaseName;
  const envVar =
    binaryBaseName === 'ffmpeg' ? process.env.STUDIOFORGE_FFMPEG_PATH : process.env.STUDIOFORGE_FFPROBE_PATH;

  if (envVar && isExecutableFile(envVar)) {
    return { found: true, path: path.resolve(envVar), source: 'env' };
  }

  const resourcesPath = process.resourcesPath;
  if (resourcesPath) {
    const bundled = path.join(resourcesPath, 'bin', exeName);
    if (isExecutableFile(bundled)) {
      return { found: true, path: bundled, source: 'bundled' };
    }
  }

  const pathEnv = process.env.PATH ?? '';
  const pathEntries = pathEnv.split(path.delimiter).filter(Boolean);
  for (const dir of pathEntries) {
    const candidate = path.join(dir, exeName);
    if (isExecutableFile(candidate)) {
      return { found: true, path: candidate, source: 'path' };
    }
  }

  if (process.platform === 'win32') {
    const commonWindowsDirs = ['C:\\ffmpeg\\bin', 'C:\\Program Files\\ffmpeg\\bin'];
    for (const dir of commonWindowsDirs) {
      const candidate = path.join(dir, exeName);
      if (isExecutableFile(candidate)) {
        return { found: true, path: candidate, source: 'windows-default' };
      }
    }
  }

  return { found: false, path: null, source: 'none' };
}
