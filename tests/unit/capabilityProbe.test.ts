import { describe, expect, it } from 'vitest';
import { locateMediaBinary } from '../../electron/services/ffmpeg/binaryLocator';
import { probeMediaCapabilities } from '../../electron/services/ffmpeg/capabilityProbe';

describe('FFmpeg and FFprobe detection', () => {
  it('locates ffmpeg and ffprobe binaries locally', () => {
    const ffmpegLoc = locateMediaBinary('ffmpeg');
    const ffprobeLoc = locateMediaBinary('ffprobe');

    expect(ffmpegLoc.found).toBe(true);
    expect(ffmpegLoc.path).toBeTruthy();
    expect(ffprobeLoc.found).toBe(true);
    expect(ffprobeLoc.path).toBeTruthy();
  });

  it('probes FFmpeg version, encoders, and hardware acceleration safely', async () => {
    const caps = await probeMediaCapabilities(true);
    expect(caps.ffmpegAvailable).toBe(true);
    expect(caps.ffprobeAvailable).toBe(true);
    expect(caps.ffmpegVersion).toBeTruthy();
    expect(caps.ffprobeVersion).toBeTruthy();
    expect(caps.availableEncoders).toContain('libx264');
    expect(caps.availableEncoders).toContain('aac');
    expect(caps.recommendedVideoEncoder.length).toBeGreaterThan(0);
  });
});
