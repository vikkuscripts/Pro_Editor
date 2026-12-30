export interface RulerTick {
  frame: number;
  x: number;
  isMajor: boolean;
  label?: string;
}

export interface RulerIntervals {
  majorFrames: number;
  minorFrames: number;
}

const CANDIDATE_MULTIPLIERS_SECONDS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

export function computeRulerIntervals(pixelsPerFrame: number, fps: number): RulerIntervals {
  const safeFps = Math.max(1, Math.round(fps));
  const safePpf = Math.max(0.05, pixelsPerFrame);
  const minMajorSpacingPx = 90;

  const candidateFrames: number[] = [1, 2, 5, 10, Math.max(1, Math.round(safeFps / 2))];
  for (const sec of CANDIDATE_MULTIPLIERS_SECONDS) {
    candidateFrames.push(sec * safeFps);
  }

  let majorFrames = candidateFrames[candidateFrames.length - 1];
  for (const candidate of candidateFrames) {
    if (candidate * safePpf >= minMajorSpacingPx) {
      majorFrames = candidate;
      break;
    }
  }

  const minorDivisor = majorFrames >= safeFps ? 5 : majorFrames >= 5 ? 5 : 1;
  const minorFrames = Math.max(1, Math.round(majorFrames / minorDivisor));

  return { majorFrames, minorFrames };
}

export function frameToPixel(frame: number, pixelsPerFrame: number): number {
  return frame * pixelsPerFrame;
}

export function pixelToFrame(px: number, pixelsPerFrame: number): number {
  if (pixelsPerFrame <= 0) return 0;
  return Math.max(0, Math.round(px / pixelsPerFrame));
}
