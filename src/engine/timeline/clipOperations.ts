import {
  createDefaultCrop,
  createDefaultTransform,
  type MediaAsset,
  type MediaType,
  type TimelineClip,
  type TimelineMarker,
  type Track,
  type TrackType,
} from '@shared/project';

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function isClipCompatibleWithTrack(
  clipType: TimelineClip['type'] | MediaType,
  trackType: TrackType,
): boolean {
  if (clipType === 'audio') return trackType === 'audio';
  if (clipType === 'video' || clipType === 'image') return trackType === 'video';
  if (clipType === 'text') return trackType === 'text' || trackType === 'video';
  return trackType === 'adjustment' || trackType === 'video';
}

export function findCompatibleTrack(
  tracks: Track[],
  mediaType: MediaType | TimelineClip['type'],
  preferredTrackId?: string | null,
): Track | null {
  if (preferredTrackId) {
    const preferred = tracks.find(
      (t) => t.id === preferredTrackId && !t.locked && isClipCompatibleWithTrack(mediaType, t.type),
    );
    if (preferred) return preferred;
  }

  // Prefer lower-index video track (V1 before V2) or first audio track (A1 before A2)
  const candidates = tracks.filter(
    (t) => !t.locked && isClipCompatibleWithTrack(mediaType, t.type),
  );
  if (candidates.length === 0) return null;

  return [...candidates].sort((a, b) => a.index - b.index)[0];
}

export function computeSnapPoints(
  tracks: Track[],
  markers: TimelineMarker[],
  playheadFrame: number,
  excludeClipIds: Set<string> = new Set(),
): number[] {
  const points = new Set<number>([0, Math.max(0, playheadFrame)]);
  for (const marker of markers) {
    points.add(marker.frame);
  }
  for (const track of tracks) {
    for (const clip of track.clips) {
      if (excludeClipIds.has(clip.id)) continue;
      points.add(clip.startFrame);
      points.add(clip.startFrame + clip.durationFrames);
    }
  }
  return Array.from(points).sort((a, b) => a - b);
}

export function snapFrame(
  frame: number,
  snapPoints: number[],
  thresholdFrames: number,
): number {
  let best = frame;
  let bestDist = thresholdFrames + 1;
  for (const point of snapPoints) {
    const dist = Math.abs(point - frame);
    if (dist < bestDist) {
      bestDist = dist;
      best = point;
    }
  }
  return bestDist <= thresholdFrames ? best : frame;
}

export function resolveNonOverlappingStart(
  trackClips: TimelineClip[],
  desiredStartFrame: number,
  durationFrames: number,
  excludeClipId?: string,
): number {
  const start = Math.max(0, Math.round(desiredStartFrame));
  const sorted = trackClips
    .filter((c) => c.id !== excludeClipId)
    .sort((a, b) => a.startFrame - b.startFrame);

  let candidate = start;
  for (const existing of sorted) {
    const existingEnd = existing.startFrame + existing.durationFrames;
    const candidateEnd = candidate + durationFrames;

    if (candidateEnd <= existing.startFrame) {
      break;
    }
    if (candidate < existingEnd && candidateEnd > existing.startFrame) {
      candidate = existingEnd;
    }
  }
  return candidate;
}

export function getAssetDurationFrames(asset: MediaAsset, projectFps: number): number {
  const safeFps = Math.max(1, Math.round(projectFps));
  if (asset.durationSeconds > 0) {
    return Math.max(1, Math.round(asset.durationSeconds * safeFps));
  }
  return Math.max(1, asset.durationFrames);
}

export function buildClipFromAsset(
  asset: MediaAsset,
  trackId: string,
  startFrame: number,
  projectFps: number,
  clipTypeOverride?: TimelineClip['type'],
  groupId: string | null = null,
): TimelineClip {
  const durationFrames = getAssetDurationFrames(asset, projectFps);
  const type = clipTypeOverride ?? asset.type;
  return {
    id: uid('clip'),
    assetId: asset.id,
    trackId,
    name: asset.fileName,
    type,
    startFrame: Math.max(0, Math.round(startFrame)),
    durationFrames,
    sourceInFrame: 0,
    sourceOutFrame: durationFrames,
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
    groupId,
    transitionIn: null,
    transitionOut: null,
  };
}

export function splitClipAtFrame(
  clip: TimelineClip,
  splitFrame: number,
): [TimelineClip, TimelineClip] | null {
  const cut = Math.round(splitFrame);
  if (cut <= clip.startFrame || cut >= clip.startFrame + clip.durationFrames) {
    return null;
  }

  const leftDuration = cut - clip.startFrame;
  const rightDuration = clip.durationFrames - leftDuration;
  const sourceDelta = Math.max(1, Math.round(leftDuration * clip.speed));
  const midSourceFrame = clip.sourceInFrame + sourceDelta;

  const leftClip: TimelineClip = {
    ...clip,
    durationFrames: leftDuration,
    sourceOutFrame: midSourceFrame,
    transitionOut: null,
  };

  const rightClip: TimelineClip = {
    ...clip,
    id: uid('clip'),
    startFrame: cut,
    durationFrames: rightDuration,
    sourceInFrame: midSourceFrame,
    groupId: null,
    transitionIn: null,
  };

  return [leftClip, rightClip];
}

export function trimClipLeftEdge(
  clip: TimelineClip,
  targetStartFrame: number,
  maxSourceFrames: number,
): TimelineClip {
  const clipEnd = clip.startFrame + clip.durationFrames;
  const maxAllowedStart = clipEnd - 1;

  let minAllowedStart = 0;
  if (clip.type !== 'image') {
    const availableSourceBefore = Math.floor(clip.sourceInFrame / Math.max(0.1, clip.speed));
    minAllowedStart = Math.max(0, clip.startFrame - availableSourceBefore);
  }

  const clampedStart = Math.max(minAllowedStart, Math.min(maxAllowedStart, Math.round(targetStartFrame)));
  const deltaFrames = clampedStart - clip.startFrame;
  const nextDuration = clip.durationFrames - deltaFrames;
  const nextSourceIn =
    clip.type === 'image'
      ? 0
      : Math.max(0, Math.min(maxSourceFrames - 1, clip.sourceInFrame + Math.round(deltaFrames * clip.speed)));

  return {
    ...clip,
    startFrame: clampedStart,
    durationFrames: nextDuration,
    sourceInFrame: nextSourceIn,
  };
}

export function trimClipRightEdge(
  clip: TimelineClip,
  targetEndFrame: number,
  maxSourceFrames: number,
): TimelineClip {
  let desiredDuration = Math.max(1, Math.round(targetEndFrame) - clip.startFrame);

  if (clip.type !== 'image' && maxSourceFrames > 0) {
    const remainingSourceFrames = Math.max(1, maxSourceFrames - clip.sourceInFrame);
    const maxTimelineDuration = Math.max(1, Math.floor(remainingSourceFrames / Math.max(0.1, clip.speed)));
    desiredDuration = Math.min(desiredDuration, maxTimelineDuration);
  }

  const nextSourceOut =
    clip.type === 'image'
      ? desiredDuration
      : clip.sourceInFrame + Math.round(desiredDuration * clip.speed);

  return {
    ...clip,
    durationFrames: desiredDuration,
    sourceOutFrame: nextSourceOut,
  };
}

export function removeClipsFromTracks(
  tracks: Track[],
  clipIds: Set<string>,
  ripple: boolean,
): Track[] {
  return tracks.map((track) => {
    const removed = track.clips
      .filter((c) => clipIds.has(c.id))
      .sort((a, b) => a.startFrame - b.startFrame);

    if (removed.length === 0) return track;

    const remaining = track.clips
      .filter((c) => !clipIds.has(c.id))
      .sort((a, b) => a.startFrame - b.startFrame);

    if (!ripple) {
      return { ...track, clips: remaining };
    }

    // Shift subsequent clips left by cumulative duration of removed clips before them
    const shifted = remaining.map((clip) => {
      let shiftFrames = 0;
      for (const rem of removed) {
        if (rem.startFrame + rem.durationFrames <= clip.startFrame) {
          shiftFrames += rem.durationFrames;
        }
      }
      return shiftFrames > 0
        ? { ...clip, startFrame: Math.max(0, clip.startFrame - shiftFrames) }
        : clip;
    });

    return { ...track, clips: shifted };
  });
}

export function getSequenceSpanFrames(tracks: Track[], minimumFrames = 30 * 60): number {
  let maxEnd = 0;
  for (const track of tracks) {
    for (const clip of track.clips) {
      const end = clip.startFrame + clip.durationFrames;
      if (end > maxEnd) maxEnd = end;
    }
  }
  return Math.max(minimumFrames, maxEnd + 30 * 5);
}
