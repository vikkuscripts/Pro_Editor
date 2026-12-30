import os from 'node:os';
import type { MemoryPressureLevel, SystemMetrics } from '@shared/ipc';
import { jobScheduler } from './jobScheduler';

interface CpuTimesSnapshot {
  idle: number;
  total: number;
}

function captureCpuTimes(): CpuTimesSnapshot {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total +=
      cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
  }
  return { idle, total };
}

let previousCpu = captureCpuTimes();

function computeCpuLoadPercent(): number {
  const current = captureCpuTimes();
  const idleDelta = current.idle - previousCpu.idle;
  const totalDelta = current.total - previousCpu.total;
  previousCpu = current;

  if (totalDelta <= 0) return 0;
  const busy = 1 - idleDelta / totalDelta;
  return Math.max(0, Math.min(100, Math.round(busy * 100)));
}

export function classifyMemoryPressure(ramUsagePercent: number): MemoryPressureLevel {
  if (ramUsagePercent >= 88) return 'high';
  if (ramUsagePercent >= 75) return 'elevated';
  return 'normal';
}

export function getSystemMetrics(): SystemMetrics {
  const memUsage = process.memoryUsage();
  const totalRamBytes = os.totalmem();
  const freeRamBytes = os.freemem();
  const usedRamBytes = Math.max(0, totalRamBytes - freeRamBytes);

  const totalRamMb = Math.round(totalRamBytes / (1024 * 1024));
  const freeRamMb = Math.round(freeRamBytes / (1024 * 1024));
  const ramUsagePercent = totalRamBytes > 0 ? Math.round((usedRamBytes / totalRamBytes) * 100) : 0;
  const memoryPressure = classifyMemoryPressure(ramUsagePercent);

  jobScheduler.setMemoryPressurePause(memoryPressure === 'high');

  const cpus = os.cpus();
  const cpuModel = cpus[0]?.model?.trim() || 'Unknown CPU';
  const queueSnapshot = jobScheduler.getSnapshot();

  return {
    processRssMb: Math.round(memUsage.rss / (1024 * 1024)),
    heapUsedMb: Math.round(memUsage.heapUsed / (1024 * 1024)),
    totalRamMb,
    freeRamMb,
    ramUsagePercent,
    cpuModel,
    cpuCores: cpus.length,
    cpuLoadPercent: computeCpuLoadPercent(),
    memoryPressure,
    activeJobCount: queueSnapshot.activeJobs.length,
    queuedJobCount: queueSnapshot.queuedJobs.length,
    platform: process.platform,
    arch: process.arch,
    nodeVersion: process.versions.node,
    electronVersion: process.versions.electron ?? 'unknown',
  };
}
