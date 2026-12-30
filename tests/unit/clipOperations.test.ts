import { beforeEach, describe, expect, it } from 'vitest';
import type { MediaAsset } from '@shared/project';
import {
  buildClipFromAsset,
  computeSnapPoints,
  removeClipsFromTracks,
  resolveNonOverlappingStart,
  snapFrame,
  splitClipAtFrame,
  trimClipLeftEdge,
  trimClipRightEdge,
} from '@/engine/timeline/clipOperations';
import { useProjectStore } from '@/stores/useProjectStore';

function makeAsset(overrides: Partial<MediaAsset> = {}): MediaAsset {
  return {
    id: 'asset_1',
    filePath: 'C:\\Media\\sample.mp4',
    fileName: 'sample.mp4',
    type: 'video',
    durationSeconds: 10,
    durationFrames: 300,
    width: 1920,
    height: 1080,
    fps: 30,
    audioChannels: 2,
    sampleRate: 48000,
    codec: 'h264',
    fileSize: 1024 * 1024,
    thumbnailPath: null,
    proxyPath: null,
    proxyStatus: 'none',
    importedAt: new Date().toISOString(),
    missing: false,
    ...overrides,
  };
}

describe('timeline clip operations', () => {
  it('splits a clip accurately preserving source in/out ranges', () => {
    const clip = buildClipFromAsset(makeAsset(), 'track_v1', 30, 30);
    const pair = splitClipAtFrame(clip, 120);
    expect(pair).not.toBeNull();
    const [left, right] = pair!;

    expect(left.startFrame).toBe(30);
    expect(left.durationFrames).toBe(90);
    expect(left.sourceInFrame).toBe(0);
    expect(left.sourceOutFrame).toBe(90);

    expect(right.startFrame).toBe(120);
    expect(right.durationFrames).toBe(210);
    expect(right.sourceInFrame).toBe(90);
    expect(right.sourceOutFrame).toBe(300);
  });

  it('trims left and right edges within source media boundaries', () => {
    const clip = buildClipFromAsset(makeAsset(), 'track_v1', 0, 30);

    // Trim left forward by 30 frames
    const trimmedLeft = trimClipLeftEdge(clip, 30, 300);
    expect(trimmedLeft.startFrame).toBe(30);
    expect(trimmedLeft.durationFrames).toBe(270);
    expect(trimmedLeft.sourceInFrame).toBe(30);

    // Cannot extend right beyond remaining source frames
    const overTrimmedRight = trimClipRightEdge(trimmedLeft, 500, 300);
    expect(overTrimmedRight.durationFrames).toBe(270);

    const shortenedRight = trimClipRightEdge(trimmedLeft, 150, 300);
    expect(shortenedRight.durationFrames).toBe(120);
  });

  it('resolves non-overlapping clip placement and snaps to markers/clips', () => {
    const c1 = buildClipFromAsset(makeAsset(), 'track_v1', 0, 30);
    expect(resolveNonOverlappingStart([c1], 100, 60)).toBe(300);

    const points = computeSnapPoints(
      [{ id: 'track_v1', name: 'V1', type: 'video', index: 0, muted: false, solo: false, locked: false, visible: true, volumeDb: 0, pan: 0, clips: [c1] }],
      [{ id: 'm1', frame: 450, label: 'M1', color: '#3b82f6' }],
      120,
    );
    expect(snapFrame(295, points, 10)).toBe(300);
    expect(snapFrame(455, points, 10)).toBe(450);
  });

  it('supports normal delete and ripple delete', () => {
    const c1 = { ...buildClipFromAsset(makeAsset(), 'track_v1', 0, 30), id: 'c1', durationFrames: 60 };
    const c2 = { ...buildClipFromAsset(makeAsset(), 'track_v1', 60, 30), id: 'c2', durationFrames: 90 };
    const tracks = [
      { id: 'track_v1', name: 'V1', type: 'video' as const, index: 0, muted: false, solo: false, locked: false, visible: true, volumeDb: 0, pan: 0, clips: [c1, c2] },
    ];

    const normalDeleted = removeClipsFromTracks(tracks, new Set(['c1']), false);
    expect(normalDeleted[0].clips).toHaveLength(1);
    expect(normalDeleted[0].clips[0].startFrame).toBe(60);

    const rippleDeleted = removeClipsFromTracks(tracks, new Set(['c1']), true);
    expect(rippleDeleted[0].clips).toHaveLength(1);
    expect(rippleDeleted[0].clips[0].startFrame).toBe(0);
  });
});

describe('useProjectStore clip editing and undo/redo', () => {
  beforeEach(() => {
    useProjectStore.getState().resetProject('Timeline Store Test');
  });

  it('adds video with linked audio, splits at playhead, and undoes cleanly', () => {
    const store = useProjectStore.getState();
    const videoAsset = makeAsset({ id: 'v1', fileName: 'clip.mp4', audioChannels: 2, durationFrames: 180, durationSeconds: 6 });
    store.addAssets([videoAsset]);

    const mainClip = store.addAssetToTimeline('v1', 'track_v1', 0);
    expect(mainClip).not.toBeNull();

    let state = useProjectStore.getState();
    const v1 = state.project.tracks.find((t) => t.id === 'track_v1')!;
    const a1 = state.project.tracks.find((t) => t.id === 'track_a1')!;
    expect(v1.clips).toHaveLength(1);
    expect(a1.clips).toHaveLength(1);
    expect(v1.clips[0].groupId).toBeTruthy();
    expect(v1.clips[0].groupId).toBe(a1.clips[0].groupId);

    state.setPlayheadFrame(90);
    const splitCount = state.splitAtPlayhead();
    expect(splitCount).toBe(2); // splits both linked video and audio clips

    state = useProjectStore.getState();
    expect(state.project.tracks.find((t) => t.id === 'track_v1')!.clips).toHaveLength(2);
    expect(state.project.tracks.find((t) => t.id === 'track_a1')!.clips).toHaveLength(2);

    state.undo();
    state = useProjectStore.getState();
    expect(state.project.tracks.find((t) => t.id === 'track_v1')!.clips).toHaveLength(1);
  });
});
