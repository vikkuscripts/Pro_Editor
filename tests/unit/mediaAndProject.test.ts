import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDefaultProject } from '@shared/project';
import { MediaRepository } from '../../electron/database/mediaRepository';
import { locateMediaBinary } from '../../electron/services/ffmpeg/binaryLocator';
import { runProcess } from '../../electron/services/ffmpeg/capabilityProbe';
import { importMediaFiles } from '../../electron/services/media/mediaImportService';
import { openProjectFromFile, saveProjectToFile } from '../../electron/services/projects/projectService';
import { jobScheduler } from '../../electron/services/system/jobScheduler';
import { thumbnailService } from '../../electron/services/thumbnails/thumbnailService';

describe('FFprobe media import, SQLite repository, and .sfproj persistence', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'studioforge-m2-test-'));
  const sampleVideo = path.join(tempRoot, 'sample.mp4');
  const sampleAudio = path.join(tempRoot, 'sample.wav');
  const sampleImage = path.join(tempRoot, 'sample.png');
  const repo = new MediaRepository();

  beforeAll(async () => {
    const ffmpeg = locateMediaBinary('ffmpeg');
    expect(ffmpeg.found).toBe(true);
    const bin = ffmpeg.path!;

    await repo.init(path.join(tempRoot, 'db'));
    thumbnailService.configure(path.join(tempRoot, 'cache'));

    const vRes = await runProcess(bin, [
      '-y',
      '-f', 'lavfi', '-i', 'color=c=blue:s=320x180:d=1.5:r=30',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.5',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-shortest', sampleVideo,
    ], 15_000);
    expect(vRes.exitCode).toBe(0);

    const aRes = await runProcess(bin, [
      '-y', '-f', 'lavfi', '-i', 'sine=frequency=523:duration=2', sampleAudio,
    ], 10_000);
    expect(aRes.exitCode).toBe(0);

    const iRes = await runProcess(bin, [
      '-y', '-f', 'lavfi', '-i', 'color=c=red:s=320x180:d=0.1', '-frames:v', '1', sampleImage,
    ], 10_000);
    expect(iRes.exitCode).toBe(0);
  });

  afterAll(async () => {
    jobScheduler.cancelAll();
    repo.close();
    await new Promise((r) => setTimeout(r, 150));
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // Ignore transient Windows handle release delay in temp cleanup
    }
  });

  it('imports video, audio, and image files with real FFprobe metadata', async () => {
    const result = await importMediaFiles(
      [sampleVideo, sampleAudio, sampleImage, path.join(tempRoot, 'missing.mp4')],
      30,
      () => {},
    );

    expect(result.assets).toHaveLength(3);
    expect(result.errors).toHaveLength(1);

    const video = result.assets.find((a) => a.type === 'video')!;
    expect(video.width).toBe(320);
    expect(video.height).toBe(180);
    expect(video.durationSeconds).toBeGreaterThan(1);
    expect(video.audioChannels).toBeGreaterThan(0);

    const audio = result.assets.find((a) => a.type === 'audio')!;
    expect(audio.durationSeconds).toBeGreaterThan(1.5);
    expect(audio.sampleRate).toBeGreaterThan(0);

    const image = result.assets.find((a) => a.type === 'image')!;
    expect(image.width).toBe(320);
    expect(image.durationSeconds).toBe(5);
    expect(image.durationFrames).toBe(150);
  });

  it('persists media and recent projects in SQLite and saves/opens .sfproj files', async () => {
    const imported = await importMediaFiles([sampleVideo], 30, () => {});
    const asset = imported.assets[0];
    repo.upsertMediaAsset(asset);
    const fetched = repo.findMediaByPath(asset.filePath, 30);
    expect(fetched?.fileName).toBe('sample.mp4');

    const proj = createDefaultProject('Test Save Project');
    proj.assets = [asset];
    const projPath = path.join(tempRoot, 'test.sfproj');
    const saved = await saveProjectToFile(proj, projPath);
    expect(fs.existsSync(saved.filePath)).toBe(true);

    const reopened = await openProjectFromFile(projPath);
    expect(reopened.project.name).toBe('Test Save Project');
    expect(reopened.project.assets).toHaveLength(1);
    expect(reopened.missingCount).toBe(0);
  });
});
