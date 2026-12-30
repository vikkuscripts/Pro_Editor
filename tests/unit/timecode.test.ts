import { describe, expect, it } from 'vitest';
import {
  clampFrame,
  framesToSeconds,
  framesToTimecode,
  secondsToFrames,
  timecodeToFrames,
} from '@/utils/timecode';
import { computeRulerIntervals, frameToPixel, pixelToFrame } from '@/engine/timeline/rulerMath';

describe('timecode utilities', () => {
  it('formats integer frames into SMPTE HH:MM:SS:FF timecodes', () => {
    expect(framesToTimecode(0, 30)).toBe('00:00:00:00');
    expect(framesToTimecode(29, 30)).toBe('00:00:00:29');
    expect(framesToTimecode(30, 30)).toBe('00:00:01:00');
    expect(framesToTimecode(30 * 65 + 12, 30)).toBe('00:01:05:12');
    expect(framesToTimecode(3600 * 24 + 15, 24)).toBe('01:00:00:15');
  });

  it('converts between seconds and frames accurately', () => {
    expect(secondsToFrames(2.5, 30)).toBe(75);
    expect(framesToSeconds(75, 30)).toBe(2.5);
    expect(clampFrame(-10, 0, 100)).toBe(0);
    expect(clampFrame(150, 0, 100)).toBe(100);
  });

  it('parses valid timecodes and rejects invalid frame ranges', () => {
    expect(timecodeToFrames('00:01:05:12', 30)).toBe(30 * 65 + 12);
    expect(timecodeToFrames('00:00:00:30', 30)).toBeNull();
    expect(timecodeToFrames('bad', 30)).toBeNull();
  });
});

describe('timeline ruler math', () => {
  it('keeps major ticks readable across zoom levels', () => {
    const zoomedIn = computeRulerIntervals(10, 30);
    const zoomedOut = computeRulerIntervals(0.25, 30);
    expect(zoomedIn.majorFrames).toBeLessThan(zoomedOut.majorFrames);
    expect(zoomedIn.minorFrames).toBeGreaterThanOrEqual(1);
    expect(zoomedOut.minorFrames).toBeGreaterThanOrEqual(1);
  });

  it('maps frame <-> pixel consistently', () => {
    const ppf = 2.5;
    expect(frameToPixel(40, ppf)).toBe(100);
    expect(pixelToFrame(100, ppf)).toBe(40);
    expect(pixelToFrame(-50, ppf)).toBe(0);
  });
});
