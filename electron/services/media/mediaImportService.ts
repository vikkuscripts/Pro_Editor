import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { ImportMediaError, ImportMediaResult } from '@shared/ipc';
import type { MediaAsset, MediaType } from '@shared/project';
import {
  SUPPORTED_AUDIO_EXTENSIONS,
  SUPPORTED_IMAGE_EXTENSIONS,
  SUPPORTED_VIDEO_EXTENSIONS,
} from '@shared/hardware';
import { mediaRepository } from '../../database/mediaRepository';
import { ffprobeService, type FFprobeResult } from '../ffprobe/probeService';
import { thumbnailService } from '../thumbnails/thumbnailService';
import { mediaRegistry } from './mediaRegistry';

export const DEFAULT_IMAGE_DURATION_SECONDS = 5;

export function parseFractionFps(raw?: string): number | null {
  if (!raw || raw === '0/0') return null;
  const parts = raw.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0 && num > 0) {
      return Number((num / den).toFixed(3));
    }
    return null;
  }
  const scalar = Number(raw);
  return Number.isFinite(scalar) && scalar > 0 ? Number(scalar.toFixed(3)) : null;
}

export function classifyMediaTypeByExtension(filePath: string): MediaType | null {
  const ext = path.extname(filePath).replace(/^\./, '').toLowerCase();
  if ((SUPPORTED_VIDEO_EXTENSIONS as readonly string[]).includes(ext)) return 'video';
  if ((SUPPORTED_AUDIO_EXTENSIONS as readonly string[]).includes(ext)) return 'audio';
  if ((SUPPORTED_IMAGE_EXTENSIONS as readonly string[]).includes(ext)) return 'image';
  return null;
}

function buildAssetFromProbe(
  resolvedPath: string,
  extType: MediaType,
  stat: fs.Stats,
  probe: FFprobeResult,
  projectFps: number,
): MediaAsset {
  const streams = probe.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');

  let mediaType: MediaType = extType;
  if (extType === 'video' && !videoStream && audioStream) {
    mediaType = 'audio';
  }

  let durationSeconds = 0;
  if (mediaType === 'image') {
    durationSeconds = DEFAULT_IMAGE_DURATION_SECONDS;
  } else {
    const formatDuration = Number(probe.format?.duration);
    const streamDuration = Number(videoStream?.duration ?? audioStream?.duration);
    if (Number.isFinite(formatDuration) && formatDuration > 0) {
      durationSeconds = formatDuration;
    } else if (Number.isFinite(streamDuration) && streamDuration > 0) {
      durationSeconds = streamDuration;
    }
  }

  const safeProjectFps = Math.max(1, Math.round(projectFps));
  const durationFrames = Math.max(1, Math.round(durationSeconds * safeProjectFps));

  const fps =
    mediaType === 'video'
      ? parseFractionFps(videoStream?.avg_frame_rate) ?? parseFractionFps(videoStream?.r_frame_rate)
      : null;

  const sampleRateNum = audioStream?.sample_rate ? Number(audioStream.sample_rate) : NaN;
  const sampleRate = Number.isFinite(sampleRateNum) && sampleRateNum > 0 ? sampleRateNum : null;

  return {
    id: `asset_${crypto.randomUUID().slice(0, 12)}`,
    filePath: resolvedPath,
    fileName: path.basename(resolvedPath),
    type: mediaType,
    durationSeconds: Number(durationSeconds.toFixed(3)),
    durationFrames,
    width: mediaType === 'audio' ? null : (videoStream?.width ?? null),
    height: mediaType === 'audio' ? null : (videoStream?.height ?? null),
    fps,
    audioChannels: audioStream?.channels ?? null,
    sampleRate,
    codec:
      (mediaType === 'audio'
        ? audioStream?.codec_name
        : videoStream?.codec_name ?? audioStream?.codec_name) ?? null,
    fileSize: stat.size,
    thumbnailPath: null,
    proxyPath: null,
    proxyStatus: 'none',
    importedAt: new Date().toISOString(),
    missing: false,
  };
}

export async function importMediaFiles(
  filePaths: string[],
  projectFps: number,
  onThumbnailReady: (assetId: string, thumbnailPath: string) => void,
): Promise<ImportMediaResult> {
  const assets: MediaAsset[] = [];
  const errors: ImportMediaError[] = [];
  const seen = new Set<string>();

  for (const rawPath of filePaths) {
    if (typeof rawPath !== 'string' || !rawPath.trim()) continue;
    const resolvedPath = path.resolve(rawPath);
    const dedupeKey = process.platform === 'win32' ? resolvedPath.toLowerCase() : resolvedPath;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const extType = classifyMediaTypeByExtension(resolvedPath);
    if (!extType) {
      errors.push({ filePath: resolvedPath, reason: 'Unsupported file format.' });
      continue;
    }

    let stat: fs.Stats;
    try {
      stat = fs.statSync(resolvedPath);
      if (!stat.isFile()) {
        errors.push({ filePath: resolvedPath, reason: 'Path is not a file.' });
        continue;
      }
    } catch {
      errors.push({ filePath: resolvedPath, reason: 'File does not exist or cannot be read.' });
      continue;
    }

    mediaRegistry.allowFile(resolvedPath);

    // Check SQLite cache if file size hasn't changed
    const cached = mediaRepository.findMediaByPath(resolvedPath, projectFps);
    if (cached && cached.fileSize === stat.size) {
      const thumbPath =
        cached.thumbnailPath && fs.existsSync(cached.thumbnailPath)
          ? cached.thumbnailPath
          : thumbnailService.scheduleThumbnail(
              {
                assetId: cached.id,
                filePath: resolvedPath,
                mediaType: cached.type,
                durationSeconds: cached.durationSeconds,
                fileSize: stat.size,
                mtimeMs: stat.mtimeMs,
              },
              onThumbnailReady,
            );
      const asset: MediaAsset = { ...cached, thumbnailPath: thumbPath, missing: false };
      assets.push(asset);
      continue;
    }

    try {
      const probe = await ffprobeService.probeFile(resolvedPath);
      const asset = buildAssetFromProbe(resolvedPath, extType, stat, probe, projectFps);

      const immediateThumb = thumbnailService.scheduleThumbnail(
        {
          assetId: asset.id,
          filePath: resolvedPath,
          mediaType: asset.type,
          durationSeconds: asset.durationSeconds,
          fileSize: stat.size,
          mtimeMs: stat.mtimeMs,
        },
        onThumbnailReady,
      );
      asset.thumbnailPath = immediateThumb;

      mediaRepository.upsertMediaAsset(asset);
      assets.push(asset);
    } catch (error) {
      errors.push({
        filePath: resolvedPath,
        reason: error instanceof Error ? error.message : 'FFprobe failed to inspect media file.',
      });
    }
  }

  return { assets, errors };
}
