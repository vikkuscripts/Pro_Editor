import { spawn } from 'node:child_process';
import fs from 'node:fs';
import type { ExportJobConfig, ExportProgressEvent } from '@shared/ipc';
import type { ProjectDocument } from '@shared/project';
import { locateMediaBinary } from '../ffmpeg/binaryLocator';
import { probeMediaCapabilities } from '../ffmpeg/capabilityProbe';
import { jobScheduler } from '../system/jobScheduler';
import { buildExportPlan } from './filterGraphBuilder';

export class ExportService {
  private readonly activeExports = new Set<string>();

  async startExport(
    project: ProjectDocument,
    config: ExportJobConfig,
    onProgress: (ev: ExportProgressEvent) => void,
  ): Promise<{ started: boolean; error?: string }> {
    const ffmpeg = locateMediaBinary('ffmpeg');
    if (!ffmpeg.found || !ffmpeg.path) {
      return { started: false, error: 'FFmpeg executable not found.' };
    }

    const caps = await probeMediaCapabilities(false);
    let plan: ReturnType<typeof buildExportPlan>;
    try {
      plan = buildExportPlan(project, config, caps);
    } catch (err) {
      return {
        started: false,
        error: err instanceof Error ? err.message : 'Unable to construct render graph.',
      };
    }

    const ffmpegPath = ffmpeg.path;
    this.activeExports.add(config.jobId);

    onProgress({
      jobId: config.jobId,
      status: 'queued',
      progressPercent: 0,
      outTimeSeconds: 0,
      totalDurationSeconds: plan.totalDurationSeconds,
      fps: 0,
      speedMultiplier: 0,
      etaSeconds: null,
      outputPath: config.outputPath,
    });

    jobScheduler.enqueue(config.jobId, 'export', `Export: ${config.outputPath}`, async (signal) => {
      if (signal.aborted) {
        onProgress({
          jobId: config.jobId,
          status: 'canceled',
          progressPercent: 0,
          outTimeSeconds: 0,
          totalDurationSeconds: plan.totalDurationSeconds,
          fps: 0,
          speedMultiplier: 0,
          etaSeconds: null,
          outputPath: config.outputPath,
        });
        return;
      }

      onProgress({
        jobId: config.jobId,
        status: 'running',
        progressPercent: 0,
        outTimeSeconds: 0,
        totalDurationSeconds: plan.totalDurationSeconds,
        fps: 0,
        speedMultiplier: 0,
        etaSeconds: null,
        outputPath: config.outputPath,
      });

      const runWithArgs = (args: string[]): Promise<{ code: number | null; stderr: string }> =>
        new Promise((resolve) => {
          const child = spawn(ffmpegPath, args, { shell: false, windowsHide: true });
          const onAbort = () => {
            child.kill('SIGKILL');
          };
          signal.addEventListener('abort', onAbort, { once: true });

          let stdoutBuffer = '';
          let stderr = '';
          let latestFps = 0;
          let latestSpeed = 0;
          let latestOutTimeSec = 0;

          child.stdout.on('data', (chunk: Buffer) => {
            stdoutBuffer += chunk.toString('utf8');
            const lines = stdoutBuffer.split(/\r?\n/);
            stdoutBuffer = lines.pop() ?? '';

            for (const line of lines) {
              if (line.startsWith('fps=')) {
                const parsed = Number(line.slice(4));
                if (Number.isFinite(parsed)) latestFps = parsed;
              } else if (line.startsWith('speed=')) {
                const parsed = Number(line.slice(6).replace('x', '').trim());
                if (Number.isFinite(parsed)) latestSpeed = parsed;
              } else if (line.startsWith('out_time_us=')) {
                const us = Number(line.slice(12));
                if (Number.isFinite(us) && us >= 0) {
                  latestOutTimeSec = us / 1_000_000;
                  const pct = Math.max(
                    0,
                    Math.min(99, Math.round((latestOutTimeSec / plan.totalDurationSeconds) * 100)),
                  );
                  const remainingMedia = Math.max(0, plan.totalDurationSeconds - latestOutTimeSec);
                  const eta = latestSpeed > 0.05 ? Math.round(remainingMedia / latestSpeed) : null;

                  onProgress({
                    jobId: config.jobId,
                    status: 'running',
                    progressPercent: pct,
                    outTimeSeconds: Number(latestOutTimeSec.toFixed(2)),
                    totalDurationSeconds: plan.totalDurationSeconds,
                    fps: Number(latestFps.toFixed(1)),
                    speedMultiplier: Number(latestSpeed.toFixed(2)),
                    etaSeconds: eta,
                    outputPath: config.outputPath,
                  });
                }
              }
            }
          });

          child.stderr.on('data', (chunk: Buffer) => {
            stderr += chunk.toString('utf8');
            if (stderr.length > 8000) stderr = stderr.slice(-8000);
          });

          child.on('close', (code) => {
            signal.removeEventListener('abort', onAbort);
            resolve({ code, stderr });
          });

          child.on('error', (err) => {
            signal.removeEventListener('abort', onAbort);
            resolve({ code: 1, stderr: err.message });
          });
        });

      let result = await runWithArgs(plan.args);

      // Automatic CPU software fallback if hardware QSV encoder fails on specific clip pipeline
      if (result.code !== 0 && !signal.aborted && plan.videoEncoder.endsWith('_qsv')) {
        const cpuPlan = buildExportPlan(
          project,
          { ...config, useHardwareAcceleration: false },
          caps,
        );
        result = await runWithArgs(cpuPlan.args);
      }

      this.activeExports.delete(config.jobId);

      if (signal.aborted) {
        try {
          if (fs.existsSync(config.outputPath)) fs.unlinkSync(config.outputPath);
        } catch {
          // ignore
        }
        onProgress({
          jobId: config.jobId,
          status: 'canceled',
          progressPercent: 0,
          outTimeSeconds: 0,
          totalDurationSeconds: plan.totalDurationSeconds,
          fps: 0,
          speedMultiplier: 0,
          etaSeconds: null,
          outputPath: config.outputPath,
        });
        return;
      }

      if (result.code === 0 && fs.existsSync(config.outputPath)) {
        onProgress({
          jobId: config.jobId,
          status: 'completed',
          progressPercent: 100,
          outTimeSeconds: plan.totalDurationSeconds,
          totalDurationSeconds: plan.totalDurationSeconds,
          fps: 0,
          speedMultiplier: 0,
          etaSeconds: 0,
          outputPath: config.outputPath,
        });
      } else {
        onProgress({
          jobId: config.jobId,
          status: 'failed',
          progressPercent: 0,
          outTimeSeconds: 0,
          totalDurationSeconds: plan.totalDurationSeconds,
          fps: 0,
          speedMultiplier: 0,
          etaSeconds: null,
          outputPath: config.outputPath,
          error: result.stderr.trim() || `FFmpeg exited with code ${result.code ?? 'unknown'}`,
        });
      }
    });

    return { started: true };
  }

  cancelExport(jobId: string): boolean {
    this.activeExports.delete(jobId);
    return jobScheduler.cancel(jobId);
  }
}

export const exportService = new ExportService();
