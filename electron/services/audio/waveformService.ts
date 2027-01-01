import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { WaveformData } from '@shared/ipc';
import { locateMediaBinary } from '../ffmpeg/binaryLocator';

const SAMPLE_RATE = 4000;
const SAMPLES_PER_PEAK = 100; // 40 peaks/sec -> lightweight memory footprint
const PEAKS_PER_SECOND = SAMPLE_RATE / SAMPLES_PER_PEAK;

export class WaveformService {
  private waveformsDir: string | null = null;

  configure(cacheRootDir: string): void {
    this.waveformsDir = path.join(cacheRootDir, 'waveforms');
    fs.mkdirSync(this.waveformsDir, { recursive: true });
  }

  private getCachePath(filePath: string): string | null {
    if (!this.waveformsDir) return null;
    let sig = filePath;
    try {
      const stat = fs.statSync(filePath);
      sig = `${filePath}|${Math.round(stat.mtimeMs)}|${stat.size}`;
    } catch {
      sig = filePath;
    }
    const hash = crypto.createHash('sha1').update(sig).digest('hex');
    return path.join(this.waveformsDir, `${hash}.json`);
  }

  async extractPeaks(assetId: string, filePath: string): Promise<WaveformData> {
    const cachePath = this.getCachePath(filePath);
    if (cachePath && fs.existsSync(cachePath)) {
      try {
        const cached = JSON.parse(fs.readFileSync(cachePath, 'utf8')) as WaveformData;
        return { ...cached, assetId };
      } catch {
        // Re-extract if corrupted cache file
      }
    }

    const ffmpeg = locateMediaBinary('ffmpeg');
    if (!ffmpeg.found || !ffmpeg.path) {
      return { assetId, peaks: [], durationSeconds: 0, peaksPerSecond: PEAKS_PER_SECOND };
    }

    return new Promise((resolve) => {
      const peaks: number[] = [];
      let bucketMax = 0;
      let bucketCount = 0;
      let totalSamples = 0;
      let leftover: Buffer = Buffer.alloc(0);

      const child = spawn(
        ffmpeg.path!,
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          filePath,
          '-vn',
          '-ac',
          '1',
          '-ar',
          String(SAMPLE_RATE),
          '-f',
          'f32le',
          'pipe:1',
        ],
        { shell: false, windowsHide: true },
      );

      child.stdout.on('data', (chunk: Buffer) => {
        const combined = leftover.length > 0 ? Buffer.concat([leftover, chunk]) : chunk;
        const usableBytes = combined.length - (combined.length % 4);
        leftover = combined.subarray(usableBytes);

        for (let offset = 0; offset < usableBytes; offset += 4) {
          const abs = Math.abs(combined.readFloatLE(offset));
          if (abs > bucketMax) bucketMax = abs;
          bucketCount += 1;
          totalSamples += 1;

          if (bucketCount >= SAMPLES_PER_PEAK) {
            peaks.push(Number(Math.min(1, bucketMax).toFixed(3)));
            bucketMax = 0;
            bucketCount = 0;
          }
        }
      });

      const finalize = () => {
        if (bucketCount > 0) {
          peaks.push(Number(Math.min(1, bucketMax).toFixed(3)));
        }
        const data: WaveformData = {
          assetId,
          peaks,
          durationSeconds: Number((totalSamples / SAMPLE_RATE).toFixed(2)),
          peaksPerSecond: PEAKS_PER_SECOND,
        };
        if (cachePath && peaks.length > 0) {
          try {
            fs.writeFileSync(cachePath, JSON.stringify(data), 'utf8');
          } catch {
            // Non-fatal cache write error
          }
        }
        resolve(data);
      };

      child.on('close', finalize);
      child.on('error', () => {
        resolve({ assetId, peaks: [], durationSeconds: 0, peaksPerSecond: PEAKS_PER_SECOND });
      });
    });
  }
}

export const waveformService = new WaveformService();
