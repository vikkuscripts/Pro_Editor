import fs from 'node:fs';
import path from 'node:path';
import type { CacheInfo } from '@shared/ipc';

function getDirSize(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isFile()) {
      try {
        total += fs.statSync(full).size;
      } catch {
        // ignore
      }
    }
  }
  return total;
}

function clearDirFiles(dirPath: string): void {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.isFile()) {
      try {
        fs.unlinkSync(path.join(dirPath, entry.name));
      } catch {
        // ignore locked files
      }
    }
  }
}

export function getCacheInfo(cacheRoot: string): CacheInfo {
  const thumbnailsBytes = getDirSize(path.join(cacheRoot, 'thumbnails'));
  const proxiesBytes = getDirSize(path.join(cacheRoot, 'proxies'));
  const waveformsBytes = getDirSize(path.join(cacheRoot, 'waveforms'));
  return {
    cacheRoot,
    thumbnailsBytes,
    proxiesBytes,
    waveformsBytes,
    totalBytes: thumbnailsBytes + proxiesBytes + waveformsBytes,
  };
}

export function clearAllCache(cacheRoot: string): CacheInfo {
  clearDirFiles(path.join(cacheRoot, 'thumbnails'));
  clearDirFiles(path.join(cacheRoot, 'proxies'));
  clearDirFiles(path.join(cacheRoot, 'waveforms'));
  return getCacheInfo(cacheRoot);
}
