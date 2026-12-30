/**
 * FFmpeg Export & Render Graph Engine interface (scheduled for Milestone 7).
 * All rendering executes out-of-process via child_process.spawn with argument arrays.
 */
export interface RenderJobStatus {
  jobId: string;
  progressPercent: number;
  fps: number;
  speedMultiplier: number;
  outputPath: string;
}
