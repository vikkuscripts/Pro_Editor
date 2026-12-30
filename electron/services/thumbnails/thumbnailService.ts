import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { MediaType } from '@shared/project';
import { mediaRepository } from '../../database/mediaRepository';
import { locateMediaBinary } from '../ffmpeg/binaryLocator';
import { runProcess } from '../ffmpeg/capabilityProbe';
import { jobScheduler } from '../system/jobScheduler';

export interface ThumbnailJobInput {
  assetId: string;
  filePath: string;
  mediaType: MediaType;
  durationSeconds: number;
  fileSize: number;
  mtimeMs: number;
}

export class ThumbnailService {
  private thumbnailsDir: string | null = null;

  configure(cacheRootDir: string): void {
    this.thumbnailsDir = path.join(cacheRootDir, 'thumbnails');
    fs.mkdirSync(this.thumbnailsDir, { recursive: true });
  }

  getCachedThumbnailPath(input: Omit<ThumbnailJobInput, 'assetId'>): string | null {
    if (!this.thumbnailsDir || input.mediaType === 'audio') return null;
    const hash = crypto
      .createHash('sha1')
      .update(`${input.filePath}|${Math.round(input.mtimeMs)}|${input.fileSize}`)
      .digest('hex');
    const targetPath = path.join(this.thumbnailsDir, `${hash}.jpg`);
    return fs.existsSync(targetPath) ? targetPath : null;
  }

  scheduleThumbnail(
    input: ThumbnailJobInput,
    onReady: (assetId: string, thumbnailPath: string) => void,
  ): string | null {
    if (!this.thumbnailsDir || input.mediaType === 'audio') return null;

    const existing = this.getCachedThumbnailPath(input);
    if (existing) {
      return existing;
    }

    const hash = crypto
      .createHash('sha1')
      .update(`${input.filePath}|${Math.round(input.mtimeMs)}|${input.fileSize}`)
      .digest('hex');
    const targetPath = path.join(this.thumbnailsDir, `${hash}.jpg`);
    const ffmpeg = locateMediaBinary('ffmpeg');
    if (!ffmpeg.found || !ffmpeg.path) return null;

    const ffmpegPath = ffmpeg.path;
    const jobId = `thumb_${input.assetId}_${hash.slice(0, 8)}`;

    jobScheduler.enqueue(jobId, 'thumbnail', `Thumbnail: ${path.basename(input.filePath)}`, async (signal) => {
      if (signal.aborted) return;

      if (input.mediaType === 'image') {
        const res = await runProcess(
          ffmpegPath,
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-y',
            '-i',
            input.filePath,
            '-frames:v',
            '1',
            '-vf',
            'scale=320:-2:flags=fast_bilinear',
            '-q:v',
            '5',
            targetPath,
          ],
          10_000,
        );
        if (res.exitCode === 0 && fs.existsSync(targetPath)) {
          mediaRepository.updateThumbnailByFilePath(input.filePath, targetPath);
          onReady(input.assetId, targetPath);
        }
        return;
      }

      const seekSeconds =
        input.durationSeconds > 1
          ? Math.min(Math.max(0.25, input.durationSeconds * 0.15), 5)
          : 0;

      let res = await runProcess(
        ffmpegPath,
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-ss',
          seekSeconds.toFixed(2),
          '-i',
          input.filePath,
          '-frames:v',
          '1',
          '-vf',
          'scale=320:-2:flags=fast_bilinear',
          '-q:v',
          '5',
          targetPath,
        ],
        12_000,
      );

      if ((res.exitCode !== 0 || !fs.existsSync(targetPath)) && seekSeconds > 0) {
        res = await runProcess(
          ffmpegPath,
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-y',
            '-i',
            input.filePath,
            '-frames:v',
            '1',
            '-vf',
            'scale=320:-2:flags=fast_bilinear',
            '-q:v',
            '5',
            targetPath,
          ],
          12_000,
        );
      }

      if (res.exitCode === 0 && fs.existsSync(targetPath)) {
        mediaRepository.updateThumbnailByFilePath(input.filePath, targetPath);
        onReady(input.assetId, targetPath);
      }
    });

    return null;
  }
}

export const thumbnailService = new ThumbnailService();
