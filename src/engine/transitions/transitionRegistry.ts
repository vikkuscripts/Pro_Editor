import type { ClipTransition, TimelineClip } from '@shared/project';

export interface TransitionDefinition {
  type: ClipTransition['type'];
  label: string;
  supportsDirection: boolean;
  defaultDurationFrames: number;
}

export const TRANSITION_DEFINITIONS: TransitionDefinition[] = [
  { type: 'fade', label: 'Fade', supportsDirection: false, defaultDurationFrames: 15 },
  { type: 'cross-dissolve', label: 'Cross Dissolve', supportsDirection: false, defaultDurationFrames: 15 },
  { type: 'wipe', label: 'Wipe', supportsDirection: true, defaultDurationFrames: 15 },
  { type: 'slide', label: 'Slide', supportsDirection: true, defaultDurationFrames: 15 },
  { type: 'push', label: 'Push', supportsDirection: true, defaultDurationFrames: 15 },
  { type: 'zoom', label: 'Zoom', supportsDirection: false, defaultDurationFrames: 15 },
  { type: 'blur', label: 'Blur Dissolve', supportsDirection: false, defaultDurationFrames: 15 },
  { type: 'flash', label: 'Flash', supportsDirection: false, defaultDurationFrames: 12 },
  { type: 'spin', label: 'Spin', supportsDirection: false, defaultDurationFrames: 15 },
];

export interface TransitionVisualState {
  opacityMultiplier: number;
  transformExtra: string;
  clipPath?: string;
  filterExtra: string;
}

export function computeTransitionVisualState(
  clip: TimelineClip,
  localFrame: number,
): TransitionVisualState {
  let opacityMultiplier = 1;
  let transformExtra = '';
  let clipPath: string | undefined;
  let filterExtra = '';

  const applyOne = (tr: ClipTransition, progress: number, isOut: boolean) => {
    const p = isOut ? 1 - progress : progress;
    const dir = tr.direction ?? 'left';

    switch (tr.type) {
      case 'fade':
      case 'cross-dissolve':
        opacityMultiplier *= p;
        break;
      case 'wipe': {
        const pct = Math.round((1 - p) * 100);
        if (dir === 'left') clipPath = `inset(0 ${pct}% 0 0)`;
        else if (dir === 'right') clipPath = `inset(0 0 0 ${pct}%)`;
        else if (dir === 'up') clipPath = `inset(0 0 ${pct}% 0)`;
        else clipPath = `inset(${pct}% 0 0 0)`;
        break;
      }
      case 'slide':
      case 'push': {
        const shift = Math.round((1 - p) * 100);
        if (dir === 'left') transformExtra += ` translateX(${isOut ? shift : -shift}%)`;
        else if (dir === 'right') transformExtra += ` translateX(${isOut ? -shift : shift}%)`;
        else if (dir === 'up') transformExtra += ` translateY(${isOut ? shift : -shift}%)`;
        else transformExtra += ` translateY(${isOut ? -shift : shift}%)`;
        break;
      }
      case 'zoom':
        transformExtra += ` scale(${(0.55 + 0.45 * p).toFixed(3)})`;
        opacityMultiplier *= p;
        break;
      case 'blur':
        filterExtra += ` blur(${((1 - p) * 14).toFixed(1)}px)`;
        opacityMultiplier *= p;
        break;
      case 'flash':
        filterExtra += ` brightness(${(1 + (1 - p) * 2.5).toFixed(2)})`;
        break;
      case 'spin':
        transformExtra += ` rotate(${Math.round((1 - p) * (isOut ? 90 : -90))}deg) scale(${(0.6 + 0.4 * p).toFixed(3)})`;
        opacityMultiplier *= p;
        break;
    }
  };

  if (clip.transitionIn && clip.transitionIn.durationFrames > 0) {
    const dur = Math.min(clip.durationFrames / 2, clip.transitionIn.durationFrames);
    if (localFrame < dur) {
      applyOne(clip.transitionIn, Math.max(0, localFrame / Math.max(1, dur)), false);
    }
  }

  if (clip.transitionOut && clip.transitionOut.durationFrames > 0) {
    const dur = Math.min(clip.durationFrames / 2, clip.transitionOut.durationFrames);
    const outStart = clip.durationFrames - dur;
    if (localFrame >= outStart) {
      applyOne(clip.transitionOut, Math.max(0, (localFrame - outStart) / Math.max(1, dur)), true);
    }
  }

  return {
    opacityMultiplier: Math.max(0, Math.min(1, opacityMultiplier)),
    transformExtra,
    clipPath,
    filterExtra,
  };
}
