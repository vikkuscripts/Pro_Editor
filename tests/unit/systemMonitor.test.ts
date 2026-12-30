import { describe, expect, it } from 'vitest';
import { classifyMemoryPressure, getSystemMetrics } from '../../electron/services/system/resourceMonitor';
import { CentralJobScheduler } from '../../electron/services/system/jobScheduler';

describe('resource monitor & memory pressure', () => {
  it('classifies RAM usage thresholds accurately', () => {
    expect(classifyMemoryPressure(50)).toBe('normal');
    expect(classifyMemoryPressure(75)).toBe('elevated');
    expect(classifyMemoryPressure(88)).toBe('high');
  });

  it('returns valid process and system metrics', () => {
    const metrics = getSystemMetrics();
    expect(metrics.totalRamMb).toBeGreaterThan(0);
    expect(metrics.processRssMb).toBeGreaterThan(0);
    expect(metrics.cpuCores).toBeGreaterThan(0);
  });
});

describe('CentralJobScheduler', () => {
  it('enforces max 1 concurrent heavy job and priority ordering', async () => {
    const scheduler = new CentralJobScheduler();
    const order: string[] = [];

    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    scheduler.enqueue('j1', 'thumbnail', 'Thumb 1', async () => {
      order.push('j1-start');
      await firstGate;
      order.push('j1-end');
    });
    scheduler.enqueue('j2', 'thumbnail', 'Thumb 2', async () => {
      order.push('j2');
    });
    scheduler.enqueue('j3', 'export', 'Export 1', async () => {
      order.push('j3-export');
    });

    expect(scheduler.getSnapshot().activeJobs).toHaveLength(1);
    expect(scheduler.getSnapshot().queuedJobs).toHaveLength(2);
    expect(scheduler.getSnapshot().queuedJobs[0].id).toBe('j3');

    releaseFirst();
    await new Promise((r) => setTimeout(r, 20));
    expect(order).toEqual(['j1-start', 'j1-end', 'j3-export', 'j2']);
  });
});
