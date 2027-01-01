import { describe, expect, it } from 'vitest';
import { createDefaultCrop, createDefaultTransform, type TimelineClip } from '@shared/project';
import {
  computePreviewCssFilters,
  createEffectInstance,
} from '@/engine/effects/effectRegistry';
import { computeTransitionVisualState } from '@/engine/transitions/transitionRegistry';
import {
  buildAtempoChain,
  buildAudioEffectFilters,
  buildVideoEffectFilters,
  escapeDrawtext,
} from '../../electron/services/rendering/filterGraphBuilder';

describe('effects and transitions engines', () => {
  it('creates video and audio effects and maps them to preview CSS & FFmpeg filters', () => {
    const grade = createEffectInstance('brightness-contrast')!;
    grade.params.brightness.value = 0.1;
    grade.params.contrast.value = 1.2;

    const blur = createEffectInstance('gaussian-blur')!;
    const disabledSepia = createEffectInstance('sepia')!;
    disabledSepia.enabled = false;

    const preview = computePreviewCssFilters([grade, blur, disabledSepia]);
    expect(preview.filterCss).toContain('brightness(1.10)');
    expect(preview.filterCss).toContain('blur(4.0px)');
    expect(preview.filterCss).not.toContain('sepia');

    const ffmpegVideo = buildVideoEffectFilters([grade, blur, disabledSepia]);
    expect(ffmpegVideo).toEqual([
      'eq=brightness=0.1:contrast=1.2:saturation=1:gamma=1',
      'gblur=sigma=4',
    ]);

    const eq = createEffectInstance('eq-3band')!;
    eq.params.bass.value = 4;
    const comp = createEffectInstance('compressor')!;
    const ffmpegAudio = buildAudioEffectFilters([eq, comp]);
    expect(ffmpegAudio.some((f) => f.startsWith('bass=g=4'))).toBe(true);
    expect(ffmpegAudio.some((f) => f.startsWith('acompressor='))).toBe(true);
  });

  it('computes transitions and chained atempo speed filters', () => {
    const clip: TimelineClip = {
      id: 'c1',
      assetId: 'a1',
      trackId: 'track_v1',
      name: 'clip',
      type: 'video',
      startFrame: 0,
      durationFrames: 90,
      sourceInFrame: 0,
      sourceOutFrame: 90,
      speed: 1,
      reverse: false,
      transform: createDefaultTransform(),
      crop: createDefaultCrop(),
      volumeDb: 0,
      pan: 0,
      fadeInFrames: 0,
      fadeOutFrames: 0,
      effects: [],
      keyframes: [],
      groupId: null,
      transitionIn: { id: 't1', type: 'wipe', durationFrames: 15, direction: 'left' },
      transitionOut: { id: 't2', type: 'fade', durationFrames: 15 },
    };

    const startState = computeTransitionVisualState(clip, 0);
    expect(startState.clipPath).toBe('inset(0 100% 0 0)');

    const midState = computeTransitionVisualState(clip, 45);
    expect(midState.opacityMultiplier).toBe(1);
    expect(midState.clipPath).toBeUndefined();

    const endState = computeTransitionVisualState(clip, 89);
    expect(endState.opacityMultiplier).toBeLessThan(0.2);

    expect(buildAtempoChain(4)).toEqual(['atempo=2.0', 'atempo=2']);
    expect(buildAtempoChain(0.25)).toEqual(['atempo=0.5', 'atempo=0.5']);
    expect(escapeDrawtext("It's 100%: C:\\test")).toBe("It\\'s 100\\%\\: C\\:\\\\test");
  });
});
