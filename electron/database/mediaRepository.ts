import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database } from 'sql.js';
import type { RecentProjectEntry } from '@shared/ipc';
import type { MediaAsset, MediaType } from '@shared/project';
import { MEDIA_CACHE_SQL_SCHEMA } from './schema';

export class MediaRepository {
  private db: Database | null = null;
  private dbPath: string | null = null;
  private initPromise: Promise<void> | null = null;

  async init(storageDir: string, wasmDir?: string): Promise<void> {
    if (this.db) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      fs.mkdirSync(storageDir, { recursive: true });
      this.dbPath = path.join(storageDir, 'studioforge.db');

      const SQL = await initSqlJs({
        locateFile: (file) => {
          const candidateDirs = [
            wasmDir,
            __dirname,
            path.join(process.cwd(), 'node_modules', 'sql.js', 'dist'),
            path.join(process.cwd(), 'dist-electron'),
          ].filter((d): d is string => Boolean(d));

          for (const dir of candidateDirs) {
            const full = path.join(dir, file);
            if (fs.existsSync(full)) return full;
          }
          return file;
        },
      });

      if (fs.existsSync(this.dbPath)) {
        const buffer = fs.readFileSync(this.dbPath);
        this.db = new SQL.Database(buffer);
      } else {
        this.db = new SQL.Database();
      }

      this.db.run(MEDIA_CACHE_SQL_SCHEMA);
      this.persist();
    })();

    return this.initPromise;
  }

  private persist(): void {
    if (!this.db || !this.dbPath) return;
    const bytes = this.db.export();
    const tmpPath = `${this.dbPath}.tmp`;
    fs.writeFileSync(tmpPath, Buffer.from(bytes));
    fs.renameSync(tmpPath, this.dbPath);
  }

  upsertMediaAsset(asset: MediaAsset): void {
    if (!this.db) return;
    this.db.run(
      `INSERT INTO media_assets (
        id, file_path, file_name, media_type, duration_seconds,
        width, height, fps, audio_channels, sample_rate, codec,
        file_size, thumbnail_path, proxy_path, proxy_status, imported_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(file_path) DO UPDATE SET
        file_name = excluded.file_name,
        media_type = excluded.media_type,
        duration_seconds = excluded.duration_seconds,
        width = excluded.width,
        height = excluded.height,
        fps = excluded.fps,
        audio_channels = excluded.audio_channels,
        sample_rate = excluded.sample_rate,
        codec = excluded.codec,
        file_size = excluded.file_size,
        thumbnail_path = COALESCE(excluded.thumbnail_path, media_assets.thumbnail_path),
        imported_at = excluded.imported_at`,
      [
        asset.id,
        asset.filePath,
        asset.fileName,
        asset.type,
        asset.durationSeconds,
        asset.width,
        asset.height,
        asset.fps,
        asset.audioChannels,
        asset.sampleRate,
        asset.codec,
        asset.fileSize,
        asset.thumbnailPath,
        asset.proxyPath,
        asset.proxyStatus,
        asset.importedAt,
      ],
    );
    this.persist();
  }

  findMediaByPath(filePath: string, projectFps = 30): MediaAsset | null {
    if (!this.db) return null;
    const stmt = this.db.prepare(
      `SELECT id, file_path, file_name, media_type, duration_seconds,
              width, height, fps, audio_channels, sample_rate, codec,
              file_size, thumbnail_path, proxy_path, proxy_status, imported_at
       FROM media_assets WHERE file_path = ? LIMIT 1`,
    );
    stmt.bind([filePath]);
    if (!stmt.step()) {
      stmt.free();
      return null;
    }

    const row = stmt.getAsObject() as Record<string, unknown>;
    stmt.free();

    const durationSeconds = Number(row.duration_seconds ?? 0);
    return {
      id: String(row.id),
      filePath: String(row.file_path),
      fileName: String(row.file_name),
      type: String(row.media_type) as MediaType,
      durationSeconds,
      durationFrames: Math.max(1, Math.round(durationSeconds * Math.max(1, projectFps))),
      width: row.width === null ? null : Number(row.width),
      height: row.height === null ? null : Number(row.height),
      fps: row.fps === null ? null : Number(row.fps),
      audioChannels: row.audio_channels === null ? null : Number(row.audio_channels),
      sampleRate: row.sample_rate === null ? null : Number(row.sample_rate),
      codec: row.codec === null ? null : String(row.codec),
      fileSize: Number(row.file_size ?? 0),
      thumbnailPath: row.thumbnail_path === null ? null : String(row.thumbnail_path),
      proxyPath: row.proxy_path === null ? null : String(row.proxy_path),
      proxyStatus: (row.proxy_status as MediaAsset['proxyStatus']) ?? 'none',
      importedAt: String(row.imported_at),
      missing: false,
    };
  }

  updateThumbnailByFilePath(filePath: string, thumbnailPath: string): void {
    if (!this.db) return;
    this.db.run(`UPDATE media_assets SET thumbnail_path = ? WHERE file_path = ?`, [
      thumbnailPath,
      filePath,
    ]);
    this.persist();
  }

  upsertRecentProject(entry: RecentProjectEntry): void {
    if (!this.db) return;
    this.db.run(
      `INSERT INTO recent_projects (id, name, file_path, last_opened_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(file_path) DO UPDATE SET
         name = excluded.name,
         last_opened_at = excluded.last_opened_at`,
      [entry.id, entry.name, entry.filePath, entry.lastOpenedAt],
    );
    this.persist();
  }

  listRecentProjects(limit = 10): RecentProjectEntry[] {
    if (!this.db) return [];
    const stmt = this.db.prepare(
      `SELECT id, name, file_path, last_opened_at
       FROM recent_projects
       ORDER BY last_opened_at DESC
       LIMIT ?`,
    );
    stmt.bind([limit]);

    const items: RecentProjectEntry[] = [];
    while (stmt.step()) {
      const row = stmt.getAsObject() as Record<string, unknown>;
      items.push({
        id: String(row.id),
        name: String(row.name),
        filePath: String(row.file_path),
        lastOpenedAt: String(row.last_opened_at),
      });
    }
    stmt.free();
    return items;
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
      this.initPromise = null;
    }
  }
}

export const mediaRepository = new MediaRepository();
