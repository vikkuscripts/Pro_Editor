import { locateMediaBinary } from '../ffmpeg/binaryLocator';
import { runProcess } from '../ffmpeg/capabilityProbe';

export interface ProbeStreamInfo {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  channels?: number;
  sample_rate?: string;
  duration?: string;
}

export interface ProbeFormatInfo {
  filename?: string;
  format_name?: string;
  duration?: string;
  size?: string;
  bit_rate?: string;
}

export interface FFprobeResult {
  format?: ProbeFormatInfo;
  streams?: ProbeStreamInfo[];
}

export class FFprobeService {
  async checkHealth(): Promise<{ available: boolean; path: string | null }> {
    const loc = locateMediaBinary('ffprobe');
    return { available: loc.found, path: loc.path };
  }

  async probeFile(filePath: string): Promise<FFprobeResult> {
    const loc = locateMediaBinary('ffprobe');
    if (!loc.found || !loc.path) {
      throw new Error('FFprobe executable is not available.');
    }

    const res = await runProcess(
      loc.path,
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
      10_000,
    );

    if (res.exitCode !== 0) {
      throw new Error(res.stderr.trim() || `FFprobe exited with code ${res.exitCode ?? 'unknown'}`);
    }

    return JSON.parse(res.stdout) as FFprobeResult;
  }
}

export const ffprobeService = new FFprobeService();
