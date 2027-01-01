import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { GenerateProxyRequest, ProxyStatusEvent } from '@shared/ipc';
import { PROXY_PROFILES } from '@shared/hardware';
import { locateMediaBinary } from '../ffmpeg/binaryLocator';
import { probeMediaCapabilities } from '../ffmpeg/capabilityProbe';
import { mediaRegistry } from '../media/mediaRegistry';
import { jobScheduler } from '../system/jobScheduler';

export class ProxyService {
  private proxiesDir: string | null = null;
  private readonly activeJobIds = new Map<string, string>();

  configure(cacheRootDir: string): void {
    this.proxiesDir = path.join(cacheRootDir, 'proxies');
    fs.mkdirSync(this.proxiesDir, { recursive: true });
  }

  getProxyOutputPath(filePath: string, profileId: GenerateProxyRequest['profile']): string | null {
    if (!this.proxiesDir || profileId === 'original') return null;
    let sig = filePath;
    try {
      const stat = fs.statSync(filePath);
      sig = `${filePath}|${Math.round(stat.mtimeMs)}|${stat.size}|${profileId}`;
    } catch {
      sig = `${filePath}|${profileId}`;
    }
    const hash = crypto.createHash('sha1').update(sig).digest('hex');
    return path.join(this.proxiesDir, `${hash}_${profileId}.mp4`);
  }

  scheduleProxy(
    req: GenerateProxyRequest,
    durationSeconds: number,
    onStatus: (ev: ProxyStatusEvent) => void,
  ): boolean {
    if (!this.proxiesDir || req.profile === 'original') return false;
    const outPath = this.getProxyOutputPath(req.filePath, req.profile);
    if (!outPath) return false;

    if (fs.existsSync(outPath)) {
      mediaRegistry.allowFile(outPath);
      onStatus({
        assetId: req.assetId,
        status: 'ready',
        proxyPath: outPath,
        progress: 100,
      });
      return true;
    }

    const ffmpeg = locateMediaBinary('ffmpeg');
    if (!ffmpeg.found || !ffmpeg.path) {
      onStatus({
        assetId: req.assetId,
        status: 'failed',
        proxyPath: null,
        progress: 0,
        error: 'FFmpeg binary not found.',
      });
      return false;
    }

    const ffmpegPath = ffmpeg.path;
    const profile = PROXY_PROFILES[req.profile];
    const targetHeight = profile.height ?? 540;
    const jobId = `proxy_${req.assetId}`;
    this.activeJobIds.set(req.assetId, jobId);

    onStatus({
      assetId: req.assetId,
      status: 'queued',
      proxyPath: null,
      progress: 0,
    });

    jobScheduler.enqueue(jobId, 'proxy', `Proxy (${req.profile}): ${path.basename(req.filePath)}`, async (signal) => {
      if (signal.aborted) return;

      onStatus({
        assetId: req.assetId,
        status: 'generating',
        proxyPath: null,
        progress: 0,
      });

      const caps = await probeMediaCapabilities(false);
      const useQsv = req.useHardwareEncoder && caps.qsvEncoderUsable;
      const tmpPath = `${outPath}.part.mp4`;

      const runEncode = (encoder: 'h264_qsv' | 'libx264'): Promise<number | null> =>
        new Promise((resolve) => {
          const args = [
            '-hide_banner',
            '-loglevel',
            'error',
            '-y',
            '-i',
            req.filePath,
            '-vf',
            `scale=-2:'min(${targetHeight},ih)':flags=fast_bilinear`,
            '-c:v',
            encoder,
            ...(encoder === 'h264_qsv'
              ? ['-global_quality', '26']
              : ['-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p']),
            '-c:a',
            'aac',
            '-b:a',
            '128k',
            '-movflags',
            '+faststart',
            '-progress',
            'pipe:1',
            tmpPath,
          ];

          const child = spawn(ffmpegPath, args, { shell: false, windowsHide: true });
          const onAbort = () => {
            child.kill('SIGKILL');
          };
          signal.addEventListener('abort', onAbort, { once: true });

          let buffer = '';
          child.stdout.on('data', (chunk: Buffer) => {
            buffer += chunk.toString('utf8');
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() ?? '';
            for (const line of lines) {
              if (line.startsWith('out_time_us=')) {
                const us = Number(line.slice('out_time_us='.length));
                if (Number.isFinite(us) && durationSeconds > 0) {
                  const pct = Math.max(0, Math.min(99, Math.round((us / 1_000_000 / durationSeconds) * 100)));
                  onStatus({
                    assetId: req.assetId,
                    status: 'generating',
                    proxyPath: null,
                    progress: pct,
                  });
                }
              }
            }
          });

          child.on('close', (code) => {
            signal.removeEventListener('abort', onAbort);
            resolve(code);
          });

          child.on('error', () => {
            signal.removeEventListener('abort', onAbort);
            resolve(1);
          });
        });

      let code = await runEncode(useQsv ? 'h264_qsv' : 'libx264');
      if (code !== 0 && useQsv && !signal.aborted) {
        code = await runEncode('libx264');
      }

      if (signal.aborted) {
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // ignore
        }
        onStatus({ assetId: req.assetId, status: 'none', proxyPath: null, progress: 0 });
        return;
      }

      if (code === 0 && fs.existsSync(tmpPath)) {
        fs.renameSync(tmpPath, outPath);
        mediaRegistry.allowFile(outPath);
        onStatus({
          assetId: req.assetId,
          status: 'ready',
          proxyPath: outPath,
          progress: 100,
        });
      } else {
        try {
          fs.unlinkSync(tmpPath);
        } catch {
          // ignore
        }
        onStatus({
          assetId: req.assetId,
          status: 'failed',
          proxyPath: null,
          progress: 0,
          error: 'Proxy generation failed.',
        });
      }
    });

    return true;
  }

  cancelProxy(assetId: string): boolean {
    const jobId = this.activeJobIds.get(assetId);
    if (!jobId) return false;
    this.activeJobIds.delete(assetId);
    return jobScheduler.cancel(jobId);
  }
}

export const proxyService = new ProxyService();
