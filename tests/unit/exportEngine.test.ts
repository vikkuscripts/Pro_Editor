import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createDefaultCrop,
  createDefaultProject,
  createDefaultTextConfig,
  createDefaultTransform,
} from '@shared/project';
import type { ExportJobConfig, MediaCapabilities } from '@shared/ipc';
import { createEffectInstance } from '@/engine/effects/effectRegistry';
import { buildKenBurnsKeyframes } from '@/engine/keyframes/keyframeEngine';
import { locateMediaBinary } from '../../electron/services/ffmpeg/binaryLocator';
import { runProcess } from '../../electron/services/ffmpeg/capabilityProbe';
import { ffprobeService } from '../../electron/services/ffprobe/probeService';
import { importMediaFiles } from '../../electron/services/media/mediaImportService';
import { buildExportPlan } from '../../electron/services/rendering/filterGraphBuilder';
import { jobScheduler } from '../../electron/services/system/jobScheduler';
import { thumbnailService } from '../../electron/services/thumbnails/thumbnailService';
import { waveformService } from '../../electron/services/audio/waveformService';

describe('FFmpeg export filter graph & real render pipeline', () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'studioforge-export-test-'));
  const sampleVideo = path.join(tempRoot, 'clip.mp4');
  const sampleAudio = path.join(tempRoot, 'music.wav');
  const sampleImage = path.join(tempRoot, 'photo.png');
  const outMp4 = path.join(tempRoot, 'final_render.mp4');
  const outMp3 = path.join(tempRoot, 'final_audio.mp3');

  let ffmpegPath = '';

  beforeAll(async () => {
    const ffmpeg = locateMediaBinary('ffmpeg');
    expect(ffmpeg.found).toBe(true);
    ffmpegPath = ffmpeg.path!;

    thumbnailService.configure(path.join(tempRoot, 'cache'));
    waveformService.configure(path.join(tempRoot, 'cache'));

    await runProcess(ffmpegPath, [
      '-y',
      '-f', 'lavfi', '-i', 'color=c=blue:s=320x180:d=1.5:r=30',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.5',
      '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-shortest', sampleVideo,
    ], 15_000);

    await runProcess(ffmpegPath, [
      '-y', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=2', sampleAudio,
    ], 10_000);

    await runProcess(ffmpegPath, [
      '-y', '-f', 'lavfi', '-i', 'color=c=green:s=320x180:d=0.1', '-frames:v', '1', sampleImage,
    ], 10_000);
  });

  afterAll(async () => {
    jobScheduler.cancelAll();
    await new Promise((r) => setTimeout(r, 150));
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // ignore transient handle release
    }
  });

  it('extracts audio waveform peaks and renders multi-track video + image + audio + title + effects to MP4 and MP3', async () => {
    const imported = await importMediaFiles([sampleVideo, sampleAudio, sampleImage], 30, () => {});
    expect(imported.assets).toHaveLength(3);

    const vidAsset = imported.assets.find((a) => a.type === 'video')!;
    const audAsset = imported.assets.find((a) => a.type === 'audio')!;
    const imgAsset = imported.assets.find((a) => a.type === 'image')!;

    // Verify FFmpeg waveform extraction
    const wf = await waveformService.extractPeaks(audAsset.id, audAsset.filePath);
    expect(wf.peaks.length).toBeGreaterThan(20);

    // Build real multi-track project
    const project = createDefaultProject('Real Render Test');
    project.assets = [vidAsset, audAsset, imgAsset];

    const grade = createEffectInstance('brightness-contrast')!;
    grade.params.contrast.value = 1.15;

    // Video on V1 (0..45 frames = 1.5s) + Image on V1 (45..75 frames = 1.0s) + Title on T1 + Music on A1
    project.tracks = [
      {
        id: 'track_t1',
        name: 'T1',
        type: 'text',
        index: 0,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
        volumeDb: 0,
        pan: 0,
        clips: [
          {
            id: 'txt_1',
            assetId: 'text_builtin',
            trackId: 'track_t1',
            name: 'Title',
            type: 'text',
            startFrame: 0,
            durationFrames: 60,
            sourceInFrame: 0,
            sourceOutFrame: 60,
            speed: 1,
            reverse: false,
            transform: createDefaultTransform(),
            crop: createDefaultCrop(),
            volumeDb: 0,
            pan: 0,
            fadeInFrames: 0,
            fadeOutFrames: 0,
            effects: [],
            keyframes: [],
            groupId: null,
            transitionIn: null,
            transitionOut: null,
            textConfig: createDefaultTextConfig('StudioForge Export', 'lower-third'),
          },
        ],
      },
      {
        id: 'track_v1',
        name: 'V1',
        type: 'video',
        index: 0,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
        volumeDb: 0,
        pan: 0,
        clips: [
          {
            id: 'vc_1',
            assetId: vidAsset.id,
            trackId: 'track_v1',
            name: vidAsset.fileName,
            type: 'video',
            startFrame: 0,
            durationFrames: 45,
            sourceInFrame: 0,
            sourceOutFrame: 45,
            speed: 1,
            reverse: false,
            transform: createDefaultTransform(),
            crop: createDefaultCrop(),
            volumeDb: 0,
            pan: 0,
            fadeInFrames: 0,
            fadeOutFrames: 0,
            effects: [grade],
            keyframes: [],
            groupId: null,
            transitionIn: { id: 'ti1', type: 'fade', durationFrames: 8 },
            transitionOut: null,
          },
          {
            id: 'ic_1',
            assetId: imgAsset.id,
            trackId: 'track_v1',
            name: imgAsset.fileName,
            type: 'image',
            startFrame: 45,
            durationFrames: 30,
            sourceInFrame: 0,
            sourceOutFrame: 30,
            speed: 1,
            reverse: false,
            transform: createDefaultTransform(),
            crop: createDefaultCrop(),
            volumeDb: 0,
            pan: 0,
            fadeInFrames: 0,
            fadeOutFrames: 0,
            effects: [],
            keyframes: buildKenBurnsKeyframes(30),
            groupId: null,
            transitionIn: null,
            transitionOut: { id: 'to1', type: 'fade', durationFrames: 8 },
          },
        ],
      },
      {
        id: 'track_a1',
        name: 'A1',
        type: 'audio',
        index: 0,
        muted: false,
        solo: false,
        locked: false,
        visible: true,
        volumeDb: -3,
        pan: 0,
        clips: [
          {
            id: 'ac_1',
            assetId: audAsset.id,
            trackId: 'track_a1',
            name: audAsset.fileName,
            type: 'audio',
            startFrame: 0,
            durationFrames: 60,
            sourceInFrame: 0,
            sourceOutFrame: 60,
            speed: 1,
            reverse: false,
            transform: createDefaultTransform(),
            crop: createDefaultCrop(),
            volumeDb: 0,
            pan: 0,
            fadeInFrames: 10,
            fadeOutFrames: 10,
            effects: [],
            keyframes: [],
            groupId: null,
            transitionIn: null,
            transitionOut: null,
          },
        ],
      },
    ];

    const softwareCaps: MediaCapabilities = {
      ffmpegAvailable: true,
      ffmpegPath,
      ffmpegVersion: '8.0',
      ffprobeAvailable: true,
      ffprobePath: null,
      ffprobeVersion: '8.0',
      hwAccelMethods: [],
      availableEncoders: ['libx264', 'aac', 'libmp3lame'],
      qsvSupported: false,
      qsvEncoderUsable: false,
      d3d11vaSupported: false,
      mfSupported: false,
      recommendedVideoEncoder: 'libx264',
      recommendedEncoderLabel: 'Software H.264',
      probeNotes: [],
      checkedAt: new Date().toISOString(),
    };

    const mp4Config: ExportJobConfig = {
      jobId: 'test_mp4',
      outputPath: outMp4,
      container: 'mp4',
      videoCodec: 'h264',
      audioCodec: 'aac',
      width: 640,
      height: 360,
      fps: 30,
      crf: 24,
      audioBitrateKbps: 128,
      preset: 'ultrafast',
      useHardwareAcceleration: false,
      threads: 2,
      audioOnly: false,
    };

    const mp4Plan = buildExportPlan(project, mp4Config, softwareCaps);
    const mp4Res = await runProcess(ffmpegPath, mp4Plan.args, 25_000);
    if (mp4Res.exitCode !== 0) {
      throw new Error(`FFmpeg MP4 render failed: ${mp4Res.stderr}`);
    }

    expect(fs.existsSync(outMp4)).toBe(true);
    const probedMp4 = await ffprobeService.probeFile(outMp4);
    const vStream = probedMp4.streams?.find((s) => s.codec_type === 'video');
    const aStream = probedMp4.streams?.find((s) => s.codec_type === 'audio');
    expect(vStream?.width).toBe(640);
    expect(vStream?.height).toBe(360);
    expect(aStream?.codec_name).toBe('aac');
    expect(Number(probedMp4.format?.duration)).toBeGreaterThan(2.0);

    // Also test Audio-Only MP3 export
    const mp3Config: ExportJobConfig = {
      ...mp4Config,
      jobId: 'test_mp3',
      outputPath: outMp3,
      container: 'mp3',
      videoCodec: null,
      audioCodec: 'mp3',
      audioOnly: true,
    };
    const mp3Plan = buildExportPlan(project, mp3Config, softwareCaps);
    const mp3Res = await runProcess(ffmpegPath, mp3Plan.args, 20_000);
    if (mp3Res.exitCode !== 0) {
      throw new Error(`FFmpeg MP3 render failed: ${mp3Res.stderr}`);
    }
    expect(fs.existsSync(outMp3)).toBe(true);
    const probedMp3 = await ffprobeService.probeFile(outMp3);
    expect(probedMp3.streams?.find((s) => s.codec_type === 'audio')?.codec_name).toBe('mp3');
  }, 45_000);
});
