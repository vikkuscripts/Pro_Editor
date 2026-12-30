export function clampFrame(frame: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (!Number.isFinite(frame)) return min;
  return Math.max(min, Math.min(max, Math.round(frame)));
}

export function framesToTimecode(frame: number, fps = 30): string {
  const safeFps = Math.max(1, Math.round(fps));
  const safeFrame = Math.max(0, Math.round(frame));

  const framesPart = safeFrame % safeFps;
  const totalSeconds = Math.floor(safeFrame / safeFps);
  const secondsPart = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const minutesPart = totalMinutes % 60;
  const hoursPart = Math.floor(totalMinutes / 60);

  const pad = (val: number) => String(val).padStart(2, '0');
  return `${pad(hoursPart)}:${pad(minutesPart)}:${pad(secondsPart)}:${pad(framesPart)}`;
}

export function secondsToFrames(seconds: number, fps = 30): number {
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.round(seconds * Math.max(1, fps));
}

export function framesToSeconds(frame: number, fps = 30): number {
  if (!Number.isFinite(frame) || frame <= 0) return 0;
  return frame / Math.max(1, fps);
}

export function timecodeToFrames(timecode: string, fps = 30): number | null {
  const match = timecode.trim().match(/^(\d{2}):(\d{2}):(\d{2}):(\d{2})$/);
  if (!match) return null;
  const safeFps = Math.max(1, Math.round(fps));
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const frames = Number(match[4]);

  if (minutes >= 60 || seconds >= 60 || frames >= safeFps) {
    return null;
  }

  return ((hours * 3600 + minutes * 60 + seconds) * safeFps) + frames;
}
