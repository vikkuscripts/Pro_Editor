import { describe, expect, it } from 'vitest';
import { createDefaultProject } from '@shared/project';
import {
  applyEasing,
  buildKenBurnsKeyframes,
  evaluateClipAtLocalFrame,
  evaluateKeyframeTrack,
  removeKeyframePoint,
  upsertKeyframePoint,
} from '@/engine/keyframes/keyframeEngine';
import { exportTextClipsToSrt, parseSrtToTextClips } from '@/features/subtitles/srtParser';

describe('keyframe interpolation engine', () => {
  it('evaluates linear and eased curves accurately', () => {
    expect(applyEasing(0, 'ease-in-out')).toBe(0);
    expect(applyEasing(1, 'ease-in-out')).toBe(1);
    expect(applyEasing(0.5, 'linear')).toBe(0.5);
    expect(applyEasing(0.5, 'ease-in')).toBe(0.25);
    expect(applyEasing(0.5, 'ease-out')).toBe(0.75);

    const points = [
      { id: 'k1', frame: 0, value: 0, easing: 'linear' as const },
      { id: 'k2', frame: 100, value: 200, easing: 'linear' as const },
    ];
    expect(evaluateKeyframeTrack(points, -5, 10)).toBe(0);
    expect(evaluateKeyframeTrack(points, 50, 10)).toBe(100);
    expect(evaluateKeyframeTrack(points, 120, 10)).toBe(200);
  });

  it('upserts, removes, and builds Ken Burns keyframes', () => {
    let tracks = upsertKeyframePoint([], 'opacity', 0, 0, 'linear');
    tracks = upsertKeyframePoint(tracks, 'opacity', 30, 1, 'ease-out');
    expect(tracks[0].points).toHaveLength(2);

    const ptId = tracks[0].points[0].id;
    tracks = removeKeyframePoint(tracks, 'opacity', ptId);
    expect(tracks[0].points).toHaveLength(1);

    const kb = buildKenBurnsKeyframes(151);
    expect(kb.find((t) => t.property === 'scaleX')?.points).toHaveLength(2);

    const proj = createDefaultProject();
    const dummyClip = {
      id: 'c1',
      assetId: 'a1',
      trackId: proj.tracks[0].id,
      name: 'img.png',
      type: 'image' as const,
      startFrame: 0,
      durationFrames: 150,
      sourceInFrame: 0,
      sourceOutFrame: 150,
      speed: 1,
      reverse: false,
      transform: { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, anchorX: 0.5, anchorY: 0.5, flipHorizontal: false, flipVertical: false },
      crop: { top: 0, right: 0, bottom: 0, left: 0 },
      volumeDb: 0,
      pan: 0,
      fadeInFrames: 0,
      fadeOutFrames: 0,
      effects: [],
      keyframes: kb,
      groupId: null,
      transitionIn: null,
      transitionOut: null,
    };

    const mid = evaluateClipAtLocalFrame(dummyClip, 75);
    expect(mid.scaleX).toBeCloseTo(1.09, 2);
    expect(mid.x).toBeCloseTo(0, 1);
  });
});

describe('SRT subtitle parser and exporter', () => {
  it('parses valid SRT blocks into timed text clips and round-trips to SRT', () => {
    const sampleSrt = `1
00:00:01,000 --> 00:00:03,500
Hello StudioForge

2
00:00:04,000 --> 00:00:06,000
Second subtitle line`;

    const clips = parseSrtToTextClips(sampleSrt, 'track_t1', 30);
    expect(clips).toHaveLength(2);
    expect(clips[0].startFrame).toBe(30);
    expect(clips[0].durationFrames).toBe(75);
    expect(clips[1].startFrame).toBe(120);
    expect(clips[1].textConfig?.text).toBe('Second subtitle line');

    const exported = exportTextClipsToSrt(clips, 30);
    expect(exported).toContain('00:00:01,000 --> 00:00:03,500');
    expect(exported).toContain('Hello StudioForge');
    expect(exported).toContain('00:00:04,000 --> 00:00:06,000');
  });
});
