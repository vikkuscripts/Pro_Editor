import path from 'node:path';

/**
 * Security allowlist for the custom studioforge-media:// protocol.
 * Ensures the renderer can only read user-imported media files and managed cache directories.
 */
class MediaAccessRegistry {
  private readonly allowedFiles = new Set<string>();
  private readonly allowedDirs: string[] = [];

  registerCacheDir(dirPath: string): void {
    const resolved = path.resolve(dirPath);
    if (!this.allowedDirs.includes(resolved)) {
      this.allowedDirs.push(resolved);
    }
  }

  allowFile(filePath: string): void {
    if (!filePath) return;
    this.allowedFiles.add(this.normalize(filePath));
  }

  allowFiles(filePaths: string[]): void {
    for (const filePath of filePaths) {
      this.allowFile(filePath);
    }
  }

  isAllowed(targetPath: string): boolean {
    const resolved = path.resolve(targetPath);
    const normalized = this.normalize(resolved);
    if (this.allowedFiles.has(normalized)) {
      return true;
    }

    for (const dir of this.allowedDirs) {
      const prefix = dir.endsWith(path.sep) ? dir : `${dir}${path.sep}`;
      if (process.platform === 'win32') {
        if (resolved.toLowerCase().startsWith(prefix.toLowerCase())) return true;
      } else if (resolved.startsWith(prefix)) {
        return true;
      }
    }
    return false;
  }

  private normalize(filePath: string): string {
    const resolved = path.resolve(filePath);
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  }
}

export const mediaRegistry = new MediaAccessRegistry();
