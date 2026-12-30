import type {
  BackgroundJobKind,
  BackgroundJobSummary,
  JobQueueSnapshot,
} from '@shared/ipc';
import { HARDWARE_OPTIMIZATION_DEFAULTS } from '@shared/hardware';

interface ScheduledJob {
  summary: BackgroundJobSummary;
  run: (signal: AbortSignal) => Promise<void>;
  controller: AbortController;
}

const JOB_PRIORITY: Record<BackgroundJobKind, number> = {
  preview: 100,
  export: 90,
  probe: 70,
  proxy: 40,
  waveform: 30,
  thumbnail: 20,
};

export class CentralJobScheduler {
  private readonly maxConcurrentHeavyJobs = HARDWARE_OPTIMIZATION_DEFAULTS.maxConcurrentHeavyJobs;
  private readonly active = new Map<string, ScheduledJob>();
  private readonly queue: ScheduledJob[] = [];
  private pausedForMemoryPressure = false;

  setMemoryPressurePause(paused: boolean): void {
    const changed = this.pausedForMemoryPressure !== paused;
    this.pausedForMemoryPressure = paused;
    if (changed && !paused) {
      this.drainQueue();
    }
  }

  enqueue(
    id: string,
    kind: BackgroundJobKind,
    label: string,
    run: (signal: AbortSignal) => Promise<void>,
  ): void {
    const controller = new AbortController();
    const job: ScheduledJob = {
      summary: {
        id,
        kind,
        label,
        status: 'queued',
        progress: 0,
        priority: JOB_PRIORITY[kind],
        createdAt: new Date().toISOString(),
      },
      run,
      controller,
    };

    this.queue.push(job);
    this.queue.sort((a, b) => b.summary.priority - a.summary.priority);
    this.drainQueue();
  }

  cancel(id: string): boolean {
    const activeJob = this.active.get(id);
    if (activeJob) {
      activeJob.controller.abort();
      activeJob.summary.status = 'canceled';
      this.active.delete(id);
      this.drainQueue();
      return true;
    }

    const idx = this.queue.findIndex((item) => item.summary.id === id);
    if (idx >= 0) {
      const [removed] = this.queue.splice(idx, 1);
      removed.controller.abort();
      removed.summary.status = 'canceled';
      return true;
    }

    return false;
  }

  cancelAll(): void {
    for (const job of this.active.values()) {
      job.controller.abort();
      job.summary.status = 'canceled';
    }
    this.active.clear();
    for (const job of this.queue) {
      job.controller.abort();
      job.summary.status = 'canceled';
    }
    this.queue.length = 0;
  }

  getSnapshot(): JobQueueSnapshot {
    return {
      maxConcurrentHeavyJobs: this.maxConcurrentHeavyJobs,
      pausedForMemoryPressure: this.pausedForMemoryPressure,
      activeJobs: Array.from(this.active.values()).map((j) => ({ ...j.summary })),
      queuedJobs: this.queue.map((j) => ({ ...j.summary })),
    };
  }

  private drainQueue(): void {
    while (this.active.size < this.maxConcurrentHeavyJobs && this.queue.length > 0) {
      const next = this.queue[0];
      const isLowPriorityBackground =
        next.summary.kind === 'proxy' ||
        next.summary.kind === 'thumbnail' ||
        next.summary.kind === 'waveform';

      if (this.pausedForMemoryPressure && isLowPriorityBackground) {
        break;
      }

      this.queue.shift();
      next.summary.status = 'running';
      this.active.set(next.summary.id, next);

      next
        .run(next.controller.signal)
        .then(() => {
          if (next.summary.status === 'running') {
            next.summary.status = 'completed';
            next.summary.progress = 100;
          }
        })
        .catch(() => {
          if (next.summary.status === 'running') {
            next.summary.status = 'failed';
          }
        })
        .finally(() => {
          this.active.delete(next.summary.id);
          this.drainQueue();
        });
    }
  }
}

export const jobScheduler = new CentralJobScheduler();
