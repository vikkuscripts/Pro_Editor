import type { KeyframeEasing, KeyframePoint, KeyframeTrack, TimelineClip } from '@shared/project';

export function applyEasing(t: number, easing: KeyframeEasing): number {
  const clamped = Math.max(0, Math.min(1, t));
  switch (easing) {
    case 'ease-in':
      return clamped * clamped;
    case 'ease-out':
      return 1 - (1 - clamped) * (1 - clamped);
    case 'ease-in-out':
      return clamped < 0.5
        ? 2 * clamped * clamped
        : 1 - Math.pow(-2 * clamped + 2, 2) / 2;
    case 'linear':
    default:
      return clamped;
  }
}

export function evaluateKeyframeTrack(
  points: KeyframePoint[],
  localFrame: number,
  fallbackValue: number,
): number {
  if (points.length === 0) return fallbackValue;
  const sorted = [...points].sort((a, b) => a.frame - b.frame);

  if (localFrame <= sorted[0].frame) return sorted[0].value;
  if (localFrame >= sorted[sorted.length - 1].frame) return sorted[sorted.length - 1].value;

  for (let i = 0; i < sorted.length - 1; i += 1) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (localFrame >= a.frame && localFrame <= b.frame) {
      const span = b.frame - a.frame;
      if (span <= 0) return b.value;
      const progress = (localFrame - a.frame) / span;
      const eased = applyEasing(progress, b.easing);
      return a.value + (b.value - a.value) * eased;
    }
  }

  return fallbackValue;
}

export interface EvaluatedClipValues {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
  opacity: number;
  volumeDb: number;
}

export function evaluateClipAtLocalFrame(
  clip: TimelineClip,
  localFrame: number,
): EvaluatedClipValues {
  const map = new Map<string, KeyframePoint[]>(
    clip.keyframes.map((track) => [track.property, track.points]),
  );

  return {
    x: evaluateKeyframeTrack(map.get('x') ?? [], localFrame, clip.transform.x),
    y: evaluateKeyframeTrack(map.get('y') ?? [], localFrame, clip.transform.y),
    scaleX: evaluateKeyframeTrack(map.get('scaleX') ?? [], localFrame, clip.transform.scaleX),
    scaleY: evaluateKeyframeTrack(map.get('scaleY') ?? [], localFrame, clip.transform.scaleY),
    rotation: evaluateKeyframeTrack(map.get('rotation') ?? [], localFrame, clip.transform.rotation),
    opacity: evaluateKeyframeTrack(map.get('opacity') ?? [], localFrame, clip.transform.opacity),
    volumeDb: evaluateKeyframeTrack(map.get('volumeDb') ?? [], localFrame, clip.volumeDb),
  };
}

export function upsertKeyframePoint(
  tracks: KeyframeTrack[],
  property: string,
  frame: number,
  value: number,
  easing: KeyframeEasing = 'linear',
): KeyframeTrack[] {
  const roundedFrame = Math.max(0, Math.round(frame));
  const existingTrack = tracks.find((t) => t.property === property);

  if (!existingTrack) {
    return [
      ...tracks,
      {
        property,
        points: [
          {
            id: `kf_${Math.random().toString(36).slice(2, 9)}`,
            frame: roundedFrame,
            value,
            easing,
          },
        ],
      },
    ];
  }

  const nextPoints = existingTrack.points.filter((p) => p.frame !== roundedFrame);
  nextPoints.push({
    id: `kf_${Math.random().toString(36).slice(2, 9)}`,
    frame: roundedFrame,
    value,
    easing,
  });
  nextPoints.sort((a, b) => a.frame - b.frame);

  return tracks.map((t) => (t.property === property ? { ...t, points: nextPoints } : t));
}

export function removeKeyframePoint(
  tracks: KeyframeTrack[],
  property: string,
  pointId: string,
): KeyframeTrack[] {
  return tracks
    .map((t) =>
      t.property === property
        ? { ...t, points: t.points.filter((p) => p.id !== pointId) }
        : t,
    )
    .filter((t) => t.points.length > 0);
}

export function buildKenBurnsKeyframes(durationFrames: number): KeyframeTrack[] {
  const endFrame = Math.max(1, durationFrames - 1);
  return [
    {
      property: 'scaleX',
      points: [
        { id: 'kb_sx_0', frame: 0, value: 1.0, easing: 'ease-in-out' },
        { id: 'kb_sx_1', frame: endFrame, value: 1.18, easing: 'ease-in-out' },
      ],
    },
    {
      property: 'scaleY',
      points: [
        { id: 'kb_sy_0', frame: 0, value: 1.0, easing: 'ease-in-out' },
        { id: 'kb_sy_1', frame: endFrame, value: 1.18, easing: 'ease-in-out' },
      ],
    },
    {
      property: 'x',
      points: [
        { id: 'kb_x_0', frame: 0, value: -16, easing: 'ease-in-out' },
        { id: 'kb_x_1', frame: endFrame, value: 16, easing: 'ease-in-out' },
      ],
    },
  ];
}
